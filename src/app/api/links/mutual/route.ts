import { NextResponse } from "next/server";
import { z } from "zod";
import { apiAccess } from "@/lib/apiSecurity";
import { readComplaintsCached, updateComplaintTransfer } from "@/services/complaintRepository";
import { readFirRecordsCached, updateFirTransfer } from "@/services/firRepository";
import { canViewComplaint } from "@/utils/complaintPermissions";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { getTodayIsoIST, getTime24IST } from "@/lib/utils";
import type { LinkedComplaintEntry, LinkedFIREntry } from "@/types";

const payloadSchema = z.object({
  action: z.enum(["LINK", "DELINK"]),
  primaryKind: z.enum(["COMPLAINT", "FIR"]),
  primaryId: z.string().min(1).max(200),
  targetKind: z.enum(["COMPLAINT", "FIR"]),
  targetId: z.string().min(1).max(200),
  linkType: z.string().min(1).max(40).optional(),
  reason: z.string().max(1000).optional(),
});

function toComplaintLinkType(raw?: string): LinkedComplaintEntry["linkType"] {
  const v = (raw || "").toUpperCase();
  if (v === "CROSS") return "CROSS";
  if (v === "DUPLICATE") return "DUPLICATE";
  if (v === "SAME_ACCUSED") return "SAME_ACCUSED";
  return "RELATED";
}

function toFirLinkType(raw?: string): LinkedFIREntry["linkType"] {
  const v = (raw || "").toUpperCase();
  if (v === "CROSS") return "CROSS";
  if (v === "DUPLICATE") return "DUPLICATE";
  return "CONNECTED";
}

/**
 * Cross-station (Haryana-wide) atomic mutual LINK / DELINK endpoint.
 * Authorizes ONLY that the signed-in officer can access the Primary record,
 * then safely updates ONLY link arrays + timeline on both Primary and Target
 * records in PostgreSQL without exposing or modifying any other station data.
 */
export async function POST(req: Request) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  let body: z.infer<typeof payloadSchema>;
  try {
    body = payloadSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid link request payload." }, { status: 400 });
  }

  const officerName =
    user.name || user.rankDisplay || user.roleDisplay || "Authorized Officer";
  const now = new Date();
  const nowIso = now.toISOString();
  const dateStr = getTodayIsoIST(now);
  const timeStr = getTime24IST(now);
  const reason = (body.reason || "").trim() || (body.action === "LINK" ? "Cross-linked case" : "Delinked by officer");

  try {
    const [allComplaints, allFirs] = await Promise.all([
      readComplaintsCached(),
      readFirRecordsCached(),
    ]);

    const primaryComplaint =
      body.primaryKind === "COMPLAINT"
        ? allComplaints.find((c) => c.id === body.primaryId || c.complaintNumber === body.primaryId)
        : undefined;
    const primaryFir =
      body.primaryKind === "FIR"
        ? allFirs.find((f) => f.id === body.primaryId || f.firNumber === body.primaryId)
        : undefined;

    if (body.primaryKind === "COMPLAINT") {
      if (!primaryComplaint) {
        return NextResponse.json({ error: "Primary complaint not found." }, { status: 404 });
      }
      if (user.role !== "SUPER_ADMIN" && !canViewComplaint(user, primaryComplaint).allowed) {
        return NextResponse.json({ error: "Primary complaint is outside your jurisdiction." }, { status: 403 });
      }
    } else {
      if (!primaryFir) {
        return NextResponse.json({ error: "Primary FIR not found." }, { status: 404 });
      }
      if (user.role !== "SUPER_ADMIN" && !isFirVisibleToUser(user, primaryFir)) {
        return NextResponse.json({ error: "Primary FIR is outside your jurisdiction." }, { status: 403 });
      }
    }

    const targetComplaint =
      body.targetKind === "COMPLAINT"
        ? allComplaints.find((c) => c.id === body.targetId || c.complaintNumber === body.targetId)
        : undefined;
    const targetFir =
      body.targetKind === "FIR"
        ? allFirs.find((f) => f.id === body.targetId || f.firNumber === body.targetId)
        : undefined;

    if (body.targetKind === "COMPLAINT" && !targetComplaint) {
      return NextResponse.json({ error: "Target complaint not found." }, { status: 404 });
    }
    if (body.targetKind === "FIR" && !targetFir) {
      return NextResponse.json({ error: "Target FIR not found." }, { status: 404 });
    }

    const cmpLinkType = toComplaintLinkType(body.linkType);
    const firLinkType = toFirLinkType(body.linkType);

    if (body.action === "LINK") {
      // CASE 1: Complaint <-> Complaint
      if (primaryComplaint && targetComplaint) {
        if (primaryComplaint.id === targetComplaint.id) {
          return NextResponse.json({ error: "Cannot link a complaint to itself." }, { status: 400 });
        }
        await updateComplaintTransfer(primaryComplaint.id, (c) => {
          const rest = (c.linkedComplaintsList || []).filter(
            (l) => l.complaintId !== targetComplaint.id && l.complaintNumber !== targetComplaint.complaintNumber
          );
          const entry: LinkedComplaintEntry = {
            id: `lnk-cmp-${Date.now()}-p`,
            complaintId: targetComplaint.id,
            complaintNumber: targetComplaint.complaintNumber,
            complainantName: `${targetComplaint.complainantName || ""}${targetComplaint.policeStation ? ` [${targetComplaint.policeStation}]` : ""}`,
            incidentDate: targetComplaint.incidentDate || targetComplaint.createdAt,
            linkType: cmpLinkType,
            reason,
            linkedAt: nowIso,
            linkedBy: officerName,
          };
          return {
            ...c,
            linkedComplaintsList: [entry, ...rest],
            linkedComplaintNumber: targetComplaint.complaintNumber,
            isCrossComplaint: cmpLinkType === "CROSS" ? true : c.isCrossComplaint,
            crossComplaintNumber: cmpLinkType === "CROSS" ? targetComplaint.complaintNumber : c.crossComplaintNumber,
            updatedAt: nowIso,
          };
        });
        await updateComplaintTransfer(targetComplaint.id, (c) => {
          const rest = (c.linkedComplaintsList || []).filter(
            (l) => l.complaintId !== primaryComplaint.id && l.complaintNumber !== primaryComplaint.complaintNumber
          );
          const entry: LinkedComplaintEntry = {
            id: `lnk-cmp-${Date.now()}-t`,
            complaintId: primaryComplaint.id,
            complaintNumber: primaryComplaint.complaintNumber,
            complainantName: `${primaryComplaint.complainantName || ""}${primaryComplaint.policeStation ? ` [${primaryComplaint.policeStation}]` : ""}`,
            incidentDate: primaryComplaint.incidentDate || primaryComplaint.createdAt,
            linkType: cmpLinkType,
            reason,
            linkedAt: nowIso,
            linkedBy: officerName,
          };
          return {
            ...c,
            linkedComplaintsList: [entry, ...rest],
            linkedComplaintNumber: primaryComplaint.complaintNumber,
            isCrossComplaint: cmpLinkType === "CROSS" ? true : c.isCrossComplaint,
            crossComplaintNumber: cmpLinkType === "CROSS" ? primaryComplaint.complaintNumber : c.crossComplaintNumber,
            updatedAt: nowIso,
          };
        });
        return NextResponse.json({ ok: true });
      }

      // CASE 2: FIR <-> FIR
      if (primaryFir && targetFir) {
        if (primaryFir.id === targetFir.id) {
          return NextResponse.json({ error: "Cannot link an FIR to itself." }, { status: 400 });
        }
        await updateFirTransfer(primaryFir.id, (f) => {
          const rest = (f.linkedFirsList || []).filter((l) => l.firId !== targetFir.id);
          const entry: LinkedFIREntry = {
            id: `lnk-fir-${Date.now()}-p`,
            firId: targetFir.id,
            firNumber: targetFir.firNumber,
            cmsFirNumber: targetFir.cmsFirNumber,
            complainantName: `${targetFir.complainantName || ""}${targetFir.policeStation ? ` [${targetFir.policeStation}]` : ""}`,
            firDate: targetFir.firDate || targetFir.createdAt,
            linkType: firLinkType,
            reason,
            linkedAt: nowIso,
            linkedBy: officerName,
          };
          return {
            ...f,
            linkedFirsList: [entry, ...rest],
            isDuplicate: firLinkType === "DUPLICATE" ? true : f.isDuplicate,
            isCrossFir: firLinkType === "CROSS" ? true : f.isCrossFir,
            timeline: [
              {
                id: `tl-${Date.now()}-lp`,
                date: `${dateStr} ${timeStr}`,
                title: `Linked to FIR ${targetFir.cmsFirNumber || targetFir.firNumber}`,
                description: `Linked with ${targetFir.cmsFirNumber || targetFir.firNumber} (${targetFir.policeStation || "Other PS"}) as ${firLinkType}.`,
                actor: officerName,
                stage: "FIELD_ENQUIRY",
              },
              ...(f.timeline || []),
            ],
            updatedAt: nowIso,
          };
        });
        await updateFirTransfer(targetFir.id, (f) => {
          const rest = (f.linkedFirsList || []).filter((l) => l.firId !== primaryFir.id);
          const entry: LinkedFIREntry = {
            id: `lnk-fir-${Date.now()}-t`,
            firId: primaryFir.id,
            firNumber: primaryFir.firNumber,
            cmsFirNumber: primaryFir.cmsFirNumber,
            complainantName: `${primaryFir.complainantName || ""}${primaryFir.policeStation ? ` [${primaryFir.policeStation}]` : ""}`,
            firDate: primaryFir.firDate || primaryFir.createdAt,
            linkType: firLinkType,
            reason,
            linkedAt: nowIso,
            linkedBy: officerName,
          };
          return {
            ...f,
            linkedFirsList: [entry, ...rest],
            isDuplicate: firLinkType === "DUPLICATE" ? true : f.isDuplicate,
            isCrossFir: firLinkType === "CROSS" ? true : f.isCrossFir,
            timeline: [
              {
                id: `tl-${Date.now()}-lt`,
                date: `${dateStr} ${timeStr}`,
                title: `Linked to FIR ${primaryFir.cmsFirNumber || primaryFir.firNumber}`,
                description: `Linked with ${primaryFir.cmsFirNumber || primaryFir.firNumber} (${primaryFir.policeStation || "Other PS"}) as ${firLinkType}.`,
                actor: officerName,
                stage: "FIELD_ENQUIRY",
              },
              ...(f.timeline || []),
            ],
            updatedAt: nowIso,
          };
        });
        return NextResponse.json({ ok: true });
      }

      // CASE 3: Complaint <-> FIR (either direction)
      const cmp = primaryComplaint || targetComplaint!;
      const fir = primaryFir || targetFir!;

      await updateComplaintTransfer(cmp.id, (c) => {
        const rest = (c.linkedFirsList || []).filter(
          (l) => l.firId !== fir.id && l.firNumber !== fir.firNumber
        );
        const entry: LinkedFIREntry = {
          id: `lnk-fir-${Date.now()}-c`,
          firId: fir.id,
          firNumber: fir.firNumber,
          cmsFirNumber: fir.cmsFirNumber,
          complainantName: `${fir.complainantName || ""}${fir.policeStation ? ` [${fir.policeStation}]` : ""}`,
          firDate: fir.firDate || fir.createdAt,
          linkType: firLinkType,
          reason,
          linkedAt: nowIso,
          linkedBy: officerName,
        };
        return {
          ...c,
          linkedFirsList: [entry, ...rest],
          updatedAt: nowIso,
        };
      });

      await updateFirTransfer(fir.id, (f) => {
        const rest = (f.linkedComplaintsList || []).filter(
          (l) => l.complaintId !== cmp.id && l.complaintNumber !== cmp.complaintNumber
        );
        const entry: LinkedComplaintEntry = {
          id: `lnk-cmp-${Date.now()}-f`,
          complaintId: cmp.id,
          complaintNumber: cmp.complaintNumber,
          complainantName: `${cmp.complainantName || ""}${cmp.policeStation ? ` [${cmp.policeStation}]` : ""}`,
          incidentDate: cmp.incidentDate || cmp.createdAt,
          linkType: cmpLinkType,
          reason,
          linkedAt: nowIso,
          linkedBy: officerName,
        };
        return {
          ...f,
          linkedComplaintsList: [entry, ...rest],
          timeline: [
            {
              id: `tl-${Date.now()}-lc`,
              date: `${dateStr} ${timeStr}`,
              title: `Linked to Complaint ${cmp.complaintNumber}`,
              description: `Linked with Complaint ${cmp.complaintNumber} (${cmp.policeStation || "Other PS"}) as ${cmpLinkType}.`,
              actor: officerName,
              stage: "FIELD_ENQUIRY",
            },
            ...(f.timeline || []),
          ],
          updatedAt: nowIso,
        };
      });

      return NextResponse.json({ ok: true });
    }

    // DELINK
    if (primaryComplaint && targetComplaint) {
      await updateComplaintTransfer(primaryComplaint.id, (c) => ({
        ...c,
        linkedComplaintsList: (c.linkedComplaintsList || []).filter(
          (l) => l.complaintId !== targetComplaint.id && l.complaintNumber !== targetComplaint.complaintNumber
        ),
        linkedComplaintNumber:
          c.linkedComplaintNumber === targetComplaint.complaintNumber ? undefined : c.linkedComplaintNumber,
        crossComplaintNumber:
          c.crossComplaintNumber === targetComplaint.complaintNumber ? undefined : c.crossComplaintNumber,
        updatedAt: nowIso,
      }));
      await updateComplaintTransfer(targetComplaint.id, (c) => ({
        ...c,
        linkedComplaintsList: (c.linkedComplaintsList || []).filter(
          (l) => l.complaintId !== primaryComplaint.id && l.complaintNumber !== primaryComplaint.complaintNumber
        ),
        linkedComplaintNumber:
          c.linkedComplaintNumber === primaryComplaint.complaintNumber ? undefined : c.linkedComplaintNumber,
        crossComplaintNumber:
          c.crossComplaintNumber === primaryComplaint.complaintNumber ? undefined : c.crossComplaintNumber,
        updatedAt: nowIso,
      }));
      return NextResponse.json({ ok: true });
    }

    if (primaryFir && targetFir) {
      await updateFirTransfer(primaryFir.id, (f) => {
        const nextList = (f.linkedFirsList || []).filter(
          (l) => l.firId !== targetFir.id && l.firNumber !== targetFir.firNumber
        );
        return {
          ...f,
          linkedFirsList: nextList,
          isDuplicate: nextList.some((l) => l.linkType === "DUPLICATE"),
          isCrossFir: nextList.some((l) => l.linkType === "CROSS"),
          updatedAt: nowIso,
        };
      });
      await updateFirTransfer(targetFir.id, (f) => {
        const nextList = (f.linkedFirsList || []).filter(
          (l) => l.firId !== primaryFir.id && l.firNumber !== primaryFir.firNumber
        );
        return {
          ...f,
          linkedFirsList: nextList,
          isDuplicate: nextList.some((l) => l.linkType === "DUPLICATE"),
          isCrossFir: nextList.some((l) => l.linkType === "CROSS"),
          updatedAt: nowIso,
        };
      });
      return NextResponse.json({ ok: true });
    }

    const cmp = primaryComplaint || targetComplaint!;
    const fir = primaryFir || targetFir!;
    await updateComplaintTransfer(cmp.id, (c) => ({
      ...c,
      linkedFirsList: (c.linkedFirsList || []).filter(
        (l) => l.firId !== fir.id && l.firNumber !== fir.firNumber
      ),
      updatedAt: nowIso,
    }));
    await updateFirTransfer(fir.id, (f) => ({
      ...f,
      linkedComplaintsList: (f.linkedComplaintsList || []).filter(
        (l) => l.complaintId !== cmp.id && l.complaintNumber !== cmp.complaintNumber
      ),
      updatedAt: nowIso,
    }));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/links/mutual] error:", err);
    return NextResponse.json({ error: "Failed to save mutual link." }, { status: 500 });
  }
}
