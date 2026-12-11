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
  if (title === "SHO") return "SHO";
  if (title === "IO") return "ENQUIRY_OFFICER";
  if (title.includes("MHC") && isAboveConstable(rank, rankExemptee)) return "MHC_GD_INCHARGE";
  if (title.includes("MM") && isAboveConstable(rank, rankExemptee)) return "MM";
  return null;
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
    console.log(`[hrms-panipat] Panipat subtree: ${units.length} units.`);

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
    const activePnos = new Set();

    for (const person of accounts) {
      const pno0 = (person.upc && person.upc.trim()) || (person.belt_no && person.belt_no.trim()) || `HRMS-${person.hrms_id}`;
      const userId = `usr_hrms_${(person.upc && person.upc.trim()) || person.hrms_id}`;
      const unitId = cmsUnitId(person.working_unit_id);

      const baseData = {
        pno: pno0,
        fullName: String(person.name || "").trim(),
        beltNumber: person.belt_no?.trim() || pno0,
        rank: person.cmsRole === "ASP" ? "ASP" : normalizeCmsRank(person.rank, person.rank_exemptee),
        role: person.cmsRole,
        unitId,
        mobileNumber: person.mobile?.trim() || null,
        email: person.email?.trim() || null,
        status: "ACTIVE",
      };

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

    console.log(
      `[hrms-panipat] Done. Synced ${syncedUsers} officer accounts; merged ${merged} duplicate logins ` +
        `(${movedRefs} case refs re-pointed); deactivated ${deactivated.count} transferred-out; ` +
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
