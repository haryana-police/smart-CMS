import { apiAccess } from "@/lib/apiSecurity";
import { addSitTimelineNote, sitErrorResponse } from "@/services/sitService";
import { z } from "zod";

export const runtime = "nodejs";

const noteSchema = z.object({
  title: z.string().trim().min(1, "Update title is required.").max(200),
  details: z.string().trim().max(4000).nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const parsed = noteSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid timeline update." },
        { status: 400 },
      );
    }
    const entry = await addSitTimelineNote(user, decodeURIComponent(id || "").trim(), parsed.data);
    return Response.json({ entry }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
