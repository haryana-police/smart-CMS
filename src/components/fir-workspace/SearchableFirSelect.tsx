"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Lock, X } from "lucide-react";

export interface FirSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  searchText?: string;
  isMyFile?: boolean;
}

interface SearchableFirSelectProps {
  options: FirSelectOption[];
  myFileOptions?: FirSelectOption[];
  value: string;
  onChange: (value: string, option?: FirSelectOption) => void;
  placeholder?: string;
  emptyText?: string;
  className?: string;
  buttonClassName?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

/**
 * Reusable letter-by-letter searchable FIR dropdown.
 * Shows regular FIRs under "Assigned FIRs" and (only when provided for IO / Dev Admin)
 * private uploaded files under "My Files".
 */
export function SearchableFirSelect({
  options,
  myFileOptions = [],
  value,
  onChange,
  placeholder = "-- Select FIR --",
  emptyText = "No matching FIR found.",
  className = "",
  buttonClassName = "",
  ariaLabel = "Select FIR",
  disabled = false,
}: SearchableFirSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allOptions = useMemo(
    () => [...options, ...myFileOptions],
    [options, myFileOptions],
  );

  const selected = useMemo(
    () => allOptions.find((o) => o.value === value),
    [allOptions, value],
  );

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const match = (o: FirSelectOption) =>
    !q ||
    o.label.toLowerCase().includes(q) ||
    (o.sublabel || "").toLowerCase().includes(q) ||
    (o.searchText || "").toLowerCase().includes(q);

  const filteredRegular = useMemo(() => options.filter(match), [options, q]);
  const filteredMyFiles = useMemo(() => myFileOptions.filter(match), [myFileOptions, q]);
  const hasAny = filteredRegular.length > 0 || filteredMyFiles.length > 0;

  const handleSelect = (opt: FirSelectOption) => {
    onChange(opt.value, opt);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 hover:border-[#18337a] focus:outline-none focus:ring-2 focus:ring-[#18337a]/20 cursor-pointer disabled:opacity-60 ${buttonClassName}`}
      >
        <span className="truncate flex items-center gap-1.5 min-w-0">
          {selected?.isMyFile && (
            <Lock className="w-3 h-3 text-emerald-600 shrink-0" />
          )}
          <span className={selected ? "truncate" : "text-slate-400 font-normal truncate"}>
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-300 rounded-xl shadow-2xl overflow-hidden min-w-[260px]">
          {/* Letter-by-letter instant search input */}
          <div className="p-2 border-b border-slate-200 bg-slate-50">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type to search FIR, name, file..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#18337a]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto text-xs">
            {!hasAny ? (
              <div className="py-6 px-3 text-center text-slate-400">{emptyText}</div>
            ) : (
              <>
                {filteredRegular.length > 0 && (
                  <div>
                    <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-500 sticky top-0">
                      Assigned FIRs ({filteredRegular.length})
                    </div>
                    <div className="divide-y divide-slate-100">
                      {filteredRegular.map((opt) => {
                        const active = opt.value === value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelect(opt)}
                            className={`w-full text-left px-3 py-2 hover:bg-blue-50 transition-colors cursor-pointer ${
                              active ? "bg-blue-50 text-[#18337a] font-bold" : "text-slate-800"
                            }`}
                          >
                            <div className="truncate font-semibold">{opt.label}</div>
                            {opt.sublabel && (
                              <div className="text-[10px] text-slate-500 truncate">{opt.sublabel}</div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {filteredMyFiles.length > 0 && (
                  <div>
                    <div className="px-3 py-1.5 bg-emerald-50 border-y border-emerald-200 text-[10px] font-black uppercase tracking-wider text-emerald-800 flex items-center justify-between sticky top-0">
                      <span>My Files ({filteredMyFiles.length})</span>
                      <span className="inline-flex items-center gap-0.5 font-bold normal-case">
                        <Lock className="w-2.5 h-2.5" /> Private
                      </span>
                    </div>
                    <div className="divide-y divide-emerald-100/70">
                      {filteredMyFiles.map((opt) => {
                        const active = opt.value === value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleSelect(opt)}
                            className={`w-full text-left px-3 py-2 hover:bg-emerald-50 transition-colors cursor-pointer ${
                              active ? "bg-emerald-50 text-emerald-900 font-bold" : "text-slate-800 bg-emerald-50/20"
                            }`}
                          >
                            <div className="truncate font-semibold">{opt.label}</div>
                            {opt.sublabel && (
                              <div className="text-[10px] text-emerald-700/80 truncate">{opt.sublabel}</div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
