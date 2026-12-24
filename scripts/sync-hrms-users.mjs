import pg from "pg";
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const { Client } = pg;

function hashPassword(password) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

async function main() {
  const hrmsUrl = process.env.HRMS_DATABASE_URL;
  const cmsUrl = process.env.POSTGRES_DATABASE_URL;

  if (!hrmsUrl) {
    throw new Error("HRMS_DATABASE_URL is not set in .env");
  }
  if (!cmsUrl) {
    throw new Error("POSTGRES_DATABASE_URL is not set in .env");
  }

  const hrms = new Client({ connectionString: hrmsUrl });
  await hrms.connect();
  // Enforce strictly read-only session on HRMS DB (pull only, never push)
  await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");

  const { rows } = await hrms.query(`
    SELECT
      p.id,
      p.upc,
      p.belt_no,
      p.name,
      p.rank,
      UPPER(TRIM(p.role)) AS role,
      p.mobile,
      p.email,
      p.working_unit_id,
      u.name AS working_unit_name
    FROM persons p
    LEFT JOIN units u ON p.working_unit_id = u.id
    WHERE p.pu_id = 'panipat-district'
      AND UPPER(TRIM(COALESCE(p.role, ''))) IN ('SHO', 'IO')
      AND p.working_unit_id IN (
        'ps-chandnibagh',
        'ps-industrial-sector-29-panipat',
        'ps-cyber-crime-police-station-panipat'
      )
    ORDER BY p.name ASC
  `);

  await hrms.end();

  console.log(`[hrms:sync] Pulled ${rows.length} Panipat SHO/IO records (Chandnibagh, Sector 29, Cyber) from HRMS (read-only).`);

  const prisma = new PrismaClient();
  const defaultPasswordHash = hashPassword("officer123");
  let synced = 0;

  for (const row of rows) {
    const unitId = row.working_unit_id || "panipat-district";
    const unitName = row.working_unit_name || "Panipat District";
    const unitCode = `HRMS_${unitId.toUpperCase().replace(/[^A-Z0-9_]/g, "_")}`;

    await prisma.policeUnit.upsert({
      where: { id: unitId },
      update: {
        name: unitName,
        district: "Panipat",
      },
      create: {
        id: unitId,
        name: unitName,
        code: unitCode,
        type: unitId.startsWith("ps-") ? "POLICE_STATION" : "DISTRICT_UNIT",
        district: "Panipat",
        range: "Karnal Range",
      },
    });

    const pno = (row.upc && row.upc.trim()) || row.id;
    const fullName = (row.name || "Unknown Officer").trim();
    const rank = (row.rank || "Officer").trim();
    const role = row.role === "SHO" ? "SHO" : "IO";
    const beltNumber = row.belt_no ? row.belt_no.trim() : null;

    await prisma.user.upsert({
      where: { pno },
      update: {
        fullName,
        rank,
        role,
        beltNumber,
        unitId,
        status: "ACTIVE",
      },
      create: {
        id: `hrms_${row.id}`,
        pno,
        fullName,
        rank,
        role,
        beltNumber,
        unitId,
        status: "ACTIVE",
        passwordHash: defaultPasswordHash,
      },
    });

    synced++;
  }

  const ALLOWED_UNITS = [
    "ps-chandnibagh",
    "ps-industrial-sector-29-panipat",
    "ps-cyber-crime-police-station-panipat",
  ];
  // Data preservation: accounts outside the synced stations are DEACTIVATED,
  // never deleted. User rows carry FIR assignments, audit trails and history;
  // deleting them orphaned that history. `--purge` is the explicit opt-in for a
  // real delete.
  const outside = { unitId: { notIn: ALLOWED_UNITS } };
  const purge = process.argv.includes("--purge");
  const affected = purge
    ? await prisma.user.deleteMany({ where: outside })
    : await prisma.user.updateMany({
        where: { ...outside, status: { not: "INACTIVE" } },
        data: { status: "INACTIVE" },
      });
  const remaining = await prisma.user.count();

  await prisma.$disconnect();
  console.log(`[hrms:sync] Successfully synced ${synced} Panipat SHO/IO users into smart-CMS.`);
  console.log(
    `[hrms:sync] ${purge ? "Deleted" : "Deactivated"} ${affected.count} users outside the synced stations. Remaining users: ${remaining}.`,
  );
}

main().catch((err) => {
  console.error("[hrms:sync] Failed:", err);
  process.exit(1);
});
