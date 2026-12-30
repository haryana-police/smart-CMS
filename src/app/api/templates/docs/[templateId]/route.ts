import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireDevAdmin } from "@/lib/templates/serverAuth";

export const runtime = "nodejs";

export async function PUT(
  req: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  const { user, errorResponse } = await requireDevAdmin(req);
  if (errorResponse || !user) return errorResponse!;

  const { templateId } = await context.params;
  if (!templateId) {
    return NextResponse.json({ error: "templateId is required." }, { status: 400 });
  }

  const body = (await req.json().catch(() => null)) as {
    doc?: unknown;
    name?: unknown;
    short?: unknown;
  } | null;

  if (!body?.doc || typeof body.doc !== "object" || Array.isArray(body.doc)) {
    return NextResponse.json({ error: "doc object is required." }, { status: 400 });
  }

  const custom = await prisma.customTemplate.findUnique({ where: { id: templateId } });
  if (custom) {
    const updatedCustom = await prisma.customTemplate.update({
      where: { id: templateId },
      data: {
        doc: body.doc as Prisma.InputJsonValue,
        ...(typeof body.name === "string" && body.name.trim() ? { name: body.name.trim() } : {}),
        ...(typeof body.short === "string" ? { short: body.short.trim() } : {}),
      },
    });
    return NextResponse.json({ templateId, doc: updatedCustom.doc, updatedAt: updatedCustom.updatedAt });
  }

  const saved = await prisma.templateOverride.upsert({
    where: { templateId },
    create: {
      templateId,
      doc: body.doc as Prisma.InputJsonValue,
      updatedBy: user.id,
    },
    update: {
      doc: body.doc as Prisma.InputJsonValue,
      updatedBy: user.id,
    },
  });

  return NextResponse.json({ templateId, doc: saved.doc, updatedAt: saved.updatedAt });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ templateId: string }> }
) {
  const { errorResponse } = await requireDevAdmin(req);
  if (errorResponse) return errorResponse;

  const { templateId } = await context.params;
  if (!templateId) {
    return NextResponse.json({ error: "templateId is required." }, { status: 400 });
  }

  await prisma.templateOverride.deleteMany({ where: { templateId } });
  return NextResponse.json({ reset: true, templateId });
}
