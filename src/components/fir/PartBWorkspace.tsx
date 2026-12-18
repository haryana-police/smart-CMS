"use client";
import { finalReportClient } from "@/services/finalReportClient";
import { finalReportChiState } from "@/lib/finalReport";
import { formatPoliceRank } from "@/lib/complaintFormatters";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  FileCheck2,
  FileText,
  Search,
  Filter,
  Calendar,
  Clock,
  ArrowRight,
  Eye,
  CheckCircle2,
  AlertCircle,
  Scale,
  Send,
  Building2,
  User,
  ShieldAlert,
  ChevronRight,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  UserCheck,
  X,
  Check,
  Gavel,
  Paperclip,
  RotateCcw,
  Plus,
  Edit3,
  Trash2,
  Table2,
} from "lucide-react";
import { firPersistence, persistentFirService as firService } from "@/services/persistentFirService";
import { FIRItem, ChallanMode, ChallanType } from "@/types";
import { formatDate, getTodayIsoIST } from "@/lib/utils";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { canManageLegacyChallan, isFirVisibleToUser } from "@/lib/firIntegrity";
import { ActsSectionsHoverTooltip } from "@/components/fir/ActsSectionsHoverTooltip";
import { useSupervisoryStation } from "@/hooks/useSupervisoryStation";

// 3 Authoritative Tabs as per Specification
export type PartBTab = "PARTIAL" | "UNDER_CHECKING" | "REOPEN";

interface TabConfig {
  key: PartBTab;
  title: string;
  hindiTitle: string;
  badge: string;
  badgeColor: string;
  desc: string;
  actionName: string;
}

const TAB_CONFIGS: Record<PartBTab, TabConfig> = {
  PARTIAL: {
    key: "PARTIAL",
    title: "Partial",
    hindiTitle: "à¤†à¤‚à¤¶à¤¿à¤• à¤šà¤¾à¤²à¤¾à¤¨ (Partial Challan)",
    badge: "Pending Final Challan",
    badgeColor: "bg-blue-50 text-blue-800 border-blue-200",
    desc: "à¤µà¥‡ FIR à¤œà¤¿à¤¨à¤•à¤¾ à¤†à¤‚à¤¶à¤¿à¤• à¤šà¤¾à¤²à¤¾à¤¨ (Partial Challan) à¤¨à¥à¤¯à¤¾à¤¯à¤¾à¤²à¤¯ à¤®à¥‡à¤‚ à¤ªà¥à¤°à¤¸à¥à¤¤à¥à¤¤ à¤¹à¥‹ à¤šà¥à¤•à¤¾ à¤¹à¥ˆ à¤”à¤° à¤…à¤—à¥à¤°à¤¿à¤® à¤µà¤¿à¤µà¥‡à¤šà¤¨à¤¾ (Further Investigation u/s 193(9) BNSS) à¤œà¤¾à¤°à¥€ à¤¹à¥ˆà¥¤",
    actionName: "Prepare Supplementary Challan",
  },
  UNDER_CHECKING: {
    key: "UNDER_CHECKING",
    title: "Under checking",
    hindiTitle: "à¤œà¤¾à¤‚à¤š / à¤¸à¤®à¥€à¤•à¥à¤·à¤¾à¤§à¥€à¤¨ (Challan Issued)",
    badge: "Awaiting Court Submission",
    badgeColor: "bg-amber-50 text-amber-800 border-amber-200",
    desc: "à¤µà¥‡ FIR à¤œà¤¿à¤¨à¤•à¤¾ à¤šà¤¾à¤²à¤¾à¤¨ (Initial à¤…à¤¥à¤µà¤¾ Supplementary) à¤¤à¥ˆà¤¯à¤¾à¤° / à¤¨à¤¿à¤°à¥à¤—à¤¤ à¤¹à¥‹ à¤šà¥à¤•à¤¾ à¤¹à¥ˆ à¤”à¤° à¤¨à¥à¤¯à¤¾à¤¯à¤¾à¤²à¤¯ à¤®à¥‡à¤‚ à¤ªà¥à¤°à¤¸à¥à¤¤à¥à¤¤à¤¿ à¤¹à¥‡à¤¤à¥ à¤ªà¥à¤°à¤•à¥à¤°à¤¿à¤¯à¤¾à¤§à¥€à¤¨ à¤¹à¥ˆà¥¤",
    actionName: "Record Court Submission",
  },
  REOPEN: {
    key: "REOPEN",
    title: "Re-open",
    hindiTitle: "à¤ªà¥à¤¨à¤ƒ à¤–à¥à¤²à¥€ à¤«à¤¾à¤‡à¤²à¥‡à¤‚ (Reopened Cases)",
    badge: "Further Investigation Active",
    badgeColor: "bg-purple-50 text-purple-800 border-purple-200",
    desc: "à¤¨à¥à¤¯à¤¾à¤¯à¤¾à¤²à¤¯ à¤•à¥‡ à¤†à¤¦à¥‡à¤¶ / à¤¸à¤•à¥à¤·à¤® à¤ªà¥à¤°à¤¾à¤§à¤¿à¤•à¤¾à¤°à¥€ à¤•à¥‡ à¤¨à¤¿à¤°à¥à¤¦à¥‡à¤¶à¤¾à¤¨à¥à¤¸à¤¾à¤° à¤ªà¥à¤¨à¤ƒ à¤–à¥à¤²à¥€ à¤«à¤¾à¤‡à¤²à¥‡à¤‚à¥¤ à¤šà¤¾à¤²à¤¾à¤¨ à¤¨à¤¿à¤°à¥à¤—à¤¤ à¤¹à¥‹à¤¤à¥‡ à¤¹à¥€ à¤¯à¤¹ à¤•à¥‡à¤¸ 'Under checking' à¤®à¥‡à¤‚ à¤šà¤²à¤¾ à¤œà¤¾à¤à¤—à¤¾à¥¤",
    actionName: "Prepare Challan",
  },
};

function approvedReport(fir: FIRItem) {
  return fir.reports?.find(report => report.finalReportWorkflow?.state === "UNDER_CHECKING" &&
    (!fir.finalReportAppliedKey || fir.finalReportAppliedKey === `${report.id}:${report.versionNumber}:UNDER_CHECKING`));
}

function pendingChallan(fir: FIRItem) {
  return fir.challanRecords?.find(record => !record.submittedToCourt &&
    (!fir.pendingChallanId || record.id === fir.pendingChallanId));
}

function FIRPartBContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const { matchesSupervisoryStation } = useSupervisoryStation();
  // Assigning an Investigating Officer is the SHO's own power (PPR 22.48/22.49).
  const isSho = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";
  const isDevAdmin = currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";

  const tabParam = searchParams.get("tab")?.toUpperCase();
  const initialTab: PartBTab =
    tabParam === "UNDER_CHECKING" || tabParam === "UNDER-CHECKING" || tabParam === "CHECKING"
      ? "UNDER_CHECKING"
      : tabParam === "REOPEN" || tabParam === "RE-OPEN"
      ? "REOPEN"
      : "PARTIAL";

  const [activeTab, setActiveTab] = useState<PartBTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [firs, setFirs] = useState<FIRItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [submissionError, setSubmissionError] = useState("");
  const [submissionResult, setSubmissionResult] = useState<{ message: string; complete: boolean }>();
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedStation, setSelectedStation] = useState<string>("ALL");
  const [firDateSort, setFirDateSort] = useState<"asc" | "desc">("desc");

  // Court Submission Modal State (For Under checking tab)
  const [submittingFir, setSubmittingFir] = useState<FIRItem | null>(null);
  const submittingReport = submittingFir ? approvedReport(submittingFir) : undefined;
  const submittingChallan = submittingFir ? pendingChallan(submittingFir) : undefined;
  const willComplete = submittingReport
    ? finalReportChiState(submittingReport.finalReportData) === "COMPLETED"
    : submittingChallan?.challanMode === "COMPLETE";
  const [courtReceiptNo, setCourtReceiptNo] = useState("");
  const [submissionRemarks, setSubmissionRemarks] = useState("");
  const [isSubmittingCourt, setIsSubmittingCourt] = useState(false);

  // Prepare Challan Modal State (Quick issuance from Partial / Re-open tab)
  const [challanModalFir, setChallanModalFir] = useState<FIRItem | null>(null);
  const [challanMode, setChallanMode] = useState<ChallanMode>("COMPLETE");
  const [challanCourtName, setChallanCourtName] = useState("");
  const [challanBriefFacts, setChallanBriefFacts] = useState("");
  const [isIssuingChallan, setIsIssuingChallan] = useState(false);

  // Assign IO Modal State
  const [assignIoFir, setAssignIoFir] = useState<FIRItem | null>(null);
  const [ioRoster, setIoRoster] = useState<Array<{ id: string; fullName?: string; name?: string; rank?: string; pno?: string; beltNumber?: string; upc?: string; phone?: string }>>([]);
  const [selectedIoId, setSelectedIoId] = useState("");
  const [ioDirections, setIoDirections] = useState("");
  const [isAssigningIo, setIsAssigningIo] = useState(false);

  const openAssignIoModal = async (fir: FIRItem) => {
    if (!isSho) return;
    setAssignIoFir(fir);
    setSelectedIoId("");
    setIoDirections("");
    try {
      const res = await fetch(
        `/api/fir/io-roster?station=${encodeURIComponent(fir.policeStation)}&district=${encodeURIComponent(fir.district || "Panipat")}`
      );
      if (res.ok) {
        const data = await res.json();
        setIoRoster(Array.isArray(data.officers) ? data.officers : Array.isArray(data) ? data : []);
      }
    } catch {
      setIoRoster([]);
    }
  };

  const handleAssignIo = async () => {
    if (!isSho || !assignIoFir || !selectedIoId) return;
    const officer = ioRoster.find((o) => o.id === selectedIoId);
    if (!officer) return;
    const ioName = officer.fullName || officer.name || "IO";
    const ioRank = officer.rank || "IO";
    setIsAssigningIo(true);
    try {
      // Same write path as the FIR profile: the server accepts an IO assignment only from the SHO.
      const updated = await firService.assignIo(
        assignIoFir.id,
        officer.id,
        ioName,
        ioRank,
        ioDirections.trim() || undefined,
        currentUser.name,
        { pno: officer.pno || officer.upc || "", beltNumber: officer.beltNumber || officer.upc, phone: officer.phone || "" }
      );
      setFirs((prev) =>
        prev.map((f) => (f.id === assignIoFir.id ? updated || { ...f, assignedIoId: officer.id, assignedIoName: ioName, assignedIoRank: ioRank } : f))
      );
      setAssignIoFir(null);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not assign the Investigating Officer.");
    } finally {
      setIsAssigningIo(false);
    }
  };

  const fetchFirs = () => {
    setLoading(true);
    try {
      if (firPersistence.getError()) throw new Error(firPersistence.getError());
      const data = firService.getAllFirs();
      setLoadError("");
      setFirs(data);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load cases.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFirs();
    const unsub = firService.subscribe(() => {
      fetchFirs();
    });
    const unsubscribePersistence = firPersistence.subscribe(fetchFirs);
    return () => { unsub(); unsubscribePersistence(); };
  }, []);

  // Update URL param via Next.js router so browser navigation & F5 stay in sync
  const handleTabChange = (newTab: PartBTab) => {
    setActiveTab(newTab);
    const params = new URLSearchParams(searchParams.toString());
    params.set("section", "part-b");
    params.set("tab", newTab.toLowerCase());
    router.replace(`/fir/ui?${params.toString()}`, { scroll: false });
  };

  // Role & Jurisdiction Visibility
  const visibleFirs = useMemo(() => {
    return firs.filter((fir) => isFirVisibleToUser(currentUser, fir) && matchesSupervisoryStation(currentUser?.role, fir.policeStation));
  }, [firs, currentUser, matchesSupervisoryStation]);

  // Tab Scoped Counts (Exclusive Partitioning across Part B)
  const counts = useMemo(() => {
    const partial = visibleFirs.filter((f) => f.trackingState === "PART_B_PARTIAL").length;
    const underChecking = visibleFirs.filter((f) => f.trackingState === "PART_B_UNDER_CHECKING").length;
    const reopen = visibleFirs.filter((f) => f.trackingState === "PART_B_REOPEN").length;
    return { partial, underChecking, reopen };
  }, [visibleFirs]);

  // Tab Specific Filtered Items
  const currentTabFirs = useMemo(() => {
    const targetTrackingState =
      activeTab === "PARTIAL"
        ? "PART_B_PARTIAL"
        : activeTab === "UNDER_CHECKING"
        ? "PART_B_UNDER_CHECKING"
        : "PART_B_REOPEN";

    const filtered = visibleFirs.filter((fir) => {
      // 1. Authoritative Tracking State match
      if (fir.trackingState !== targetTrackingState) {
        return false;
      }

      // 2. Station Filter
      if (selectedStation !== "ALL" && fir.policeStation !== selectedStation) {
        return false;
      }

      // 3. Date Range Filter (From - To)
      if (dateFrom || dateTo) {
        const firDateStr = (fir.firDate || fir.incidentDateFrom || "").slice(0, 10);
        if (dateFrom && firDateStr && firDateStr < dateFrom) {
          return false;
        }
        if (dateTo && firDateStr && firDateStr > dateTo) {
          return false;
        }
      }

      // 4. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesNo = fir.firNumber.toLowerCase().includes(q);
        const matchesComplainant = fir.complainantName.toLowerCase().includes(q);
        const matchesIo = (fir.assignedIoName || "").toLowerCase().includes(q);
        const matchesActs = fir.actsAndSections.toLowerCase().includes(q);
        const matchesAccused = fir.accusedList?.some((a) => a.name.toLowerCase().includes(q)) ?? false;
        const matchesChallanNo = fir.challanRecords?.some((c) => c.challanNumber.toLowerCase().includes(q)) ?? false;
        return matchesNo || matchesComplainant || matchesIo || matchesActs || matchesAccused || matchesChallanNo;
      }

      return true;
    });

    if (!firDateSort) return filtered;

    return [...filtered].sort((a, b) => {
      const parseFir = (num: string) => {
        const m = String(num || "").match(/(\d+)\s*\/\s*(\d+)/);
        if (!m) return { year: 0, seq: 0 };
        return { seq: parseInt(m[1], 10) || 0, year: parseInt(m[2], 10) || 0 };
      };
      const pa = parseFir(a.firNumber);
      const pb = parseFir(b.firNumber);
      const cmp = pa.year !== pb.year ? pa.year - pb.year : pa.seq - pb.seq;
      return firDateSort === "asc" ? cmp : -cmp;
    });
  }, [visibleFirs, activeTab, selectedStation, searchQuery, dateFrom, dateTo, firDateSort]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(200);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setPageSize(25);
    }
  }, []);
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, selectedStation, searchQuery, dateFrom, dateTo, firDateSort, pageSize]);
  const totalPages = Math.max(1, Math.ceil(currentTabFirs.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedTabFirs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return currentTabFirs.slice(start, start + pageSize);
  }, [currentTabFirs, safePage, pageSize]);

  // Police Station list for filter
  const policeStations = useMemo(() => {
    const set = new Set<string>();
    visibleFirs.forEach((f) => {
      if (f.policeStation) set.add(f.policeStation);
    });
    return Array.from(set);
  }, [visibleFirs]);

  // Handle Recording Court Submission (From Under Checking)
  const handleConfirmCourtSubmission = async () => {
    if (!submittingFir) return;
    if (!submittingReport && !canManageLegacyChallan(currentUser, submittingFir, "submit")) {
      setSubmissionError("Your role cannot record this court submission.");
      return;
    }
    if (submittingReport && !courtReceiptNo.trim()) {
      setSubmissionError("Enter the CHI number.");
      return;
    }
    setIsSubmittingCourt(true);
    setSubmissionError("");
    try {
      let complete: boolean;
      if (submittingReport) {
        const saved = await finalReportClient.submitChi(submittingReport, submittingFir.id, currentUser.id, courtReceiptNo.trim());
        if (saved.finalReportWorkflow?.state !== "COMPLETED" && saved.finalReportWorkflow?.state !== "PARTIAL") {
          throw new Error("CHI submission was not confirmed. Refresh and try again.");
        }
        complete = saved.finalReportWorkflow?.state === "COMPLETED";
      } else {
        if (!submittingChallan) throw new Error("No pending challan is available. Refresh the list.");
        const saved = await firService.recordCourtSubmission({
          firId: submittingFir.id,
          challanId: submittingChallan.id,
          submittedBy: `${currentUser.name} (${currentUser.role})`,
          courtReceiptNo: courtReceiptNo.trim() || undefined,
          remarks: submissionRemarks.trim() || undefined,
        });
        if ((saved?.trackingState !== "COMPLETED" && saved?.trackingState !== "PART_B_PARTIAL") ||
          !saved.challanRecords?.some(record => record.id === submittingChallan.id && record.submittedToCourt)) {
          throw new Error("Court submission was not recorded. Refresh and try again.");
        }
        complete = saved.trackingState === "COMPLETED";
      }
      setSubmissionResult({ message: submittingReport ? "CHI saved." : "Court submission recorded.", complete });
      setSubmittingFir(null);
      setCourtReceiptNo("");
      setSubmissionRemarks("");
      fetchFirs();
    } catch (error) {
      setSubmissionError(error instanceof Error ? error.message : "Could not record the submission.");
    } finally {
      setIsSubmittingCourt(false);
    }
  };

  // Handle Issuing Challan (From Re-open or Partial)
  const handleConfirmIssueChallan = async () => {
    if (!challanModalFir || !canManageLegacyChallan(currentUser, challanModalFir, "prepare")) return;
    const courtName = challanCourtName.trim();
    if (!courtName) {
      alert("Enter the court name before issuing the challan.");
      return;
    }
    setIsIssuingChallan(true);
    try {
      await firService.issueChallan({
        firId: challanModalFir.id,
        challanMode,
        courtName,
        issuedBy: `${currentUser.name} (${currentUser.role})`,
        issuedByRank: currentUser.rankDisplay || "IO",
        briefFacts: challanBriefFacts.trim() || undefined,
      });

      setChallanModalFir(null);
      setChallanBriefFacts("");
      fetchFirs();
      // Move to Under Checking tab where the issued challan now resides
      handleTabChange("UNDER_CHECKING");
    } catch (e: any) {
      alert("Error issuing challan: " + (e?.message || e));
    } finally {
      setIsIssuingChallan(false);
    }
  };

  const currentConfig = TAB_CONFIGS[activeTab];

  // The toolbar (Part B sub-tabs, search, date range) is rendered into the UI page
  // header so it sits on the same row as the page title instead of below it.
  const [chipsSlot, setChipsSlot] = useState<HTMLElement | null>(null);
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setChipsSlot(document.getElementById("partb-chips-slot"));
    setToolsSlot(document.getElementById("partb-tools-slot"));
  }, []);

  const chipsBlock = (
          <div className="grid grid-cols-3 lg:inline-flex items-center p-0.5 sm:p-1 bg-slate-100/90 rounded-xl border border-slate-200/80 gap-1 w-full lg:w-auto shrink-0">
            <button
              type="button"
              onClick={() => handleTabChange("PARTIAL")}
              className={`px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "PARTIAL"
                  ? "bg-white text-blue-800 shadow-2xs border border-slate-200"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <span>{TAB_CONFIGS.PARTIAL.title}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  activeTab === "PARTIAL"
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {counts.partial}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("UNDER_CHECKING")}
              className={`px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "UNDER_CHECKING"
                  ? "bg-white text-amber-900 shadow-2xs border border-slate-200"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <span className="sm:hidden">Checking</span>
              <span className="hidden sm:inline">{TAB_CONFIGS.UNDER_CHECKING.title}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  activeTab === "UNDER_CHECKING"
                    ? "bg-amber-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {counts.underChecking}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("REOPEN")}
              className={`px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap ${
                activeTab === "REOPEN"
                  ? "bg-white text-purple-900 shadow-2xs border border-slate-200"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
              }`}
            >
              <span>{TAB_CONFIGS.REOPEN.title}</span>
              <span
                className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold ${
                  activeTab === "REOPEN"
                    ? "bg-purple-600 text-white"
                    : "bg-slate-200 text-slate-700"
                }`}
              >
                {counts.reopen}
              </span>
            </button>
          </div>
  );
  const toolsBlock = (
          <div className="cms-fir-toolbar flex flex-wrap items-center gap-1.5 sm:gap-2 flex-1 lg:justify-end min-w-0 w-full lg:w-auto">
            <div className="flex items-center gap-1.5 w-full max-[440px]:pr-[100px] sm:w-auto sm:flex-1 min-w-0 lg:max-w-[280px]">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Part B FIRs..."
                  className="w-full h-10 lg:h-auto pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-800"
                />
              </div>

            </div>

            <div className="flex flex-nowrap items-center gap-1.5 w-full sm:w-auto min-w-0 shrink-0">
              <div className="flex items-center gap-1 flex-1 min-w-0 sm:flex-initial">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0">From:</span>
                <div className="flex-1 min-w-0 sm:w-[128px] sm:flex-initial">
                  <DatePickerDDMMYYYY
                    size="sm"
                    value={dateFrom}
                    max={dateTo || getTodayIsoIST()}
                    onValueChange={(val) => setDateFrom(val)}
                    title="Date From (DD/MM/YYYY)"
                    className="bg-white border-slate-200 shadow-2xs hover:border-slate-300"
                  />
                </div>
              </div>

              <span className="text-slate-300 font-light shrink-0">|</span>

              <div className="flex items-center gap-1 flex-1 min-w-0 sm:flex-initial">
                <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0">To:</span>
                <div className="flex-1 min-w-0 sm:w-[128px] sm:flex-initial">
                  <DatePickerDDMMYYYY
                    size="sm"
                    value={dateTo}
                    min={dateFrom || undefined}
                    max={getTodayIsoIST()}
                    onValueChange={(val) => setDateTo(val)}
                    title="Date To (DD/MM/YYYY)"
                    className="bg-white border-slate-200 shadow-2xs hover:border-slate-300"
                  />
                </div>
              </div>

              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("");
                    setDateTo("");
                  }}
                  title="Clear date filter"
                  className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded-md transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
  );


  return (
    <div className="w-full space-y-2 pb-8">
      {chipsSlot && toolsSlot ? (
        <>
          {createPortal(chipsBlock, chipsSlot)}
          {createPortal(toolsBlock, toolsSlot)}
        </>
      ) : (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 sm:gap-3">
          {chipsBlock}
          {toolsBlock}
        </div>
      )}


      {/* Case List Content */}
      {loadError && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">Could not load current cases. {loadError} <button type="button" className="underline" onClick={() => { setLoading(true); void firPersistence.refresh().catch(() => {}).finally(fetchFirs); }}>Retry</button></div>}
      {submissionResult && <div role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{submissionResult.message} <Link className="underline" href={submissionResult.complete ? "/fir" : "/fir/ui?section=part-b&tab=partial"} onClick={submissionResult.complete ? undefined : event => { event.preventDefault(); handleTabChange("PARTIAL"); }}>{submissionResult.complete ? "Open FIR Register" : "Open Part B → Partial"}</Link></div>}
      {loading ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-slate-200">
          <RefreshCw className="w-6 h-6 animate-spin text-slate-400 mx-auto mb-2" />
          <p className="text-xs text-slate-500 font-medium">Loading Part B records...</p>
        </div>
      ) : currentTabFirs.length === 0 ? (
        <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 space-y-2">
          <FileCheck2 className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {!loadError && activeTab === "PARTIAL" && "There are currently no cases with a pending partial supplementary investigation."}
            {!loadError && activeTab === "UNDER_CHECKING" && "No issued challans are currently waiting for court submission."}
            {!loadError && activeTab === "REOPEN" && "No completed cases have been reopened. Re-open action is available on the Complete cases page."}
          </p>
        </div>
      ) : (
        <div className="space-y-3 min-w-0">
          {/* Mobile Part B Cards (< md) */}
          <div className="hidden space-y-2.5">
            {paginatedTabFirs.map((fir) => {
              const reviewReport = approvedReport(fir);
              return (
                <div
                  key={fir.id}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("button, a")) return;
                    router.push(`/fir/${fir.id}?from=part-b&partBTab=${activeTab}`);
                  }}
                  className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs space-y-2 text-xs cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={`/fir/${fir.id}?from=part-b&partBTab=${activeTab}`}
                      className="font-mono text-xs font-extrabold text-red-700 hover:underline"
                    >
                      {fir.firNumber}
                    </Link>
                    <span className="text-[11px] font-semibold text-slate-600">{formatDate(fir.firDate)}</span>
                  </div>
                  <div className="font-bold text-slate-900 truncate">{fir.policeStation || "—"}</div>
                  <div className="text-[11px] text-slate-600 truncate">
                    Complainant: <span className="font-semibold text-slate-800">{fir.complainantName || "—"}</span>
                  </div>
                  {fir.actsAndSections && (
                    <div className="text-[11px] text-slate-700 line-clamp-2">
                      <span className="font-bold text-slate-900">Sections: </span>
                      {fir.actsAndSections}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    {fir.assignedIoName ? (
                      <span className="text-[11px] font-bold text-blue-800 truncate">
                        IO: {fir.assignedIoName}
                      </span>
                    ) : isSho ? (
                      <button
                        type="button"
                        onClick={() => openAssignIoModal(fir)}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        Assign IO
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-500">Unassigned</span>
                    )}
                    <div className="flex items-center gap-2 ml-auto">
                      {activeTab === "UNDER_CHECKING" && (reviewReport ? reviewReport.createdBy === currentUser.id || currentUser.role === "SHO" : canManageLegacyChallan(currentUser, fir, "submit") && pendingChallan(fir)) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSubmittingFir(fir);
                            setSubmissionError("");
                            setCourtReceiptNo("");
                            setSubmissionRemarks("");
                          }}
                          className="min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 text-white"
                        >
                          <Gavel className="w-3.5 h-3.5" />
                          <span>{reviewReport ? "Submit CHI" : "Court Submit"}</span>
                        </button>
                      )}
                      {(activeTab === "PARTIAL" || activeTab === "REOPEN") && canManageLegacyChallan(currentUser, fir, "prepare") && (
                        <Link
                          href={`/fir-workspace/drafts?firId=${encodeURIComponent(fir.id)}`}
                          className={`min-h-[40px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white ${
                            activeTab === "REOPEN" ? "bg-purple-700" : "bg-blue-600"
                          }`}
                        >
                          <span>Challan</span>
                        </Link>
                      )}
                      <Link
                        href={`/fir/${fir.id}?from=part-b&partBTab=${activeTab}`}
                        className="min-h-[40px] inline-flex items-center px-2.5 rounded-lg border border-slate-200 font-bold text-slate-700"
                      >
                        Open →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="block cms-fir-table bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-x-auto">
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-xs text-slate-700">
              <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-700 border-b border-slate-200">
                <tr>
                  <th
                    className="px-4 py-3 cursor-pointer select-none hover:text-slate-900 transition-colors whitespace-nowrap"
                    onClick={() => setFirDateSort((prev) => (prev === "asc" ? "desc" : "asc"))}
                    title="Click to sort by FIR Date (Ascending / Descending)"
                  >
                    <span className="inline-flex items-center gap-1">
                      FIR Number
                      <span className="text-[10px] text-slate-400">
                        {firDateSort === "asc" ? "↑" : firDateSort === "desc" ? "↓" : "⇅"}
                      </span>
                    </span>
                  </th>
                  <th className="px-4 py-3">Station</th>
                  <th className="px-4 py-3">Complainant / Accused</th>
                  <th className="px-4 py-3">Acts &amp; Sections</th>
                  <th className="px-4 py-3">Assigned IO</th>
                  <th className="w-px px-3 py-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedTabFirs.map((fir, index) => {
                  const reviewReport = approvedReport(fir);

                  return (
                    <tr
                      key={fir.id}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button, a")) return;
                        router.push(`/fir/${fir.id}?from=part-b&partBTab=${activeTab}`);
                      }}
                      className="hover:bg-slate-50/60 transition-colors cursor-pointer"
                    >
                      <td className="px-4 py-3 align-top font-mono text-xs font-bold text-red-700">
                        <Link href={`/fir/${fir.id}?from=part-b&partBTab=${activeTab}`} className="hover:text-blue-600 hover:underline">
                          {fir.firNumber}
                        </Link>
                        <span className="block text-[10px] text-slate-400 font-sans font-normal">
                          {formatDate(fir.firDate)}
                        </span>
                        {fir.previouslyReopened && (
                          <span className="inline-block mt-0.5 text-[9px] font-mono px-1 rounded bg-purple-50 text-purple-700 border border-purple-200">
                            Previously Reopened
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="text-xs font-semibold leading-tight text-slate-800">
                          {fir.policeStation || "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="max-w-[230px] truncate font-bold text-slate-900">
                          {fir.complainantName}
                        </div>
                        <div className="max-w-[230px] truncate text-[10px] text-slate-500">
                          Accused: {fir.accusedList?.map((a) => a.name).join(", ") || "Unknown"}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top text-xs font-bold text-slate-800">
                        <ActsSectionsHoverTooltip
                          actsAndSections={fir.actsAndSections}
                          actsAndSectionsList={fir.actsAndSectionsList}
                          firNumber={fir.firNumber}
                          className="line-clamp-2"
                        />
                      </td>

                      <td className="px-4 py-3 align-top">
                        {fir.assignedIoName ? (
                          <>
                          <span className="font-medium text-slate-900 block truncate max-w-[175px]">
                              {fir.assignedIoName}
                            </span>
                            <span className="text-[10px] text-slate-400 block font-mono">
                              {formatPoliceRank(fir.assignedIoRank) || "IO"}
                            </span>
                          </>
                        ) : isSho ? (
                          <button
                            type="button"
                            onClick={() => openAssignIoModal(fir)}
                            className="px-3 py-1.5 text-[11px] font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-2xs"
                          >
                            Assign
                          </button>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Unassigned
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {activeTab === "UNDER_CHECKING" && (reviewReport ? reviewReport.createdBy === currentUser.id || currentUser.role === "SHO" : canManageLegacyChallan(currentUser, fir, "submit") && pendingChallan(fir)) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSubmittingFir(fir);
                              setSubmissionError("");
                              setCourtReceiptNo("");
                              setSubmissionRemarks("");
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs cursor-pointer transition-colors"
                          >
                            <Gavel className="w-3.5 h-3.5" />
                            <span>{reviewReport ? "Submit CHI" : "Record Court Submission"}</span>
                          </button>
                        )}

                        {activeTab === "PARTIAL" && canManageLegacyChallan(currentUser, fir, "prepare") && (
                          <Link
                            href={`/fir-workspace/drafts?firId=${encodeURIComponent(fir.id)}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-xs cursor-pointer transition-colors"
                          >
                            <span>Challan</span>
                          </Link>
                        )}

                        {activeTab === "REOPEN" && canManageLegacyChallan(currentUser, fir, "prepare") && (
                          <Link
                            href={`/fir-workspace/drafts?firId=${encodeURIComponent(fir.id)}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-700 hover:bg-purple-800 text-white shadow-xs cursor-pointer transition-colors"
                          >
                            <Scale className="w-3.5 h-3.5" />
                            <span>Challan</span>
                          </Link>
                        )}
                        {isDevAdmin && (
                          <div className="mt-1.5 flex items-center justify-end gap-1">
                            <Link
                              href={`/fir/${fir.id}/edit`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                              title="Developer Admin: edit this FIR"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!window.confirm(`Delete ${fir.firNumber}? A 24-hour backup will be kept.`)) return;
                                const response = await fetch(
                                  `/api/dev-admin/row?table=FirRecord&id=${encodeURIComponent(fir.id)}`,
                                  { method: "DELETE" }
                                );
                                if (!response.ok) {
                                  const data = await response.json().catch(() => ({}));
                                  alert(data?.error || "Delete failed.");
                                  return;
                                }
                                window.location.reload();
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-300 text-rose-600 hover:bg-rose-50"
                              title="Developer Admin: delete this FIR row"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
          {currentTabFirs.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 bg-white px-2.5 py-1.5 sm:px-4 sm:py-2.5 rounded-xl border border-slate-200 text-[11px] sm:text-xs text-slate-600">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="sm:hidden">Rows:</span>
                <span className="hidden sm:inline">Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-7 sm:h-auto rounded border border-slate-300 bg-white px-1.5 sm:px-2 py-0.5 sm:py-1 text-[11px] sm:text-xs font-medium text-slate-700"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value={200}>200</option>
                  <option value={300}>300</option>
                  <option value={500}>500</option>
                </select>
                <span className="whitespace-nowrap">
                  <span className="hidden sm:inline">Showing </span>
                  {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, currentTabFirs.length)} of {currentTabFirs.length}
                </span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded border border-slate-300 bg-white text-[11px] sm:text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  <span className="sm:hidden">Prev</span>
                  <span className="hidden sm:inline">Previous</span>
                </button>
                <span className="font-medium text-slate-700 whitespace-nowrap">
                  <span className="sm:hidden">{safePage}/{totalPages}</span>
                  <span className="hidden sm:inline">Page {safePage} of {totalPages}</span>
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded border border-slate-300 bg-white text-[11px] sm:text-xs font-semibold text-slate-700 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL 1: RECORD COURT SUBMISSION (Under Checking) */}
      {submittingFir && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Gavel className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-sm text-slate-900">{submittingReport ? "Submit CHI" : "Record Court Submission"}</h3>
              </div>
              <button
                type="button"
                disabled={isSubmittingCourt}
                onClick={() => setSubmittingFir(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div><strong>FIR Number:</strong> <span className="font-mono font-bold text-slate-900">{submittingFir.firNumber}</span></div>
                <div><strong>Court:</strong> {submittingReport ? [submittingReport.finalReportData?.courtType, submittingReport.finalReportData?.judgeName].filter(Boolean).join(" — ") || "—" : submittingChallan?.courtName || submittingFir.courtName || "—"}</div>
                {!submittingReport && submittingChallan && (
                  <div>
                    <strong>Challan Number:</strong> {submittingChallan.challanNumber} (
                    <span className="font-bold text-blue-700">{submittingChallan.challanMode} Mode</span>)
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="fir-court-receipt" className="block text-slate-700 font-semibold mb-1">
                  {submittingReport ? "CHI number (required)" : "Court Diary / Receipt Number (à¤µà¤•à¤¾à¤²à¤¤ / à¤•à¥‹à¤°à¥à¤Ÿ à¤ªà¤¾à¤µà¤¤à¥€ à¤¨à¤‚à¤¬à¤°)"}
                </label>
                <input
                  id="fir-court-receipt"
                  type="text"
                  value={courtReceiptNo}
                  onChange={(e) => setCourtReceiptNo(e.target.value)}
                  maxLength={submittingReport ? 100 : undefined}
                  placeholder={submittingReport ? "Enter CHI number" : "e.g. CRT/PNP/2026/894"}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-800"
                />
              </div>

              {!submittingReport && <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Submission Notes / Remarks
                </label>
                <textarea
                  value={submissionRemarks}
                  onChange={(e) => setSubmissionRemarks(e.target.value)}
                  rows={2}
                  placeholder="e.g. Challan presented before Chief Judicial Magistrate. Formal receipt obtained."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-800"
                />
              </div>}

              <p className="rounded-lg bg-blue-50 p-2.5">On submission this case moves to <strong>{willComplete ? "Complete Cases" : "Part B → Partial"}</strong>.</p>
              {submissionError && <p role="alert" className="text-red-700">{submissionError}</p>}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingCourt}
                onClick={() => setSubmittingFir(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingCourt}
                onClick={handleConfirmCourtSubmission}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                {isSubmittingCourt ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                <span>{submittingReport ? "Submit CHI" : "Confirm Court Submission"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: PREPARE / ISSUE CHALLAN (Partial -> Under Checking, Re-open -> Under Checking) */}
      {challanModalFir && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-blue-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  {activeTab === "PARTIAL" ? "Issue Supplementary Challan" : "Issue Challan for Reopened Case"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setChallanModalFir(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-700">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                <div><strong>FIR Number:</strong> <span className="font-mono font-bold text-slate-900">{challanModalFir.firNumber}</span></div>
                <div><strong>Offence:</strong> {challanModalFir.actsAndSections}</div>
                <div><strong>Current IO:</strong> {challanModalFir.assignedIoName || currentUser.name}</div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Challan Mode (à¤šà¤¾à¤²à¤¾à¤¨ à¤•à¤¾ à¤ªà¥à¤°à¤•à¤¾à¤°) <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`p-2.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                      challanMode === "COMPLETE"
                        ? "border-emerald-500 bg-emerald-50/70 text-emerald-950 font-bold"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="challanMode"
                        value="COMPLETE"
                        checked={challanMode === "COMPLETE"}
                        onChange={() => setChallanMode("COMPLETE")}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                      <span>Complete Mode</span>
                    </div>
                    <span className="text-[10px] font-normal text-slate-500 text-center">à¤ªà¥‚à¤°à¥à¤£ à¤šà¤¾à¤²à¤¾à¤¨ (Final Disposal)</span>
                  </label>

                  <label
                    className={`p-2.5 rounded-lg border flex flex-col items-center gap-1 cursor-pointer transition-colors ${
                      challanMode === "PARTIAL"
                        ? "border-blue-500 bg-blue-50/70 text-blue-950 font-bold"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="challanMode"
                        value="PARTIAL"
                        checked={challanMode === "PARTIAL"}
                        onChange={() => setChallanMode("PARTIAL")}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                      <span>Partial Mode</span>
                    </div>
                    <span className="text-[10px] font-normal text-slate-500 text-center">à¤†à¤‚à¤¶à¤¿à¤• à¤šà¤¾à¤²à¤¾à¤¨ (Investigation Continues)</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Court of Submission
                </label>
                <input
                  type="text"
                  value={challanCourtName}
                  onChange={(e) => setChallanCourtName(e.target.value)}
                  placeholder="Enter court name"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-800"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">
                  Brief Facts / Investigation Summary
                </label>
                <textarea
                  value={challanBriefFacts}
                  onChange={(e) => setChallanBriefFacts(e.target.value)}
                  rows={2}
                  placeholder="Investigation completed against named accused persons. Forwarded for court scrutiny."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-slate-800"
                />
              </div>

              <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-950">
                ℹ️ <strong>Rule 3 &amp; 6:</strong> Issuing this challan will move this case to <strong>Part B &rarr; Under checking</strong>. Selecting Complete mode does not complete the case immediately; completion happens upon court submission.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setChallanModalFir(null)}
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isIssuingChallan}
                onClick={handleConfirmIssueChallan}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-[#0b192c] hover:bg-slate-800 text-white shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                {isIssuingChallan ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Issue Challan &rarr; Under checking</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Assign IO Modal */}
      {assignIoFir && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4">
          <div className="bg-white rounded-md shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
            <div className="bg-[#1e3a8a] text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold">
                Assign Investigating Officer (IO)
              </h3>
              <button
                type="button"
                onClick={() => setAssignIoFir(null)}
                className="text-white/80 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Select Investigating Officer (IO) *
                </label>
                <select
                  value={selectedIoId}
                  onChange={(e) => setSelectedIoId(e.target.value)}
                  className="w-full rounded border border-slate-400 px-3 py-2 text-xs text-slate-800 bg-white focus:outline-none focus:border-blue-600"
                >
                  <option value="">-- Choose Officer --</option>
                  {ioRoster.map((o) => {
                    const upc = o.upc || o.pno || o.beltNumber;
                    return (
                      <option key={o.id} value={o.id}>
                        {o.fullName || o.name} ({o.rank || "IO"}{upc ? ` · UPC: ${upc}` : ""})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Supervisory Directions (SHO Order)
                </label>
                <textarea
                  rows={3}
                  value={ioDirections}
                  onChange={(e) => setIoDirections(e.target.value)}
                  placeholder="Directions for IO..."
                  className="w-full rounded border border-slate-400 px-3 py-2 text-xs text-slate-800 bg-white focus:outline-none focus:border-blue-600 resize-y"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignIoFir(null)}
                  className="px-4 py-2 text-xs font-semibold rounded border border-slate-400 text-slate-700 bg-white hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedIoId || isAssigningIo}
                  onClick={handleAssignIo}
                  className="px-4 py-2 text-xs font-semibold rounded bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300 disabled:cursor-not-allowed"
                >
                  {isAssigningIo ? "Assigning..." : "Confirm IO Assignment"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Part B workflow workspace (Partial / Under checking / Re-open). */
export default function PartBWorkspace() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading FIR Part B...
        </div>
      }
    >
      <FIRPartBContent />
    </Suspense>
  );
}
