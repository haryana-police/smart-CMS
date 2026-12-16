import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";

export const runtime = "nodejs";

/**
 * Phase 4.1 — Dropdown Manager configuration in PostgreSQL.
 *
 * The UI keeps its instant localStorage cache; this endpoint is the shared
 * source of truth so every officer/device sees the same dropdown masters.
 * Stored through runtimeJsonStore (Prisma/PostgreSQL), key: config/dropdowns.
 */
const STORE = "config/dropdowns";

type DropdownConfig = Record<string, unknown>;
type Store = { config?: DropdownConfig; updatedAt?: string; updatedBy?: string };

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  const store = await readRuntimeJson<Store>(STORE);
  return Response.json(
    { config: store?.config ?? null, updatedAt: store?.updatedAt ?? null },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!["SUPER_ADMIN", "SHO"].includes(user.role)) {
    return Response.json({ error: "Only SHO / Developer Admin can change the dropdown masters." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as { config?: DropdownConfig } | null;
  if (!body || typeof body.config !== "object" || body.config === null) {
    return Response.json({ error: "A config object is required." }, { status: 400 });
  }

  const store: Store = {
    config: body.config,
    updatedAt: new Date().toISOString(),
    updatedBy: user.name || user.id,
  };
  await writeRuntimeJson(STORE, store);
  return Response.json({ ok: true, updatedAt: store.updatedAt });
}
