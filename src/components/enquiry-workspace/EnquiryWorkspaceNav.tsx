"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { DocumentLanguageToggle } from "./DocumentLanguageToggle";

interface EnquiryWorkspaceNavProps {
  complaintId?: string | null;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  seamless?: boolean;
}

export function EnquiryWorkspaceNav({ complaintId, leftAction, rightAction, seamless = false }: EnquiryWorkspaceNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { isHindi } = useLanguage();

  const activeComplaintId = complaintId || searchParams.get("complaintId");
  const querySuffix = activeComplaintId ? `?complaintId=${encodeURIComponent(activeComplaintId)}` : "";

  const isDrafts = pathname.includes("/enquiry-workspace/drafts");
  const isNcr = pathname.includes("/enquiry-workspace/ncr");
  const isTemplates = pathname.includes("/enquiry-workspace/templates");
  const isBuilder = pathname.includes("/enquiry-workspace/builder");

  return (
    <div
      className={
        seamless
          ? "no-print md:px-3 md:py-1.5 flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 md:gap-3"
          : "no-print md:bg-white md:px-2.5 md:py-1.5 md:rounded-lg md:border md:border-slate-200 md:shadow-2xs flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-2 md:gap-3 mb-1"
      }
    >
      {/* Mobile: [←] + 4-col single-row segmented bar + inline rightAction | Desktop: inline tabs */}
      <div className="flex items-center gap-1.5 md:gap-2 w-full md:w-auto min-w-0">
        <Link
          href="/enquiry-workspace"
          aria-label={isHindi ? "जांच अधिकारी कार्यक्षेत्र मुख्य पृष्ठ पर वापस जाएं" : "Back to Enquiry Workspace Hub"}
          title={isHindi ? "जांच अधिकारी कार्यक्षेत्र मुख्य पृष्ठ" : "Back to Enquiry Workspace Hub"}
          className="md:hidden w-9 h-10 shrink-0 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl inline-flex items-center justify-center text-slate-700 shadow-2xs transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
        </Link>

        <div className="hidden md:flex shrink-0">
          {leftAction || (
            <Link
              href="/enquiry-workspace"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
              title={isHindi ? "जांच अधिकारी कार्यक्षेत्र मुख्य पृष्ठ" : "Back to Enquiry Workspace"}
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{isHindi ? "वापस" : "Back"}</span>
            </Link>
          )}
        </div>

        <div className="flex-1 md:flex-initial min-w-0 grid grid-cols-3 md:flex md:flex-wrap items-center gap-0.5 md:gap-2 bg-slate-100 md:bg-transparent border border-slate-200/80 md:border-0 p-0.5 md:p-0 rounded-xl md:rounded-none h-10 md:h-auto">
          <Link
            href={`/enquiry-workspace/templates${querySuffix}`}
            className={`h-full md:h-auto px-0.5 md:px-3 md:py-1.5 rounded-[9px] md:rounded-lg text-[11px] md:text-xs font-bold transition-all flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-1.5 cursor-pointer leading-none ${
              isTemplates
                ? "text-purple-950 bg-white md:bg-purple-50 border border-purple-300 shadow-2xs"
                : "text-slate-600 hover:text-slate-900 md:hover:bg-slate-100"
            }`}
          >
            <span className="md:hidden truncate max-w-full">{isHindi ? "नोटिस" : "Notices"}</span>
            <span className="hidden md:inline">{isHindi ? "सूचना-पत्र जनरेटर" : "Notice Generator"}</span>
          </Link>

          <Link
            href={`/enquiry-workspace/drafts${querySuffix}`}
            className={`h-full md:h-auto px-0.5 md:px-3 md:py-1.5 rounded-[9px] md:rounded-lg text-[11px] md:text-xs font-bold transition-all flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-1.5 cursor-pointer leading-none ${
              isDrafts
                ? "text-amber-950 bg-white md:bg-amber-50 border border-amber-300 shadow-2xs"
                : "text-slate-600 hover:text-slate-900 md:hover:bg-slate-100"
            }`}
          >
            <span className="md:hidden truncate max-w-full">{isHindi ? "प्रारूप" : "Drafts"}</span>
            <span className="hidden md:inline">{isHindi ? "जांच रिपोर्ट (Drafts)" : "Draft Enquiry Reports"}</span>
          </Link>

          <Link
            href={`/enquiry-workspace/builder${querySuffix}`}
            className={`h-full md:h-auto px-0.5 md:px-3 md:py-1.5 rounded-[9px] md:rounded-lg text-[11px] md:text-xs font-bold transition-all flex flex-col md:flex-row items-center justify-center gap-0.5 md:gap-1.5 cursor-pointer leading-none ${
              isBuilder
                ? "text-blue-950 bg-white md:bg-blue-50 border border-blue-300 shadow-2xs font-black"
                : "text-slate-600 hover:text-slate-900 md:hover:bg-slate-100"
            }`}
          >
            <span className="md:hidden truncate max-w-full">{isHindi ? "टेम्पलेट" : "Template"}</span>
            <span className="hidden md:inline">{isHindi ? "टेम्पलेट बिल्डर" : "Generate Report Template"}</span>
          </Link>
        </div>

        {rightAction && <div className="md:hidden shrink-0">{rightAction}</div>}
      </div>

      {/* Right Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {activeComplaintId && (
          <Link
            href={`/complaints/${encodeURIComponent(activeComplaintId)}`}
            className="hidden md:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-bold text-blue-800 bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
            title={isHindi ? "शिकायत प्रोफ़ाइल खोलें" : "Open Complaint Profile"}
          >
            <span>{isHindi ? "शिकायत प्रोफ़ाइल खोलें" : "Open Complaint Profile"}</span>
          </Link>
        )}
        {rightAction && <div className="hidden md:block">{rightAction}</div>}
      </div>
    </div>
  );
}
