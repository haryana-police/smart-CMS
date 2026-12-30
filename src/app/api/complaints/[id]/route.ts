import { NextResponse } from "next/server";
import { apiAccess } from "@/lib/apiSecurity";
import { readComplaintsCached } from "@/services/complaintRepository";
import { canViewComplaint } from "@/utils/complaintPermissions";

export const runtime = "nodejs";

/**
 * GET /api/complaints/[id]
 * Returns a single complaint with full document bytes (`dataUrl`). Extracted
 * attachment metadata carries a same-origin URL instead of inline bytes; the
 * bytes are served by /api/complaints/[id]/attachments/[attachmentId].
 */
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
      return NextResponse.json({ error: "Complaint id is required." }, { status: 400 });
    }
    const complaint = (await readComplaintsCached()).find((c) => c.id === recordId);
    if (!complaint) {
      return NextResponse.json({ error: "Complaint not found." }, { status: 404 });
    }
    if (!canViewComplaint(user, complaint).allowed) {
      return NextResponse.json({ error: "Access denied for this complaint." }, { status: 403 });
    }
    return NextResponse.json(
      { success: true, complaint },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Complaint record could not be loaded." }, { status: 503 });
  }
}
