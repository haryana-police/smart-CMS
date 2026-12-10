import type { FIRActSectionEntry } from "@/types";

export interface ParsedActSectionItem {
  act: string;
  sections: string;
}

/**
 * Normalizes a FIR's Acts & Sections into discrete { act, sections } entries
 * for display in hover tooltips and detail popovers.
 */
export function parseActsAndSections(
  actsAndSections?: string | null,
  actsAndSectionsList?: FIRActSectionEntry[] | null
): ParsedActSectionItem[] {
  if (Array.isArray(actsAndSectionsList) && actsAndSectionsList.length > 0) {
    const structured = actsAndSectionsList
      .map((entry) => ({
        act: (entry.act || "").trim(),
        sections: (entry.sections || "").trim(),
      }))
      .filter((entry) => entry.act.length > 0 || entry.sections.length > 0);

    if (structured.length > 0) {
      return structured;
    }
  }

  const raw = (actsAndSections || "").trim();
  if (!raw) return [];

  return raw
    .split(/\s*;\s*/)
    .map((segment) => segment.trim())
    .filter(Boolean)
    .map((segment) => {
      const separatorIdx = segment.indexOf(" - ");
      if (separatorIdx === -1) {
        return { act: segment, sections: "" };
      }
      return {
        act: segment.slice(0, separatorIdx).trim(),
        sections: segment.slice(separatorIdx + 3).trim(),
      };
    });
}
