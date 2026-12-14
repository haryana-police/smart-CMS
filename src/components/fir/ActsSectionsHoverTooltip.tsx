"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FIRActSectionEntry } from "@/types";
import { parseActsAndSections } from "@/lib/actsSectionsParser";

interface ActsSectionsHoverTooltipProps {
  actsAndSections?: string | null;
  actsAndSectionsList?: FIRActSectionEntry[] | null;
  firNumber?: string;
  className?: string;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: "top" | "bottom";
}

const TOOLTIP_WIDTH = 340;
const VIEWPORT_PADDING = 12;

export function ActsSectionsHoverTooltip({
  actsAndSections,
  actsAndSectionsList,
  firNumber,
  className = "line-clamp-2",
}: ActsSectionsHoverTooltipProps) {
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<TooltipCoords | null>(null);

  const entries = useMemo(
    () => parseActsAndSections(actsAndSections, actsAndSectionsList),
    [actsAndSections, actsAndSectionsList]
  );

  const displayText = useMemo(() => {
    const raw = (actsAndSections || "").trim();
    if (raw) return raw;
    if (entries.length === 0) return "";
    return entries
      .map((e) => (e.sections ? `${e.act} - ${e.sections}` : e.act))
      .join(" ; ");
  }, [actsAndSections, entries]);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const spaceAbove = rect.top;
    const placement: "top" | "bottom" = spaceAbove > 180 ? "top" : "bottom";
    const maxLeft = Math.max(
      VIEWPORT_PADDING,
      window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_PADDING
    );
    const left = Math.min(Math.max(VIEWPORT_PADDING, rect.left), maxLeft);
    const top = placement === "top" ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left, placement });
  };

  const handleOpen = () => {
    if (entries.length === 0) return;
    updatePosition();
    setOpen(true);
  };

  const handleClose = () => {
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const onScrollOrResize = () => setOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!displayText) {
    return <span className={className}>—</span>;
  }

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={0}
        onMouseEnter={handleOpen}
        onMouseLeave={handleClose}
        onFocus={handleOpen}
        onBlur={handleClose}
        className={`cursor-help decoration-dotted underline-offset-2 hover:underline ${className}`}
      >
        {displayText}
      </span>

      {open &&
        coords &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: TOOLTIP_WIDTH,
              transform:
                coords.placement === "top" ? "translateY(-100%)" : "none",
              zIndex: 9999,
            }}
            className="pointer-events-none overflow-hidden rounded-xl border border-slate-200 bg-white text-left text-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 bg-slate-800 px-3 py-2 text-white">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-100">
                {firNumber ? `${firNumber} — Acts & Sections` : "Acts & Sections"}
              </span>
            </div>

            <div className="max-h-60 overflow-y-auto">
              <table className="w-full border-collapse text-xs">
                <tbody className="divide-y divide-slate-100">
                  {entries.map((entry, idx) => (
                    <tr key={`${entry.act}-${idx}`} className="bg-white">
                      <td className="px-3 py-2 font-semibold text-slate-900 align-top">
                        {entry.act}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] font-semibold text-teal-700 align-top">
                        {entry.sections || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
