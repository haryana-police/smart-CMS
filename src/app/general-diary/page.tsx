"use client";

import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { getTodayIsoIST, getDateDaysAgoIsoIST } from "@/lib/utils";
import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Search,
  AlertCircle,
  FileText,
  PlusCircle,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  User,
  Filter,
  RotateCcw,
  ShieldAlert,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Trash2,
  X,
  Copy,
  Check,
  Paperclip,
  FileDown,
  Image as ImageIcon,
  Loader2,
  ChevronDown,
  Pencil,
  Clock,
  Table2,
  List,
} from "lucide-react";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { useAuth } from "@/context/AuthContext";
import { canCreateGdEntryRole } from "@/lib/officerRoles";
import { useSupervisoryStation, isAllStationsSelection } from "@/hooks/useSupervisoryStation";
import { GeneralDiaryService, cleanGdNarrative } from "@/services/generalDiaryService";
import {
  GeneralDiaryRecord,
  GDSearchFilter,
  GDPaginatedResponse,
  GDEntryTypeConfig,
  GDStatus,
  GDUploadedDocument,
} from "@/types/generalDiary";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState, LoadingSkeleton } from "@/components/ui/state-views";
import { GDRecordModal } from "@/components/general-diary/GDRecordModal";
import { GDVerificationModal } from "@/components/general-diary/GDVerificationModal";
import { TableManagerService, ManagedColumn } from "@/services/tableManagerService";
import { GDPrintModal } from "@/components/general-diary/GDPrintModal";
import { downloadGdRegisterPdf } from "@/lib/gdRegisterPdf";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { toDDMMYYYY, parseGDActivityDateTimeToMs, getGdRecordRemainingTime, isGdRecordExpired } from "@/lib/gdDateTime";

type ActiveTab = "REGISTER" | "SUGGESTIONS_DRAFTS";

function getGdDisplayNumber(record: GeneralDiaryRecord): string {
  if (!record.isLocked) return "—";
  if (record.sequencePerDay) return String(record.sequencePerDay).padStart(2, "0");

  const sequence = record.gdNumber?.match(/-(\d+)$/)?.[1];
  return sequence ? String(parseInt(sequence, 10)).padStart(2, "0") : (record.gdNumber || "—");
}

function GDSortArrow({ direction }: { direction: "asc" | "desc" | "both" }) {
  return (
    <svg viewBox="0 0 10 16" className="w-2.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
      {direction === "asc" && (
        <path
          d="M5 14V2M2 4.8L5 2l3 2.8"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {direction === "desc" && (
        <path
          d="M5 2v12M2 11.2L5 14l3-2.8"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {direction === "both" && (
        <>
          <path d="M3 13V3M1 5l2-2 2 2" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 3v10M5 11l2 2 2-2" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

function formatGdDateRange(startDate?: string, endDate?: string): string {
  const start = startDate ? toDDMMYYYY(startDate) : "";
  const end = endDate ? toDDMMYYYY(endDate) : "";
  if (start && end) return `${start} – ${end}`;
  if (start) return `From ${start}`;
  if (end) return `Up to ${end}`;
  return "All dates";
}

function GeneralDiaryContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const { currentUser } = useAuth();
  const canCreateGdEntry = canCreateGdEntryRole(currentUser);
  const { supervisoryStation, supervisoryStations } = useSupervisoryStation();
  const searchParams = useSearchParams();
  const printRegisterFromNav = searchParams.get("printRegister") === "1";
  const initialType = searchParams.get("type") || "ALL";
  const initialSearch = searchParams.get("search") || "";
  const tabParam = searchParams.get("tab") as ActiveTab | null;
  const activeTab: ActiveTab = tabParam === "SUGGESTIONS_DRAFTS" ? "SUGGESTIONS_DRAFTS" : "REGISTER";
  const [types, setTypes] = useState<GDEntryTypeConfig[]>([]);
  const [mobileRegisterView] = useState<"table" | "list">("table");
  const showMobileList = false;

  useEffect(() => {
    const onExportPdf = () => {
      handleExportDateRangePdf();
    };
    window.addEventListener("cms:gd-export-pdf", onExportPdf);
    return () => window.removeEventListener("cms:gd-export-pdf", onExportPdf);
  });

  // Reset pagination to page 1 when switching tabs
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = await import("@/services/generalDiaryService");
      const remote = await mod.syncGdTemplatesFromDb();
      if (!cancelled && remote && !window.sessionStorage.getItem("cms_gd_synced_once")) {
        window.sessionStorage.setItem("cms_gd_synced_once", "1");
        window.location.reload();
      }
    })();
    return () => { cancelled = true; };
  }, []);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      setPage(1);
    }
  }, [activeTab]);

  // Dates helpers (IST Today & Yesterday)
  const todayISO = useMemo(() => getTodayIsoIST(), []);
  const yesterdayISO = useMemo(() => getDateDaysAgoIsoIST(1), []);

  // Search & Filter State — defaults strictly to TODAY so only current date entries show by default
  const [keyword, setKeyword] = useState(initialSearch);
  const [debouncedKeyword, setDebouncedKeyword] = useState(initialSearch);
  const [typeFilter, setTypeFilter] = useState(initialType);
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [typeSearchQuery, setTypeSearchQuery] = useState("");
  const typeDropdownRef = useRef<HTMLDivElement>(null);
  const [dateFrom, setDateFrom] = useState<string>(todayISO);
  const [dateTo, setDateTo] = useState<string>(todayISO);
  const [officerQuery, setOfficerQuery] = useState("");
  const [debouncedOfficerQuery, setDebouncedOfficerQuery] = useState("");

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target as Node)) {
        setTypeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEscapeKey(typeDropdownOpen, () => setTypeDropdownOpen(false));

  const filteredTypes = useMemo(() => {
    const q = typeSearchQuery.trim().toLowerCase();
    if (!q) return types;
    return types.filter(
      (t) =>
        t.nameEn.toLowerCase().includes(q) ||
        (t.nameHi && t.nameHi.toLowerCase().includes(q)) ||
        t.code.toLowerCase().includes(q)
    );
  }, [types, typeSearchQuery]);

  const selectedTypeLabel = useMemo(() => {
    if (!typeFilter || typeFilter === "ALL") return "";
    const found = types.find(
      (t) =>
        t.code === typeFilter ||
        t.code.toUpperCase() === typeFilter.toUpperCase() ||
        t.nameEn.toLowerCase() === typeFilter.toLowerCase()
    );
    return found ? found.nameEn : typeFilter;
  }, [types, typeFilter]);

  useEffect(() => {
    const tType = searchParams.get("type");
    const tSearch = searchParams.get("search");
    if (tType !== null) {
      setTypeFilter(tType || "ALL");
      setPage(1);
    }
    if (tSearch !== null) {
      setKeyword(tSearch);
      setDebouncedKeyword(tSearch);
      setPage(1);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!keyword.trim()) {
      setDebouncedKeyword("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedKeyword(keyword), 250);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (!officerQuery.trim()) {
      setDebouncedOfficerQuery("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedOfficerQuery(officerQuery), 250);
    return () => window.clearTimeout(timer);
  }, [officerQuery]);

  // Column Sort & Column Search State
  type GDSortField = string;
  type SortOrder = "asc" | "desc";
  const [sortField, setSortField] = useState<GDSortField>("gdNumber");
  const [sortOrder, setSortOrder] = useState<SortOrder>("desc");
  const [columnSearch, setColumnSearch] = useState<Record<string, string>>({});
  const [activeSearchCol, setActiveSearchCol] = useState<string | null>(null);

  // Custom columns from Table Manager
  const [customCols, setCustomCols] = useState<ManagedColumn[]>(() => {
    return TableManagerService.getCustomColumns("general-diary");
  });

  useEffect(() => {
    const handleUpdate = () => {
      setCustomCols(TableManagerService.getCustomColumns("general-diary"));
    };
    window.addEventListener("cms_table_columns_changed", handleUpdate);
    return () => window.removeEventListener("cms_table_columns_changed", handleUpdate);
  }, []);

  // Column order (fixed; drag-to-reorder feature removed)
  type GDColKey = string;
  const DEFAULT_GD_COLUMN_ORDER: GDColKey[] = [
    "gdNumber",
    "officer",
    "gdType",
    "subject",
    "activityDateTime",
    "narrative",
  ];

  const GD_COLUMN_LABELS: Record<string, string> = {
    gdNumber: "GD",
    officer: "Entry for officer",
    gdType: "GD Type",
    subject: "Subject",
    activityDateTime: "Date & time",
    narrative: "Brief description",
  };

  const getGDColLabel = (field: string) => {
    if (GD_COLUMN_LABELS[field]) return GD_COLUMN_LABELS[field];
    const custom = customCols.find((c) => c.key === field);
    return custom ? custom.label : field;
  };

  const GD_COLUMN_WIDTHS: Record<string, string> = {
    gdNumber: "w-16 min-w-[64px]",
    officer: "w-48 min-w-[170px]",
    gdType: "w-36 min-w-[130px]",
    subject: "w-56 min-w-[170px] max-w-[220px]",
    activityDateTime: "w-40 min-w-[140px]",
    narrative: "min-w-[220px] max-w-[420px] break-words [overflow-wrap:anywhere] [word-break:break-word]",
  };

  const columnOrder: GDColKey[] = [
    ...DEFAULT_GD_COLUMN_ORDER,
    ...customCols.filter((c) => c.isActive).map((c) => c.key),
  ];

  // Pagination State
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [paginatedData, setPaginatedData] = useState<GDPaginatedResponse>({
    records: [],
    total: 0,
    page: 1,
    pageSize: 100,
    totalPages: 1,
    todayCount: 0,
    lockedCount: 0,
    verifiedCount: 0,
    draftCount: 0,
    suggestedCount: 0,
  });

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [persistentRegisterCount, setPersistentRegisterCount] = useState<number | null>(null);
  const [persistentSuggestionsCount, setPersistentSuggestionsCount] = useState<number | null>(null);

  useEffect(() => {
    const registerCount =
      activeTab === "REGISTER"
        ? paginatedData.total
        : (persistentRegisterCount ?? paginatedData.registerCount ?? paginatedData.todayCount ?? paginatedData.lockedCount);
    const suggestionsCount =
      activeTab === "SUGGESTIONS_DRAFTS"
        ? paginatedData.total
        : (persistentSuggestionsCount ?? paginatedData.suggestionsCount ?? (paginatedData.suggestedCount + paginatedData.draftCount));
    window.dispatchEvent(
      new CustomEvent("cms-gd-counts-updated", {
        detail: { registerCount, suggestionsCount },
      })
    );
  }, [activeTab, paginatedData, persistentRegisterCount, persistentSuggestionsCount]);

  // Modals State
  const [selectedRecord, setSelectedRecord] = useState<GeneralDiaryRecord | null>(null);
  const [inspectModalOpen, setInspectModalOpen] = useState(false);
  const [inspectAutoPrint, setInspectAutoPrint] = useState(false);
  const [printDailyRegisterOpen, setPrintDailyRegisterOpen] = useState(false);
  const [selectedPrintDate, setSelectedPrintDate] = useState<string>("");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportPreviewOpen, setExportPreviewOpen] = useState(false);
  const [exportPreviewRecords, setExportPreviewRecords] = useState<GeneralDiaryRecord[]>([]);
  const [exportPreviewMeta, setExportPreviewMeta] = useState<{
    title: string;
    startDate?: string;
    endDate?: string;
    fallbackStation: string;
  } | null>(null);
  const [exportPreviewDownloading, setExportPreviewDownloading] = useState(false);
  const [exportPreviewError, setExportPreviewError] = useState<string | null>(null);

  // Document Modal State
  const [docModalRecord, setDocModalRecord] = useState<GeneralDiaryRecord | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  useEscapeKey(Boolean(docModalRecord), () => setDocModalRecord(null));
  useEscapeKey(exportPreviewOpen, () => setExportPreviewOpen(false));

  // Draft/Suggestion row actions state
  const [addingRecordId, setAddingRecordId] = useState<string | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [successFlash, setSuccessFlash] = useState<string | null>(null);

  // Load types config
  useEffect(() => {
    const loadedTypes = GeneralDiaryService.getTypes();
    setTypes(loadedTypes);
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);

  const buildGdFilter = (): GDSearchFilter => {
    const filter: GDSearchFilter = {
      keyword: debouncedKeyword.trim() || undefined,
      typeCode: typeFilter !== "ALL" ? typeFilter : undefined,
      startDate: dateFrom || undefined,
      endDate: dateTo || undefined,
      officerQuery: debouncedOfficerQuery.trim() || undefined,
      policeStation: (currentUser?.role === 'SUPER_ADMIN' || currentUser?.role === 'SP_DISTRICT' || currentUser?.role === 'DSP_SUBDIV' || currentUser?.role === 'ASP')
        ? (supervisoryStation && !supervisoryStation.startsWith("All Stations") ? supervisoryStation : undefined)
        : (currentUser?.stationName || undefined),
    };

    if (activeTab === "REGISTER") {
      filter.isLocked = true;
    } else if (activeTab === "SUGGESTIONS_DRAFTS") {
      // Tab shows both auto-suggestions and saved drafts
      filter.status = "SUGGESTED,DRAFT";
    }
    return filter;
  };

  // Fetch entries (strictly filters by selectedDate for the Register)
  const fetchEntries = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setFetchError(null);

    const filter = buildGdFilter();

    try {
      const res = await GeneralDiaryService.getPaginatedEntries(filter, page, pageSize, controller.signal);
      setPaginatedData(res);
      if (activeTab === "REGISTER") {
        setPersistentRegisterCount(res.total);
        if (res.suggestionsCount !== undefined) {
          setPersistentSuggestionsCount(res.suggestionsCount);
        } else if (res.suggestedCount !== undefined || res.draftCount !== undefined) {
          setPersistentSuggestionsCount((res.suggestedCount || 0) + (res.draftCount || 0));
        }
      } else {
        setPersistentSuggestionsCount(res.total);
        if (res.registerCount !== undefined) {
          setPersistentRegisterCount(res.registerCount);
        } else if (res.todayCount !== undefined && persistentRegisterCount === null) {
          setPersistentRegisterCount(res.todayCount);
        }
      }
    } catch (e: any) {
      if (e?.name === "AbortError") return;
      console.error(e);
      setFetchError(e?.message || "Failed to load General Diary entries. Please retry.");
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchEntries();
    return () => abortControllerRef.current?.abort();
  }, [page, pageSize, typeFilter, dateFrom, dateTo, debouncedKeyword, debouncedOfficerQuery, activeTab, currentUser?.stationName, supervisoryStation]);

  useEffect(() => {
    const handleGdUpdated = () => {
      fetchEntries();
    };
    window.addEventListener("cms-gd-updated", handleGdUpdated);
    return () => window.removeEventListener("cms-gd-updated", handleGdUpdated);
  }, [page, pageSize, typeFilter, dateFrom, dateTo, debouncedKeyword, debouncedOfficerQuery, activeTab, currentUser?.stationName, supervisoryStation]);

  // Brief description dialog modal state (opens popup dialog on click)
  const [briefModalRecord, setBriefModalRecord] = useState<GeneralDiaryRecord | null>(null);
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [briefCopied, setBriefCopied] = useState(false);

  const openBriefModal = (rec: GeneralDiaryRecord) => {
    setBriefModalRecord(rec);
    setBriefModalOpen(true);
    setBriefCopied(false);
  };

  const closeBriefModal = () => {
    setBriefModalOpen(false);
    setBriefModalRecord(null);
    setBriefCopied(false);
  };

  const copyBriefNarrative = async () => {
    if (!briefModalRecord?.narrative) return;
    try {
      await navigator.clipboard.writeText(cleanGdNarrative(briefModalRecord.narrative));
      setBriefCopied(true);
      setTimeout(() => setBriefCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && briefModalOpen) {
        closeBriefModal();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [briefModalOpen]);

  // Add a draft/suggestion to the official GD register —
  // the server assigns the next unique GD number and locks it permanently
  const handleAddToGd = async (rec: GeneralDiaryRecord) => {
    setAddingRecordId(rec.id);
    try {
      const locked = await GeneralDiaryService.verifyAndLockEntry(
        rec.id,
        {
          name: currentUser.name || "HC Devinder Kumar",
          rank: currentUser.rankDisplay || "Head Constable (MHC)",
          beltNumber: (currentUser as any).beltNumber || `${currentUser.pno ? currentUser.pno.slice(-3) : '889'}/${currentUser.district ? currentUser.district.slice(0,3).toUpperCase() : 'PNP'}`,
          pno: currentUser.pno || "05192834",
        },
        "Added to General Diary from draft/suggestion"
      );
      setSuccessFlash(`Added to General Diary as ${locked.gdNumber}.`);
      setPaginatedData((prev) => ({
        ...prev,
        records: prev.records.filter((r) => r.id !== rec.id),
        total: Math.max(0, prev.total - 1),
        suggestedCount: rec.status === "SUGGESTED" ? Math.max(0, prev.suggestedCount - 1) : prev.suggestedCount,
        draftCount: rec.status === "DRAFT" ? Math.max(0, prev.draftCount - 1) : prev.draftCount,
        lockedCount: prev.lockedCount + 1,
        todayCount: prev.todayCount + 1,
      }));
      await fetchEntries();
      setTimeout(() => setSuccessFlash(null), 4000);
    } catch (err: any) {
      alert(err?.message || "Failed to add entry to General Diary.");
    } finally {
      setAddingRecordId(null);
    }
  };

  // Delete a draft/suggestion permanently (locked entries are never deletable)
  const handleDeleteDraftRow = async (rec: GeneralDiaryRecord) => {
    if (!window.confirm(`Delete "${rec.subject}"? This action cannot be undone.`)) return;
    setDeletingRecordId(rec.id);
    try {
      await GeneralDiaryService.deleteDraft(rec.id);
      setPaginatedData((prev) => ({
        ...prev,
        records: prev.records.filter((r) => r.id !== rec.id),
        total: Math.max(0, prev.total - 1),
        suggestedCount: rec.status === "SUGGESTED" ? Math.max(0, prev.suggestedCount - 1) : prev.suggestedCount,
        draftCount: rec.status === "DRAFT" ? Math.max(0, prev.draftCount - 1) : prev.draftCount,
      }));
      await fetchEntries();
    } catch (err: any) {
      alert(err?.message || "Failed to delete draft.");
    } finally {
      setDeletingRecordId(null);
    }
  };

  // Delete an uploaded attachment from a GD record
  const handleDeleteAttachment = async (recordId: string, attachmentId: string) => {
    if (!window.confirm("Are you sure you want to delete this uploaded document?")) return;
    setDeletingDocId(attachmentId);
    try {
      const updated = await GeneralDiaryService.deleteAttachment(recordId, attachmentId);
      // Update local modal record
      setDocModalRecord(updated);
      // Update in paginated data list
      setPaginatedData((prev) => ({
        ...prev,
        records: prev.records.map((r) => (r.id === updated.id ? updated : r)),
      }));
    } catch (err: any) {
      alert(err?.message || "Failed to delete attachment.");
    } finally {
      setDeletingDocId(null);
    }
  };

  // Reset Filters
  const handleResetFilters = () => {
    setKeyword("");
    setDebouncedKeyword("");
    setTypeFilter("ALL");
    setTypeSearchQuery("");
    setTypeDropdownOpen(false);
    setDateFrom(todayISO);
    setDateTo(todayISO);
    setOfficerQuery("");
    setDebouncedOfficerQuery("");
    setColumnSearch({});
    setActiveSearchCol(null);
    setPage(1);
  };

  // Clear all filters including date range to show all entries
  const handleClearAllAndShowAll = () => {
    setKeyword("");
    setDebouncedKeyword("");
    setTypeFilter("ALL");
    setTypeSearchQuery("");
    setTypeDropdownOpen(false);
    setDateFrom("");
    setDateTo("");
    setOfficerQuery("");
    setDebouncedOfficerQuery("");
    setColumnSearch({});
    setActiveSearchCol(null);
    setPage(1);
  };

  const handleSort = (field: GDSortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const hasColumnFilters = useMemo(
    () => Object.values(columnSearch).some((term) => term && term.trim().length > 0),
    [columnSearch]
  );

  const displayedRecords = useMemo(() => {
    let list = paginatedData.records.filter((rec) => rec.isLocked || !isGdRecordExpired(rec));

    // District superiors only see the stations ticked in the top-bar picker.
    if (
      (currentUser?.role === "SUPER_ADMIN" || currentUser?.role === "SP_DISTRICT" || currentUser?.role === "DSP_SUBDIV" || currentUser?.role === "ASP") &&
      !isAllStationsSelection(supervisoryStations)
    ) {
      list = list.filter((rec) =>
        supervisoryStations.includes((rec as { policeStation?: string }).policeStation || "")
      );
    }

    // Column-specific search filter
    for (const [col, term] of Object.entries(columnSearch)) {
      if (!term || !term.trim()) continue;
      const q = term.toLowerCase().trim();
      list = list.filter((rec) => {
        if (col === "gdNumber") {
          const seq2Digit = rec.sequencePerDay ? String(rec.sequencePerDay).padStart(2, "0") : "";
          return (
            rec.gdNumber.toLowerCase().includes(q) ||
            String(rec.sequencePerDay || "").includes(q) ||
            seq2Digit.includes(q)
          );
        } else if (col === "officer") {
          return (
            rec.entryForOfficer.name.toLowerCase().includes(q) ||
            rec.entryForOfficer.rank.toLowerCase().includes(q) ||
            rec.entryForOfficer.beltNumber.toLowerCase().includes(q)
          );
        } else if (col === "gdType") {
          return rec.typeDisplay.toLowerCase().includes(q);
        } else if (col === "subject") {
          return rec.subject.toLowerCase().includes(q);
        } else if (col === "activityDateTime") {
          return rec.activityDateTime.toLowerCase().includes(q);
        } else if (col === "narrative") {
          return rec.narrative.toLowerCase().includes(q);
        }
        return true;
      });
    }

    // Sorting
    return list.sort((a, b) => {
      let cmp = 0;
      if (sortField === "gdNumber") {
        const aSeq = a.sequencePerDay || 0;
        const bSeq = b.sequencePerDay || 0;
        if (a.isLocked && b.isLocked) {
          cmp = (a.gdNumber || "").localeCompare(b.gdNumber || "");
        } else if (a.isLocked) {
          cmp = 1;
        } else if (b.isLocked) {
          cmp = -1;
        } else {
          cmp = aSeq - bSeq;
        }
      } else if (sortField === "activityDateTime") {
        const aMs = parseGDActivityDateTimeToMs(a.activityDateTime);
        const bMs = parseGDActivityDateTimeToMs(b.activityDateTime);
        cmp = aMs - bMs;
        if (cmp === 0) {
          cmp = (a.sequencePerDay || 0) - (b.sequencePerDay || 0);
        }
      } else if (sortField === "officer") {
        cmp = (a.entryForOfficer.name || "").toLowerCase().localeCompare((b.entryForOfficer.name || "").toLowerCase());
      } else if (sortField === "gdType") {
        cmp = (a.typeDisplay || "").toLowerCase().localeCompare((b.typeDisplay || "").toLowerCase());
      } else if (sortField === "subject") {
        cmp = (a.subject || "").toLowerCase().localeCompare((b.subject || "").toLowerCase());
      } else if (sortField === "narrative") {
        cmp = (a.narrative || "").toLowerCase().localeCompare((b.narrative || "").toLowerCase());
      } else {
        const aVal = String((a as any)[sortField] || "").toLowerCase();
        const bVal = String((b as any)[sortField] || "").toLowerCase();
        cmp = aVal.localeCompare(bVal);
      }

      if (cmp !== 0) {
        return sortOrder === "asc" ? cmp : -cmp;
      }
      return sortOrder === "asc"
        ? (a.sequencePerDay || 0) - (b.sequencePerDay || 0)
        : (b.sequencePerDay || 0) - (a.sequencePerDay || 0);
    });

  }, [paginatedData.records, columnSearch, sortField, sortOrder, currentUser?.role, supervisoryStations]);

  // Close column search input on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (!target.closest("[data-column-search-box]")) {
        setActiveSearchCol(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const renderGDColumnHeader = (field: GDColKey) => {
    const label = getGDColLabel(field);
    const isSearching = activeSearchCol === field;
    const filterValue = columnSearch[field] || "";
    const isSorted = sortField === field;
    const isGdNum = field === "gdNumber";

    return (
      <div className={`space-y-1 relative ${isGdNum ? "text-center" : ""}`} data-column-search-box="true">
        <div className={`flex items-center ${isGdNum ? "justify-center" : "justify-between"} gap-1`}>
          {/* Column Name / Inline Search */}
          <div className={`flex items-center gap-1 min-w-0 ${isGdNum && !isSearching ? "flex-none" : "flex-1"}`}>
            {isSearching ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 animate-in fade-in-50"
              >
                <div className="relative flex items-center gap-1">
                  <input
                    type="text"
                    autoFocus
                    value={filterValue}
                    onChange={(e) =>
                      setColumnSearch((prev) => ({ ...prev, [field]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Escape" || e.key === "Enter") {
                        setActiveSearchCol(null);
                      }
                    }}
                    placeholder={t(`${t(label)} खोजें…`, `Search ${label}…`)}
                    className="w-full text-[11px] px-2 py-0.5 bg-white border border-cyan-400 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 font-normal pr-5 text-slate-900 shadow-2xs normal-case"
                  />
                  <VoiceInputButton
                    onTranscript={(text) =>
                      setColumnSearch((prev) => ({ ...prev, [field]: text }))
                    }
                    fieldLabel={label}
                    iconOnly={true}
                    className="bg-white/90 border-cyan-300"
                  />
                  {filterValue && (
                    <button
                      type="button"
                      onClick={() =>
                        setColumnSearch((prev) => {
                          const next = { ...prev };
                          delete next[field];
                          return next;
                        })
                      }
                      className="text-slate-300 hover:text-white text-xs font-bold shrink-0"
                    >
                      &times;
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSearchCol(field);
                }}
                title={t("कॉलम में खोजने हेतु क्लिक करें (Click to Search Column)", "Search this column")}
                className={`flex items-center gap-1 font-bold text-white hover:text-cyan-200 transition-colors text-left uppercase ${isGdNum ? "text-[15px]" : "text-[11px]"} tracking-wider cursor-pointer group truncate min-w-0`}
              >
                <span className="truncate">{label}</span>
                {filterValue && (
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                )}
              </button>
            )}
          </div>

          {/* Arrow Click -> Sorts */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleSort(field);
            }}
            title={t(`${t(label)} के अनुसार क्रम लगाएँ`, `Sort by ${label}`)}
            className={`${isGdNum ? "p-0.5" : "p-1"} rounded hover:bg-white/10 transition-colors cursor-pointer shrink-0 ${
              isSorted ? "text-cyan-300 bg-white/15" : "text-slate-400 hover:text-white"
            }`}
          >
            {isGdNum ? (
              <GDSortArrow direction={isSorted ? sortOrder : "both"} />
            ) : isSorted ? (
              sortOrder === "asc" ? (
                <ArrowUp className="w-3.5 h-3.5 font-bold text-cyan-300" />
              ) : (
                <ArrowDown className="w-3.5 h-3.5 font-bold text-cyan-300" />
              )
            ) : (
              <ArrowUpDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Active Filter Badge */}
        {!isSearching && filterValue ? (
          <div className="flex items-center gap-1 text-[10px] text-cyan-200 bg-cyan-950/80 px-1.5 py-0.5 rounded font-mono border border-cyan-700">
            <span className="truncate max-w-[90px] normal-case">&ldquo;{filterValue}&rdquo;</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setColumnSearch((prev) => {
                  const next = { ...prev };
                  delete next[field];
                  return next;
                });
              }}
              className="text-slate-400 hover:text-red-400 ml-auto"
            >
              &times;
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const handleExportDateRangePdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    setExportNotice(null);
    setExportPreviewError(null);
    try {
      const filter = buildGdFilter();
      const res = await GeneralDiaryService.getPaginatedEntries(filter, 1, 2000);
      if (!res.records || res.records.length === 0) {
        setExportNotice("No General Diary entries found for the selected date range.");
        return;
      }
      setExportPreviewRecords(res.records);
      setExportPreviewMeta({
        title:
          activeTab === "SUGGESTIONS_DRAFTS"
            ? "GENERAL DIARY — SUGGESTIONS & DRAFTS"
            : "GENERAL DIARY REGISTER NO. II",
        startDate: dateFrom || undefined,
        endDate: dateTo || undefined,
        fallbackStation: filter.policeStation || currentUser?.stationName || "PS City Panipat",
      });
      setExportPreviewOpen(true);
    } catch (err) {
      console.error("Failed to export General Diary PDF:", err);
      setExportNotice("Failed to export PDF for the selected date range. Please try again.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleConfirmExportPdf = async () => {
    if (!exportPreviewMeta || exportPreviewDownloading) return;
    setExportPreviewDownloading(true);
    setExportPreviewError(null);
    try {
      await downloadGdRegisterPdf({
        records: exportPreviewRecords,
        startDate: exportPreviewMeta.startDate,
        endDate: exportPreviewMeta.endDate,
        fallbackStation: exportPreviewMeta.fallbackStation,
        title: exportPreviewMeta.title,
      });
      setExportPreviewOpen(false);
    } catch (err) {
      console.error("Failed to export General Diary PDF:", err);
      setExportPreviewError("Failed to export PDF. Please try again.");
    } finally {
      setExportPreviewDownloading(false);
    }
  };

  function openRecordPreview(record: GeneralDiaryRecord) {
    if (record.status === "SUGGESTED" || record.status === "DRAFT") {
      if (canCreateGdEntry) {
        router.push(`/general-diary/new?editDraft=${record.id}`);
        return;
      }
    }
    setSelectedRecord(record);
    setInspectAutoPrint(false);
    setInspectModalOpen(true);
  }

  const renderGDCell = (col: GDColKey, rec: GeneralDiaryRecord) => {
    switch (col) {
      case "gdNumber": {
        const remTime = !rec.isLocked ? getGdRecordRemainingTime(rec) : null;
        return (
          <td key="gdNumber" className="py-2 px-1.5 align-middle w-16 min-w-[64px] text-center">
            <div className="flex flex-col items-center justify-center gap-0.5 font-mono text-center leading-tight">
              {/* Daily GD Rapat Sequence: 01, 02, 03... 10... 100 */}
              <span
                className="font-black text-base text-blue-950 block whitespace-nowrap text-center"
                title={rec.isLocked ? rec.gdNumber : "No GD No. (not added)"}
              >
                {getGdDisplayNumber(rec)}
              </span>

              {/* 24-Hour Expiration Indicator for Unlocked Entries */}
              {remTime && (
                <span
                  className="inline-flex items-center justify-center gap-1 text-[9px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1 py-0.5 rounded mt-0.5 whitespace-nowrap"
                  title="Auto-deletes if no action is taken within 24 hours of creation/edit"
                >
                  <Clock className="w-2.5 h-2.5 text-amber-600 shrink-0" />
                  <span>{remTime.displayTextEn}</span>
                </span>
              )}
            </div>
          </td>
        );
      }

      case "officer":
        return (
          <td key="officer" className="py-2 px-3 align-middle w-48 min-w-[170px]">
            <div className="space-y-0.5">
              <p className="font-bold text-slate-900 text-xs">
                {rec.entryForOfficer.name}
              </p>
              <p className="text-[11px] text-slate-500">
                {rec.entryForOfficer.rank} • {rec.entryForOfficer.beltNumber}
              </p>
            </div>
          </td>
        );

      case "gdType": {
        const caseTypeVal = rec.caseType || rec.relatedRecords?.caseType;
        const actsVal = rec.actsAndSections || rec.relatedRecords?.actsAndSections;
        return (
          <td key="gdType" className="py-2 px-3 align-middle w-40 min-w-[135px]">
            <div className="space-y-1">
              <span
                className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                  rec.typeCode === "CRIMINAL_CASE" || rec.typeDisplay.toLowerCase().includes("criminal")
                    ? "bg-red-100 text-red-900 border border-red-300"
                    : "bg-slate-100 text-slate-800 border border-slate-200"
                }`}
              >
                {rec.typeDisplay}
              </span>
              {caseTypeVal && (
                <div className="text-[10px] text-red-700 font-bold bg-red-50 border border-red-200 px-1.5 py-0.5 rounded">
                  {t("प्रकरण:", "Case:")} {caseTypeVal}
                </div>
              )}
              {actsVal && (
                <div className="text-[10px] text-slate-700 font-mono line-clamp-1" title={actsVal}>
                  {t("धारा:", "Section:")} {actsVal}
                </div>
              )}
            </div>
          </td>
        );
      }

      case "subject":
        return (
          <td key="subject" className="py-2 px-3 align-middle w-56 min-w-[170px] max-w-[220px]">
            <p className="font-bold text-slate-950 text-xs break-words [overflow-wrap:anywhere] whitespace-normal leading-snug">
              {rec.subject}
            </p>
          </td>
        );

      case "activityDateTime":
        return (
          <td key="activityDateTime" className="py-2 px-3 align-middle font-mono whitespace-nowrap w-36 min-w-[135px]">
            <div className="space-y-0.5 text-xs text-slate-800">
              <p className="font-bold">
                {toDDMMYYYY(
                  rec.activityDateTime.includes(" ")
                    ? rec.activityDateTime.split(" ")[0]
                    : rec.activityDateTime
                )}
              </p>
              <p className="text-[11px] text-slate-500">
                {rec.activityDateTime.includes(" ")
                  ? rec.activityDateTime.split(" ").slice(1).join(" ")
                  : ""}
              </p>
            </div>
          </td>
        );

      case "narrative":
        return (
          <td
            key="narrative"
            className="py-3.5 px-3.5 align-top min-w-[220px] max-w-[420px] break-words [overflow-wrap:anywhere] [word-break:break-word] whitespace-normal"
          >
            <p className="text-slate-700 text-sm leading-relaxed line-clamp-3 break-words [overflow-wrap:anywhere] [word-break:break-word] whitespace-normal">
              {cleanGdNarrative(rec.narrative)}
            </p>
            {rec.narrative && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openBriefModal(rec);
                }}
                className="text-xs font-bold text-blue-600 hover:text-blue-800 hover:underline mt-1 inline-block cursor-pointer text-left"
              >
                Click to view full preview
              </button>
            )}
          </td>
        );

      default: {
        const customDef = customCols.find((c) => c.key === col);
        return (
          <td key={col} className="py-2 px-3 align-middle text-xs text-slate-700 w-36 min-w-[130px]">
            <span className="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
              {customDef?.defaultValue || "—"}
            </span>
          </td>
        );
      }
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-2.5 sm:space-y-3">
      {/* Top Banner Header (hidden on <lg mobile where MobileBottomNav handles GD Diary & Drafts) */}
      <div className="hidden lg:flex items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2 sm:gap-6">
          <div className="hidden lg:contents">
            <h1 className="hidden text-lg sm:text-2xl font-bold text-[#0b192c] tracking-tight">
              General Diary
            </h1>
          </div>

          {/* Tabs Navigation next to Title */}
          <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-stretch sm:items-center text-xs sm:text-sm font-semibold gap-1 bg-slate-100/90 p-1 rounded-lg border border-slate-200 sm:overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setPage(1);
                router.push("/general-diary");
              }}
              className={`min-w-0 min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1 rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1 sm:gap-2 cursor-pointer leading-tight sm:leading-normal sm:whitespace-nowrap ${
                activeTab === "REGISTER"
                  ? "bg-white text-blue-950 font-bold shadow-xs border border-slate-200/60"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
              }`}
            >
              <span>General Diary Register</span>
              <span className="shrink-0 text-[11px] font-mono bg-blue-100 text-blue-900 px-2 py-0.5 rounded-full font-bold">
                {activeTab === "REGISTER"
                  ? paginatedData.total
                  : (persistentRegisterCount ?? paginatedData.registerCount ?? paginatedData.todayCount ?? paginatedData.lockedCount)}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPage(1);
                router.push("/general-diary?tab=SUGGESTIONS_DRAFTS");
              }}
              className={`min-w-0 min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1 rounded-lg transition-all flex items-center justify-center sm:justify-start gap-1 sm:gap-2 cursor-pointer leading-tight sm:leading-normal sm:whitespace-nowrap ${
                activeTab === "SUGGESTIONS_DRAFTS"
                  ? "bg-white text-purple-950 font-bold shadow-xs border border-slate-200/60"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
              }`}
            >
              <span>Auto-Suggestions &amp; Drafts</span>
              <span className="shrink-0 text-[11px] font-mono bg-purple-200 text-purple-900 px-2 py-0.5 rounded-full font-bold">
                {activeTab === "SUGGESTIONS_DRAFTS"
                  ? paginatedData.total
                  : (persistentSuggestionsCount ?? paginatedData.suggestionsCount ?? (paginatedData.suggestedCount + paginatedData.draftCount))}
              </span>
            </button>
          </div>
        </div>

        {/* Register tools and desktop create action */}
        {canCreateGdEntry && (
          <div className="hidden lg:flex flex-wrap items-center gap-2.5">
            <Link href="/general-diary/new" className="inline-flex">
              <Button
                type="button"
                variant="primary"
                size="sm"
                className="h-9 px-4 text-xs font-bold gap-1.5 cursor-pointer shadow-sm"
                title="Create a new General Diary entry"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>New Entry</span>
              </Button>
            </Link>
          </div>
        )}
      </div>

      {/* Success flash for row actions (Add to GD etc.) */}
      {successFlash && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl flex items-center gap-2.5 text-xs sm:text-sm font-semibold animate-in fade-in-50">
          <span>{successFlash}</span>
        </div>
      )}

      {exportNotice && (
        <div role="status" className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl flex items-center justify-between gap-2 text-xs sm:text-sm font-semibold">
          <span>{exportNotice}</span>
          <button
            type="button"
            onClick={() => setExportNotice(null)}
            aria-label="Dismiss notice"
            className="text-amber-700 hover:text-amber-950 p-0.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 24-Hour Auto-Purge Policy Notice for Auto-Suggestions & Drafts */}
      {activeTab === "SUGGESTIONS_DRAFTS" && (
        <div className="bg-gradient-to-r from-purple-50 via-purple-50/80 to-amber-50/50 max-sm:dark:!bg-none max-sm:dark:!bg-[#2b113f] border border-purple-200/80 max-sm:dark:!border-purple-800/80 rounded-xl p-3 flex items-start gap-3 text-xs text-purple-950 max-sm:dark:text-purple-100 shadow-2xs">
          <Clock className="w-4 h-4 text-purple-600 max-sm:dark:text-purple-300 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-slate-900 max-sm:dark:text-purple-100">
                24-Hour Auto-Purge Rule - Any suggested or draft General Diary entry on which no action is taken for 24 hours is automatically removed.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Friendly Search & Filter Bar (Fluid flex-wrap so nothing clips when sidebar opens) */}
      <div className="lg:sticky lg:top-14 lg:z-40 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-2xs sm:p-2.5">
        {/* 1. Keyword Search */}
        <div className="w-full sm:flex-1 sm:min-w-[190px] min-w-0">
          <div className="relative flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="Search GD by officer, subject, keyword, GD no..."
                className="peer w-full h-9 pl-8 pr-8 py-0 bg-white border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-[#0b192c] max-sm:placeholder:opacity-0"
              />
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-8 hidden items-center text-xs text-slate-500 max-sm:peer-placeholder-shown:flex">
                Search GD entries
              </span>
              {keyword && (
                <button
                  type="button"
                  onClick={() => {
                    setKeyword("");
                    setPage(1);
                  }}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-700 p-0.5 rounded"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <VoiceInputButton
              onTranscript={(text) => {
                setKeyword((prev) => (prev ? `${prev} ${text}` : text));
                setPage(1);
              }}
              fieldLabel="GD Search"
              preferredLang="hi-IN"
              iconOnly={true}
            />
          </div>
        </div>

        {/* 2. Type Filter — Searchable Dropdown */}
        <div className="w-full sm:w-[168px] shrink-0 relative" ref={typeDropdownRef}>
          <div className="relative">
            <input
              type="text"
              value={typeDropdownOpen ? typeSearchQuery : (selectedTypeLabel || "All GD Types")}
              onChange={(e) => {
                const val = e.target.value;
                setTypeSearchQuery(val);
                setTypeDropdownOpen(true);
                if (!val.trim()) {
                  setTypeFilter("ALL");
                  setPage(1);
                }
              }}
              onFocus={(e) => {
                setTypeDropdownOpen(true);
                if (typeFilter && typeFilter !== "ALL") {
                  setTypeSearchQuery(selectedTypeLabel);
                  e.target.select();
                } else {
                  setTypeSearchQuery("");
                }
              }}
              onClick={() => {
                if (!typeDropdownOpen) {
                  setTypeDropdownOpen(true);
                  if (typeFilter && typeFilter !== "ALL") {
                    setTypeSearchQuery(selectedTypeLabel);
                  } else {
                    setTypeSearchQuery("");
                  }
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setTypeDropdownOpen(false);
                } else if (e.key === "Enter") {
                  if (typeDropdownOpen && filteredTypes.length > 0) {
                    e.preventDefault();
                    setTypeFilter(filteredTypes[0].code);
                    setTypeSearchQuery(filteredTypes[0].nameEn);
                    setTypeDropdownOpen(false);
                    setPage(1);
                  }
                }
              }}
              placeholder="Search or select GD type..."
              className={`w-full h-9 pl-3 pr-14 py-0 border rounded-lg text-xs font-semibold focus:ring-2 focus:ring-[#0b192c] ${
                typeFilter && typeFilter !== "ALL"
                  ? "bg-blue-50 border-blue-400 text-blue-950 font-bold"
                  : "bg-white border-slate-300 text-slate-800"
              }`}
            />
            {/* Clear Button (X) and Chevron Down */}
            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {((typeFilter && typeFilter !== "ALL") || typeSearchQuery) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setTypeFilter("ALL");
                    setTypeSearchQuery("");
                    setTypeDropdownOpen(false);
                    setPage(1);
                  }}
                  className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer rounded"
                  title="Clear GD type filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setTypeDropdownOpen((prev) => !prev);
                }}
                className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                title={typeDropdownOpen ? "Close list" : "Open list"}
              >
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${typeDropdownOpen ? "rotate-180" : ""}`} />
              </button>
            </div>
          </div>

          {/* Searchable Dropdown Popup */}
          {typeDropdownOpen && (
            <div className="absolute z-50 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-slate-300 rounded-lg shadow-xl animate-in fade-in-50 text-xs">
              {/* Option: All GD Types */}
              <div
                onClick={() => {
                  setTypeFilter("ALL");
                  setTypeSearchQuery("");
                  setTypeDropdownOpen(false);
                  setPage(1);
                }}
                className={`px-3 py-2 cursor-pointer border-b border-slate-100 flex items-center justify-between ${
                  typeFilter === "ALL"
                    ? "bg-blue-50 font-bold text-blue-900"
                    : "text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span>All GD Types</span>
                {typeFilter === "ALL" && <span className="text-blue-600 font-bold text-[11px]">✓</span>}
              </div>

              {/* Filtered GD Types */}
              {filteredTypes.length === 0 ? (
                <p className="px-3 py-2.5 text-slate-500">
                  No GD type matches &quot;{typeSearchQuery}&quot;
                </p>
              ) : (
                filteredTypes.map((t) => {
                  const isSelected = typeFilter === t.code;
                  return (
                    <div
                      key={t.code}
                      onClick={() => {
                        setTypeFilter(t.code);
                        setTypeSearchQuery(t.nameEn);
                        setTypeDropdownOpen(false);
                        setPage(1);
                      }}
                      className={`px-3 py-2 cursor-pointer flex items-center justify-between transition-colors ${
                        isSelected
                          ? "bg-blue-50 font-bold text-blue-900"
                          : "text-slate-800 hover:bg-slate-50"
                      }`}
                    >
                      <span>{t.nameEn}</span>
                      {isSelected && <span className="text-blue-600 font-bold text-[11px]">✓</span>}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* 3. Entry Date Range — From & To */}
        <div className="w-full sm:w-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
            <div className="flex flex-1 sm:flex-none min-w-0 items-center gap-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0">From:</span>
              <div className="flex-1 sm:flex-none min-w-0 sm:w-[128px] shrink-0 max-[399px]:[&_button]:w-6 max-[399px]:[&_button]:min-w-0 max-[399px]:[&_button]:min-h-0">
                <DatePickerDDMMYYYY
                  size="sm"
                  value={dateFrom}
                  max={dateTo || todayISO}
                  onValueChange={(val) => {
                    setDateFrom(val);
                    setPage(1);
                  }}
                  placeholder="DD/MM/YYYY"
                  title="Date From (DD/MM/YYYY)"
                  className="bg-white border-slate-200 shadow-2xs hover:border-slate-300 sm:!h-9 max-sm:!h-9 max-sm:!min-h-[36px] max-sm:!pl-2 max-sm:!pr-7 max-sm:!text-xs max-sm:!font-mono max-sm:!tracking-tight"
                />
              </div>
            </div>

            <span className="hidden sm:inline text-slate-400 font-medium px-0.5 shrink-0">|</span>

            <div className="flex flex-1 sm:flex-none min-w-0 items-center gap-1">
              <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0">To:</span>
              <div className="flex-1 sm:flex-none min-w-0 sm:w-[128px] shrink-0 max-[399px]:[&_button]:w-6 max-[399px]:[&_button]:min-w-0 max-[399px]:[&_button]:min-h-0">
                <DatePickerDDMMYYYY
                  size="sm"
                  value={dateTo}
                  min={dateFrom || undefined}
                  max={todayISO}
                  onValueChange={(val) => {
                    setDateTo(val);
                    setPage(1);
                  }}
                  placeholder="DD/MM/YYYY"
                  title="Date To (DD/MM/YYYY)"
                  className="bg-white border-slate-200 shadow-2xs hover:border-slate-300 sm:!h-9 max-sm:!h-9 max-sm:!min-h-[36px] max-sm:!pl-2 max-sm:!pr-7 max-sm:!text-xs max-sm:!font-mono max-sm:!tracking-tight"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Quick date presets */}
        <div className="hidden xl:flex items-center gap-1.5 shrink-0">
          {[
            { label: "Today", days: 1 },
            { label: "7 days", days: 7 },
            { label: "30 days", days: 30 },
          ].map(({ label, days }) => {
            const start = days <= 1 ? todayISO : getDateDaysAgoIsoIST(days - 1);
            const active = dateFrom === start && dateTo === todayISO;
            return (
              <button
                key={label}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setDateFrom(start);
                  setDateTo(todayISO);
                  setPage(1);
                }}
                title={`Show ${label}`}
                className={`h-9 px-2.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-blue-50 border-blue-300 text-blue-900 font-bold shadow-2xs"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Export PDF — hidden on mobile/tablet (in bottom nav); never clips on desktop when sidebar/filters expand */}
        <div className="hidden lg:flex items-center justify-end gap-2 shrink-0 ml-auto">
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={exportingPdf}
            onClick={handleExportDateRangePdf}
            title="Export PDF for selected date range"
            className="h-9 px-3.5 text-xs font-bold gap-1.5 shadow-sm shrink-0 cursor-pointer whitespace-nowrap"
          >
            {exportingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
            <span>{exportingPdf ? "Preparing..." : "Export PDF"}</span>
          </Button>
        </div>
      </div>

      {/* Main Smart GD Register */}
      {fetchError ? (
        <div role="alert" className="p-6 bg-red-50 border border-red-200 rounded-xl text-center space-y-3">
          <p className="text-sm font-bold text-red-800">{fetchError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fetchEntries()}
            className="gap-1.5 text-xs font-bold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Retry Loading GD Register</span>
          </Button>
        </div>
      ) : loading ? (
        <LoadingSkeleton count={5} />
      ) : paginatedData.total === 0 && !hasColumnFilters && !keyword.trim() && typeFilter === "ALL" ? (
        <EmptyState
          title={t("कोई रोजनामचा प्रविष्टि नहीं मिली", "No General Diary entries match the criteria")}
          description={t("प्रविष्टियां देखने हेतु दिनांक या फ़िल्टर बदलें।", "Try broadening your search or filter.")}
        />
      ) : (
        <div className="space-y-4">
          {showMobileList && (
            <div className="lg:hidden">
              {displayedRecords.length ? (
                <ul aria-label="Compact General Diary list" className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                  {displayedRecords.map((record) => {
                    const [date, ...timeParts] = record.activityDateTime.split(" ");
                    return (
                      <li key={record.id}>
                        <button
                          type="button"
                          onClick={() => openRecordPreview(record)}
                          className="grid w-full grid-cols-[minmax(2.25rem,auto)_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-2.5 text-left transition-colors hover:bg-blue-50/70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:hover:bg-slate-800"
                        >
                          <span title={record.gdNumber} className="max-w-16 border-r border-slate-200 pr-2 font-mono text-xs font-bold leading-tight text-blue-950 dark:border-slate-700 dark:text-blue-200">
                            <span className="block">GD</span>
                            <span className="block break-all">{getGdDisplayNumber(record)}</span>
                          </span>
                          <span className="min-w-0 space-y-0.5 [overflow-wrap:anywhere]">
                            <span className="block text-[11px] font-semibold leading-snug text-[#203c88] dark:text-blue-300">{record.typeDisplay || "—"}</span>
                            <span className="block text-xs font-bold leading-snug text-slate-950 dark:text-slate-100">{record.subject || "—"}</span>
                            <span className="block text-[11px] leading-snug text-slate-600 dark:text-slate-400">{record.entryForOfficer.name}</span>
                          </span>
                          <span className="flex items-center gap-1 text-right">
                            <span className="whitespace-nowrap text-[11px] leading-tight text-slate-600 dark:text-slate-300">
                              <span className="block font-semibold">{timeParts.join(" ")}</span>
                              <span className="block">{toDDMMYYYY(date)}</span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-[#203c88] dark:text-blue-300" aria-hidden="true" />
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState
                  title="No matching GD entries found"
                  description="Clear your search or column filter to view all entries."
                  actionLabel="Clear Filter & Show All"
                  onAction={handleClearAllAndShowAll}
                />
              )}
            </div>
          )}
          <div className={`rounded-t-xl border border-slate-200 border-b-0 bg-white shadow-2xs overflow-hidden ${showMobileList ? "hidden lg:block" : ""}`}>
            <div className="overflow-x-auto w-full">
              <table className={`w-full text-xs text-left ${customCols.length === 0 ? "min-w-[850px] xl:min-w-0" : "min-w-[1100px]"}`}>
              <thead className="bg-[#0b192c] text-white uppercase text-[11px] tracking-wider font-sans">
                <tr>
                  {columnOrder.map((col) => {
                    return (
                      <th
                        key={col}
                        className={`py-2.5 ${col === "gdNumber" ? "px-1.5 text-center" : "px-3"} align-top transition-all select-none ${
                          GD_COLUMN_WIDTHS[col] || ""
                        }`}
                      >
                        {renderGDColumnHeader(col)}
                      </th>
                    );
                  })}
                  {activeTab === "SUGGESTIONS_DRAFTS" && (
                    <th className="py-2.5 px-2.5 w-[112px] min-w-[112px] text-right align-top whitespace-nowrap">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {displayedRecords.length === 0 ? (
                  <tr>
                    <td colSpan={columnOrder.length + (activeTab === "SUGGESTIONS_DRAFTS" ? 1 : 0)} className="text-center py-12 text-slate-500 bg-slate-50/50">
                      <div className="flex flex-col items-center justify-center gap-2.5 max-w-md mx-auto">
                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                          <Filter className="w-5 h-5" />
                        </div>
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-800 text-sm">
                            {t("कोई रिकॉर्ड नहीं मिला (No matching records)", "No matching GD entries found")}
                          </p>
                          <p className="text-xs text-slate-500">
                            {t("खोजे गए शब्द या कॉलम फ़िल्टर को साफ़ करने हेतु नीचे क्लिक करें।", "Clear your search or column filter to view all entries.")}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearAllAndShowAll}
                          className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{t("फ़िल्टर साफ़ करें (Clear Filter)", "Clear Filter & Show All")}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedRecords.map((rec) => {
                  const isLocked = rec.isLocked;
                  const isSuggested = rec.status === "SUGGESTED";
                  const isDraft = rec.status === "DRAFT";

                  return (
                    <tr
                      key={rec.id}
                      onClick={(e) => {
                        if ((e.target as HTMLElement).closest("button, a, input, select")) return;
                        openRecordPreview(rec);
                      }}
                      className={`cursor-pointer hover:bg-blue-50/50 transition-colors ${
                        isSuggested ? "bg-purple-50/30" : isDraft ? "bg-amber-50/30" : ""
                      }`}
                      title={isSuggested || isDraft ? "Click anywhere on row to edit" : "Click anywhere on row to preview"}
                    >
                      {columnOrder.map((col) => renderGDCell(col, rec))}

                      {/* Suggestions & Drafts row actions: edit / delete */}
                      {activeTab === "SUGGESTIONS_DRAFTS" && (
                        <td className="py-2 px-2.5 align-middle text-right w-[112px] min-w-[112px]">
                          <div className="flex items-center justify-end gap-1">
                            {canCreateGdEntry && (
                              <Link href={`/general-diary/new?editDraft=${rec.id}`}>
                                <button
                                  type="button"
                                  className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-blue-50 text-slate-700 hover:text-blue-700 transition-colors shadow-2xs cursor-pointer flex items-center justify-center"
                                  title="Edit suggestion / draft"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              </Link>
                            )}
                            <button
                              type="button"
                              disabled={deletingRecordId === rec.id}
                              onClick={() => handleDeleteDraftRow(rec)}
                              className="p-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 hover:text-red-700 transition-colors shadow-2xs cursor-pointer disabled:opacity-50 flex items-center justify-center"
                              title="Delete suggestion / draft"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>

          {/* Pagination Footer */}
          <div className="flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 sm:gap-3 rounded-b-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow-2xs !mt-0">
            <div className="min-w-0 sm:w-auto flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-slate-600 whitespace-nowrap">Rows per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  aria-label="Rows per page"
                  className="h-7 px-2 py-0 bg-white border border-slate-300 rounded text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-[#0b192c] cursor-pointer"
                >
                  {[25, 50, 100, 200, 300, 500].map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </select>
              </div>
              <span className="sm:hidden truncate">
                {paginatedData.total === 0
                  ? "0"
                  : `${(paginatedData.page - 1) * pageSize + 1}–${Math.min(
                      paginatedData.page * pageSize,
                      paginatedData.total
                    )}`}{" "}
                of {paginatedData.total}
              </span>
              <span className="hidden sm:inline">
                Showing{" "}
                <strong>
                  {paginatedData.total === 0
                    ? "0"
                    : `${(paginatedData.page - 1) * pageSize + 1}–${Math.min(
                        paginatedData.page * pageSize,
                        paginatedData.total
                      )}`}
                </strong>{" "}
                of <strong>{paginatedData.total}</strong>
              </span>
            </div>
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="gap-1 text-xs px-2 sm:px-2.5 py-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Prev</span>
              </Button>

              {/* Numbered Page Buttons like 1, 2, 3... */}
              <div className="flex items-center gap-1">
                {Array.from({ length: Math.max(1, paginatedData.totalPages) }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => setPage(pageNum)}
                    className={`min-w-[28px] h-7 px-1.5 rounded text-xs font-bold transition-colors cursor-pointer flex items-center justify-center ${
                      page === pageNum
                        ? "bg-[#0b192c] text-white shadow-xs"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= paginatedData.totalPages}
                onClick={() => setPage((p) => Math.min(paginatedData.totalPages, p + 1))}
                className="gap-1 text-xs px-2 sm:px-2.5 py-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Export PDF Preview */}
      {exportPreviewOpen && exportPreviewMeta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-xs p-2 sm:p-4 print:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Export PDF Preview"
          onClick={() => setExportPreviewOpen(false)}
        >
          <div
            className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 bg-[#0b192c] px-4 py-3 text-white sm:px-5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-blue-300" />
                  <h3 className="truncate text-sm font-bold sm:text-base">Export PDF Preview</h3>
                </div>
                <p className="mt-0.5 text-[11px] text-blue-200/90">
                  {formatGdDateRange(exportPreviewMeta.startDate, exportPreviewMeta.endDate)} ·{" "}
                  {exportPreviewRecords.length} {exportPreviewRecords.length === 1 ? "entry" : "entries"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExportPreviewOpen(false)}
                className="rounded-lg p-1 text-white/80 transition-colors hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
                aria-label="Close export preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
              <p className="text-[11px] text-slate-500">
                Preview of the entries that will be included in the PDF.
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExportPreviewOpen(false)}
                  className="text-xs px-3 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmExportPdf}
                  disabled={exportPreviewDownloading}
                  className="gap-1.5 text-xs px-3 cursor-pointer"
                >
                  {exportPreviewDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileDown className="h-3.5 w-3.5" />
                  )}
                  <span>{exportPreviewDownloading ? "Exporting..." : "Export PDF"}</span>
                </Button>
              </div>
            </div>

            {exportPreviewError && (
              <div
                role="alert"
                className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 sm:mx-5"
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                {exportPreviewError}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto bg-slate-100 p-3 sm:p-4">
              <div className="rounded-lg border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-200 px-3 py-3 sm:px-4">
                  <div>
                    <h4 className="text-sm font-bold tracking-tight text-slate-900">{exportPreviewMeta.title}</h4>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {exportPreviewMeta.fallbackStation} ·{" "}
                      {formatGdDateRange(exportPreviewMeta.startDate, exportPreviewMeta.endDate)}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold text-slate-500">
                    {exportPreviewRecords.length} {exportPreviewRecords.length === 1 ? "entry" : "entries"}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                      <tr>
                        <th className="w-20 px-3 py-2">GD No.</th>
                        <th className="w-32 px-3 py-2">Date &amp; Time</th>
                        <th className="w-48 px-3 py-2">Entry for Officer</th>
                        <th className="w-36 px-3 py-2">GD Type</th>
                        <th className="w-52 px-3 py-2">Subject</th>
                        <th className="px-3 py-2">Brief Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {exportPreviewRecords.map((rec) => {
                        const [datePart, ...timeParts] = rec.activityDateTime.split(" ");
                        return (
                          <tr key={rec.id} className="align-top">
                            <td className="px-3 py-2 font-mono text-xs font-bold text-blue-950">
                              <span className="block">{getGdDisplayNumber(rec)}</span>
                              {(rec.status === "SUGGESTED" || rec.status === "DRAFT") && (
                                <span
                                  className={`mt-0.5 inline-block rounded border px-1 py-0.5 text-[9px] font-bold ${
                                    rec.status === "DRAFT"
                                      ? "border-amber-200 bg-amber-50 text-amber-700"
                                      : "border-purple-200 bg-purple-50 text-purple-700"
                                  }`}
                                >
                                  {rec.status === "DRAFT" ? "Draft" : "Suggestion"}
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 font-mono">
                              <span className="block font-bold text-slate-800">{toDDMMYYYY(datePart)}</span>
                              <span className="text-[11px] text-slate-500">{timeParts.join(" ")}</span>
                            </td>
                            <td className="px-3 py-2">
                              <span className="block font-bold text-slate-900">{rec.entryForOfficer.name}</span>
                              <span className="text-[11px] text-slate-500">
                                {rec.entryForOfficer.rank} • {rec.entryForOfficer.beltNumber}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-800">{rec.typeDisplay}</td>
                            <td className="px-3 py-2 font-semibold text-slate-900">{rec.subject}</td>
                            <td className="px-3 py-2 text-slate-700">
                              <p className="line-clamp-2 [overflow-wrap:anywhere]">{cleanGdNarrative(rec.narrative)}</p>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Inspection & Print Modal */}
      {selectedRecord && (
        <GDRecordModal
          record={selectedRecord}
          isOpen={inspectModalOpen}
          autoPrint={inspectAutoPrint}
          onClose={() => {
            setInspectModalOpen(false);
            setSelectedRecord(null);
            setInspectAutoPrint(false);
          }}
        />
      )}

      {/* Print Daily Register Modal (print preview + window.print) */}
      <GDPrintModal
        isOpen={printDailyRegisterOpen || printRegisterFromNav}
        onClose={() => {
          setPrintDailyRegisterOpen(false);
          if (printRegisterFromNav) {
            const url = new URL(window.location.href);
            url.searchParams.delete("printRegister");
            window.history.replaceState(null, "", url);
          }
        }}
        initialDate={selectedPrintDate}
      />

      {/* Brief Description Popup Dialog Modal */}
      {briefModalOpen && briefModalRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in-50"
          onClick={closeBriefModal}
        >
          <div
            className="relative w-full max-w-2xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col my-auto max-h-[90vh] animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b192c] text-white">
              <div className="flex items-center gap-2.5">
                <div className="hidden sm:flex w-8 h-8 rounded-lg bg-blue-500/20 border border-blue-400/40 items-center justify-center">
                  <FileText className="w-4 h-4 text-blue-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm leading-tight text-white">
                      {briefModalRecord.isLocked
                        ? `GD ${briefModalRecord.sequencePerDay ? String(briefModalRecord.sequencePerDay).padStart(2, "0") : briefModalRecord.gdNumber}`
                        : briefModalRecord.status === "SUGGESTED"
                        ? "Auto-Suggestion"
                        : "Draft Record"}
                    </h3>
                    {(briefModalRecord.typeDisplayHi || briefModalRecord.typeDisplay) && (
                      <span className="hidden sm:inline-block text-[10px] bg-white/10 text-slate-200 border border-white/20 px-2 py-0.5 rounded font-mono">
                        {briefModalRecord.typeDisplayHi || briefModalRecord.typeDisplay}
                      </span>
                    )}
                  </div>
                  <p className="hidden sm:block text-[11px] text-slate-300">
                    {t("Brief Description • सम्पूर्ण विवरण", "Brief description")}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeBriefModal}
                className="text-white hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors cursor-pointer"
                title="Close (ESC)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Sub-header / Metadata */}
            <div className="bg-slate-50 border-b border-slate-200 px-5 py-3 text-xs text-slate-700 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-slate-500 font-medium">Subject: </span>
                  <span className="font-bold text-slate-900">{briefModalRecord.subject}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
                  📅 {toDDMMYYYY(briefModalRecord.activityDateTime)}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <div>
                  <span className="text-slate-500">Officer: </span>
                  <span className="font-semibold text-slate-800">{briefModalRecord.entryForOfficer?.name || "N/A"}</span>
                  {briefModalRecord.entryForOfficer?.rank && (
                    <span className="text-slate-500">
                      {" "}
                      ({briefModalRecord.entryForOfficer.rank}
                      {briefModalRecord.entryForOfficer.beltNumber ? ` • ${briefModalRecord.entryForOfficer.beltNumber}` : ""})
                    </span>
                  )}
                </div>
                {briefModalRecord.policeStation && (
                  <div>
                    <span className="text-slate-500">Police Station: </span>
                    <span className="font-medium text-slate-700">{briefModalRecord.policeStation}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Narrative Body */}
            <div className="p-5 overflow-y-auto max-h-[50vh] flex-1">
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
                {t("Complete Narrative (दर्ज विवरण):", "Complete narrative:")}
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 text-sm leading-relaxed whitespace-pre-wrap font-sans select-text break-words [overflow-wrap:anywhere] [word-break:break-word]">
                {cleanGdNarrative(briefModalRecord.narrative) || "(No description recorded)"}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-between">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={copyBriefNarrative}
                className="gap-1.5 text-xs text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                {briefCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700 font-medium">Copied to Clipboard!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Text</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                onClick={closeBriefModal}
                className="bg-[#0b192c] hover:bg-slate-900 text-white text-xs px-4 cursor-pointer"
              >
                {t("Close (बंद करें)", "Close")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Uploaded Documents Modal */}
      {docModalRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded Documents"
          onClick={() => setDocModalRecord(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b192c] text-white">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center">
                  <Paperclip className="w-4 h-4 text-indigo-300" />
                </div>
                <div>
                  <h3 className="font-bold text-sm leading-tight text-white flex items-center gap-2">
                    <span>Uploaded Documents</span>
                    <span className="text-[10px] bg-indigo-500/30 text-indigo-200 px-2 py-0.5 rounded font-mono">
                      {docModalRecord.gdNumber}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-300">
                    Subject: {docModalRecord.subject}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDocModalRecord(null)}
                className="text-slate-300 hover:text-white p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body: List of documents */}
            <div className="p-5 overflow-y-auto max-h-[65vh] space-y-4 bg-slate-50/50">
              {(() => {
                const docs =
                  (docModalRecord.attachments && docModalRecord.attachments.length > 0)
                    ? docModalRecord.attachments
                    : docModalRecord.relatedRecords?.attachments || [];

                if (docs.length === 0) {
                  return (
                    <div className="text-center py-10 text-slate-500 text-sm">
                      No documents attached to this GD entry.
                    </div>
                  );
                }

                return docs.map((doc, idx) => {
                  const isImg = doc.type?.startsWith("image/");
                  const isPdf = doc.type === "application/pdf";

                  return (
                    <div
                      key={doc.id || idx}
                      className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3"
                    >
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2">
                          {isImg ? (
                            <ImageIcon className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <FileText className="w-4 h-4 text-amber-600 shrink-0" />
                          )}
                          <span className="font-bold text-xs sm:text-sm text-slate-900">
                            {doc.name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            ({(doc.size / 1024).toFixed(1)} KB)
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {doc.dataUrl && (
                            <a
                              href={doc.dataUrl}
                              download={doc.name}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 hover:bg-blue-100 px-2.5 py-1 rounded cursor-pointer transition-colors"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </a>
                          )}
                          {!docModalRecord.isLocked && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={deletingDocId === doc.id}
                              onClick={() => handleDeleteAttachment(docModalRecord.id, doc.id)}
                              className="text-[11px] font-bold text-red-700 border-red-300 hover:bg-red-50 px-2.5 py-1 h-auto cursor-pointer gap-1"
                            >
                              {deletingDocId === doc.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              <span>{deletingDocId === doc.id ? "Deleting…" : "Delete"}</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Document Preview (Image / PDF embed) */}
                      {doc.dataUrl && (
                        <div className="mt-2 bg-slate-100 rounded-lg p-2 flex items-center justify-center max-h-[400px] overflow-hidden border border-slate-200">
                          {isImg ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={doc.dataUrl}
                              alt={doc.name}
                              className="max-h-[380px] max-w-full object-contain rounded"
                            />
                          ) : isPdf ? (
                            <iframe
                              src={doc.dataUrl}
                              title={doc.name}
                              className="w-full h-[380px] rounded border border-slate-300"
                            />
                          ) : (
                            <div className="text-xs text-slate-500 py-6">
                              Preview not supported. Please click Download above to view.
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDocModalRecord(null)}
                className="text-xs px-4 cursor-pointer"
              >
                {t("Close (बंद करें)", "Close")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GeneralDiaryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading Smart General Diary Register...
        </div>
      }
    >
      <GeneralDiaryContent />
    </Suspense>
  );
}
