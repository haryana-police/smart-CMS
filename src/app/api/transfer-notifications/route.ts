import { apiAccess } from "@/lib/apiSecurity";
import { prisma } from "@/lib/prisma";
import { isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { readFirRecords } from "@/services/firRepository";
import { readComplaints } from "@/services/complaintRepository";
import type { UserSession } from "@/types";

export const runtime = "nodejs";

const READ_DOC_PATH = "transfer-notifications-read.json";

const norm = (v?: string | null) => String(v || "").trim().toLowerCase();

function isZeroFirRecord(f: any): boolean {
  return Boolean(
    f?.isZeroFir ||
      f?.firType === "ZERO_FIR" ||
      /\bzero\b/i.test(String(f?.firNumber || "")) ||
      /\bzero\b/i.test(String(f?.registrationType || ""))
  );
}

function isTransferVisibleToUser(
  user: UserSession,
  transfer: any,
): boolean {
  if (user.role === "SUPER_ADMIN") return true;
  if (transfer?.markedTo?.id && transfer.markedTo.id === user.id) return true;
  const userDist = norm(user.district);
  if (isSpOrUnallottedDsp(user) && userDist) {
    if (norm(transfer?.from?.district) === userDist || norm(transfer?.to?.district) === userDist) {
      return true;
    }
  }
  if (user.unitId && (transfer?.from?.id === user.unitId || transfer?.to?.id === user.unitId)) {
    return true;
  }
  const userStation = norm(user.stationName);
  if (userStation && (norm(transfer?.from?.name) === userStation || norm(transfer?.to?.name) === userStation)) {
    return true;
  }
  return false;
}

async function readSeenMap(): Promise<Record<string, string[]>> {
  const doc = await prisma.importedJsonDocument.findUnique({
    where: { path: READ_DOC_PATH },
    select: { payload: true },
  });
  const payload = doc?.payload as { readBy?: Record<string, string[]> } | null;
  if (!payload || typeof payload !== "object" || !payload.readBy) return {};
  return payload.readBy;
}

async function writeSeenMap(readBy: Record<string, string[]>): Promise<void> {
  await prisma.importedJsonDocument.upsert({
    where: { path: READ_DOC_PATH },
    update: { payload: { readBy, updatedAt: new Date().toISOString() } as any },
    create: { path: READ_DOC_PATH, payload: { readBy, updatedAt: new Date().toISOString() } as any },
  });
}

async function collectVisibleTransferNotifications(user: UserSession) {
  const [firs, complaints, readBy] = await Promise.all([
    readFirRecords(),
    readComplaints(),
    readSeenMap(),
  ]);
  const seenSet = new Set(readBy[user.id] || []);

  const items: Array<{
    id: string;
    kind: "FIR" | "ZERO_FIR" | "COMPLAINT";
    recordId: string;
    reference: string;
    title: string;
    message: string;
    createdAt: string;
    unread: boolean;
    href: string;
  }> = [];

  for (const record of [...firs, ...complaints]) {
    const transfers = Array.isArray((record as any).recordTransfers)
      ? (record as any).recordTransfers
      : [];
    if (!transfers.length) continue;

    const isComplaint = "complaintNumber" in record;
    const isZero = !isComplaint && isZeroFirRecord(record);
    const kind: "FIR" | "ZERO_FIR" | "COMPLAINT" = isComplaint
      ? "COMPLAINT"
      : isZero
        ? "ZERO_FIR"
        : "FIR";
    const reference = isComplaint
      ? String((record as any).complaintNumber || record.id)
      : String((record as any).firNumber || record.id);
    const label = isComplaint ? "Complaint" : isZero ? "Zero FIR" : "FIR";
    const href = isComplaint
      ? `/complaints/${encodeURIComponent(record.id)}`
      : `/fir/${encodeURIComponent(record.id)}`;

    for (const t of transfers) {
      if (!isTransferVisibleToUser(user, t)) continue;
      const status = String(t.status || "APPROVED").toUpperCase();
      const fromName = t.from?.name || "—";
      const toName = t.to?.name || "—";
      const markedPart = t.markedTo?.name ? ` · Marked to ${t.markedTo.name}` : "";
      const verb =
        status === "PENDING"
          ? "Transfer Requested"
          : status === "REJECTED"
            ? "Transfer Rejected"
            : "Transferred";
      items.push({
        id: String(t.id),
        kind,
        recordId: String(record.id),
        reference,
        title: `${label} ${reference} — ${verb}`,
        message: `${fromName} → ${toName}${markedPart}`,
        createdAt: String(t.decidedAt || t.requestedAt || ""),
        unread: !seenSet.has(String(t.id)),
        href,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return items.slice(0, 30);
}

/** Bell feed for FIR, Zero FIR, and Complaint transfers (server-side, jurisdiction-scoped). */
export async function GET(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const notifications = await collectVisibleTransferNotifications(user);
    return Response.json({ notifications }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[/api/transfer-notifications] GET failed:", err);
    return Response.json({ error: "Transfer notifications could not be loaded." }, { status: 503 });
  }
}

/** body: { action: "read", ids?: string[] } — ids omitted marks all visible transfer notifications read. */
export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;
  try {
    const body = await req.json().catch(() => ({}));
    if (String(body?.action || "") !== "read") {
      return Response.json({ error: "Unknown action." }, { status: 400 });
    }
    const requestedIds: string[] | undefined = Array.isArray(body?.ids)
      ? body.ids.map(String)
      : undefined;
    const readBy = await readSeenMap();
    const current = new Set(readBy[user.id] || []);
    if (requestedIds && requestedIds.length > 0) {
      for (const id of requestedIds) current.add(id);
    } else {
      const visible = await collectVisibleTransferNotifications(user);
      for (const n of visible) current.add(n.id);
    }
    readBy[user.id] = Array.from(current).slice(-500);
    await writeSeenMap(readBy);
    return Response.json({ read: readBy[user.id].length }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[/api/transfer-notifications] POST failed:", err);
    return Response.json({ error: "Transfer notifications could not be updated." }, { status: 400 });
  }
}
