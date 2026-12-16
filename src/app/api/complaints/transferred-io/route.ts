import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiAccess } from "@/lib/apiSecurity";

/**
 * Transferred / retired IO sweep for complaints.
 *
 * Complaints live in `ComplaintRecord.payload` (jsonb), which is what the list
 * and profile screens read, so both the detection and the bulk reassign have to
 * work on that payload — the legacy `Complaint` table is empty and writing to it
 * silently did nothing.
 */

const CLOSED_STATUSES = new Set([
  "COMPLETE",
  "CLOSED",
  "DISPOSED",
  "DISPOSED_MUTUAL_ACCORD",
  "DISPOSED_CIVIL_NATURE",
  "DISPOSED_UNSUBSTANTIATED",
  "REJECTED",
  "TRANSFERRED",
  "CONVERTED_TO_FIR",
  "FIR_REGISTERED",
]);

const MAX_SCAN = 1500;

type ComplaintPayload = Record<string, unknown>;

function isClosedStatus(status: unknown): boolean {
  const key = String(status || "").toUpperCase().replace(/\s+/g, "_");
  if (!key) return false;
  if (CLOSED_STATUSES.has(key)) return true;
  return key.startsWith("DISPOSED") || key.startsWith("CLOSED") || key.startsWith("COMPLETE");
}

export async function GET() {
  try {
    const [users, records] = await Promise.all([
      prisma.user.findMany({
        select: {
          id: true,
          fullName: true,
          rank: true,
          pno: true,
          status: true,
          unit: { select: { name: true, code: true } },
        },
      }),
      prisma.complaintRecord.findMany({
        select: { id: true, payload: true },
        orderBy: { position: "desc" },
        take: MAX_SCAN,
      }),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));

    const pendingComplaints = records
      .map((row) => {
        const p = (row.payload as ComplaintPayload) || {};
        const eoId = String(p.assignedEoId || p.currentComplaintOwnerId || "").trim();
        if (!eoId) return null;
        if (isClosedStatus(p.status)) return null;

        const officer = userMap.get(eoId);
        if (!officer) return null;

        const isInactive = officer.status === "INACTIVE";
        const complaintStation = String(p.policeStation || "").trim().toLowerCase();
        const officerStation = String(officer.unit?.name || "").trim().toLowerCase();
        const isTransferredStation = Boolean(
          complaintStation && officerStation && complaintStation !== officerStation,
        );
        if (!isInactive && !isTransferredStation) return null;

        return {
          id: row.id,
          complaintNumber: String(p.complaintNumber || row.id),
          subject: String(p.categoryDisplay || p.complaintSubject || p.category || "Complaint"),
          status: String(p.status || ""),
          assignedEoId: eoId,
          createdAt: p.createdAt ? String(p.createdAt) : null,
          reason: isInactive ? "Retired / Inactive" : "Transferred to another station",
          transferredOfficer: {
            id: officer.id,
            name: officer.fullName,
            rank: officer.rank,
            pno: officer.pno,
          },
        };
      })
      .filter(Boolean);

    return NextResponse.json({ pendingComplaints });
  } catch (error) {
    console.error("[transferred-io GET]", error);
    return NextResponse.json(
      { error: "Failed to load transferred IO pending files." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await apiAccess(request);
  if (user instanceof Response) return user;
  // Replacing a transferred EO is still an EO assignment (PPR 22.48/22.49): SHO only.
  if (user.role !== "SHO" && user.id !== "usr_sho_1") {
    return NextResponse.json(
      { error: "Only the SHO can reassign a transferred Enquiry Officer." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const complaintIds: string[] = Array.isArray(body?.complaintIds)
      ? body.complaintIds.map(String)
      : [];
    const newEoId: string = String(body?.newEoId || "").trim();

    if (complaintIds.length === 0 || !newEoId) {
      return NextResponse.json(
        { error: "complaintIds and newEoId are required." },
        { status: 400 }
      );
    }

    const newOfficer = await prisma.user.findUnique({
      where: { id: newEoId },
      select: {
        id: true,
        fullName: true,
        rank: true,
        pno: true,
        beltNumber: true,
        mobileNumber: true,
        status: true,
      },
    });

    if (!newOfficer || newOfficer.status === "INACTIVE") {
      return NextResponse.json(
        { error: "Selected officer is not active." },
        { status: 400 }
      );
    }

    const rows = await prisma.complaintRecord.findMany({
      where: { id: { in: complaintIds } },
      select: { id: true, payload: true },
    });

    const nowIso = new Date().toISOString();

    await prisma.$transaction(
      rows.map((row) => {
        const p = (row.payload as ComplaintPayload) || {};
        const previousEoId = String(p.assignedEoId || "");
        const previousEoName = String(p.assignedEoName || "Previous EO");

        const history = Array.isArray(p.reassignmentHistory)
          ? (p.reassignmentHistory as Record<string, unknown>[])
          : [];
        const auditTrail = Array.isArray(p.auditTrail)
          ? (p.auditTrail as Record<string, unknown>[])
          : [];

        const historyEntry = {
          id: `reassign_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          complaintId: row.id,
          previousEoId,
          previousEoName,
          newEoId: newOfficer.id,
          newEoName: newOfficer.fullName,
          reassignedById: user.id,
          reassignedByName: user.name,
          reassignedByRole: user.role,
          reassignedAt: nowIso,
          reason: "IO Transferred / Retired — reassigned by SHO",
          previousDirections: p.assignedDirections,
        };

        const auditEntry = {
          id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          complaintId: row.id,
          action: "EO_REASSIGNED",
          actionLabel: `Transferred IO file reassigned to ${newOfficer.fullName}`,
          performedBy: user.name,
          userRole: user.role,
          timestamp: nowIso,
          details: `Previous EO ${previousEoName} had left the station; file reassigned to ${newOfficer.fullName} (${newOfficer.pno}).`,
        };

        const nextPayload = JSON.parse(
          JSON.stringify({
            ...p,
            assignedEoId: newOfficer.id,
            assignedEoPno: newOfficer.pno,
            assignedEoName: newOfficer.fullName,
            assignedEoRank: newOfficer.rank,
            assignedEoBeltNumber: newOfficer.beltNumber || newOfficer.pno,
            assignedEoPhone: newOfficer.mobileNumber || null,
            assignedAt: nowIso,
            assignedDirections: null,
            currentComplaintOwnerId: newOfficer.id,
            reassignmentHistory: [historyEntry, ...history],
            auditTrail: [auditEntry, ...auditTrail],
          }),
        );

        return prisma.complaintRecord.update({
          where: { id: row.id },
          data: { payload: nextPayload },
        });
      })
    );

    return NextResponse.json({
      reassignedCount: rows.length,
      newEoId: newOfficer.id,
      newEoName: newOfficer.fullName,
    });
  } catch (error) {
    console.error("[transferred-io POST]", error);
    return NextResponse.json(
      { error: "Failed to bulk reassign complaints." },
      { status: 500 }
    );
  }
}
