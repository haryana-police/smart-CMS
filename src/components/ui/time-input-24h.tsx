"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock } from "lucide-react";

export interface TimeInput24hProps {
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onInput?: React.FormEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  name?: string;
  id?: string;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  title?: string;
  tabIndex?: number;
  "aria-label"?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));

function normalize24h(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  const m = trimmed.match(/^(\d{1,2}):(\d{1,2})/);
  if (!m) return "";
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function TimeInput24h({
  value = "",
  onChange,
  onInput,
  onBlur,
  name,
  id,
  min,
  max,
  placeholder = "--:--",
  disabled = false,
  required = false,
  className = "",
  title,
  tabIndex,
  "aria-label": ariaLabel,
}: TimeInput24hProps) {
  const [text, setText] = useState(() => normalize24h(value) || value || "");
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 176,
  });
  const inputRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(normalize24h(value) || value || "");
  }, [value]);

  const emitChange = (nextVal: string) => {
    const el = inputRef.current;
    if (el) {
      el.value = nextVal;
    }
    const synthetic = {
      target: Object.assign(el || ({} as HTMLInputElement), { value: nextVal, name }),
      currentTarget: Object.assign(el || ({} as HTMLInputElement), { value: nextVal, name }),
    } as React.ChangeEvent<HTMLInputElement>;
    onChange?.(synthetic);
    onInput?.(synthetic as unknown as React.FormEvent<HTMLInputElement>);
  };

  const clampMinMax = (val: string): string => {
    if (!/^\d{2}:\d{2}$/.test(val)) return val;
    if (max && /^\d{2}:\d{2}$/.test(max) && val > max) return max;
    if (min && /^\d{2}:\d{2}$/.test(min) && val < min) return min;
    return val;
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawInput = e.target.value;
    const isDeleting = rawInput.length < text.length;
    let digits = rawInput.replace(/[^0-9:]/g, "");

    if (!isDeleting) {
      const onlyNums = digits.replace(/:/g, "");
      if (onlyNums.length === 2 && !digits.includes(":")) {
        const hh = Math.min(23, Number(onlyNums));
        digits = `${String(hh).padStart(2, "0")}:`;
      } else if (onlyNums.length >= 3) {
        const hh = Math.min(23, Number(onlyNums.slice(0, 2)));
        const mm = Math.min(59, Number(onlyNums.slice(2, 4)));
        digits = `${String(hh).padStart(2, "0")}:${onlyNums.length >= 4 ? String(mm).padStart(2, "0") : onlyNums.slice(2, 4)}`;
      }
    }
    if (digits.length > 5) digits = digits.slice(0, 5);

    setText(digits);

    if (/^\d{2}:\d{2}$/.test(digits)) {
      const clamped = clampMinMax(digits);
      if (clamped !== digits) setText(clamped);
      emitChange(clamped);
    } else if (!digits.trim()) {
      emitChange("");
    }
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (!text.trim()) {
      setText("");
      emitChange("");
      onBlur?.(e);
      return;
    }
    const normalized = normalize24h(text);
    if (normalized) {
      const clamped = clampMinMax(normalized);
      setText(clamped);
      e.target.value = clamped;
      e.currentTarget.value = clamped;
      emitChange(clamped);
    } else {
      const fallback = normalize24h(value);
      setText(fallback);
      e.target.value = fallback;
      e.currentTarget.value = fallback;
    }
    onBlur?.(e);
  };

  const updatePosition = () => {
    if (!inputRef.current) return;
    const rect = inputRef.current.getBoundingClientRect();
    const popWidth = 176;
    const popHeight = 236;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popHeight + 8 ? rect.bottom + 4 : Math.max(8, rect.top - popHeight - 4);
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - popWidth - 8);
    setCoords({ top, left, width: popWidth });
  };

  const toggleOpen = () => {
    if (disabled) return;
    if (!open) {
      updatePosition();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        !inputRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    const handleReposition = () => updatePosition();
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

  const currentNorm = normalize24h(text) || normalize24h(value);
  const selectedHour = currentNorm ? currentNorm.slice(0, 2) : "00";
  const selectedMinute = currentNorm ? currentNorm.slice(3, 5) : "00";

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => {
      const hBtn = hourListRef.current?.querySelector(`[data-val="${selectedHour}"]`) as HTMLElement | null;
      const mBtn = minuteListRef.current?.querySelector(`[data-val="${selectedMinute}"]`) as HTMLElement | null;
      hBtn?.scrollIntoView({ block: "center" });
      mBtn?.scrollIntoView({ block: "center" });
    });
  }, [open, selectedHour, selectedMinute]);

  const pickHour = (hh: string) => {
    const next = clampMinMax(`${hh}:${selectedMinute}`);
    setText(next);
    emitChange(next);
  };

  const pickMinute = (mm: string) => {
    const next = clampMinMax(`${selectedHour}:${mm}`);
    setText(next);
    emitChange(next);
    setOpen(false);
  };

  return (
    <div className="relative inline-flex items-center w-full">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        maxLength={5}
        value={text}
        placeholder={placeholder}
        disabled={disabled}
        required={required}
        title={title || "24-hour time format (HH:MM)"}
        tabIndex={tabIndex}
        aria-label={ariaLabel || title || "Time (24-hour HH:MM)"}
        onChange={handleTextChange}
        onBlur={handleBlur}
        className={`${className} pr-8`}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={toggleOpen}
        tabIndex={-1}
        aria-label="Open 24-hour time picker"
        title="Pick time (24-hour clock)"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center w-6 h-6 rounded text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer disabled:opacity-50"
      >
        <Clock className="w-3.5 h-3.5" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: coords.top, left: coords.left, width: coords.width }}
            className="fixed z-[9999] rounded-lg border border-slate-200 bg-white shadow-xl overflow-hidden text-xs font-mono"
          >
            <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-[10px] font-sans font-bold uppercase tracking-wider text-slate-500 text-center py-1">
              <span>HH (00-23)</span>
              <span>MM (00-59)</span>
            </div>
            <div className="grid grid-cols-2 h-[180px] divide-x divide-slate-100">
              <div ref={hourListRef} className="overflow-y-auto p-1 space-y-0.5">
                {HOURS.map((hh) => {
                  const candidate = `${hh}:${selectedMinute}`;
                  const outOfRange = Boolean(
                    (max && /^\d{2}:\d{2}$/.test(max) && `${hh}:00` > max) ||
                      (min && /^\d{2}:\d{2}$/.test(min) && `${hh}:59` < min)
                  );
                  const active = hh === selectedHour && Boolean(currentNorm);
                  return (
                    <button
                      key={hh}
                      type="button"
                      data-val={hh}
                      disabled={outOfRange}
                      onClick={() => pickHour(hh)}
                      className={`w-full py-1 rounded text-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                        active
                          ? "bg-[#203c88] text-white font-bold"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {hh}
                    </button>
                  );
                })}
              </div>
              <div ref={minuteListRef} className="overflow-y-auto p-1 space-y-0.5">
                {MINUTES.map((mm) => {
                  const candidate = `${selectedHour}:${mm}`;
                  const outOfRange = Boolean(
                    (max && /^\d{2}:\d{2}$/.test(max) && candidate > max) ||
                      (min && /^\d{2}:\d{2}$/.test(min) && candidate < min)
                  );
                  const active = mm === selectedMinute && Boolean(currentNorm);
                  return (
                    <button
                      key={mm}
                      type="button"
                      data-val={mm}
                      disabled={outOfRange}
                      onClick={() => pickMinute(mm)}
                      className={`w-full py-1 rounded text-center transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                        active
                          ? "bg-[#203c88] text-white font-bold"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {mm}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="border-t border-slate-100 bg-slate-50 px-2 py-1 flex items-center justify-between font-sans text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setText("");
                  emitChange("");
                  setOpen(false);
                }}
                className="text-slate-500 hover:text-red-600 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  const now = new Date();
                  const val = clampMinMax(
                    `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
                  );
                  setText(val);
                  emitChange(val);
                  setOpen(false);
                }}
                className="font-semibold text-[#203c88] hover:underline cursor-pointer"
              >
                Now
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
