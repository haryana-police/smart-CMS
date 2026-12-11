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

const HRMS_URL = process.env.HRMS_DATABASE_URL;
if (!HRMS_URL) {
  console.log("[hrms-sync] HRMS_DATABASE_URL is not set; skipping HRMS sync.");
  process.exit(0);
}

const UNIT_MAP = {
  "ps-chandnibagh": "HAR-PNP-PS-03",
  "ps-industrial-sector-29-panipat": "HAR-PNP-SECTOR-29",
  "ps-cyber-crime-police-station-panipat": "HAR-PNP-CYBER",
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
  // "SUB INSPECTOR" and "ASSISTANT SUB INSPECTOR" both contain "INSP", so the
  // old order mis-stored every SI and ASI as INSPECTOR — collapsing the whole
  // officer roster into just two visible ranks (INSPECTOR / HEAD_CONSTABLE).
  if (/\bASST\b|\bASSISTANT\b/.test(r) && r.includes("INSP")) return "ASSISTANT_SUB_INSPECTOR";
  if (/\bASI\b/.test(r)) return "ASSISTANT_SUB_INSPECTOR";
  if ((/\bSUB\b/.test(r) && r.includes("INSP")) || /\bSI\b/.test(r)) return "SUB_INSPECTOR";
  if (r.includes("INSP")) return "INSPECTOR";
  if (r === "HC" || r.includes("HEAD")) return "HEAD_CONSTABLE";
  return "CONSTABLE";
}

function mapCmsRole(hrmsRoleTitle, rank, rankExemptee) {
  const title = String(hrmsRoleTitle || "").trim().toUpperCase();
  if (title === "SHO") return "SHO";
  if (title === "IO") return "ENQUIRY_OFFICER";
  if (title.includes("MHC") && isAboveConstable(rank, rankExemptee)) return "MHC_GD_INCHARGE";
  if (title.includes("MM") && isAboveConstable(rank, rankExemptee)) return "MM";
  return null;
}

async function main() {
  const hrms = new Client({ connectionString: HRMS_URL });
  const prisma = new PrismaClient();

  try {
    await hrms.connect();
    // HRMS is a pull-only source: this session must never be able to write.
    await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
    console.log("[hrms-sync] Connected read-only to HRMS PostgreSQL.");

    // Check if persons.status column exists (present in latest vacancy-and-duty-management schema)
    const { rows: statusCol } = await hrms.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'persons' AND column_name = 'status' LIMIT 1`
    );
    const statusFilter = statusCol.length > 0 ? `AND COALESCE(p.status, 'Active') = 'Active'` : "";

    // Read-only SELECT: fetch persons in the 3 Panipat PS + ASP in GO Staffs Panipat
    const { rows: psPersons } = await hrms.query(
      `
      SELECT
        p.id::text AS hrms_id,
        p.name,
        p.belt_no,
        p.upc,
        p.rank,
        p.rank_exemptee,
        p.working_unit_id,
        p.mobile,
        p.email,
        COALESCE(p.role, '') AS role_title
      FROM persons p
      WHERE p.working_unit_id = ANY($1::text[])
        ${statusFilter}
      ORDER BY p.working_unit_id, p.name
      `,
      [Object.keys(UNIT_MAP)]
    );

    const { rows: aspPersons } = await hrms.query(
      `
      SELECT
        p.id::text AS hrms_id,
        p.name,
        p.belt_no,
        p.rank,
        p.rank_exemptee,
        p.working_unit_id
      FROM persons p
      WHERE p.working_unit_id = 'panipat-district-go-staffs'
        ${statusFilter}
        AND UPPER(COALESCE(p.rank, '')) LIKE '%ASP%'
      ORDER BY p.name
      `
    );

    let syncedUsers = 0;
    const activePnos = new Set();

    for (const person of psPersons) {
      const unitCode = UNIT_MAP[person.working_unit_id];
      if (!unitCode) continue;

      const cmsRole = mapCmsRole(person.role_title, person.rank, person.rank_exemptee);
      if (!cmsRole) continue; // Skip Constable, SPO, ERV, Rider, etc.

      let pno = (person.upc && person.upc.trim()) || (person.belt_no && person.belt_no.trim()) || `HRMS-${person.hrms_id}`;
      if (activePnos.has(pno)) pno = `${pno}-${person.hrms_id}`;

      const userId = `usr_hrms_${(person.upc && person.upc.trim()) || person.hrms_id}`;
      const baseData = {
        pno,
        fullName: person.name.trim(),
        beltNumber: person.belt_no?.trim() || pno,
        rank: normalizeCmsRank(person.rank, person.rank_exemptee),
        role: cmsRole,
        unitId: unitCode,
        mobileNumber: person.mobile?.trim() || null,
        email: person.email?.trim() || null,
        status: "ACTIVE",
      };

      // Reconcile duplicate accounts: older sync runs keyed rows by the HRMS
      // person id (usr_hrms_per_<UPC>) while the current scheme keys by UPC
      // (usr_hrms_<UPC>). When both exist, the row already owning the pno
      // wins and the duplicate copy is left INACTIVE by the transferred-out
      // pass below — one ACTIVE account per officer, always carrying the
      // fresh rank, so rosters never show a stale duplicate.
      const pnoOwner = await prisma.user.findUnique({ where: { pno } });
      const reconciled = Boolean(pnoOwner && pnoOwner.id !== userId && pnoOwner.id.startsWith("usr_hrms_"));
      const targetId = reconciled ? pnoOwner.id : userId;

      const writeOnce = (data) => prisma.user.upsert({
        where: { id: targetId },
        update: data,
        create: { id: targetId, ...data, passwordHash: hashPin("1234") },
      });

      // Degrade gracefully on unique-constraint collisions: mobileNumber and
      // email are optional, so drop them first; only suffix the pno as a
      // genuine last resort (e.g. the UPC is held by a non-HRMS account).
      let written;
      try {
        written = await writeOnce(baseData);
      } catch (err) {
        if (err?.code !== "P2002") throw err;
        try {
          written = await writeOnce({ ...baseData, mobileNumber: null, email: null });
        } catch (err2) {
          if (err2?.code !== "P2002") throw err2;
          written = await writeOnce({
            ...baseData,
            mobileNumber: null,
            email: null,
            pno: `${pno}-${person.hrms_id}`,
          });
        }
      }
      // Track the pno that actually landed on the row so the transferred-out
      // pass below never deactivates an account this sync just refreshed.
      activePnos.add(written.pno);
      syncedUsers++;
    }

    for (const asp of aspPersons) {
      const pno = (asp.belt_no && asp.belt_no.trim()) || `HRMS-ASP-${asp.hrms_id}`;
      activePnos.add(pno);

      await prisma.user.upsert({
        where: { pno },
        update: {
          fullName: asp.name.trim(),
          beltNumber: asp.belt_no?.trim() || pno,
          rank: "ASP",
          role: "ASP",
          unitId: "HAR-PNP-PS-03",
          status: "ACTIVE",
        },
        create: {
          id: `usr_hrms_asp_${asp.hrms_id}`,
          pno,
          beltNumber: asp.belt_no?.trim() || pno,
          fullName: asp.name.trim(),
          rank: "ASP",
          role: "ASP",
          unitId: "HAR-PNP-PS-03",
          status: "ACTIVE",
          passwordHash: hashPin("1234"),
        },
      });
      syncedUsers++;
    }

    // Mark transferred-out HRMS users as INACTIVE (never delete history)
    const deactivated = await prisma.user.updateMany({
      where: {
        id: { startsWith: "usr_hrms_" },
        pno: { notIn: Array.from(activePnos) },
        status: "ACTIVE",
      },
      data: { status: "INACTIVE" },
    });

    // Export all active staff for the 3 Panipat PS to .runtime/ for inspection
    const STATION_DISPLAY_MAP = {
      "ps-chandnibagh": "PS Chandni Bagh Panipat",
      "ps-industrial-sector-29-panipat": "PS Industrial Sector 29 Panipat",
      "ps-cyber-crime-police-station-panipat": "PS Cyber Crime Panipat",
    };
    const staffExport = psPersons.map((p) => {
      const roleUpper = String(p.role_title || "").trim().toUpperCase();
      // Categories must use the StaffRoleCategory codes the roster UI filters
      // by (SHO | EO_IO | GENERAL | ERV | RIDER | MHC | MM — see
      // src/types/stationStaff.ts). Out-of-union codes like CONSTABLE_GENERAL,
      // ERV_RIDER and MALKHANA_MM matched no category chip, so most synced
      // staff showed up under "All Staff" only and the category counters
      // (General / ERV / Rider / MM) silently read zero.
      let category = "GENERAL";
      if (roleUpper === "SHO") category = "SHO";
      else if (roleUpper === "IO") category = "EO_IO";
      else if (roleUpper.includes("MHC")) category = "MHC";
      else if (roleUpper.includes("MM")) category = "MM";
      else if (roleUpper.includes("ERV")) category = "ERV";
      else if (roleUpper.includes("RIDER")) category = "RIDER";
      return {
        id: `hrms-staff-${(p.upc && p.upc.trim()) || p.hrms_id}`,
        name: p.name.trim(),
        rank: p.rank_exemptee?.trim() || p.rank?.trim() || "Constable",
        category,
        pno: (p.upc && p.upc.trim()) || (p.belt_no && p.belt_no.trim()) || `HRMS-${p.hrms_id}`,
        beltNumber: p.belt_no?.trim() || "",
        mobile: p.mobile?.trim() || "",
        email: p.email?.trim() || "",
        assignedDuty: p.role_title?.trim() || "General Duty",
        shift: "Day Shift (08:00 - 20:00)",
        postingDate: new Date().toISOString().slice(0, 10),
        status: "ON_DUTY",
        stationName: STATION_DISPLAY_MAP[p.working_unit_id] || p.working_unit_id,
      };
    });
    const aspExport = aspPersons.map((asp) => ({
      id: `hrms-staff-asp-${asp.hrms_id}`,
      name: asp.name.trim(),
      rank: "ASP",
      category: "ASP",
      pno: (asp.belt_no && asp.belt_no.trim()) || `HRMS-ASP-${asp.hrms_id}`,
      beltNumber: asp.belt_no?.trim() || "",
      mobile: "",
      email: "",
      assignedDuty: "ASP (Supervisory Officer)",
      shift: "Round the Clock (24x7)",
      postingDate: new Date().toISOString().slice(0, 10),
      status: "ON_DUTY",
      stationName: "PS Chandni Bagh Panipat",
    }));
    const allStaffExport = [...staffExport, ...aspExport];
    // Runtime export only: the app reads staff from PostgreSQL, so this file is
    // a debugging artefact and must never be tracked by git.
    const staffExportPath = path.resolve(process.cwd(), ".runtime/hrms-panipat-staff.json");
    fs.mkdirSync(path.dirname(staffExportPath), { recursive: true });
    fs.writeFileSync(
      staffExportPath,
      JSON.stringify(allStaffExport, null, 2),
      "utf8"
    );

    // Refresh the per-station roster documents served by /api/station-profile/roster
    // (ImportedJsonDocument). The browser imports each station's document only ONCE,
    // so stale documents kept resurrecting transferred-out staff and old IO counts
    // (cyber 37 members/17 IO and sector-29 110 members/25 IO vs the current HRMS
    // truth of 34/16 and 94/17). Upserting them here keeps every sync authoritative.
    const stationRosterDocs = new Map();
    for (const member of allStaffExport) {
      const key = member.stationName.toLowerCase().replace(/^(police station|ps)\s+/, "").trim().replace(/\s+/g, "-");
      if (!stationRosterDocs.has(key)) stationRosterDocs.set(key, []);
      stationRosterDocs.get(key).push(member);
    }
    for (const [key, members] of stationRosterDocs) {
      await prisma.importedJsonDocument.upsert({
        where: { path: `station-roster/${key}.json` },
        update: { payload: members },
        create: { path: `station-roster/${key}.json`, payload: members },
      });
    }

    console.log(
      `[hrms-sync] Done. Synced ${syncedUsers} active SHO/IO/MHC/MM/ASP users; deactivated ${deactivated.count} transferred-out users; exported ${allStaffExport.length} station staff; refreshed station-roster docs: ${[...stationRosterDocs.entries()].map(([k, v]) => `${k}=${v.length}`).join(", ")}.`
    );
  } finally {
    await hrms.end().catch(() => {});
    await prisma.$disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error("[hrms-sync] Failed:", err);
  process.exit(1);
});
