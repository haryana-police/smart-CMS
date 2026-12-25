/**
 * Authoritative Haryana Police HRMS (vacancy-and-duty-management) reference schema.
 *
 * Mirrors:
 *   - src/data/hierarchy-data.json  (CPO PHQ -> 5 Commissionerates + 5 Ranges + 19 Districts + 6 State Branches)
 *   - src/utils/rankDisplay.js      (RANK_PICKER_ORDER, displayRank, canonicalRank, sortRanksBySeniority)
 *   - src/data/cadreRankMapping.js  (CADRE_TO_RANKS_MAP)
 *   - src/components/hierarchy/NodeDetailPanel.jsx (HEAD_OF_OFFICE_ROLE_BY_TYPE, rosterOf workMode)
 */

export interface HrmsRangeDef {
  id: string;
  code: string;
  name: string;
  hq: string;
  igOffice: string;
  kind: "RANGE" | "COMMISSIONERATE";
  districts: Array<{ id: string; code: string; name: string }>;
}

export const HRMS_ROOT = {
  id: "st_hr_01",
  hrmsId: "phq",
  code: "HR",
  name: "Haryana",
  phqName: "CPO PHQ",
  stateHeadquarters: "Panchkula",
  dgpOffice: "Office of Director General of Police, Haryana",
} as const;

export const HRMS_COMMISSIONERATES: HrmsRangeDef[] = [
  {
    id: "rng_ggm_com",
    code: "COM-GGM",
    name: "Gurugram Commissionerate",
    hq: "Gurugram",
    igOffice: "CP Office Gurugram",
    kind: "COMMISSIONERATE",
    districts: [{ id: "gurugram-district", code: "DST-GGM", name: "Gurugram" }],
  },
  {
    id: "rng_fbd_com",
    code: "COM-FBD",
    name: "Faridabad Commissionerate",
    hq: "Faridabad",
    igOffice: "CP Office Faridabad",
    kind: "COMMISSIONERATE",
    districts: [{ id: "faridabad-district", code: "DST-FBD", name: "Faridabad" }],
  },
  {
    id: "rng_pkl_com",
    code: "COM-PKL",
    name: "Panchkula Commissionerate",
    hq: "Panchkula",
    igOffice: "CP Office Panchkula",
    kind: "COMMISSIONERATE",
    districts: [{ id: "panchkula-district", code: "DST-PKL", name: "Panchkula" }],
  },
  {
    id: "rng_snp_com",
    code: "COM-SNP",
    name: "Sonipat Commissionerate",
    hq: "Sonipat",
    igOffice: "CP Office Sonipat",
    kind: "COMMISSIONERATE",
    districts: [{ id: "sonipat-district", code: "DST-SNP", name: "Sonipat" }],
  },
  {
    id: "rng_jjr_com",
    code: "COM-JJR",
    name: "Jhajjar Commissionerate",
    hq: "Jhajjar",
    igOffice: "CP Office Jhajjar",
    kind: "COMMISSIONERATE",
    districts: [{ id: "jhajjar-district", code: "DST-JJR", name: "Jhajjar" }],
  },
];

export const HRMS_RANGES: HrmsRangeDef[] = [
  {
    id: "rng_amb_01",
    code: "RNG-AMB",
    name: "Ambala Range",
    hq: "Ambala Cantt",
    igOffice: "IGP Ambala Range Office",
    kind: "RANGE",
    districts: [
      { id: "ambala-district", code: "DST-AMB", name: "Ambala" },
      { id: "kurukshetra-district", code: "DST-KKR", name: "Kurukshetra" },
      { id: "yamunanagar-district", code: "DST-YNR", name: "Yamunanagar" },
    ],
  },
  {
    id: "rng_knl_01",
    code: "RNG-KNL",
    name: "Karnal Range",
    hq: "Karnal",
    igOffice: "IGP Karnal Range Office",
    kind: "RANGE",
    districts: [
      { id: "karnal-district", code: "DST-KNL", name: "Karnal" },
      { id: "kaithal-district", code: "DST-KTL", name: "Kaithal" },
      { id: "panipat-district", code: "DST-PNP", name: "Panipat" },
    ],
  },
  {
    id: "rng_hsr_01",
    code: "RNG-HSR",
    name: "Hisar Range",
    hq: "Hisar",
    igOffice: "IGP Hisar Range Office",
    kind: "RANGE",
    districts: [
      { id: "hisar-district", code: "DST-HSR", name: "Hisar" },
      { id: "hansi-district", code: "DST-HNS", name: "Hansi" },
      { id: "jind-district", code: "DST-JND", name: "Jind" },
      { id: "sirsa-district", code: "DST-SRS", name: "Sirsa" },
      { id: "dabwali-district", code: "DST-DWL", name: "Dabwali" },
      { id: "fatehabad-district", code: "DST-FTB", name: "Fatehabad" },
    ],
  },
  {
    id: "rng_rtk_01",
    code: "RNG-RTK",
    name: "Rohtak Range",
    hq: "Rohtak",
    igOffice: "IGP Rohtak Range Office",
    kind: "RANGE",
    districts: [
      { id: "rohtak-district", code: "DST-RTK", name: "Rohtak" },
      { id: "dadri-district", code: "DST-DDR", name: "Dadri" },
      { id: "bhiwani-district", code: "DST-BWN", name: "Bhiwani" },
    ],
  },
  {
    id: "rng_sth_01",
    code: "RNG-STH",
    name: "South Range",
    hq: "Rewari",
    igOffice: "IGP South Range Office",
    kind: "RANGE",
    districts: [
      { id: "rewari-district", code: "DST-RWR", name: "Rewari" },
      { id: "nuh-district", code: "DST-NUH", name: "Nuh" },
      { id: "palwal-district", code: "DST-PWL", name: "Palwal" },
      { id: "narnaul-district", code: "DST-NRL", name: "Narnaul" },
    ],
  },
];

export const HRMS_STATE_BRANCHES = [
  { id: "grp-haryana", name: "GRP Haryana", count: 1 },
  { id: "training-centres", name: "Training Centres", count: 5 },
  { id: "armed-police", name: "Armed Police", count: 2 },
  { id: "forensic-labs", name: "Forensic Labs", count: 6 },
  { id: "specialised-units", name: "Specialised Units", count: 13 },
  { id: "deputation-units", name: "Deputation Units", count: 10 },
] as const;

export const HRMS_RANK_SHORT: Record<string, string> = {
  Constable: "CT",
  CONSTABLE: "CT",
  "Head Constable": "HC",
  HEAD_CONSTABLE: "HC",
  "Assistant Sub Inspector": "ASI",
  ASSISTANT_SUB_INSPECTOR: "ASI",
  "Sub Inspector": "SI",
  SUB_INSPECTOR: "SI",
  Inspector: "Insp",
  INSPECTOR: "Insp",
  "Home Guard": "HGH",
  HG: "HGH",
  HGH: "HGH",
  Volunteer: "HGH",
  VOLUNTEER: "HGH",
};

/** Exact seniority order from HRMS `src/utils/rankDisplay.js` (`RANK_PICKER_ORDER`). */
export const HRMS_RANK_ORDER: string[] = [
  "DG", "ADGP", "IGP", "DIG", "SSP", "SP", "Addl.SP", "ASP", "HPS DSP", "DSP", "DSP (Prob)",
  "Insp", "L/Insp", "SI", "L/SI", "P/SI", "L/P/SI",
  "ASI/ESI", "ASI", "L/ASI", "EASI", "ESI",
  "HC/ESI", "HC/EASI", "HC", "L/HC", "C-1/EHC", "C-1", "C-1/ORPSI",
  "CT/ESI", "CT/EASI", "CT/EHC/ORPHC", "CT/EHC", "CT", "L/CT", "R/CT",
  "SPO", "HGH", "HKRN",
];

/** Exact cadre-to-rank groups from HRMS `src/data/cadreRankMapping.js`. */
export const HRMS_CADRE_RANKS: Array<{ cadre: string; group: string; ranks: string[] }> = [
  { cadre: "IPS", group: "Group A", ranks: ["ASP", "Addl.SP", "SP", "SSP", "DIG", "IGP", "ADGP", "DG"] },
  { cadre: "HPS", group: "Group A", ranks: ["DSP", "Addl.SP", "SP"] },
  { cadre: "Haryana Police (Male / Female)", group: "Group C", ranks: ["Constable", "Head Constable", "Assistant Sub Inspector", "Sub Inspector", "Inspector"] },
  { cadre: "IRB / HAP / Commando / Telecom / GRP / ECC / HSDRF", group: "Group C", ranks: ["Constable", "Head Constable", "Assistant Sub Inspector", "Sub Inspector", "Inspector"] },
  { cadre: "SCRB", group: "Group C", ranks: ["Junior Classifier", "Senior Classifier"] },
  { cadre: "Ministerial Cadre", group: "Group B / C", ranks: ["Clerk", "Assistant", "Deputy Superintendent (Office)", "Superintendent (O)", "Administrative Officer", "Stenographer"] },
  { cadre: "Accounts Cadre", group: "Group A / B / C", ranks: ["Section Officer", "Account Officer", "Senior Account Officer", "Chief Account Officer"] },
  { cadre: "FSL", group: "Group A / B / C", ranks: ["Lab Technician", "Lab Assistant", "Scientific Assistant", "Sr. Scientific Officer", "Assistant Director", "Deputy Director", "Director"] },
  { cadre: "Legal", group: "Group A", ranks: ["ADA", "DDA", "DA", "Assistant Director", "Deputy Director", "Addl. Director"] },
  { cadre: "SPO / HGH", group: "Contractual", ranks: ["SPO", "HGH"] },
  { cadre: "Group-D / Contractual / HKRN", group: "Group D", ranks: ["Trade-based (no rank)"] },
];

export const HRMS_HEAD_OF_OFFICE_ROLE: Record<string, string> = {
  STATE: "DGP",
  PHQ: "DGP",
  RANGE: "IGP",
  COMMISSIONERATE: "CP",
  DISTRICT: "SP",
  OFFICE: "DPO / DSP",
  POLICE_STATION: "SHO",
  UNIT: "Incharge",
};

export function displayHrmsRank(rank?: string | null): string {
  const raw = String(rank ?? "").trim();
  if (!raw) return "";
  const stripped = raw.replace(/^[a-zA-Z]\.\s+/, "");
  return HRMS_RANK_SHORT[stripped] || stripped;
}

export function resolveHrmsWorkMode(unitType?: string | null): "field" | "office" {
  const t = String(unitType || "").trim().toLowerCase();
  if (/police_station|station|traffic|gunmen|standing_guard|police_line|hap_bn|hap_company|irb_bn|special_staff|cia|anc|avt|abvt|aec|unit/.test(t)) {
    return "field";
  }
  return "office";
}
