// Shared loader for station FIR seeds (signed IIF-I PDFs imported as case rows).
//
// A seed is an array of { id, position, payload, district, policeStation,
// registrationNumber, registrationDate, registrationYear, status }. Loading is
// idempotent: a FIR that already exists (same id, or same number at the same
// station) is merged into its row, keeping the officer assignment, timeline,
// audit trail and uploaded documents that the app added after the import.
import fs from "node:fs";

const stationKey = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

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

export async function loadFirSeed(prisma, options = {}) {
  const apply = options.apply === true;
  const log = options.log || (() => {});
  const label = options.label || "seed";
  const seedPath = options.seedPath;
  if (!seedPath || !fs.existsSync(seedPath)) throw new Error(`${seedPath || "(no seed path)"} not found`);
  const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
  log(`[${label}] seed records: ${seed.length}${apply ? "" : " (dry run)"}`);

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

  log(`[${label}] ${apply ? "done" : "would apply"}: inserted=${summary.inserted} merged=${summary.merged} skipped=${summary.skipped}`);
  return summary;
}
