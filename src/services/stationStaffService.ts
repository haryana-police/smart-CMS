import type { UserSession } from "@/types";
import { StationStaffMember, StaffRoleCategory } from "@/types/stationStaff";

/**
 * Station staff roster cache.
 *
 * HRMS is the single source of truth: the sync writes one roster document per
 * police station into PostgreSQL (`importedJsonDocument` → `station-roster/<key>.json`)
 * and this service mirrors that document. Nothing is ever pushed back to HRMS.
 *
 * localStorage only caches the last pulled roster so the screen can paint before
 * the API answers; every load replaces the station's HRMS rows with the fresh
 * PostgreSQL payload, so the CMS always shows exactly the staff HRMS holds.
 */

const STORAGE_KEY = "haryana_police_cms_station_staff_v6";
const LOCAL_EXTRAS_KEY = `${STORAGE_KEY}:local-extras`;
const HRMS_MEMBER_ID_PREFIX = "hrms-staff-";

export type StationRosterSource = "live" | "none";

function stationKey(value: string): string {
  return String(value || "").toLowerCase().replace(/^(police station|ps)\s*/, "").trim();
}

function isAllStations(value: string | undefined | null): boolean {
  const v = String(value || "").trim().toLowerCase();
  return v === "all" || v.startsWith("all stations");
}

/**
 * Rows issued by the HRMS sync (`hrms-staff-<upc>`). They are a read-only mirror:
 * role, rank, duty and contact details come from HRMS and are refreshed on every
 * load, so they must not be edited or deleted from the CMS side.
 */
export function isHrmsStaffMember(member: Pick<StationStaffMember, "id"> | null | undefined): boolean {
  return Boolean(member && typeof member.id === "string" && member.id.startsWith(HRMS_MEMBER_ID_PREFIX));
}

// HRMS exports must use the StaffRoleCategory codes the roster UI filters by;
// older roster documents used out-of-union codes (CONSTABLE_GENERAL, ERV_RIDER,
// MALKHANA_MM) that matched no category chip.
function normalizeStaffCategory(member: StationStaffMember): StationStaffMember {
  const duty = (member.assignedDuty || "").trim().toUpperCase();
  switch (member.category as string) {
    case "CONSTABLE_GENERAL":
      return { ...member, category: "GENERAL" };
    case "MALKHANA_MM":
      return { ...member, category: "MM" };
    case "ERV_RIDER":
      return { ...member, category: duty.includes("RIDER") ? "RIDER" : "ERV" };
    default:
      return member;
  }
}

function canManage(actor?: UserSession, station?: string): boolean {
  return (
    !!actor &&
    (actor.role === "SUPER_ADMIN" ||
      (["SHO", "SP_DISTRICT", "DSP_SUBDIV"].includes(actor.role) &&
        !!station &&
        stationKey(actor.stationName) === stationKey(station)))
  );
}

function readRoster(): StationStaffMember[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StationStaffMember[]) : [];
  } catch {
    return [];
  }
}

function writeRoster(members: StationStaffMember[]): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(members));
  } catch {
    // Storage full/blocked: the in-memory list still renders for this view.
  }
}

// Locally added staff for a station that HRMS also publishes. They are parked
// while the HRMS roster is authoritative (so the CMS count always matches HRMS)
// and restored only for stations that have no HRMS roster document at all.
function readLocalExtras(): Record<string, StationStaffMember[]> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(LOCAL_EXTRAS_KEY) || "{}") as Record<string, StationStaffMember[]>;
  } catch {
    return {};
  }
}

function writeLocalExtras(key: string, members: StationStaffMember[]): void {
  const map = readLocalExtras();
  map[key] = members;
  try {
    localStorage.setItem(LOCAL_EXTRAS_KEY, JSON.stringify(map));
  } catch {
    // Non-fatal: the parked copy is a convenience, not the source of truth.
  }
}

export interface StationRosterUnitMeta {
  id?: string;
  name: string;
  code: string;
  type: string;
  district: string;
  range: string;
  parentName?: string;
  rosterCount?: number;
}

type RosterPayload = {
  members: StationStaffMember[];
  synced: boolean;
  source: StationRosterSource;
  unitMeta?: StationRosterUnitMeta | null;
};

async function fetchRoster(station?: string): Promise<RosterPayload> {
  const url = station
    ? `/api/station-profile/roster?station=${encodeURIComponent(station)}`
    : "/api/station-profile/roster";
  const response = await fetch(url, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Roster request failed (${response.status})`);
  const data = await response.json();
  return {
    members: Array.isArray(data.members) ? (data.members as StationStaffMember[]) : [],
    synced: Boolean(data.synced),
    source: data.source === "live" ? "live" : "none",
    unitMeta: (data.unitMeta as StationRosterUnitMeta | null) ?? null,
  };
}

export const stationStaffService = {
  getStaffMembers: (): StationStaffMember[] => readRoster(),

  getStaffForStation: (station: string): StationStaffMember[] =>
    isAllStations(station)
      ? readRoster()
      : readRoster().filter((member) => stationKey(member.stationName) === stationKey(station)),

  getStaffByCategory: (category: StaffRoleCategory | "ALL"): StationStaffMember[] => {
    const list = readRoster();
    return category === "ALL" ? list : list.filter((item) => item.category === category);
  },

  /**
   * Replace this station's HRMS-sourced rows with the roster pulled from
   * PostgreSQL. The visible list becomes exactly the HRMS list — same people,
   * same roles, same count — and locally added rows are parked aside.
   */
  syncHrmsRoster(station: string, members: StationStaffMember[], synced: boolean): StationStaffMember[] {
    if (typeof window === "undefined") return [];
    if (isAllStations(station)) {
      if (!synced) return [];
      const seenPnos = new Set<string>();
      const incoming = members
        .map((member) =>
          normalizeStaffCategory({
            ...member,
            id: isHrmsStaffMember(member)
              ? member.id
              : `${HRMS_MEMBER_ID_PREFIX}${(member.pno || "").trim() || member.id}`,
          })
        )
        .filter((member) => {
          const pno = (member.pno || "").trim().toUpperCase();
          if (!pno || seenPnos.has(pno)) return false;
          seenPnos.add(pno);
          return true;
        });
      writeRoster(incoming);
      return incoming;
    }
    const key = stationKey(station);
    const roster = readRoster();
    const isForStation = (member: StationStaffMember) => stationKey(member.stationName) === key;

    if (!synced) {
      // No roster document in PostgreSQL for this station: HRMS-sourced rows must
      // not linger in the cache. Only locally added staff (and previously parked
      // extras) stay visible.
      const parked = readLocalExtras()[key] || [];
      const keptLocal = roster.filter((member) => !isForStation(member) || !isHrmsStaffMember(member));
      const existing = new Set(
        keptLocal.filter(isForStation).map((member) => (member.pno || "").trim().toUpperCase())
      );
      const restored = parked.filter(
        (member) => !existing.has((member.pno || "").trim().toUpperCase())
      );
      const next = [...keptLocal, ...restored];
      writeRoster(next);
      return next.filter(isForStation);
    }

    const seenPnos = new Set<string>();
    const incoming = members
      .filter(isForStation)
      .map((member) =>
        normalizeStaffCategory({
          ...member,
          id: isHrmsStaffMember(member)
            ? member.id
            : `${HRMS_MEMBER_ID_PREFIX}${(member.pno || "").trim() || member.id}`,
          stationName: station,
        })
      )
      .filter((member) => {
        const pno = (member.pno || "").trim().toUpperCase();
        if (!pno || seenPnos.has(pno)) return false;
        seenPnos.add(pno);
        return true;
      });

    const localExtras = roster.filter((m) => isForStation(m) && !isHrmsStaffMember(m));
    if (localExtras.length) writeLocalExtras(key, localExtras);

    const next = [...roster.filter((m) => !isForStation(m)), ...incoming];
    writeRoster(next);
    return next.filter(isForStation);
  },

  /** Pull a station roster from PostgreSQL and mirror it locally. */
  async loadStationRoster(station: string): Promise<{ members: StationStaffMember[]; synced: boolean; source: StationRosterSource; unitMeta: StationRosterUnitMeta | null }> {
    const payload = await fetchRoster(station);
    const members = stationStaffService.syncHrmsRoster(station, payload.members, payload.synced);
    return { members, synced: payload.synced, source: payload.source, unitMeta: payload.unitMeta ?? null };
  },

  saveStaffMember: (
    member: Omit<StationStaffMember, "id"> & { id?: string },
    actor?: UserSession
  ): StationStaffMember => {
    if (member.id && isHrmsStaffMember({ id: member.id })) {
      throw new Error("This staff member is synced from HRMS and is read-only in CMS. Update the record in HRMS, then run the sync.");
    }
    if (!canManage(actor, member.stationName)) throw new Error("Only an authorized station supervisor may edit the roster.");
    const all = readRoster();
    if (member.id && !canManage(actor, all.find((s) => s.id === member.id)?.stationName)) {
      throw new Error("Staff member belongs to another station.");
    }
    if (all.some((s) => s.id !== member.id && s.pno.trim().toLowerCase() === member.pno.trim().toLowerCase())) {
      throw new Error("This UPC already exists in the roster.");
    }
    if (member.id) {
      const updated = all.map((item) => (item.id === member.id ? ({ ...member, id: member.id } as StationStaffMember) : item));
      writeRoster(updated);
      return member as StationStaffMember;
    }
    const newStaff: StationStaffMember = {
      ...member,
      id: `staff-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    };
    writeRoster([newStaff, ...all]);
    return newStaff;
  },

  deleteStaffMember: (id: string, actor?: UserSession): boolean => {
    if (isHrmsStaffMember({ id })) {
      throw new Error("This staff member is synced from HRMS and cannot be removed here. HRMS is the source of truth.");
    }
    const all = readRoster();
    if (!canManage(actor, all.find((s) => s.id === id)?.stationName)) {
      throw new Error("Only an authorized station supervisor may remove this staff member.");
    }
    writeRoster(all.filter((item) => item.id !== id));
    return true;
  },

  /** Drop the cached roster (Super Admin). The next load re-pulls PostgreSQL. */
  clearStationRoster: (actor?: UserSession): void => {
    if (!actor || actor.role !== "SUPER_ADMIN") throw new Error("Only Super Admin may clear the station roster cache.");
    writeRoster([]);
    if (typeof window !== "undefined") localStorage.removeItem(LOCAL_EXTRAS_KEY);
  },
};

export default stationStaffService;
