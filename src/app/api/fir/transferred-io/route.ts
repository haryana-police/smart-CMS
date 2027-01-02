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

export async function GET(request: Request) {
  try {
    const access = await apiAccess(request);
    if (access instanceof Response) return access;
    const viewer = access;

    const requestedStations = new URL(request.url).searchParams
      .getAll("policeStation")
      .map((station) => station.trim().toLowerCase())
      .filter((station) => station && !station.startsWith("all stations"));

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

    // Some records store the station as a legacy slug (ps_pnp_chandni_bagh) while
    // the officer unit and the register store the display name. Both spellings are
    // resolved to the same station so a fresh assignment is never reported as a
    // transfer.
    const units = await prisma.policeUnit.findMany({
      select: { id: true, name: true },
    });
    const unitNameById = new Map(
      units.map((u) => [String(u.id).trim().toLowerCase(), String(u.name || "").trim().toLowerCase()]),
    );
    const unitDisplayById = new Map(
      units.map((u) => [String(u.id).trim().toLowerCase(), String(u.name || "").trim()]),
    );

    const STATION_STOPWORDS = new Set(["ps", "police", "station", "pnp", "panipat", "district", "haryana"]);
    const stationSignature = (value: string): Set<string> =>
      new Set(
        value
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((token) => token && !STATION_STOPWORDS.has(token)),
      );

    const sameStation = (a: string, b: string): boolean => {
      if (!a || !b) return false;
      if (a === b) return true;
      const left = stationSignature(a);
      const right = stationSignature(b);
      if (!left.size || !right.size) return false;
      const [small, big] = left.size <= right.size ? [left, right] : [right, left];
      for (const token of small) {
        if (!big.has(token)) return false;
      }
      return true;
    };

    const canonicalStation = (value: unknown): string => {
      const key = String(value || "").trim().toLowerCase();
      return unitNameById.get(key) || key;
    };
    const displayStation = (value: unknown): string => {
      const raw = String(value || "");
      const key = raw.trim().toLowerCase();
      const byId = unitDisplayById.get(key);
      if (byId) return byId;
      // Legacy slugs (ps_pnp_chandni_bagh) are shown as the station's real name.
      const match = units.find((unit) => sameStation(String(unit.name || ""), raw));
      return match?.name ? String(match.name) : raw;
    };
    // A transfer is only proven when the officer's unit is a *different police
    // station*. District/HQ/blank units do not mean the officer left the station —
    // treating them as transfers produced false alerts for freshly assigned IOs.
    const isPoliceStation = (name: string) => /(?:^|\s)ps(?:\s|$)|police station/i.test(name);

    // A station-level officer may only see the transfers of their own station: the
    // alert belongs to the SHO whose IO moved, not to every SHO in the district.
    const districtWideRoles = new Set(["SUPER_ADMIN", "SP_DISTRICT", "ASP", "ASP_HQ"]);
    let allowedStations: string[] | null = null;
    if (districtWideRoles.has(viewer.role)) {
      allowedStations =
        requestedStations.length
          ? Array.from(new Set(requestedStations.map(canonicalStation)))
          : null;
    } else if (viewer.role === "DSP_SUBDIV") {
      const jurisdiction = (
        viewer.jurisdictionUnits?.length ? viewer.jurisdictionUnits : [viewer.stationName]
      )
        .filter(Boolean)
        .map((name) => canonicalStation(name));
      const requested = Array.from(new Set(requestedStations.map(canonicalStation)));
      allowedStations = requested.length
        ? requested.filter((station) => jurisdiction.some((candidate) => sameStation(candidate, station)))
        : jurisdiction;
    } else {
      const own = canonicalStation(viewer.stationName);
      allowedStations = own ? [own] : [];
    }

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
        const firStation = canonicalStation(f.policeStation || p.policeStation);
        if (allowedStations && !allowedStations.some((station) => sameStation(station, firStation))) {
          return false;
        }
        const ioId = assignedIoId(p);
        if (!ioId) return false;
        const officer = userMap.get(ioId);
        if (!officer) return false;
        if (officer.status === "INACTIVE") return true;
        const officerStation = canonicalStation(officer.unit?.name);
        if (!firStation || !officerStation || sameStation(firStation, officerStation)) return false;
        return isPoliceStation(firStation) && isPoliceStation(officerStation);
      })
      .map((f) => {
        const p = (f.payload as FirPayload) || {};
        const officer = userMap.get(assignedIoId(p)) || null;
        return {
          id: f.id,
          firNumber: f.registrationNumber
            ? `${f.registrationNumber}/${f.registrationYear || ""}`
            : String(p.firNumber || f.id),
          policeStation: displayStation(f.policeStation || p.policeStation),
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
  // Replacing a transferred IO is still an IO assignment (PPR 22.48/22.49): SHO only.
  if (user.role !== "SHO" && user.id !== "usr_sho_1") {
    return NextResponse.json(
      { error: "Only the SHO can reassign a transferred Investigating Officer." },
      { status: 403 }
    );
  }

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
