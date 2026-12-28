import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * GET /api/fir/zero/stations
 * Returns all districts and their police stations across the state from PostgreSQL PoliceUnit.
 * Used by the Zero FIR transfer dropdown (within-state transfer to any PS in Haryana).
 */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const units = await prisma.policeUnit.findMany({
      select: { name: true, type: true, district: true },
      orderBy: [{ district: "asc" }, { name: "asc" }],
    });

    const byDistrict: Record<string, string[]> = {};
    for (const u of units) {
      const t = String(u.type || "").toLowerCase();
      if (t !== "police_station" && t !== "ps" && t !== "station") continue;
      const dist = String(u.district || "").trim();
      const name = String(u.name || "").trim();
      if (!dist || !name) continue;
      if (!byDistrict[dist]) byDistrict[dist] = [];
      if (!byDistrict[dist].includes(name)) byDistrict[dist].push(name);
    }

    const districts = Object.keys(byDistrict).sort((a, b) => a.localeCompare(b));
    return Response.json(
      { districts, byDistrict },
      { headers: { "Cache-Control": "private, max-age=300" } }
    );
  } catch {
    return Response.json({ districts: [], byDistrict: {} }, { status: 200 });
  }
}
