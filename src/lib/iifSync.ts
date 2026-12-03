import { FIRItem } from "@/types";

export interface IifSyncContext {
  iif2?: Record<string, any>;
  iif3?: Record<string, any>;
  iif4?: Record<string, any>;
}

/**
 * Extracts saved structured JSON data from FIRItem.documents for IIF-II, IIF-III, and IIF-IV
 * so downstream forms (IIF-III, IIF-IV, IIF-V) can auto-fill without AI/processing.
 */
export function buildIifSyncContext(fir: FIRItem | undefined | null): IifSyncContext {
  if (!fir || !Array.isArray(fir.documents)) return {};

  const parseDoc = (matchers: string[]): Record<string, any> | undefined => {
    const doc = fir.documents?.find((d: any) => {
      const title = (d.title || "").toLowerCase();
      const type = (d.type || "").toLowerCase();
      return matchers.some((m) => title.includes(m) || type.includes(m));
    }) as any;
    if (!doc) return undefined;
    if (doc.metadata && typeof doc.metadata === "object") {
      return doc.metadata as Record<string, any>;
    }
    if (typeof doc.content === "string" && doc.content.trim().startsWith("{")) {
      try {
        return JSON.parse(doc.content) as Record<string, any>;
      } catch {
        return undefined;
      }
    }
    return undefined;
  };

  return {
    iif2: parseDoc(["iif-ii", "iif_ii", "crime detail"]),
    iif3: parseDoc(["iif-iii", "iif_iii", "arrest"]),
    iif4: parseDoc(["iif-iv", "iif_iv", "property seizure"]),
  };
}

/**
 * Builds chronological Zimni (Case Diary) entries from all saved FIR documents
 * (IIF-II, IIF-III, IIF-IV, Notices, CDRs, Uploads) sorted by date & time without AI.
 */
export function buildZimniChronologicalEntries(fir: FIRItem | undefined | null): string {
  if (!fir || !Array.isArray(fir.documents) || fir.documents.length === 0) return "";

  const sorted = [...fir.documents].sort((a: any, b: any) => {
    const da = new Date(a.createdAt || a.date || 0).getTime();
    const db = new Date(b.createdAt || b.date || 0).getTime();
    return da - db;
  });

  const lines = sorted.map((doc: any, idx: number) => {
    const rawDate = doc.createdAt || doc.date || "";
    const dateLabel = rawDate
      ? new Date(rawDate).toLocaleString("en-IN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "दिनांक/समय उपलब्ध नहीं";
    const title = doc.title || doc.type || "दस्तावेज़";
    return `${idx + 1}. [${dateLabel}] ${title} तैयार/संलग्न किया गया।`;
  });

  return lines.join("\n");
}
