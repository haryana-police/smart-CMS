import 'server-only';
import { prisma } from '@/lib/prisma';

const CACHE_TTL_MS = 30_000;
const STOPWORDS = new Set(['ps', 'police', 'station', 'pnp', 'district', 'haryana']);

// Maps known HRMS unit slug -> CMS unit code (actual display name ALWAYS comes from PoliceUnit table).
const HRMS_SLUG_TO_CODE_HINTS: Record<string, string> = {
  'ps-chandnibagh': 'HAR-PNP-PS-03',
  'ps-industrial-sector-29-panipat': 'HAR-PNP-SECTOR-29',
  'ps-cyber-crime-police-station-panipat': 'HAR-PNP-CYBER',
};

interface UnitRow {
  id: string;
  code: string;
  name: string;
}

interface UnitLookup {
  units: UnitRow[];
  byNameLower: Map<string, string>;
  byIdLower: Map<string, string>;
  byCodeLower: Map<string, string>;
  bySlugLower: Map<string, string>;
  bySignature: Map<string, string[]>;
  expiresAt: number;
}

let cachedLookup: UnitLookup | null = null;

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function tokenSignature(value: string): string {
  const tokens = value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !STOPWORDS.has(t));
  // Deduplicate and sort so "Chandni Bagh PS" and "ps_pnp_chandni_bagh" match uniquely.
  return Array.from(new Set(tokens)).sort().join('|');
}

function parseConfiguredUnitMap(): Record<string, string> {
  const out: Record<string, string> = { ...HRMS_SLUG_TO_CODE_HINTS };
  const raw = process.env.CMS_HRMS_UNIT_MAP;
  if (!raw) return out;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [slug, code] of Object.entries(parsed)) {
        if (typeof slug === 'string' && typeof code === 'string' && slug.trim() && code.trim()) {
          out[slug.trim().toLowerCase()] = code.trim();
        }
      }
    }
  } catch {
    // Ignore malformed optional env JSON.
  }
  return out;
}

export async function getHrmsUnitLookup(opts?: { bypassCache?: boolean }): Promise<UnitLookup> {
  if (!opts?.bypassCache && cachedLookup && Date.now() < cachedLookup.expiresAt) {
    return cachedLookup;
  }

  const rows = await prisma.policeUnit.findMany({
    select: { id: true, code: true, name: true },
    orderBy: { name: 'asc' },
  });

  const byNameLower = new Map<string, string>();
  const byIdLower = new Map<string, string>();
  const byCodeLower = new Map<string, string>();
  const bySlugLower = new Map<string, string>();
  const bySignature = new Map<string, string[]>();

  for (const row of rows) {
    const name = String(row.name || '').trim();
    if (!name) continue;
    byNameLower.set(name.toLowerCase(), name);
    if (row.id) byIdLower.set(String(row.id).trim().toLowerCase(), name);
    if (row.code) byCodeLower.set(String(row.code).trim().toLowerCase(), name);

    const slug = slugify(name);
    if (slug) bySlugLower.set(slug, name);

    const sig = tokenSignature(name);
    if (sig) {
      const list = bySignature.get(sig) || [];
      if (!list.includes(name)) list.push(name);
      bySignature.set(sig, list);
    }
  }

  const lookup: UnitLookup = {
    units: rows,
    byNameLower,
    byIdLower,
    byCodeLower,
    bySlugLower,
    bySignature,
    expiresAt: Date.now() + CACHE_TTL_MS,
  };
  cachedLookup = lookup;
  return lookup;
}

/**
 * Resolves a raw policeStation string strictly against the synced HRMS PoliceUnit table.
 * Returns the canonical PoliceUnit.name ONLY on a unique match; otherwise returns raw unchanged.
 */
export function resolveCanonicalStationFromLookup(raw: unknown, lookup: UnitLookup): string {
  const original = String(raw ?? '').trim();
  if (!original) return '';

  const lower = original.toLowerCase();

  // 1. Exact canonical name (already correct, preserves exact casing from HRMS PoliceUnit).
  const exactName = lookup.byNameLower.get(lower);
  if (exactName) return exactName;

  // 2. Exact PoliceUnit.id match.
  const byId = lookup.byIdLower.get(lower);
  if (byId) return byId;

  // 3. Exact PoliceUnit.code match.
  const byCode = lookup.byCodeLower.get(lower);
  if (byCode) return byCode;

  // 4. Configured HRMS slug -> PoliceUnit.code -> PoliceUnit.name.
  const unitMap = parseConfiguredUnitMap();
  const mappedCode = unitMap[lower];
  if (mappedCode) {
    const byMappedCode = lookup.byCodeLower.get(mappedCode.toLowerCase());
    if (byMappedCode) return byMappedCode;
  }

  // 5. Slug match against PoliceUnit.name.
  const bySlug = lookup.bySlugLower.get(slugify(original));
  if (bySlug) return bySlug;

  // 6. Unique token-signature match (never guess when ambiguous).
  const sig = tokenSignature(original);
  if (sig) {
    const matches = lookup.bySignature.get(sig);
    if (matches && matches.length === 1) {
      return matches[0];
    }
  }

  return original;
}

export async function resolveCanonicalStationName(raw: unknown): Promise<string> {
  const original = String(raw ?? '').trim();
  if (!original) return '';
  try {
    const lookup = await getHrmsUnitLookup();
    return resolveCanonicalStationFromLookup(original, lookup);
  } catch {
    return original;
  }
}

export interface StationNormalizationChange {
  table: 'FirRecord' | 'ComplaintRecord' | 'GDRecord' | 'KalandraRecord';
  from: string;
  to: string;
  count: number;
}

export interface StationNormalizationResult {
  dryRun: boolean;
  unitCount: number;
  totalRowsChanged: number;
  changes: StationNormalizationChange[];
  unmatchedValues: Array<{ table: string; value: string; count: number }>;
}

const TARGET_TABLES: Array<{
  table: StationNormalizationChange['table'];
  column: 'policeStation' | 'stationName';
  hasPayloadJson: boolean;
}> = [
  { table: 'FirRecord', column: 'policeStation', hasPayloadJson: true },
  { table: 'ComplaintRecord', column: 'policeStation', hasPayloadJson: true },
  { table: 'GDRecord', column: 'stationName', hasPayloadJson: false },
  { table: 'KalandraRecord', column: 'policeStation', hasPayloadJson: true },
];

/**
 * Normalizes existing mixed policeStation/stationName values strictly to canonical
 * HRMS PoliceUnit.name values in PostgreSQL. Safe, idempotent, and never invents names.
 */
export async function normalizeStationRecordsInDb(dryRun = true): Promise<StationNormalizationResult> {
  const lookup = await getHrmsUnitLookup({ bypassCache: true });
  const changes: StationNormalizationChange[] = [];
  const unmatchedValues: Array<{ table: string; value: string; count: number }> = [];
  let totalRowsChanged = 0;

  for (const target of TARGET_TABLES) {
    const qTable = `"${target.table}"`;
    const qCol = `"${target.column}"`;
    let rows: Array<{ val: string | null; cnt: bigint }> = [];
    try {
      rows = await prisma.$queryRawUnsafe<Array<{ val: string | null; cnt: bigint }>>(
        `SELECT ${qCol} AS val, COUNT(*)::bigint AS cnt FROM ${qTable} WHERE ${qCol} IS NOT NULL AND ${qCol} <> '' GROUP BY 1 ORDER BY 2 DESC`
      );
    } catch {
      continue;
    }

    for (const row of rows) {
      const rawVal = String(row.val || '').trim();
      const count = Number(row.cnt || 0);
      if (!rawVal || count <= 0) continue;

      const canonical = resolveCanonicalStationFromLookup(rawVal, lookup);
      if (canonical === rawVal) {
        if (!lookup.byNameLower.has(rawVal.toLowerCase())) {
          unmatchedValues.push({ table: target.table, value: rawVal, count });
        }
        continue;
      }

      changes.push({ table: target.table, from: rawVal, to: canonical, count });
      totalRowsChanged += count;

      if (!dryRun) {
        if (target.hasPayloadJson) {
          await prisma.$executeRawUnsafe(
            `UPDATE ${qTable}
             SET payload = jsonb_set(payload, '{policeStation}', to_jsonb($1::text), true)
             WHERE ${qCol} = $2 AND payload IS NOT NULL AND jsonb_typeof(payload) = 'object'`,
            canonical,
            rawVal
          );
          // For generated column tables, updating payload updates the stored column automatically.
          // If the column is a regular column rather than generated, try updating it directly too.
          try {
            await prisma.$executeRawUnsafe(
              `UPDATE ${qTable} SET ${qCol} = $1 WHERE ${qCol} = $2`,
              canonical,
              rawVal
            );
          } catch {
            // Expected when column is PostgreSQL GENERATED ALWAYS AS (...) STORED.
          }
        } else {
          await prisma.$executeRawUnsafe(
            `UPDATE ${qTable} SET ${qCol} = $1 WHERE ${qCol} = $2`,
            canonical,
            rawVal
          );
        }
      }
    }
  }

  return {
    dryRun,
    unitCount: lookup.units.length,
    totalRowsChanged,
    changes,
    unmatchedValues: unmatchedValues.slice(0, 40),
  };
}
