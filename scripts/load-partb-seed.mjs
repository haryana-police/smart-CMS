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

// Station names arrive both as display names and as legacy `p_s` codes, so two
// spellings are the same register when they share a distinctive name token.
const GENERIC_STATION_TOKENS = new Set(["ps", "police", "station", "dst", "district", "har", "haryana", "pnp", "panipat", "kurukshetra", "gurugram", "rewari"]);
const stationTokens = (value) =>
  String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !GENERIC_STATION_TOKENS.has(token));
function stationFingerprint(value) {
  const text = String(value || "").toLowerCase();
  if (!text.trim()) return "";
  if (text.includes("chandni")) return "CBG";
  if (text.includes("cyber") || text.includes("cyb")) return "CYB";
  if (text.includes("industrial") || text.includes("sector 29") || text.includes("sector-29") || text.includes("ind29") || text.includes("s29")) return "S29";
  if (text.includes("model town")) return "MTN";
  if (text.includes("women")) return "WMN";
  if (text.includes("thanesar")) return "THN";
  if (text.includes("sector 14") || text.includes("sector-14") || text.includes("s14")) return "S14";
  return stationTokens(text).sort().join(" ");
}
const sameStation = (left, right) => {
  const a = stationFingerprint(left);
  const b = stationFingerprint(right);
  return Boolean(a) && a === b;
};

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
  const year = String(
    payload.firYear || (/\/(\d{4})\s*$/.exec(String(firNumber)) || [])[1] || ""
  ).trim();

  const byId = await prisma.firRecord.findUnique({
    where: { id: record.id },
    select: { id: true, position: true, payload: true },
  });

  // Match by id first, then by number at the same station. Station spelling may
  // differ between imports ("PS Chandni Bagh Panipat" vs the legacy p_s code), so
  // candidates are compared by their distinctive name tokens.
  const candidates = byId || !firNumber
    ? []
    : await prisma.$queryRaw`
        SELECT id, "position", payload FROM "FirRecord"
         WHERE payload->>'firNumber' = ${firNumber}
           AND (${year} = '' OR COALESCE(payload->>'firYear','') = ${year})`;
  const byNumber =
    byId ? null : candidates.find(row => sameStation(row.payload?.policeStation, policeStation)) || null;

  const existing =
    byId ||
    byNumber;

  // The same number already sits at this station under another spelling that this
  // seed cannot merge safely. Inserting would create the duplicate-number pair we
  // had to clean up, so refuse instead. A number at a genuinely different station
  // is a different register and stays allowed.
  if (!existing) {
    const collision = candidates[0];
    if (collision && sameStation(collision.payload?.policeStation, policeStation)) {
      skipped += 1;
      console.log(
        `  skip   ${record.id} (${firNumber}) — number already used by ${collision.id} at ${collision.payload?.policeStation}`
      );
      continue;
    }
  }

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
