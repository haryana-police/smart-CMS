import { apiAccess } from "@/lib/apiSecurity";
import { getSitMemberOptions, sitErrorResponse } from "@/services/sitService";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const stationId = new URL(req.url).searchParams.get("stationId");
    const result = await getSitMemberOptions(user, stationId);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
