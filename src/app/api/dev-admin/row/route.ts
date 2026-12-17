import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";

export const runtime = "nodejs";

/** Row-level Developer Admin actions for the register tables. */
const TABLES: Record<string, { idColumn: string; payloadColumn?: string; label: string }> = {
  FirRecord: { idColumn: "id", payloadColumn: "payload", label: "FIR" },
  ComplaintRecord: { idColumn: "id", payloadColumn: "payload", label: "Complaint" },
  KalandraRecord: { idColumn: "id", payloadColumn: "payload", label: "NCR" },
  WeeklyDiaryRecord: { idColumn: "key", payloadColumn: "payload", label: "Weekly Diary" },
  ScrutinyRecord: { idColumn: "id", payloadColumn: "payload", label: "Scrutiny" },
  FirCaseDiary: { idColumn: "id", payloadColumn: "payload", label: "Case Diary" },
  GDRecord: { idColumn: "id", label: "GD Entry" },
  GeneralDiaryEntry: { idColumn: "id", label: "GD Entry (legacy)" },
  Grievance: { idColumn: "id", label: "Grievance" },
  GrievanceComment: { idColumn: "id", label: "Grievance Comment" },
};

const BACKUP_ROOT = path.join(process.cwd(), "prisma", "backup", "dev-admin");

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const url = new URL(req.url);
  const table = url.searchParams.get("table") || "";
  const id = url.searchParams.get("id") || "";
  const spec = TABLES[table];
  if (!spec) return NextResponse.json({ error: "Unknown table." }, { status: 400 });
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
    `SELECT * FROM "${table}" WHERE "${spec.idColumn}"::text = $1 LIMIT 1`,
    id
  );
  if (!rows.length) return NextResponse.json({ error: "Record not found." }, { status: 404 });

  const dir = path.join(BACKUP_ROOT, table);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
  await fs.writeFile(file, JSON.stringify({ at: Date.now(), row: rows[0] }), "utf8");

  await prisma.$executeRawUnsafe(
    `DELETE FROM "${table}" WHERE "${spec.idColumn}"::text = $1`,
    id
  );
  await fs.appendFile(
    path.join(BACKUP_ROOT, "audit.log"),
    JSON.stringify({ at: new Date().toISOString(), action: "delete-row", table, id, by: user?.id }) + "\n",
    "utf8"
  );
  return NextResponse.json({ ok: true, table, id, restoreWindowHours: 24 });
}

export async function PATCH(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }
  const body = (await req.json().catch(() => null)) as
    | { table?: string; id?: string; patch?: Record<string, unknown> }
    | null;
  if (!body?.table || !body?.id || !body.patch || typeof body.patch !== "object") {
    return NextResponse.json({ error: "table, id and patch are required." }, { status: 400 });
  }
  const spec = TABLES[body.table];
  if (!spec?.payloadColumn) return NextResponse.json({ error: "Unknown table." }, { status: 400 });

  const rows = await prisma.$queryRawUnsafe<{ payload: Record<string, unknown> }[]>(
    `SELECT "${spec.payloadColumn}" AS payload FROM "${body.table}" WHERE "${spec.idColumn}"::text = $1 LIMIT 1`,
    body.id
  );
  if (!rows.length) return NextResponse.json({ error: "Record not found." }, { status: 404 });

  const before = (rows[0].payload || {}) as Record<string, unknown>;
  const next: Record<string, unknown> = { ...before, ...body.patch };
  next["persistenceVersion"] = Number(before["persistenceVersion"] || 0) + 1;
  next["updatedAt"] = new Date().toISOString();
  const trail = Array.isArray(before["auditTrail"]) ? (before["auditTrail"] as unknown[]) : [];
  next["auditTrail"] = [
    ...trail,
    {
      id: `audit_dev_${Date.now()}`,
      timestamp: next["updatedAt"],
      action: "DEV_ADMIN_ROW_EDIT",
      officerName: user?.name || "Developer Admin",
      role: "SUPER_ADMIN",
      details: `Developer Admin updated ${body.table}: ${Object.keys(body.patch).join(", ")}`,
    },
  ];

  await prisma.$executeRawUnsafe(
    `UPDATE "${body.table}" SET "${spec.payloadColumn}" = $1::jsonb WHERE "${spec.idColumn}"::text = $2`,
    JSON.stringify(next),
    body.id
  );
  return NextResponse.json({ ok: true, payload: next });
}
