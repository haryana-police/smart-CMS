import type { FIRItem } from "@/types";

export type ZeroFirDisplayStatus =
  | "PENDING"
  | "TRANSFERRED"
  | "RECEIVED"
  | "CONVERTED_TO_REGULAR";

export const ZERO_FIR_STATUS_OPTIONS: Array<{
  value: ZeroFirDisplayStatus;
  label: string;
  badgeClass: string;
}> = [
  {
    value: "PENDING",
    label: "Pending",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
  },
  {
    value: "TRANSFERRED",
    label: "Transferred to Other PS",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-300",
  },
  {
    value: "RECEIVED",
    label: "Received from Other PS",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-300",
  },
  {
    value: "CONVERTED_TO_REGULAR",
    label: "Converted to Regular FIR",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-300",
  },
];

export function isZeroFirRecord(fir?: Partial<FIRItem> | null): boolean {
  if (!fir) return false;
  if (fir.isZeroFir === true) return true;
  const num = String(fir.firNumber || "").trim().toUpperCase();
  return num.startsWith("ZERO-FIR-") || num.startsWith("ZERO FIR");
}

function norm(value?: string): string {
  return String(value || "").trim().toLowerCase();
}

/**
 * Determines how a Zero FIR should be classified for a given viewer station.
 * - If converted to a regular FIR -> CONVERTED_TO_REGULAR
 * - If transferred:
 *   - To the viewer's own station (intra-state) -> RECEIVED
 *   - Out from the viewer's station (or any other station) -> TRANSFERRED
 * - Otherwise -> PENDING
 */
export function zeroFirStatusForStation(
  fir: Partial<FIRItem>,
  viewerStation?: string,
  viewerDistrict?: string
): ZeroFirDisplayStatus {
  if (fir.convertedRegularFirNumber || fir.zeroFirStatus === "CONVERTED_TO_REGULAR") {
    return "CONVERTED_TO_REGULAR";
  }

  const targetPs = norm(fir.zeroFirTargetPs || fir.actionTakenData?.transferredPs);
  const targetDist = norm(fir.zeroFirTargetDistrict || fir.actionTakenData?.transferredDistrict);
  const hasTransferTarget = Boolean(targetPs || fir.zeroFirStatus === "TRANSFERRED" || fir.zeroFirStatus === "RECEIVED");

  if (hasTransferTarget) {
    if (
      fir.zeroFirTransferType !== "OUT_OF_STATE" &&
      viewerStation &&
      targetPs === norm(viewerStation) &&
      (!viewerDistrict || !targetDist || targetDist === norm(viewerDistrict))
    ) {
      return "RECEIVED";
    }
    if (fir.zeroFirStatus === "RECEIVED" && !viewerStation) {
      return "RECEIVED";
    }
    return "TRANSFERRED";
  }

  return "PENDING";
}

/**
 * Generates the next separate Zero FIR number for a station & year:
 * e.g. ZERO-FIR-001/2026, ZERO-FIR-002/2026
 */
export function nextZeroFirNumber(
  existing: Array<Partial<FIRItem>>,
  stationName: string,
  year: number = new Date().getFullYear()
): string {
  const targetStation = norm(stationName);
  let maxSeq = 0;

  for (const fir of existing) {
    if (!isZeroFirRecord(fir)) continue;
    const origStation = norm(fir.zeroFirSourcePs || fir.policeStation);
    if (targetStation && origStation && origStation !== targetStation) continue;

    const match = String(fir.firNumber || "").match(/ZERO[\s-]*FIR[\s-]*(\d+)\s*\/\s*(\d{4})/i);
    if (!match) continue;
    const seq = Number.parseInt(match[1], 10);
    const recYear = Number.parseInt(match[2], 10);
    if (recYear === year && Number.isFinite(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(3, "0");
  return `ZERO-FIR-${nextSeq}/${year}`;
}

export function formatZeroFirStatusBadge(status: ZeroFirDisplayStatus) {
  return (
    ZERO_FIR_STATUS_OPTIONS.find((opt) => opt.value === status) ||
    ZERO_FIR_STATUS_OPTIONS[0]
  );
}
