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
  const r = String(rankExemptee || rank || "").trim().toUpperCase();
  if (r.includes("ASP")) return "ASP";
  if (r.includes("DSP")) return "DSP";
  if (r.includes("INSP")) return "INSPECTOR";
  if (r === "SI" || r.includes("SUB INSPECTOR") || r.includes("SUB_INSPECTOR")) {
    if (r.includes("ASSISTANT") || r === "ASI") return "ASSISTANT_SUB_INSPECTOR";
    return "SUB_INSPECTOR";
  }
  if (r === "ASI") return "ASSISTANT_SUB_INSPECTOR";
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
      activePnos.add(pno);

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
      try {
        await prisma.user.upsert({
          where: { id: userId },
          update: baseData,
          create: { id: userId, ...baseData, passwordHash: hashPin("1234") },
        });
      } catch (err) {
        if (err?.code === "P2002") {
          const target = err?.meta?.target || [];
          const fallbackData = {
            ...baseData,
            mobileNumber: target.includes("mobileNumber") ? null : baseData.mobileNumber,
            email: target.includes("email") ? null : baseData.email,
            pno: target.includes("pno") ? `${pno}-${person.hrms_id}` : baseData.pno,
          };
          await prisma.user.upsert({
            where: { id: userId },
            update: fallbackData,
            create: { id: userId, ...fallbackData, passwordHash: hashPin("1234") },
          }).catch(async (err2) => {
            if (err2?.code === "P2002") {
              const safeData = { ...fallbackData, mobileNumber: null, email: null, pno: `${pno}-${person.hrms_id}` };
              await prisma.user.upsert({
                where: { id: userId },
                update: safeData,
                create: { id: userId, ...safeData, passwordHash: hashPin("1234") },
              });
            } else {
              throw err2;
            }
          });
        } else {
          throw err;
        }
      }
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

    // Export all active staff for the 3 Panipat PS to public/hrms-panipat-staff.json for Station Staff Management
    const STATION_DISPLAY_MAP = {
      "ps-chandnibagh": "PS Chandni Bagh Panipat",
      "ps-industrial-sector-29-panipat": "PS Industrial Sector 29 Panipat",
      "ps-cyber-crime-police-station-panipat": "PS Cyber Crime Panipat",
    };
    const staffExport = psPersons.map((p) => {
      const roleUpper = String(p.role_title || "").trim().toUpperCase();
      let category = "CONSTABLE_GENERAL";
      if (roleUpper === "SHO") category = "SHO";
      else if (roleUpper === "IO") category = "EO_IO";
      else if (roleUpper.includes("MHC")) category = "MHC";
      else if (roleUpper.includes("MM")) category = "MALKHANA_MM";
      else if (roleUpper.includes("ERV") || roleUpper.includes("RIDER")) category = "ERV_RIDER";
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
    fs.writeFileSync(
      path.resolve(process.cwd(), "public/hrms-panipat-staff.json"),
      JSON.stringify(allStaffExport, null, 2),
      "utf8"
    );

    console.log(
      `[hrms-sync] Done. Synced ${syncedUsers} active SHO/IO/MHC/MM/ASP users; deactivated ${deactivated.count} transferred-out users; exported ${allStaffExport.length} station staff.`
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
