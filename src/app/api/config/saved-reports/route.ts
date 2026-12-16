import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";

export const runtime = "nodejs";

/**
 * Saved reports (weekly diary / sitrep list) in PostgreSQL.
 * Store key: reports/saved
 */
const STORE = "reports/saved";

type Store = { reports?: unknown[]; updatedAt?: string; updatedBy?: string };

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  const store = await readRuntimeJson<Store>(STORE);
  return Response.json(
    { reports: store?.reports ?? [], updatedAt: store?.updatedAt ?? null },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!["SUPER_ADMIN", "SHO", "SP_DISTRICT", "DSP_SUBDIV", "ASP_HQ"].includes(user.role)) {
    return Response.json({ error: "Not allowed to change saved reports." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { reports?: unknown[] } | null;
  if (!body || !Array.isArray(body.reports)) {
    return Response.json({ error: "reports array is required." }, { status: 400 });
  }
  const store: Store = {
    reports: body.reports,
    updatedAt: new Date().toISOString(),
    updatedBy: user.name || user.id,
  };
  await writeRuntimeJson(STORE, store);
  return Response.json({ ok: true, count: body.reports.length, updatedAt: store.updatedAt });
}
