import { stationMatches } from "@/lib/firIntegrity";
import { isMhcOrMmRole } from "@/lib/officerRoles";
import type { CyberRequest } from "@/types/cyberRequest";

export const CYBER_UNIT_ID = "HAR-PNP-CYBER";
export const CYBER_UNIT_NAME = "PS Cyber Crime Panipat";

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

/** Cyber cell staff: the district cyber unit (or a SUPER_ADMIN acting for it). */
export function isCyberUnitUser(user: Viewer): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN") return true;
  return user.unitId === CYBER_UNIT_ID || /cyber/.test(norm(user.stationName));
}

export function canHandleCyberRequests(user: Viewer): boolean {
  return Boolean(user && isCyberUnitUser(user));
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

export function cyberStatusLabel(status: string): string {
  switch (status) {
    case "SENT": return "Pending with Cyber Cell";
    case "ACKNOWLEDGED": return "Seen by Cyber Cell";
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
