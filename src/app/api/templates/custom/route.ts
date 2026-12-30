import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireDevAdmin, requireSignedIn } from "@/lib/templates/serverAuth";
import { CATEGORY_MAP, KIND_LABEL } from "@/lib/templates/registry";
import type { TemplateCategory, TemplateKind } from "@/lib/templates/types";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { errorResponse } = await requireSignedIn(req);
  if (errorResponse) return errorResponse;

  const rows = await prisma.customTemplate.findMany({
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json({ templates: rows });
}

export async function POST(req: Request) {
  const { user, errorResponse } = await requireDevAdmin(req);
  if (errorResponse || !user) return errorResponse!;

  const body = (await req.json().catch(() => null)) as {
    id?: unknown;
    name?: unknown;
    short?: unknown;
    category?: unknown;
    kind?: unknown;
    doc?: unknown;
  } | null;

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const short = typeof body?.short === "string" ? body.short.trim() : "";
  const category = typeof body?.category === "string" ? body.category.trim() : "";
  const kind = typeof body?.kind === "string" ? body.kind.trim() : "";

  if (!name) {
    return NextResponse.json({ error: "Template name is required." }, { status: 400 });
  }
  if (!(category in CATEGORY_MAP)) {
    return NextResponse.json({ error: "Invalid template category." }, { status: 400 });
  }
  if (!(kind in KIND_LABEL)) {
    return NextResponse.json({ error: "Invalid template kind." }, { status: 400 });
  }
  if (!body?.doc || typeof body.doc !== "object" || Array.isArray(body.doc)) {
    return NextResponse.json({ error: "Template doc object is required." }, { status: 400 });
  }

  const rawId = typeof body?.id === "string" ? body.id.trim() : "";
  const id = rawId || `custom-${category}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

  const created = await prisma.customTemplate.create({
    data: {
      id,
      name,
      short,
      category: category as TemplateCategory,
      kind: kind as TemplateKind,
      doc: body.doc as Prisma.InputJsonValue,
      createdBy: user.id,
    },
  });

  return NextResponse.json({ template: created }, { status: 201 });
}
