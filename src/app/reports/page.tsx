"use client";

import React, { useState, useEffect, useRef, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import { ReportTab, CrimeSitrepData } from "@/types/reports";
import type { IgpBriefing } from "@/lib/igpTemplate";
import { ReportsService } from "@/services/reportsService";
import { CrimeSitrepView } from "@/components/reports/CrimeSitrepView";
import { WeeklyDiaryWorkbook } from "@/components/reports/WeeklyDiaryWorkbook";
import { IgpPresentationView } from "@/components/reports/IgpPresentationView";
import { SavedReportsView } from "@/components/reports/SavedReportsView";
import { WysiwygA4DocumentCanvas } from "@/components/reports/WysiwygA4DocumentCanvas";
import { FileBarChart, RefreshCw, ShieldAlert, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from '@/context/AuthContext';

function ReportsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isHindi } = useLanguage();
  const { currentUser } = useAuth();

  const tabParam = searchParams.get("tab");
  const activeTab: ReportTab = useMemo((): ReportTab => {
    if (tabParam === "weekly_crime_diary" || tabParam === "WEEKLY CRIME DIARY") {
      return "WEEKLY CRIME DIARY";
    }
    if (tabParam === "igp_presentation" || tabParam === "IGP Meeting Presentation") {
      return "IGP Meeting Presentation";
    }
    if (tabParam === "saved_reports" || tabParam === "Saved Reports") {
      return "Saved Reports";
    }
    if (tabParam === "wysiwyg_a4_canvas" || tabParam === "WYSIWYG_A4_CANVAS") {
      return "WYSIWYG_A4_CANVAS";
    }
    return "CrimeSITREP_District";
  }, [tabParam]);

  const [sitrepData, setSitrepData] = useState<CrimeSitrepData | null>(null);
  const [igpData, setIgpData] = useState<IgpBriefing | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAuditing, setIsAuditing] = useState(false);

  // Pull the shared PostgreSQL saved-reports list, then refresh the local view.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { syncSavedReportsFromDb } = await import("@/services/reportsService");
      const remote = await syncSavedReportsFromDb();
      if (!cancelled && remote) window.dispatchEvent(new Event("cms-reports-updated"));
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [auditSuccess, setAuditSuccess] = useState(false);
  const [loadErrors, setLoadErrors] = useState<Partial<Record<ReportTab, string>>>({});
  const loadGeneration = useRef(0);

  const loadData = async () => {
    const generation = ++loadGeneration.current;
    setIsLoading(true);
    setLoadErrors({});
    try {
      const [sitrep, igp] = await Promise.allSettled([
        ReportsService.getCrimeSitrep(undefined, undefined, currentUser.district),
        ReportsService.getIgpPresentationData(),
      ]);
      if (generation !== loadGeneration.current) return;
      setSitrepData(sitrep.status === 'fulfilled' ? sitrep.value : null);
      setIgpData(igp.status === 'fulfilled' ? igp.value : null);
      const errors: Partial<Record<ReportTab, string>> = {};
      for (const [tab, result] of [['CrimeSITREP_District', sitrep], ['IGP Meeting Presentation', igp]] as const) {
        if (result.status === 'rejected') {
          console.error(`Failed to load ${tab}`, result.reason);
          errors[tab] = 'Report load nahi ho saki. Connection / data service check karke Retry karein.';
        }
      }
      setLoadErrors(errors);
    } catch (e) {
      console.error("Failed to load reports data", e);
      if (generation === loadGeneration.current) {
        setLoadErrors({
          'CrimeSITREP_District': 'Reports could not be loaded. Please retry.',
          'WEEKLY CRIME DIARY': 'Reports could not be loaded. Please retry.',
          'IGP Meeting Presentation': 'Reports could not be loaded. Please retry.'
        });
      }
    } finally {
      if (generation === loadGeneration.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => { loadGeneration.current++; };
  }, [currentUser.id, currentUser.district, currentUser.stationName]);

  const handleAuditLive = async () => {
    setIsAuditing(true);
    setAuditSuccess(false);
    await loadData();
    setTimeout(() => {
      setIsAuditing(false);
      setAuditSuccess(true);
      setTimeout(() => setAuditSuccess(false), 3000);
    }, 400);
  };

  const handleGenerateAndSaveSITREP = async () => {
    const generated = await ReportsService.generateAndSaveCrimeSitrep(currentUser.district);
    setSitrepData(generated.data as CrimeSitrepData);
  };

  const handleLoadSavedSitrep = (savedData: CrimeSitrepData) => {
    setSitrepData(savedData);
    router.replace(`/reports?tab=crime_sitrep`);
  };

  const handleTabChange = (tab: ReportTab) => {
    const paramVal =
      tab === "WEEKLY CRIME DIARY"
        ? "weekly_crime_diary"
        : tab === "IGP Meeting Presentation"
        ? "igp_presentation"
        : tab === "Saved Reports"
        ? "saved_reports"
        : "crime_sitrep";
    router.replace(`/reports?tab=${paramVal}`);
  };

  return (
    <div className="space-y-4 pb-14 text-slate-800">
      {/* Hallmark Swiss-Grid Banner Header */}
      <div className="bg-white border border-[#b7c1d4] px-3.5 py-2.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 bg-[#203c88] text-white flex items-center justify-center shrink-0">
            <FileBarChart className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#203c88] bg-[#eef1ff] px-2 py-0.5 border border-[#a8b5d1]">
                OFFICIAL RECORD · {sitrepData?.district || "PANIPAT"} DISTRICT
              </span>
              <span className="text-xs text-slate-500 font-mono">
                HARYANA POLICE
              </span>
            </div>
          </div>
        </div>

        {/* Live Database Audit Control (moved into CrimeSITREP toolbar on that tab) */}
        {activeTab !== "CrimeSITREP_District" && (
          <div className="flex items-center gap-3">
            {auditSuccess && (
              <div className="flex items-center gap-1.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-300 px-3 py-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span className="font-medium">Audit complete. Live records synchronized.</span>
              </div>
            )}
            <button
              onClick={handleAuditLive}
              disabled={isAuditing}
              className="flex items-center gap-2 px-4 py-2 border border-[#203c88] bg-[#203c88] text-white text-xs font-semibold hover:bg-[#172e70] active:bg-[#0f1f4d] disabled:opacity-50 transition-colors cursor-pointer"
              title="Execute live audit against registered FIRs and GD records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isAuditing ? "animate-spin" : ""}`} />
              <span>{isAuditing ? "Auditing Database..." : "Audit Portal Data"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Report sections (Crime SITREP, Weekly Crime Diary, IGP Meeting Presentation,
          Saved Reports, A4 Document Canvas) are selected from the sidebar under
          Reports; the page itself only renders the section named by ?tab= */}

      {/* Main Content Area */}
      {isLoading && activeTab !== 'WEEKLY CRIME DIARY' ? (
        <div className="bg-white p-14 text-center border border-[#b7c1d4] text-slate-600 text-xs">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-3 text-[#203c88]" />
          <p className="font-semibold text-sm text-[#203c88]">Auditing Police Registers & Compiling Crime SITREP...</p>
          <p className="text-slate-500 mt-1">Cross-referencing verified arrest logs, recoveries, and disposal dates.</p>
        </div>
      ) : (
        <>
          {loadErrors[activeTab] && (
            <div role="alert" className="bg-rose-50 border border-rose-300 p-4 text-sm text-rose-900 flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{loadErrors[activeTab]}</p>
                <button
                  type="button"
                  className="mt-2 text-xs font-bold text-rose-800 underline hover:text-rose-950"
                  onClick={() => void loadData()}
                >
                  Retry live database audit
                </button>
              </div>
            </div>
          )}

          {activeTab === "CrimeSITREP_District" && sitrepData && (
            <CrimeSitrepView
              data={sitrepData}
              onGenerateAndSave={handleGenerateAndSaveSITREP}
              onSaveReport={(updated) => setSitrepData(updated)}
              onNavigateToSaved={() => handleTabChange("Saved Reports")}
              onAuditLive={handleAuditLive}
              isAuditing={isAuditing}
              auditSuccess={auditSuccess}
            />
          )}

          {activeTab === "WEEKLY CRIME DIARY" && (
            <WeeklyDiaryWorkbook key={currentUser.id} />
          )}

          {activeTab === "IGP Meeting Presentation" && igpData && (
            <IgpPresentationView key={currentUser.id+igpData.district+igpData.cutoff} data={igpData} />
          )}

          {activeTab === "Saved Reports" && (
            <SavedReportsView onLoadSitrepReport={handleLoadSavedSitrep} />
          )}

          {activeTab === "WYSIWYG_A4_CANVAS" && (
            <WysiwygA4DocumentCanvas />
          )}
        </>
      )}
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500 text-center font-mono">INITIALIZING POLICE REPORT CONSOLE...</div>}>
      <ReportsContent />
    </Suspense>
  );
}
