/**
 * Human-readable formatters for police ranks and complaint enum values.
 */

const RANK_LABELS: Record<string, string> = {
  CONSTABLE: "Constable",
  HEAD_CONSTABLE: "HC",
  ASSISTANT_SUB_INSPECTOR: "ASI",
  SUB_INSPECTOR: "SI",
  INSPECTOR: "INSP",
  INSP: "INSP",
  DEPUTY_SUPERINTENDENT_OF_POLICE: "DSP",
  ADDITIONAL_SUPERINTENDENT_OF_POLICE: "Addl. SP",
  SUPERINTENDENT_OF_POLICE: "SP",
  STATION_HOUSE_OFFICER: "SHO",
  SHO: "SHO",
  MHC: "MHC",
  MM: "MM",
};

const CHANNEL_LABELS: Record<string, string> = {
  WALK_IN_STATION: "Walk-in (Station)",
  CM_WINDOW: "CM Window",
  CM_WINDOW_VIP: "CM Window / VIP",
  SP_OFFICE: "SP Office",
  ONLINE_PORTAL: "Online Portal",
  HELPLINE_112: "Helpline 112",
  POST_DAK: "Post / Dak",
  COURT_DIRECTION: "Court Direction",
};

const PRIORITY_LABELS: Record<string, string> = {
  ROUTINE: "Routine",
  URGENT: "Urgent",
  CM_WINDOW_VIP: "CM Window / VIP",
  HIGH: "High",
  CRITICAL: "Critical",
};

function toTitleCaseWords(raw: string): string {
  return raw
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Formats a raw police rank enum (e.g. HEAD_CONSTABLE) into a concise display rank (e.g. HC).
 */
export function formatPoliceRank(rank?: string | null): string {
  if (!rank) return "";
  const normalized = rank.trim().toUpperCase();
  if (RANK_LABELS[normalized]) return RANK_LABELS[normalized];
  if (normalized.includes("_")) {
    return toTitleCaseWords(normalized.replace(/_/g, " "));
  }
  return rank.trim();
}

/**
 * Formats an officer rank + name cleanly (e.g. HEAD_CONSTABLE + KULDEEP SINGH -> HC Kuldeep Singh).
 */
export function formatOfficerLabel(rank?: string | null, name?: string | null): string {
  const cleanName = (name || "").trim();
  const formattedName =
    cleanName && cleanName === cleanName.toUpperCase() ? toTitleCaseWords(cleanName) : cleanName;
  const formattedRank = formatPoliceRank(rank);
  if (!formattedRank) return formattedName;
  if (!formattedName) return formattedRank;
  const rawRank = (rank || "").trim().toUpperCase();
  if (cleanName.toUpperCase().startsWith(rawRank) || cleanName.toUpperCase().startsWith(formattedRank.toUpperCase() + " ")) {
    return formattedName;
  }
  return `${formattedRank} ${formattedName}`;
}

/**
 * Sorts officers by rank hierarchy (INSP -> SI -> ASI -> HC -> others) and then alphabetically by name.
 */
const RANK_HIERARCHY_ORDER: Record<string, number> = {
  INSPECTOR: 1,
  INSP: 1,
  SHO: 1,
  STATION_HOUSE_OFFICER: 1,
  SUB_INSPECTOR: 2,
  SI: 2,
  ASSISTANT_SUB_INSPECTOR: 3,
  ASI: 3,
  HEAD_CONSTABLE: 4,
  HC: 4,
  CONSTABLE: 5,
  CT: 5,
};

export function sortOfficersByRankAndName<T extends { rank?: string | null; name?: string | null }>(officers: T[]): T[] {
  return [...officers].sort((a, b) => {
    const rankA = RANK_HIERARCHY_ORDER[(a.rank || "").trim().toUpperCase()] ?? 99;
    const rankB = RANK_HIERARCHY_ORDER[(b.rank || "").trim().toUpperCase()] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    const nameA = (a.name || "").trim();
    const nameB = (b.name || "").trim();
    return nameA.localeCompare(nameB, undefined, { sensitivity: "base" });
  });
}

/**
 * Formats complaint enums (sourceChannel, priorityLevel, incidentCategory) for display.
 */
export function formatComplaintEnum(value?: string | null): string {
  if (!value) return "—";
  const trimmed = value.trim();
  const upper = trimmed.toUpperCase();
  if (CHANNEL_LABELS[upper]) return CHANNEL_LABELS[upper];
  if (PRIORITY_LABELS[upper]) return PRIORITY_LABELS[upper];
  if (upper === trimmed || trimmed.includes("_")) {
    return toTitleCaseWords(trimmed.replace(/_/g, " "));
  }
  return trimmed;
}
