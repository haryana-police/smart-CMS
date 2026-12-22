// Default ownership for FIR rows that come from seed files.
//
// The app's edit rule is "the officer who entered the record can always edit
// it, plus Developer Admin". Seed files are loaded by scripts (no logged-in
// officer), so without an owner those FIRs would be editable only by Developer
// Admin. The default for any seed-loaded FIR is therefore the active SHO of
// the FIR's police station. That SHO then uses the normal creator flow; no
// special case is needed in the app.
//
// Existing app-created owners are never replaced: only a missing (or stale,
// pre-HRMS) owner is filled. Use `--apply` in the backfill script to update
// already-loaded rows.

const GENERIC_STATION_TOKENS = new Set([
  "ps", "police", "station", "dst", "district", "har", "haryana", "pnp", "panipat",
  "kurukshetra", "gurugram", "rewari",
]);

const stationTokens = (value) =>
  String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token && !GENERIC_STATION_TOKENS.has(token));

export const stationNameKey = (value) =>
  String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const stationFingerprint = (value) => {
  const text = String(value || "").toLowerCase();
  if (!text.trim()) return "";
  if (/\btest\b/.test(text)) return `TEST ${stationTokens(text).sort().join(" ")}`;
  if (text.includes("chandni")) return "CBG";
  if (text.includes("cyber") || text.includes("cyb")) return "CYB";
  if (text.includes("industrial") || text.includes("sector 29") || text.includes("sector-29") || text.includes("ind29") || text.includes("s29")) return "S29";
  if (text.includes("model town")) return "MTN";
  if (text.includes("women")) return "WMN";
  if (text.includes("thanesar")) return "THN";
  if (text.includes("sector 14") || text.includes("sector-14") || text.includes("s14")) return "S14";
  return stationTokens(text).sort().join(" ");
};

/**
 * Active SHOs grouped by station fingerprint.
 * Deterministic pick when a station temporarily has more than one SHO (lowest pno/id).
 */
export async function loadActiveShoIndex(db) {
  const users = await db.user.findMany({
    where: { status: "ACTIVE", role: "SHO" },
    select: {
      id: true,
      fullName: true,
      pno: true,
      unit: { select: { name: true } },
    },
  });
  const groups = new Map();
  const exact = new Map();
  for (const user of users) {
    const key = stationFingerprint(user.unit?.name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, []);
    const entry = {
      id: user.id,
      fullName: user.fullName,
      pno: user.pno,
      station: user.unit?.name || "",
    };
    groups.get(key).push(entry);
    const nameKey = stationNameKey(user.unit?.name);
    if (nameKey) {
      if (!exact.has(nameKey)) exact.set(nameKey, []);
      exact.get(nameKey).push(entry);
    }
  }
  const map = new Map();
  const duplicates = [];
  for (const [key, list] of groups) {
    list.sort((left, right) => `${left.pno || ""}|${left.id}`.localeCompare(`${right.pno || ""}|${right.id}`));
    map.set(key, list[0]);
    if (list.length > 1) duplicates.push({ key, count: list.length, chosen: list[0] });
  }
  const exactMap = new Map();
  for (const [key, list] of exact) {
    list.sort((left, right) => `${left.pno || ""}|${left.id}`.localeCompare(`${right.pno || ""}|${right.id}`));
    exactMap.set(key, list[0]);
  }
  return { map, exactMap, duplicates };
}

/** Every user id in the database — used to tell a live owner from a stale legacy id. */
export async function loadUserIdSet(db) {
  const rows = await db.user.findMany({ select: { id: true } });
  return new Set(rows.map((row) => row.id));
}

export function resolveStationSho(shoIndex, station) {
  const exactKey = stationNameKey(station);
  const exact = exactKey ? shoIndex?.exactMap?.get(exactKey) : null;
  if (exact) return exact;
  return shoIndex?.map?.get(stationFingerprint(station)) || null;
}

/**
 * Return a payload whose owner is `sho`.
 *
 * - `force` = true: always stamp the SHO (new seed inserts).
 * - `force` = false: keep an existing owner that still maps to a real user
 *   (merge of a row that an officer already owns in the app); fill only when
 *   the owner is missing or stale.
 * - When ownership is written for the first time, a deterministic audit entry
 *   (`aud-seed-owner-<recordId>`) is added so the source of the ownership is
 *   visible in the FIR timeline.
 */
export function withSeedShoOwner(payload, sho, options = {}) {
  const source = payload && typeof payload === "object" ? payload : {};
  if (!sho) return { payload: source, assigned: false, reason: "no-sho" };

  const {
    recordId = source.id,
    force = false,
    validUserIds = null,
    now = new Date().toISOString(),
  } = options;

  const currentId = String(source.createdById || "").trim();
  const currentName = String(source.createdByName || "").trim();
  if (!force && currentId && validUserIds?.has(currentId)) {
    return { payload: source, assigned: false, reason: "existing-owner" };
  }
  if (currentId === sho.id && currentName === sho.fullName) {
    return { payload: source, assigned: false, reason: "already-owner" };
  }

  const auditId = `aud-seed-owner-${recordId || source.id || "unknown"}`;
  const audit = Array.isArray(source.auditTrail) ? source.auditTrail : [];
  const nextAudit = audit.some((entry) => entry?.id === auditId)
    ? audit
    : [
        ...audit,
        {
          id: auditId,
          firId: recordId || source.id,
          timestamp: now,
          action: "OWNER_ASSIGNED",
          officerName: "Seed Loader",
          role: "SYSTEM",
          details: `Owner set to station SHO ${sho.fullName}${sho.pno ? ` (${sho.pno})` : ""} as seed default`,
        },
      ];

  return {
    payload: {
      ...source,
      createdById: sho.id,
      createdByName: sho.fullName,
      auditTrail: nextAudit,
    },
    assigned: true,
    reason: force ? "seed-default" : currentId ? "stale-owner" : "missing-owner",
  };
}
