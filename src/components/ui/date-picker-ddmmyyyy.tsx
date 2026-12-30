"use client";

import React, { useState, useEffect, useRef, useId } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { toDDMMYYYY } from "@/lib/gdDateTime";

export interface DatePickerDDMMYYYYProps {
  value?: string;
  onChange?: (e: { target: { value: string; name?: string } }) => void;
  onValueChange?: (value: string) => void;
  name?: string;
  id?: string;
  placeholder?: string;
  min?: string;
  max?: string;
  allowFutureDates?: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  title?: string;
  size?: "sm" | "md" | "lg";
}

// Convert YYYY-MM-DD to DD/MM/YYYY
function isoToDdmmyyyy(iso: string): string {
  if (!iso) return "";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return toDDMMYYYY(iso);
}

// Convert DD/MM/YYYY to YYYY-MM-DD (rejects impossible calendar dates like 31/02/2026)
function ddmmyyyyToIso(dmy: string): string {
  if (!dmy) return "";
  const parts = dmy.trim().split(/[-/.]/);
  if (parts.length === 3) {
    const ddStr = parts[0].padStart(2, "0");
    const mmStr = parts[1].padStart(2, "0");
    const yyyyStr = parts[2];
    if (yyyyStr.length === 4) {
      const dd = Number(ddStr);
      const mm = Number(mmStr);
      const yyyy = Number(yyyyStr);
      if (yyyy >= 1900 && yyyy <= 2100 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
        const dt = new Date(yyyy, mm - 1, dd);
        if (dt.getFullYear() === yyyy && dt.getMonth() === mm - 1 && dt.getDate() === dd) {
          return `${yyyyStr}-${mmStr}-${ddStr}`;
        }
      }
    }
    return "";
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(dmy)) {
    const [yyyyStr, mmStr, ddStr] = dmy.slice(0, 10).split("-");
    const yyyy = Number(yyyyStr);
    const mm = Number(mmStr);
    const dd = Number(ddStr);
    const dt = new Date(yyyy, mm - 1, dd);
    if (dt.getFullYear() === yyyy && dt.getMonth() === mm - 1 && dt.getDate() === dd) {
      return dmy.slice(0, 10);
    }
  }
  return "";
}

function getTodayIso(): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  } catch {
    return new Date().toISOString().split("T")[0];
  }
}

export function DatePickerDDMMYYYY({
  value = "",
  onChange,
  onValueChange,
  name,
  id,
  placeholder = "DD/MM/YYYY",
  min,
  max,
  allowFutureDates = false,
  disabled = false,
  required = false,
  className = "",
  title,
  size = "md",
}: DatePickerDDMMYYYYProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const textInputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [viewYear, setViewYear] = useState<number>(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => new Date().getMonth());
  const [pickerMode, setPickerMode] = useState<"days" | "months" | "years">("days");
  const [yearPageStart, setYearPageStart] = useState<number>(() => new Date().getFullYear() - 11);

  // Derive initial display value (DD/MM/YYYY)
  const [displayText, setDisplayText] = useState(() => isoToDdmmyyyy(value));

  // Sync when prop value changes
  useEffect(() => {
    setDisplayText(isoToDdmmyyyy(value));
  }, [value]);

  const triggerChange = (isoVal: string) => {
    if (onValueChange) {
      onValueChange(isoVal);
    }
    if (onChange) {
      onChange({
        target: {
          value: isoVal,
          name,
        },
      });
    }
  };

  const normalizeIso = (raw?: string): string | undefined => {
    if (!raw) return undefined;
    if (raw.includes("/")) return ddmmyyyyToIso(raw) || undefined;
    if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return ddmmyyyyToIso(raw.slice(0, 10)) || undefined;
    return undefined;
  };

  const todayIso = React.useMemo(() => getTodayIso(), []);
  const isoMin = normalizeIso(min);
  const userIsoMax = normalizeIso(max);
  const isoMax = allowFutureDates
    ? userIsoMax
    : userIsoMax && userIsoMax < todayIso
    ? userIsoMax
    : todayIso;
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();
  const minYear = isoMin ? Number(isoMin.slice(0, 4)) : 1900;
  const maxYear = isoMax
    ? Number(isoMax.slice(0, 4))
    : allowFutureDates
    ? Math.max(currentYear + 10, 2035)
    : currentYear;
  const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^0-9/]/g, "");
    const isDeleting = e.target.value.length < displayText.length;

    // Auto-insert '/' only while typing forward so Backspace across '/' never traps the user
    if (!isDeleting) {
      if (raw.length === 2 && !raw.includes("/")) {
        raw = raw + "/";
      } else if (raw.length === 5 && raw.split("/").length === 2) {
        raw = raw + "/";
      }
    }
    if (raw.length > 10) {
      raw = raw.slice(0, 10);
    }

    setDisplayText(raw);

    const iso = ddmmyyyyToIso(raw);
    if (iso) {
      if (isoMax && iso > isoMax) {
        setDisplayText(isoToDdmmyyyy(isoMax));
        triggerChange(isoMax);
        return;
      }
      if (isoMin && iso < isoMin) {
        setDisplayText(isoToDdmmyyyy(isoMin));
        triggerChange(isoMin);
        return;
      }
      triggerChange(iso);
    } else if (!raw.trim()) {
      triggerChange("");
    }
  };

  const handleBlur = () => {
    if (!displayText.trim()) {
      triggerChange("");
      setDisplayText("");
      return;
    }
    const iso = ddmmyyyyToIso(displayText);
    if (iso) {
      if (isoMax && iso > isoMax) {
        setDisplayText(isoToDdmmyyyy(isoMax));
        triggerChange(isoMax);
        return;
      }
      if (isoMin && iso < isoMin) {
        setDisplayText(isoToDdmmyyyy(isoMin));
        triggerChange(isoMin);
        return;
      }
      setDisplayText(isoToDdmmyyyy(iso));
      triggerChange(iso);
    } else {
      // Revert to previous valid value
      setDisplayText(isoToDdmmyyyy(value));
    }
  };

  const updatePickerPosition = () => {
    const anchor = textInputRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const popWidth = 276;
    const popHeight = 292;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popHeight + 4 ? rect.bottom + 4 : Math.max(8, rect.top - popHeight - 4);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - popWidth - 8);
    setCoords({ top, left });
  };

  const openPicker = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    const baseIso = ddmmyyyyToIso(displayText) || normalizeIso(value) || todayIso;
    const [y, m] = baseIso.split("-").map(Number);
    if (y && m) {
      const clampedY = Math.min(maxYear, Math.max(minYear, y));
      setViewYear(clampedY);
      setViewMonth(m - 1);
      setYearPageStart(Math.max(minYear, Math.min(maxYear - 11, clampedY - 6)));
    }
    setPickerMode("days");
    updatePickerPosition();
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (!textInputRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        // Ignore clicks on the calendar toggle button itself (it handles toggling)
        if ((target as Element)?.closest?.("[data-date-picker-toggle]")) return;
        setOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    const handleReposition = () => updatePickerPosition();
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    window.addEventListener("scroll", handleReposition, true);
    window.addEventListener("resize", handleReposition);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
      window.removeEventListener("scroll", handleReposition, true);
      window.removeEventListener("resize", handleReposition);
    };
  }, [open]);

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const WEEK_DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

  const shiftMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth + delta, 1);
    const nextY = dt.getFullYear();
    if (nextY < minYear || nextY > maxYear) return;
    setViewYear(nextY);
    setViewMonth(dt.getMonth());
  };

  const buildCalendarDays = () => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = firstDay - 1; i >= 0; i--) {
      const dt = new Date(viewYear, viewMonth - 1, prevMonthDays - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      cells.push({ iso, day: dt.getDate(), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ iso, day: d, inMonth: true });
    }
    const remainder = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= remainder; d++) {
      const dt = new Date(viewYear, viewMonth + 1, d);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
      cells.push({ iso, day: dt.getDate(), inMonth: false });
    }
    return cells;
  };

  const selectDateIso = (iso: string) => {
    let picked = iso;
    if (isoMax && picked > isoMax) picked = isoMax;
    if (isoMin && picked < isoMin) picked = isoMin;
    setDisplayText(isoToDdmmyyyy(picked));
    triggerChange(picked);
    setOpen(false);
  };

  const currentIso = ddmmyyyyToIso(displayText) || normalizeIso(value) || "";
  const trimmedDisplay = displayText.trim();
  const [rawDay, rawMonth] = trimmedDisplay.split("/");
  const hasImpossiblePart =
    (rawDay?.length === 2 && (Number(rawDay) < 1 || Number(rawDay) > 31)) ||
    (rawMonth?.length === 2 && (Number(rawMonth) < 1 || Number(rawMonth) > 12));
  const isInvalidComplete =
    hasImpossiblePart || (trimmedDisplay.length >= 8 && !ddmmyyyyToIso(trimmedDisplay));

  useEffect(() => {
    if (!textInputRef.current) return;
    textInputRef.current.setCustomValidity(
      isInvalidComplete ? "Please enter a valid date in DD/MM/YYYY format." : ""
    );
  }, [isInvalidComplete]);

  const sizeStyles = {
    sm: {
      input: "min-h-[44px] sm:min-h-0 sm:h-8 !text-sm font-sans font-semibold pl-2.5 pr-11 sm:pr-7 py-1 tracking-normal",
      button: "right-0 sm:right-1 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 p-0.5",
      icon: "w-3.5 h-3.5 shrink-0",
    },
    md: {
      input: "min-h-[44px] sm:min-h-0 h-9 text-xs sm:text-[12.5px] pl-2.5 pr-11 sm:pr-8 py-1.5 tracking-tight font-mono font-bold",
      button: "right-0 sm:right-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 p-0.5",
      icon: "w-3.5 h-3.5 shrink-0",
    },
    lg: {
      input: "min-h-[44px] h-11 text-sm sm:text-base pl-3.5 pr-11 sm:pr-9 py-2.5 tracking-normal font-mono font-bold",
      button: "right-0 sm:right-2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 p-1",
      icon: "w-4 h-4 shrink-0",
    },
  }[size] || {
    input: "min-h-[44px] sm:min-h-0 h-9 text-xs sm:text-[12.5px] pl-2.5 pr-11 sm:pr-8 py-1.5 tracking-tight font-mono font-bold",
    button: "right-0 sm:right-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-6 sm:h-6 p-0.5",
    icon: "w-3.5 h-3.5 shrink-0",
  };

  return (
    <div className="w-full">
      <div className={`relative inline-flex items-center w-full ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}>
        {/* Visible Input strictly showing DD/MM/YYYY */}
        <input
          ref={textInputRef}
          id={inputId}
          name={name}
          type="text"
          maxLength={10}
          inputMode="numeric"
          aria-invalid={isInvalidComplete || undefined}
          placeholder={placeholder}
          value={displayText}
          onChange={handleTextChange}
          onBlur={handleBlur}
          disabled={disabled}
          required={required}
          title={title || "Enter date in DD/MM/YYYY format or pick from calendar"}
          className={`w-full bg-slate-50 border ${isInvalidComplete ? "border-red-500 ring-1 ring-red-400" : "border-slate-300"} rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b192c] focus:border-transparent transition-all placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 ${sizeStyles.input} ${className}`}
        />

        {/* Keyboard-accessible Calendar Button */}
        <button
          type="button"
          data-date-picker-toggle="true"
          onClick={openPicker}
          disabled={disabled}
          className={`absolute top-1/2 -translate-y-1/2 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-slate-200/60 rounded transition-colors cursor-pointer ${sizeStyles.button}`}
          title="Open calendar picker"
          aria-label="Open calendar"
        >
          <Calendar className={sizeStyles.icon} />
        </button>

        {open &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              ref={popoverRef}
              style={{ top: coords.top, left: coords.left, width: 276 }}
              className="fixed z-[9999] bg-white border border-slate-300 rounded-lg shadow-xl p-3 text-xs select-none"
            >
              {/* Compact Month / Year header (no long OS dropdown) */}
              <div className="flex items-center justify-between gap-1 mb-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (pickerMode === "years") {
                      setYearPageStart((s) => Math.max(minYear, s - 12));
                    } else if (pickerMode === "months") {
                      setViewYear((y) => Math.max(minYear, y - 1));
                    } else {
                      shiftMonth(-1);
                    }
                  }}
                  aria-label={pickerMode === "years" ? "Previous 12 years" : pickerMode === "months" ? "Previous year" : "Previous month"}
                  className="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center justify-center gap-1 flex-1 min-w-0">
                  {pickerMode === "years" ? (
                    <span className="font-bold text-slate-900 px-2 py-1">
                      {yearPageStart} – {Math.min(maxYear, yearPageStart + 11)}
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setPickerMode((m) => (m === "months" ? "days" : "months"))}
                        className={`px-2 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                          pickerMode === "months"
                            ? "bg-[#0067c0] text-white"
                            : "text-slate-900 hover:bg-slate-100"
                        }`}
                      >
                        {MONTH_NAMES[viewMonth]}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setYearPageStart(Math.max(minYear, Math.min(maxYear - 11, viewYear - 6)));
                          setPickerMode("years");
                        }}
                        className="px-2 py-1 rounded-md font-semibold font-mono text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        {viewYear} ▾
                      </button>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (pickerMode === "years") {
                      setYearPageStart((s) => Math.min(Math.max(minYear, maxYear - 11), s + 12));
                    } else if (pickerMode === "months") {
                      setViewYear((y) => Math.min(maxYear, y + 1));
                    } else {
                      shiftMonth(1);
                    }
                  }}
                  aria-label={pickerMode === "years" ? "Next 12 years" : pickerMode === "months" ? "Next year" : "Next month"}
                  className="w-7 h-7 shrink-0 flex items-center justify-center rounded-md border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {pickerMode === "years" ? (
                <div className="grid grid-cols-3 gap-1.5 py-1">
                  {Array.from({ length: 12 }, (_, i) => yearPageStart + i)
                    .filter((y) => y >= minYear && y <= maxYear)
                    .map((y) => {
                      const isCurrent = y === viewYear;
                      return (
                        <button
                          key={y}
                          type="button"
                          onClick={() => {
                            setViewYear(y);
                            setPickerMode("months");
                          }}
                          className={`h-9 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-[#0067c0] text-white font-bold"
                              : "text-slate-800 hover:bg-slate-100 border border-slate-200/70"
                          }`}
                        >
                          {y}
                        </button>
                      );
                    })}
                </div>
              ) : pickerMode === "months" ? (
                <div className="grid grid-cols-3 gap-1.5 py-1">
                  {SHORT_MONTHS.map((mLabel, idx) => {
                    const isCurrent = idx === viewMonth;
                    return (
                      <button
                        key={mLabel}
                        type="button"
                        onClick={() => {
                          setViewMonth(idx);
                          setPickerMode("days");
                        }}
                        className={`h-9 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          isCurrent
                            ? "bg-[#0067c0] text-white font-bold"
                            : "text-slate-800 hover:bg-slate-100 border border-slate-200/70"
                        }`}
                      >
                        {mLabel}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  {/* Day names */}
                  <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-500 mb-1">
                    {WEEK_DAYS.map((d) => (
                      <div key={d} className="py-0.5">{d}</div>
                    ))}
                  </div>
                  {/* Dates grid */}
                  <div className="grid grid-cols-7 gap-y-0.5 text-center">
                    {buildCalendarDays().map((cell) => {
                      const isDisabled = Boolean(
                        (isoMin && cell.iso < isoMin) || (isoMax && cell.iso > isoMax)
                      );
                      const isSelected = currentIso === cell.iso;
                      const isToday = cell.iso === todayIso;
                      return (
                        <button
                          key={cell.iso}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => selectDateIso(cell.iso)}
                          className={`h-7 w-8 mx-auto flex items-center justify-center text-[11px] rounded transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                            isSelected
                              ? "bg-[#0067c0] text-white font-bold ring-1 ring-black/40"
                              : isToday
                              ? "border border-[#0067c0] font-bold text-[#0067c0] hover:bg-blue-50"
                              : cell.inMonth
                              ? "text-slate-900 hover:bg-slate-100"
                              : "text-slate-400 hover:bg-slate-50"
                          }`}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {/* Footer */}
              <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-100 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setDisplayText("");
                    triggerChange("");
                    setOpen(false);
                  }}
                  className="text-[#0067c0] font-medium hover:underline cursor-pointer"
                >
                  Clear
                </button>
                <button
                  type="button"
                  disabled={Boolean((isoMin && todayIso < isoMin) || (isoMax && todayIso > isoMax))}
                  onClick={() => selectDateIso(todayIso)}
                  className="text-[#0067c0] font-medium hover:underline cursor-pointer disabled:opacity-40"
                >
                  Today
                </button>
              </div>
            </div>,
            document.body
          )}
      </div>
      {isInvalidComplete && (
        <p role="alert" className="text-[11px] text-red-600 mt-0.5">
          Please enter a valid date (DD/MM/YYYY).
        </p>
      )}
    </div>
  );
}
