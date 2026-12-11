// Repairs FIR numbers that were allocated outside their station's register.
//
// Before the register-based numbering fix, a complaint converted to an FIR
// after an upload received FIR/0001/2026 while the station register already
// stood at FIR/0561/2026. This tool renumbers exactly those records — a number
// behind the station's highest number whose own date/time is after it, or a
// duplicated number — in date/time order, and carries the new number into every
// linked docket (complaint, reports, GD, snapshots).
//
//   node scripts/repair-fir-numbers.mjs                      # dry run, all stations
//   node scripts/repair-fir-numbers.mjs --station "Chandni"  # one station
//   node scripts/repair-fir-numbers.mjs --year 2026
//   node scripts/repair-fir-numbers.mjs --apply              # write
//
// The official register is never rewritten wholesale: only out-of-series
// records move, so uploaded/physical FIR numbers stay exactly as they are.
import { PrismaClient } from "@prisma/client";
import { loadEnv } from "./load-env.mjs";
import { applyRenumbering, planRenumbering } from "./fir-number-repair-lib.mjs";

loadEnv(process.cwd());

const apply = process.argv.includes("--apply");
const readArg = (name) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
};
const stationFilter = readArg("station");
const yearFilter = readArg("year");
const sweep = process.argv.includes("--all");

if (!process.env.POSTGRES_DATABASE_URL) {
  console.error("[fir-repair] POSTGRES_DATABASE_URL is not set.");
  process.exit(1);
}

// Renumbering is a case-identity change. Never sweep every register by accident:
// name the station/year whose dry run was reviewed, or say --all on purpose.
if (apply && !stationFilter && !yearFilter && !sweep) {
  console.error('[fir-repair] Refusing to renumber every station at once. Pass --station "<name>" (and/or --year) or --all.');
  process.exit(2);
}

const prisma = new PrismaClient();
const pad = (value, size) => String(value ?? "").padEnd(size);
const formatInstant = (record) => `${record.firDate || "?"} ${record.firTime || ""}`.trim();

async function main() {
  const rows = await prisma.$queryRaw`
    SELECT id, payload FROM "FirRecord" ORDER BY "position"`;
  const records = rows.map((row) => ({ ...row.payload, id: row.id }));
  const plan = planRenumbering(records, { station: stationFilter, year: yearFilter });

  // Every station register is covered, not only the one named on the command
  // line, so the operator can see the whole district in one dry run.
  console.log(`[fir-repair] ${apply ? "APPLY" : "DRY RUN"} — ${records.length} FIR records scanned across ${plan.groups.length} station register(s).`);
  const groups = [...plan.groups].sort((left, right) => left.station.localeCompare(right.station) || left.year - right.year);
  for (const group of groups) {
    const state = group.candidates ? `  → ${group.candidates} to repair` : "  ok";
    console.log(`  ${pad(group.station, 34)} ${group.year}  ${String(group.total).padStart(4)} records  highest ${pad(group.maxNumber, 16)}${state}`);
  }
  for (const warning of plan.warnings) console.log(`  ! ${warning}`);

  if (!plan.changes.length) {
    console.log("[fir-repair] Nothing to repair — every FIR number already follows its station register.");
    return;
  }

  console.log(`\n${plan.changes.length} record(s) to renumber:`);
  for (const change of plan.changes) {
    console.log(
      `  ${change.station} | ${pad(change.oldNumber, 16)} -> ${pad(change.newNumber, 16)} | ${pad(formatInstant(change), 20)} | ${change.complainantName || ""} | ${change.reason}`,
    );
  }
  if (!apply) {
    console.log("\n[fir-repair] Dry run only. Re-run with --apply to write the repair.");
    return;
  }

  const changed = await prisma.$transaction(async (tx) => applyRenumbering(tx, plan.changes, { log: (line) => console.log(line) }));

  console.log(`\n[fir-repair] Applied ${changed.length} renumbering(s).`);
  for (const { change, linked } of changed) {
    const total = Object.values(linked).reduce((sum, value) => sum + Number(value || 0), 0);
    console.log(`  ${change.oldNumber} -> ${change.newNumber} (${change.station}); ${total} linked row(s) updated`);
  }

  const verify = await prisma.$queryRawUnsafe(
    `SELECT id, payload->>'firNumber' AS "firNumber" FROM "FirRecord" WHERE id = ANY($1::text[]) ORDER BY payload->>'firNumber'`,
    changed.map(({ change }) => change.id),
  );
  for (const row of verify) console.log(`  verified ${row.id} = ${row.firNumber}`);
}

try {
  await main();
} catch (error) {
  console.error("[fir-repair] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
