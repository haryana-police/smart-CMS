import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sessionUser, sameOrigin } from "@/lib/serverSession";

export const runtime = "nodejs";

const STORE_PATH = "complaint-drafts-store.json";

export interface SavedComplaintDraft {
  id: string;
  ownerId: string;
  ownerPno: string;
  ownerName: string;
  policeStation: string;
  district: string;
  title: string;
  complainantName: string;
  subject: string;
  updatedAt: string;
  createdAt: string;
  data: Record<string, unknown>;
}

interface DraftsStorePayload {
  drafts: SavedComplaintDraft[];
  updatedAt: string;
}

const SaveDraftSchema = z.object({
  id: z.string().trim().max(120).optional(),
  title: z.string().trim().max(240).optional(),
  complainantName: z.string().trim().max(200).optional(),
  subject: z.string().trim().max(300).optional(),
  data: z.record(z.string(), z.unknown()),
});

function ownerMatches(draft: SavedComplaintDraft, user: { id?: string; pno?: string }) {
  const userId = String(user.id || "").trim();
  const userPno = String(user.pno || "").trim().toUpperCase();
  if (userId && draft.ownerId && draft.ownerId === userId) return true;
  if (userPno && draft.ownerPno && draft.ownerPno.toUpperCase() === userPno) return true;
  return false;
}

async function readStore(): Promise<DraftsStorePayload> {
  const row = await prisma.importedJsonDocument.findUnique({ where: { path: STORE_PATH } });
  const payload = row?.payload as Partial<DraftsStorePayload> | undefined;
  return {
    drafts: Array.isArray(payload?.drafts) ? payload.drafts : [],
    updatedAt: typeof payload?.updatedAt === "string" ? payload.updatedAt : new Date().toISOString(),
  };
}

async function writeStore(store: DraftsStorePayload): Promise<void> {
  const payload = { drafts: store.drafts, updatedAt: new Date().toISOString() };
  await prisma.importedJsonDocument.upsert({
    where: { path: STORE_PATH },
    update: { payload: payload as unknown as object },
    create: { path: STORE_PATH, payload: payload as unknown as object },
  });
}

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim();
    const store = await readStore();
    const mine = store.drafts
      .filter((d) => ownerMatches(d, user))
      .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")));

    if (id) {
      const found = mine.find((d) => d.id === id);
      if (!found) return NextResponse.json({ success: false, error: "Draft not found" }, { status: 404 });
      return NextResponse.json({ success: true, draft: found }, { headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ success: true, drafts: mine }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Failed to load drafts" },
      { status: 503 },
    );
  }
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const parsed = SaveDraftSchema.parse(await req.json());
    const store = await readStore();
    const nowIso = new Date().toISOString();
    const existingIdx = parsed.id
      ? store.drafts.findIndex((d) => d.id === parsed.id && ownerMatches(d, user))
      : -1;

    const draft: SavedComplaintDraft = {
      id: existingIdx >= 0 ? store.drafts[existingIdx].id : `cmp_draft_${randomUUID().slice(0, 12)}`,
      ownerId: String(user.id || ""),
      ownerPno: String(user.pno || ""),
      ownerName: String(user.name || user.pno || "Officer"),
      policeStation: String(user.stationName || ""),
      district: String(user.district || ""),
      title: parsed.title || parsed.subject || parsed.complainantName || "Untitled Draft",
      complainantName: parsed.complainantName || "",
      subject: parsed.subject || "",
      createdAt: existingIdx >= 0 ? store.drafts[existingIdx].createdAt : nowIso,
      updatedAt: nowIso,
      data: parsed.data,
    };

    if (existingIdx >= 0) {
      store.drafts[existingIdx] = draft;
    } else {
      store.drafts.unshift(draft);
    }
    await writeStore(store);
    return NextResponse.json({ success: true, draft });
  } catch (error) {
    const status = error instanceof z.ZodError || error instanceof SyntaxError ? 400 : 503;
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Failed to save draft" },
      { status },
    );
  }
}

export async function DELETE(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id")?.trim();
    if (!id) return NextResponse.json({ success: false, error: "Draft id required" }, { status: 400 });

    const store = await readStore();
    const before = store.drafts.length;
    store.drafts = store.drafts.filter((d) => !(d.id === id && ownerMatches(d, user)));
    if (store.drafts.length !== before) {
      await writeStore(store);
    }
    return NextResponse.json({ success: true, deleted: store.drafts.length !== before });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Failed to delete draft" },
      { status: 503 },
    );
  }
}
