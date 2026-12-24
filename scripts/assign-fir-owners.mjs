// Backfill owner (createdById/createdByName) for FIR rows that came from seed
// files before the seed loader had the SHO-owner default.
//
// Rule: the active SHO of the FIR's police station becomes the owner. A row
// that already has a live app user as owner is never touched (the creator flow
// stays exactly as it is). A stale/pre-HRMS owner id is replaced by the SHO.
//
//   node scripts/assign-fir-owners.mjs            # dry run
//   node scripts/assign-fir-owners.mjs --apply    # write
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import {
  loadActiveShoIndex,
  loadUserIdSet,
  resolveStationSho,
  withSeedShoOwner,
} from "./fir-owner-defaults.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();

try {
  const shoIndex = await loadActiveShoIndex(prisma);
  const validUserIds = await loadUserIdSet(prisma);
  const rows = await prisma.$queryRawUnsafe(`
    SELECT id,
           payload->>'policeStation' AS station,
           payload->>'firNumber' AS "firNumber",
           payload->>'createdById' AS "ownerId",
           payload->>'createdByName' AS "ownerName"
      FROM "FirRecord"
     ORDER BY id
  `);

  const targets = [];
  const noSho = [];
  let withOwner = 0;

  for (const row of rows) {
    const ownerId = String(row.ownerId || "").trim();
    if (ownerId && validUserIds.has(ownerId)) {
      withOwner += 1;
      continue;
    }
    const sho = resolveStationSho(shoIndex, row.station || "");
    if (!sho) {
      noSho.push(row);
      continue;
    }
    targets.push({ row, sho });
  }

  const byStation = new Map();
  for (const { row, sho } of targets) {
    const key = `${row.station || "(no station)"} -> ${sho.fullName} (${sho.pno || sho.id})`;
    byStation.set(key, (byStation.get(key) || 0) + 1);
  }

  console.log(`[fir-owners] FIRs total=${rows.length} already-owned=${withOwner} to-assign=${targets.length} no-SHO=${noSho.length}`);
  for (const [key, count] of [...byStation.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(count).padStart(4)}  ${key}`);
  }
  if (noSho.length) {
    const groups = new Map();
    for (const row of noSho) groups.set(row.station || "(no station)", (groups.get(row.station || "(no station)") || 0) + 1);
    for (const [station, count] of groups) {
      console.log(`  skip  ${String(count).padStart(4)}  ${station} — no active SHO found`);
    }
  }
  if (shoIndex.duplicates.length) {
    for (const dup of shoIndex.duplicates) {
      console.log(`  note: multiple active SHOs at ${dup.key} — picked ${dup.chosen.fullName} (${dup.chosen.pno || dup.chosen.id})`);
    }
  }

  if (!apply) {
    console.log("[fir-owners] dry run — no database changes. Re-run with --apply to write.");
  } else {
    let updated = 0;
    let skipped = 0;
    for (const { row, sho } of targets) {
      const full = await prisma.$queryRawUnsafe(`SELECT payload FROM "FirRecord" WHERE id = $1`, row.id);
      const payload = full[0]?.payload;
      if (!payload) {
        skipped += 1;
        continue;
      }
      const ownership = withSeedShoOwner(payload, sho, { recordId: row.id, validUserIds });
      if (!ownership.assigned) {
        skipped += 1;
        continue;
      }
      await prisma.$executeRawUnsafe(
        `UPDATE "FirRecord" SET payload = $2::jsonb WHERE id = $1`,
        row.id,
        JSON.stringify(ownership.payload),
      );
      updated += 1;
    }
    console.log(`[fir-owners] done: updated=${updated} skipped=${skipped}`);
    const after = await prisma.$queryRawUnsafe(`
      SELECT count(*) FILTER (WHERE payload->>'createdById' IS NULL OR payload->>'createdById' = '')::int AS no_owner,
             count(*)::int AS total
        FROM "FirRecord"
    `);
    console.log(`[fir-owners] after: no_owner=${after[0].no_owner} total=${after[0].total}`);
  }
} finally {
  await prisma.$disconnect();
}
