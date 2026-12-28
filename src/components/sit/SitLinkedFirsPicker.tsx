"use client";

import { useMemo } from "react";
import { detectMentionedFirIds, formatSitDisplayNumber } from "@/lib/sitRoles";
import { cn } from "@/lib/utils";
import type { SitLinkedFirCandidate } from "@/types/sit";
import { Link2, Sparkles } from "lucide-react";

interface SitLinkedFirsPickerProps {
  candidates: SitLinkedFirCandidate[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  /** Optional free-text (e.g. Case Diary note / Report summary) for auto-detection. */
  textToScan?: string;
  label?: string;
  compact?: boolean;
}

export function SitLinkedFirsPicker({
  candidates,
  selectedIds,
  onChange,
  textToScan,
  label = "Also link to SIT clubbed FIRs",
  compact = false,
}: SitLinkedFirsPickerProps) {
  const autoDetectedIds = useMemo(
    () => new Set(detectMentionedFirIds(textToScan, candidates)),
    [textToScan, candidates],
  );

  if (!candidates.length) return null;

  const allSelected = candidates.every((c) => selectedIds.includes(c.id));

  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const toggleAll = () => {
    onChange(allSelected ? [] : candidates.map((c) => c.id));
  };

  const applyAutoDetected = () => {
    const merged = Array.from(new Set([...selectedIds, ...Array.from(autoDetectedIds)]));
    onChange(merged);
  };

  const missingAutoCount = Array.from(autoDetectedIds).filter((id) => !selectedIds.includes(id)).length;

  return (
    <div
      className={cn(
        "rounded-lg border border-indigo-200 bg-indigo-50/45",
        compact ? "p-2.5" : "p-3",
      )}
    >
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#0b192c]">
          <Link2 className="h-3.5 w-3.5 text-indigo-600" />
          {label}
          <span className="rounded bg-white px-1.5 py-0.2 text-[9.5px] font-bold text-indigo-700 ring-1 ring-indigo-200">
            {selectedIds.length}/{candidates.length}
          </span>
        </span>
        <div className="flex items-center gap-2">
          {missingAutoCount > 0 && (
            <button
              type="button"
              onClick={applyAutoDetected}
              className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
            >
              <Sparkles className="h-2.5 w-2.5" />
              Select mentioned ({missingAutoCount})
            </button>
          )}
          <button
            type="button"
            onClick={toggleAll}
            className="text-[10.5px] font-semibold text-indigo-700 hover:underline"
          >
            {allSelected ? "Clear all" : "Select all"}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {candidates.map((fir) => {
          const checked = selectedIds.includes(fir.id);
          const mentioned = autoDetectedIds.has(fir.id);
          return (
            <label
              key={fir.id}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors",
                checked
                  ? "border-indigo-400 bg-white font-semibold text-[#0b192c] shadow-2xs"
                  : mentioned
                    ? "border-amber-300 bg-amber-50 text-amber-900"
                    : "border-slate-200 bg-white/80 text-slate-600 hover:border-indigo-300",
              )}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => toggle(fir.id)}
                className="h-3 w-3 cursor-pointer accent-[#0b192c]"
              />
              <span className="font-mono text-[10.5px] font-bold">{fir.firNumber}</span>
              <span className="text-[9.5px] text-slate-400">
                {formatSitDisplayNumber(fir.sitNumber)}
              </span>
              {mentioned && (
                <span className="rounded bg-amber-200/80 px-1 text-[8.5px] font-bold uppercase text-amber-900">
                  Mentioned
                </span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}
