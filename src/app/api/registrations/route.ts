import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";

export const runtime = "nodejs";

/**
 * Registrations (UIDB / Missing Person / Missing Cattle / Lost Property) DB store.
 *
 * Phase 1 of moving these modules off localStorage: records live in the
 * existing ImportedJsonDocument table under `registrations/<TYPE>/<id>` so no
 * schema migration is needed. The client service will read/write through this
 * endpoint and keep localStorage only as an offline cache.
 */

const TYPES = new Set(["UIDB", "MISSING_PERSON", "MISSING_CATTLE", "LOST_PROPERTY"]);
const PREFIX = "registrations/";

type StoredRow = { path: string; payload: unknown };

function toRecord(row: StoredRow) {
  const [, type, ...rest] = row.path.split("/");
  return { type, id: rest.join("/"), payload: row.payload };
}

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required." }, { status: 401 });

  const type = new URL(req.url).searchParams.get("type");
  const rows = await prisma.$queryRawUnsafe<StoredRow[]>(
    `SELECT path, payload FROM "ImportedJsonDocument" WHERE path LIKE $1 ORDER BY path`,
    `${PREFIX}${type && TYPES.has(type) ? `${type}/` : ""}%`
  );
  return NextResponse.json({ records: rows.map(toRecord) });
}

async function saveRecords(records: Array<{ type?: string; id?: string; payload?: unknown }>) {
  let saved = 0;
  for (const item of records) {
    const type = String(item.type || "");
    const id = String(item.id || "");
    if (!TYPES.has(type) || !id || item.payload === undefined) continue;
    const path = `${PREFIX}${type}/${id}`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO "ImportedJsonDocument" (path, payload) VALUES ($1, $2::jsonb)
       ON CONFLICT (path) DO UPDATE SET payload = EXCLUDED.payload`,
      path,
      JSON.stringify(item.payload)
    );
    saved++;
  }
  return saved;
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user || !(isDeveloperAdmin(user) || user.role === "SHO")) {
    return NextResponse.json({ error: "SHO / Developer Admin only." }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  // One record or a bulk migration payload.
  const records = Array.isArray(body.records) ? body.records : [body];
  const saved = await saveRecords(records);
  return NextResponse.json({ ok: true, saved });
}

export async function PATCH(req: Request) {
  const user = await sessionUser(req);
  if (!user || !(isDeveloperAdmin(user) || user.role === "SHO")) {
    return NextResponse.json({ error: "SHO / Developer Admin only." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as
    | { type?: string; id?: string; payload?: unknown }
    | null;
  if (!body?.type || !body?.id || body.payload === undefined) {
    return NextResponse.json({ error: "type, id and payload are required." }, { status: 400 });
  }
  const saved = await saveRecords([body]);
  if (!saved) return NextResponse.json({ error: "Unknown registration type." }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!user || !isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const url = new URL(req.url);
  const type = String(url.searchParams.get("type") || "");
  const id = String(url.searchParams.get("id") || "");
  if (!TYPES.has(type) || !id) {
    return NextResponse.json({ error: "Valid type and id are required." }, { status: 400 });
  }
  const path = `${PREFIX}${type}/${id}`;
  const rows = await prisma.$queryRawUnsafe<StoredRow[]>(
    `SELECT path, payload FROM "ImportedJsonDocument" WHERE path = $1`,
    path
  );
  if (!rows.length) return NextResponse.json({ error: "Record not found." }, { status: 404 });
  await prisma.$executeRawUnsafe(`DELETE FROM "ImportedJsonDocument" WHERE path = $1`, path);
  return NextResponse.json({ ok: true });
}
