import { prisma } from "@/lib/prisma";
import { requestCellLabel, requestCellTypeOf } from "@/lib/cyberRequests";
import type { CyberAttachment, CyberRequest } from "@/types/cyberRequest";

function formatFileSize(bytes?: number): string {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/**
 * Syncs IT/Cyber Cell reply documents into the linked FIR or Complaint's
 * `documents[]` array (with `dataUrl` so Documents tab preview & download work
 * out of the box), and appends a `timeline` + `auditTrail` entry.
 */
export async function syncCyberReplyToLinkedCase(params: {
  request: CyberRequest;
  replyDocuments: CyberAttachment[];
  actor: string;
  actorRole: string;
  timestamp: string;
}): Promise<{ firSynced: boolean; complaintSynced: boolean }> {
  const { request, replyDocuments, actor, actorRole, timestamp } = params;
  if (!replyDocuments.length) return { firSynced: false, complaintSynced: false };

  const cellType = requestCellTypeOf(request);
  const cellLabel = requestCellLabel(cellType);
  const category = cellType === "IT_CELL" ? "IT_CELL_REPLY" : "CYBER_CELL_REPLY";
  const fileNames = replyDocuments.map((d) => d.fileName).join(", ");
  let firSynced = false;
  let complaintSynced = false;

  const buildDocs = () =>
    replyDocuments.map((att, idx) => ({
      id: `doc-cyber-reply-${request.id}-${idx}-${att.id}`,
      title: `${cellLabel} Reply (${request.requestNumber}) — ${att.fileName}`,
      fileName: att.fileName,
      mimeType: att.mimeType || "application/octet-stream",
      fileSize: formatFileSize(att.size),
      category,
      dataUrl: att.dataUrl,
      uploadedBy: actor,
      uploadedAt: timestamp,
      source: "CYBER_REQUEST_REPLY",
    }));

  // 1. Sync to linked FIR
  if (request.firId) {
    try {
      const firRow = await prisma.firRecord.findUnique({ where: { id: request.firId } });
      if (firRow && firRow.payload && typeof firRow.payload === "object") {
        const payload = { ...(firRow.payload as Record<string, unknown>) };
        const existingDocs = Array.isArray(payload.documents)
          ? (payload.documents as Array<Record<string, unknown>>)
          : [];
        const existingIds = new Set(existingDocs.map((d) => String(d.id || "")));
        const newDocs = buildDocs().filter((d) => !existingIds.has(d.id));
        if (newDocs.length) {
          payload.documents = [...newDocs, ...existingDocs];
          const existingTimeline = Array.isArray(payload.timeline) ? payload.timeline : [];
          payload.timeline = [
            {
              id: `tl-cyber-reply-${request.id}-${Date.now()}`,
              date: timestamp,
              title: `${cellLabel} Reply Received`,
              description: `${request.requestNumber} — ${newDocs.length} document(s) added (${fileNames}) by ${actor}.`,
              type: "DOCUMENT",
              performedBy: actor,
            },
            ...existingTimeline,
          ];
          const existingAudit = Array.isArray(payload.auditTrail) ? payload.auditTrail : [];
          payload.auditTrail = [
            {
              id: `aud-cyber-reply-${request.id}-${Date.now()}`,
              timestamp,
              action: "CYBER_REPLY_ATTACHED",
              performedBy: actor,
              performedByRole: actorRole,
              details: `${request.requestNumber}: ${newDocs.length} reply file(s) synced to Documents tab (${fileNames}).`,
            },
            ...existingAudit,
          ];
          payload.updatedAt = timestamp;
          payload.persistenceVersion = Number(payload.persistenceVersion || 0) + 1;

          await prisma.firRecord.update({
            where: { id: firRow.id },
            data: { payload: payload as object },
          });
          firSynced = true;
        }
      }
    } catch (err) {
      console.error("[cyberCaseSync] Failed to sync reply docs to FIR:", err);
    }
  }

  // 2. Sync to linked Complaint
  if (request.complaintId) {
    try {
      const compRow = await prisma.complaintRecord.findUnique({ where: { id: request.complaintId } });
      if (compRow && compRow.payload && typeof compRow.payload === "object") {
        const payload = { ...(compRow.payload as Record<string, unknown>) };
        const existingDocs = Array.isArray(payload.documents)
          ? (payload.documents as Array<Record<string, unknown>>)
          : [];
        const existingIds = new Set(existingDocs.map((d) => String(d.id || "")));
        const newDocs = buildDocs().filter((d) => !existingIds.has(d.id));
        if (newDocs.length) {
          payload.documents = [...newDocs, ...existingDocs];
          const existingTimeline = Array.isArray(payload.timeline) ? payload.timeline : [];
          payload.timeline = [
            {
              id: `tl-cyber-reply-${request.id}-${Date.now()}`,
              date: timestamp,
              title: `${cellLabel} Reply Received`,
              description: `${request.requestNumber} — ${newDocs.length} document(s) added (${fileNames}) by ${actor}.`,
              type: "DOCUMENT",
              performedBy: actor,
            },
            ...existingTimeline,
          ];
          const existingAudit = Array.isArray(payload.auditTrail) ? payload.auditTrail : [];
          payload.auditTrail = [
            {
              id: `aud-cyber-reply-${request.id}-${Date.now()}`,
              timestamp,
              action: "CYBER_REPLY_ATTACHED",
              performedBy: actor,
              performedByRole: actorRole,
              details: `${request.requestNumber}: ${newDocs.length} reply file(s) synced to Documents tab (${fileNames}).`,
            },
            ...existingAudit,
          ];
          payload.updatedAt = timestamp;
          payload.persistenceVersion = Number(payload.persistenceVersion || 0) + 1;

          await prisma.complaintRecord.update({
            where: { id: compRow.id },
            data: { payload: payload as object },
          });
          complaintSynced = true;
        }
      }
    } catch (err) {
      console.error("[cyberCaseSync] Failed to sync reply docs to Complaint:", err);
    }
  }

  return { firSynced, complaintSynced };
}
