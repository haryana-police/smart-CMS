import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireDevAdmin, requireSignedIn } from "@/lib/templates/serverAuth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { errorResponse } = await requireSignedIn(req);
  if (errorResponse) return errorResponse;

  const row = await prisma.templateSelection.findUnique({
    where: { id: "global" },
  });
  const disabledIds = Array.isArray(row?.disabledIds)
    ? row.disabledIds.filter((id): id is string => typeof id === "string")
    : [];

  return NextResponse.json({ disabledIds, updatedAt: row?.updatedAt ?? null });
}

export async function PUT(req: Request) {
  const { user, errorResponse } = await requireDevAdmin(req);
  if (errorResponse || !user) return errorResponse!;

  const body = (await req.json().catch(() => null)) as { disabledIds?: unknown } | null;
  if (!body || !Array.isArray(body.disabledIds)) {
    return NextResponse.json({ error: "disabledIds array is required." }, { status: 400 });
  }

  const disabledIds = Array.from(
    new Set(body.disabledIds.filter((id): id is string => typeof id === "string" && id.trim() !== ""))
  );

  const saved = await prisma.templateSelection.upsert({
    where: { id: "global" },
    create: { id: "global", disabledIds, updatedBy: user.id },
    update: { disabledIds, updatedBy: user.id },
  });

  return NextResponse.json({ disabledIds, updatedAt: saved.updatedAt });
}
