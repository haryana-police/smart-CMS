import type { FIRActSectionEntry } from "@/types";

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : value == null ? "" : String(value);

/**
 * Older FIR imports store each actsAndSectionsList item as a flat string such
 * as "305 BNS 2023", "127(6) BNS 2023" or "148 IPC 1860" (section(s) followed
 * by the Act). The Modify Acts editor needs `{ act, sections }` rows; without
 * this conversion opening the modal on such an FIR crashed on `.sections`.
 */
export function splitLegacyFirActEntry(raw: string): { act: string; sections: string } {
  const cleaned = textOf(raw).trim().replace(/^Sec(tion)?\.?\s+/i, "");
  if (!cleaned) return { act: "", sections: "" };

  // Current combined form: "Bharatiya Nyaya Sanhita, 2023 (BNS): 318(4)"
  const colon = cleaned.match(/^(.+?):\s*(.+)$/);
  if (colon) return { act: colon[1].trim(), sections: colon[2].trim() };

  // Legacy form: section token(s) first, Act at the end.
  const words = cleaned.split(/\s+/);
  for (let i = 1; i < words.length; i += 1) {
    const sections = words.slice(0, i).join(" ").replace(/[,\s]+$/g, "").trim();
    const act = words.slice(i).join(" ").trim();
    if (!act || !/^[A-Za-z]/.test(act)) continue;
    if (!/^[0-9][0-9A-Za-z()/.,\- ]*$/.test(sections)) continue;
    return { act, sections };
  }
  return { act: cleaned, sections: "" };
}

/** Normalise both current object rows and legacy string rows into safe entries. */
export function normalizeFirActList(entries: unknown): FIRActSectionEntry[] {
  if (!Array.isArray(entries)) return [];
  const stamp = Date.now();
  const rows: Array<FIRActSectionEntry | null> = entries.map((item, idx) => {
    if (typeof item === "string") {
      const { act, sections } = splitLegacyFirActEntry(item);
      return { id: `act-legacy-${idx}-${stamp}`, srNo: idx + 1, act, sections };
    }
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    const act = textOf(record.act ?? record.name ?? record.actName ?? record.majorAct).trim();
    const sections = Array.isArray(record.sections)
      ? (record.sections as unknown[]).map(textOf).join(", ")
      : textOf(record.sections ?? record.section ?? record.sectionsList ?? record.sectionList).trim();
    return {
      id: typeof record.id === "string" && record.id ? record.id : `act-mod-${idx}-${stamp}`,
      srNo: idx + 1,
      act,
      sections,
    };
  });
  return rows.filter(
    (entry): entry is FIRActSectionEntry => Boolean(entry && (entry.act || entry.sections)),
  );
}

/** Flat "Act Sec X" tokens used for the modification diff. */
export function firActListTokens(entries: FIRActSectionEntry[]): string[] {
  const tokens: string[] = [];
  for (const entry of entries) {
    const act = textOf(entry?.act).trim();
    const sections = textOf(entry?.sections)
      .split(",")
      .map((section) => section.trim())
      .filter(Boolean);
    if (sections.length > 0) {
      for (const section of sections) tokens.push(`${act} Sec ${section}`);
    } else if (act) {
      tokens.push(act);
    }
  }
  return tokens;
}
