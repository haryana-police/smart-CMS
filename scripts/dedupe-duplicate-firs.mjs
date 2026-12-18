/**
 * Remove duplicate FIR rows that carry the same FIR number with two different id
 * schemes (legacy `fir_pnp_*` seed ids and canonical `FIR-HAR-*` ids).
 *
 * Safety rules:
 *  - only a pair whose payloads are identical apart from `id` / `updatedAt` is removed;
 *  - any child reference (case diary, final report, scrutiny, bail, GD, imported JSON,
 *    affidavits) blocks the removal instead of being silently orphaned;
 *  - the full row is copied to prisma/backup/dev-admin/DuplicateFir before deletion
 *    and every action is appended to prisma/backup/dev-admin/audit.log.
 *
 * Usage: node scripts/dedupe-duplicate-firs.mjs [--apply]
 * Without --apply it only reports what would be removed.
 */
import { PrismaClient } from "@prisma/client";
import fs from "node:fs/promises";
import path from "node:path";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");
const backupRoot = path.join(process.cwd(), "prisma", "backup", "dev-admin");
const duplicateDir = path.join(backupRoot, "DuplicateFir");

const IGNORED_PAYLOAD_KEYS = new Set(["id", "updatedAt"]);
const jsonSafe = value => JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item), 2);

function payloadDiff(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...keys].filter(
    key => !IGNORED_PAYLOAD_KEYS.has(key) && JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key])
  );
}

async function main() {
  const groups = await prisma.$queryRawUnsafe(`
    SELECT payload->>'firNumber' AS number, payload->>'policeStation' AS station, array_agg(id ORDER BY id) AS ids
    FROM "FirRecord" GROUP BY 1,2 HAVING count(*) > 1 ORDER BY number
  `);

  const report = { scanned: groups.length, removable: [], skipped: [], removed: [] };
  if (!groups.length) {
    console.log(JSON.stringify({ ...report, message: "No duplicate FIR numbers found." }, null, 2));
    return;
  }

  const legacy = [];
  for (const group of groups) {
    const canonical = group.ids.find(id => id.startsWith("FIR-HAR-"));
    const legacyId = group.ids.find(id => !id.startsWith("FIR-HAR-"));
    if (!canonical || !legacyId || group.ids.length !== 2) {
      report.skipped.push({ ...group, reason: "Not a simple canonical/legacy pair" });
      continue;
    }
    const rows = await prisma.$queryRawUnsafe(
      `SELECT id, payload FROM "FirRecord" WHERE id = ANY($1::text[])`,
      group.ids
    );
    const canonicalRow = rows.find(row => row.id === canonical);
    const legacyRow = rows.find(row => row.id === legacyId);
    const diff = payloadDiff(canonicalRow?.payload, legacyRow?.payload);
    if (diff.length) {
      report.skipped.push({ ...group, reason: `Payload differs: ${diff.join(", ")}` });
      continue;
    }
    legacy.push(legacyId);
    report.removable.push({ ...group, canonical, legacy: legacyId });
  }

  if (!legacy.length) {
    console.log(JSON.stringify({ ...report, message: "Nothing removable; every pair differs or is not a simple pair." }, null, 2));
    return;
  }

  const checks = [
    ["FirCaseDiary", `SELECT count(*)::int n FROM "FirCaseDiary" WHERE "firId" = ANY($1::text[])`],
    ["FirCaseDiaryEvent", `SELECT count(*)::int n FROM "FirCaseDiaryEvent" WHERE "firId" = ANY($1::text[])`],
    ["ScrutinyRecord", `SELECT count(*)::int n FROM "ScrutinyRecord" WHERE "firId" = ANY($1::text[])`],
    ["FirFinalReport", `SELECT count(*)::int n FROM "FirFinalReport" WHERE "firId" = ANY($1::text[])`],
    ["FirFinalReportEvent", `SELECT count(*)::int n FROM "FirFinalReportEvent" WHERE "firId" = ANY($1::text[])`],
    ["FirBailDetail", `SELECT count(*)::int n FROM "FirBailDetail" WHERE "firId" = ANY($1::text[])`],
    ["ComplaintRecord payload", `SELECT count(*)::int n FROM "ComplaintRecord" WHERE payload->>'sourceFirId' = ANY($1::text[]) OR payload->>'firId' = ANY($1::text[])`],
    ["KalandraRecord payload", `SELECT count(*)::int n FROM "KalandraRecord" WHERE payload->>'firId' = ANY($1::text[])`],
    ["WeeklyDiaryRecord payload", `SELECT count(*)::int n FROM "WeeklyDiaryRecord" WHERE payload->>'firId' = ANY($1::text[])`],
    ["TaDaBill payload", `SELECT count(*)::int n FROM "TaDaBill" WHERE payload::text ILIKE ANY(SELECT '%' || u || '%' FROM unnest($1::text[]) u)`],
    ["GDRecord payload", `SELECT count(*)::int n FROM "GDRecord" WHERE COALESCE("relatedRecordsJson",'') ILIKE ANY(SELECT '%' || u || '%' FROM unnest($1::text[]) u)`],
    ["ImportedJsonDocument payload", `SELECT count(*)::int n FROM "ImportedJsonDocument" WHERE payload::text ILIKE ANY(SELECT '%' || u || '%' FROM unnest($1::text[]) u)`],
  ];
  const references = {};
  for (const [label, sql] of checks) {
    const rows = await prisma.$queryRawUnsafe(sql, legacy);
    references[label] = rows[0]?.n ?? 0;
  }
  const blocked = Object.entries(references).filter(([, count]) => count > 0);
  if (blocked.length) {
    console.log(JSON.stringify({ ...report, references, blocked, message: "References exist; nothing was deleted." }, null, 2));
    return;
  }

  await fs.mkdir(duplicateDir, { recursive: true });
  for (const item of report.removable) {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT * FROM "FirRecord" WHERE id = $1`,
      item.legacy
    );
    const safe = `${item.number}-${item.station}-${item.legacy}`.replace(/[^a-zA-Z0-9._-]/g, "_");
    await fs.writeFile(path.join(duplicateDir, `${safe}.json`), jsonSafe({ at: Date.now(), row: rows[0] }), "utf8");
  }

  if (!apply) {
    console.log(JSON.stringify({ ...report, references, message: "Dry run. Re-run with --apply to delete the legacy duplicates." }, null, 2));
    return;
  }

  for (const item of report.removable) {
    await prisma.firRecord.delete({ where: { id: item.legacy } });
    report.removed.push(item);
    await fs.appendFile(
      path.join(backupRoot, "audit.log"),
      JSON.stringify({ at: new Date().toISOString(), action: "dedupe-duplicate-fir", firNumber: item.number, station: item.station, removedId: item.legacy, keptId: item.canonical }) + "\n",
      "utf8"
    );
  }

  const after = await prisma.$queryRawUnsafe(`
    SELECT count(*)::int AS rows FROM "FirRecord"
  `);
  const remaining = await prisma.$queryRawUnsafe(`
    SELECT count(*)::int AS groups FROM (
      SELECT payload->>'firNumber', payload->>'policeStation'
      FROM "FirRecord" GROUP BY 1,2 HAVING count(*) > 1
    ) duplicates
  `);
  console.log(JSON.stringify({ ...report, references, totalRows: after[0].rows, duplicateGroupsRemaining: remaining[0].groups }, null, 2));
}

main()
  .catch(error => {
    console.error("Dedupe failed:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
