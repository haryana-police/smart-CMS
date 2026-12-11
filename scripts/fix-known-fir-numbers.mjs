// One-shot, idempotent correction of FIR numbers that were issued outside the
// station register before the register-based numbering fix.
//
// It runs from the start script on every deploy, but only acts when the old
// number still belongs to the case registered on that date; once a mapping has
// been applied (or renamed by hand) the script does nothing. Every reference
// (complaint chip, IIF documents, reports, Roznamcha, snapshots) is updated in
// the same transaction by the shared repair library.
//
//   node scripts/fix-known-fir-numbers.mjs            # apply
//   node scripts/fix-known-fir-numbers.mjs --dry-run  # show what would change
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { applyRenumbering } from "./fir-number-repair-lib.mjs";

loadEnv(process.cwd());

// old number -> the number the station register actually gave the case.
const MAPPINGS = [
  { station: "PS Chandni Bagh Panipat", date: "2026-12-09", old: "FIR/0001/2026", next: "FIR/0567/2026", who: "MAMTA (DASTI/4205/2026)" },
  { station: "PS Chandni Bagh Panipat", date: "2026-12-10", old: "FIR/0002/2026", next: "FIR/0568/2026", who: "SACHIN (4212 DASTI)" },
  { station: "PS Cyber Crime Panipat", date: "2026-12-09", old: "FIR/0001/2026", next: "FIR/0150/2026", who: "manish" },
  { station: "PS Cyber Crime Panipat", date: "2026-12-09", old: "FIR/0002/2026", next: "FIR/0151/2026", who: "sudhir choudhary" },
  { station: "PS Cyber Crime Panipat", date: "2026-12-09", old: "FIR/0003/2026", next: "FIR/0152/2026", who: "manoj" },
];

const stationNorm = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function plan(tx, log) {
  const rows = await tx.$queryRaw`
    SELECT id, payload->>'firNumber' AS "firNumber", payload->>'policeStation' AS "policeStation",
           payload->>'firDate' AS "firDate", payload->>'firTime' AS "firTime",
           payload->>'complainantName' AS "complainantName"
      FROM "FirRecord"`;
  const changes = [];
  for (const mapping of MAPPINGS) {
    const record = rows.find((row) =>
      row.firNumber === mapping.old &&
      stationNorm(row.policeStation) === stationNorm(mapping.station) &&
      String(row.firDate || "").startsWith(mapping.date));
    if (!record) continue; // already corrected (or a different case now holds the number)
    if (rows.some((row) => row.firNumber === mapping.next && stationNorm(row.policeStation) === stationNorm(mapping.station))) {
      log(`[fir-fix] ${mapping.next} is already used at ${mapping.station}; skipped ${mapping.old}.`);
      continue;
    }
    changes.push({
      id: record.id,
      station: mapping.station,
      year: Number(/(\d{4})\s*$/.exec(mapping.next)?.[1]) || 2026,
      oldNumber: mapping.old,
      newNumber: mapping.next,
      firDate: record.firDate,
      firTime: record.firTime,
      complainantName: record.complainantName,
      reason: `station register entry ${mapping.next} (${mapping.who})`,
    });
  }
  return changes;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const prisma = new PrismaClient();
  try {
    const log = (line) => console.log(line);
    if (dryRun) {
      const changes = await plan(prisma, log);
      if (!changes.length) return log("[fir-fix] nothing to fix");
      for (const change of changes) log(`[fir-fix] would move ${change.oldNumber} -> ${change.newNumber} (${change.complainantName}, ${change.station})`);
      return;
    }
    const changed = await prisma.$transaction(async (tx) => {
      const changes = await plan(tx, log);
      if (!changes.length) return [];
      return applyRenumbering(tx, changes, { log });
    });
    if (!changed.length) log("[fir-fix] nothing to fix");
    else for (const { change } of changed) log(`[fir-fix] ${change.oldNumber} -> ${change.newNumber} (${change.complainantName || ""}, ${change.station})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("[fir-fix] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
