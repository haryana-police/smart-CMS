import { stationMatches } from "@/lib/firIntegrity";
import { isMhcOrMmRole } from "@/lib/officerRoles";
import type { CyberRequest, ItCellItemType, RequestCellType } from "@/types/cyberRequest";

export const CYBER_UNIT_ID = "HAR-PNP-CYBER";
export const CYBER_UNIT_NAME = "PS Cyber Crime Panipat";
export const IT_UNIT_NAME = "District IT Cell";

export const IT_CELL_ITEM_OPTIONS: ReadonlyArray<{ id: ItCellItemType; label: string; short: string }> = [
  { id: "PENDRIVE", label: "Pendrive (USB Flash Drive)", short: "Pendrive" },
  { id: "HARD_DISK", label: "External Hard Disk (HDD)", short: "Hard Disk" },
  { id: "SSD", label: "External SSD", short: "SSD" },
  { id: "MEMORY_CARD", label: "Memory Card / SD Card", short: "Memory Card" },
  { id: "OTHER", label: "Other IT Storage / Hardware", short: "Other IT Item" },
];

export function requestCellTypeOf(request?: Pick<CyberRequest, "cellType"> | null): RequestCellType {
  return request?.cellType === "IT_CELL" ? "IT_CELL" : "CYBER_CELL";
}

export function requestCellLabel(cellType?: RequestCellType): string {
  return cellType === "IT_CELL" ? "IT Cell" : "Cyber Cell";
}

export function itItemLabel(itemType?: string, short = false): string {
  const match = IT_CELL_ITEM_OPTIONS.find((item) => item.id === itemType);
  if (!match) return itemType || "IT Item";
  return short ? match.short : match.label;
}

type Viewer = {
  id?: string;
  name?: string;
  role?: string;
  rank?: string;
  pno?: string;
  stationName?: string;
  district?: string;
  unitId?: string;
} | null;

const norm = (value?: string) => (value || "").trim().toLowerCase();

/** Cyber/IT cell staff: the district cyber/IT unit (or a SUPER_ADMIN acting for it). */
export function isCyberUnitUser(user: Viewer): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return user.unitId === CYBER_UNIT_ID || /cyber|\bit\s*cell\b/.test(norm(user.stationName));
}

export function isAspOfficer(user: Viewer): boolean {
  if (!user) return false;
  const role = String(user.role || "").toUpperCase();
  const rank = norm((user as { rank?: string }).rank);
  return role === "ASP" || role === "ASP_HQ" || (role === "DSP_SUBDIV" && /\basp\b/.test(rank));
}

export function isSpOfficer(user: Viewer): boolean {
  return Boolean(user && String(user.role || "").toUpperCase() === "SP_DISTRICT");
}

/** True when the officer may handle/reply/close a forwarded IT/Cyber request:
 *  - SUPER_ADMIN
 *  - District Cyber/IT Cell staff
 *  - District ASP (regular districts like Panipat)
 *  - District SP (Test District or supervisory oversight)
 */
export function canHandleCyberRequests(user: Viewer): boolean {
  return Boolean(user && (isCyberUnitUser(user) || isAspOfficer(user) || isSpOfficer(user)));
}

/** Station SHO may review and forward (or return/reject) their station's PENDING_SHO requests. */
export function canShoForwardCyberRequest(
  user: Viewer,
  request: Pick<CyberRequest, "policeStation" | "district">
): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return user.role === "SHO" && stationMatches(user.stationName, user.district, request.policeStation, request.district);
}

/** Who may open the request: IO (own cases), station staff (own station), district officers. */
export function canViewCyberRequest(user: Viewer, request: Pick<CyberRequest, "requestedById" | "requestedBy" | "policeStation" | "district">): boolean {
  if (!user) return false;
  const role = user.role || "";
  if (role === "SUPER_ADMIN") return true;
  if (isCyberUnitUser(user)) {
    return !norm(user.district) || norm(user.district) === norm(request.district);
  }
  if (["SP_DISTRICT", "DSP_SUBDIV", "ASP_HQ", "ASP"].includes(role)) {
    return norm(user.district) === norm(request.district);
  }
  if (role === "SHO" || isMhcOrMmRole(role)) {
    return stationMatches(user.stationName, user.district, request.policeStation, request.district);
  }
  return Boolean(request.requestedById && request.requestedById === user.id) ||
    Boolean(request.requestedBy && request.requestedBy === user.name);
}

export function cyberStatusLabel(status: string, cellType?: RequestCellType): string {
  const cell = requestCellLabel(cellType);
  switch (status) {
    case "PENDING_SHO":
      return "Pending SHO Review";
    case "FORWARDED_TO_SUPERVISOR":
      return `Forwarded to ASP / SP (${cell})`;
    case "SENT": return `Pending with ${cell}`;
    case "ACKNOWLEDGED": return `Seen by ${cell}`;
    case "REPLIED": return "Reply received";
    case "CLOSED": return "Closed";
    case "REJECTED": return "Rejected";
    default: return status || "Unknown";
  }
}

export function cyberStatusTone(status: string): string {
  switch (status) {
    case "SENT": return "bg-amber-50 text-amber-700 border-amber-200";
    case "ACKNOWLEDGED": return "bg-blue-50 text-blue-700 border-blue-200";
    case "REPLIED": return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "CLOSED": return "bg-slate-100 text-slate-600 border-slate-200";
    case "REJECTED": return "bg-red-50 text-red-700 border-red-200";
    default: return "bg-slate-100 text-slate-600 border-slate-200";
  }
}
