"use client";

import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export interface SearchableOption {
  id: string;
  label: string;
}

// Collapsed select-like control whose dropdown has its own search box. Used for
// picking the FIR / Complaint to link to a cyber cell request.
export function SearchableCaseSelect({
  options,
  value,
  onChange,
  placeholder,
  emptyText = "Koi record nahi mila.",
}: {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((option) => option.id === value);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options.slice(0, 50);
    return options.filter((option) => option.label.toLowerCase().includes(term)).slice(0, 50);
  }, [options, query]);

  return (
    <div
      className="relative"
      ref={boxRef}
      onBlur={(event) => {
        if (!boxRef.current?.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800"
      >
        <span className={`truncate ${selected ? "" : "text-slate-500"}`}>{selected ? selected.label : placeholder}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>

      {open && (
        <div className="absolute z-[70] mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by number / complainant / station"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-7 text-xs outline-none focus:border-blue-500"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="mt-1 max-h-56 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="px-2 py-3 text-center text-[11px] text-slate-500">{emptyText}</p>
            ) : (
              filtered.map((option) => (
                <button
                  type="button"
                  key={option.id}
                  onClick={() => {
                    onChange(option.id);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`block w-full truncate rounded-md px-2 py-1.5 text-left text-[11px] font-semibold ${
                    option.id === value ? "bg-blue-50 text-blue-800" : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {option.label}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
