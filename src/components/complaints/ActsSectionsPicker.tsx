"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Plus, Search, Trash2 } from "lucide-react";
import { ActsService } from "@/services/actsService";
import { getUnifiedActsCatalog, type UnifiedActOption } from "@/lib/cmsActsData";
import type { FIRActSectionEntry } from "@/types";

interface ActsSectionsPickerProps {
  value: FIRActSectionEntry[];
  onChange: (next: FIRActSectionEntry[]) => void;
}

export function formatActsSectionsSummary(list: FIRActSectionEntry[]): string {
  return list
    .filter((entry) => entry.act.trim() && entry.sections.trim())
    .map((entry) => `${entry.act}: ${entry.sections}`)
    .join("; ");
}

export function ActsSectionsPicker({ value, onChange }: ActsSectionsPickerProps) {
  const [actsCatalog, setActsCatalog] = useState<UnifiedActOption[]>(() =>
    getUnifiedActsCatalog([])
  );
  const [selectedActId, setSelectedActId] = useState<string>("");
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [sectionDropdownOpen, setSectionDropdownOpen] = useState(false);
  const [dropdownPos, setDropdownPos] = useState<{ top: number; left: number; width: number; maxHeight: number } | null>(null);
  const [sectionSearch, setSectionSearch] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    try {
      const userActs = ActsService.getAllActs ? ActsService.getAllActs() : [];
      const catalog = getUnifiedActsCatalog(userActs);
      if (active) setActsCatalog(catalog);
    } catch {
      const fallback = getUnifiedActsCatalog([]);
      if (active) setActsCatalog(fallback);
    }
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!sectionDropdownOpen) return;
    const updatePosition = () => {
      const btn = triggerRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const preferredH = 260;
      const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
      const maxHeight = Math.max(140, Math.min(preferredH, openAbove ? spaceAbove : spaceBelow));
      const top = openAbove ? Math.max(8, rect.top - maxHeight - 4) : rect.bottom + 4;
      setDropdownPos({ top, left: rect.left, width: rect.width, maxHeight });
    };
    updatePosition();
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setSectionDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [sectionDropdownOpen]);

  const currentAct = useMemo(
    () => actsCatalog.find((a) => a.id === selectedActId),
    [actsCatalog, selectedActId]
  );

  const filteredSections = useMemo(() => {
    const raw = currentAct?.sections || [];
    const seen = new Set<string>();
    const list = raw.filter((s) => {
      const k = s.sectionNumber.trim().toLowerCase();
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (s) =>
        s.sectionNumber.toLowerCase().includes(q) ||
        (s.title || "").toLowerCase().includes(q) ||
        (s.description || "").toLowerCase().includes(q)
    );
  }, [currentAct, sectionSearch]);

  const toggleSection = (sectionNumber: string) => {
    setSelectedSections((prev) =>
      prev.includes(sectionNumber)
        ? prev.filter((s) => s !== sectionNumber)
        : [...prev, sectionNumber]
    );
  };

  const handleAddAct = () => {
    if (!currentAct || selectedSections.length === 0) return;
    const joined = selectedSections.join(", ");
    const existingIndex = value.findIndex((row) => row.act === currentAct.name);
    if (existingIndex >= 0) {
      const merged = Array.from(
        new Set(
          `${value[existingIndex].sections}, ${joined}`
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).join(", ");
      const next = value.map((row, i) =>
        i === existingIndex ? { ...row, sections: merged } : row
      );
      onChange(next);
    } else {
      const newEntry: FIRActSectionEntry = {
        id: `act_row_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        srNo: value.length + 1,
        act: currentAct.name,
        sections: joined,
      };
      onChange([...value, newEntry]);
    }
    setSelectedSections([]);
    setSectionSearch("");
    setSectionDropdownOpen(false);
  };

  const handleRemoveRow = (id: string) => {
    const next = value
      .filter((row) => row.id !== id)
      .map((row, idx) => ({ ...row, srNo: idx + 1 }));
    onChange(next);
  };

  const handleEditSections = (id: string, sections: string) => {
    onChange(value.map((row) => (row.id === id ? { ...row, sections } : row)));
  };

  return (
    <div className="space-y-2">
      {/* Row 1: Act dropdown */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <select
          value={selectedActId}
          onChange={(e) => {
            setSelectedActId(e.target.value);
            setSelectedSections([]);
            setSectionSearch("");
          }}
          className="w-full h-9 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white outline-none focus:border-red-500"
          aria-label="Select Act"
        >
          <option value="">Select Act...</option>
          {actsCatalog.map((act) => (
            <option key={act.id} value={act.id}>
              {act.name}
            </option>
          ))}
        </select>

        {/* Sections multi-select dropdown (portaled so modal overflow never clips it) */}
        <div className="relative">
          <button
            ref={triggerRef}
            type="button"
            disabled={!currentAct}
            onClick={() => setSectionDropdownOpen((o) => !o)}
            className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-xs bg-white text-left flex items-center justify-between gap-2 hover:border-slate-400 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
          >
            <span className={selectedSections.length ? "font-semibold text-slate-900 truncate" : "text-slate-400 truncate"}>
              {selectedSections.length > 0
                ? `${selectedSections.length} selected`
                : `Click to select sections...`}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          </button>

          {sectionDropdownOpen &&
            dropdownPos &&
            typeof document !== "undefined" &&
            createPortal(
              <div
                ref={menuRef}
                style={{
                  top: dropdownPos.top,
                  left: dropdownPos.left,
                  width: dropdownPos.width,
                  maxHeight: dropdownPos.maxHeight,
                }}
                className="fixed bg-white border border-slate-300 rounded-lg shadow-2xl z-[9999] flex flex-col overflow-hidden"
              >
                <div className="p-2 border-b border-slate-200 flex items-center gap-1.5 bg-slate-50 shrink-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={sectionSearch}
                    onChange={(e) => setSectionSearch(e.target.value)}
                    placeholder="Search section..."
                    className="w-full text-xs bg-transparent outline-none"
                    autoFocus
                  />
                </div>
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {filteredSections.length === 0 ? (
                    <div className="p-3 text-[11px] text-slate-500 text-center">
                      No sections found
                    </div>
                  ) : (
                    filteredSections.map((sec) => {
                      const checked = selectedSections.includes(sec.sectionNumber);
                      return (
                        <button
                          key={sec.sectionNumber}
                          type="button"
                          onClick={() => toggleSection(sec.sectionNumber)}
                          className={`w-full px-2.5 py-1.5 text-left text-[11px] flex items-start gap-2 hover:bg-red-50 cursor-pointer ${
                            checked ? "bg-red-50/70" : ""
                          }`}
                        >
                          <span
                            className={`mt-0.5 w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? "bg-red-600 border-red-600 text-white"
                                : "border-slate-300 bg-white"
                            }`}
                          >
                            {checked && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className="min-w-0">
                            <span className="font-mono font-bold text-slate-900">
                              {sec.sectionNumber}
                            </span>
                            {sec.title && (
                              <span className="text-slate-600"> — {sec.title}</span>
                            )}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>,
              document.body
            )}
        </div>
      </div>

      {/* Add Act button */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleAddAct}
          disabled={!currentAct || selectedSections.length === 0}
          className="h-7 px-3 rounded-lg bg-[#203c88] hover:bg-[#172e70] disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>Add Act</span>
        </button>
      </div>

      {/* Selected Acts & Sections editable list */}
      {value.length > 0 && (
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-[11px]">
            <thead className="bg-[#203c88] text-white">
              <tr>
                <th className="py-1.5 px-2 text-left w-8">#</th>
                <th className="py-1.5 px-2 text-left">Acts</th>
                <th className="py-1.5 px-2 text-left">Sections</th>
                <th className="py-1.5 px-2 text-center w-10">Del</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {value.map((row, idx) => (
                <tr key={row.id}>
                  <td className="py-1.5 px-2 text-slate-500 font-mono">{idx + 1}</td>
                  <td className="py-1.5 px-2 font-semibold text-slate-800">{row.act}</td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      value={row.sections}
                      onChange={(e) => handleEditSections(row.id, e.target.value)}
                      className="w-full px-1.5 py-0.5 border border-slate-200 rounded font-mono text-[11px] font-bold text-slate-900 focus:border-blue-500 outline-none"
                    />
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      className="text-red-500 hover:text-red-700 p-0.5 cursor-pointer"
                      aria-label="Remove act"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
