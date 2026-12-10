import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiAccess } from "@/lib/apiSecurity";

const CLOSED_FIR_STATUSES = new Set([
  "CHARGESHEET_FILED",
  "CLOSED",
  "CLOSURE_REPORT_FILED",
  "CANCELLED",
  "UNTRACED",
  "DISPOSED",
  "QUASHED",
]);

const MAX_SCAN = 1500;

type FirPayload = Record<string, unknown>;

function assignedIoId(payload: FirPayload): string {
  return String(
    payload.assignedIoId || payload.investigatingOfficerId || payload.ioId || "",
  ).trim();
}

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
      take: MAX_SCAN,
    });

    const pendingFirs = firs
      .filter((f) => {
        const p = (f.payload as FirPayload) || {};
        // The reporting columns are GENERATED from payload on the migrated
        // schema, but fall back to the payload itself so the sweep also works on
        // databases restored without those columns.
        const st = String(f.status || p.status || "").toUpperCase();
        if (CLOSED_FIR_STATUSES.has(st)) return false;
        const ioId = assignedIoId(p);
        if (!ioId) return false;
        const officer = userMap.get(ioId);
        if (!officer) return false;
        if (officer.status === "INACTIVE") return true;
        const firStation = String(f.policeStation || p.policeStation || "").trim().toLowerCase();
        const officerStation = String(officer.unit?.name || "").trim().toLowerCase();
        return Boolean(firStation && officerStation && firStation !== officerStation);
      })
      .map((f) => {
        const p = (f.payload as FirPayload) || {};
        const officer = userMap.get(assignedIoId(p)) || null;
        return {
          id: f.id,
          firNumber: f.registrationNumber
            ? `${f.registrationNumber}/${f.registrationYear || ""}`
            : String(p.firNumber || f.id),
          policeStation: String(f.policeStation || p.policeStation || ""),
          status: String(f.status || p.status || "PENDING"),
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
  const user = await apiAccess(request);
  if (user instanceof Response) return user;

  try {
    const body = await request.json();
    const firIds: string[] = Array.isArray(body?.firIds) ? body.firIds.map(String) : [];
    const newEoId: string = String(body?.newEoId || "").trim();

    if (firIds.length === 0 || !newEoId) {
      return NextResponse.json(
        { error: "firIds and newEoId are required." },
        { status: 400 }
      );
    }

    const newOfficer = await prisma.user.findUnique({
      where: { id: newEoId },
      select: { id: true, fullName: true, rank: true, pno: true, beltNumber: true, mobileNumber: true, status: true },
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

    const nowIso = new Date().toISOString();
    const officerName = `${newOfficer.rank || "IO"} ${newOfficer.fullName}`.trim();

    await prisma.$transaction(
      existing.map((fir) => {
        const p = (fir.payload as FirPayload) || {};
        const previousName = String(p.assignedIoName || p.investigatingOfficerName || "previous IO");
        const auditTrail = Array.isArray(p.auditTrail) ? (p.auditTrail as Record<string, unknown>[]) : [];

        const auditEntry = {
          id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          firId: fir.id,
          timestamp: nowIso,
          action: "IO_REASSIGNED",
          officerName: user.name,
          role: user.role,
          details: `IO reassigned from ${previousName} to ${officerName} by ${user.name} (${user.role}) after transfer.`,
        };

        const nextPayload = JSON.parse(
          JSON.stringify({
            ...p,
            // The register, profile and transferred-IO detector all read the
            // assignedIo* keys, so both the old shorthand (ioId/ioName) and the
            // assigned* fields are written together.
            assignedIoId: newOfficer.id,
            assignedIoPno: newOfficer.pno,
            assignedIoName: newOfficer.fullName,
            assignedIoRank: newOfficer.rank,
            assignedIoBeltNumber: newOfficer.beltNumber || newOfficer.pno,
            assignedIoPhone: newOfficer.mobileNumber || null,
            assignedAt: nowIso,
            assignedDirections: null,
            investigatingOfficerId: newOfficer.id,
            investigatingOfficerName: officerName,
            ioId: newOfficer.id,
            ioName: newOfficer.fullName,
            ioPno: newOfficer.pno,
            auditTrail: [...auditTrail, auditEntry],
          }),
        );

        return prisma.firRecord.update({
          where: { id: fir.id },
          data: { payload: nextPayload },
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
