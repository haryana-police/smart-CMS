import { apiAccess } from "@/lib/apiSecurity";
import { getSitLinkedContextForFir, sitErrorResponse } from "@/services/sitService";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const firId = new URL(req.url).searchParams.get("firId") || "";
    const result = await getSitLinkedContextForFir(user, firId);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
