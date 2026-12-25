import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * GET /api/reports/stations?district=Panipat
 * Returns distinct police station names for a district from PostgreSQL PoliceUnit.
 * Read-only, available to any authenticated CMS officer opening Reports/SITREP.
 */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  const url = new URL(req.url);
  const district = (url.searchParams.get("district") || user.district || "").trim();

  try {
    const units = await prisma.policeUnit.findMany({
      where: district
        ? {
            district: { equals: district, mode: "insensitive" },
          }
        : undefined,
      select: { name: true, type: true, district: true },
      orderBy: { name: "asc" },
    });

    const stations = Array.from(
      new Set(
        units
          .filter((u) => {
            const t = String(u.type || "").toLowerCase();
            return t === "police_station" || t === "ps" || t === "station";
          })
          .map((u) => String(u.name || "").trim())
          .filter(Boolean),
      ),
    );

    return Response.json(
      { district, stations },
      { headers: { "Cache-Control": "private, max-age=300" } },
    );
  } catch {
    return Response.json({ district, stations: [] }, { status: 200 });
  }
}
