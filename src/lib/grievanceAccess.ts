import { isDeveloperAdmin } from "@/lib/developerAdmin";

const DEVELOPER_USERNAMES = new Set(
  String(process.env.DEVELOPER_USERNAMES || "developer")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

/**
 * Helpdesk / Grievance developer access.
 *
 * The legacy check only matched the `DEVELOPER` role and the "developer"
 * username, so the real Developer Admin (`cms_developer_admin` /
 * `SUPER_ADMIN`) was locked out of the full ticket list and of status changes.
 * `isDeveloperAdmin` now grants the same override as the rest of the app.
 */
export function isDeveloperUser(user: {
  id?: string;
  role?: string;
  username?: string;
  name?: string;
} | null | undefined): boolean {
  if (!user) return false;
  if (isDeveloperAdmin(user)) return true;
  const role = (user.role || "").trim().toUpperCase();
  const username = (user.username || "").trim().toLowerCase();
  const name = (user.name || "").trim().toLowerCase();
  const id = (user.id || "").trim().toLowerCase();
  return (
    role === "DEVELOPER" ||
    DEVELOPER_USERNAMES.has(username) ||
    name === "developer admin" ||
    id.includes("developer")
  );
}
