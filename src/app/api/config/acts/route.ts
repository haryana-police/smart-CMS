import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";

export const runtime = "nodejs";

/**
 * Phase 4.3 — Acts & Sections catalogue in PostgreSQL.
 *
 * The editor keeps its IndexedDB/localStorage cache for large documents; this
 * endpoint holds the shared, lightweight catalogue (act name, sections,
 * category) so every officer/device sees the same list.
 * Store key: config/acts
 */
const STORE = "config/acts";

type ActRecord = Record<string, unknown>;
type Store = { acts?: ActRecord[]; updatedAt?: string; updatedBy?: string };

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  const store = await readRuntimeJson<Store>(STORE);
  return Response.json(
    { acts: store?.acts ?? [], updatedAt: store?.updatedAt ?? null },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!["SUPER_ADMIN", "SHO"].includes(user.role)) {
    return Response.json({ error: "Only SHO / Developer Admin can change the Acts catalogue." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as { acts?: ActRecord[] } | null;
  if (!body || !Array.isArray(body.acts)) {
    return Response.json({ error: "acts array is required." }, { status: 400 });
  }
  const store: Store = {
    acts: body.acts,
    updatedAt: new Date().toISOString(),
    updatedBy: user.name || user.id,
  };
  await writeRuntimeJson(STORE, store);
  return Response.json({ ok: true, count: body.acts.length, updatedAt: store.updatedAt });
}
