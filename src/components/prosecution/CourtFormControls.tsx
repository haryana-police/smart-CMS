"use client";

import { useLanguage } from "@/context/LanguageContext";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export const inputStyle = "box-border w-full min-w-0 max-w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-700";
export const buttonStyle = "rounded-md border border-slate-300 bg-white px-3 py-2 text-base sm:text-[15px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50";
export const primaryStyle = "inline-flex items-center gap-2 rounded-md bg-[#203c88] px-4 py-2 text-base sm:text-[15px] font-semibold text-white hover:bg-[#182f70] disabled:opacity-50";
const dateFormat = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
export const displayDate = (value: string) => value && Number.isFinite(Date.parse(value)) ? dateFormat.format(new Date(value)) : value || "—";
export const message = (error: unknown) => error instanceof Error ? error.message : "Something went wrong.";

export async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "IIF-VI request failed.");
  return data;
}

export interface SelectControlOption {
  value: string;
  label: string;
}

export function SelectControl({
  id,
  value,
  options,
  placeholder = "Select",
  disabled = false,
  required = false,
  onChange,
  className = "",
}: {
  id?: string;
  value: string;
  options: readonly (string | SelectControlOption)[];
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  onChange: (value: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const normalized: SelectControlOption[] = options.map((opt) =>
    typeof opt === "string" ? { value: opt, label: opt } : opt
  );
  const allOptions: SelectControlOption[] = placeholder
    ? [{ value: "", label: placeholder }, ...normalized]
    : normalized;
  const selected = allOptions.find((opt) => opt.value === value);
  const displayLabel = selected ? selected.label : value || placeholder;

  return (
    <div ref={rootRef} className="relative w-full min-w-0 max-w-full">
      <button
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-required={required || undefined}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`${inputStyle} flex items-center justify-between gap-2 text-left ${
          disabled ? "cursor-not-allowed bg-slate-100 text-slate-500" : "cursor-pointer"
        } ${className}`}
      >
        <span className={`min-w-0 flex-1 truncate ${!value && placeholder ? "text-slate-500" : "text-slate-900"}`}>
          {displayLabel}
        </span>
        <ChevronDown
          size={15}
          className={`shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && !disabled && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 w-full max-w-full overflow-y-auto rounded-md border border-slate-300 bg-white py-1 shadow-lg"
        >
          {allOptions.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={`${opt.value}-${opt.label}`}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`block w-full px-3 py-2 text-left text-base sm:text-[15px] whitespace-normal break-words transition-colors ${
                  isSelected
                    ? "bg-[#203c88] font-medium text-white"
                    : "text-slate-800 hover:bg-slate-100"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ComboboxControl({
  id,
  value,
  options,
  disabled = false,
  required = false,
  maxLength = 4000,
  onChange,
}: {
  id?: string;
  value: string;
  options: readonly string[];
  disabled?: boolean;
  required?: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setFilterActive(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setFilterActive(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const query = value.trim().toLowerCase();
  const visibleOptions =
    filterActive && query && !options.includes(value)
      ? options.filter((opt) => opt.toLowerCase().includes(query))
      : options;

  return (
    <div ref={rootRef} className="relative w-full min-w-0 max-w-full">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        aria-required={required || undefined}
        disabled={disabled}
        maxLength={maxLength}
        value={value}
        onFocus={() => {
          if (!disabled) {
            setFilterActive(false);
            setOpen(true);
          }
        }}
        onClick={() => {
          if (!disabled) {
            setFilterActive(false);
            setOpen(true);
          }
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setFilterActive(true);
          setOpen(true);
        }}
        className={`${inputStyle} pr-9 truncate ${disabled ? "cursor-not-allowed bg-slate-100 text-slate-500" : ""}`}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Toggle options"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (disabled) return;
          setFilterActive(false);
          setOpen((prev) => !prev);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800 disabled:opacity-50"
      >
        <ChevronDown size={15} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && !disabled && visibleOptions.length > 0 && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 w-full max-w-full overflow-y-auto rounded-md border border-slate-300 bg-white py-1 shadow-lg"
        >
          {visibleOptions.map((opt) => {
            const isSelected = opt === value;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onChange(opt);
                  setFilterActive(false);
                  setOpen(false);
                }}
                className={`block w-full px-3 py-2 text-left text-base sm:text-[15px] whitespace-normal break-words transition-colors ${
                  isSelected
                    ? "bg-[#203c88] font-medium text-white"
                    : "text-slate-800 hover:bg-slate-100"
                }`}
              >
                {opt}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DataTable({
  columns,
  rows,
  empty,
  mobileCards = false,
}: {
  columns: string[];
  rows: ReactNode[][];
  empty: string;
  mobileCards?: boolean;
}) {
  const { t } = useLanguage();
  if (!rows.length) return <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">{t(empty)}</p>;
  return (
    <>
      {mobileCards && (
        <div className="space-y-3 md:hidden">
          {rows.map((row, index) => (
            <div key={index} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <dl className="divide-y divide-slate-200/80">
                {columns.map((column, cell) => (
                  <div key={column} className="py-2 first:pt-0 last:pb-0">
                    <dt className="text-sm font-bold text-slate-900">{t(column)}</dt>
                    <dd className="mt-1 break-words text-base font-medium text-[#203c88]">{row[cell] || "—"}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      <div className={`${mobileCards ? "hidden md:block " : ""}overflow-x-auto rounded-md border border-slate-200`}>
        <table className="w-full text-left text-[15px]">
          <thead className="bg-[#203c88] text-white">
            <tr>{columns.map(column => <th key={column} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{t(column)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((row, index) => (
              <tr key={index} className="align-top odd:bg-white even:bg-slate-50">
                {row.map((value, cell) => <td key={cell} className="min-w-fit px-3 py-2">{value || "—"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
