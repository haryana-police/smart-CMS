import { apiAccess } from "@/lib/apiSecurity";
import {
  markCyberNotificationsRead,
  readCyberNotificationStore,
  visibleCyberNotifications,
} from "@/lib/cyberNotifications";

export const runtime = "nodejs";

/** Bell feed for the Cyber Cell Requests module (server-side, per officer). */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const store = await readCyberNotificationStore();
    const notifications = visibleCyberNotifications(user, store.notifications).map((row) => ({
      id: row.id,
      requestId: row.requestId,
      requestNumber: row.requestNumber,
      title: row.title,
      message: row.message,
      createdAt: row.createdAt,
      unread: !row.readBy.includes(user.id),
    }));
    return Response.json({ notifications }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Cyber cell notifications could not be loaded." }, { status: 503 });
  }
}

/** body: { action: "read", ids?: string[] } — ids omitted marks every visible row read. */
export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json().catch(() => ({}));
    if (String(body?.action || "") !== "read") {
      return Response.json({ error: "Unknown action." }, { status: 400 });
    }
    const ids = Array.isArray(body?.ids) ? body.ids.map(String) : undefined;
    const read = await markCyberNotificationsRead(user, ids);
    return Response.json({ read }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Notifications could not be updated." }, { status: 400 });
  }
}
