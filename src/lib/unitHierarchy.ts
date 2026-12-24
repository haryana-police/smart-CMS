export type HrmsUnitCategoryKey =
  | "DISTRICT"
  | "POLICE_STATION"
  | "SPECIAL_STAFF"
  | "TRAFFIC"
  | "DPO"
  | "COURT"
  | "POLICE_LINE"
  | "GUNMEN"
  | "STANDING_GUARD";

export interface HierarchyUnit {
  id: string;
  name: string;
  district: string;
  type?: string | null;
  parentId?: string | null;
}

export function classifyUnitCategory(unit: HierarchyUnit): HrmsUnitCategoryKey {
  const t = (unit.type || "").trim().toLowerCase();
  const n = (unit.name || "").trim().toLowerCase();

  if (t === "district" || t === "commissionerate" || t === "go_staffs") return "DISTRICT";
  if (t === "special_staff" || t === "cia" || /\b(cia|abvt|aec|anc|eow|sdu|cow protection|missing person|po staff|special staff)\b/i.test(n)) return "SPECIAL_STAFF";
  if (t === "traffic" || /\btraffic\b/i.test(n)) return "TRAFFIC";
  if (t === "dpo" || /\bdpo\b/i.test(n)) return "DPO";
  if (t === "court" || /\b(court|ddp office|summon staff|prisoner escort|dfmd)\b/i.test(n)) return "COURT";
  if (t === "police_line" || /\bpolice\s*lines?\b/i.test(n)) return "POLICE_LINE";
  if (t === "gunmen" || /\bgunm[ae]n\b/i.test(n)) return "GUNMEN";
  if (t === "standing_guard" || /\bstanding\s*guard\b/i.test(n)) return "STANDING_GUARD";
  if (/\b(go staffs?|district|commissionerate)\b/i.test(n) && !/\bps\b|police station/i.test(n)) return "DISTRICT";
  return "POLICE_STATION";
}

export function getUnitCategoryOptions(districtName: string): Array<{ key: HrmsUnitCategoryKey; label: string }> {
  const dist = (districtName || "").trim();
  const isComm = /gurugram|faridabad|jhajjar|panchkula|sonipat/i.test(dist);
  const districtLabel = dist
    ? `${dist} ${isComm ? "Commissionerate (CP / DCP / ACP)" : "District (SP / ASP / DSP)"}`
    : "District (SP / ASP / DSP / CP / DCP / ACP)";

  const dpoLabel = dist ? `DPO ${dist}` : "DPO";
  return [
    { key: "DISTRICT", label: districtLabel },
    { key: "POLICE_STATION", label: "Police Station" },
    { key: "SPECIAL_STAFF", label: "Special Unit / Staff (CIA, AEC, ANC, etc.)" },
    { key: "TRAFFIC", label: "Traffic" },
    { key: "DPO", label: dpoLabel },
    { key: "COURT", label: "Court" },
    { key: "POLICE_LINE", label: "Police Lines" },
    { key: "GUNMEN", label: "Gunmen" },
    { key: "STANDING_GUARD", label: "Standing Guard" },
  ];
}

export function formatRoleBadge(role?: string | null, unitCategory?: HrmsUnitCategoryKey | ""): string {
  const r = (role || "").trim().toUpperCase();
  if (r === "SP_DISTRICT" || r === "SP") return "SP";
  if (r === "ASP" || r === "ASP_HQ") return "ASP";
  if (r === "DSP_SUBDIV" || r === "DSP") return "DSP";
  if (r === "CP") return "CP";
  if (r === "DCP") return "DCP";
  if (r === "ACP") return "ACP";
  if (r === "SHO") return "SHO";
  if (r.includes("INCHARGE")) return "Incharge";
  if (r === "MHC_GD_INCHARGE" || r === "MHC") return "MHC";
  if (r === "MM") return "MM";
  if (r === "ENQUIRY_OFFICER") {
    // Non-station units (DPO, Court, Special Staff, Traffic, Lines, etc.) have Staff rather than Police Station IOs
    if (unitCategory && unitCategory !== "POLICE_STATION") return "Staff";
    return "IO";
  }
  if (r && r !== "STATION_STAFF") return r.replace(/_/g, " ");
  return "Staff";
}
