import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireSignedIn } from "@/lib/templates/serverAuth";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const { errorResponse } = await requireSignedIn(req);
  if (errorResponse) return errorResponse;

  const rows = await prisma.templateOverride.findMany();
  const overrides: Record<string, { doc: unknown; updatedAt: Date }> = {};
  for (const row of rows) {
    overrides[row.templateId] = { doc: row.doc, updatedAt: row.updatedAt };
  }

  return NextResponse.json({ overrides });
}
