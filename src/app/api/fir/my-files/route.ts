import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { canUseMyFiles } from "@/lib/myFilesAuth";
import { createPersonalFirFile, listPersonalFirFiles } from "@/services/myFilesService";

export const runtime = "nodejs";

const createSchema = z.object({
  firNumber: z.string().trim().min(1, "FIR number is required").max(120),
  fileName: z.string().trim().min(1, "File name is required").max(260),
  mimeType: z.string().trim().max(120).optional(),
  fileSize: z.number().int().nonnegative().max(25 * 1024 * 1024).optional(),
  notes: z.string().trim().max(2000).optional(),
  dataUrl: z.string().min(1, "File content is required").max(35 * 1024 * 1024),
});

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  // Return 404 so non-IO / non-Admin roles have zero indication this exists.
  if (!canUseMyFiles(user)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  try {
    const search = new URL(req.url).searchParams.get("search") || undefined;
    const files = await listPersonalFirFiles(user, search);
    return Response.json({ files }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[my-files] GET failed:", err);
    return Response.json({ error: "Could not load files." }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  if (!canUseMyFiles(user)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  try {
    const parsed = createSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid file upload." },
        { status: 400 },
      );
    }
    const file = await createPersonalFirFile(user, parsed.data);
    return Response.json({ file }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[my-files] POST failed:", err);
    return Response.json({ error: "Could not upload file." }, { status: 500 });
  }
}
