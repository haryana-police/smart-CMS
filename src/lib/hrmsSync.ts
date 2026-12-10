import { Client } from "pg";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";

const ALLOWED_PANIPAT_UNITS = [
  "ps-chandnibagh",
  "ps-industrial-sector-29-panipat",
  "ps-cyber-crime-police-station-panipat",
];

function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password).digest("hex");
}

export interface HrmsSyncResult {
  synced: number;
  removed: number;
  remaining: number;
  syncedAt: string;
}

let activeSyncPromise: Promise<HrmsSyncResult> | null = null;

/**
 * Pulls Panipat SHO/IO users for the 3 allowed police stations from HRMS_DATABASE_URL
 * in strictly read-only mode (SELECT only, never writes to HRMS DB) and upserts them into smart-CMS.
 */
export async function syncHrmsPanipatUsers(): Promise<HrmsSyncResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const hrmsUrl = process.env.HRMS_DATABASE_URL;
    if (!hrmsUrl) {
      throw new Error("HRMS_DATABASE_URL is not configured");
    }

    const hrms = new Client({ connectionString: hrmsUrl });
    await hrms.connect();

    let rows: Array<{
      id: string;
      upc: string | null;
      belt_no: string | null;
      name: string | null;
      rank: string | null;
      role: string;
      working_unit_id: string | null;
      working_unit_name: string | null;
    }> = [];

    try {
      // Enforce strictly read-only session on HRMS DB (pull only, never push)
      await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");
      const res = await hrms.query(`
        SELECT
          p.id,
          p.upc,
          p.belt_no,
          p.name,
          p.rank,
          UPPER(TRIM(p.role)) AS role,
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
      rows = res.rows;
    } finally {
      await hrms.end().catch(() => {});
    }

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

    const deleted = await prisma.user.deleteMany({
      where: {
        unitId: { notIn: ALLOWED_PANIPAT_UNITS },
      },
    });
    const remaining = await prisma.user.count();

    return {
      synced,
      removed: deleted.count,
      remaining,
      syncedAt: new Date().toISOString(),
    };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
