import { apiAccess } from "@/lib/apiSecurity";
import { getSitFirOptions, sitErrorResponse } from "@/services/sitService";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const params = new URL(req.url).searchParams;
    const result = await getSitFirOptions(user, {
      search: params.get("search") || undefined,
      stationId: params.get("stationId") || undefined,
      year: params.get("year") || undefined,
      status: params.get("status") || undefined,
      important: params.get("important") === "1" || params.get("important") === "true",
      dateFrom: params.get("dateFrom") || undefined,
      dateTo: params.get("dateTo") || undefined,
      page: Number.parseInt(params.get("page") || "1", 10) || 1,
      limit: Number.parseInt(params.get("limit") || "30", 10) || 30,
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
