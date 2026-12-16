import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";

export const runtime = "nodejs";

const BACKUP_DIR = path.join(process.cwd(), "prisma", "backup", "dev-admin", "FirRecord");

async function backup(id: string) {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM "FirRecord" WHERE id = $1 LIMIT 1`,
    id
  );
  if (!rows.length) return null;
  const file = path.join(BACKUP_DIR, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
  await fs.writeFile(file, JSON.stringify({ at: Date.now(), row: rows[0] }), "utf8");
  return file;
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }

  let body: { id?: string; patch?: Record<string, unknown> };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const id = String(body.id || "");
  const patch = body.patch;
  if (!id || !patch || typeof patch !== "object") {
    return NextResponse.json({ error: "id and patch are required." }, { status: 400 });
  }

  const rows = await prisma.$queryRawUnsafe<{ payload: Record<string, unknown> }[]>(
    `SELECT payload FROM "FirRecord" WHERE id = $1 LIMIT 1`,
    id
  );
  if (!rows.length) return NextResponse.json({ error: "FIR not found." }, { status: 404 });

  const before = (rows[0].payload || {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...before, ...patch, id };
  next["persistenceVersion"] = Number(before.persistenceVersion || 0) + 1;
  next["updatedAt"] = new Date().toISOString();
  const trail = Array.isArray(before["auditTrail"]) ? (before["auditTrail"] as unknown[]) : [];
  next["auditTrail"] = [
    ...trail,
    {
      id: `audit_dev_${Date.now()}`,
      firId: id,
      timestamp: next["updatedAt"],
      action: "DEV_ADMIN_EDIT",
      officerName: user?.name || "Developer Admin",
      role: "SUPER_ADMIN",
      details: `Developer Admin updated: ${Object.keys(patch).join(", ")}`,
    },
  ];

  await prisma.$executeRawUnsafe(
    `UPDATE "FirRecord"
       SET payload = $1::jsonb,
           "registrationNumber" = COALESCE($2, "registrationNumber"),
           "registrationDate" = COALESCE($3, "registrationDate"),
           "registrationYear" = COALESCE($4, "registrationYear"),
           status = COALESCE($5, status)
     WHERE id = $6`,
    JSON.stringify(next),
    typeof next["firNumber"] === "string" ? next["firNumber"] : null,
    typeof next["firDate"] === "string" ? next["firDate"] : null,
    next["firYear"] !== undefined ? String(next["firYear"]) : null,
    typeof next["status"] === "string" ? next["status"] : null,
    id
  );

  return NextResponse.json({ ok: true, fir: next });
}

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const file = await backup(id);
  if (!file) return NextResponse.json({ error: "FIR not found." }, { status: 404 });

  await prisma.$executeRawUnsafe(`DELETE FROM "FirRecord" WHERE id = $1`, id);
  await fs.appendFile(
    path.join(process.cwd(), "prisma", "backup", "dev-admin", "audit.log"),
    JSON.stringify({ at: new Date().toISOString(), action: "delete-fir", id, by: user?.id }) + "\n",
    "utf8"
  );
  return NextResponse.json({ ok: true, restoreWindowHours: 24 });
}
