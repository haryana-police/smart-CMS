import { apiAccess } from "@/lib/apiSecurity";
import { sitErrorResponse, submitSitReport } from "@/services/sitService";
import { z } from "zod";

export const runtime = "nodejs";

const reportSchema = z.object({
  subject: z.string().trim().min(1, "Report subject is required.").max(200),
  summary: z.string().trim().min(1, "Report summary is required.").max(4000),
  findings: z.string().trim().max(4000).nullable().optional(),
  recommendations: z.string().trim().max(4000).nullable().optional(),
  targetFirIds: z.array(z.string().trim().min(1)).max(200).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const parsed = reportSchema.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json(
        { error: parsed.error.issues[0]?.message || "Invalid report submission." },
        { status: 400 },
      );
    }
    const report = await submitSitReport(user, decodeURIComponent(id || "").trim(), parsed.data);
    return Response.json({ report }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return sitErrorResponse(error);
  }
}
