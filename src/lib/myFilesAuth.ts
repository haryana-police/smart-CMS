import { normalizeOfficerRole } from "@/lib/officerRoles";

/**
 * Strictly controls access to the private "My Files" feature.
 * Only Investigating Officers (ENQUIRY_OFFICER) and Developer Admin (SUPER_ADMIN)
 * may see or access My Files. SHO, DSP, ASP, SP, MHC, MM, and all other roles
 * must see zero trace of this feature.
 */
export function canUseMyFiles(user?: { role?: string | null } | null): boolean {
  if (!user?.role) return false;
  const raw = String(user.role).trim().toUpperCase();
  if (raw === "SUPER_ADMIN") return true;
  return normalizeOfficerRole(user.role) === "ENQUIRY_OFFICER";
}

export function isMyFilesAdmin(user?: { role?: string | null } | null): boolean {
  return String(user?.role || "").trim().toUpperCase() === "SUPER_ADMIN";
}
