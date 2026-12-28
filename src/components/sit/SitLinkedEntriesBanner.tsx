"use client";

import Link from "next/link";
import { formatSitDisplayNumber } from "@/lib/sitRoles";
import { formatDateTime } from "@/lib/utils";
import type { SitEntryLinkType, SitFirEntryLinkInfo } from "@/types/sit";
import { ArrowUpRight, FileText, Link2, Send } from "lucide-react";

interface SitLinkedEntriesBannerProps {
  links: SitFirEntryLinkInfo[];
  entryType?: SitEntryLinkType;
  heading?: string;
}

export function SitLinkedEntriesBanner({
  links,
  entryType,
  heading = "Linked from SIT Clubbed FIRs",
}: SitLinkedEntriesBannerProps) {
  const filtered = entryType
    ? links.filter((link) => link.entryType === entryType || (entryType === "FINAL_REPORT" && link.entryType === "SIT_REPORT"))
    : links;

  if (!filtered.length) return null;

  return (
    <div className="mb-3 overflow-hidden rounded-lg border border-indigo-200 bg-indigo-50/40">
      <div className="flex items-center justify-between gap-2 border-b border-indigo-200/80 bg-indigo-100/60 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-indigo-900">
          <Link2 className="h-3.5 w-3.5 text-indigo-600" />
          {heading} ({filtered.length})
        </span>
      </div>
      <ul className="divide-y divide-indigo-100 bg-white">
        {filtered.map((link) => {
          const isSitReport = link.entryType === "SIT_REPORT";
          const href = isSitReport
            ? `/fir/sit?sitId=${encodeURIComponent(link.sitId)}`
            : link.sourceFirId
              ? `/fir/${encodeURIComponent(link.sourceFirId)}?tab=${link.entryType === "CASE_DIARY" ? "case_diaries" : "reports"}`
              : `/fir/sit?sitId=${encodeURIComponent(link.sitId)}`;
          return (
            <li key={link.id}>
              <Link
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex items-start justify-between gap-3 px-3 py-2 transition-colors hover:bg-indigo-50/50"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded bg-[#0b192c] px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                      {isSitReport ? <Send className="h-2.5 w-2.5" /> : <FileText className="h-2.5 w-2.5" />}
                      {isSitReport
                        ? "SIT Report"
                        : link.entryType === "CASE_DIARY"
                          ? "Case Diary"
                          : "Final Report"}
                    </span>
                    {link.sourceFirNumber && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700">
                        From {link.sourceFirNumber}
                      </span>
                    )}
                    {link.sitNumber && (
                      <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-indigo-800">
                        {formatSitDisplayNumber(link.sitNumber)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs font-semibold text-slate-900">
                    {link.entryTitle || "Linked entry"}
                  </div>
                  {link.entrySnippet && (
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600">{link.entrySnippet}</p>
                  )}
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {link.createdByName || "Officer"} · {formatDateTime(link.createdAt)}
                  </p>
                </div>
                <ArrowUpRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-indigo-700" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
