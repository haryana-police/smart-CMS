import { apiAccess } from "@/lib/apiSecurity";
import {
  listSitNotificationsForUser,
  markSitNotificationsRead,
  sitErrorResponse,
} from "@/services/sitService";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const notifications = await listSitNotificationsForUser(user);
    return Response.json({ notifications }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string; ids?: string[] };
    if (body.action === "read") {
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : undefined;
      const updated = await markSitNotificationsRead(user, ids);
      return Response.json({ ok: true, updated }, { headers: { "Cache-Control": "no-store" } });
    }
    return Response.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
