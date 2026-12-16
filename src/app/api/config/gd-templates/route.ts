import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";

export const runtime = "nodejs";

/**
 * Phase 4.4 — GD templates & GD types in PostgreSQL.
 * Store key: config/gd-templates  ({ templates, types })
 */
const STORE = "config/gd-templates";

type Store = {
  templates?: unknown[];
  types?: unknown[];
  updatedAt?: string;
  updatedBy?: string;
};

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  const store = await readRuntimeJson<Store>(STORE);
  return Response.json(
    {
      templates: store?.templates ?? [],
      types: store?.types ?? [],
      updatedAt: store?.updatedAt ?? null,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PUT(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!["SUPER_ADMIN", "SHO"].includes(user.role)) {
    return Response.json({ error: "Only SHO / Developer Admin can change GD templates." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as
    | { templates?: unknown[]; types?: unknown[] }
    | null;
  if (!body || !Array.isArray(body.templates) || !Array.isArray(body.types)) {
    return Response.json({ error: "templates and types arrays are required." }, { status: 400 });
  }
  const store: Store = {
    templates: body.templates,
    types: body.types,
    updatedAt: new Date().toISOString(),
    updatedBy: user.name || user.id,
  };
  await writeRuntimeJson(STORE, store);
  return Response.json({
    ok: true,
    templates: body.templates.length,
    types: body.types.length,
    updatedAt: store.updatedAt,
  });
}
