import { Client } from "pg";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";
import { HRMS_COMMISSIONERATES, HRMS_RANGES, HRMS_ROOT } from "@/lib/hrmsSchema";
import { isManualSpAccount, isTestAccountIdentity } from "@/lib/accountAuth";

/**
 * Pull-only HRMS sync for CMS.
 *
 * Policy (see AGENTS.md):
 * - HRMS is strictly read-only. This module only ever runs SELECT against
 *   HRMS_DATABASE_URL after setting TRANSACTION READ ONLY.
 * - CMS side is strictly PostgreSQL (PoliceUnit, User, importedJsonDocument).
 * - Never deletes or pushes back to HRMS. Existing manual overrides
 *   (manualStatusOverride, specialAllocations) are always preserved.
 */

export interface HrmsSyncResult {
  mode: "HRMS_LIVE" | "POSTGRES_RECONCILE";
  synced: number;
  created: number;
  updated: number;
  skipped: number;
  removed: number;
  remaining: number;
  locationsAdded: number;
  locationsUpdated: number;
  accountsMirrored: number;
  rostersSynced: number;
  rosterMembersTotal: number;
  syncedAt: string;
}

export interface HrmsSyncActor {
  pno?: string;
  name?: string;
}

export interface HrmsRoleMappingRule {
  source: string;
  cmsRole: string;
  rosterCategory: "SHO" | "EO_IO" | "GENERAL" | "ERV" | "RIDER" | "MHC" | "MM";
  notes: string;
}

export const HRMS_ROLE_MAPPING_GUIDE: HrmsRoleMappingRule[] = [
  { source: "CP / SP (District / Commissionerate)", cmsRole: "SP_DISTRICT", rosterCategory: "GENERAL", notes: "District-wide jurisdiction across all units in subtree" },
  { source: "ASP / Addl SP / Addl DCP", cmsRole: "ASP", rosterCategory: "GENERAL", notes: "Multi-station jurisdiction from HRMS parent_id subtree" },
  { source: "DSP / ACP / SDPO", cmsRole: "DSP_SUBDIV", rosterCategory: "GENERAL", notes: "Sub-division multi-station jurisdiction from HRMS subtree" },
  { source: "SHO / Station House Officer", cmsRole: "SHO", rosterCategory: "SHO", notes: "Excludes SHO Reader / Driver / Mobile / Gunman / Staff" },
  { source: "IO / Investigation Officer", cmsRole: "ENQUIRY_OFFICER", rosterCategory: "EO_IO", notes: "Enquiry / Investigating Officer for station cases" },
  { source: "MHC / Malkhana (HC & above)", cmsRole: "MHC_GD_INCHARGE", rosterCategory: "MHC", notes: "Constables carrying MHC duty stay in roster as MHC/GENERAL" },
  { source: "MM / Moharrir (HC & above)", cmsRole: "MM", rosterCategory: "MM", notes: "Head Constable and above only" },
  { source: "Incharge / Head (non-station unit)", cmsRole: "INCHARGE", rosterCategory: "GENERAL", notes: "Special Staff, Traffic, DPO, Court, Police Lines" },
  { source: "ERV / Dial 112 Staff", cmsRole: "STATION_STAFF", rosterCategory: "ERV", notes: "Roster-only operational staff (Dial 112 ERV)" },
  { source: "Rider / Beat Patrol Staff", cmsRole: "STATION_STAFF", rosterCategory: "RIDER", notes: "Roster-only motorcycle patrol staff" },
];

const DEFAULT_UNIT_MAP: Record<string, string> = {
  "ps-chandnibagh": "HAR-PNP-PS-03",
  "ps-industrial-sector-29-panipat": "HAR-PNP-SECTOR-29",
  "ps-cyber-crime-police-station-panipat": "HAR-PNP-CYBER",
};

const GO_STAFFS_CMS_UNIT = "DST-PNP";
const LOCATIONS_STORE_PATH = "locations-master-store.json";
const ACCOUNTS_STORE_PATH = "accounts-master-store.json";
const AUDIT_STORE_PATH = "accounts-audit-store.json";

const ABOVE_CONSTABLE_RANKS = new Set([
  "HC",
  "HEAD CONSTABLE",
  "HEAD_CONSTABLE",
  "ASI",
  "ASSISTANT SUB INSPECTOR",
  "ASSISTANT_SUB_INSPECTOR",
  "SI",
  "SUB INSPECTOR",
  "SUB_INSPECTOR",
  "INSP",
  "INSPECTOR",
  "DSP",
  "ASP",
  "SP",
]);

function allHrmsDistrictUnits(): string[] {
  return Array.from(
    new Set([
      ...HRMS_RANGES.flatMap((range) => range.districts.map((district) => district.id)),
      ...HRMS_COMMISSIONERATES.flatMap((range) => range.districts.map((district) => district.id)),
    ]),
  );
}

function configuredDistrictUnits(): string[] {
  const raw = process.env.CMS_HRMS_DISTRICT_UNITS;
  const allDistrictUnits = allHrmsDistrictUnits();
  if (raw) {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === "all" || trimmed === "phq" || trimmed === "*") {
      return [...allDistrictUnits, HRMS_ROOT.hrmsId];
    }
    const parsed = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parsed.length > 0) return parsed;
  }
  // Default: every district/commissionerate plus the PHQ root. Starting from
  // the 24 district roots (known-good HRMS unit ids) avoids an empty pull if
  // the PHQ root is absent in a particular HRMS snapshot; the PHQ entry is
  // additive when present.
  return [...allDistrictUnits, HRMS_ROOT.hrmsId];
}

function cleanDistrictLabel(name: string): string {
  return name.replace(/\s+(district|commissionerate)\s*$/i, "").trim();
}

function unitCodeFromId(id: string): string {
  return `HRMS-${id.toUpperCase().replace(/[^A-Z0-9]+/g, "-").slice(0, 48)}`;
}

function stationRosterKey(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/^(police station|ps)\s+/, "")
    .trim()
    .replace(/\s+/g, "-");
}

function titleCase(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .trim();
}

function normKey(value: string | null | undefined): string {
  return String(value || "").trim().toLowerCase();
}

function unitMap(): Record<string, string> {
  const raw = process.env.CMS_HRMS_UNIT_MAP;
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { ...DEFAULT_UNIT_MAP, ...(parsed as Record<string, string>) };
      }
    } catch {
      // malformed override: keep defaults
    }
  }
  return DEFAULT_UNIT_MAP;
}

function goStaffsUnit(): string {
  return process.env.CMS_HRMS_GO_STAFFS_UNIT || "panipat-district-go-staffs";
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${crypto.scryptSync(pin, salt, 64).toString("hex")}`;
}

function rankText(rank?: string | null, rankExemptee?: string | null): string {
  return String(rankExemptee || rank || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

function isAboveConstable(rank?: string | null, rankExemptee?: string | null): boolean {
  const normalized = rankText(rank, rankExemptee);
  if (!normalized) return false;
  if (ABOVE_CONSTABLE_RANKS.has(normalized)) return true;
  return [...ABOVE_CONSTABLE_RANKS].some((value) => normalized.includes(value));
}

function normalizeCmsRank(rank?: string | null, rankExemptee?: string | null): string {
  const r = rankText(rank, rankExemptee);
  if (/\bSP\b/.test(r) && !/\bASP\b/.test(r) && !/\bDSP\b/.test(r)) return "SP";
  if (/\bASP\b/.test(r) || r.includes("ADDL SP") || r.includes("ADDITIONAL SP")) return "ASP";
  if (/\bDSP\b/.test(r) || r.includes("DEPUTY SP")) return "DSP";
  if (/\bASST\b|\bASSISTANT\b/.test(r) && r.includes("INSP")) return "ASSISTANT_SUB_INSPECTOR";
  if (/\bASI\b/.test(r)) return "ASSISTANT_SUB_INSPECTOR";
  if ((/\bSUB\b/.test(r) && r.includes("INSP")) || /\bSI\b/.test(r)) return "SUB_INSPECTOR";
  if (r.includes("INSP")) return "INSPECTOR";
  if (r === "HC" || r.includes("HEAD")) return "HEAD_CONSTABLE";
  return "CONSTABLE";
}

function mapStationRole(
  roleTitle?: string | null,
  rank?: string | null,
  rankExemptee?: string | null,
): string | null {
  const title = String(roleTitle || "").trim().toUpperCase();
  const above = isAboveConstable(rank, rankExemptee);

  const isSupportTitle =
    /\b(MOBILE|READER|DRIVER|GUNMAN|GUNMEN|ORDERLY|STAFF|CLERK|OPERATOR|PA|HELPER|GUARD)\b/.test(title);
  const isActualSho =
    title === "SHO" ||
    title === "STATION HOUSE OFFICER" ||
    (/\bSHO\b/.test(title) && !isSupportTitle && !/\bCONSTABLE\b/.test(title));
  if (isActualSho) return "SHO";
  if ((/\bIO\b/.test(title) || title.includes("INVESTIGATION OFFICER")) && !isSupportTitle) {
    return "ENQUIRY_OFFICER";
  }
  if (title.includes("MHC") || title.includes("MALKHANA")) return above ? "MHC_GD_INCHARGE" : null;
  if (title === "MM" || /\bMM\b/.test(title) || title.includes("MOHARRIR")) return above ? "MM" : null;
  return null;
}

function mapGoStaffRole(rank?: string | null, rankExemptee?: string | null): string | null {
  const r = rankText(rank, rankExemptee);
  if (!r) return null;
  if (/\b(CP|COMMISSIONER)\b/.test(r) && !/\b(DCP|ACP|JOINT|ADDL)\b/.test(r)) return "SP_DISTRICT";
  if (/\b(DCP|SP)\b/.test(r) && !r.includes("ASP") && !r.includes("DSP") && !r.includes("ACP")) return "SP_DISTRICT";
  if (/\bASP\b/.test(r) || r.includes("ADDL SP") || r.includes("ADDITIONAL SP") || r.includes("ADDL DCP")) return "ASP";
  if (/\b(DSP|ACP)\b/.test(r) || r.includes("DEPUTY SP") || r.includes("ASSISTANT COMMISSIONER")) return "DSP_SUBDIV";
  return null;
}

function normalizeUnitType(unitType: string): string {
  const t = (unitType || "").trim().toLowerCase();
  if (t.startsWith("dpo_branch")) return "dpo";
  return t || "police_station";
}

function mapUnitOfficerRole(
  unitType: string,
  roleTitle?: string | null,
  rank?: string | null,
  rankExemptee?: string | null,
): string | null {
  const t = normalizeUnitType(unitType);
  const goRole = mapGoStaffRole(rank, rankExemptee);
  if (t === "district" || t === "commissionerate" || t === "go_staffs") {
    return goRole;
  }
  const stationRole = mapStationRole(roleTitle, rank, rankExemptee);
  if (stationRole) return stationRole;
  if (goRole) return goRole;
  const title = String(roleTitle || "").trim().toUpperCase();
  if (title.includes("INCHARGE") || title.includes("HEAD")) return "INCHARGE";
  // Strict policy: ONLY IO (ENQUIRY_OFFICER), MHC, MM, Incharge, SHO, and
  // superior officers (DSP, ASP, SP) get HRMS-synced CMS login IDs. Other
  // station staff remain in station rosters only.
  return null;
}

function roleDisplayFor(role: string): string {
  if (role === 'ENQUIRY_OFFICER') return 'IO';
  if (role === 'MHC_GD_INCHARGE') return 'MHC';
  if (role === 'SP_DISTRICT') return 'SP';
  if (role === 'DSP_SUBDIV') return 'DSP';
  if (role === 'INCHARGE') return 'Incharge';
  return role;
}

function rosterCategoryFromRole(roleOrTitle?: string | null): "SHO" | "EO_IO" | "GENERAL" | "ERV" | "RIDER" | "MHC" | "MM" {
  const r = String(roleOrTitle || "").trim().toUpperCase();
  if (r === "SHO" || r === "STATION HOUSE OFFICER") return "SHO";
  if (r === "IO" || r === "ENQUIRY_OFFICER" || r.includes("INVESTIGATION OFFICER")) return "EO_IO";
  if (r.includes("MHC") || r.includes("MALKHANA")) return "MHC";
  if (r === "MM" || r.includes("MOHARRIR")) return "MM";
  if (r.includes("ERV") || r.includes("DIAL 112")) return "ERV";
  if (r.includes("RIDER")) return "RIDER";
  return "GENERAL";
}

function inferStationType(name: string): string {
  const lower = String(name || "").toLowerCase();
  if (lower.includes("cyber")) return "CYBER";
  if (lower.includes("women") || lower.includes("mahila")) return "WOMEN";
  if (lower.includes("traffic")) return "TRAFFIC";
  if (lower.includes("industrial") || lower.includes("sector 29")) return "INDUSTRIAL";
  if (lower.includes("railway") || lower.includes("grp")) return "RAILWAY";
  if (lower.includes("highway")) return "HIGHWAY";
  return "URBAN";
}

function inferSpecializedUnitType(unitType: string, name: string): string {
  const lower = String(name || "").toLowerCase();
  if (lower.includes("cia")) return "CIA";
  if (lower.includes("cyber")) return "CYBER_CELL";
  if (lower.includes("traffic")) return "TRAFFIC";
  if (lower.includes("women") || lower.includes("mahila")) return "WOMEN_CELL";
  if (lower.includes("anc")) return "ANC";
  if (lower.includes("avt") || lower.includes("abvt") || lower.includes("anti vehicle")) return "AVT";
  if (lower.includes("missing")) return "MISSING_PERSON_CELL";
  if (lower.includes("po staff")) return "PO_STAFF";
  if (unitType === "traffic") return "TRAFFIC";
  if (unitType === "special_staff") return "SPECIAL_INVESTIGATION_UNIT";
  return "OTHER_UNIT";
}

function assignedUnitTypeFor(role: string, unitType?: string | null): string {
  const r = String(role || "").toUpperCase();
  const t = normalizeUnitType(String(unitType || ""));
  if (r === "SP_DISTRICT" || r === "SP" || r === "DSP_SUBDIV" || r === "ASP") return "DISTRICT_OFFICE";
  if (t === "police_station" || t === "grp_sub_division") return "POLICE_STATION";
  if (t === "special_staff") return "INVESTIGATION_UNIT";
  if (t === "traffic") return "SPECIALIZED_UNIT";
  if (t === "dpo" || t === "district" || t === "commissionerate") return "DISTRICT_OFFICE";
  return "OTHER";
}

function normalizePno(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * HRMS carries mobile numbers in several shapes: `9876543210`, `+91 98765 43210`,
 * `98765-43210`, and sometimes two numbers in one cell (`9876543210/9123456789`
 * or `9876543210, 9123456789`). Return the FIRST usable 10-digit Indian mobile,
 * or null when the cell holds nothing usable — so a malformed HRMS value can
 * never be written over a working OTP number.
 */
export function normalizeHrmsMobile(value?: string | null): string | null {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const clean = (chunk: string): string | null => {
    const digits = chunk.replace(/\D/g, "");
    if (digits.length === 10 && /^[6-9]/.test(digits)) return digits;
    if (digits.length === 12 && digits.startsWith("91") && /^[6-9]/.test(digits.slice(2))) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith("0") && /^[6-9]/.test(digits.slice(1))) return digits.slice(1);
    return null;
  };
  const direct = clean(text);
  if (direct) return direct;
  for (const chunk of text.split(/[\/,;|\s]+/).filter(Boolean)) {
    const candidate = clean(chunk);
    if (candidate) return candidate;
  }
  return null;
}

async function appendAuditLog(entry: {
  action: string;
  actorPno?: string;
  actorName?: string;
  summary: string;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const existing = await prisma.importedJsonDocument.findUnique({ where: { path: AUDIT_STORE_PATH } });
    const logs = Array.isArray(existing?.payload) ? (existing.payload as Array<Record<string, unknown>>) : [];
    const next = [
      {
        id: `audit_hrms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        action: entry.action,
        performedByPno: entry.actorPno || "SYSTEM",
        performedByName: entry.actorName || "HRMS Pull Sync",
        targetAccountId: "HRMS_SYNC",
        targetAccountName: "HRMS Read-Only Sync",
        targetPno: "HRMS",
        summary: entry.summary,
        details: entry.details || {},
      },
      ...logs,
    ].slice(0, 500);

    await prisma.importedJsonDocument.upsert({
      where: { path: AUDIT_STORE_PATH },
      update: { payload: next as any },
      create: { path: AUDIT_STORE_PATH, payload: next as any },
    });
  } catch (err) {
    console.warn("[hrms-sync] failed to append audit log:", (err as Error).message);
  }
}

async function findLegacyCounterpart(
  pno: string,
  beltNumber: string,
  fullName: string,
): Promise<{
  id: string;
  pno: string;
  fullName?: string | null;
  authSource: string;
  mobileNumber: string | null;
  email: string | null;
  unit: { name: string; district: string } | null;
} | null> {
  const keys = [...new Set([normalizePno(pno), normalizePno(beltNumber)])].filter(Boolean);
  if (keys.length === 0) return null;

  const candidates = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      OR: [
        { pno: { in: keys, mode: "insensitive" } },
        { beltNumber: { in: keys, mode: "insensitive" } },
        { pno: { startsWith: "HRMS-", mode: "insensitive" } },
      ],
    },
    select: {
      id: true,
      pno: true,
      fullName: true,
      beltNumber: true,
      authSource: true,
      mobileNumber: true,
      email: true,
      unit: { select: { name: true, district: true } },
    },
  });

  const target = fullName.trim().toLowerCase();
  return (
    candidates.find((candidate) => {
      if (candidate.fullName.trim().toLowerCase() !== target) return false;
      const candidateBelt = normalizePno(candidate.beltNumber || "");
      const candidatePno = normalizePno(candidate.pno || "");
      return (
        keys.includes(candidateBelt) ||
        keys.includes(candidatePno) ||
        candidatePno.startsWith("HRMS-")
      );
    }) ?? null
  );
}

type LegacyAssignmentTarget = {
  id: string;
  pno: string;
  fullName: string;
  rank: string;
  beltNumber?: string | null;
  mobileNumber?: string | null;
};

/**
 * Move active FIR/complaint assignments from an old duplicate CMS row to the
 * surviving HRMS row. Historical transfer/audit entries are intentionally left
 * untouched; only the current assignment pointer is rewritten.
 */
async function repointLegacyAssignmentReferences(
  fromId: string,
  to: LegacyAssignmentTarget,
): Promise<number> {
  const firs = await prisma.$queryRaw<Array<{ id: string; payload: Record<string, unknown> }>>`
    SELECT id, payload FROM "FirRecord"
    WHERE payload->>'assignedIoId' = ${fromId}
       OR payload->>'investigatingOfficerId' = ${fromId}
       OR payload->>'ioId' = ${fromId}
  `;
  for (const row of firs) {
    const payload = (row.payload || {}) as Record<string, unknown>;
    await prisma.firRecord.update({
      where: { id: row.id },
      data: {
        payload: {
          ...payload,
          assignedIoId: to.id,
          assignedIoPno: to.pno,
          assignedIoName: to.fullName,
          assignedIoRank: to.rank,
          assignedIoBeltNumber: to.beltNumber || to.pno,
          assignedIoPhone: to.mobileNumber || null,
          investigatingOfficerId: to.id,
          investigatingOfficerName: `${to.rank || "IO"} ${to.fullName}`.trim(),
          ioId: to.id,
          ioName: to.fullName,
          ioPno: to.pno,
        } as any,
      },
    });
  }

  const complaints = await prisma.$queryRaw<Array<{ id: string; payload: Record<string, unknown> }>>`
    SELECT id, payload FROM "ComplaintRecord"
    WHERE payload->>'assignedEoId' = ${fromId}
       OR payload->>'currentComplaintOwnerId' = ${fromId}
  `;
  for (const row of complaints) {
    const payload = (row.payload || {}) as Record<string, unknown>;
    await prisma.complaintRecord.update({
      where: { id: row.id },
      data: {
        payload: {
          ...payload,
          assignedEoId: to.id,
          assignedEoPno: to.pno,
          assignedEoName: to.fullName,
          assignedEoRank: to.rank,
          assignedEoBeltNumber: to.beltNumber || to.pno,
          assignedEoPhone: to.mobileNumber || null,
          currentComplaintOwnerId: to.id,
        } as any,
      },
    });
  }

  return firs.length + complaints.length;
}

/**
 * Reconciles the three PostgreSQL master documents from `prisma.policeUnit` and
 * `prisma.user` (plus optional full HRMS person rows when a live pull ran):
 *   1. locations-master-store.json  (Location Management + View Hierarchy)
 *   2. accounts-master-store.json   (Account Directory + Extra Station Access)
 *   3. station-roster/<key>.json    (Station Overview + Staff Management)
 */
async function syncStoresFromPostgresUnitsAndUsers(options?: {
  hrmsRosterMembers?: Array<{
    id: string;
    name: string;
    rank: string;
    category: "SHO" | "EO_IO" | "GENERAL" | "ERV" | "RIDER" | "MHC" | "MM";
    pno: string;
    beltNumber: string;
    mobile: string;
    email?: string;
    assignedDuty: string;
    shift: string;
    postingDate: string;
    status: "ON_DUTY";
    stationName: string;
    postingUnit?: string;
  }>;
}) {
  const now = new Date().toISOString();

  const [allUnits, allUsers, existingLocDoc, existingAccDoc] = await Promise.all([
    prisma.policeUnit.findMany({ orderBy: [{ district: "asc" }, { name: "asc" }] }),
    prisma.user.findMany({
      include: { unit: { select: { id: true, code: true, name: true, type: true, district: true, range: true, parentId: true } } },
      orderBy: [{ fullName: "asc" }],
    }),
    prisma.importedJsonDocument.findUnique({ where: { path: LOCATIONS_STORE_PATH } }),
    prisma.importedJsonDocument.findUnique({ where: { path: ACCOUNTS_STORE_PATH } }),
  ]);

  const unitById = new Map(allUnits.map((u) => [u.id, u]));
  const childrenByParent = new Map<string, string[]>();
  for (const u of allUnits) {
    if (!u.parentId || u.parentId === u.id) continue;
    const list = childrenByParent.get(u.parentId) || [];
    list.push(u.id);
    childrenByParent.set(u.parentId, list);
  }

  const collectDescendantStationNames = (rootUnitId: string): string[] => {
    const out: string[] = [];
    const seen = new Set<string>();
    const stack = [rootUnitId];
    while (stack.length) {
      const id = stack.pop();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const u = unitById.get(id);
      if (u && normalizeUnitType(u.type) === "police_station") {
        out.push(u.name);
      }
      for (const childId of childrenByParent.get(id) || []) stack.push(childId);
    }
    return Array.from(new Set(out)).sort();
  };

  // ---- 1. locations-master-store.json ---------------------------------------
  let locationsAdded = 0;
  let locationsUpdated = 0;
  const locPayload = (existingLocDoc?.payload && typeof existingLocDoc.payload === "object")
    ? (existingLocDoc.payload as Record<string, any>)
    : null;

  if (locPayload && Array.isArray(locPayload.states)) {
    const states: any[] = [...locPayload.states];
    const ranges: any[] = Array.isArray(locPayload.ranges) ? [...locPayload.ranges] : [];
    const districts: any[] = Array.isArray(locPayload.districts) ? [...locPayload.districts] : [];
    const offices: any[] = Array.isArray(locPayload.offices) ? [...locPayload.offices] : [];
    const policeStations: any[] = Array.isArray(locPayload.policeStations) ? [...locPayload.policeStations] : [];
    const specializedUnits: any[] = Array.isArray(locPayload.specializedUnits) ? [...locPayload.specializedUnits] : [];

    const state = states.find((s) => s.code === "HR" || normKey(s.name) === "haryana") || states[0];
    if (state && state.phqName !== HRMS_ROOT.phqName) {
      state.phqName = HRMS_ROOT.phqName;
      state.updatedAt = now;
      locationsUpdated++;
    }

    const rangeByKey = new Map<string, any>();
    for (const r of ranges) {
      rangeByKey.set(normKey(r.id), r);
      rangeByKey.set(normKey(r.code), r);
      rangeByKey.set(normKey(r.name), r);
      rangeByKey.set(normKey(String(r.name).replace(/\s+(police\s+)?(range|commissionerate)$/i, "")), r);
    }
    const districtByKey = new Map<string, any>();
    for (const d of districts) {
      districtByKey.set(normKey(d.id), d);
      districtByKey.set(normKey(d.name), d);
      districtByKey.set(normKey(d.code), d);
    }
    // District is UNIQUE(rangeId, code) and LocationPoliceStation is
    // UNIQUE(districtId, code) in PostgreSQL. The HRMS unit list carries many
    // battalions/companies whose district label is the unit's own name and whose
    // generated 4-letter code collides (e.g. two "Salami Guard ... Bn" rows both
    // -> DST-SALA); inserting the payload through the location-master trigger
    // aborted the whole state-wide sync with P2002. Track the codes already
    // used per parent and suffix colliding new ones.
    const usedDistrictCodes = new Set<string>(
      districts.filter((d) => d?.rangeId && d?.code).map((d) => `${d.rangeId}|${String(d.code).toUpperCase()}`),
    );
    const usedStationCodes = new Set<string>(
      policeStations.filter((p) => p?.districtId && p?.code).map((p) => `${p.districtId}|${String(p.code).toUpperCase()}`),
    );
    const uniqueCode = (base: string, parentId: string, used: Set<string>): string => {
      let code = base;
      let suffix = 2;
      while (used.has(`${parentId}|${code.toUpperCase()}`)) {
        code = `${base.slice(0, 16)}-${suffix}`;
        suffix += 1;
      }
      used.add(`${parentId}|${code.toUpperCase()}`);
      return code;
    };

    // Seed/align the EXACT 5 Ranges + 5 Commissionerates + 19 Districts from HRMS hierarchy-data.json
    for (const def of [...HRMS_RANGES, ...HRMS_COMMISSIONERATES]) {
      let rangeObj = rangeByKey.get(normKey(def.id)) || rangeByKey.get(normKey(def.code)) || rangeByKey.get(normKey(def.name));
      if (!rangeObj) {
        rangeObj = {
          id: def.id,
          name: def.name,
          code: def.code,
          stateId: state.id,
          stateName: state.name,
          rangeHeadquarters: def.hq,
          igOffice: def.igOffice,
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        ranges.push(rangeObj);
        rangeByKey.set(normKey(rangeObj.id), rangeObj);
        rangeByKey.set(normKey(rangeObj.code), rangeObj);
        rangeByKey.set(normKey(rangeObj.name), rangeObj);
        locationsAdded++;
      } else if (rangeObj.name !== def.name || rangeObj.igOffice !== def.igOffice) {
        rangeObj.name = def.name;
        rangeObj.igOffice = def.igOffice;
        rangeObj.updatedAt = now;
        locationsUpdated++;
      }

      for (const dDef of def.districts) {
        const existingDist = districtByKey.get(normKey(dDef.name)) || districtByKey.get(normKey(dDef.code)) || districtByKey.get(normKey(dDef.id));
        if (!existingDist) {
          const newDist = {
            id: dDef.id,
            name: dDef.name,
            code: dDef.code,
            stateId: state.id,
            stateName: state.name,
            rangeId: rangeObj.id,
            rangeName: rangeObj.name,
            districtHeadquarters: dDef.name,
            spOffice: def.kind === "COMMISSIONERATE" ? `CP Office ${dDef.name}` : `Office of Superintendent of Police, ${dDef.name}`,
            status: "ACTIVE",
            createdAt: now,
            updatedAt: now,
          };
          districts.push(newDist);
          districtByKey.set(normKey(newDist.id), newDist);
          districtByKey.set(normKey(newDist.name), newDist);
          districtByKey.set(normKey(newDist.code), newDist);
          usedDistrictCodes.add(`${newDist.rangeId}|${String(newDist.code).toUpperCase()}`);
          locationsAdded++;
        } else if (existingDist.rangeId !== rangeObj.id || existingDist.rangeName !== rangeObj.name) {
          existingDist.rangeId = rangeObj.id;
          existingDist.rangeName = rangeObj.name;
          existingDist.updatedAt = now;
          locationsUpdated++;
        }
      }
    }
    const psByKey = new Map<string, any>();
    for (const ps of policeStations) {
      psByKey.set(normKey(ps.id), ps);
      psByKey.set(normKey(ps.name), ps);
    }
    const officeByKey = new Map<string, any>();
    for (const off of offices) {
      officeByKey.set(normKey(off.id), off);
      officeByKey.set(normKey(off.name), off);
    }
    const specByKey = new Map<string, any>();
    for (const su of specializedUnits) {
      specByKey.set(normKey(su.id), su);
      specByKey.set(normKey(su.name), su);
    }

    for (const u of allUnits) {
      const distName = String(u.district || "").trim();
      if (!distName || normKey(distName) === "test district") continue;

      let range = rangeByKey.get(normKey(u.range))
        || rangeByKey.get(normKey(String(u.range || "").replace(/\s+range$/i, "")))
        || ranges[0];
      if (!range) continue;

      const normType = normalizeUnitType(u.type);
      let dist = districtByKey.get(normKey(distName)) || districtByKey.get(normKey(u.id));
      if (!dist) {
        // Unit rows for battalions / companies / wings carry their own name in
        // the district column; creating a District row for each of them flooded
        // locations-master with ~500 fake districts (and made every account
        // lookup quadratic, freezing the login roster). Only district-level
        // units may mint a new District.
        const districtLevel =
          normType === "district" ||
          normType === "district_office" ||
          normType === "dpo" ||
          normType === "commissionerate";
        if (!districtLevel) continue;
        const baseCode = `DST-${distName.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 4)}`;
        dist = {
          id: `dst_${distName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`,
          name: distName,
          code: uniqueCode(baseCode, range.id, usedDistrictCodes),
          stateId: state.id,
          stateName: state.name,
          rangeId: range.id,
          rangeName: range.name,
          districtHeadquarters: distName,
          spOffice: `Office of Superintendent of Police, ${distName}`,
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        districts.push(dist);
        districtByKey.set(normKey(dist.id), dist);
        districtByKey.set(normKey(dist.name), dist);
        districtByKey.set(normKey(dist.code), dist);
        locationsAdded++;
      }

      const parentUnit = u.parentId ? unitById.get(u.parentId) : undefined;
      const subDivision = parentUnit && parentUnit.id !== dist.code && normalizeUnitType(parentUnit.type) !== "district" && normalizeUnitType(parentUnit.type) !== "district_office"
        ? parentUnit.name
        : undefined;

      if (normType === "police_station") {
        const existing = psByKey.get(normKey(u.id)) || psByKey.get(normKey(u.name));
        if (existing) {
          let changed = false;
          if (!existing.subDivision && subDivision) {
            existing.subDivision = subDivision;
            changed = true;
          }
          if (changed) {
            existing.updatedAt = now;
            locationsUpdated++;
          }
        } else {
          const item = {
            id: u.id,
            name: u.name,
            code: uniqueCode(String(u.code || u.id), dist.id, usedStationCodes),
            stateId: state.id,
            stateName: state.name,
            rangeId: range.id,
            rangeName: range.name,
            districtId: dist.id,
            districtName: dist.name,
            ...(subDivision ? { subDivision } : {}),
            stationType: inferStationType(u.name),
            address: "",
            shoOfficeDetails: "",
            contactPhone: "",
            status: "ACTIVE",
            createdAt: now,
            updatedAt: now,
          };
          policeStations.push(item);
          psByKey.set(normKey(item.id), item);
          psByKey.set(normKey(item.name), item);
          locationsAdded++;
        }
        continue;
      }

      if (normType === "dpo" || normType === "district_office" || normType === "district" || normType === "commissionerate") {
        const existing = officeByKey.get(normKey(u.id)) || officeByKey.get(normKey(u.name));
        if (existing) continue;
        const officeType = normType === "dpo" || normType === "district_office" || normType === "district"
          ? "SP_OFFICE"
          : /asp/i.test(u.name) ? "ASP_OFFICE" : "DSP_OFFICE";
        const item = {
          id: u.id,
          name: u.name,
          code: u.code || u.id,
          officeType,
          stateId: state.id,
          stateName: state.name,
          rangeId: range.id,
          rangeName: range.name,
          districtId: dist.id,
          districtName: dist.name,
          physicalAddress: "",
          officeHead: "",
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        offices.push(item);
        officeByKey.set(normKey(item.id), item);
        officeByKey.set(normKey(item.name), item);
        locationsAdded++;
        continue;
      }

      // special_staff, traffic, court, police_line, gunmen, standing_guard, etc.
      const existing = specByKey.get(normKey(u.id)) || specByKey.get(normKey(u.name));
      if (existing) continue;
      const item = {
        id: u.id,
        name: u.name,
        code: u.code || u.id,
        unitType: inferSpecializedUnitType(normType, u.name),
        stateId: state.id,
        stateName: state.name,
        rangeId: range.id,
        rangeName: range.name,
        districtId: dist.id,
        districtName: dist.name,
        physicalLocation: "",
        unitHead: "",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      };
      specializedUnits.push(item);
      specByKey.set(normKey(item.id), item);
      specByKey.set(normKey(item.name), item);
      locationsAdded++;
    }

    await prisma.importedJsonDocument.upsert({
      where: { path: LOCATIONS_STORE_PATH },
      update: {
        payload: {
          ...locPayload,
          states,
          ranges,
          districts,
          offices,
          policeStations,
          specializedUnits,
          updatedAt: now,
        },
      },
      create: {
        path: LOCATIONS_STORE_PATH,
        payload: {
          ...locPayload,
          states,
          ranges,
          districts,
          offices,
          policeStations,
          specializedUnits,
          updatedAt: now,
        },
      },
    });
  }

  // ---- 2. accounts-master-store.json ----------------------------------------
  const existingAccounts = Array.isArray((existingAccDoc?.payload as any)?.accounts)
    ? ((existingAccDoc?.payload as any).accounts as Array<Record<string, any>>)
    : [];
  const existingByPno = new Map<string, Record<string, any>>();
  for (const acc of existingAccounts) {
    existingByPno.set(normalizePno(String(acc.pno || "")), acc);
  }

  const allStationsByDistrict = new Map<string, string[]>();
  for (const u of allUnits) {
    if (normalizeUnitType(u.type) !== "police_station") continue;
    const key = normKey(u.district);
    const list = allStationsByDistrict.get(key) || [];
    list.push(u.name);
    allStationsByDistrict.set(key, list);
  }

  let accountsMirrored = 0;
  for (const user of allUsers) {
    const pnoKey = normalizePno(user.pno);
    const existing = existingByPno.get(pnoKey) || {};
    const roleUpper = String(user.role || "").toUpperCase();
    const isDistrictWide = roleUpper === "SP_DISTRICT" || roleUpper === "SP";
    const isSubDiv = roleUpper === "DSP_SUBDIV" || roleUpper === "ASP";
    const districtStations = Array.from(new Set(allStationsByDistrict.get(normKey(user.unit.district)) || [])).sort();
    const subDivStations = isSubDiv ? collectDescendantStationNames(user.unitId) : [];

    const authorizedPoliceStations = isDistrictWide
      ? districtStations
      : (isSubDiv && subDivStations.length > 0)
        ? subDivStations
        : [user.unit.name];

    const jurisdictionType = isDistrictWide
      ? "DISTRICT_WIDE"
      : (isSubDiv && subDivStations.length > 0)
        ? "SUBDIVISION_MULTI_STATION"
        : "SINGLE_STATION";

    const profile: Record<string, any> = {
      ...existing,
      id: user.id,
      username: user.pno,
      pno: user.pno,
      beltNumber: user.beltNumber || user.pno,
      fullName: user.fullName,
      mobileNumber: user.mobileNumber || "",
      ...(user.email ? { email: user.email } : {}),
      designation: existing.designation || user.rank,
      rank: user.rank,
      rankDisplay: existing.rankDisplay || user.rank,
      role: user.role,
      roleDisplay: roleDisplayFor(user.role),
      assignedUnitType: assignedUnitTypeFor(user.role, user.unit.type),
      assignedUnitId: user.unitId,
      assignedUnitName: user.unit.name,
      state: existing.state || "Haryana",
      range: user.unit.range || existing.range || "Karnal Range",
      district: user.unit.district || existing.district || "Panipat",
      authorizedDistricts: existing.authorizedDistricts || [user.unit.district || "Panipat"],
      policeStation: user.unit.name,
      authorizedPoliceStations,
      jurisdictionType,
      specialAllocations: Array.isArray(existing.specialAllocations) ? existing.specialAllocations : [],
      status: user.status,
      authSource: user.authSource,
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };
    delete profile.passwordHash;
    delete profile["plainPin" + "Sample"];

    existingByPno.set(pnoKey, profile);
    accountsMirrored++;
  }

  await prisma.importedJsonDocument.upsert({
    where: { path: ACCOUNTS_STORE_PATH },
    update: { payload: { accounts: Array.from(existingByPno.values()), updatedAt: now } as any },
    create: { path: ACCOUNTS_STORE_PATH, payload: { accounts: Array.from(existingByPno.values()), updatedAt: now } as any },
  });

  // ---- 3. station-roster/<key>.json -----------------------------------------
  // In HRMS_LIVE mode we rebuild from the fresh HRMS pull and merge any ACTIVE
  // prisma.user officers missing from persons.working_unit_id.
  // In POSTGRES_RECONCILE mode (no HRMS_DATABASE_URL), we MERGE into existing
  // station-roster/*.json docs so roster-only staff (ERV, Riders, Constables,
  // SPOs, General Duty) are NEVER wiped out or shrunk!
  const hasLiveRoster = Boolean(options?.hrmsRosterMembers && options.hrmsRosterMembers.length > 0);
  const docsByKey = new Map<string, Array<{
    id: string;
    name: string;
    rank: string;
    category: "SHO" | "EO_IO" | "GENERAL" | "ERV" | "RIDER" | "MHC" | "MM";
    pno: string;
    beltNumber: string;
    mobile: string;
    email?: string;
    assignedDuty: string;
    shift: string;
    postingDate: string;
    status: "ON_DUTY";
    stationName: string;
    postingUnit?: string;
  }>>();

  if (hasLiveRoster) {
    for (const member of options!.hrmsRosterMembers!) {
      const key = stationRosterKey(member.stationName);
      if (!key) continue;
      const list = docsByKey.get(key) || [];
      list.push(member);
      docsByKey.set(key, list);
    }
  } else {
    const existingRosterDocs = await prisma.importedJsonDocument.findMany({
      where: { path: { startsWith: "station-roster/" } },
      select: { path: true, payload: true },
    });
    for (const doc of existingRosterDocs) {
      const key = doc.path.replace(/^station-roster\//, "").replace(/\.json$/, "");
      const arr = Array.isArray(doc.payload) ? [...(doc.payload as any[])] : [];
      docsByKey.set(key, arr);
    }
  }

  // Always preserve every ACTIVE prisma.user officer in their station roster,
  // even if HRMS persons.working_unit_id points at the parent district unit
  // (e.g. an SHO posted via daily roster while persons.working_unit_id = panipat-district).
  for (const u of allUsers) {
    if (u.status !== "ACTIVE") continue;
    const key = stationRosterKey(u.unit.name);
    if (!key) continue;
    const list = docsByKey.get(key) || [];
    const pnoUpper = normalizePno(u.pno);
    const existing = list.find((m) => normalizePno(m.pno) === pnoUpper);
    if (existing) {
      if (String(u.role || "").toUpperCase() === "SHO" && existing.category !== "SHO") {
        existing.category = "SHO";
        existing.assignedDuty = "SHO";
      }
      continue;
    }
    list.unshift({
      id: `hrms-staff-${pnoUpper}`,
      name: u.fullName,
      rank: u.rank,
      category: rosterCategoryFromRole(u.role),
      pno: u.pno,
      beltNumber: u.beltNumber || u.pno,
      mobile: u.mobileNumber || "",
      email: u.email || "",
      assignedDuty: String(u.role || "").toUpperCase() === "SHO"
        ? "SHO"
        : u.role === "ENQUIRY_OFFICER"
          ? "IO / Enquiry Officer"
          : u.role.replace(/_/g, " "),
      shift: ["ASP", "DSP_SUBDIV", "SP_DISTRICT", "SP"].includes(String(u.role).toUpperCase())
        ? "Round the Clock (24x7)"
        : "Day Shift (08:00 - 20:00)",
      postingDate: now.slice(0, 10),
      status: "ON_DUTY" as const,
      stationName: u.unit.name,
      postingUnit: u.unit.name,
    });
    docsByKey.set(key, list);
  }

  let rostersSynced = 0;
  let rosterMembersTotal = 0;
  for (const [key, members] of docsByKey) {
    await prisma.importedJsonDocument.upsert({
      where: { path: `station-roster/${key}.json` },
      update: { payload: members as any },
      create: { path: `station-roster/${key}.json`, payload: members as any },
    });
    rostersSynced++;
    rosterMembersTotal += members.length;
  }

  return {
    locationsAdded,
    locationsUpdated,
    accountsMirrored,
    rostersSynced,
    rosterMembersTotal,
  };
}

let activeSyncPromise: Promise<HrmsSyncResult> | null = null;

/**
 * Reconciles CMS PostgreSQL master stores (`locations-master-store.json`,
 * `accounts-master-store.json`, `station-roster/<key>.json`) from existing
 * `PoliceUnit` + `User` tables when `HRMS_DATABASE_URL` is not configured.
 */
export async function reconcileHrmsStoresFromPostgres(actor?: HrmsSyncActor): Promise<HrmsSyncResult> {
  const mirrored = await syncStoresFromPostgresUnitsAndUsers();
  const remaining = await prisma.user.count();
  const syncedAt = new Date().toISOString();

  await appendAuditLog({
    action: "HRMS_SYNC_RECONCILE",
    actorPno: actor?.pno,
    actorName: actor?.name,
    summary: `Reconciled CMS stores from PostgreSQL: ${mirrored.locationsAdded} locations added, ${mirrored.accountsMirrored} accounts mirrored, ${mirrored.rostersSynced} rosters synced.`,
    details: { mode: "POSTGRES_RECONCILE", ...mirrored, remaining },
  });

  return {
    mode: "POSTGRES_RECONCILE",
    synced: mirrored.accountsMirrored,
    created: 0,
    updated: mirrored.accountsMirrored,
    skipped: 0,
    removed: 0,
    remaining,
    ...mirrored,
    syncedAt,
  };
}

export async function syncHrmsPanipatUsers(actor?: HrmsSyncActor): Promise<HrmsSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const hrmsUrl = process.env.HRMS_DATABASE_URL;
    if (!hrmsUrl) {
      throw new Error("HRMS_DATABASE_URL is not configured");
    }

  const fullUnitMap = unitMap();
  const districtUnitIds = configuredDistrictUnits();
  const stateWideSync = allHrmsDistrictUnits().every((id) => districtUnitIds.includes(id));
  const goStaffs = goStaffsUnit();
    const defaultPin = process.env.CMS_DEFAULT_OFFICER_PIN || "1234";

    const hrms = new Client({ connectionString: hrmsUrl });
    await hrms.connect();

    type HrmsUnit = {
      id: string;
      name: string;
      parent_id: string | null;
      unit_type_id: string;
    };

    type HrmsPerson = {
      hrms_id: string;
      upc: string | null;
      belt_no: string | null;
      name: string | null;
      rank: string | null;
      rank_exemptee: string | null;
      role_title: string | null;
      working_unit_id: string;
      mobile: string | null;
      email: string | null;
    };

    let hrmsUnits: HrmsUnit[] = [];
    let stationPersons: HrmsPerson[] = [];
    let goStaffPersons: HrmsPerson[] = [];

    try {
      await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");

      const { rows: statusColumn } = await hrms.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_name = 'persons' AND column_name = 'status' LIMIT 1`,
      );
      const activeOnly = statusColumn.length > 0
        ? `AND LOWER(TRIM(COALESCE(p.status::text, 'Active'))) = 'active'`
        : "";

      const unitsQuery = `
        WITH RECURSIVE tree AS (
          SELECT id, name, parent_id, unit_type_id
          FROM units
          WHERE id = ANY($1::text[])
          UNION ALL
          SELECT u.id, u.name, u.parent_id, u.unit_type_id
          FROM units u
          INNER JOIN tree t ON u.parent_id = t.id
        )
        SELECT DISTINCT id, name, parent_id, unit_type_id
        FROM tree
        ORDER BY unit_type_id, name
      `;
      hrmsUnits = (await hrms.query(unitsQuery, [districtUnitIds])).rows as HrmsUnit[];

      const resolvedUnitIds = Array.from(
        new Set([...Object.keys(fullUnitMap), ...hrmsUnits.map((u) => u.id)]),
      );

      const stationQuery = `
        SELECT
          p.id::text AS hrms_id,
          p.upc,
          p.belt_no,
          p.name,
          p.rank,
          p.rank_exemptee,
          COALESCE(p.role, '') AS role_title,
          p.working_unit_id,
          p.mobile,
          p.email
        FROM persons p
        WHERE p.working_unit_id = ANY($1::text[])
          ${activeOnly}
        ORDER BY p.working_unit_id, p.name
      `;
      stationPersons = (await hrms.query(stationQuery, [resolvedUnitIds])).rows as HrmsPerson[];

      const goUnitCandidates = Array.from(
        new Set([
          goStaffs,
          ...districtUnitIds,
          ...hrmsUnits
            .filter((u) => u.unit_type_id === "go_staffs" || u.unit_type_id === "district" || u.unit_type_id === "commissionerate")
            .map((u) => u.id),
        ]),
      );
      const goStaffQuery = `
        SELECT
          p.id::text AS hrms_id,
          p.upc,
          p.belt_no,
          p.name,
          p.rank,
          p.rank_exemptee,
          COALESCE(p.role, '') AS role_title,
          p.working_unit_id,
          p.mobile,
          p.email
        FROM persons p
        WHERE p.working_unit_id = ANY($1::text[])
          ${activeOnly}
          AND (
            UPPER(COALESCE(p.rank_exemptee, '')) ~ '(^|[^A-Z])(SP|ASP|DSP|DCP|ACP|CP)([^A-Z]|$)'
            OR UPPER(COALESCE(p.rank, '')) ~ '(^|[^A-Z])(SP|ASP|DSP|DCP|ACP|CP)([^A-Z]|$)'
          )
        ORDER BY p.name
      `;
      goStaffPersons = (await hrms.query(goStaffQuery, [goUnitCandidates])).rows as HrmsPerson[];

      // Some HRMS snapshots use a different personnel-status vocabulary. If
      // the status predicate matched nothing, retry once without it instead of
      // treating the whole state as having zero officers (which would retire
      // every existing login account).
      if (statusColumn.length > 0 && activeOnly && stationPersons.length === 0 && goStaffPersons.length === 0) {
        console.warn("[hrms-sync] HRMS status filter returned no personnel; retrying without the status predicate.");
        stationPersons = (await hrms.query(stationQuery.replace(activeOnly, ""), [resolvedUnitIds])).rows as HrmsPerson[];
        goStaffPersons = (await hrms.query(goStaffQuery.replace(activeOnly, ""), [goUnitCandidates])).rows as HrmsPerson[];
      }
    } finally {
      await hrms.end().catch(() => {});
    }

    if (hrmsUnits.length === 0) {
      throw new Error("HRMS sync aborted: no HRMS units were returned; existing CMS accounts were left untouched.");
    }
    if (stationPersons.length === 0 && goStaffPersons.length === 0) {
      throw new Error("HRMS sync aborted: no HRMS personnel were returned; existing CMS accounts were left untouched.");
    }
    console.log(
      `[hrms-sync] Scope ${districtUnitIds.length} roots -> ${hrmsUnits.length} units; ` +
      `${stationPersons.length} unit personnel, ${goStaffPersons.length} go-staff.`,
    );

    const hrmsUnitById = new Map<string, HrmsUnit>(hrmsUnits.map((u) => [u.id, u]));
    const resolvedCmsUnitMap: Record<string, string> = { ...fullUnitMap };
    const districtNameById = new Map<string, string>();
    for (const u of hrmsUnits) {
      if (u.unit_type_id === "district" || u.unit_type_id === "commissionerate") {
        districtNameById.set(u.id, cleanDistrictLabel(u.name));
      }
    }

    const getCmsUnitId = (hrmsUnit: HrmsUnit): string => {
      if (fullUnitMap[hrmsUnit.id]) return fullUnitMap[hrmsUnit.id];
      if (hrmsUnit.id === goStaffs) return GO_STAFFS_CMS_UNIT;
      return unitCodeFromId(hrmsUnit.id);
    };

    const resolveDistrictName = (unit: HrmsUnit): string => {
      const visited = new Set<string>();
      let current: HrmsUnit | undefined = unit;
      while (current && !visited.has(current.id)) {
        visited.add(current.id);
        const mapped = districtNameById.get(current.id);
        if (mapped) return mapped;
        current = current.parent_id ? hrmsUnitById.get(current.parent_id) : undefined;
      }
      return cleanDistrictLabel(unit.name);
    };

    for (const u of hrmsUnits) {
      const cmsId = getCmsUnitId(u);
      resolvedCmsUnitMap[u.id] = cmsId;
      const distName = resolveDistrictName(u);
      const existingUnit = await prisma.policeUnit.findUnique({ where: { id: cmsId }, select: { id: true, code: true } });
      const normalizedType = normalizeUnitType(u.unit_type_id);
      if (existingUnit) {
        await prisma.policeUnit.update({
          where: { id: cmsId },
          data: {
            type: normalizedType,
            district: distName,
            parentId: u.parent_id && resolvedCmsUnitMap[u.parent_id] && resolvedCmsUnitMap[u.parent_id] !== cmsId
              ? resolvedCmsUnitMap[u.parent_id]
              : undefined,
          },
        }).catch(() => {});
      } else {
        const code = unitCodeFromId(u.id);
        await prisma.policeUnit.upsert({
          where: { code },
          update: {
            name: u.name,
            type: normalizedType,
            district: distName,
          },
          create: {
            id: cmsId,
            code,
            name: u.name,
            type: normalizedType,
            district: distName,
            range: "Karnal Range",
          },
        }).catch(() => {});
      }
    }

    // Second pass for parentId links once all units exist
    for (const u of hrmsUnits) {
      const cmsId = resolvedCmsUnitMap[u.id];
      const parentCmsId = u.parent_id ? resolvedCmsUnitMap[u.parent_id] : undefined;
      if (cmsId && parentCmsId && parentCmsId !== cmsId) {
        await prisma.policeUnit.update({ where: { id: cmsId }, data: { parentId: parentCmsId } }).catch(() => {});
      }
    }

    // Respect manualStatusOverride on existing accounts
    const existingAccDoc = await prisma.importedJsonDocument.findUnique({ where: { path: ACCOUNTS_STORE_PATH } });
    const existingProfileByPno = new Map<string, Record<string, any>>();
    for (const acc of (Array.isArray((existingAccDoc?.payload as any)?.accounts) ? (existingAccDoc?.payload as any).accounts : [])) {
      existingProfileByPno.set(normalizePno(String(acc.pno || "")), acc);
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;
    let removed = 0;
    const eligiblePnos = new Set<string>();
    const eligibleUnitIds = new Set<string>();
    const eligibleDistricts = new Set<string>();
    const cmsUnitDistrictById = new Map<string, string>();
    for (const u of hrmsUnits) {
      const cmsId = resolvedCmsUnitMap[u.id];
      const distName = districtNameById.get(u.id);
      if (cmsId && distName) {
        cmsUnitDistrictById.set(cmsId, String(distName).trim().toLowerCase());
      }
    }

    // Returns the contact value when no OTHER user already holds it, else null.
    // User.mobileNumber / User.email are @unique, and HRMS reuses both across
    // people; a blind write throws P2002 and used to abort the whole pull.
    const uniqueContactValue = async (
      field: "mobileNumber" | "email",
      value: string | null,
      excludeUserId: string | null,
    ): Promise<string | null> => {
      if (!value) return null;
      const holder = await prisma.user.findFirst({
        where: {
          [field]: value,
          ...(excludeUserId ? { NOT: { id: excludeUserId } } : {}),
        },
        select: { id: true },
      });
      return holder ? null : value;
    };

    const upsertOfficer = async (
      person: HrmsPerson,
      cmsUnitId: string,
      cmsRole: string,
      cmsRank: string,
    ) => {
      const rawPno = person.upc?.trim() || person.belt_no?.trim() || `HRMS-${person.hrms_id}`;
      const pno = normalizePno(rawPno);
      const fullName = (person.name || "").trim() || `Officer ${person.hrms_id}`;
      const beltNumber = person.belt_no?.trim() || pno;
      const profile = existingProfileByPno.get(pno);
      const targetStatus = profile?.manualStatusOverride === true ? (profile.status || "INACTIVE") : "ACTIVE";

      const existing = await prisma.user.findUnique({
        where: { pno },
        select: {
          id: true,
          pno: true,
          fullName: true,
          authSource: true,
          mobileNumber: true,
          email: true,
          unit: { select: { district: true, name: true } },
        },
      });

      if (existing && (existing.authSource === "TEST" || isTestAccountIdentity({
        id: existing.id,
        pno: existing.pno,
        fullName: existing.fullName,
        authSource: existing.authSource,
        unit: existing.unit,
      }))) {
        return;
      }
      eligiblePnos.add(pno);
      eligibleUnitIds.add(cmsUnitId);
      const mappedDist = cmsUnitDistrictById.get(cmsUnitId) || existing?.unit?.district?.trim().toLowerCase();
      if (mappedDist) eligibleDistricts.add(mappedDist);

      // User.mobileNumber / User.email are UNIQUE in the CMS schema, while HRMS
      // can carry the same number/email on several people (or a disguised
      // duplicate). Writing it blindly made ONE row abort the whole state-wide
      // pull with P2002, so the sync fell back to the district-only roster.
      // Keep the incoming value only when HRMS actually holds a usable, unique
      // one; otherwise KEEP what the account already has. Writing NULL over a
      // working number is what silently killed OTP login for officers whose
      // HRMS cell is blank or shared (e.g. UDBH0J lost 7404539983 on a sync).
      const mobileForWrite = (await uniqueContactValue(
        "mobileNumber",
        normalizeHrmsMobile(person.mobile),
        existing?.id ?? null,
      )) ?? existing?.mobileNumber ?? null;
      const emailForWrite = (await uniqueContactValue(
        "email",
        person.email?.trim() || null,
        existing?.id ?? null,
      )) ?? existing?.email ?? null;

      if (existing) {
        try {
          await prisma.user.update({
            where: { pno },
            data: {
              fullName,
              rank: cmsRank,
              role: cmsRole,
              beltNumber,
              unitId: cmsUnitId,
              mobileNumber: mobileForWrite,
              email: emailForWrite,
              status: targetStatus,
              authSource: "HRMS",
            },
          });
          updated += 1;
        } catch (error) {
          skipped += 1;
          console.warn(`[hrms-sync] skipped update ${pno}:`, (error as Error).message.slice(0, 160));
        }
        return;
      }

      const legacyMatch = await findLegacyCounterpart(pno, beltNumber, fullName);
      if (legacyMatch) {
        if (
          legacyMatch.authSource === "TEST" ||
          isTestAccountIdentity({
            id: legacyMatch.id,
            pno: legacyMatch.pno,
            fullName: legacyMatch.fullName,
            authSource: legacyMatch.authSource,
            unit: legacyMatch.unit,
          })
        ) {
          return;
        }
        const legacyMobile = (await uniqueContactValue(
          "mobileNumber",
          normalizeHrmsMobile(person.mobile),
          legacyMatch.id,
        )) ?? legacyMatch.mobileNumber ?? null;
        const legacyEmail = (await uniqueContactValue(
          "email",
          person.email?.trim() || null,
          legacyMatch.id,
        )) ?? legacyMatch.email ?? null;
        try {
          await prisma.user.update({
            where: { id: legacyMatch.id },
            data: {
              fullName,
              rank: cmsRank,
              role: cmsRole,
              beltNumber,
              unitId: cmsUnitId,
              mobileNumber: legacyMobile,
              email: legacyEmail,
              status: targetStatus,
              authSource: "HRMS",
            },
          });
          updated += 1;
        } catch (error) {
          skipped += 1;
          console.warn(`[hrms-sync] skipped adopt ${pno}:`, (error as Error).message.slice(0, 160));
        }
        return;
      }

      const createMobile = await uniqueContactValue(
        "mobileNumber",
        normalizeHrmsMobile(person.mobile),
        null,
      );
      const createEmail = await uniqueContactValue(
        "email",
        person.email?.trim() || null,
        null,
      );

      try {
        await prisma.user.create({
          data: {
            id: `usr_hrms_${pno.replace(/[^A-Za-z0-9_-]/g, "_")}`,
            pno,
            fullName,
            rank: cmsRank,
            role: cmsRole,
            beltNumber,
            unitId: cmsUnitId,
            mobileNumber: createMobile,
            email: createEmail,
            status: targetStatus,
            authSource: "HRMS",
            passwordHash: hashPin(defaultPin),
          },
        });
        created += 1;
      } catch (error) {
        skipped += 1;
        console.warn(`[hrms-sync] skipped ${pno}:`, (error as Error).message.slice(0, 160));
      }
    };

    for (const person of stationPersons) {
      const cmsUnitId = resolvedCmsUnitMap[person.working_unit_id];
      if (!cmsUnitId) {
        skipped += 1;
        continue;
      }
      const unitType = hrmsUnitById.get(person.working_unit_id)?.unit_type_id || "police_station";
      const cmsRole = mapUnitOfficerRole(unitType, person.role_title, person.rank, person.rank_exemptee);
      if (!cmsRole) {
        // Keep transferred/unassigned officers ACTIVE — never deactivate them.
        // If this officer previously held SHO in CMS and HRMS now moved them or
        // cleared their SHO role, update their unitId & role to STATION_STAFF so
        // the old station never shows a duplicate/stale SHO.
        const rawPno = person.upc?.trim() || person.belt_no?.trim() || "";
        const pno = rawPno ? normalizePno(rawPno) : "";
        if (pno) {
          const prev = await prisma.user.findUnique({ where: { pno }, select: { id: true, role: true, unitId: true } });
          if (prev && prev.role === "SHO") {
            await prisma.user.update({
              where: { id: prev.id },
              data: {
                unitId: cmsUnitId,
                role: "STATION_STAFF",
                rank: normalizeCmsRank(person.rank, person.rank_exemptee),
                status: "ACTIVE",
              },
            });
            updated += 1;
            continue;
          }
        }
        skipped += 1;
        continue;
      }
      await upsertOfficer(person, cmsUnitId, cmsRole, normalizeCmsRank(person.rank, person.rank_exemptee));
    }

    for (const person of goStaffPersons) {
      const cmsRole = mapGoStaffRole(person.rank, person.rank_exemptee);
      if (!cmsRole) {
        skipped += 1;
        continue;
      }
      const targetUnitId = resolvedCmsUnitMap[person.working_unit_id] || GO_STAFFS_CMS_UNIT;
      await upsertOfficer(person, targetUnitId, cmsRole, normalizeCmsRank(person.rank, person.rank_exemptee));
    }

    // HRMS is the authoritative login source. Any active real officer account
    // not present in the current HRMS pull (including legacy/manual accounts
    // that are not HRMS-synced) is retired from login. Test accounts are kept.
    // Rows are deactivated, never deleted, so FIR/complaint history stays intact.
    const staleScopeUnitIds = new Set(
      hrmsUnits.map((unit) => resolvedCmsUnitMap[unit.id]).filter(Boolean),
    );
    const staleScopeDistricts = new Set(
      Array.from(districtNameById.values())
        .map((name) => String(name || "").trim().toLowerCase())
        .filter(Boolean),
    );
    const activeUsers = await prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        pno: true,
        fullName: true,
        beltNumber: true,
        rank: true,
        role: true,
        mobileNumber: true,
        authSource: true,
        unitId: true,
        unit: { select: { name: true, district: true } },
      },
    });
    const skippedEmptyDistricts = Array.from(staleScopeDistricts).filter(
      (d) => !eligibleDistricts.has(d),
    );
    if (skippedEmptyDistricts.length > 0) {
      console.warn(
        `[hrms-sync] Preserving existing active accounts for district(s) with 0 eligible officers in this pull: ${skippedEmptyDistricts.join(", ")}`,
      );
    }
    const inRetirementScope = (u: { unitId: string; unit?: { district?: string | null } | null }) => {
      const inSyncedUnit = staleScopeUnitIds.has(u.unitId) && eligibleUnitIds.has(u.unitId);
      const distKey = String(u.unit?.district || "").trim().toLowerCase();
      const inSyncedDistrict = staleScopeDistricts.has(distKey) && eligibleDistricts.has(distKey);
      return inSyncedUnit || inSyncedDistrict;
    };

    // The old Panipat sync created some accounts as usr_hrms_per_<belt/PNO>
    // while the unified HRMS pull later created the canonical usr_hrms_<UPC>
    // row. The legacy row is usually inactive, so active-users-only cleanup
    // cannot see it. Move current FIR/complaint assignments to the canonical
    // row before retiring the duplicate.
    const eligibleActiveUsers = activeUsers.filter(
      (u) =>
        eligiblePnos.has(normalizePno(u.pno)) &&
        u.authSource !== "TEST" &&
        !isTestAccountIdentity(u),
    );
    const legacyDuplicates = await prisma.user.findMany({
      where: { id: { startsWith: "usr_hrms_per_", mode: "insensitive" } },
      select: {
        id: true,
        pno: true,
        fullName: true,
        beltNumber: true,
        rank: true,
        authSource: true,
        unitId: true,
        unit: { select: { district: true, name: true } },
      },
    });
    let mergedLegacy = 0;
    let movedLegacyRefs = 0;
    const identityKeys = (u: { pno?: string | null; beltNumber?: string | null }) =>
      new Set(
        [normalizePno(u.pno || ""), normalizePno(u.beltNumber || "")].filter(Boolean),
      );
    const nameKey = (value?: string | null) =>
      String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
    for (const legacy of legacyDuplicates) {
      if (legacy.authSource === "TEST" || isTestAccountIdentity(legacy)) continue;
      if (eligiblePnos.has(normalizePno(legacy.pno))) continue;
      if (!inRetirementScope(legacy)) continue;

      const legacySuffix = /^usr_hrms_per_(.+)$/i.exec(legacy.id)?.[1]?.toLowerCase() || "";
      const legacyKeys = identityKeys(legacy);
      const candidates = eligibleActiveUsers.filter((target) => {
        if (nameKey(target.fullName) !== nameKey(legacy.fullName)) return false;
        const targetSuffix = /^usr_hrms_(.+)$/i.exec(target.id)?.[1]?.toLowerCase() || "";
        if (legacySuffix && targetSuffix && legacySuffix === targetSuffix) return true;
        if (target.unitId !== legacy.unitId) return false;
        const targetKeys = identityKeys(target);
        return Array.from(legacyKeys).some((key) => targetKeys.has(key));
      });
      if (candidates.length !== 1) continue;
      const target = candidates[0];
      const movedRefs = await repointLegacyAssignmentReferences(legacy.id, {
        id: target.id,
        pno: target.pno,
        fullName: target.fullName,
        rank: target.rank,
        beltNumber: target.beltNumber,
        mobileNumber: target.mobileNumber,
      });
      if (movedRefs > 0) {
        movedLegacyRefs += movedRefs;
        mergedLegacy += 1;
      }
    }
    if (mergedLegacy > 0) {
      console.log(
        `[hrms-sync] Repointed ${movedLegacyRefs} current case assignment(s) from ${mergedLegacy} legacy duplicate account(s).`,
      );
    }

    if (eligiblePnos.size === 0) {
      if (stateWideSync) {
        throw new Error("HRMS personnel were returned but none mapped to a CMS login role; the sync aborted before retiring existing accounts.");
      }
      console.warn("[hrms-sync] No HRMS person mapped to a CMS login role; stale-account retirement skipped.");
    } else {
      const staleIds = activeUsers
        .filter((u) => {
          if (u.authSource === "TEST" || isTestAccountIdentity(u)) return false;
          if (isManualSpAccount(u)) return false;
          if (eligiblePnos.has(normalizePno(u.pno))) return false;
          return inRetirementScope(u);
        })
        .map((u) => u.id);
      if (staleIds.length > 0) {
        const deactivated = await prisma.user.updateMany({
          where: { id: { in: staleIds } },
          data: { status: "INACTIVE", authSource: "LEGACY" },
        });
        removed = deactivated.count;
      }
    }

    // Build full live HRMS roster list (including constables/ERV/Riders/all unit staff)
    const cmsUnitNames = await prisma.policeUnit.findMany({
      where: { id: { in: Array.from(new Set(Object.values(resolvedCmsUnitMap))) } },
      select: { id: true, name: true },
    });
    const cmsUnitNameById = new Map(cmsUnitNames.map((u) => [u.id, u.name]));
    const today = new Date().toISOString().slice(0, 10);

    const hrmsRosterMembers = stationPersons.map((p) => {
      const cmsUnitId = resolvedCmsUnitMap[p.working_unit_id];
      const hrmsUnit = hrmsUnitById.get(p.working_unit_id);
      const displayUnit = (cmsUnitId && cmsUnitNameById.get(cmsUnitId)) || hrmsUnit?.name || p.working_unit_id;
      const pno = (p.upc?.trim() || p.belt_no?.trim() || `HRMS-${p.hrms_id}`).toUpperCase();
      return {
        id: `hrms-staff-${pno}`,
        name: (p.name || "").trim() || `Officer ${p.hrms_id}`,
        rank: p.rank_exemptee?.trim() || p.rank?.trim() || "Constable",
        category: rosterCategoryFromRole(p.role_title),
        pno,
        beltNumber: p.belt_no?.trim() || "",
        mobile: p.mobile?.trim() || "",
        email: p.email?.trim() || "",
        assignedDuty: p.role_title?.trim() || "General Duty",
        shift: mapGoStaffRole(p.rank, p.rank_exemptee) ? "Round the Clock (24x7)" : "Day Shift (08:00 - 20:00)",
        postingDate: today,
        status: "ON_DUTY" as const,
        stationName: displayUnit,
        postingUnit: displayUnit,
      };
    });

    const mirrored = await syncStoresFromPostgresUnitsAndUsers({ hrmsRosterMembers });
    const remaining = await prisma.user.count();
    const syncedAt = new Date().toISOString();

    await appendAuditLog({
      action: "HRMS_SYNC_LIVE",
      actorPno: actor?.pno,
      actorName: actor?.name,
      summary: `Live HRMS pull sync: ${created} created, ${updated} updated, ${skipped} skipped, ${mergedLegacy} legacy duplicate(s) merged, ${mirrored.locationsAdded} locations added, ${mirrored.rostersSynced} rosters synced.`,
      details: {
        mode: "HRMS_LIVE",
        created,
        updated,
        skipped,
        remaining,
        mergedLegacy,
        movedLegacyRefs,
        ...mirrored,
      },
    });

    return {
      mode: "HRMS_LIVE",
      synced: created + updated,
      created,
      updated,
      skipped,
      removed,
      remaining,
      ...mirrored,
      syncedAt,
    };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
