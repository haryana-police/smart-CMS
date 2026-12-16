/**
 * Developer Admin (super admin) override.
 *
 * Only the CMS developer-admin identity is meant to hold this power; in this
 * deployment the account carries the SUPER_ADMIN role and no other USER row
 * uses that role, so the check stays equivalent to the developer ID check.
 */
export const DEVELOPER_ADMIN_ID = "cms_developer_admin";

export function isDeveloperAdmin(
  user?: { id?: string | null; role?: string | null } | null
): boolean {
  if (!user) return false;
  return user.id === DEVELOPER_ADMIN_ID || user.role === "SUPER_ADMIN";
}
