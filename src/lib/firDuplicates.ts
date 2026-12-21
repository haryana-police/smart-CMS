/**
 * FIR register identity helpers.
 *
 * The register is uniquely identified by police station + year + FIR number. Two
 * imports historically wrote the same FIR twice under different id schemes (the
 * legacy `fir_pnp_*` seed ids and the canonical `FIR-HAR-*` ids), so the same
 * number appeared twice in Part A / Part B. These helpers give every reader one
 * register key and one de-duplication rule, independent of how the station name
 * happens to be spelled ("PS Chandni Bagh Panipat" vs the legacy `ps_pnp_*` code).
 */
export type FirRegisterRecord = {
  id?: string;
  firNumber?: string;
  firYear?: number;
  firDate?: string;
  policeStation?: string;
  district?: string;
  documents?: unknown[];
  reports?: unknown[];
};

const GENERIC_STATION_TOKENS = new Set([
  "ps", "police", "station", "dst", "district", "har", "haryana", "pnp",
  "panipat", "kurukshetra", "gurugram", "rewari",
]);

function stationTokens(value?: string): string[] {
  return String(value || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(token => token && !GENERIC_STATION_TOKENS.has(token));
}

/** Stable station identity: a known register short code, else its name tokens. */
export function stationFingerprint(value?: string): string {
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

/** Calendar year of a FIR: the stored firYear, else the year inside the number. */
export function firRegisterYear(record: FirRegisterRecord): string {
  const direct = Number(record.firYear);
  if (Number.isInteger(direct) && direct >= 1900) return String(direct);
  const fromDate = /^(\d{4})-\d{2}-\d{2}/.exec(String(record.firDate || ""));
  if (fromDate) return fromDate[1];
  const fromNumber = /\/(\d{4})\s*$/.exec(String(record.firNumber || ""));
  return fromNumber ? fromNumber[1] : "";
}

/** Number without its formatting, so "FIR/0197/2024" and "FIR-197-2024" agree. */
export function firNumberSequence(record: FirRegisterRecord): string {
  const match = /\d+/.exec(String(record.firNumber || ""));
  return match ? String(Number(match[0])) : "";
}

/** Zero FIRs have their own register series, even when the serial and year match a regular FIR. */
function isZeroFirNumber(firNumber?: string): boolean {
  return /^\s*zero\b/i.test(String(firNumber || ""));
}

/** One key per physical register row: station register + year + number. */
export function firRegisterKey(record: FirRegisterRecord): string {
  const station = stationFingerprint(record.policeStation);
  const year = firRegisterYear(record);
  const sequence = firNumberSequence(record);
  const zeroPrefix = isZeroFirNumber(record.firNumber) ? "ZERO|" : "";
  return station && year && sequence ? `${station}|${year}|${zeroPrefix}${sequence}` : "";
}

const contentScore = (record: FirRegisterRecord) =>
  (Array.isArray(record.documents) ? record.documents.length : 0) +
  (Array.isArray(record.reports) ? record.reports.length : 0);

/**
 * Keep one row per register key, preferring the canonical `FIR-HAR-*` row and,
 * between two candidates of the same kind, the one carrying more records.
 * Rows without a usable register key are never dropped.
 */
export function dedupeFirRecords<T extends FirRegisterRecord>(records: T[]): {
  records: T[];
  removed: T[];
} {
  const winners = new Map<string, T>();
  const removed: T[] = [];

  for (const record of records) {
    const key = firRegisterKey(record);
    if (!key) continue;
    const current = winners.get(key);
    if (!current) {
      winners.set(key, record);
      continue;
    }
    const canonical = (candidate: T) => String(candidate.id || "").startsWith("FIR-HAR-") ? 1 : 0;
    const winner =
      canonical(record) > canonical(current) ||
      (canonical(record) === canonical(current) && contentScore(record) > contentScore(current))
        ? record
        : current;
    winners.set(key, winner);
    removed.push(winner === record ? current : record);
  }

  // Keep the register order stable: drop only the losing rows, not the winners.
  return { records: records.filter(record => !removed.includes(record)), removed };
}
