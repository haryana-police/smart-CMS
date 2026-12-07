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

    // Read-only SELECT: fetch persons in the 3 Panipat PS + ASP in GO Staffs Panipat
    const { rows: psPersons } = await hrms.query(
      `
      SELECT
        p.id::text AS hrms_id,
        p.name,
        p.belt_no,
        p.rank,
        p.rank_exemptee,
        p.working_unit_id,
        p.mobile,
        p.email,
        COALESCE(p.role, '') AS role_title
      FROM persons p
      WHERE p.working_unit_id = ANY($1::text[])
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

      const pno = (person.belt_no && person.belt_no.trim()) || `HRMS-${person.hrms_id}`;
      activePnos.add(pno);

      await prisma.user.upsert({
        where: { pno },
        update: {
          fullName: person.name.trim(),
          beltNumber: person.belt_no?.trim() || pno,
          rank: normalizeCmsRank(person.rank, person.rank_exemptee),
          role: cmsRole,
          unitId: unitCode,
          status: "ACTIVE",
        },
        create: {
          id: `usr_hrms_${person.hrms_id}`,
          pno,
          beltNumber: person.belt_no?.trim() || pno,
          fullName: person.name.trim(),
          rank: normalizeCmsRank(person.rank, person.rank_exemptee),
          role: cmsRole,
          unitId: unitCode,
          status: "ACTIVE",
          passwordHash: hashPin("1234"),
        },
      });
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
          role: "DSP_SUBDIV",
          unitId: "HAR-PNP-PS-03",
          status: "ACTIVE",
        },
        create: {
          id: `usr_hrms_asp_${asp.hrms_id}`,
          pno,
          beltNumber: asp.belt_no?.trim() || pno,
          fullName: asp.name.trim(),
          rank: "ASP",
          role: "DSP_SUBDIV",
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

    console.log(
      `[hrms-sync] Done. Synced ${syncedUsers} active SHO/IO/MHC/MM/ASP users; deactivated ${deactivated.count} transferred-out users.`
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
