import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const CLOSED_FIR_STATUSES = new Set([
  "CLOSED",
  "DISPOSED",
  "CHARGESHEETED",
  "FINAL_REPORT",
  "CANCELLED",
  "TRANSFERRED",
]);

export async function GET() {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        fullName: true,
        rank: true,
        pno: true,
        status: true,
        unit: { select: { name: true, code: true } },
      },
    });
    const userMap = new Map(users.map((u) => [u.id, u]));

    const firs = await prisma.firRecord.findMany({
      select: {
        id: true,
        registrationNumber: true,
        registrationYear: true,
        policeStation: true,
        status: true,
        payload: true,
      },
      orderBy: { position: "desc" },
      take: 500,
    });

    const pendingFirs = firs
      .filter((f) => {
        const st = String(f.status || "").toUpperCase();
        if (CLOSED_FIR_STATUSES.has(st)) return false;
        const p = (f.payload as Record<string, unknown>) || {};
        const ioId = String(p.investigatingOfficerId || p.ioId || p.assignedIoId || "");
        if (!ioId) return false;
        const officer = userMap.get(ioId);
        if (!officer) return false;
        if (officer.status === "INACTIVE") return true;
        const firStation = String(f.policeStation || "").trim().toLowerCase();
        const officerStation = String(officer.unit?.name || "").trim().toLowerCase();
        return Boolean(firStation && officerStation && firStation !== officerStation);
      })
      .map((f) => {
        const p = (f.payload as Record<string, unknown>) || {};
        const ioId = String(p.investigatingOfficerId || p.ioId || p.assignedIoId || "");
        const officer = userMap.get(ioId) || null;
        return {
          id: f.id,
          firNumber: f.registrationNumber
            ? `${f.registrationNumber}/${f.registrationYear || ""}`
            : f.id,
          policeStation: f.policeStation || "",
          status: f.status || "PENDING",
          reason:
            officer?.status === "INACTIVE"
              ? "Retired / Inactive"
              : "Transferred to another station",
          transferredOfficer: officer
            ? { id: officer.id, name: officer.fullName, rank: officer.rank, pno: officer.pno }
            : null,
        };
      });

    return NextResponse.json({ pendingFirs });
  } catch (error) {
    console.error("[fir transferred-io GET]", error);
    return NextResponse.json(
      { error: "Failed to load transferred IO pending FIRs." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const firIds: string[] = Array.isArray(body?.firIds) ? body.firIds : [];
    const newEoId: string = String(body?.newEoId || "").trim();

    if (firIds.length === 0 || !newEoId) {
      return NextResponse.json(
        { error: "firIds and newEoId are required." },
        { status: 400 }
      );
    }

    const newOfficer = await prisma.user.findUnique({
      where: { id: newEoId },
      select: { id: true, fullName: true, rank: true, pno: true, status: true },
    });

    if (!newOfficer || newOfficer.status === "INACTIVE") {
      return NextResponse.json(
        { error: "Selected officer is not active." },
        { status: 400 }
      );
    }

    const existing = await prisma.firRecord.findMany({
      where: { id: { in: firIds } },
      select: { id: true, payload: true },
    });

    await prisma.$transaction(
      existing.map((fir) => {
        const p = (fir.payload as Record<string, unknown>) || {};
        return prisma.firRecord.update({
          where: { id: fir.id },
          data: {
            payload: {
              ...p,
              investigatingOfficerId: newOfficer.id,
              investigatingOfficerName: `${newOfficer.rank} ${newOfficer.fullName}`.trim(),
              ioId: newOfficer.id,
              ioName: newOfficer.fullName,
              ioPno: newOfficer.pno,
            },
          },
        });
      })
    );

    return NextResponse.json({
      reassignedCount: existing.length,
      newEoId: newOfficer.id,
      newEoName: newOfficer.fullName,
    });
  } catch (error) {
    console.error("[fir transferred-io POST]", error);
    return NextResponse.json(
      { error: "Failed to bulk reassign FIRs." },
      { status: 500 }
    );
  }
}
