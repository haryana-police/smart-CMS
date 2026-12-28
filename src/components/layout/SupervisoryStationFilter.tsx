"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  ALL_STATIONS,
  isAllStationsSelection,
  readSupervisoryStations,
  writeSupervisoryStations,
} from "@/hooks/useSupervisoryStation";
import { cn } from "@/lib/utils";

/**
 * District-level station picker (top bar). Multi-select: tick any number of
 * stations and every register on the page filters to that set; nothing ticked
 * (or "All Stations") means the whole district.
 */
export function SupervisoryStationFilter() {
  const { currentUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [noneSelected, setNoneSelected] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const stations = useMemo(() => {
    const units = currentUser?.jurisdictionUnits?.length
      ? currentUser.jurisdictionUnits
      : ["PS Chandni Bagh Panipat", "PS Industrial Sector 29 Panipat", "PS Cyber Crime Panipat"];
    const district = (currentUser?.district || "").trim();
    const extras: string[] = [];
    if (district) {
      extras.push(`SP Office ${district}`);
      extras.push(`ASP Office ${district}`);
    }
    if (currentUser?.stationName) {
      extras.push(currentUser.stationName);
    }
    return Array.from(new Set([...extras, ...units].map((s) => String(s || "").trim()).filter(Boolean)));
  }, [currentUser?.jurisdictionUnits, currentUser?.district, currentUser?.stationName]);

  useEffect(() => {
    setSelected(readSupervisoryStations());
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<string | string[]>).detail;
      setNoneSelected(false);
      if (Array.isArray(detail)) setSelected(detail);
      else if (typeof detail === "string" && detail) setSelected([detail]);
      else setSelected([]);
    };
    window.addEventListener("cms:station-changed", onChange);
    return () => window.removeEventListener("cms:station-changed", onChange);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const allSelected = !noneSelected && isAllStationsSelection(selected);
  const label = noneSelected
    ? "0 stations selected"
    : allSelected
      ? ALL_STATIONS
      : selected.length === 1
        ? selected[0]
        : `${selected.length} stations selected`;

  const commit = (next: string[]) => {
    setNoneSelected(false);
    setSelected(next);
    writeSupervisoryStations(next);
  };

  const toggleAllStations = () => {
    if (allSelected) {
      setNoneSelected(true);
    } else {
      commit([]);
    }
  };

  const toggleStation = (station: string) => {
    if (noneSelected) {
      commit([station]);
      return;
    }
    const base = allSelected ? stations : selected;
    const next = base.includes(station)
      ? base.filter((value) => value !== station)
      : [...base, station];
    if (next.length === 0) {
      setNoneSelected(true);
      return;
    }
    // If every station is checked again, collapse back to canonical "All Stations" ([])
    if (stations.length > 0 && next.length === stations.length && stations.every((s) => next.includes(s))) {
      commit([]);
      return;
    }
    commit(next);
  };

  return (
    <div className="relative flex items-center gap-2 text-slate-800" ref={boxRef}>
      <button
        type="button"
        aria-label="Select Police Station"
        onClick={() => setOpen((value) => !value)}
        className="min-h-[36px] flex items-center gap-1 font-semibold text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md px-2 py-1 tracking-tight hover:bg-slate-100 focus:outline-none focus:ring-1 focus:ring-[#203c88] max-w-[230px]"
        title="Police stations to show (multi-select)"
      >
        <span className="truncate">{label}</span>
        <ChevronDown className={cn("w-3 h-3 shrink-0 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-1 w-max min-w-[210px] max-w-[300px] rounded-lg border border-slate-200 bg-white p-1.5 shadow-xl">
          <button
            type="button"
            onClick={toggleAllStations}
            className="flex w-full items-center gap-2 rounded-md pl-2 pr-2.5 py-1.5 text-left text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <span className={cn("flex h-3.5 w-3.5 items-center justify-center rounded border", allSelected ? "border-[#203c88] bg-[#eef2ff] text-[#203c88]" : "border-slate-300 bg-white")}>
              {allSelected && <Check className="h-3 w-3 stroke-[2.5]" />}
            </span>
            {ALL_STATIONS}
          </button>

          <div className="my-1 h-px bg-slate-100" />

          <div className="max-h-64 overflow-y-auto">
            {stations.map((station) => {
              const checked = !noneSelected && (allSelected || selected.includes(station));
              return (
                <button
                  key={station}
                  type="button"
                  onClick={() => toggleStation(station)}
                  className="flex w-full items-center gap-2 rounded-md pl-2 pr-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <span className={cn("flex h-3.5 w-3.5 items-center justify-center rounded border", checked ? "border-[#203c88] bg-[#eef2ff] text-[#203c88]" : "border-slate-300 bg-white")}>
                    {checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                  </span>
                  <span className="truncate">{station}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
