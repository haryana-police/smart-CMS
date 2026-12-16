"use client";

import { useState, useEffect, useCallback } from "react";

const SUPERVISORY_ROLES = new Set(["DSP_SUBDIV", "SP_DISTRICT", "SUPER_ADMIN", "ASP"]);
const STORAGE_KEY = "cms_supervisory_station";
const ALL_STATIONS = "All Stations (Panipat)";

/** Read the saved selection; older builds stored a single station string. */
export function readSupervisoryStations(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    if (raw.trim().startsWith("[")) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
    }
    return [raw];
  } catch {
    return [];
  }
}

export function writeSupervisoryStations(stations: string[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stations));
  window.dispatchEvent(new CustomEvent("cms:station-changed", { detail: stations }));
}

export function isAllStationsSelection(stations: string[]) {
  return stations.length === 0 || stations.includes(ALL_STATIONS);
}

export function useSupervisoryStation() {
  const [supervisoryStations, setSupervisoryStations] = useState<string[]>([]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSupervisoryStations(readSupervisoryStations());
    const onStationChanged = (e: Event) => {
      const detail = (e as CustomEvent<string | string[]>).detail;
      if (Array.isArray(detail)) setSupervisoryStations(detail);
      else if (typeof detail === "string" && detail) setSupervisoryStations([detail]);
      else setSupervisoryStations([]);
    };
    window.addEventListener("cms:station-changed", onStationChanged);
    return () => window.removeEventListener("cms:station-changed", onStationChanged);
  }, []);

  // Backwards-compatible single value used by older call sites/components.
  const supervisoryStation = isAllStationsSelection(supervisoryStations)
    ? ""
    : supervisoryStations.length === 1
      ? supervisoryStations[0]
      : ALL_STATIONS;

  const matchesSupervisoryStation = useCallback(
    (userRole?: string, itemPoliceStation?: string) => {
      if (!userRole || !SUPERVISORY_ROLES.has(userRole)) return true;
      if (isAllStationsSelection(supervisoryStations)) return true;
      return supervisoryStations.includes(itemPoliceStation || "");
    },
    [supervisoryStations]
  );

  return { supervisoryStation, supervisoryStations, matchesSupervisoryStation };
}

export { ALL_STATIONS };
