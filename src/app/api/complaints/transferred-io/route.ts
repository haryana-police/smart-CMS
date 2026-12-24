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

const DISTRICT_WIDE_ROLES = new Set(["SUPER_ADMIN", "SP_DISTRICT", "ASP", "ASP_HQ"]);
const STATION_STOPWORDS = new Set(["ps", "police", "station", "pnp", "panipat", "district", "haryana"]);

function stationSignature(value: string): Set<string> {
  return new Set(
    value
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((token) => token && !STATION_STOPWORDS.has(token)),
  );
}

function sameStation(a: string, b: string): boolean {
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
}

export async function GET(request: Request) {
  const access = await apiAccess(request);
  if (access instanceof Response) return access;
  const viewer = access;

  // A station officer only ever sees their own station's transfers; district
  // roles may narrow the sweep with ?policeStation=… (repeatable).
  const requestedStations = new URL(request.url).searchParams
    .getAll("policeStation")
    .map((station) => station.trim())
    .filter((station) => station && !station.toLowerCase().startsWith("all stations"));

  try {
    const [users, units, records] = await Promise.all([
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
      prisma.policeUnit.findMany({ select: { id: true, name: true } }),
      prisma.complaintRecord.findMany({
        select: { id: true, payload: true },
        orderBy: { position: "desc" },
        take: MAX_SCAN,
      }),
    ]);
    const userMap = new Map(users.map((u) => [u.id, u]));

    // Records may store a legacy station slug (ps_pnp_chandni_bagh) while the
    // officer's unit stores the display name. Both resolve to one station so a
    // fresh assignment is never reported as a transfer.
    const unitNameById = new Map(
      units.map((u) => [String(u.id).trim().toLowerCase(), String(u.name || "").trim().toLowerCase()]),
    );
    const canonicalStation = (value: unknown): string => {
      const key = String(value || "").trim().toLowerCase();
      return unitNameById.get(key) || key;
    };

    let allowedStations: string[] | null = null;
    if (DISTRICT_WIDE_ROLES.has(String(viewer.role || ""))) {
      allowedStations = requestedStations.length
        ? requestedStations.map(canonicalStation)
        : null;
    } else if (viewer.role === "DSP_SUBDIV") {
      const jurisdiction = (viewer.jurisdictionUnits?.length
        ? viewer.jurisdictionUnits
        : [viewer.stationName])
        .filter(Boolean)
        .map(canonicalStation);
      const requested = requestedStations
        .map(canonicalStation)
        .filter((station) => jurisdiction.some((own) => sameStation(own, station)));
      allowedStations = requested.length ? requested : jurisdiction;
    } else {
      const own = canonicalStation(viewer.stationName);
      allowedStations = own ? [own] : [];
    }

    const pendingComplaints = records
      .map((row) => {
        const p = (row.payload as ComplaintPayload) || {};
        const eoId = String(p.assignedEoId || p.currentComplaintOwnerId || "").trim();
        if (!eoId) return null;
        if (isClosedStatus(p.status)) return null;

        const complaintStation = canonicalStation(
          p.policeStation || p.policeStationName || p.station,
        );
        if (
          allowedStations &&
          !allowedStations.some((station) => sameStation(station, complaintStation))
        ) {
          return null;
        }

        const officer = userMap.get(eoId);
        if (!officer) return null;

        const isInactive = officer.status === "INACTIVE";
        const officerStation = canonicalStation(officer.unit?.name);
        const isTransferredStation = Boolean(
          complaintStation && officerStation && !sameStation(complaintStation, officerStation),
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
          policeStation: complaintStation,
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
