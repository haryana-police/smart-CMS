/**
 * HRMS (SETU / vacancy & duty management) → CMS roster sync — WHOLE PANIPAT DISTRICT.
 *
 * Scope: every unit in the Panipat district subtree (all police stations, police posts,
 * traffic, special staff / CIA, police lines, GO staffs, summon staff) instead of the
 * three police stations the original sync covered.
 *
 * What it writes (CMS side only — the HRMS database is opened read-only):
 *   - PoliceUnit rows for each district unit that actually holds an officer
 *     (type mapped from the HRMS unit_type, district = Panipat, range = Karnal Range)
 *   - User accounts for the officer-grade staff (SHO / IO / MHC / MM / ASP)
 *   - .runtime/hrms-panipat-staff.json — debugging export (never committed; the
 *     app itself reads the per-station roster documents from PostgreSQL)
 *   - station-roster/<station>.json documents served by /api/station-profile/roster
 *   - officer accounts that left the district are marked INACTIVE (never deleted)
 *
 * Run: node scripts/sync-hrms-panipat-district.mjs   (needs HRMS_DATABASE_URL + POSTGRES_DATABASE_URL)
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes, scryptSync } from "node:crypto";
import { Client } from "pg";
import { PrismaClient } from "@prisma/client";

function hashPin(pin) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pin, salt, 64).toString("hex")}`;
}

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const idx = trimmed.indexOf("=");
      if (idx <= 0) continue;
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      if (!process.env[key]) process.env[key] = val;
    }
  }
}

loadEnv();

const DRY_RUN = process.env.HRMS_DRY === "1";
const HRMS_URL = process.env.HRMS_DATABASE_URL;
if (!HRMS_URL) {
  console.log("[hrms-panipat] HRMS_DATABASE_URL is not set; skipping HRMS sync.");
  process.exit(0);
}

// ---- scope -----------------------------------------------------------------
const DISTRICT_UNIT_ID = "panipat-district"; // HRMS id of the district core unit
const CMS_DISTRICT_ID = "DST-PNP"; // the PoliceUnit row the CMS already has for Panipat
const CMS_DISTRICT = "Panipat";
const CMS_RANGE = "Karnal Range";

// HRMS unit_type -> CMS PoliceUnit.type (CMS vocabulary)
const UNIT_TYPE_MAP = {
  police_station: "POLICE_STATION",
  police_post: "POLICE_POST",
  grp_sub_division: "POLICE_STATION",
  district: "DISTRICT_OFFICE",
  dpo: "DISTRICT_OFFICE",
  special_staff: "INVESTIGATION_UNIT",
  traffic: "SPECIALIZED_UNIT",
  court: "OTHER",
  go_staffs: "OTHER",
  police_line: "OTHER",
  standing_guard: "OTHER",
  gunmen: "OTHER",
};

// Display names for the three stations the app already ships with — keep them byte-identical
// so their station-roster document keys stay stable.
const STATION_DISPLAY_MAP = {
  "ps-chandnibagh": "PS Chandni Bagh Panipat",
  "ps-industrial-sector-29-panipat": "PS Industrial Sector 29 Panipat",
  "ps-cyber-crime-police-station-panipat": "PS Cyber Crime Panipat",
};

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

function isAboveConstable(rank, rankExemptee) {
  const r1 = String(rank || "").trim().toUpperCase();
  const r2 = String(rankExemptee || "").trim().toUpperCase();
  return ABOVE_CONSTABLE_RANKS.has(r1) || ABOVE_CONSTABLE_RANKS.has(r2);
}

function normalizeCmsRank(rank, rankExemptee) {
  const r = String(rankExemptee || rank || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  if (r === "ASP" || /\bASP\b/.test(r) || r.includes("ADDL SP") || r.includes("ADDITIONAL SP")) return "ASP";
  if (r === "DSP" || /\bDSP\b/.test(r) || r.includes("DEPUTY SP")) return "DSP";
  // SI / ASI must be resolved BEFORE the generic "INSP" match below:
  // "SUB INSPECTOR" and "ASSISTANT SUB INSPECTOR" both contain "INSP".
  if (/\bASST\b|\bASSISTANT\b/.test(r) && r.includes("INSP")) return "ASSISTANT_SUB_INSPECTOR";
  if (/\bASI\b/.test(r)) return "ASSISTANT_SUB_INSPECTOR";
  if ((/\bSUB\b/.test(r) && r.includes("INSP")) || /\bSI\b/.test(r)) return "SUB_INSPECTOR";
  if (r.includes("INSP")) return "INSPECTOR";
  if (r === "HC" || r.includes("HEAD")) return "HEAD_CONSTABLE";
  return "CONSTABLE";
}

function isAsp(rank, rankExemptee) {
  return /\bASP\b/i.test(String(rankExemptee || "")) || /\bASP\b/i.test(String(rank || ""));
}

function mapCmsRole(hrmsRoleTitle, rank, rankExemptee) {
  const title = String(hrmsRoleTitle || "").trim().toUpperCase();
  const r = String(rankExemptee || rank || "").trim().toUpperCase();
  if (title === "SP" || /\bSP\b/.test(r) && !/\bASP\b|\bDSP\b|\bSUB\b/.test(r)) return "SP_DISTRICT";
  if (title === "DSP" || title === "SDPO" || /\bDSP\b|\bDEPUTY SP\b/.test(r)) return "DSP_SUBDIV";
  if (title === "SHO") return "SHO";
  if (title === "IO") return "ENQUIRY_OFFICER";
  if (title.includes("MHC") && isAboveConstable(rank, rankExemptee)) return "MHC_GD_INCHARGE";
  if (title.includes("MM") && isAboveConstable(rank, rankExemptee)) return "MM";
  return null;
}

const ACCOUNTS_STORE_PATH = "accounts-master-store.json";
const LOCATIONS_STORE_PATH = "locations-master-store.json";

function collectDescendantStations(rootUnitId, unitById, childrenByParent) {
  const stations = [];
  const seen = new Set();
  const stack = [rootUnitId];
  while (stack.length) {
    const current = stack.pop();
    if (!current || seen.has(current)) continue;
    seen.add(current);
    const unit = unitById.get(current);
    if (unit && unit.unit_type_id === "police_station") {
      stations.push(stationDisplayName(unit.id, unit.name));
    }
    for (const childId of childrenByParent.get(current) || []) {
      stack.push(childId);
    }
  }
  return Array.from(new Set(stations)).sort();
}

function inferStationType(name) {
  const lower = String(name || "").toLowerCase();
  if (lower.includes("cyber")) return "CYBER";
  if (lower.includes("women") || lower.includes("mahila")) return "WOMEN";
  if (lower.includes("traffic")) return "TRAFFIC";
  if (lower.includes("industrial") || lower.includes("sector 29")) return "INDUSTRIAL";
  if (lower.includes("railway") || lower.includes("grp")) return "RAILWAY";
  if (lower.includes("highway")) return "HIGHWAY";
  return "URBAN";
}

function inferUnitType(unitTypeId, name) {
  const lower = String(name || "").toLowerCase();
  if (lower.includes("cia")) return "CIA";
  if (lower.includes("cyber")) return "CYBER_CELL";
  if (lower.includes("traffic")) return "TRAFFIC";
  if (lower.includes("women") || lower.includes("mahila")) return "WOMEN_CELL";
  if (lower.includes("anc")) return "ANC";
  if (lower.includes("avt") || lower.includes("anti vehicle")) return "AVT";
  if (lower.includes("missing")) return "MISSING_PERSON_CELL";
  if (lower.includes("po staff")) return "PO_STAFF";
  if (unitTypeId === "traffic") return "TRAFFIC";
  if (unitTypeId === "special_staff") return "SPECIAL_INVESTIGATION_UNIT";
  return "OTHER_UNIT";
}

function assignedUnitTypeFor(cmsRole, hrmsUnitType) {
  if (cmsRole === "SP_DISTRICT") return "DISTRICT_OFFICE";
  if (cmsRole === "DSP_SUBDIV" || cmsRole === "ASP") return "DISTRICT_OFFICE";
  if (hrmsUnitType === "police_station" || hrmsUnitType === "grp_sub_division") return "POLICE_STATION";
  if (hrmsUnitType === "special_staff") return "INVESTIGATION_UNIT";
  if (hrmsUnitType === "traffic") return "SPECIALIZED_UNIT";
  return "OTHER";
}

function mergeLocationsFromHrms(existingDoc, units, unitById) {
  if (!existingDoc || typeof existingDoc !== "object" || !Array.isArray(existingDoc.states)) {
    return null; // Never invent a brand-new locations store if CMS hasn't initialized one yet.
  }
  const now = new Date().toISOString();
  const state = existingDoc.states.find((s) => s.code === "HR" || s.name === "Haryana") || existingDoc.states[0];
  const range = (existingDoc.ranges || []).find((r) => r.name === CMS_RANGE || r.code === "RNG-KNL");
  const district = (existingDoc.districts || []).find((d) => d.name === CMS_DISTRICT || d.code === CMS_DISTRICT_ID);
  if (!state || !range || !district) return null;

  const policeStations = Array.isArray(existingDoc.policeStations) ? [...existingDoc.policeStations] : [];
  const offices = Array.isArray(existingDoc.offices) ? [...existingDoc.offices] : [];
  const specializedUnits = Array.isArray(existingDoc.specializedUnits) ? [...existingDoc.specializedUnits] : [];

  const norm = (v) => String(v || "").trim().toLowerCase();
  const psByKey = new Map();
  for (const ps of policeStations) {
    psByKey.set(norm(ps.id), ps);
    psByKey.set(norm(ps.name), ps);
  }
  const officeByKey = new Map();
  for (const off of offices) {
    officeByKey.set(norm(off.id), off);
    officeByKey.set(norm(off.name), off);
  }
  const unitByKey = new Map();
  for (const u of specializedUnits) {
    unitByKey.set(norm(u.id), u);
    unitByKey.set(norm(u.name), u);
  }

  let added = 0;
  let updated = 0;
  for (const u of units) {
    const parent = u.parent_id ? unitById.get(u.parent_id) : null;
    if (u.unit_type_id === "police_station") {
      const displayName = stationDisplayName(u.id, u.name);
      const existing = psByKey.get(norm(u.id)) || psByKey.get(norm(displayName));
      const subDivision = parent && parent.id !== DISTRICT_UNIT_ID ? titleCase(parent.name) : undefined;
      if (existing) {
        if (!existing.subDivision && subDivision) {
          existing.subDivision = subDivision;
          existing.updatedAt = now;
          updated++;
        }
      } else {
        const created = {
          id: u.id,
          name: displayName,
          code: u.id.toUpperCase().replace(/[^A-Z0-9]+/g, "-"),
          stateId: state.id,
          stateName: state.name,
          rangeId: range.id,
          rangeName: range.name,
          districtId: district.id,
          districtName: district.name,
          ...(subDivision ? { subDivision } : {}),
          stationType: inferStationType(displayName),
          address: "",
          shoOfficeDetails: "",
          contactPhone: "",
          status: "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        policeStations.push(created);
        psByKey.set(norm(created.id), created);
        psByKey.set(norm(created.name), created);
        added++;
      }
      continue;
    }

    if (u.unit_type_id === "dpo" || /sub[- ]?div|dsp|sdpo|asp/i.test(String(u.name || ""))) {
      const displayName = titleCase(u.name);
      if (officeByKey.has(norm(u.id)) || officeByKey.has(norm(displayName))) continue;
      const officeType = u.unit_type_id === "dpo"
        ? "SP_OFFICE"
        : /asp/i.test(u.name) ? "ASP_OFFICE" : "DSP_OFFICE";
      const created = {
        id: u.id,
        name: displayName,
        code: u.id.toUpperCase().replace(/[^A-Z0-9]+/g, "-"),
        officeType,
        stateId: state.id,
        stateName: state.name,
        rangeId: range.id,
        rangeName: range.name,
        districtId: district.id,
        districtName: district.name,
        physicalAddress: "",
        officeHead: "",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      };
      offices.push(created);
      officeByKey.set(norm(created.id), created);
      officeByKey.set(norm(created.name), created);
      added++;
      continue;
    }

    if (u.unit_type_id === "special_staff" || u.unit_type_id === "traffic" || u.unit_type_id === "police_post") {
      const displayName = titleCase(u.name);
      if (unitByKey.has(norm(u.id)) || unitByKey.has(norm(displayName))) continue;
      const created = {
        id: u.id,
        name: displayName,
        code: u.id.toUpperCase().replace(/[^A-Z0-9]+/g, "-"),
        unitType: inferUnitType(u.unit_type_id, u.name),
        stateId: state.id,
        stateName: state.name,
        rangeId: range.id,
        rangeName: range.name,
        districtId: district.id,
        districtName: district.name,
        physicalLocation: "",
        unitHead: "",
        status: "ACTIVE",
        createdAt: now,
        updatedAt: now,
      };
      specializedUnits.push(created);
      unitByKey.set(norm(created.id), created);
      unitByKey.set(norm(created.name), created);
      added++;
    }
  }

  return {
    added,
    updated,
    payload: {
      ...existingDoc,
      policeStations,
      offices,
      specializedUnits,
      updatedAt: now,
    },
  };
}

function cmsUnitId(hrmsUnitId) {
  return hrmsUnitId === DISTRICT_UNIT_ID ? CMS_DISTRICT_ID : hrmsUnitId;
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .trim();
}

function stationDisplayName(unitId, unitName) {
  if (STATION_DISPLAY_MAP[unitId]) return STATION_DISPLAY_MAP[unitId];
  const base = titleCase(unitName);
  return /panipat/i.test(base) ? base : `${base} Panipat`;
}

function stationKey(stationName) {
  return String(stationName || "")
    .toLowerCase()
    .replace(/^(police station|ps)\s+/, "")
    .trim()
    .replace(/\s+/g, "-");
}

function staffCategory(roleTitle) {
  const roleUpper = String(roleTitle || "").trim().toUpperCase();
  if (roleUpper === "SHO") return "SHO";
  if (roleUpper === "IO") return "EO_IO";
  if (roleUpper.includes("MHC")) return "MHC";
  if (roleUpper.includes("MM")) return "MM";
  if (roleUpper.includes("ERV")) return "ERV";
  if (roleUpper.includes("RIDER")) return "RIDER";
  return "GENERAL";
}

/**
 * Move case references (FIR / complaint payloads) from a duplicate account to the
 * surviving row, so merging two logins never orphans an investigation.
 */
async function repointReferences(prisma, fromId, to) {
  let moved = 0;
  const firs = await prisma.$queryRaw`
    SELECT id, payload FROM "FirRecord"
     WHERE payload->>'assignedIoId' = ${fromId}
        OR payload->>'investigatingOfficerId' = ${fromId}
        OR payload->>'ioId' = ${fromId}`;
  for (const row of firs) {
    const p = row.payload || {};
    const next = {
      ...p,
      assignedIoId: to.id,
      assignedIoPno: to.pno,
      assignedIoName: to.fullName,
      assignedIoRank: to.rank,
      assignedIoBeltNumber: to.beltNumber || to.pno,
      investigatingOfficerId: to.id,
      investigatingOfficerName: `${to.rank || "IO"} ${to.fullName}`.trim(),
      ioId: to.id,
      ioName: to.fullName,
      ioPno: to.pno,
    };
    await prisma.firRecord.update({ where: { id: row.id }, data: { payload: next } });
    moved++;
  }
  const complaints = await prisma.$queryRaw`
    SELECT id, payload FROM "ComplaintRecord"
     WHERE payload->>'assignedEoId' = ${fromId}
        OR payload->>'currentComplaintOwnerId' = ${fromId}`;
  for (const row of complaints) {
    const p = row.payload || {};
    const next = {
      ...p,
      assignedEoId: to.id,
      assignedEoPno: to.pno,
      assignedEoName: to.fullName,
      assignedEoRank: to.rank,
      assignedEoBeltNumber: to.beltNumber || to.pno,
      currentComplaintOwnerId: to.id,
    };
    await prisma.complaintRecord.update({ where: { id: row.id }, data: { payload: next } });
    moved++;
  }
  return moved;
}

const SUBTREE_SQL = `
  WITH RECURSIVE ch AS (
    SELECT id, name, parent_id, unit_type_id
    FROM units WHERE id = $1
    UNION ALL
    SELECT u.id, u.name, u.parent_id, u.unit_type_id
    FROM units u JOIN ch ON u.parent_id = ch.id
  )
`;

async function main() {
  const hrms = new Client({ connectionString: HRMS_URL });
  const prisma = new PrismaClient();

  try {
    await hrms.connect();
    // HRMS is a pull-only source: this session must never be able to write.
    await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
    console.log("[hrms-panipat] Connected read-only to HRMS PostgreSQL.");

    const { rows: units } = await hrms.query(`${SUBTREE_SQL} SELECT * FROM ch ORDER BY unit_type_id, name`, [
      DISTRICT_UNIT_ID,
    ]);
    const unitById = new Map(units.map((u) => [u.id, u]));
    const childrenByParent = new Map();
    for (const u of units) {
      if (!u.parent_id) continue;
      if (!childrenByParent.has(u.parent_id)) childrenByParent.set(u.parent_id, []);
      childrenByParent.get(u.parent_id).push(u.id);
    }
    const allDistrictStations = collectDescendantStations(DISTRICT_UNIT_ID, unitById, childrenByParent);
    console.log(`[hrms-panipat] Panipat subtree: ${units.length} units (${allDistrictStations.length} police stations).`);

    // Load existing account profiles so we preserve admin overrides
    // (manualStatusOverride) and manual Extra Station Access (specialAllocations).
    const existingAccountsDoc = await prisma.importedJsonDocument.findUnique({ where: { path: ACCOUNTS_STORE_PATH } });
    const existingProfileList = Array.isArray(existingAccountsDoc?.payload?.accounts)
      ? existingAccountsDoc.payload.accounts
      : [];
    const existingProfileByPno = new Map(
      existingProfileList.map((a) => [String(a.pno || "").trim().toUpperCase(), a]),
    );

    const { rows: allPersons } = await hrms.query(
      `${SUBTREE_SQL}
       SELECT p.id::text AS hrms_id, p.name, p.belt_no, p.upc, p.rank, p.rank_exemptee,
              p.working_unit_id, p.mobile, p.email, COALESCE(p.role, '') AS role_title
       FROM persons p JOIN ch ON ch.id = p.working_unit_id
       ORDER BY p.working_unit_id, p.name`,
      [DISTRICT_UNIT_ID],
    );
    console.log(`[hrms-panipat] Panipat personnel: ${allPersons.length}.`);

    // ---- which people get CMS logins -----------------------------------------
    const accounts = [];
    for (const person of allPersons) {
      const roleTitle = String(person.role_title || "").trim().toUpperCase();
      const cmsRole = isAsp(person.rank, person.rank_exemptee) ? "ASP" : mapCmsRole(person.role_title, person.rank, person.rank_exemptee);
      if (!cmsRole) continue; // constables, ERV riders, PCR, general duty — roster only
      accounts.push({ ...person, cmsRole, roleTitle });
    }
    console.log(`[hrms-panipat] Officer-grade accounts: ${accounts.length}.`);

    // ---- PoliceUnit rows for the units that actually hold officers -----------
    const neededUnitIds = new Set(accounts.map((a) => a.working_unit_id));
    const cmsUnitIds = new Set([CMS_DISTRICT_ID]);
    for (const unitId of neededUnitIds) cmsUnitIds.add(cmsUnitId(unitId));

    const ensured = [];
    for (const unitId of neededUnitIds) {
      const unit = unitById.get(unitId);
      if (!unit) continue;
      const id = cmsUnitId(unitId);
      const type = UNIT_TYPE_MAP[unit.unit_type_id] || "OTHER";
      const name = unit.unit_type_id === "police_station" ? stationDisplayName(unitId, unit.name) : unit.name;
      if (!DRY_RUN) {
        await prisma.policeUnit.upsert({
          where: { id },
          update: { name, type, district: CMS_DISTRICT, range: CMS_RANGE },
          create: {
            id,
            code: id,
            name,
            type,
            district: CMS_DISTRICT,
            range: CMS_RANGE,
          },
        });
      }
      ensured.push({ id, unitId, type });
    }
    // parentage: only link to rows that exist on the CMS side
    for (const { id, unitId } of ensured) {
      const unit = unitById.get(unitId);
      const parent = unit?.parent_id ? cmsUnitId(unit.parent_id) : null;
      if (!DRY_RUN && parent && cmsUnitIds.has(parent) && parent !== id) {
        await prisma.policeUnit.update({ where: { id }, data: { parentId: parent } });
      }
    }
    console.log(`[hrms-panipat] PoliceUnit rows ensured: ${ensured.length + 1}.`);

    // ---- officer accounts ----------------------------------------------------
    let syncedUsers = 0;
    let skippedManualInactive = 0;
    const activePnos = new Set();
    const syncedProfiles = [];

    for (const person of accounts) {
      const pno0 = (person.upc && person.upc.trim()) || (person.belt_no && person.belt_no.trim()) || `HRMS-${person.hrms_id}`;
      const userId = `usr_hrms_${(person.upc && person.upc.trim()) || person.hrms_id}`;
      const unitId = cmsUnitId(person.working_unit_id);
      const existingProfile = existingProfileByPno.get(pno0.toUpperCase());
      const manualLocked = existingProfile?.manualStatusOverride === true;

      const baseData = {
        pno: pno0,
        fullName: String(person.name || "").trim(),
        beltNumber: person.belt_no?.trim() || pno0,
        rank: person.cmsRole === "ASP" ? "ASP" : normalizeCmsRank(person.rank, person.rank_exemptee),
        role: person.cmsRole,
        unitId,
        mobileNumber: person.mobile?.trim() || null,
        email: person.email?.trim() || null,
        status: manualLocked ? (existingProfile.status || "INACTIVE") : "ACTIVE",
        authSource: "HRMS",
      };
      if (manualLocked) skippedManualInactive++;

      // An adopted row keeps its existing master unit (HAR-PNP-*): the FIR /
      // complaint registers store that unit name as `policeStation`, so moving
      // the account to a new district unit would flag every old case as
      // "transferred".
      const existingOwner = await prisma.user.findUnique({ where: { pno: pno0 } });
      if (existingOwner && /^HAR-/.test(String(existingOwner.unitId || ""))) {
        baseData.unitId = existingOwner.unitId;
      }

      if (DRY_RUN) {
        syncedUsers++;
        continue;
      }

      // ONE account per officer. If the UPC already belongs to a row — demo/seed
      // account, older sync scheme, anything — that row is ADOPTED (refreshed from
      // HRMS) instead of creating a second account with a suffixed pno. That
      // suffix was what made the login picker list the same officer twice.
      const pnoOwner = await prisma.user.findUnique({ where: { pno: pno0 } });
      const targetId = pnoOwner?.id || userId;

      const writeOnce = (data) =>
        prisma.user.upsert({
          where: { id: targetId },
          update: data,
          create: { id: targetId, ...data, passwordHash: hashPin("1234") },
        });

      let written;
      try {
        written = await writeOnce(baseData);
      } catch (err) {
        if (err?.code !== "P2002") throw err;
        // mobile/email are optional; a duplicate contact must never force a
        // second account (that is exactly how duplicates appeared before).
        written = await writeOnce({ ...baseData, mobileNumber: null, email: null });
      }
      activePnos.add(written.pno);
      const hrmsUnit = unitById.get(person.working_unit_id);
      const unitDisplayName = hrmsUnit?.unit_type_id === "police_station"
        ? stationDisplayName(hrmsUnit.id, hrmsUnit.name)
        : (hrmsUnit?.name ? titleCase(hrmsUnit.name) : baseData.unitId);
      const subDivisionStations = (person.cmsRole === "DSP_SUBDIV" || person.cmsRole === "ASP")
        ? collectDescendantStations(person.working_unit_id, unitById, childrenByParent)
        : [];
      const isDistrictWide = person.cmsRole === "SP_DISTRICT";
      const isMultiStation = isDistrictWide || ((person.cmsRole === "DSP_SUBDIV" || person.cmsRole === "ASP") && subDivisionStations.length > 0);
      const authorizedPoliceStations = isDistrictWide
        ? allDistrictStations
        : isMultiStation
          ? subDivisionStations
          : [unitDisplayName];
      const jurisdictionType = isDistrictWide
        ? "DISTRICT_WIDE"
        : isMultiStation
          ? "SUBDIVISION_MULTI_STATION"
          : "SINGLE_STATION";

      syncedProfiles.push({
        ...(existingProfile || {}),
        id: written.id,
        username: written.pno,
        pno: written.pno,
        beltNumber: written.beltNumber || written.pno,
        fullName: written.fullName,
        mobileNumber: written.mobileNumber || "",
        ...(written.email ? { email: written.email } : {}),
        designation: written.rank,
        rank: written.rank,
        rankDisplay: written.rank,
        role: written.role,
        roleDisplay: written.role,
        assignedUnitType: assignedUnitTypeFor(written.role, hrmsUnit?.unit_type_id),
        assignedUnitId: written.unitId,
        assignedUnitName: existingProfile?.assignedUnitName && /^HAR-/.test(String(written.unitId || ""))
          ? existingProfile.assignedUnitName
          : unitDisplayName,
        state: existingProfile?.state || "Haryana",
        range: existingProfile?.range || CMS_RANGE,
        district: existingProfile?.district || CMS_DISTRICT,
        authorizedDistricts: existingProfile?.authorizedDistricts || [CMS_DISTRICT],
        policeStation: existingProfile?.policeStation && /^HAR-/.test(String(written.unitId || ""))
          ? existingProfile.policeStation
          : unitDisplayName,
        authorizedPoliceStations,
        jurisdictionType,
        specialAllocations: Array.isArray(existingProfile?.specialAllocations) ? existingProfile.specialAllocations : [],
        status: written.status,
        ...(existingProfile?.manualStatusOverride ? { manualStatusOverride: true } : {}),
        createdAt: existingProfile?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      syncedUsers++;
    }

    // ---- merge duplicates left by the old suffixed-pno scheme ----------------
    // A row whose pno is `<UPC>-per_<x>` duplicated an officer who already had a
    // clean `<UPC>` account; the login picker listed both. Re-point the case
    // references to the survivor and retire the duplicate (never delete).
    let merged = 0;
    let movedRefs = 0;
    if (!DRY_RUN) {
      const activeHrms = await prisma.user.findMany({ where: { id: { startsWith: "usr_hrms_" }, status: "ACTIVE" } });
      for (const row of activeHrms) {
        const base = String(row.pno || "").split("-per_")[0];
        if (!base || base === row.pno) continue;
        const survivor = await prisma.user.findUnique({ where: { pno: base } });
        if (!survivor || survivor.id === row.id || survivor.status !== "ACTIVE") continue;
        movedRefs += await repointReferences(prisma, row.id, survivor);
        await prisma.user.update({ where: { id: row.id }, data: { status: "INACTIVE" } });
        merged++;
      }
      const legacyAsp = await prisma.user.findMany({ where: { id: { startsWith: "usr_hrms_asp_" }, status: "ACTIVE" } });
      for (const row of legacyAsp) {
        const twin = await prisma.user.findFirst({
          where: { fullName: row.fullName, role: "ASP", status: "ACTIVE", id: { not: row.id } },
        });
        if (!twin) continue;
        movedRefs += await repointReferences(prisma, row.id, twin);
        await prisma.user.update({ where: { id: row.id }, data: { status: "INACTIVE" } });
        merged++;
      }
    }

    // ---- transferred-out officers (district-scoped, never deleted) -----------
    const deactivated = DRY_RUN
      ? { count: 0 }
      : await prisma.user.updateMany({
          where: {
            id: { startsWith: "usr_hrms_" },
            unitId: { in: Array.from(cmsUnitIds) },
            pno: { notIn: Array.from(activePnos) },
            status: "ACTIVE",
          },
          data: { status: "INACTIVE" },
        });

    // ---- station staff export (what the app imports) -------------------------
    const staffExport = allPersons.map((p) => {
      const unit = unitById.get(p.working_unit_id);
      const isStation = unit?.unit_type_id === "police_station";
      return {
        id: `hrms-staff-${(p.upc && p.upc.trim()) || p.hrms_id}`,
        name: String(p.name || "").trim(),
        rank: p.rank_exemptee?.trim() || p.rank?.trim() || "Constable",
        category: isAsp(p.rank, p.rank_exemptee) ? "ASP" : staffCategory(p.role_title),
        pno: (p.upc && p.upc.trim()) || (p.belt_no && p.belt_no.trim()) || `HRMS-${p.hrms_id}`,
        beltNumber: p.belt_no?.trim() || "",
        mobile: p.mobile?.trim() || "",
        email: p.email?.trim() || "",
        assignedDuty: p.role_title?.trim() || "General Duty",
        shift: isAsp(p.rank, p.rank_exemptee) ? "Round the Clock (24x7)" : "Day Shift (08:00 - 20:00)",
        postingDate: new Date().toISOString().slice(0, 10),
        status: "ON_DUTY",
        stationName: isStation ? stationDisplayName(p.working_unit_id, unit?.name) : unit?.name || p.working_unit_id,
      };
    });

    if (!DRY_RUN) {
      // Runtime export only: the app reads staff from PostgreSQL, so this file is
      // a debugging artefact and must never be tracked by git.
      const staffExportPath = path.resolve(process.cwd(), ".runtime/hrms-panipat-staff.json");
      fs.mkdirSync(path.dirname(staffExportPath), { recursive: true });
      fs.writeFileSync(
        staffExportPath,
        JSON.stringify(staffExport, null, 2),
        "utf8",
      );
    }

    // ---- per-station roster documents (police stations only) ----------------
    // Only stations get a station-roster document; other units (CIA, traffic,
    // police lines) are roster-only rows in the export above.
    const stationNames = new Set();
    for (const unit of units) {
      if (unit.unit_type_id !== "police_station") continue;
      stationNames.add(stationKey(stationDisplayName(unit.id, unit.name)));
    }
    const stationDocs = new Map();
    for (const member of staffExport) {
      const key = stationKey(member.stationName);
      if (!stationNames.has(key)) continue;
      if (!stationDocs.has(key)) stationDocs.set(key, []);
      stationDocs.get(key).push(member);
    }
    for (const [key, members] of stationDocs) {
      if (DRY_RUN) continue;
      await prisma.importedJsonDocument.upsert({
        where: { path: `station-roster/${key}.json` },
        update: { payload: members },
        create: { path: `station-roster/${key}.json`, payload: members },
      });
    }

    // ---- merge HRMS profiles into accounts-master-store.json ----------------
    // Non-secret fields only (never stores passwordHash). Preserves manual
    // accounts, specialAllocations, lastLoginAt and manualStatusOverride.
    if (!DRY_RUN && syncedProfiles.length > 0) {
      const mergedByPno = new Map(existingProfileByPno);
      for (const profile of syncedProfiles) {
        mergedByPno.set(String(profile.pno || "").trim().toUpperCase(), profile);
      }
      await prisma.importedJsonDocument.upsert({
        where: { path: ACCOUNTS_STORE_PATH },
        update: { payload: { accounts: Array.from(mergedByPno.values()), updatedAt: new Date().toISOString() } },
        create: { path: ACCOUNTS_STORE_PATH, payload: { accounts: Array.from(mergedByPno.values()), updatedAt: new Date().toISOString() } },
      });
    }

    // ---- merge HRMS units into locations-master-store.json ------------------
    // Additive only: never removes existing CMS locations, ranges or districts.
    let locSummary = { added: 0, updated: 0 };
    if (!DRY_RUN) {
      const existingLocDoc = await prisma.importedJsonDocument.findUnique({ where: { path: LOCATIONS_STORE_PATH } });
      const mergedLoc = mergeLocationsFromHrms(existingLocDoc?.payload, units, unitById);
      if (mergedLoc && (mergedLoc.added > 0 || mergedLoc.updated > 0)) {
        await prisma.importedJsonDocument.upsert({
          where: { path: LOCATIONS_STORE_PATH },
          update: { payload: mergedLoc.payload },
          create: { path: LOCATIONS_STORE_PATH, payload: mergedLoc.payload },
        });
        locSummary = { added: mergedLoc.added, updated: mergedLoc.updated };
      }
    }

    console.log(
      `[hrms-panipat] Done. Synced ${syncedUsers} officer accounts (${skippedManualInactive} kept locked by manualStatusOverride); ` +
        `merged ${merged} duplicate logins (${movedRefs} case refs re-pointed); deactivated ${deactivated.count} transferred-out; ` +
        `locations added=${locSummary.added} updated=${locSummary.updated}; ` +
        `exported ${staffExport.length} station staff; roster docs: ${stationDocs.size}.`,
    );
  } finally {
    await hrms.end().catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error("[hrms-panipat] Failed:", err);
  process.exit(1);
});
