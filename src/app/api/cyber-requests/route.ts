import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";
import { canViewCyberRequest, CYBER_UNIT_ID, CYBER_UNIT_NAME } from "@/lib/cyberRequests";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { pushCyberNotification } from "@/lib/cyberNotifications";
import { readFirRecordsCached } from "@/services/firRepository";
import type { CyberAttachment, CyberRequest } from "@/types/cyberRequest";
import type { UserSession } from "@/types";

export const runtime = "nodejs";

const STORE = "prisma/cyber-requests-store.json";
type Store = { requests: CyberRequest[] };

async function readStore(): Promise<Store> {
  try {
    const data = await readRuntimeJson<Store>(STORE);
    return data && Array.isArray(data.requests) ? data : { requests: [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { requests: [] };
    throw error;
  }
}

function attachmentsOf(value: unknown): CyberAttachment[] {
  if (!Array.isArray(value)) return [];
  if (value.length > 5) throw new Error("A request can carry at most 5 files.");
  return value.map((entry, index) => {
    const item = entry as Partial<CyberAttachment>;
    const dataUrl = String(item?.dataUrl || "");
    if (!dataUrl || !dataUrl.startsWith("data:")) throw new Error("Every attachment needs a file.");
    if (dataUrl.length > 6 * 1024 * 1024) throw new Error("Keep each attachment under 4 MB.");
    return {
      id: String(item?.id || `att-${Date.now()}-${index}`),
      fileName: String(item?.fileName || "file"),
      mimeType: String(item?.mimeType || "application/octet-stream"),
      size: Number(item?.size || 0),
      dataUrl,
      uploadedBy: String(item?.uploadedBy || ""),
      uploadedAt: String(item?.uploadedAt || new Date().toISOString()),
    };
  });
}

const stamp = () => new Date().toISOString();
const pad = (value: number) => String(value).padStart(4, "0");

export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const url = new URL(req.url);
    const firId = url.searchParams.get("firId");
    const complaintId = url.searchParams.get("complaintId");
    const store = await readStore();
    const requests = store.requests
      .filter((item) => canViewCyberRequest(user, item))
      .filter((item) => !firId || item.firId === firId)
      .filter((item) => !complaintId || item.complaintId === complaintId)
      .sort((left, right) => String(right.requestedAt).localeCompare(String(left.requestedAt)));
    return Response.json({ requests }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Cyber cell requests could not be loaded." }, { status: 503 });
  }
}

export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json();
    const firId = String(body?.firId || "").trim();
    const complaintId = String(body?.complaintId || "").trim();
    if (!firId && !complaintId) return Response.json({ error: "Link the request to an FIR or a complaint." }, { status: 400 });

    let firNumber = String(body?.firNumber || "").trim();
    let complaintNumber = String(body?.complaintNumber || "").trim();
    let policeStation = String(body?.policeStation || "").trim();
    let district = String(body?.district || "").trim();

    if (firId) {
      const fir = (await readFirRecordsCached()).find((record) => record.id === firId);
      if (!fir) return Response.json({ error: "The linked FIR was not found." }, { status: 404 });
      if (!isFirVisibleToUser(user, fir)) return Response.json({ error: "The linked FIR is outside your jurisdiction." }, { status: 403 });
      firNumber = fir.firNumber;
      policeStation = fir.policeStation;
      district = fir.district;
    }
    if (!policeStation || !district) return Response.json({ error: "Police station and district are required." }, { status: 400 });

    const proformaType = ["CDR", "NATGRID", "OTHER"].includes(String(body?.proformaType)) ? String(body.proformaType) : "CDR";
    const subject = String(body?.subject || "").trim();
    if (!subject) return Response.json({ error: "Subject is required." }, { status: 400 });

    const requestDocuments = attachmentsOf(body?.requestDocuments);
    const year = new Date().getFullYear();
    const store = await readStore();
    // Serial per year (CCR/2026/0001, 0002 …). The previous regex literally
    // included its own slashes, so it never matched and every request reused 0001.
    const numberPrefix = `CCR/${year}/`;
    const nextNumber = store.requests.reduce((max, item) => {
      const number = String(item.requestNumber || "");
      if (!number.startsWith(numberPrefix)) return max;
      const parsed = Number(number.slice(numberPrefix.length));
      return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
    }, 0) + 1;

    const now = stamp();
    const request: CyberRequest = {
      id: `ccr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      requestNumber: `CCR/${year}/${pad(nextNumber)}`,
      firId: firId || undefined,
      firNumber: firNumber || undefined,
      complaintId: complaintId || undefined,
      complaintNumber: complaintNumber || undefined,
      policeStation,
      district,
      proformaType: proformaType as CyberRequest["proformaType"],
      subject,
      purpose: String(body?.purpose || "").trim() || undefined,
      requiredBy: String(body?.requiredBy || "").trim() || undefined,
      priority: body?.priority === "URGENT" ? "URGENT" : "NORMAL",
      requestedBy: user.name || user.id,
      requestedById: user.id,
      requestedAt: now,
      cyberUnit: CYBER_UNIT_NAME,
      cyberUnitId: CYBER_UNIT_ID,
      status: "SENT",
      requestDocuments,
      timeline: [{
        id: `tl-${Date.now()}`,
        date: now,
        title: "Request sent to Cyber Cell",
        description: `${proformaType} requisition sent for ${firNumber || complaintNumber || "the case"}.`,
        actor: user.name || "IO",
      }],
      auditTrail: [{
        id: `aud-${Date.now()}`,
        timestamp: now,
        action: "CYBER_REQUEST_SENT",
        officerName: user.name || "IO",
        role: user.role || "IO",
        details: `${proformaType} request ${firNumber || complaintNumber || ""} sent to ${CYBER_UNIT_NAME}.`.trim(),
      }],
      createdAt: now,
      updatedAt: now,
    };

    store.requests.unshift(request);
    await writeRuntimeJson(STORE, store);
    // Bell notification for the district cyber cell. A failure here must never
    // fail the request itself.
    try {
      await pushCyberNotification({
        requestId: request.id,
        requestNumber: request.requestNumber,
        audience: "CYBER_UNIT",
        district: request.district,
        title: "New Cyber Cell Request",
        message: `${request.requestNumber} — ${request.subject} · ${request.firNumber ? `FIR ${request.firNumber}` : `Complaint ${request.complaintNumber || ""}`} · ${request.policeStation} (by ${request.requestedBy})`,
      });
    } catch (notificationError) {
      console.warn("Cyber request saved; bell notification failed:", notificationError);
    }
    return Response.json({ request }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Cyber cell request could not be saved.";
    return Response.json({ error: message }, { status: 400 });
  }
}
