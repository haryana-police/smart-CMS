import { apiAccess } from "@/lib/apiSecurity";
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";
import { canHandleCyberRequests, canShoForwardCyberRequest, canViewCyberRequest, requestCellLabel, requestCellTypeOf } from "@/lib/cyberRequests";
import { pushCyberNotification, type CyberNotificationAudience } from "@/lib/cyberNotifications";
import { syncCyberReplyToLinkedCase } from "@/lib/cyberCaseSync";
import type { CyberAttachment, CyberRequest } from "@/types/cyberRequest";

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
  if (value.length > 5) throw new Error("A reply can carry at most 5 files.");
  return value.map((entry, index) => {
    const item = entry as Partial<CyberAttachment>;
    const dataUrl = String(item?.dataUrl || "");
    if (!dataUrl || !dataUrl.startsWith("data:")) throw new Error("Every reply file needs an attachment.");
    if (dataUrl.length > 70 * 1024 * 1024) throw new Error("Keep each reply file under 50 MB.");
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

type ProformaDocument = NonNullable<CyberRequest["proformaDocument"]>;

/** The requisition proforma the IO attaches after the request is created. */
function proformaDocumentOf(value: unknown, actor: string): ProformaDocument | null {
  const item = value as Partial<ProformaDocument> | undefined;
  const dataUrl = String(item?.dataUrl || "");
  if (!dataUrl.startsWith("data:")) return null;
  if (dataUrl.length > 8 * 1024 * 1024) throw new Error("Keep the proforma document under 6 MB.");
  const fileName = String(item?.fileName || "").trim();
  if (!fileName) throw new Error("The proforma document needs a file name.");
  return {
    id: String(item?.id || `doc-cyber-${Date.now()}`),
    title: String(item?.title || `Cyber Cell Requisition - ${fileName}`),
    fileName,
    dataUrl,
    uploadedAt: String(item?.uploadedAt || new Date().toISOString().replace("T", " ").slice(0, 16)),
    uploadedBy: String(item?.uploadedBy || actor),
  };
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const { id } = await context.params;
    const body = await req.json();
    const action = String(body?.action || "");
    const store = await readStore();
    const index = store.requests.findIndex((item) => item.id === id);
    if (index < 0) return Response.json({ error: "Cyber cell request not found." }, { status: 404 });
    const request = store.requests[index];
    if (!canViewCyberRequest(user, request)) return Response.json({ error: "This request is outside your scope." }, { status: 403 });

    const now = new Date().toISOString();
    const actor = user.name || user.id;
    const timeline = [...(request.timeline || [])];
    const auditTrail = [...(request.auditTrail || [])];
    const entry = (title: string, description: string) => timeline.unshift({ id: `tl-${Date.now()}`, date: now, title, description, actor });
    const audit = (actionName: string, details: string) => auditTrail.push({ id: `aud-${Date.now()}`, timestamp: now, action: actionName, officerName: actor, role: user.role || "", details });
    const cellLabel = requestCellLabel(requestCellTypeOf(request));
    // Filled by the branch below, sent to the other side after the write succeeds.
    let notify: { audience: CyberNotificationAudience; title: string; message: string } | null = null;

    if (action === "forward") {
      if (!canShoForwardCyberRequest(user, request)) {
        return Response.json({ error: "Only the station SHO can forward this request to ASP / SP." }, { status: 403 });
      }
      if (request.status !== "PENDING_SHO") {
        return Response.json({ error: "This request has already been forwarded or processed." }, { status: 400 });
      }
      const targetRole: "SP" = "SP";
      const note = String(body?.note || "").trim();
      request.status = "FORWARDED_TO_SUPERVISOR";
      request.forwardedBySho = actor;
      request.forwardedByShoId = user.id;
      request.forwardedByShoAt = now;
      request.forwardedToRole = targetRole;
      entry(`Forwarded to ${targetRole}`, `Forwarded by SHO ${actor}${note ? ` — ${note}` : ""}.`);
      audit("CYBER_REQUEST_FORWARDED_BY_SHO", `${request.requestNumber} forwarded by SHO ${actor} to ${targetRole}.`);
      notify = {
        audience: "SUPERVISOR",
        title: `${cellLabel} Request Forwarded by SHO`,
        message: `${request.requestNumber} (${request.policeStation}) forwarded by ${actor} for ${targetRole} review.`,
      };
    } else if (action === "reply") {
      if (!canHandleCyberRequests(user)) return Response.json({ error: `Only the SP / ${cellLabel} can reply to a request.` }, { status: 403 });
      const replyNote = String(body?.replyNote || "").trim();
      const replyDocuments = attachmentsOf(body?.replyDocuments);
      if (!replyDocuments.length) return Response.json({ error: "Upload at least 1 reply file (max 50 MB, any format)." }, { status: 400 });
      request.status = "REPLIED";
      request.replyNote = replyNote || undefined;
      request.replyDocuments = replyDocuments;
      request.repliedAt = now;
      request.repliedBy = actor;
      request.acknowledgedAt = request.acknowledgedAt || now;
      request.acknowledgedBy = request.acknowledgedBy || actor;
      entry(`${cellLabel} reply received`, `${replyNote || "Files shared"}${replyDocuments.length ? ` (${replyDocuments.length} file(s))` : ""}.`);
      audit("CYBER_REQUEST_REPLIED", `${request.requestNumber} reply sent to ${request.requestedBy}.`);
      await syncCyberReplyToLinkedCase({
        request,
        replyDocuments,
        actor,
        actorRole: user.role,
        timestamp: now,
      });
      notify = {
        audience: "REQUESTER",
        title: `${cellLabel} Reply Received`,
        message: `${request.requestNumber} — ${replyNote || "Files shared"}${replyDocuments.length ? ` (${replyDocuments.length} file(s))` : ""}`,
      };
    } else if (action === "close") {
      if (request.requestedById !== user.id && user.role !== "SUPER_ADMIN") {
        return Response.json({ error: "Only the requesting IO can close this request." }, { status: 403 });
      }
      request.status = "CLOSED";
      entry("Request closed", "The IO closed the request after receiving the reply.");
      audit("CYBER_REQUEST_CLOSED", `${request.requestNumber} closed by ${actor}.`);
      notify = {
        audience: "CYBER_UNIT",
        title: `${cellLabel} Request Closed`,
        message: `${request.requestNumber} — closed by ${request.requestedBy || actor}.`,
      };
    } else if (action === "reject") {
      const canReject =
        canHandleCyberRequests(user) ||
        (request.status === "PENDING_SHO" && canShoForwardCyberRequest(user, request));
      if (!canReject) return Response.json({ error: `Only the Station SHO or SP / ${cellLabel} can reject this request.` }, { status: 403 });
      const reason = String(body?.rejectionReason || "").trim();
      if (!reason) return Response.json({ error: "Give a reason for rejecting the request." }, { status: 400 });
      request.status = "REJECTED";
      request.rejectionReason = reason;
      entry("Request rejected", reason);
      audit("CYBER_REQUEST_REJECTED", `${request.requestNumber} rejected: ${reason}`);
      notify = {
        audience: "REQUESTER",
        title: `${cellLabel} Request Rejected`,
        message: `${request.requestNumber} — ${reason}`,
      };
    } else if (action === "attach" || (!action && body?.proformaDocument)) {
      // The IO attaches the filled requisition right after creating the request.
      // Older clients sent a bare patch without an action, so both shapes are accepted.
      if (request.requestedById !== user.id && user.role !== "SUPER_ADMIN") {
        return Response.json({ error: "Only the requesting IO can attach the proforma." }, { status: 403 });
      }
      const proformaDocument = proformaDocumentOf(body?.proformaDocument, actor);
      if (!proformaDocument) return Response.json({ error: "A proforma document file is required." }, { status: 400 });
      request.proformaDocument = proformaDocument;
      if (body?.requiredBy) request.requiredBy = String(body.requiredBy).trim() || undefined;
      if (body?.purpose) request.purpose = String(body.purpose).trim() || undefined;
      entry("Requisition proforma attached", `${proformaDocument.fileName} attached to ${request.requestNumber}.`);
      audit("CYBER_PROFORMA_ATTACHED", `${proformaDocument.fileName} attached to ${request.requestNumber}.`);
    } else {
      return Response.json({ error: "Unknown action." }, { status: 400 });
    }

    request.timeline = timeline;
    request.auditTrail = auditTrail;
    request.updatedAt = now;
    store.requests[index] = request;
    await writeRuntimeJson(STORE, store);
    if (notify) {
      try {
        await pushCyberNotification({
          requestId: request.id,
          requestNumber: request.requestNumber,
          audience: notify.audience,
          recipientUserId: notify.audience === "REQUESTER" ? request.requestedById : undefined,
          policeStation: request.policeStation,
          district: request.district,
          title: notify.title,
          message: notify.message,
        });
      } catch (notificationError) {
        console.warn("Cyber request updated; bell notification failed:", notificationError);
      }
    }
    return Response.json({ request }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The request could not be updated.";
    return Response.json({ error: message }, { status: 400 });
  }
}
