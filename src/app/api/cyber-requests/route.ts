import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";
import {
  canViewCyberRequest,
  CYBER_UNIT_ID,
  CYBER_UNIT_NAME,
  IT_UNIT_NAME,
  itItemLabel,
  requestCellLabel,
  requestCellTypeOf,
} from "@/lib/cyberRequests";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { pushCyberNotification } from "@/lib/cyberNotifications";
import { readFirRecordsCached } from "@/services/firRepository";
import type { CyberAttachment, CyberRequest, ItCellItemType, RequestCellType } from "@/types/cyberRequest";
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
    const cellType = url.searchParams.get("cellType");
    const store = await readStore();
    const requests = store.requests
      .filter((item) => canViewCyberRequest(user, item))
      .filter((item) => !firId || item.firId === firId)
      .filter((item) => !complaintId || item.complaintId === complaintId)
      .filter((item) => !cellType || requestCellTypeOf(item) === cellType)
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

    const cellType: RequestCellType = body?.cellType === "IT_CELL" ? "IT_CELL" : "CYBER_CELL";
    const cellLabel = requestCellLabel(cellType);
    const allowedItItems: ItCellItemType[] = ["PENDRIVE", "HARD_DISK", "SSD", "MEMORY_CARD", "OTHER"];
    const itemType: ItCellItemType | undefined = cellType === "IT_CELL"
      ? (allowedItItems.includes(body?.itemType) ? body.itemType : "PENDRIVE")
      : undefined;
    const itemSpecification = cellType === "IT_CELL" ? (String(body?.itemSpecification || "").trim() || undefined) : undefined;
    const proformaType = cellType === "IT_CELL"
      ? "IT_HARDWARE"
      : (["CDR", "NATGRID", "OTHER"].includes(String(body?.proformaType)) ? String(body.proformaType) : "CDR");
    const subject = String(body?.subject || "").trim()
      || (cellType === "IT_CELL" ? `${itItemLabel(itemType, true)}${itemSpecification ? ` (${itemSpecification})` : ""} Request` : "");
    if (!subject) return Response.json({ error: "Subject is required." }, { status: 400 });

    const requestDocuments = attachmentsOf(body?.requestDocuments);
    const year = new Date().getFullYear();
    const store = await readStore();
    // Serial per year (CCR/2026/0001 for Cyber Cell, ITR/2026/0001 for IT Cell).
    const numberPrefix = cellType === "IT_CELL" ? `ITR/${year}/` : `CCR/${year}/`;
    const nextNumber = store.requests.reduce((max, item) => {
      const number = String(item.requestNumber || "");
      if (!number.startsWith(numberPrefix)) return max;
      const parsed = Number(number.slice(numberPrefix.length));
      return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
    }, 0) + 1;

    const now = stamp();
    const isShoCreator = user.role === "SHO";
    const isTestDistrict = /test/i.test(String(district || ""));
    const targetSupervisorRole: "ASP" | "SP" = isTestDistrict ? "SP" : "ASP";
    const initialStatus = isShoCreator ? "FORWARDED_TO_SUPERVISOR" : "PENDING_SHO";
    const targetUnitName = cellType === "IT_CELL" ? IT_UNIT_NAME : CYBER_UNIT_NAME;
    const request: CyberRequest = {
      id: `${cellType === "IT_CELL" ? "itr" : "ccr"}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      requestNumber: `${numberPrefix}${pad(nextNumber)}`,
      cellType,
      itemType,
      itemSpecification,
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
      cyberUnit: targetUnitName,
      cyberUnitId: CYBER_UNIT_ID,
      status: initialStatus,
      forwardedBySho: isShoCreator ? (user.name || user.id) : undefined,
      forwardedByShoId: isShoCreator ? user.id : undefined,
      forwardedByShoAt: isShoCreator ? now : undefined,
      forwardedToRole: isShoCreator ? targetSupervisorRole : undefined,
      requestDocuments,
      timeline: [{
        id: `tl-${Date.now()}`,
        date: now,
        title: isShoCreator
          ? `Request sent to ${targetSupervisorRole} (${cellLabel})`
          : `Request submitted for SHO Review (${cellLabel})`,
        description: cellType === "IT_CELL"
          ? `${itItemLabel(itemType, true)}${itemSpecification ? ` (${itemSpecification})` : ""} request for ${firNumber || complaintNumber || "the case"}.`
          : `${proformaType} requisition for ${firNumber || complaintNumber || "the case"}.`,
        actor: user.name || "IO",
      }],
      auditTrail: [{
        id: `aud-${Date.now()}`,
        timestamp: now,
        action: cellType === "IT_CELL" ? "IT_REQUEST_SENT" : "CYBER_REQUEST_SENT",
        officerName: user.name || "IO",
        role: user.role || "IO",
        details: `${cellLabel} request (${cellType === "IT_CELL" ? itItemLabel(itemType, true) : proformaType}) ${firNumber || complaintNumber || ""} routed to ${isShoCreator ? targetSupervisorRole : "Station SHO"}.`.trim(),
      }],
      createdAt: now,
      updatedAt: now,
    };

    store.requests.unshift(request);
    await writeRuntimeJson(STORE, store);
    // Bell notification: SHO first for IO-raised requests; ASP/SP directly if SHO raised it.
    try {
      await pushCyberNotification({
        requestId: request.id,
        requestNumber: request.requestNumber,
        audience: isShoCreator ? "SUPERVISOR" : "SHO",
        policeStation: request.policeStation,
        district: request.district,
        title: isShoCreator ? `New ${cellLabel} Request (from SHO)` : `New ${cellLabel} Request — SHO Review`,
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
