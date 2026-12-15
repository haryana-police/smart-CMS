import { apiAccess } from "@/lib/apiSecurity";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { readFirRecordById } from "@/services/firRepository";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const { id } = await context.params;
    const recordId = decodeURIComponent(id || "").trim();
    if (!recordId) {
      return Response.json({ error: "FIR id is required." }, { status: 400 });
    }
    const record = await readFirRecordById(recordId);
    if (!record) {
      return Response.json({ error: "FIR not found." }, { status: 404 });
    }
    if (!isFirVisibleToUser(user, record)) {
      return Response.json({ error: "FIR is outside your assignment or jurisdiction." }, { status: 403 });
    }
    return Response.json({ record }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "FIR record could not be loaded." }, { status: 503 });
  }
}
