// Loads the signed IIF-I PDFs of PS Industrial Sector 29 Panipat for
// 06-09 Dec 2026 (FIR/0478/2026 - FIR/0486/2026) from
// prisma/ind29-2026-0478-0486-seed.json into the FirRecord table.
//
// The register of that station stands at FIR/0477/2026, so the seed continues
// the same series. A FIR that already exists (same id, or same number at the
// same station) is merged into the existing row instead of duplicated: the
// row keeps its position, assignment, timeline and any uploaded documents.
//
//   npm run db:load-ind29               # dry run
//   npm run db:load-ind29 -- --apply    # write
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";

loadEnv(process.cwd());

const stationKey = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

function columnsFromPayload(payload) {
  const firNumber = String(payload.firNumber || "").trim();
  const yearMatch = firNumber.match(/\/(\d{4})$/);
  const year = String(payload.firYear || (yearMatch ? yearMatch[1] : "")).trim();
  const date = String(payload.firDate || payload.registrationDate || "").trim().slice(0, 10);
  return {
    district: String(payload.district || "").trim() || null,
    policeStation: String(payload.policeStation || "").trim() || null,
    registrationNumber: firNumber || null,
    registrationDate: date || null,
    registrationYear: year || null,
    status: String(payload.status || "").trim() || null,
  };
}

// Existing entries are never dropped by a re-run: the seed document (the
// signed IIF-I PDF) is added or refreshed, everything else stays.
function mergeById(existing, incoming) {
  const previous = Array.isArray(existing) ? existing : [];
  const seeded = Array.isArray(incoming) ? incoming : [];
  const ids = new Set(seeded.map((entry) => entry?.id));
  return [...seeded, ...previous.filter((entry) => !ids.has(entry?.id))];
}

// A re-run must not undo work done in the app after the import: a case already
// assigned to an officer keeps that officer, and the timeline/audit entries
// added since the load survive.
const ASSIGNMENT_KEYS = [
  "assignedIoId", "assignedIoName", "assignedIoRank", "assignedIoBeltNumber", "assignedIoPno",
  "assignedIoPhone", "assignedAt", "assignedDirections", "ioAssignmentPending", "trackingState",
];

export async function loadInd29Seed(prisma, options = {}) {
  const apply = options.apply === true;
  const log = options.log || (() => {});
  const seedPath = path.join(process.cwd(), "prisma", "ind29-2026-0478-0486-seed.json");
  if (!fs.existsSync(seedPath)) throw new Error(`${seedPath} not found`);
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  log(`[ind29] seed records: ${seed.length}${apply ? "" : " (dry run)"}`);

  const summary = { inserted: 0, merged: 0, skipped: 0, numbers: [] };
  const maxRow = await prisma.$queryRaw`SELECT COALESCE(MAX("position"), 0)::bigint AS max FROM "FirRecord"`;
  let nextPosition = BigInt(maxRow[0]?.max ?? 0) + 1n;

  for (const record of seed) {
    const payload = record.payload || {};
    const firNumber = String(payload.firNumber || record.registrationNumber || "").trim();
    const policeStation = String(payload.policeStation || record.policeStation || "").trim();
    if (!record.id || !firNumber) {
      summary.skipped += 1;
      log(`  skip   ${record.id || "(no id)"} — missing id/firNumber`);
      continue;
    }

    const byId = await prisma.firRecord.findUnique({ where: { id: record.id }, select: { id: true, position: true, payload: true } });
    const byNumber = byId ? [] : await prisma.$queryRaw`
      SELECT id, "position", payload FROM "FirRecord"
       WHERE payload->>'firNumber' = ${firNumber}
         AND lower(regexp_replace(COALESCE(payload->>'policeStation',''), '[^a-zA-Z0-9]+', ' ', 'g')) = ${stationKey(policeStation)}
       LIMIT 1`;
    const existing = byId || byNumber[0];

    if (existing) {
      const merged = JSON.parse(JSON.stringify({ ...(existing.payload || {}), ...payload }));
      merged.documents = mergeById(existing.payload?.documents, payload.documents);
      merged.timeline = mergeById(existing.payload?.timeline, payload.timeline);
      merged.auditTrail = mergeById(existing.payload?.auditTrail, payload.auditTrail);
      const alreadyAssigned = Boolean(existing.payload?.assignedIoId || existing.payload?.assignedIoName);
      if (alreadyAssigned) {
        for (const key of ASSIGNMENT_KEYS) {
          if (existing.payload && key in existing.payload) merged[key] = existing.payload[key];
        }
      }
      if (apply) {
        await prisma.firRecord.update({ where: { id: existing.id }, data: { payload: merged, ...columnsFromPayload(merged) } });
      }
      summary.merged += 1;
      summary.numbers.push(`${firNumber} merged`);
      log(`  update ${existing.id} (${firNumber}) — kept existing assignment/documents`);
      continue;
    }

    if (apply) {
      await prisma.firRecord.create({
        data: {
          id: record.id,
          position: nextPosition,
          payload,
          ...columnsFromPayload(payload),
        },
      });
    }
    nextPosition += 1n;
    summary.inserted += 1;
    summary.numbers.push(firNumber);
    log(`  insert ${record.id} (${firNumber}, ${payload.firDate} ${payload.firTime}, ${payload.complainantName || ""})`);
  }

  const counts = await prisma.$queryRaw`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE payload->>'policeStation' = 'PS Industrial Sector 29 Panipat')::int AS station
      FROM "FirRecord"`;
  log(`[ind29] ${apply ? "done" : "would apply"}: inserted=${summary.inserted} merged=${summary.merged} skipped=${summary.skipped}`);
  log(`[ind29] FirRecord total=${counts[0].total} station=${counts[0].station}`);
  return summary;
}

async function main() {
  const apply = process.argv.includes("--apply");
  const prisma = new PrismaClient();
  try {
    await loadInd29Seed(prisma, { apply, log: (line) => console.log(line) });
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("[ind29] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
