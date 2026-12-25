import { apiAccess, forbidden } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { demoEnabled } from "@/lib/serverSession";
import type { StationStaffMember } from "@/types/stationStaff";

export const runtime = "nodejs";

/** Station names are compared the same way the HRMS sync keys its documents. */
function stationKey(value: string | undefined | null): string {
  return String(value || "")
    .toLowerCase()
    .replace(/^(police station|ps)\s+/, "")
    .trim()
    .replace(/\s+/g, "-");
}

function isAllStations(value: string | null | undefined): boolean {
  const v = String(value || "").trim().toLowerCase();
  return v === "all" || v.startsWith("all stations");
}

const DISTRICT_WIDE_ROLES = new Set(["SUPER_ADMIN", "SP_DISTRICT", "SP", "DSP_SUBDIV", "ASP"]);

export async function GET(request: Request) {
  const actor = await apiAccess(request);
  if (actor instanceof Response) return actor;
  if (process.env.NODE_ENV === "production" && demoEnabled()) return forbidden();

  const requested = new URL(request.url).searchParams.get("station");
  const allMode = isAllStations(requested);
  const canViewDistrictWide = DISTRICT_WIDE_ROLES.has(String(actor.role || "").toUpperCase());

  if (allMode) {
    if (!canViewDistrictWide) return forbidden();
    const docs = await prisma.importedJsonDocument.findMany({
      where: { path: { startsWith: "station-roster/" } },
      select: { payload: true },
    });
    const seen = new Set<string>();
    const members: StationStaffMember[] = [];
    for (const doc of docs) {
      const list = Array.isArray(doc.payload) ? (doc.payload as unknown as StationStaffMember[]) : [];
      for (const m of list) {
        const key = String(m.pno || m.id || "").trim().toUpperCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        members.push(m);
      }
    }
    return Response.json(
      {
        members,
        synced: members.length > 0,
        source: members.length > 0 ? "live" : "none",
        unitMeta: {
          name: requested || "All Stations (Panipat)",
          code: "ALL-UNITS",
          type: "DISTRICT",
          district: actor.district || "Panipat",
          range: "Karnal Range",
          parentName: "Haryana Police",
          rosterCount: docs.length,
        },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const ownKey = stationKey(actor.stationName);
  const key = requested ? stationKey(requested) : ownKey;

  // Only the station's own staff, or a district-level supervisor, may read a roster.
  if (key !== ownKey && !canViewDistrictWide) return forbidden();

  const document = key
    ? await prisma.importedJsonDocument.findUnique({ where: { path: `station-roster/${key}.json` } })
    : null;

  const targetName = requested || actor.stationName || "";
  const matchedUnit = targetName
    ? await prisma.policeUnit.findFirst({
        where: { name: { equals: targetName, mode: "insensitive" } },
        include: { parent: { select: { name: true } } },
      })
    : null;

  return Response.json(
    {
      members: document?.payload ?? [],
      synced: Boolean(document),
      source: document ? "live" : "none",
      unitMeta: matchedUnit
        ? {
            id: matchedUnit.id,
            name: matchedUnit.name,
            code: matchedUnit.code,
            type: matchedUnit.type,
            district: matchedUnit.district,
            range: matchedUnit.range,
            parentName: matchedUnit.parent?.name || matchedUnit.district,
          }
        : null,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
