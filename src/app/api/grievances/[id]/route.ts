import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { isDeveloperUser } from "../route";

const updateStatusSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "cancelled"]),
  resolutionRemarks: z.string().trim().max(3000).optional().nullable(),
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
  const body = await req.json();
  const parsed = updateStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid status update" },
      { status: 400 }
    );
  }

  const { status, resolutionRemarks } = parsed.data;
  const isResolved = status === "resolved";

  const updated = await prisma.grievance.update({
    where: { id },
    data: {
      status,
      resolutionRemarks:
        resolutionRemarks !== undefined ? resolutionRemarks : undefined,
      resolvedBy: isResolved ? user.name || (user as any).username || "Developer" : undefined,
      resolvedAt: isResolved ? new Date() : undefined,
    },
    include: {
      comments: { orderBy: { createdAt: "asc" } },
    },
  });

  return NextResponse.json({ grievance: updated });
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
