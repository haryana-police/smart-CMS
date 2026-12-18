"use client";

import React, { useState, useEffect, useRef, useId } from "react";
import { Calendar } from "lucide-react";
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
  const hiddenDateRef = useRef<HTMLInputElement>(null);
  const textInputRef = useRef<HTMLInputElement>(null);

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

  const openPicker = () => {
    if (disabled || !hiddenDateRef.current) return;
    try {
      hiddenDateRef.current.showPicker();
    } catch {
      try {
        hiddenDateRef.current.focus();
        hiddenDateRef.current.click();
      } catch {
        // ignore
      }
    }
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
        {/* Anchored native input for calendar pop-up (left-aligned on mobile to avoid right-edge clipping) */}
        <input
          ref={hiddenDateRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={currentIso}
          min={isoMin}
          max={isoMax}
          disabled={disabled}
          onChange={(e) => {
            let pickedIso = e.target.value;
            if (pickedIso) {
              if (isoMax && pickedIso > isoMax) {
                pickedIso = isoMax;
              }
              if (isoMin && pickedIso < isoMin) {
                pickedIso = isoMin;
              }
              setDisplayText(isoToDdmmyyyy(pickedIso));
              triggerChange(pickedIso);
            } else {
              setDisplayText("");
              triggerChange("");
            }
          }}
          className="opacity-0 pointer-events-none absolute left-2 sm:left-auto sm:right-2 top-full mt-1 w-1 h-1 z-[70]"
        />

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
          onClick={openPicker}
          disabled={disabled}
          className={`absolute top-1/2 -translate-y-1/2 flex items-center justify-center text-slate-500 hover:text-blue-700 hover:bg-slate-200/60 rounded transition-colors cursor-pointer ${sizeStyles.button}`}
          title="Open calendar picker"
          aria-label="Open calendar"
        >
          <Calendar className={sizeStyles.icon} />
        </button>
      </div>
      {isInvalidComplete && (
        <p role="alert" className="text-[11px] text-red-600 mt-0.5">
          Please enter a valid date (DD/MM/YYYY).
        </p>
      )}
    </div>
  );
}
