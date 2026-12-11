// Load the 26 Part B FIRs from prisma/partb-seed.json into the FirRecord table.
//
// Some of these FIRs already exist in the register (came from the main snapshot),
// just without the Part B tracking state / documents. Loading them naively would
// create a second row with the same FIR number, so this script:
//   * matches an existing row by id, else by (firNumber + policeStation)
//   * merges the seed payload onto that row, keeping its id, position and any
//     assignment fields the seed does not carry
//   * inserts only the FIRs that are genuinely new
//
//   npm run db:load-partb              # dry run
//   npm run db:load-partb -- --apply   # write
import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { normalizeFirPayload } from "./fir-record-payload.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const prisma = new PrismaClient();
const seedPath = path.join(process.cwd(), "prisma", "partb-seed.json");

if (!fs.existsSync(seedPath)) {
  console.error(`[partb] ${seedPath} not found`);
  process.exit(1);
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
console.log(`[partb] seed records: ${seed.length}${apply ? "" : " (dry run)"}`);

let updated = 0;
let inserted = 0;
let skipped = 0;

// The FirRecord columns are plain (the snapshot restore fills them from the
// payload), so a seed row must carry them too — otherwise the FIR shows up with
// a blank station and never appears in any station register.
function columnsFromPayload(payload) {
  const firNumber = String(payload.firNumber || "").trim();
  const yearMatch = firNumber.match(/\/(\d{4})$/);
  const year = String(payload.firYear || (yearMatch ? yearMatch[1] : "")).trim();
  const date = String(payload.firDate || payload.registrationDate || "").trim().slice(0, 10);
  return {
    district: String(payload.district || "").trim().toUpperCase() || null,
    policeStation: String(payload.policeStation || "").trim() || null,
    registrationNumber: firNumber || null,
    registrationDate: date || null,
    registrationYear: year || null,
    status: String(payload.status || "").trim() || null,
  };
}

for (const record of seed) {
  const payload = normalizeFirPayload(record.payload || {});
  const firNumber = payload.firNumber || record.registrationNumber || "";
  const policeStation = payload.policeStation || record.policeStation || "";

  const byId = await prisma.firRecord.findUnique({
    where: { id: record.id },
    select: { id: true, position: true, payload: true },
  });

  const existing =
    byId ||
    (
      await prisma.$queryRaw`
        SELECT id, "position", payload FROM "FirRecord"
         WHERE payload->>'firNumber' = ${firNumber}
           AND payload->>'policeStation' = ${policeStation}
         LIMIT 1`
    )[0];

  if (existing) {
    const merged = JSON.parse(JSON.stringify({ ...(existing.payload || {}), ...payload }));
    if (apply) {
      await prisma.firRecord.update({
        where: { id: existing.id },
        data: { payload: merged, ...columnsFromPayload(merged) },
      });
    }
    updated += 1;
    console.log(`  update ${existing.id} ← ${record.id} (${firNumber}, ${payload.trackingState})`);
    continue;
  }

  if (!record.id || !firNumber) {
    skipped += 1;
    console.log(`  skip   ${record.id || "(no id)"} — missing id/firNumber`);
    continue;
  }

  if (apply) {
    await prisma.firRecord.create({
      data: {
        id: record.id,
        position: BigInt(record.position ?? Date.now()),
        payload: JSON.parse(JSON.stringify(payload)),
        ...columnsFromPayload(payload),
      },
    });
  }
  inserted += 1;
  console.log(`  insert ${record.id} (${firNumber}, ${payload.trackingState})`);
}

console.log(
  `[partb] ${apply ? "done" : "would apply"}: updated=${updated} inserted=${inserted} skipped=${skipped}`,
);

if (apply) {
  const counts = await prisma.$queryRaw`
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE payload->>'trackingState' LIKE 'PART_B%')::int AS partb
      FROM "FirRecord"`;
  console.log(`[partb] FirRecord total=${counts[0].total} partB=${counts[0].partb}`);
  const dupes = await prisma.$queryRaw`
    SELECT payload->>'firNumber' AS fn, payload->>'policeStation' AS ps, count(*)::int AS n
      FROM "FirRecord"
     GROUP BY 1, 2 HAVING count(*) > 1 LIMIT 5`;
  console.log(`[partb] duplicate-fir-number groups: ${dupes.length}${dupes.length ? " " + JSON.stringify(dupes) : ""}`);
}

await prisma.$disconnect();
