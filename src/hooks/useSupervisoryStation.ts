"use client";

import { useState, useEffect, useCallback } from "react";

const SUPERVISORY_ROLES = new Set(["DSP_SUBDIV", "SP_DISTRICT", "SUPER_ADMIN", "ASP"]);

export function useSupervisoryStation() {
  const [supervisoryStation, setSupervisoryStation] = useState<string>("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSupervisoryStation(window.localStorage.getItem("cms_supervisory_station") || "");
    const onStationChanged = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setSupervisoryStation(detail || "");
    };
    window.addEventListener("cms:station-changed", onStationChanged);
    return () => window.removeEventListener("cms:station-changed", onStationChanged);
  }, []);

  const matchesSupervisoryStation = useCallback(
    (userRole?: string, itemPoliceStation?: string) => {
      if (!userRole || !SUPERVISORY_ROLES.has(userRole)) return true;
      if (!supervisoryStation || supervisoryStation.startsWith("All Stations")) return true;
      return itemPoliceStation === supervisoryStation;
    },
    [supervisoryStation]
  );

  return { supervisoryStation, matchesSupervisoryStation };
}
