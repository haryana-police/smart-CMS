// Shared loader for station FIR seeds (signed IIF-I PDFs imported as case rows).
//
// A seed is an array of { id, position, payload, district, policeStation,
// registrationNumber, registrationDate, registrationYear, status }. Loading is
// idempotent: a FIR that already exists (same id, or same number at the same
// station) is merged into its row, keeping the officer assignment, timeline,
// audit trail and uploaded documents that the app added after the import.
//
// Number collisions: an app-created case (one converted from a complaint) that
// already sits on a number of this seed is moved to the next free number of the
// same station/year - with its complaint chip, documents and Roznamcha entry -
// before the official case takes that number. A collision with any other record
// aborts the load instead of overwriting it.
import fs from "node:fs";
import { applyRenumbering } from "./fir-number-repair-lib.mjs";
import {
  loadActiveShoIndex,
  loadUserIdSet,
  resolveStationSho,
  withSeedShoOwner,
} from "./fir-owner-defaults.mjs";

const stationKey = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Display names and legacy `p_s` codes describe the same register when they share
// a distinctive station-name token ("chandni", "cyber", ...).
const GENERIC_STATION_TOKENS = new Set(["ps", "police", "station", "dst", "district", "har", "haryana", "pnp", "panipat", "kurukshetra", "gurugram", "rewari"]);
const stationTokens = (value) =>
  String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !GENERIC_STATION_TOKENS.has(token));
const stationFingerprint = (value) => {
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
};
const sameStation = (left, right) => {
  const a = stationFingerprint(left);
  const b = stationFingerprint(right);
  return Boolean(a) && a === b;
};

export function columnsFromPayload(payload) {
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

// The reporting columns are GENERATED ALWAYS from payload on the schema the
// restore dump creates (payload ->> 'district', 'policeStation', 'firNumber',
// 'firDate', 'status'), so writing them explicitly fails the whole load with
// PostgresError 428C9 "cannot insert a non-DEFAULT value into column". A
// `prisma db push` database keeps them as plain columns instead, where they do
// have to be written. Ask the database which shape it is and only send the
// columns it accepts.
async function writableReportingColumns(db) {
  const rows = await db.$queryRaw`
    SELECT column_name AS "name", is_generated AS "generated"
      FROM information_schema.columns
     WHERE table_name = 'FirRecord'
       AND column_name IN ('district','policeStation','registrationNumber','registrationDate','registrationYear','status')`;
  const generated = new Set(rows.filter((row) => row.generated === "ALWAYS").map((row) => row.name));
  const keys = Object.keys(columnsFromPayload({}));
  return new Set(keys.filter((key) => !generated.has(key)));
}

// Existing entries are never dropped by a re-run: the seed document (the signed
// IIF-I PDF) is added or refreshed, everything else stays.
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

const yearOf = (record) => {
  const direct = Number(record?.payload?.firYear ?? record?.registrationYear);
  if (Number.isInteger(direct) && direct >= 1900) return direct;
  const fromNumber = /\/(\d{4})\s*$/.exec(String(record?.payload?.firNumber || record?.registrationNumber || ""));
  return fromNumber ? Number(fromNumber[1]) : NaN;
};
const sequenceOf = (firNumber) => {
  const match = /\/(\d+)\//.exec(String(firNumber || ""));
  return match ? Number(match[1]) : NaN;
};
const pad = (value) => String(value).padStart(4, "0");

// A register-wide read in ONE detoasting pass. The per-group/per-record queries
// (payload->>'firNumber' …) force Postgres to detoast every payload on every
// lookup, which turns a 4,000-record seed into ~4,000 full scans (~1 row/s).
async function preloadRegister(db) {
  const rows = await db.$queryRaw`
    SELECT id,
           payload->>'firNumber' AS "firNumber",
           payload->>'policeStation' AS "policeStation",
           payload->>'firYear' AS "firYear",
           payload->>'firDate' AS "firDate",
           payload->>'firTime' AS "firTime",
           payload->>'sourceComplaintId' AS "sourceComplaintId"
      FROM "FirRecord"`;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const byNumber = new Map();
  for (const row of rows) {
    const number = String(row.firNumber || "").trim();
    if (!number) continue;
    if (!byNumber.has(number)) byNumber.set(number, []);
    byNumber.get(number).push(row);
  }
  return { rows, byId, byNumber };
}

async function loadWithin(db, seed, { apply, overwrite, log, label, onlyMissing = false }) {
  const summary = { inserted: 0, merged: 0, moved: 0, skipped: 0, owned: 0, numbers: [], moves: [] };
  const maxRow = await db.$queryRaw`SELECT COALESCE(MAX("position"), 0)::bigint AS max FROM "FirRecord"`;
  let nextPosition = BigInt(maxRow[0]?.max ?? 0) + 1n;
  const writable = await writableReportingColumns(db);
  // `onlyMissing` (startup path, `--ensure`): rows whose id already exists are
  // left untouched instead of re-merged, and new rows go in through batched
  // createMany. A database that already carries the register is a fast no-op.
  const preloaded = onlyMissing ? await preloadRegister(db) : null;
  const pendingInserts = [];
  // Seed-loaded FIRs default to the active SHO of their police station as
  // owner, so the normal "creator can always edit" flow works for them.
  const shoIndex = await loadActiveShoIndex(db);
  const validUserIds = await loadUserIdSet(db);
  if (shoIndex.duplicates.length) {
    log(
      `  note: multiple active SHOs at ${shoIndex.duplicates
        .map((entry) => `${entry.key} (picked ${entry.chosen.fullName})`)
        .join(", ")} — picked one deterministically`,
    );
  }
  const columnData = (payload) =>
    Object.fromEntries(
      Object.entries(columnsFromPayload(payload)).filter(([key]) => writable.has(key)),
    );

  // Group the seed by station + year, because numbers are allocated per register.
  const groups = new Map();
  for (const record of seed) {
    const payload = record.payload || {};
    const station = String(payload.policeStation || record.policeStation || "").trim();
    const year = yearOf(record);
    const key = `${stationKey(station)}|${year}`;
    if (!groups.has(key)) groups.set(key, { station, year, records: [] });
    groups.get(key).records.push(record);
  }

  for (const group of groups.values()) {
    const rows = preloaded
      ? preloaded.rows.filter(
          (row) =>
            String(row.firYear ?? "") === String(group.year) &&
            stationKey(row.policeStation) === stationKey(group.station),
        )
      : await db.$queryRaw`
      SELECT id, payload->>'firNumber' AS "firNumber", payload->>'policeStation' AS "policeStation",
             payload->>'sourceComplaintId' AS "sourceComplaintId", payload->>'firDate' AS "firDate",
             payload->>'firTime' AS "firTime"
        FROM "FirRecord"
       WHERE payload->>'firYear' = ${String(group.year)}`;
    const register = preloaded
      ? rows
      : rows.filter((row) => stationKey(row.policeStation) === stationKey(group.station));
    const stationSho = resolveStationSho(shoIndex, group.station);
    if (!stationSho) {
      log(`  note: no active SHO for ${group.station} — seed rows there stay without an owner`);
    }

    const seedSequences = group.records.map((record) => sequenceOf(record.payload?.firNumber)).filter(Number.isFinite);
    const registerSequences = register.map((row) => sequenceOf(row.firNumber)).filter(Number.isFinite);
    let nextFree = Math.max(0, ...seedSequences, ...registerSequences) + 1;

    // 1. Find seed rows whose number is currently held by another case.
    const byNumber = new Map(register.map((row) => [row.firNumber, row]));
    const moves = [];
    for (const record of group.records) {
      const payload = record.payload || {};
      const number = String(payload.firNumber || "").trim();
      const existing = byNumber.get(number);
      if (!existing || existing.id === record.id) continue;
      if (!existing.sourceComplaintId) {
        throw new Error(
          `${number} at ${group.station} is already used by case ${existing.id} (${existing.firDate || "no date"}). ` +
          `Refusing to overwrite it; renumber that case first.`,
        );
      }
      moves.push({ existing, number });
    }
    // Move the complaint-derived cases in date/time order, above every seed number.
    moves.sort((left, right) => `${left.existing.firDate} ${left.existing.firTime}`.localeCompare(`${right.existing.firDate} ${right.existing.firTime}`));
    const changes = moves.map(({ existing, number }) => ({
      id: existing.id,
      station: group.station,
      year: group.year,
      oldNumber: number,
      newNumber: `FIR/${pad(nextFree++)}/${group.year}`,
      reason: `number reserved by the official register entry ${number}`,
    }));
    for (const change of changes) {
      summary.moved += 1;
      summary.moves.push(`${change.oldNumber} -> ${change.newNumber} (${change.id})`);
      log(`  move   ${change.oldNumber} -> ${change.newNumber} (complaint-derived case ${change.id} makes room)`);
    }
    if (apply && changes.length) await applyRenumbering(db, changes);

    // 2. Merge or insert the seed rows.
    for (const record of group.records) {
      const payload = record.payload || {};
      const firNumber = String(payload.firNumber || record.registrationNumber || "").trim();
      const policeStation = String(payload.policeStation || record.policeStation || "").trim();
      if (!record.id || !firNumber) {
        summary.skipped += 1;
        log(`  skip   ${record.id || "(no id)"} — missing id/firNumber`);
        continue;
      }
      let existing = null;
      if (preloaded) {
        // Already in the database — leave the row alone (no re-merge), which is
        // what keeps a restart on a loaded register a fast no-op.
        if (preloaded.byId.has(record.id)) {
          summary.merged += 1;
          continue;
        }
        const holder = (preloaded.byNumber.get(firNumber) || []).find(
          (row) =>
            stationKey(row.policeStation) === stationKey(policeStation) &&
            String(row.firYear ?? "") === String(group.year),
        );
        if (holder && holder.id !== record.id) {
          throw new Error(
            `${firNumber} at ${policeStation} is already held by case ${holder.id}; ` +
              `refusing to insert ${record.id} as a duplicate.`,
          );
        }
      } else {
        const byId = await db.firRecord.findUnique({ where: { id: record.id }, select: { id: true, position: true, payload: true } });
        const numberMatch = byId ? null : (await db.$queryRaw`
          SELECT id, "position", payload FROM "FirRecord"
           WHERE payload->>'firNumber' = ${firNumber}
             AND lower(regexp_replace(COALESCE(payload->>'policeStation',''), '[^a-zA-Z0-9]+', ' ', 'g')) = ${stationKey(policeStation)}
           LIMIT 1`)[0];
        existing = byId || numberMatch;
      }

      if (existing) {
        // Data preservation: existing app edits win by default; seed only fills
        // keys missing from the stored row. Pass `--overwrite` (or overwrite: true)
        // to let seed values replace non-preserved fields.
        const storedPayload = existing.payload || {};
        let merged = JSON.parse(JSON.stringify(overwrite ? { ...storedPayload, ...payload } : { ...payload, ...storedPayload }));
        merged.documents = mergeById(storedPayload.documents, payload.documents);
        merged.timeline = mergeById(storedPayload.timeline, payload.timeline);
        merged.auditTrail = mergeById(storedPayload.auditTrail, payload.auditTrail);
        const alreadyAssigned = Boolean(storedPayload.assignedIoId || storedPayload.assignedIoName);
        if (alreadyAssigned) {
          for (const key of ASSIGNMENT_KEYS) {
            if (key in storedPayload) merged[key] = storedPayload[key];
          }
        }
        // A live app-created owner always survives a seed merge; only a missing
        // or stale legacy id gets replaced by the station SHO.
        const existingOwnerId = String(storedPayload.createdById || "").trim();
        if (existingOwnerId && validUserIds.has(existingOwnerId)) {
          merged.createdById = storedPayload.createdById;
          merged.createdByName = storedPayload.createdByName;
        }
        const ownership = withSeedShoOwner(merged, stationSho, {
          recordId: existing.id,
          validUserIds,
        });
        merged = ownership.payload;
        if (ownership.assigned) {
          summary.owned += 1;
          log(`  owner   ${existing.id} -> ${stationSho.fullName} (station SHO)`);
        }
        if (apply) {
          await db.firRecord.update({ where: { id: existing.id }, data: { payload: merged, ...columnData(merged) } });
        }
        summary.merged += 1;
        summary.numbers.push(`${firNumber} merged`);
        log(`  update ${existing.id} (${firNumber}) — kept existing assignment/documents`);
        continue;
      }

      // The number already belongs to another row whose station is spelled
      // differently (legacy p_s codes vs display names). Inserting would create
      // the duplicate-number pair this loader exists to avoid — refuse instead.
      const collision = preloaded
        ? (preloaded.byNumber.get(firNumber) || []).find(
            (row) =>
              String(row.firYear ?? "") === String(group.year) &&
              sameStation(row.policeStation, policeStation),
          )
        : (await db.$queryRaw`
            SELECT id, payload->>'policeStation' AS station FROM "FirRecord"
             WHERE payload->>'firNumber' = ${firNumber}
               AND COALESCE(payload->>'firYear','') = ${String(group.year)}`).find((row) =>
            sameStation(row.station, policeStation),
          );
      if (collision) {
        throw new Error(
          `${firNumber} already exists as ${collision.id} at ${collision.station || collision.policeStation || "(unknown station)"}; ` +
            `refusing to insert a duplicate for ${record.id}.`,
        );
      }

      // New seed rows: the station SHO is the default owner.
      const ownership = withSeedShoOwner(payload, stationSho, {
        recordId: record.id,
        force: true,
      });
      const insertPayload = ownership.payload;
      if (ownership.assigned) {
        summary.owned += 1;
        if (!onlyMissing || summary.inserted < 20) {
          log(`  owner   ${record.id} -> ${stationSho.fullName} (station SHO)`);
        }
      }
      if (preloaded) {
        pendingInserts.push({ id: record.id, position: nextPosition, payload: insertPayload, ...columnData(insertPayload) });
        if (pendingInserts.length >= 200) {
          if (apply) await db.firRecord.createMany({ data: pendingInserts });
          pendingInserts.length = 0;
        }
      } else if (apply) {
        await db.firRecord.create({ data: { id: record.id, position: nextPosition, payload: insertPayload, ...columnData(insertPayload) } });
      }
      nextPosition += 1n;
      summary.inserted += 1;
      summary.numbers.push(firNumber);
      log(`  insert ${record.id} (${firNumber}, ${payload.firDate} ${payload.firTime}, ${payload.complainantName || ""})`);
    }
  }

  if (pendingInserts.length) {
    if (apply) await db.firRecord.createMany({ data: pendingInserts });
    pendingInserts.length = 0;
  }

  log(`[${label}] ${apply ? "done" : "would apply"}: inserted=${summary.inserted} merged=${summary.merged} moved=${summary.moved} skipped=${summary.skipped} owned=${summary.owned}`);
  if (summary.moved) log(`[${label}] moved: ${summary.moves.join("; ")}`);
  return summary;
}

export async function loadFirSeed(prisma, options = {}) {
  const seedPath = options.seedPath;
  if (!seedPath || !fs.existsSync(seedPath)) throw new Error(`${seedPath || "(no seed path)"} not found`);
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  const apply = options.apply === true;
  const overwrite = options.overwrite === true || process.argv.includes("--overwrite");
  const log = options.log || (() => {});
  const label = options.label || "seed";
  const onlyMissing = options.onlyMissing === true;
  log(`[${label}] seed records: ${seed.length}${apply ? "" : " (dry run)"}${overwrite ? " (overwrite mode)" : ""}${onlyMissing ? " (missing-only)" : ""}`);

  if (apply && typeof prisma.$transaction === "function") {
    // One transaction: a move without its official row would lose track of a case.
    // A big register seed (the ~4,000-record missing-FIR seed) needs more than the
    // default budget; callers can raise it with `timeoutMs`.
    const timeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 120000;
    return prisma.$transaction((tx) => loadWithin(tx, seed, { apply, overwrite, log, label, onlyMissing }), { timeout });
  }
  return loadWithin(prisma, seed, { apply, overwrite, log, label, onlyMissing });
}
