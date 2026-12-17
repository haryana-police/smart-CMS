import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { sessionUser } from "@/lib/serverSession";
import { isDeveloperAdmin } from "@/lib/developerAdmin";

export const runtime = "nodejs";

const BACKUP_ROOT = path.join(process.cwd(), "prisma", "backup", "dev-admin");

function startOfDay(value: Date) {
  const copy = new Date(value);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/**
 * Developer Admin: full-field edit of a General Diary entry.
 *
 * The GD number, day sequence and station identity are intentionally immutable
 * (they are the register's identity). Every other rendered field — subject,
 * narrative, type/category, officer particulars and the activity date — can be
 * corrected here. The current row is copied to
 * prisma/backup/dev-admin/GDRecord for 24 hours and the action is appended to
 * prisma/backup/dev-admin/audit.log before the update.
 */
export async function PATCH(req: Request) {
  const user = await sessionUser(req);
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) return NextResponse.json({ error: "id is required." }, { status: 400 });

  const existing = await prisma.gDRecord.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "GD entry not found." }, { status: 404 });

  const patch: Record<string, unknown> = {};
  const text = (key: string) =>
    typeof body?.[key] === "string" ? String(body[key]).trim() : undefined;

  const subject = text("subject");
  if (subject !== undefined) {
    if (!subject) return NextResponse.json({ error: "Subject cannot be empty." }, { status: 400 });
    patch.subject = subject;
  }
  const narrative = text("narrative");
  if (narrative !== undefined) patch.narrative = narrative;
  const typeCode = text("typeCode");
  if (typeCode !== undefined) patch.typeCode = typeCode;
  const typeDisplay = text("typeDisplay");
  if (typeDisplay !== undefined) patch.typeDisplay = typeDisplay;
  const typeDisplayHi = text("typeDisplayHi");
  if (typeDisplayHi !== undefined) patch.typeDisplayHi = typeDisplayHi;
  const category = text("category");
  if (category !== undefined) patch.category = category;

  const officerName = text("officerName");
  if (officerName !== undefined) {
    if (!officerName) return NextResponse.json({ error: "Officer name cannot be empty." }, { status: 400 });
    const readOfficer = (raw: string | null) => {
      try {
        const parsed = JSON.parse(raw || "{}") as Record<string, unknown>;
        return parsed && typeof parsed === "object" ? parsed : {};
      } catch {
        return {} as Record<string, unknown>;
      }
    };
    const author = readOfficer(existing.actualAuthorJson);
    const entryFor = readOfficer(existing.entryForOfficerJson);
    patch.actualAuthorJson = JSON.stringify({ ...author, name: officerName });
    patch.entryForOfficerJson = JSON.stringify({ ...entryFor, name: officerName });
  }

  const entryDateTime = text("entryDateTime");
  if (entryDateTime !== undefined) {
    const parsed = new Date(entryDateTime);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Invalid activity date/time." }, { status: 400 });
    }
    patch.entryDateTime = parsed;
    patch.gdDate = startOfDay(parsed);
  }

  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "No editable fields were provided." }, { status: 400 });
  }

  // Keep the existing audit trail and add this override as its own step.
  let trail: unknown[] = [];
  try {
    const parsed = JSON.parse(existing.auditTrailJson || "[]");
    if (Array.isArray(parsed)) trail = parsed;
  } catch {
    trail = [];
  }
  const changed = Object.keys(patch).filter(key => key !== "gdDate").sort();
  patch.auditTrailJson = JSON.stringify([
    ...trail,
    {
      id: `dev-admin-gd-${Date.now()}`,
      timestamp: new Date().toISOString(),
      action: "DEV_ADMIN_GD_EDIT",
      officerName: user?.name || "Developer Admin",
      role: "SUPER_ADMIN",
      details: `Developer Admin corrected ${changed.join(", ")}`,
    },
  ]);

  const dir = path.join(BACKUP_ROOT, "GDRecord");
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
  await fs.writeFile(file, JSON.stringify({ at: Date.now(), row: existing }), "utf8");
  await fs.appendFile(
    path.join(BACKUP_ROOT, "audit.log"),
    JSON.stringify({
      at: new Date().toISOString(),
      action: "edit-gd-entry",
      table: "GDRecord",
      id,
      gdNumber: existing.gdNumber,
      fields: changed,
      by: user?.id,
    }) + "\n",
    "utf8"
  );

  const updated = await prisma.gDRecord.update({ where: { id }, data: patch });
  return NextResponse.json({ ok: true, record: updated, restoreWindowHours: 24 });
}
