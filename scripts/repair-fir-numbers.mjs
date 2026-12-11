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
const readAll = (name) => process.argv.flatMap((arg, index) => {
  if (arg === `--${name}`) return process.argv[index + 1] ? [process.argv[index + 1]] : [];
  if (arg.startsWith(`--${name}=`)) return [arg.slice(name.length + 3)];
  return [];
}).filter(Boolean);
const stationFilter = readArg("station");
const yearFilter = readArg("year");
const sweep = process.argv.includes("--all");
// --map "FIR/0001/2026=FIR/0567/2026" forces one case onto a named number when
// the automatic rule cannot see the case (e.g. a later-dated entry in the
// register hides the frontier). Same safety and reference updates as the plan.
const manualMaps = readAll("map");

if (!process.env.POSTGRES_DATABASE_URL) {
  console.error("[fir-repair] POSTGRES_DATABASE_URL is not set.");
  process.exit(1);
}

// Renumbering is a case-identity change. Never sweep every register by accident:
// name the station/year whose dry run was reviewed, or say --all on purpose.
if (apply && !stationFilter && !yearFilter && !sweep && !manualMaps.length) {
  console.error('[fir-repair] Refusing to renumber every station at once. Pass --station "<name>" (and/or --year) or --all.');
  process.exit(2);
}
if (manualMaps.length && !stationFilter) {
  console.error('[fir-repair] --map needs --station "<name>" so a FIR/0001/2026 of another station is not touched.');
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

  // Manual mappings run alongside the automatic plan.
  const stationNorm = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const manual = [];
  for (const entry of manualMaps) {
    const [oldPart, newNumber] = String(entry).split("=").map((part) => part?.trim());
    // "FIR/0001/2026@2026-12-09" pins one of several records sharing a number.
    const [oldNumber, pinnedDate] = String(oldPart || "").split("@").map((part) => part?.trim());
    if (!oldNumber || !newNumber) throw new Error(`--map expects OLD=NEW, got "${entry}"`);
    if (!/^FIR\/\d{1,4}\/\d{4}$/.test(newNumber)) throw new Error(`--map new number must look like FIR/0567/2026, got "${newNumber}"`);
    const sameNumber = records.filter((row) =>
      String(row.firNumber) === oldNumber &&
      stationNorm(row.policeStation).includes(stationNorm(stationFilter)));
    const pinned = pinnedDate ? sameNumber.filter((row) => String(row.firDate || "").startsWith(pinnedDate)) : sameNumber;
    if (!pinned.length) throw new Error(`${oldNumber}${pinnedDate ? ` dated ${pinnedDate}` : ""} not found at a station matching "${stationFilter}"`);
    // When a number was reused, the case registered last is the wrong one.
    const record = pinned.length === 1
      ? pinned[0]
      : [...pinned].sort((left, right) => `${right.firDate} ${right.firTime}`.localeCompare(`${left.firDate} ${left.firTime}`))[0];
    if (pinned.length > 1) console.log(`  ! ${oldNumber} appears ${pinned.length} times at ${record.policeStation}; using the latest (${record.firDate} ${record.firTime}, ${record.id}).`);
    if (records.some((row) => String(row.firNumber) === newNumber && stationNorm(row.policeStation) === stationNorm(record.policeStation) && row.id !== record.id)) {
      throw new Error(`${newNumber} is already used at ${record.policeStation}`);
    }
    const planned = plan.changes.find((change) => change.id === record.id);
    if (planned) {
      if (planned.newNumber !== newNumber) throw new Error(`${oldNumber} is already planned for ${planned.newNumber}; remove the --map or match it`);
      continue;
    }
    manual.push({
      id: record.id,
      station: record.policeStation,
      year: Number(/(\d{4})\s*$/.exec(newNumber)?.[1]) || Number(record.firYear),
      oldNumber,
      newNumber,
      firDate: record.firDate,
      firTime: record.firTime,
      complainantName: record.complainantName,
      reason: "manual mapping",
    });
  }
  const changes = [...plan.changes, ...manual];

  // Every station register is covered, not only the one named on the command
  // line, so the operator can see the whole district in one dry run.
  console.log(`[fir-repair] ${apply ? "APPLY" : "DRY RUN"} — ${records.length} FIR records scanned across ${plan.groups.length} station register(s).`);
  const groups = [...plan.groups].sort((left, right) => left.station.localeCompare(right.station) || left.year - right.year);
  for (const group of groups) {
    const state = group.candidates ? `  → ${group.candidates} to repair` : "  ok";
    console.log(`  ${pad(group.station, 34)} ${group.year}  ${String(group.total).padStart(4)} records  highest ${pad(group.maxNumber, 16)}${state}`);
  }
  for (const warning of plan.warnings) console.log(`  ! ${warning}`);

  if (!changes.length) {
    console.log("[fir-repair] Nothing to repair — every FIR number already follows its station register.");
    return;
  }

  console.log(`\n${changes.length} record(s) to renumber:`);
  for (const change of changes) {
    console.log(
      `  ${change.station} | ${pad(change.oldNumber, 16)} -> ${pad(change.newNumber, 16)} | ${pad(formatInstant(change), 20)} | ${change.complainantName || ""} | ${change.reason}`,
    );
  }
  if (!apply) {
    console.log("\n[fir-repair] Dry run only. Re-run with --apply to write the repair.");
    return;
  }

  const changed = await prisma.$transaction(async (tx) => applyRenumbering(tx, changes, { log: (line) => console.log(line) }));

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
