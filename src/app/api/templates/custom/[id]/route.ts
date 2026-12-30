import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDevAdmin } from "@/lib/templates/serverAuth";

export const runtime = "nodejs";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = await requireDevAdmin(req);
  if (errorResponse) return errorResponse;

  const { id } = await context.params;
  if (!id) {
    return NextResponse.json({ error: "Template id is required." }, { status: 400 });
  }

  const existing = await prisma.customTemplate.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Custom template not found." }, { status: 404 });
  }

  await prisma.$transaction([
    prisma.customTemplate.delete({ where: { id } }),
    prisma.templateOverride.deleteMany({ where: { templateId: id } }),
  ]);

  return NextResponse.json({ deleted: true, id });
}
