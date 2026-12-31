import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { canUseMyFiles } from "@/lib/myFilesAuth";
import {
  deletePersonalFirFile,
  getPersonalFirFile,
  updatePersonalFirFile,
} from "@/services/myFilesService";

export const runtime = "nodejs";

const updateSchema = z.object({
  firNumber: z.string().trim().min(1).max(120).optional(),
  fileName: z.string().trim().min(1).max(260).optional(),
  notes: z.string().trim().max(2000).optional(),
  mimeType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().max(25 * 1024 * 1024).optional(),
  dataUrl: z.string().min(1).max(35 * 1024 * 1024).optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!canUseMyFiles(user)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const { id } = await context.params;
  try {
    const file = await getPersonalFirFile(user, id);
    if (!file) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json({ file }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[my-files/:id] GET failed:", err);
    return Response.json({ error: "Could not load file." }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!canUseMyFiles(user)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const { id } = await context.params;
  try {
    const parsed = updateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid update." },
        { status: 400 },
      );
    }
    const file = await updatePersonalFirFile(user, id, parsed.data);
    if (!file) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json({ file }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[my-files/:id] PATCH failed:", err);
    return Response.json({ error: "Could not update file." }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!canUseMyFiles(user)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  const { id } = await context.params;
  try {
    const ok = await deletePersonalFirFile(user, id);
    if (!ok) return Response.json({ error: "Not found." }, { status: 404 });
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[my-files/:id] DELETE failed:", err);
    return Response.json({ error: "Could not delete file." }, { status: 500 });
  }
}
