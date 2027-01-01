import { NextResponse } from "next/server";
import { z } from "zod";
import { sessionUser, sameOrigin } from "@/lib/serverSession";
import {
  readComplaintsCached,
  saveCrossPsComplaintUpdates,
  ComplaintAccessError,
} from "@/services/complaintRepository";
import {
  readFirRecordsCached,
  saveCrossPsFirUpdates,
  FirRepositoryAccessError,
} from "@/services/firRepository";
import { canViewComplaint } from "@/utils/complaintPermissions";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import { getTodayIsoIST, getTime24IST } from "@/lib/utils";
import type {
  ComplaintItem,
  FIRItem,
  LinkedComplaintEntry,
  LinkedFIREntry,
  FIRTimelineEvent,
} from "@/types";

export const runtime = "nodejs";

function toComplaintSummary(c: ComplaintItem) {
  return {
    id: c.id,
    complaintNumber: c.complaintNumber,
    complainantName: c.complainantName,
    complainantMobile: c.complainantMobile,
    policeStation: c.policeStation,
    district: c.district,
    incidentDate: c.incidentDate,
    createdAt: c.createdAt,
    status: c.status,
    workflowState: c.workflowState,
    subject: c.subject || c.complaintSubject || "",
    linkedComplaintNumber: c.linkedComplaintNumber,
    isCrossComplaint: c.isCrossComplaint,
    crossComplaintNumber: c.crossComplaintNumber,
    linkedComplaintsList: c.linkedComplaintsList || [],
    linkedFirsList: c.linkedFirsList || [],
  };
}

function toFirSummary(f: FIRItem) {
  return {
    id: f.id,
    firNumber: f.firNumber,
    cmsFirNumber: f.cmsFirNumber,
    complainantName: f.complainantName,
    policeStation: f.policeStation,
    district: f.district,
    firDate: f.firDate,
    createdAt: f.createdAt,
    actsAndSections: f.actsAndSections,
    status: f.status,
    isDuplicate: f.isDuplicate,
    isCrossFir: f.isCrossFir,
    linkedFirsList: f.linkedFirsList || [],
    linkedComplaintsList: f.linkedComplaintsList || [],
  };
}

export async function GET(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });

  try {
    const [complaints, firs] = await Promise.all([
      readComplaintsCached(),
      readFirRecordsCached(),
    ]);

    return NextResponse.json(
      {
        success: true,
        complaints: complaints.map(toComplaintSummary),
        firs: firs.map(toFirSummary),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "Failed to load cross-PS records" },
      { status: 503 }
    );
  }
}

const complaintLinkTypeSchema = z.enum(["RELATED", "CROSS", "DUPLICATE", "SAME_ACCUSED"]);
const firLinkTypeSchema = z.enum(["DUPLICATE", "CROSS", "CONNECTED"]);

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("LINK_COMPLAINT_TO_COMPLAINTS"),
    primaryComplaintId: z.string().min(1),
    targetComplaintIds: z.array(z.string().min(1)).min(1),
    linkType: complaintLinkTypeSchema,
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("LINK_COMPLAINT_TO_FIRS"),
    primaryComplaintId: z.string().min(1),
    targetFirIds: z.array(z.string().min(1)).min(1),
    linkType: complaintLinkTypeSchema,
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("LINK_FIR_TO_FIRS"),
    primaryFirId: z.string().min(1),
    targetFirIds: z.array(z.string().min(1)).min(1),
    linkType: firLinkTypeSchema,
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("LINK_FIR_TO_COMPLAINTS"),
    primaryFirId: z.string().min(1),
    targetComplaintIds: z.array(z.string().min(1)).min(1),
    linkType: firLinkTypeSchema,
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("DELINK_COMPLAINT_FROM_COMPLAINT"),
    primaryComplaintId: z.string().min(1),
    targetComplaintId: z.string().optional(),
    targetComplaintNumber: z.string().min(1),
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("DELINK_COMPLAINT_FROM_FIR"),
    complaintId: z.string().min(1),
    firId: z.string().optional(),
    firNumber: z.string().min(1),
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
  z.object({
    action: z.literal("DELINK_FIR_FROM_FIR"),
    primaryFirId: z.string().min(1),
    targetFirId: z.string().optional(),
    targetFirNumber: z.string().min(1),
    reason: z.string().min(1),
    officerName: z.string().min(1),
  }),
]);

function mapComplaintToFirLinkType(
  lt: "RELATED" | "CROSS" | "DUPLICATE" | "SAME_ACCUSED"
): "DUPLICATE" | "CROSS" | "CONNECTED" {
  if (lt === "DUPLICATE") return "DUPLICATE";
  if (lt === "CROSS") return "CROSS";
  return "CONNECTED";
}

function mapFirToComplaintLinkType(
  lt: "DUPLICATE" | "CROSS" | "CONNECTED"
): "RELATED" | "CROSS" | "DUPLICATE" | "SAME_ACCUSED" {
  if (lt === "DUPLICATE") return "DUPLICATE";
  if (lt === "CROSS") return "CROSS";
  return "RELATED";
}

export async function POST(req: Request) {
  const user = await sessionUser(req);
  if (!user) return NextResponse.json({ error: "Login required" }, { status: 401 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });

  try {
    const body = postSchema.parse(await req.json());
    const nowIso = new Date().toISOString();
    const nowDate = new Date();
    const dateStr = getTodayIsoIST(nowDate);
    const timeStr = getTime24IST(nowDate);

    if (body.action === "LINK_COMPLAINT_TO_COMPLAINTS") {
      const allComplaints = await readComplaintsCached();
      const primary = allComplaints.find(
        (c) => c.id === body.primaryComplaintId || c.complaintNumber === body.primaryComplaintId
      );
      if (!primary) return NextResponse.json({ error: "Primary complaint not found" }, { status: 404 });
      if (!canViewComplaint(user, primary).allowed) {
        throw new ComplaintAccessError("Primary complaint is outside your jurisdiction.");
      }

      const targets = body.targetComplaintIds
        .map((id) => allComplaints.find((c) => c.id === id || c.complaintNumber === id))
        .filter((c): c is ComplaintItem => Boolean(c && c.id !== primary.id));
      if (!targets.length) {
        return NextResponse.json({ error: "No valid target complaints selected" }, { status: 400 });
      }

      const idsToUpdate = [primary.id, ...targets.map((t) => t.id)];
      const updated = await saveCrossPsComplaintUpdates(idsToUpdate, (byId) => {
        const p = byId.get(primary.id) || primary;
        let pList = [...(p.linkedComplaintsList || [])];
        let pTimeline = [...(p.timeline || [])];

        const out: ComplaintItem[] = [];
        for (const tOrig of targets) {
          const t = byId.get(tOrig.id) || tOrig;
          pList = pList.filter((l) => l.complaintNumber !== t.complaintNumber && l.complaintId !== t.id);
          const pEntry: LinkedComplaintEntry = {
            id: `LNK-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            complaintId: t.id,
            complaintNumber: t.complaintNumber,
            complainantName: t.complainantName,
            incidentDate: t.incidentDate,
            policeStation: t.policeStation,
            district: t.district,
            linkType: body.linkType,
            reason: body.reason,
            linkedAt: nowIso,
            linkedBy: body.officerName,
          };
          pList.unshift(pEntry);
          pTimeline.unshift({
            id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            complaintId: p.id,
            title: `Cross-PS / Complaint Linked: ${t.complaintNumber} (${t.policeStation || "Other PS"})`,
            description: `Linked with ${t.complaintNumber} (${t.complainantName}${t.policeStation ? `, PS: ${t.policeStation}` : ""}). Type: ${body.linkType}. Reason: "${body.reason}". By: ${body.officerName}`,
            category: "STATUS_CHANGE",
            officerName: body.officerName,
            timestamp: nowIso,
          });

          const tList = (t.linkedComplaintsList || []).filter(
            (l) => l.complaintNumber !== p.complaintNumber && l.complaintId !== p.id
          );
          const tEntry: LinkedComplaintEntry = {
            id: `LNK-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            complaintId: p.id,
            complaintNumber: p.complaintNumber,
            complainantName: p.complainantName,
            incidentDate: p.incidentDate,
            policeStation: p.policeStation,
            district: p.district,
            linkType: body.linkType,
            reason: body.reason,
            linkedAt: nowIso,
            linkedBy: body.officerName,
          };
          out.push({
            ...t,
            linkedComplaintNumber: p.complaintNumber,
            isCrossComplaint: body.linkType === "CROSS" || t.isCrossComplaint,
            crossComplaintNumber: body.linkType === "CROSS" ? p.complaintNumber : t.crossComplaintNumber,
            linkedComplaintsList: [tEntry, ...tList],
            timeline: [
              {
                id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                complaintId: t.id,
                title: `Cross-PS / Complaint Linked: ${p.complaintNumber} (${p.policeStation || "Other PS"})`,
                description: `Linked with ${p.complaintNumber} (${p.complainantName}${p.policeStation ? `, PS: ${p.policeStation}` : ""}). Type: ${body.linkType}. Reason: "${body.reason}". By: ${body.officerName}`,
                category: "STATUS_CHANGE",
                officerName: body.officerName,
                timestamp: nowIso,
              },
              ...(t.timeline || []),
            ],
            updatedAt: nowIso,
          });
        }

        const lastTarget = targets[targets.length - 1];
        out.unshift({
          ...p,
          linkedComplaintNumber: lastTarget.complaintNumber,
          isCrossComplaint: body.linkType === "CROSS" || p.isCrossComplaint,
          crossComplaintNumber: body.linkType === "CROSS" ? lastTarget.complaintNumber : p.crossComplaintNumber,
          linkedComplaintsList: pList,
          timeline: pTimeline,
          updatedAt: nowIso,
        });
        return out;
      });

      return NextResponse.json({
        success: true,
        primary: updated.find((c) => c.id === primary.id) || primary,
        targets: updated.filter((c) => c.id !== primary.id),
      });
    }

    if (body.action === "LINK_COMPLAINT_TO_FIRS") {
      const [allComplaints, allFirs] = await Promise.all([
        readComplaintsCached(),
        readFirRecordsCached(),
      ]);
      const primary = allComplaints.find(
        (c) => c.id === body.primaryComplaintId || c.complaintNumber === body.primaryComplaintId
      );
      if (!primary) return NextResponse.json({ error: "Primary complaint not found" }, { status: 404 });
      if (!canViewComplaint(user, primary).allowed) {
        throw new ComplaintAccessError("Primary complaint is outside your jurisdiction.");
      }

      const targetFirs = body.targetFirIds
        .map((id) => allFirs.find((f) => f.id === id || f.firNumber === id))
        .filter((f): f is FIRItem => Boolean(f));
      if (!targetFirs.length) {
        return NextResponse.json({ error: "No valid target FIRs selected" }, { status: 400 });
      }

      const firLinkType = mapComplaintToFirLinkType(body.linkType);
      const updatedComplaints = await saveCrossPsComplaintUpdates([primary.id], (byId) => {
        const p = byId.get(primary.id) || primary;
        let list = [...(p.linkedFirsList || [])];
        let timeline = [...(p.timeline || [])];
        for (const fir of targetFirs) {
          list = list.filter((l) => l.firId !== fir.id && l.firNumber !== fir.firNumber);
          const entry: LinkedFIREntry = {
            id: `LNK-FIR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            firId: fir.id,
            firNumber: fir.firNumber,
            cmsFirNumber: fir.cmsFirNumber,
            complainantName: fir.complainantName,
            firDate: fir.firDate || fir.createdAt,
            policeStation: fir.policeStation,
            district: fir.district,
            linkType: firLinkType,
            reason: body.reason,
            linkedAt: nowIso,
            linkedBy: body.officerName,
          };
          list.unshift(entry);
          timeline.unshift({
            id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            complaintId: p.id,
            title: `Linked with FIR ${fir.cmsFirNumber || fir.firNumber} (${fir.policeStation || "Other PS"})`,
            description: `Linked with FIR ${fir.cmsFirNumber || fir.firNumber}${fir.policeStation ? ` (PS: ${fir.policeStation})` : ""}. Reason: "${body.reason}". By: ${body.officerName}`,
            category: "STATUS_CHANGE",
            officerName: body.officerName,
            timestamp: nowIso,
          });
        }
        return [{ ...p, linkedFirsList: list, timeline, updatedAt: nowIso }];
      });

      await saveCrossPsFirUpdates(
        targetFirs.map((f) => f.id),
        (byId) =>
          targetFirs.map((fOrig) => {
            const f = byId.get(fOrig.id) || fOrig;
            const cList = (f.linkedComplaintsList || []).filter(
              (l) => l.complaintId !== primary.id && l.complaintNumber !== primary.complaintNumber
            );
            const cEntry: LinkedComplaintEntry = {
              id: `lnk-cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              complaintId: primary.id,
              complaintNumber: primary.complaintNumber,
              complainantName: primary.complainantName,
              incidentDate: primary.incidentDate || primary.createdAt,
              policeStation: primary.policeStation,
              district: primary.district,
              linkType: body.linkType,
              reason: body.reason,
              linkedAt: nowIso,
              linkedBy: body.officerName,
            };
            const tl: FIRTimelineEvent = {
              id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              date: `${dateStr} ${timeStr}`,
              title: `Linked with Complaint ${primary.complaintNumber} (${primary.policeStation || "Other PS"})`,
              description: `Linked with Complaint ${primary.complaintNumber}${primary.policeStation ? ` (PS: ${primary.policeStation})` : ""}. Reason: ${body.reason}`,
              actor: body.officerName,
              stage: "FIELD_ENQUIRY",
            };
            return {
              ...f,
              linkedComplaintsList: [cEntry, ...cList],
              timeline: [tl, ...(f.timeline || [])],
            };
          }),
        user.id
      );

      return NextResponse.json({
        success: true,
        primary: updatedComplaints[0] || primary,
      });
    }

    if (body.action === "LINK_FIR_TO_FIRS") {
      const allFirs = await readFirRecordsCached();
      const primary = allFirs.find((f) => f.id === body.primaryFirId || f.firNumber === body.primaryFirId);
      if (!primary) return NextResponse.json({ error: "Primary FIR not found" }, { status: 404 });
      if (!isFirVisibleToUser(user, primary)) {
        throw new FirRepositoryAccessError("Primary FIR is outside your jurisdiction.");
      }

      const targets = body.targetFirIds
        .map((id) => allFirs.find((f) => f.id === id || f.firNumber === id))
        .filter((f): f is FIRItem => Boolean(f && f.id !== primary.id));
      if (!targets.length) {
        return NextResponse.json({ error: "No valid target FIRs selected" }, { status: 400 });
      }

      const isDuplicate = body.linkType === "DUPLICATE";
      const isCross = body.linkType === "CROSS";

      const updated = await saveCrossPsFirUpdates(
        [primary.id, ...targets.map((t) => t.id)],
        (byId) => {
          const p = byId.get(primary.id) || primary;
          let pList = [...(p.linkedFirsList || [])];
          let pTimeline = [...(p.timeline || [])];
          const out: FIRItem[] = [];

          for (const tOrig of targets) {
            const t = byId.get(tOrig.id) || tOrig;
            pList = pList.filter((l) => l.firId !== t.id && l.firNumber !== t.firNumber);
            pList.unshift({
              id: `lnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              firId: t.id,
              firNumber: t.firNumber,
              cmsFirNumber: t.cmsFirNumber,
              complainantName: t.complainantName,
              firDate: t.firDate,
              policeStation: t.policeStation,
              district: t.district,
              linkType: body.linkType,
              reason: body.reason,
              linkedAt: nowIso,
              linkedBy: body.officerName,
            });
            pTimeline.unshift({
              id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              date: `${dateStr} ${timeStr}`,
              title: `FIR Linked (${body.linkType}) — ${t.firNumber}`,
              description: `Linked with FIR #${t.firNumber}${t.policeStation ? ` (PS: ${t.policeStation})` : ""}. Reason: ${body.reason}`,
              actor: body.officerName,
              stage: "FIELD_ENQUIRY",
            });

            const tList = (t.linkedFirsList || []).filter(
              (l) => l.firId !== p.id && l.firNumber !== p.firNumber
            );
            const tEntry: LinkedFIREntry = {
              id: `lnk-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              firId: p.id,
              firNumber: p.firNumber,
              cmsFirNumber: p.cmsFirNumber,
              complainantName: p.complainantName,
              firDate: p.firDate,
              policeStation: p.policeStation,
              district: p.district,
              linkType: body.linkType,
              reason: body.reason,
              linkedAt: nowIso,
              linkedBy: body.officerName,
            };
            out.push({
              ...t,
              linkedFirsList: [tEntry, ...tList],
              isDuplicate: isDuplicate ? true : t.isDuplicate,
              isCrossFir: isCross ? true : t.isCrossFir,
              timeline: [
                {
                  id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                  date: `${dateStr} ${timeStr}`,
                  title: `FIR Linked (${body.linkType}) — ${p.firNumber}`,
                  description: `Linked with FIR #${p.firNumber}${p.policeStation ? ` (PS: ${p.policeStation})` : ""}. Reason: ${body.reason}`,
                  actor: body.officerName,
                  stage: "FIELD_ENQUIRY",
                },
                ...(t.timeline || []),
              ],
            });
          }

          out.unshift({
            ...p,
            linkedFirsList: pList,
            isCrossFir: isCross ? true : p.isCrossFir,
            timeline: pTimeline,
          });
          return out;
        },
        user.id
      );

      return NextResponse.json({
        success: true,
        primary: updated.find((f) => f.id === primary.id) || primary,
        targets: updated.filter((f) => f.id !== primary.id),
      });
    }

    if (body.action === "LINK_FIR_TO_COMPLAINTS") {
      const [allFirs, allComplaints] = await Promise.all([
        readFirRecordsCached(),
        readComplaintsCached(),
      ]);
      const primary = allFirs.find((f) => f.id === body.primaryFirId || f.firNumber === body.primaryFirId);
      if (!primary) return NextResponse.json({ error: "Primary FIR not found" }, { status: 404 });
      if (!isFirVisibleToUser(user, primary)) {
        throw new FirRepositoryAccessError("Primary FIR is outside your jurisdiction.");
      }

      const targets = body.targetComplaintIds
        .map((id) => allComplaints.find((c) => c.id === id || c.complaintNumber === id))
        .filter((c): c is ComplaintItem => Boolean(c));
      if (!targets.length) {
        return NextResponse.json({ error: "No valid target complaints selected" }, { status: 400 });
      }

      const cmpLinkType = mapFirToComplaintLinkType(body.linkType);
      const updatedFirs = await saveCrossPsFirUpdates(
        [primary.id],
        (byId) => {
          const p = byId.get(primary.id) || primary;
          let list = [...(p.linkedComplaintsList || [])];
          let timeline = [...(p.timeline || [])];
          for (const cmp of targets) {
            list = list.filter((l) => l.complaintId !== cmp.id && l.complaintNumber !== cmp.complaintNumber);
            list.unshift({
              id: `lnk-cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              complaintId: cmp.id,
              complaintNumber: cmp.complaintNumber,
              complainantName: cmp.complainantName,
              incidentDate: cmp.incidentDate || cmp.createdAt,
              policeStation: cmp.policeStation,
              district: cmp.district,
              linkType: cmpLinkType,
              reason: body.reason,
              linkedAt: nowIso,
              linkedBy: body.officerName,
            });
            timeline.unshift({
              id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              date: `${dateStr} ${timeStr}`,
              title: `Linked with Complaint ${cmp.complaintNumber} (${cmp.policeStation || "Other PS"})`,
              description: `Linked with Complaint ${cmp.complaintNumber}${cmp.policeStation ? ` (PS: ${cmp.policeStation})` : ""}. Reason: ${body.reason}`,
              actor: body.officerName,
              stage: "FIELD_ENQUIRY",
            });
          }
          return [{ ...p, linkedComplaintsList: list, timeline }];
        },
        user.id
      );

      await saveCrossPsComplaintUpdates(
        targets.map((c) => c.id),
        (byId) =>
          targets.map((cOrig) => {
            const c = byId.get(cOrig.id) || cOrig;
            const fList = (c.linkedFirsList || []).filter(
              (l) => l.firId !== primary.id && l.firNumber !== primary.firNumber
            );
            const fEntry: LinkedFIREntry = {
              id: `LNK-FIR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              firId: primary.id,
              firNumber: primary.firNumber,
              cmsFirNumber: primary.cmsFirNumber,
              complainantName: primary.complainantName,
              firDate: primary.firDate || primary.createdAt,
              policeStation: primary.policeStation,
              district: primary.district,
              linkType: body.linkType,
              reason: body.reason,
              linkedAt: nowIso,
              linkedBy: body.officerName,
            };
            return {
              ...c,
              linkedFirsList: [fEntry, ...fList],
              timeline: [
                {
                  id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                  complaintId: c.id,
                  title: `Linked with FIR ${primary.cmsFirNumber || primary.firNumber} (${primary.policeStation || "Other PS"})`,
                  description: `Linked with FIR ${primary.cmsFirNumber || primary.firNumber}${primary.policeStation ? ` (PS: ${primary.policeStation})` : ""}. Reason: "${body.reason}". By: ${body.officerName}`,
                  category: "STATUS_CHANGE",
                  officerName: body.officerName,
                  timestamp: nowIso,
                },
                ...(c.timeline || []),
              ],
              updatedAt: nowIso,
            };
          })
      );

      return NextResponse.json({
        success: true,
        primary: updatedFirs[0] || primary,
      });
    }

    if (body.action === "DELINK_COMPLAINT_FROM_COMPLAINT") {
      const allComplaints = await readComplaintsCached();
      const primary = allComplaints.find(
        (c) => c.id === body.primaryComplaintId || c.complaintNumber === body.primaryComplaintId
      );
      if (!primary) return NextResponse.json({ error: "Primary complaint not found" }, { status: 404 });
      if (!canViewComplaint(user, primary).allowed) {
        throw new ComplaintAccessError("Primary complaint is outside your jurisdiction.");
      }

      const target = allComplaints.find(
        (c) =>
          (body.targetComplaintId && c.id === body.targetComplaintId) ||
          c.complaintNumber === body.targetComplaintNumber
      );

      const ids = target && target.id !== primary.id ? [primary.id, target.id] : [primary.id];
      const updated = await saveCrossPsComplaintUpdates(ids, (byId) => {
        const out: ComplaintItem[] = [];
        const p = byId.get(primary.id) || primary;
        const pList = (p.linkedComplaintsList || []).filter(
          (l) => l.complaintNumber !== body.targetComplaintNumber && l.complaintId !== body.targetComplaintId
        );
        out.push({
          ...p,
          linkedComplaintsList: pList,
          linkedComplaintNumber: pList[0]?.complaintNumber,
          isCrossComplaint: pList.some((l) => l.linkType === "CROSS"),
          crossComplaintNumber: pList.find((l) => l.linkType === "CROSS")?.complaintNumber,
          timeline: [
            {
              id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              complaintId: p.id,
              title: `Delinked from ${body.targetComplaintNumber}`,
              description: `Delinked from ${body.targetComplaintNumber}. Reason: "${body.reason}". By: ${body.officerName}`,
              category: "STATUS_CHANGE",
              officerName: body.officerName,
              timestamp: nowIso,
            },
            ...(p.timeline || []),
          ],
          updatedAt: nowIso,
        });

        if (target && target.id !== primary.id) {
          const t = byId.get(target.id) || target;
          const tList = (t.linkedComplaintsList || []).filter(
            (l) => l.complaintNumber !== p.complaintNumber && l.complaintId !== p.id
          );
          out.push({
            ...t,
            linkedComplaintsList: tList,
            linkedComplaintNumber: tList[0]?.complaintNumber,
            isCrossComplaint: tList.some((l) => l.linkType === "CROSS"),
            crossComplaintNumber: tList.find((l) => l.linkType === "CROSS")?.complaintNumber,
            timeline: [
              {
                id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                complaintId: t.id,
                title: `Delinked from ${p.complaintNumber}`,
                description: `Delinked from ${p.complaintNumber}. Reason: "${body.reason}". By: ${body.officerName}`,
                category: "STATUS_CHANGE",
                officerName: body.officerName,
                timestamp: nowIso,
              },
              ...(t.timeline || []),
            ],
            updatedAt: nowIso,
          });
        }
        return out;
      });

      return NextResponse.json({
        success: true,
        primary: updated.find((c) => c.id === primary.id) || primary,
      });
    }

    if (body.action === "DELINK_COMPLAINT_FROM_FIR") {
      const [allComplaints, allFirs] = await Promise.all([
        readComplaintsCached(),
        readFirRecordsCached(),
      ]);
      const complaint = allComplaints.find(
        (c) => c.id === body.complaintId || c.complaintNumber === body.complaintId
      );
      const fir = allFirs.find(
        (f) => (body.firId && f.id === body.firId) || f.firNumber === body.firNumber || f.cmsFirNumber === body.firNumber
      );

      const canAccessPrimary =
        (complaint && canViewComplaint(user, complaint).allowed) ||
        (fir && isFirVisibleToUser(user, fir));
      if (!canAccessPrimary) {
        throw new ComplaintAccessError("Record is outside your jurisdiction.");
      }

      const updatedComplaints = complaint
        ? await saveCrossPsComplaintUpdates([complaint.id], (byId) => {
            const c = byId.get(complaint.id) || complaint;
            const list = (c.linkedFirsList || []).filter(
              (l) => l.firId !== body.firId && l.firNumber !== body.firNumber && l.cmsFirNumber !== body.firNumber
            );
            return [
              {
                ...c,
                linkedFirsList: list,
                timeline: [
                  {
                    id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                    complaintId: c.id,
                    title: `Delinked from FIR ${body.firNumber}`,
                    description: `Delinked from FIR ${body.firNumber}. Reason: "${body.reason}". By: ${body.officerName}`,
                    category: "STATUS_CHANGE",
                    officerName: body.officerName,
                    timestamp: nowIso,
                  },
                  ...(c.timeline || []),
                ],
                updatedAt: nowIso,
              },
            ];
          })
        : [];

      const updatedFirs = fir
        ? await saveCrossPsFirUpdates(
            [fir.id],
            (byId) => {
              const f = byId.get(fir.id) || fir;
              const list = (f.linkedComplaintsList || []).filter(
                (l) =>
                  l.complaintId !== complaint?.id &&
                  l.complaintNumber !== complaint?.complaintNumber &&
                  l.complaintId !== body.complaintId &&
                  l.complaintNumber !== body.complaintId
              );
              return [
                {
                  ...f,
                  linkedComplaintsList: list,
                  timeline: [
                    {
                      id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                      date: `${dateStr} ${timeStr}`,
                      title: `Delinked from Complaint ${complaint?.complaintNumber || body.complaintId}`,
                      description: `Delinked from Complaint ${complaint?.complaintNumber || body.complaintId}. Reason: ${body.reason}`,
                      actor: body.officerName,
                      stage: "FIELD_ENQUIRY",
                    },
                    ...(f.timeline || []),
                  ],
                },
              ];
            },
            user.id
          )
        : [];

      return NextResponse.json({
        success: true,
        complaint: updatedComplaints[0] || complaint,
        fir: updatedFirs[0] || fir,
      });
    }

    if (body.action === "DELINK_FIR_FROM_FIR") {
      const allFirs = await readFirRecordsCached();
      const primary = allFirs.find((f) => f.id === body.primaryFirId || f.firNumber === body.primaryFirId);
      if (!primary) return NextResponse.json({ error: "Primary FIR not found" }, { status: 404 });
      if (!isFirVisibleToUser(user, primary)) {
        throw new FirRepositoryAccessError("Primary FIR is outside your jurisdiction.");
      }

      const target = allFirs.find(
        (f) => (body.targetFirId && f.id === body.targetFirId) || f.firNumber === body.targetFirNumber
      );

      const ids = target && target.id !== primary.id ? [primary.id, target.id] : [primary.id];
      const updated = await saveCrossPsFirUpdates(
        ids,
        (byId) => {
          const out: FIRItem[] = [];
          const p = byId.get(primary.id) || primary;
          const pList = (p.linkedFirsList || []).filter(
            (l) => l.firId !== body.targetFirId && l.firNumber !== body.targetFirNumber
          );
          out.push({
            ...p,
            linkedFirsList: pList,
            isCrossFir: pList.some((l) => l.linkType === "CROSS"),
            timeline: [
              {
                id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                date: `${dateStr} ${timeStr}`,
                title: `Delinked from FIR ${body.targetFirNumber}`,
                description: `Delinked from FIR #${body.targetFirNumber}. Reason: ${body.reason}`,
                actor: body.officerName,
                stage: "FIELD_ENQUIRY",
              },
              ...(p.timeline || []),
            ],
          });

          if (target && target.id !== primary.id) {
            const t = byId.get(target.id) || target;
            const tList = (t.linkedFirsList || []).filter(
              (l) => l.firId !== p.id && l.firNumber !== p.firNumber
            );
            out.push({
              ...t,
              linkedFirsList: tList,
              isCrossFir: tList.some((l) => l.linkType === "CROSS"),
              isDuplicate: tList.some((l) => l.linkType === "DUPLICATE") ? true : false,
              timeline: [
                {
                  id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
                  date: `${dateStr} ${timeStr}`,
                  title: `Delinked from FIR ${p.firNumber}`,
                  description: `Delinked from FIR #${p.firNumber}. Reason: ${body.reason}`,
                  actor: body.officerName,
                  stage: "FIELD_ENQUIRY",
                },
                ...(t.timeline || []),
              ],
            });
          }
          return out;
        },
        user.id
      );

      return NextResponse.json({
        success: true,
        primary: updated.find((f) => f.id === primary.id) || primary,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (e) {
    const status =
      e instanceof z.ZodError || e instanceof SyntaxError
        ? 400
        : e instanceof ComplaintAccessError || e instanceof FirRepositoryAccessError
        ? 403
        : 503;
    return NextResponse.json(
      {
        success: false,
        error:
          e instanceof z.ZodError
            ? e.issues.map((i) => i.message).join(" ")
            : e instanceof Error
            ? e.message
            : "Cross-PS linking failed",
      },
      { status }
    );
  }
}
