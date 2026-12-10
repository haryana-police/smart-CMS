import { Client } from "pg";
import crypto from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * Pull-only HRMS sync for the Panipat police stations.
 *
 * Policy (see AGENTS.md): HRMS is read-only. This module only ever runs SELECT
 * against HRMS_DATABASE_URL, and it never deletes or deactivates a CMS account.
 * Officers who retire are handled later, once HRMS exposes a retirement column;
 * for now every pulled officer stays ACTIVE and missing officers are simply left
 * untouched so no history disappears.
 */

export interface HrmsSyncResult {
  synced: number;
  created: number;
  updated: number;
  skipped: number;
  removed: number;
  remaining: number;
  syncedAt: string;
}
/**
 * HRMS `working_unit_id` -> existing CMS `PoliceUnit.id`.
 *
 * The transferred-IO detector compares `user.unit.name` with the FIR's
 * `policeStation`, so a sync that invented new units (e.g. "ps-chandnibagh")
 * would flag every FIR as transferred. Always map onto the master units.
 * Override/extend with CMS_HRMS_UNIT_MAP='{"ps-new":"HAR-PNP-NEW"}'.
 */
const DEFAULT_UNIT_MAP: Record<string, string> = {
  "ps-chandnibagh": "HAR-PNP-PS-03",
  "ps-industrial-sector-29-panipat": "HAR-PNP-SECTOR-29",
  "ps-cyber-crime-police-station-panipat": "HAR-PNP-CYBER",
};

const GO_STAFFS_CMS_UNIT = "DST-PNP";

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

/** Stores the same rank vocabulary the rest of the app understands. */
function normalizeCmsRank(rank?: string | null, rankExemptee?: string | null): string {
  const r = rankText(rank, rankExemptee);
  if (/\bSP\b/.test(r) && !/\bASP\b/.test(r) && !/\bDSP\b/.test(r)) return "SP";
  if (/\bASP\b/.test(r) || r.includes("ADDL SP") || r.includes("ADDITIONAL SP")) return "ASP";
  if (/\bDSP\b/.test(r) || r.includes("DEPUTY SP")) return "DSP";
  // Resolve SI/ASI before the generic INSP match: "SUB INSPECTOR" contains INSP.
  if ((/\bASST\b|\bASSISTANT\b/.test(r)) && r.includes("INSP")) return "ASSISTANT_SUB_INSPECTOR";
  if (/\bASI\b/.test(r)) return "ASSISTANT_SUB_INSPECTOR";
  if ((/\bSUB\b/.test(r) && r.includes("INSP")) || /\bSI\b/.test(r)) return "SUB_INSPECTOR";
  if (r.includes("INSP")) return "INSPECTOR";
  if (r === "HC" || r.includes("HEAD")) return "HEAD_CONSTABLE";
  return "CONSTABLE";
}

/**
 * HRMS role title -> CMS role. MHC/MM are only accepted for Head Constable and
 * above; a Constable carrying one of those duty titles is skipped.
 */
function mapStationRole(
  roleTitle?: string | null,
  rank?: string | null,
  rankExemptee?: string | null,
): string | null {
  const title = String(roleTitle || "").trim().toUpperCase();
  const above = isAboveConstable(rank, rankExemptee);

  if (/\bSHO\b/.test(title)) return "SHO";
  if (/\bIO\b/.test(title) || title.includes("INVESTIGATION OFFICER")) return "ENQUIRY_OFFICER";
  if (title.includes("MHC") || title.includes("MALKHANA")) return above ? "MHC_GD_INCHARGE" : null;
  if (/\bMM\b/.test(title) || title.includes("MOHARRIR")) return above ? "MM" : null;
  return null;
}

function mapGoStaffRole(rank?: string | null, rankExemptee?: string | null): string | null {
  const r = rankText(rank, rankExemptee);
  if (!r) return null;
  if (/\bASP\b/.test(r) || r.includes("ADDL SP") || r.includes("ADDITIONAL SP")) return "ASP";
  if (/\bDSP\b/.test(r) || r.includes("DEPUTY SP")) return "DSP_SUBDIV";
  if (/\bSP\b/.test(r) && !r.includes("ASP") && !r.includes("DSP")) return "SP_DISTRICT";
  return null;
}

function normalizePno(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * Finds an existing ACTIVE account for the same person when the HRMS number does
 * not match the stored pno. Only a matching full name counts, so two officers who
 * happen to share a belt number are never merged.
 */
async function findLegacyCounterpart(
  pno: string,
  beltNumber: string,
  fullName: string,
): Promise<{ id: string } | null> {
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
    select: { id: true, pno: true, fullName: true, beltNumber: true },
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

let activeSyncPromise: Promise<HrmsSyncResult> | null = null;

export async function syncHrmsPanipatUsers(): Promise<HrmsSyncResult> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const hrmsUrl = process.env.HRMS_DATABASE_URL;
    if (!hrmsUrl) throw new Error("HRMS_DATABASE_URL is not configured");

    const fullUnitMap = unitMap();
    const stationUnits = Object.keys(fullUnitMap);
    const goStaffs = goStaffsUnit();
    const defaultPin = process.env.CMS_DEFAULT_OFFICER_PIN || "1234";

    const hrms = new Client({ connectionString: hrmsUrl });
    await hrms.connect();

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

    let stationPersons: HrmsPerson[] = [];
    let goStaffPersons: HrmsPerson[] = [];

    try {
      // Hard read-only session: any write would fail at the server.
      await hrms.query("SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY");

      // Only skip people HRMS itself marks non-active. Nobody is deactivated in
      // CMS because they are absent from the pull.
      const { rows: statusColumn } = await hrms.query(
        `SELECT 1 FROM information_schema.columns
          WHERE table_name = 'persons' AND column_name = 'status' LIMIT 1`,
      );
      const activeOnly = statusColumn.length > 0 ? "AND COALESCE(p.status, 'Active') = 'Active'" : "";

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
      stationPersons = (await hrms.query(stationQuery, [stationUnits])).rows as HrmsPerson[];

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
        WHERE p.working_unit_id = $1
          ${activeOnly}
          AND (
            UPPER(COALESCE(p.rank_exemptee, '')) ~ '(^|[^A-Z])(SP|ASP|DSP)([^A-Z]|$)'
            OR UPPER(COALESCE(p.rank, '')) ~ '(^|[^A-Z])(SP|ASP|DSP)([^A-Z]|$)'
          )
        ORDER BY p.name
      `;
      goStaffPersons = (await hrms.query(goStaffQuery, [goStaffs])).rows as HrmsPerson[];
    } finally {
      await hrms.end().catch(() => {});
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;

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

      const existing = await prisma.user.findUnique({ where: { pno }, select: { id: true } });

      if (existing) {
        await prisma.user.update({
          where: { pno },
          data: {
            fullName,
            rank: cmsRank,
            role: cmsRole,
            beltNumber,
            unitId: cmsUnitId,
            mobileNumber: person.mobile?.trim() || null,
            email: person.email?.trim() || null,
            status: "ACTIVE",
          },
        });
        updated += 1;
        return;
      }

      // Same officer already present under a legacy id/pno scheme (for example a
      // "HRMS-…" pno or the belt number stored as pno)? Reuse that row instead of
      // creating a second account, otherwise the login picker lists the officer
      // twice and case references end up split across two ids.
      const legacyMatch = await findLegacyCounterpart(pno, beltNumber, fullName);
      if (legacyMatch) {
        await prisma.user.update({
          where: { id: legacyMatch.id },
          data: {
            fullName,
            rank: cmsRank,
            role: cmsRole,
            beltNumber,
            unitId: cmsUnitId,
            mobileNumber: person.mobile?.trim() || null,
            email: person.email?.trim() || null,
            status: "ACTIVE",
          },
        });
        updated += 1;
        return;
      }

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
            mobileNumber: person.mobile?.trim() || null,
            email: person.email?.trim() || null,
            status: "ACTIVE",
            passwordHash: hashPin(defaultPin),
          },
        });
        created += 1;
      } catch (error) {
        // A duplicate pno/id (manual account, previous sync) must not abort the
        // whole pull: log and move on so the rest of the roster still syncs.
        skipped += 1;
        console.warn(`[hrms-sync] skipped ${pno}:`, (error as Error).message.slice(0, 160));
      }
    };

    for (const person of stationPersons) {
      const cmsUnitId = fullUnitMap[person.working_unit_id];
      if (!cmsUnitId) {
        skipped += 1;
        continue;
      }
      const cmsRole = mapStationRole(person.role_title, person.rank, person.rank_exemptee);
      if (!cmsRole) {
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
      await upsertOfficer(person, GO_STAFFS_CMS_UNIT, cmsRole, normalizeCmsRank(person.rank, person.rank_exemptee));
    }

    const remaining = await prisma.user.count();

    return {
      synced: created + updated,
      created,
      updated,
      skipped,
      removed: 0,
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
