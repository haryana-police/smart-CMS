import path from "node:path";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";
import type { UniversalEvidenceRecord } from "@/types/evidence";

const file = () => path.join(process.cwd(), "prisma", "processed-evidence-store.json");

// The evidence store is read by several routes and access checks. Cache the
// parsed array for a short window and hand out clones so write paths can mutate
// their copy without poisoning the cache. Local writes refresh the cache.
const READ_CACHE_TTL_MS = 10_000;
let readCache: { records: UniversalEvidenceRecord[]; expiresAt: number } | null = null;

function cloneRecords<T>(value: T): T {
  return typeof structuredClone === "function"
    ? structuredClone(value)
    : JSON.parse(JSON.stringify(value));
}

export async function readEvidenceStore(): Promise<UniversalEvidenceRecord[]> {
  if (readCache && readCache.expiresAt > Date.now()) {
    return cloneRecords(readCache.records);
  }
  try {
    const records = await readRuntimeJson<UniversalEvidenceRecord[]>(file());
    if (!Array.isArray(records)) throw new Error("Invalid evidence store.");
    readCache = { records, expiresAt: Date.now() + READ_CACHE_TTL_MS };
    return cloneRecords(records);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

export async function writeEvidenceStore(records: UniversalEvidenceRecord[]) {
  await writeRuntimeJson(file(), records);
  readCache = { records: cloneRecords(records), expiresAt: Date.now() + READ_CACHE_TTL_MS };
}
