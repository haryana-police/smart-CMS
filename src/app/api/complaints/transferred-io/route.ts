import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const CLOSED_STATUSES = [
  "CLOSED",
  "DISPOSED",
  "REJECTED",
  "TRANSFERRED",
  "CONVERTED_TO_FIR",
];

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const stationUnitId = searchParams.get("unitId")?.trim() || "";

    const pending = await prisma.complaint.findMany({
      where: {
        assignedEoId: { not: null },
        status: { notIn: CLOSED_STATUSES },
        ...(stationUnitId ? { policeStationId: stationUnitId } : {}),
      },
      select: {
        id: true,
        complaintNumber: true,
        subject: true,
        status: true,
        policeStationId: true,
        assignedEoId: true,
        createdAt: true,
        assignedEo: {
          select: {
            id: true,
            fullName: true,
            rank: true,
            pno: true,
            status: true,
            unitId: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const pendingComplaints = pending
      .filter((c) => {
        if (!c.assignedEo) return false;
        const isInactive = c.assignedEo.status === "INACTIVE";
        const isTransferredStation =
          Boolean(c.policeStationId) &&
          Boolean(c.assignedEo.unitId) &&
          c.assignedEo.unitId !== c.policeStationId;
        return isInactive || isTransferredStation;
      })
      .map((c) => ({
        id: c.id,
        complaintNumber: c.complaintNumber,
        subject: c.subject,
        status: c.status,
        assignedEoId: c.assignedEoId,
        createdAt: c.createdAt,
        reason:
          c.assignedEo?.status === "INACTIVE"
            ? "Retired / Inactive"
            : "Transferred to another station",
        transferredOfficer: c.assignedEo
          ? {
              id: c.assignedEo.id,
              name: c.assignedEo.fullName,
              rank: c.assignedEo.rank,
              pno: c.assignedEo.pno,
            }
          : null,
      }));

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
  try {
    const body = await request.json();
    const complaintIds: string[] = Array.isArray(body?.complaintIds) ? body.complaintIds : [];
    const newEoId: string = String(body?.newEoId || "").trim();
    const reassignedById: string | null = body?.reassignedById ? String(body.reassignedById) : null;

    if (complaintIds.length === 0 || !newEoId) {
      return NextResponse.json(
        { error: "complaintIds and newEoId are required." },
        { status: 400 }
      );
    }

    const newOfficer = await prisma.user.findUnique({
      where: { id: newEoId },
      select: { id: true, fullName: true, status: true },
    });

    if (!newOfficer || newOfficer.status === "INACTIVE") {
      return NextResponse.json(
        { error: "Selected officer is not active." },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.complaint.updateMany({
        where: { id: { in: complaintIds } },
        data: { assignedEoId: newEoId },
      });

      if (reassignedById) {
        await tx.complaintAssignmentHistory.createMany({
          data: complaintIds.map((complaintId) => ({
            complaintId,
            assignedToId: newEoId,
            assignedById: reassignedById,
            reason: "IO Transferred / Retired — Reassigned by SHO",
          })),
        });
      }
    });

    return NextResponse.json({
      reassignedCount: complaintIds.length,
      newEoId,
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
