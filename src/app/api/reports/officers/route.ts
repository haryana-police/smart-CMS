import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

/**
 * GET /api/reports/officers
 * Lightweight read-only officer lookup (id, name, rank, mobile) for resolving
 * IO name/rank/mobile in Crime SITREP when an FIR record only stores assignedIoId/Name.
 */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const officers = await prisma.user.findMany({
      where: { status: "ACTIVE" },
      select: {
        id: true,
        fullName: true,
        rank: true,
        mobileNumber: true,
      },
    });

    return Response.json(
      {
        officers: officers.map((o) => ({
          id: o.id,
          name: (o.fullName || "").trim(),
          rank: (o.rank || "").trim(),
          mobile: (o.mobileNumber || "").trim(),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[/api/reports/officers] failed:", err);
    return Response.json({ officers: [] }, { status: 200 });
  }
}
