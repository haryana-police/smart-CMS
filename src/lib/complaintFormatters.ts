/**
 * Human-readable formatters for police ranks and complaint enum values.
 */

const RANK_LABELS: Record<string, string> = {
  CONSTABLE: "CT",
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
 * Sorts officers by:
 *   1. Role group: Supervisory (CP/DCP/SP/ASP/ACP/DSP) -> SHO / Incharge -> IO -> MHC -> MM
 *   2. Rank order: CP -> DCP -> SP -> ASP -> ACP -> DSP -> SHO -> Insp -> SI -> PSI -> ASI -> HC -> Constable -> others
 *   3. Alphabetically by name (A -> Z)
 */
function getOfficerRoleGroup(role?: string | null): number {
  const r = (role || "").trim().toUpperCase().replace(/[^A-Z0-9_]+/g, "_");
  if (["CP", "JOINT_CP", "DCP", "ADDL_DCP", "SP_DISTRICT", "SP", "ASP", "ASP_HQ", "ACP", "DSP_SUBDIV", "DSP"].includes(r)) return -1;
  if (r === "SHO" || (r.includes("INCHARGE") && !r.includes("MHC"))) return 0;
  if (r === "MHC_GD_INCHARGE" || r === "MHC" || r.includes("MALKHANA")) return 2;
  if (r === "MM" || r.includes("MOHARRIR")) return 3;
  return 1; // IO / ENQUIRY_OFFICER and other officers
}

function getOfficerRankOrder(rank?: string | null): number {
  const raw = (rank || "").trim().toUpperCase();
  const norm = raw.replace(/[^A-Z0-9]+/g, " ").trim();
  if (!norm) return 99;
  // Check more specific ranks first so "SUB INSPECTOR" never matches "INSPECTOR".
  if (norm === "CP" || (norm.includes("COMMISSIONER") && !norm.includes("DEPUTY") && !norm.includes("ASSISTANT"))) return -6;
  if (norm === "DCP" || norm.includes("DEPUTY COMMISSIONER")) return -5;
  if (norm === "SP" || (norm.includes("SUPERINTENDENT") && !norm.includes("ADDL") && !norm.includes("ADDITIONAL") && !norm.includes("DEPUTY"))) return -4;
  if (norm === "ASP" || norm.includes("ADDL SP") || norm.includes("ADDITIONAL SP") || norm.includes("ASSISTANT SUPERINTENDENT")) return -3;
  if (norm === "ACP" || norm.includes("ASSISTANT COMMISSIONER")) return -2;
  if (norm === "DSP" || norm.includes("DEPUTY SP") || norm.includes("DEPUTY SUPERINTENDENT")) return -1;
  if (norm === "SHO" || norm.includes("STATION HOUSE")) return 0;
  if (norm.includes("PROBATIONARY") && norm.includes("SUB") || norm === "PSI" || norm.startsWith("PSI ")) return 3;
  if (norm.includes("ASSISTANT") && norm.includes("SUB") || norm === "ASI" || norm.startsWith("ASI ") || norm.includes("ASST SUB")) return 4;
  if (norm.includes("SUB INSPECTOR") || norm === "SI" || norm.startsWith("SI ")) return 2;
  if (norm.includes("INSPECTOR") || norm === "INSP" || norm.startsWith("INSP ")) return 1;
  if (norm.includes("HEAD CONSTABLE") || norm === "HC" || norm.startsWith("HC ") || norm === "EHC") return 5;
  if (norm.includes("CONSTABLE") || norm === "CT" || norm === "C" || norm.startsWith("CT ")) return 6;
  return 99;
}

export function sortOfficersByRankAndName<
  T extends { role?: string | null; rank?: string | null; name?: string | null }
>(officers: T[]): T[] {
  return [...officers].sort((a, b) => {
    const groupA = getOfficerRoleGroup(a.role);
    const groupB = getOfficerRoleGroup(b.role);
    if (groupA !== groupB) return groupA - groupB;
    const rankA = getOfficerRankOrder(a.rank);
    const rankB = getOfficerRankOrder(b.rank);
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
