// Server-side bell notifications for the Cyber Cell Requests module.
// The browser bell already shows complaint EO-assignment notifications
// (localStorage) and FIR final-report notifications; cyber requests share their
// own store so both the cyber unit and the requesting IO see the event on any
// device.
import { readRuntimeJson, writeRuntimeJson } from "@/lib/runtimeJsonStore";
import { isAspOfficer, isCyberUnitUser, isSpOfficer } from "@/lib/cyberRequests";

export const CYBER_NOTIFICATION_STORE = "prisma/cyber-notifications-store.json";

export type CyberNotificationAudience = "CYBER_UNIT" | "REQUESTER" | "SHO" | "SUPERVISOR";

export interface CyberNotification {
  id: string;
  requestId: string;
  requestNumber: string;
  /** CYBER_UNIT: every cyber cell officer of the request's district. */
  audience: CyberNotificationAudience;
  /** REQUESTER: the IO who raised the request. */
  policeStation?: string;
  recipientUserId?: string;
  district: string;
  title: string;
  message: string;
  createdAt: string;
  readBy: string[];
}

type Store = { notifications: CyberNotification[] };

/** Keep the newest entries only; the bell reads the latest 50. */
const MAX_NOTIFICATIONS = 500;

const norm = (value?: string) => (value || "").trim().toLowerCase();

export async function readCyberNotificationStore(): Promise<Store> {
  try {
    const data = await readRuntimeJson<Store>(CYBER_NOTIFICATION_STORE);
    return data && Array.isArray(data.notifications) ? data : { notifications: [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { notifications: [] };
    throw error;
  }
}

export async function pushCyberNotification(entry: {
  requestId: string;
  requestNumber: string;
  audience: CyberNotificationAudience;
  /** Required for REQUESTER notifications. */
  recipientUserId?: string;
  policeStation?: string;
  district?: string;
  title: string;
  message: string;
}): Promise<void> {
  const store = await readCyberNotificationStore();
  store.notifications.unshift({
    id: `cyn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    requestId: entry.requestId,
    requestNumber: entry.requestNumber,
    audience: entry.audience,
    recipientUserId: entry.recipientUserId,
    policeStation: entry.policeStation,
    district: entry.district || "",
    title: entry.title,
    message: entry.message,
    createdAt: new Date().toISOString(),
    readBy: [],
  });
  store.notifications = store.notifications.slice(0, MAX_NOTIFICATIONS);
  await writeRuntimeJson(CYBER_NOTIFICATION_STORE, store);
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

/** Same rules as the requests table: cyber unit sees the district's requests,
 *  the IO sees the replies/rejections on their own requests. */
export function visibleCyberNotifications(user: Viewer, rows: CyberNotification[]): CyberNotification[] {
  if (!user) return [];
  const cyberUser = isCyberUnitUser(user);
  const district = norm(user.district);
  return rows
    .filter((row) => {
      if (row.audience === "REQUESTER") return Boolean(row.recipientUserId && row.recipientUserId === user.id);
      if (row.audience === "SHO") {
        if (user.role === "SUPER_ADMIN") return true;
        return (
          user.role === "SHO" &&
          (!norm(row.policeStation) || norm(user.stationName) === norm(row.policeStation)) &&
          (!district || !norm(row.district) || district === norm(row.district))
        );
      }
      if (row.audience === "SUPERVISOR") {
        if (user.role === "SUPER_ADMIN") return true;
        return (
          (isAspOfficer(user) || isSpOfficer(user)) &&
          (!district || !norm(row.district) || district === norm(row.district))
        );
      }
      if (!cyberUser) return false;
      // A cyber officer without a district scope sees every district's requests.
      return !district || !norm(row.district) || district === norm(row.district);
    })
    .slice(0, 50);
}

export async function markCyberNotificationsRead(user: Viewer, ids?: string[]): Promise<number> {
  const store = await readCyberNotificationStore();
  const userId = user?.id;
  if (!userId) return 0;
  const visible = new Set(visibleCyberNotifications(user, store.notifications).map((row) => row.id));
  const wanted = ids?.length ? new Set(ids.map(String)) : null;
  let changed = 0;
  for (const row of store.notifications) {
    if (!visible.has(row.id)) continue;
    if (wanted && !wanted.has(row.id)) continue;
    if (row.readBy.includes(userId)) continue;
    row.readBy = [...row.readBy, userId];
    changed += 1;
  }
  if (changed) await writeRuntimeJson(CYBER_NOTIFICATION_STORE, store);
  return changed;
}
