import { NextResponse } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { isDeveloperAdmin } from "@/lib/developerAdmin";
import { isDeveloperUser } from "@/lib/grievanceAccess";

export const runtime = "nodejs";

const BACKUP_ROOT = path.join(process.cwd(), "prisma", "backup", "dev-admin");

const updateStatusSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "cancelled"]).optional(),
  resolutionRemarks: z.string().trim().max(3000).optional().nullable(),
  // Developer Admin content edits.
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().min(5).max(5000).optional(),
  category: z
    .enum(["TECHNICAL", "DATA_CORRECTION", "ACCESS_ISSUE", "FEATURE_REQUEST", "OTHER"])
    .optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
});

const createCommentSchema = z.object({
  body: z.string().trim().min(1, "Comment cannot be empty").max(3000),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  if (!isDeveloperUser(user)) {
    return NextResponse.json(
      { error: "Only the developer account can update grievance status." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const parsed = updateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid status update" },
      { status: 400 }
    );
  }

  const { status, resolutionRemarks, title, description, category, priority } = parsed.data;
  const editsContent =
    title !== undefined ||
    description !== undefined ||
    category !== undefined ||
    priority !== undefined;
  if (editsContent && !isDeveloperAdmin(user)) {
    return NextResponse.json(
      { error: "Only the Developer Admin can edit grievance content." },
      { status: 403 }
    );
  }
  if (status === undefined && resolutionRemarks === undefined && !editsContent) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }
  const isResolved = status === "resolved";

  try {
    const updated = await prisma.grievance.update({
      where: { id },
      data: {
        status,
        resolutionRemarks:
          resolutionRemarks !== undefined ? resolutionRemarks : undefined,
        title,
        description,
        category,
        priority,
        resolvedBy: isResolved ? user.name || (user as any).username || "Developer" : undefined,
        resolvedAt: isResolved ? new Date() : undefined,
      },
      include: {
        comments: { orderBy: { createdAt: "asc" } },
      },
    });

    return NextResponse.json({ grievance: updated });
  } catch (error) {
    const missing = (error as { code?: string })?.code === "P2025";
    return NextResponse.json(
      { error: missing ? "Grievance not found" : "Failed to update grievance" },
      { status: missing ? 404 : 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  const { id } = await context.params;
  const existing = await prisma.grievance.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Grievance not found" }, { status: 404 });
  }

  const isDev = isDeveloperUser(user);
  if (!isDev && existing.raisedById !== user.id) {
    return NextResponse.json(
      { error: "You can only comment on your own grievances." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid comment" },
      { status: 400 }
    );
  }

  const comment = await prisma.grievanceComment.create({
    data: {
      grievanceId: id,
      authorId: user.id,
      authorName: user.name || (user as any).username || "Officer",
      authorRole: isDev ? "DEVELOPER" : user.role || "OFFICER",
      body: parsed.data.body,
    },
  });

  return NextResponse.json({ comment }, { status: 201 });
}

/**
 * Developer Admin: delete a grievance (its comments cascade). The full row plus
 * comments is copied to prisma/backup/dev-admin/Grievance for 24 hours and the
 * action is appended to prisma/backup/dev-admin/audit.log first.
 */
export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!isDeveloperAdmin(user)) {
    return NextResponse.json({ error: "Developer Admin only." }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await prisma.grievance.findUnique({
    where: { id },
    include: { comments: { orderBy: { createdAt: "asc" } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Grievance not found" }, { status: 404 });
  }

  const dir = path.join(BACKUP_ROOT, "Grievance");
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${id.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`);
  await fs.writeFile(file, JSON.stringify({ at: Date.now(), row: existing }), "utf8");
  await fs.appendFile(
    path.join(BACKUP_ROOT, "audit.log"),
    JSON.stringify({
      at: new Date().toISOString(),
      action: "delete-grievance",
      table: "Grievance",
      id,
      ticketNumber: existing.ticketNumber,
      by: user.id,
    }) + "\n",
    "utf8"
  );

  await prisma.grievance.delete({ where: { id } });
  return NextResponse.json({ ok: true, id, restoreWindowHours: 24 });
}
