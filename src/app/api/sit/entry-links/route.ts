import { apiAccess } from "@/lib/apiSecurity";
import { saveSitEntryLinks, sitErrorResponse } from "@/services/sitService";
import { z } from "zod";

export const runtime = "nodejs";

const linkSchema = z.object({
  sitId: z.string().trim().min(1).nullable().optional(),
  sourceFirId: z.string().trim().min(1).nullable().optional(),
  entryType: z.enum(["CASE_DIARY", "FINAL_REPORT", "SIT_REPORT"]),
  entryId: z.string().trim().min(1),
  entryTitle: z.string().trim().max(200).nullable().optional(),
  entrySnippet: z.string().trim().max(400).nullable().optional(),
  targetFirIds: z.array(z.string().trim().min(1)).max(200),
});

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const parsed = linkSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid FIR link request." },
        { status: 400 },
      );
    }
    const result = await saveSitEntryLinks(user, parsed.data);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
