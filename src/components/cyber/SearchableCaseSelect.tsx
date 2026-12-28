"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronDown, Search, X } from "lucide-react";

export interface SearchableOption {
  id: string;
  label: string;
  /** Optional ISO / YYYY-MM-DD date used for date filtering and display. */
  date?: string;
  /** Extra searchable tokens (e.g. unpadded FIR number, DD/MM/YYYY date, sections). */
  searchText?: string;
}

function normalizeDateYmd(value?: string): string {
  const raw = (value || "").trim();
  if (!raw) return "";
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (isoMatch) return isoMatch[1];
  const dmyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(raw);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
  return "";
}

function formatDateDisplay(ymd: string): string {
  if (!ymd) return "";
  const [y, m, d] = ymd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

// Collapsed select-like control whose dropdown has its own search box (and optional
// date filter). Used for picking the FIR / Complaint to link to a request.
export function SearchableCaseSelect({
  options,
  value,
  onChange,
  placeholder,
  emptyText = "Koi record nahi mila.",
  enableDateFilter = false,
  searchPlaceholder = "Search by FIR no. / name / station / date",
}: {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  emptyText?: string;
  enableDateFilter?: boolean;
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const selected = options.find((option) => option.id === value);
  const filtered = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const targetDate = normalizeDateYmd(dateFilter);
    return options
      .filter((option) => {
        const optionDate = normalizeDateYmd(option.date);
        if (targetDate && optionDate !== targetDate) return false;
        if (!tokens.length) return true;
        const haystack = `${option.label} ${option.searchText || ""} ${optionDate} ${formatDateDisplay(optionDate)}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 60);
  }, [options, query, dateFilter]);

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800"
      >
        <span className={`truncate ${selected ? "" : "text-slate-500"}`}>{selected ? selected.label : placeholder}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>

      {open && (
        <div className="absolute z-[70] mt-1 w-full min-w-[300px] rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className={`flex flex-col gap-1.5 ${enableDateFilter ? "sm:flex-row sm:items-center" : ""}`}>
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={searchPlaceholder}
                className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-7 text-xs outline-none focus:border-blue-500"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} title="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {enableDateFilter && (
              <div className="relative flex items-center">
                <Calendar className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <DatePickerDDMMYYYY
                  allowFutureDates placeholder="DD/MM/YYYY" value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value)}
                  title="Filter by date"
                  aria-label="Filter by date"
                  className="rounded-lg border border-slate-300 bg-white py-1.5 pl-7 pr-2 text-xs text-slate-700 outline-none focus:border-blue-500"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter("")}
                    title="Clear date"
                    className="ml-1 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
          <div className="mt-1.5 max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="px-2 py-3 text-center text-[11px] text-slate-500">{emptyText}</p>
            ) : (
              filtered.map((option) => {
                const displayDate = formatDateDisplay(normalizeDateYmd(option.date));
                return (
                  <button
                    type="button"
                    key={option.id}
                    onClick={() => {
                      onChange(option.id);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[11px] font-semibold ${
                      option.id === value ? "bg-blue-50 text-blue-800" : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="truncate">{option.label}</span>
                    {displayDate && (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        {displayDate}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
