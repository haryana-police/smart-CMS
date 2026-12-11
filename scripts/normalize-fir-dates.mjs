// Normalises FIR registration dates that were stored as DD/MM/YYYY.
//
// The reporting columns of FirRecord are generated from the payload
// (`left(payload->>'firDate', 10)` / `left(..., 4)`), so a record imported with
// the Indian date style keeps registrationDate "01/01/2025" and registrationYear
// "01/0" — it then falls out of every year filter, the station register frontier
// and the next-number calculation.
//
//   node scripts/normalize-fir-dates.mjs           # dry run
//   node scripts/normalize-fir-dates.mjs --apply   # write
//
// Only the three date keys that feed the columns are rewritten, and only when
// the value really is a DD/MM/YYYY (or DD-MM-YYYY) date — an ISO date, an empty
// value or anything ambiguous is left untouched and reported.
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();
const DATE_FIELDS = ["firDate", "registrationDate", "dateOfRegistration"];
const BATCH = 200;

const isoFromDayFirst = (value) => {
  const text = String(value || "").trim();
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return null; // already ISO
  const match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
};

async function main() {
  const rows = await prisma.firRecord.findMany({
    select: { id: true, position: true, payload: true },
    orderBy: { position: "asc" },
  });

  const updates = [];
  const samples = [];
  const skipped = [];

  for (const row of rows) {
    const payload = row.payload || {};
    const changed = {};
    for (const field of DATE_FIELDS) {
      const next = isoFromDayFirst(payload[field]);
      if (next) changed[field] = next;
    }
    if (Object.keys(changed).length) {
      updates.push({ id: row.id, payload: { ...payload, ...changed } });
      if (samples.length < 5) samples.push(`${row.id}: ${JSON.stringify(changed)}`);
      continue;
    }
    const raw = String(payload.firDate || "").trim();
    if (!raw) skipped.push(`${row.id}: no firDate`);
  }

  console.log(`[fir-dates] scanned ${rows.length} records — ${updates.length} to normalise`);
  for (const line of samples) console.log(`  e.g. ${line}`);
  for (const line of skipped) console.log(`  ! ${line} (cannot derive a date, left alone)`);

  if (!apply) {
    console.log("[fir-dates] Dry run only. Re-run with --apply to write.");
    return;
  }
  for (let index = 0; index < updates.length; index += BATCH) {
    const batch = updates.slice(index, index + BATCH);
    for (const item of batch) {
      await prisma.firRecord.update({ where: { id: item.id }, data: { payload: item.payload } });
    }
  }
  const after = await prisma.$queryRaw`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE "registrationYear" ~ '^[0-9]{4}$')::int AS ok
      FROM "FirRecord"`;
  console.log(`[fir-dates] done — ${updates.length} records rewritten; registrationYear readable for ${after[0].ok}/${after[0].total}`);
}

main()
  .catch((error) => {
    console.error("[fir-dates] failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
