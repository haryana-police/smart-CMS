"use client";

import React from "react";
import { Languages } from "lucide-react";

interface DocumentLanguageToggleProps {
  language: "hi" | "en";
  onChange: (language: "hi" | "en") => void;
  disabled?: boolean;
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export function DocumentLanguageToggle({
  language,
  onChange,
  disabled = false,
  label,
  ariaLabel = "Document language",
  className = "",
}: DocumentLanguageToggleProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex items-center gap-1 bg-slate-50 p-1 rounded-xl border border-slate-200 shrink-0 ${className}`}
    >
      <span className="text-xs font-bold text-slate-600 px-1.5 flex items-center gap-1.5">
        <Languages className="w-3.5 h-3.5 text-blue-700 shrink-0" />
        {label && <span>{label}</span>}
      </span>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={language === "hi"}
        onClick={() => onChange("hi")}
        className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 px-3 py-1.5 md:px-2.5 md:py-1 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
          language === "hi"
            ? "bg-amber-600 text-white shadow-2xs"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
        }`}
      >
        हिन्दी
      </button>
      <button
        type="button"
        disabled={disabled}
        aria-pressed={language === "en"}
        onClick={() => onChange("en")}
        className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 px-3 py-1.5 md:px-2.5 md:py-1 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50 ${
          language === "en"
            ? "bg-blue-700 text-white shadow-2xs"
            : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
        }`}
      >
        English
      </button>
    </div>
  );
}
