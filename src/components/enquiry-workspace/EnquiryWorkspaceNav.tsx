"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { FileCheck2, ScrollText, Sparkles, ArrowLeft, FileText } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { DocumentLanguageToggle } from "./DocumentLanguageToggle";

interface EnquiryWorkspaceNavProps {
  complaintId?: string | null;
  rightAction?: React.ReactNode;
}

export function EnquiryWorkspaceNav({ complaintId, rightAction }: EnquiryWorkspaceNavProps) {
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
    <div className="no-print bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 mb-4">
      {/* 4 Main Workspace Tabs */}
      <div className="flex items-center gap-1 sm:gap-2 flex-wrap">
        <Link
          href={`/enquiry-workspace/drafts${querySuffix}`}
          className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            isDrafts
              ? "text-amber-950 bg-amber-50 border border-amber-300 shadow-2xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <FileCheck2 className={`w-3.5 h-3.5 ${isDrafts ? "text-amber-700" : "text-amber-600"}`} />
          <span>{isHindi ? "जांच रिपोर्ट (Drafts)" : "Draft Enquiry Reports"}</span>
        </Link>

        <Link
          href={`/enquiry-workspace/ncr${querySuffix}`}
          className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            isNcr
              ? "text-emerald-950 bg-emerald-50 border border-emerald-300 shadow-2xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <FileText className={`w-3.5 h-3.5 ${isNcr ? "text-emerald-700" : "text-emerald-600"}`} />
          <span>{isHindi ? "असंज्ञेय रपट (NCR)" : "NCR u/s 174 BNSS"}</span>
        </Link>

        <Link
          href={`/enquiry-workspace/templates${querySuffix}`}
          className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            isTemplates
              ? "text-purple-950 bg-purple-50 border border-purple-300 shadow-2xs"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <ScrollText className={`w-3.5 h-3.5 ${isTemplates ? "text-purple-700" : "text-purple-600"}`} />
          <span>{isHindi ? "सूचना-पत्र जनरेटर" : "Notice Generator"}</span>
        </Link>

        <Link
          href={`/enquiry-workspace/builder${querySuffix}`}
          className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
            isBuilder
              ? "text-blue-950 bg-blue-50 border border-blue-300 shadow-2xs font-black"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <Sparkles className={`w-3.5 h-3.5 ${isBuilder ? "text-blue-700" : "text-blue-600"}`} />
          <span>{isHindi ? "टेम्पलेट बिल्डर" : "Generate Report Template"}</span>
        </Link>
      </div>

      {/* Right Actions */}
      <div className="flex flex-wrap items-center gap-2">
        {rightAction}

        {complaintId && (
          <Link href={`/complaints/${complaintId}`}>
            <button
              type="button"
              className="min-h-[44px] md:min-h-0 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-lg flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isHindi ? "शिकायत प्रोफ़ाइल पर वापस" : "Back to Complaint Profile"}</span>
            </button>
          </Link>
        )}

        <Link
          href="/enquiry-workspace"
          aria-label={isHindi ? "जांच अधिकारी कार्यक्षेत्र मुख्य पृष्ठ पर वापस जाएं" : "Back to Field Enquiry Workspace Hub"}
          title={isHindi ? "जांच अधिकारी कार्यक्षेत्र मुख्य पृष्ठ" : "Back to Field Enquiry Workspace Hub"}
          className="min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">{isHindi ? "कार्यक्षेत्र मुख्य" : "Workspace Home"}</span>
        </Link>
      </div>
    </div>
  );
}
