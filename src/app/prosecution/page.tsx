"use client";

import { useLanguage } from "@/context/LanguageContext";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Scale,
  ClipboardCheck,
  AlertTriangle,
  FileSpreadsheet,
  FileCheck2,
  FolderMinus,
  Search,
  Plus,
} from "lucide-react";
import {
  ProsecutionMainTab,
  ChallanScrutinySubTab,
  CourtsSubTab,
} from "@/types/prosecution";
import { ScrutinyPerformView } from "@/components/prosecution/ScrutinyPerformView";
import { CommonMalpracticesView } from "@/components/prosecution/CommonMalpracticesView";
import { BailReplyView } from "@/components/prosecution/BailReplyView";
import { StatusReportView } from "@/components/prosecution/StatusReportView";
import { OtherCourtDocsView } from "@/components/prosecution/OtherCourtDocsView";

function ProsecutionContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PASSED" | "OBJECTION_RETURNED" | "PENDING_FSL">("ALL");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [malpracticeSearch, setMalpracticeSearch] = useState("");
  const [malpracticeCategory, setMalpracticeCategory] = useState<string>("ALL");
  const [malpracticeSeverity, setMalpracticeSeverity] = useState<string>("ALL");

  const urlMainTab = searchParams.get("tab") as ProsecutionMainTab | null;
  const urlSubTab = searchParams.get("subtab");

  const [mainTab, setMainTab] = useState<ProsecutionMainTab>(
    urlMainTab === "courts" ? "courts" : "challan_scrutiny"
  );

  const [scrutinySubTab, setScrutinySubTab] = useState<ChallanScrutinySubTab>(
    urlSubTab === "common_malpractices" ? "common_malpractices" : "scrutiny_perform"
  );

  const [courtsSubTab, setCourtsSubTab] = useState<CourtsSubTab>(
    urlSubTab === "status_report"
      ? "status_report"
      : urlSubTab === "other"
      ? "other"
      : "bail_reply"
  );

  // Synchronize state whenever URL search parameters change (e.g. from Sidebar links)
  useEffect(() => {
    const tabParam = searchParams.get("tab");
    const subtabParam = searchParams.get("subtab");

    if (tabParam === "courts") {
      setMainTab("courts");
      if (subtabParam === "status_report" || subtabParam === "other" || subtabParam === "bail_reply") {
        setCourtsSubTab(subtabParam as CourtsSubTab);
      }
    } else if (tabParam === "challan_scrutiny") {
      setMainTab("challan_scrutiny");
      if (subtabParam === "common_malpractices" || subtabParam === "scrutiny_perform") {
        setScrutinySubTab(subtabParam as ChallanScrutinySubTab);
      }
    }
  }, [searchParams]);

  const handleSelectScrutinySubTab = (sub: ChallanScrutinySubTab) => {
    setScrutinySubTab(sub);
    router.replace(`/prosecution?tab=challan_scrutiny&subtab=${sub}`);
  };

  const handleSelectCourtsSubTab = (sub: CourtsSubTab) => {
    setCourtsSubTab(sub);
    router.replace(`/prosecution?tab=courts&subtab=${sub}`);
  };

  return (
    <div className="min-h-screen bg-slate-50/70 p-4 sm:p-6 lg:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Header + Sub Tabs + Action Bar */}
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-600 rounded-lg text-white shadow-sm">
              <Scale className="w-5 h-5" />
            </div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              {t("अभियोजन और न्यायालय समन्वय", "Prosecution & Court Liaison")}
            </h1>
          </div>

          {/* Sub Tabs Bar - Keyed by mainTab so React unmounts & cleanly remounts subtabs */}
          <div
            data-no-translate="true"
            key={`subtabs-bar-${mainTab}`}
            className="w-full sm:w-auto flex items-center gap-2"
          >
            {mainTab === "challan_scrutiny" ? (
              <div key="group-challan-scrutiny" className="grid grid-cols-2 w-full gap-2 sm:flex sm:w-auto sm:items-center sm:gap-1.5">
                <button
                  key="subtab-btn-scrutiny-perform"
                  type="button"
                  onClick={() => handleSelectScrutinySubTab("scrutiny_perform")}
                  className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    scrutinySubTab === "scrutiny_perform"
                      ? "bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 border border-slate-200 sm:border-transparent"
                  }`}
                >
                  <ClipboardCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="truncate">{t("चालान की जाँच", "Scrutiny Perform")}</span>
                </button>
                <button
                  key="subtab-btn-common-malpractices"
                  type="button"
                  onClick={() => handleSelectScrutinySubTab("common_malpractices")}
                  className={`flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
                    scrutinySubTab === "common_malpractices"
                      ? "bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 border border-slate-200 sm:border-transparent"
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="truncate">{t("सामान्य अनियमितताएँ", "Common Malpractices")}</span>
                </button>
              </div>
            ) : (
              <div key="group-courts" className="grid grid-cols-3 w-full gap-1.5 sm:flex sm:w-auto sm:items-center">
                <button
                  key="subtab-btn-bail-reply"
                  type="button"
                  onClick={() => handleSelectCourtsSubTab("bail_reply")}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg text-sm font-medium transition ${
                    courtsSubTab === "bail_reply"
                      ? "bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 border border-slate-200 sm:border-transparent"
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="truncate">{t("जमानत का जवाब", "Bail Reply")}</span>
                </button>
                <button
                  key="subtab-btn-status-report"
                  type="button"
                  onClick={() => handleSelectCourtsSubTab("status_report")}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg text-sm font-medium transition ${
                    courtsSubTab === "status_report"
                      ? "bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 border border-slate-200 sm:border-transparent"
                  }`}
                >
                  <FileCheck2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="truncate">{t("स्थिति रिपोर्ट", "Status Report")}</span>
                </button>
                <button
                  key="subtab-btn-court-other"
                  type="button"
                  onClick={() => handleSelectCourtsSubTab("other")}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-3 rounded-lg text-sm font-medium transition ${
                    courtsSubTab === "other"
                      ? "bg-indigo-50 text-indigo-700 font-semibold border border-indigo-200 shadow-xs"
                      : "text-slate-600 hover:bg-slate-100 border border-slate-200 sm:border-transparent"
                  }`}
                >
                  <FolderMinus className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="truncate">{t("अन्य", "Other")}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {mainTab === "challan_scrutiny" && scrutinySubTab === "scrutiny_perform" && (
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 sm:gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 absolute left-2.5 top-2.5 sm:top-2 text-slate-400" />
              <input
                type="text"
                placeholder="Search Scrutiny No, FIR, Police Station, IO..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-800"
              />
            </div>

            <div className="grid grid-cols-3 w-full sm:w-auto sm:flex items-center bg-slate-100 p-1 rounded-lg text-sm font-semibold text-slate-600">
              <button
                type="button"
                onClick={() => setStatusFilter("ALL")}
                className={`px-2.5 py-1.5 sm:py-1 rounded-md text-center transition-colors ${statusFilter === "ALL" ? "bg-white text-slate-900 shadow-2xs" : "hover:text-slate-900"}`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("PASSED")}
                className={`px-2.5 py-1.5 sm:py-1 rounded-md text-center transition-colors ${statusFilter === "PASSED" ? "bg-white text-emerald-800 shadow-2xs" : "hover:text-slate-900"}`}
              >
                Passed
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter("OBJECTION_RETURNED")}
                className={`px-2.5 py-1.5 sm:py-1 rounded-md text-center transition-colors ${statusFilter === "OBJECTION_RETURNED" ? "bg-white text-rose-800 shadow-2xs" : "hover:text-slate-900"}`}
              >
                Objections
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="flex w-full sm:w-auto items-center justify-center gap-1.5 px-4 py-2 text-sm font-bold text-white bg-[#0b192c] hover:bg-[#081225] rounded-lg shadow-2xs transition-colors"
            >
              <Plus className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              <span>New Scrutiny Performa</span>
            </button>
          </div>
        )}
        {mainTab === "challan_scrutiny" && scrutinySubTab === "common_malpractices" && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 absolute left-2.5 top-2.5 sm:top-2 text-slate-400" />
              <input
                type="text"
                placeholder="Search malpractice, statute, or remedy..."
                value={malpracticeSearch}
                onChange={(e) => setMalpracticeSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-sm bg-white rounded-lg border border-slate-200 focus:outline-none focus:ring-1 focus:ring-slate-800"
              />
            </div>

            <div className="grid grid-cols-3 w-full sm:w-auto sm:flex items-center bg-slate-100 p-1 rounded-lg text-sm font-semibold text-slate-600">
              {["ALL", "EVIDENCE", "REGISTRATION", "ARREST", "PROCEDURE"].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMalpracticeCategory(cat)}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    malpracticeCategory === cat ? "bg-white text-slate-900 shadow-2xs" : "hover:text-slate-900"
                  }`}
                >
                  {cat === "ALL" ? "All Categories" : cat}
                </button>
              ))}
            </div>

            <select
              value={malpracticeSeverity}
              onChange={(e) => setMalpracticeSeverity(e.target.value)}
              className="w-full sm:w-auto text-sm p-2 rounded-lg border border-slate-200 bg-white font-medium text-slate-700"
            >
              <option value="ALL">All Severities</option>
              <option value="CRITICAL">Critical Only</option>
              <option value="MAJOR">Major</option>
              <option value="PROCEDURAL">Procedural</option>
            </select>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="pt-1">
        {mainTab === "challan_scrutiny" && scrutinySubTab === "scrutiny_perform" && (
          <ScrutinyPerformView
            searchTerm={searchTerm}
            statusFilter={statusFilter}
            isModalOpen={isModalOpen}
            onCloseModal={() => setIsModalOpen(false)}
          />
        )}
        {mainTab === "challan_scrutiny" && scrutinySubTab === "common_malpractices" && (
          <CommonMalpracticesView
            searchTerm={malpracticeSearch}
            selectedCategory={malpracticeCategory}
            selectedSeverity={malpracticeSeverity}
          />
        )}
        {mainTab === "courts" && courtsSubTab === "bail_reply" && (
          <BailReplyView />
        )}
        {mainTab === "courts" && courtsSubTab === "status_report" && (
          <StatusReportView />
        )}
        {mainTab === "courts" && courtsSubTab === "other" && (
          <OtherCourtDocsView />
        )}
      </div>
    </div>
  );
}

export default function ProsecutionPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
          Loading Prosecution module...
        </div>
      }
    >
      <ProsecutionContent />
    </Suspense>
  );
}
