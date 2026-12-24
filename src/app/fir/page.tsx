"use client";

import { isMhcOrMmRole, isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { SupervisoryTransferModal, type SupervisoryTransferTarget } from "@/components/common/SupervisoryTransferModal";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { useLanguage } from "@/context/LanguageContext";
import { TransferredIoBanner } from "@/components/complaints/TransferredIoBanner";

import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Search,
  Filter,
  Calendar,
  Clock,
  Phone,
  MapPin,
  User,
  Shield,
  UserCheck,
  Check,
  CheckCircle,
  X,
  FileText,
  AlertTriangle,
  RefreshCw,
  MoveVertical,
  ChevronDown,
  Paperclip,
  Printer,
  AlertCircle,
  Edit3,
  Trash2,
  Scale,
  SlidersHorizontal,
  Columns3,
  PlusCircle,
  GripVertical,
  RotateCcw,
  ArrowRightLeft,
  Link2,
  Copy,
  LayoutList,
  Table2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { firPersistence, persistentFirService as firService } from "@/services/persistentFirService";
import { FIRItem, MainFIRStatus, getMainFIRStatus } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, PriorityBadge } from "@/components/ui/badge";
import { EmptyState, LoadingSkeleton } from "@/components/ui/state-views";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import { useSupervisoryStation, isAllStationsSelection } from "@/hooks/useSupervisoryStation";
import { formatDate, formatDateTime, getTodayIsoIST } from "@/lib/utils";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { FIRReceiptModal } from "@/components/fir/FIRReceiptModal";
import { TransferFIRModal } from "@/components/fir/TransferFIRModal";
import { LinkDuplicateFIRModal } from "@/components/fir/LinkDuplicateFIRModal";
import { TableManagerService, ManagedColumn } from "@/services/tableManagerService";
import { canRegisterFir, isUserAssignedIo, isFirVisibleToUser } from "@/lib/firIntegrity";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { BnssChallanCountdown } from "@/components/fir/BnssChallanCountdown";
import { ActsSectionsHoverTooltip } from "@/components/fir/ActsSectionsHoverTooltip";

// FIR numbers are written as FIR/<serial>/<year> (e.g. FIR/00027/2025). Sorting
// the raw string interleaves years ("FIR/00001/2024" vs "FIR/00001/2025") and
// misorders zero-padded serials, so sorting uses the record's firYear first and
// the serial number (first digit group of the reference) second — both numeric.
function firSerialNumber(value: unknown): number {
  const groups = String(value ?? "").match(/\d+/g) || [];
  return groups.length ? Number(groups[0]) : 0;
}

type FIRSortField =
  | "firNumber"
  | "policeStation"
  | "firDate"
  | "complainantName"
  | "actsAndSections"
  | "status"
  | "assignedIoName"
  | "daysPending";

const FIR_STATUS_OPTIONS = [
  { key: "UNDER_INVESTIGATION", label: "Under Investigation" },
  { key: "COMPLETED", label: "Completed" },
  { key: "PENDING_SUPERVISORY_REVIEW", label: "Pending Review" },
  { key: "CHARGESHEET_FILED", label: "Chargesheet Filed" },
  { key: "CLOSURE_REPORT_FILED", label: "Closure Filed" },
  { key: "UNTRACED", label: "Untraced" },
  { key: "CANCELLED", label: "Cancelled" },
];

const ALL_FIR_STATUS_KEYS = FIR_STATUS_OPTIONS.map((o) => o.key);
const LEGACY_FIR_STATUS_KEYS = ALL_FIR_STATUS_KEYS.filter((key) => key !== "COMPLETED");

function normalizeSelectedStatuses(saved: unknown): string[] {
  if (!Array.isArray(saved)) return ALL_FIR_STATUS_KEYS;
  const valid = Array.from(
    new Set(saved.filter((key): key is string => typeof key === "string" && ALL_FIR_STATUS_KEYS.includes(key)))
  );
  if (valid.length === 0) return ALL_FIR_STATUS_KEYS;
  // Before the Completed option existed, selecting all six legacy statuses meant
  // "everything". Keep that all-selected desk state after the upgrade.
  if (LEGACY_FIR_STATUS_KEYS.every((key) => valid.includes(key)) && !valid.includes("COMPLETED")) {
    return ALL_FIR_STATUS_KEYS;
  }
  return valid;
}

/** The filter uses the same effective status the Status column shows. */
function isCompletedFir(fir: FIRItem): boolean {
  return getMainFIRStatus(fir) === "Completed";
}

function firStatusFilterKey(fir: FIRItem): string {
  return isCompletedFir(fir) ? "COMPLETED" : (fir.status || "");
}

// ── FIR Register desk-state persistence ─────────────────────────────────────
// Opening an FIR profile and coming back must land the desk EXACTLY where it
// was: same filters, same page, same sort, same scroll. The profile's back
// button is a plain push to /fir, so the register remounts from scratch — these
// sessionStorage keys carry the desk state across that round trip
// (sessionStorage = per tab, cleared when the tab closes).
const FIR_VIEW_STORAGE_KEY = "cms_fir_register_view_v1";
const FIR_SCROLL_STORAGE_KEY = "cms_fir_register_scroll";
// Set by the FIR profile on unmount (must match the literal there): the
// register consumes it to restore the scroll depth the desk left at. Without
// the flag, a fresh navigation into the register keeps opening at the top.
const FIR_SCROLL_RETURN_FLAG = "cms_fir_register_scroll_return";

type FirRegisterViewState = {
  searchQuery: string;
  dateFrom: string;
  dateTo: string;
  selectedStatuses: string[];
  currentPage: number;
  pageSize: number;
  masterFilterTab: string;
  columnSearch: Record<string, string>;
  showAdvanceFilters: boolean;
  showDateFilter: boolean;
  // NOTE: sortField/sortDirection are deliberately NOT persisted — the register
  // must always OPEN newest-first (the default), so a stray header click cannot
  // stick an oldest-first order across visits.
};

function readFirRegisterView(): Partial<FirRegisterViewState> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(FIR_VIEW_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

// useLayoutEffect warns during SSR; the register is a client component that is
// still server-rendered for its first HTML, so pick the right one per runtime.
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function FIRRegisterPageContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const { currentUser } = useAuth();
  const searchParams = useSearchParams();

  const [firs, setFirs] = useState<FIRItem[]>([]);
  const { supervisoryStation, supervisoryStations } = useSupervisoryStation();
  // Desk state restores from sessionStorage so the profile round trip
  // (open FIR → back) lands exactly where the register was left.
  const [currentPage, setCurrentPage] = useState<number>(() => {
    const saved = Number(readFirRegisterView().currentPage);
    return Number.isFinite(saved) && saved >= 1 ? Math.floor(saved) : 1;
  });
  const [pageSize, setPageSize] = useState<number>(() => {
    const saved = Number(readFirRegisterView().pageSize);
    if (saved === 25 || saved === 50 || saved === 100 || saved === 200 || saved === 300 || saved === 500) {
      return saved;
    }
    return 200;
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(() => readFirRegisterView().searchQuery || "");
  // Date Range Search Filter (From - To)
  const [dateFrom, setDateFrom] = useState<string>(
    () => searchParams.get("dateFrom") || searchParams.get("from") || readFirRegisterView().dateFrom || ""
  );
  const [dateTo, setDateTo] = useState<string>(
    () => searchParams.get("dateTo") || searchParams.get("to") || readFirRegisterView().dateTo || ""
  );

  // Status Filter with Dropdown and Checkboxes
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(() => {
    return normalizeSelectedStatuses(readFirRegisterView().selectedStatuses);
  });
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);
  // Advance filter: investigating officer.
  const [ioFilter, setIoFilter] = useState<string>(() =>
    currentUser?.role === "ENQUIRY_OFFICER" ? "MINE" : "ALL"
  );
  const [showAdvanceFilters, setShowAdvanceFilters] = useState<boolean>(() => readFirRegisterView().showAdvanceFilters === true);
  const [showDateFilter, setShowDateFilter] = useState<boolean>(() => readFirRegisterView().showDateFilter === true);
  // Always use table view across all viewports.
  const [viewMode, setViewMode] = useState<"list" | "table">("table");

  useIsomorphicLayoutEffect(() => {
    if (window.innerWidth < 768) {
      const savedSize = Number(readFirRegisterView().pageSize);
      if (!savedSize) {
        setPageSize(25);
      }
    }
  }, []);

  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    underInvestigation: 0,
    chargesheetFiled: 0,
    closureFiled: 0,
    untracedCancelled: 0,
    pendingReview: 0,
  });

  const isAllSelected = selectedStatuses.length === ALL_FIR_STATUS_KEYS.length;

  const isSho = currentUser.role === "SHO" || currentUser.id === "usr_sho_1";
  const isDevAdmin = currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";
  const isSuperior =
    currentUser.role === "DSP_SUBDIV" ||
    currentUser.role === "SP_DISTRICT" ||
    currentUser.role === "SUPER_ADMIN";
  const isMhc = isMhcOrMmRole(currentUser.role);
  const canSupervisoryTransfer = isSpOrUnallottedDsp(currentUser);
  const [transferUnits, setTransferUnits] = useState<Array<{ id: string; name: string; district: string }>>([]);
  const [supervisoryModalState, setSupervisoryModalState] = useState<{
    open: boolean;
    mode: "TRANSFER" | "ASSIGN_IO";
    target: SupervisoryTransferTarget | null;
  }>({ open: false, mode: "TRANSFER", target: null });

  useEffect(() => {
    if (!canSupervisoryTransfer) return;
    fetch("/api/record-transfers?unitsOnly=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.units)) setTransferUnits(data.units);
      })
      .catch(() => {});
  }, [canSupervisoryTransfer]);
  const isIo = currentUser.role === "ENQUIRY_OFFICER" || (!isSho && !isMhc && !isSuperior);

  // Column visibility
  const [columnDropdownOpen, setColumnDropdownOpen] = useState(false);
  const columnDropdownRef = useRef<HTMLDivElement | null>(null);
  // Custom columns from Table Manager
  const [customCols, setCustomCols] = useState<ManagedColumn[]>(() => {
    return TableManagerService.getCustomColumns("fir");
  });

  useEffect(() => {
    const handleUpdate = () => {
      setCustomCols(TableManagerService.getCustomColumns("fir"));
    };
    window.addEventListener("cms_table_columns_changed", handleUpdate);
    return () => window.removeEventListener("cms_table_columns_changed", handleUpdate);
  }, []);

  const DEFAULT_FIR_VISIBLE_COLUMNS: Record<string, boolean> = {
    firNumber: true,
    policeStation: true,
    dateTime: true,
    complainant: true,
    actsPlace: true,
    status: true,
    assignedIo: true,
    daysPending: true,
    action: true,
  };

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("cms_fir_visible_columns");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return { ...DEFAULT_FIR_VISIBLE_COLUMNS, ...parsed };
        }
      }
    } catch {}
    return DEFAULT_FIR_VISIBLE_COLUMNS;
  });

  // Column Reordering (Grab & Drag)
  type FIRColKey = string;
  const DEFAULT_FIR_COLUMN_ORDER: FIRColKey[] = [
    "firNumber",
    "policeStation",
    "dateTime",
    "complainant",
    "actsPlace",
    "status",
    "assignedIo",
    "daysPending",
  ];

  const FIR_COL_TO_SORT_FIELD: Record<string, FIRSortField> = {
    firNumber: "firNumber",
    policeStation: "policeStation",
    dateTime: "firDate",
    complainant: "complainantName",
    actsPlace: "actsAndSections",
    status: "status",
    assignedIo: "assignedIoName",
    daysPending: "daysPending",
  };

  const FIR_COL_LABELS: Record<string, string> = {
    firNumber: "FIR No.",
    policeStation: "Police Station",
    dateTime: "Date & Time",
    complainant: "Complainant / Informant",
    actsPlace: "Acts, Sections & Place",
    status: "Status",
    assignedIo: "Investigating Officer (IO)",
    daysPending: "Days",
  };

  const getColLabel = (colKey: string) => {
    if (FIR_COL_LABELS[colKey]) return FIR_COL_LABELS[colKey];
    const found = customCols.find((c) => c.key === colKey);
    return found ? found.label : colKey;
  };

  const [columnOrder, setColumnOrder] = useState<FIRColKey[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("cms_fir_column_order");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length >= DEFAULT_FIR_COLUMN_ORDER.length) {
            return parsed;
          }
        }
      } catch {}
    }
    return DEFAULT_FIR_COLUMN_ORDER;
  });

  // Keep columnOrder and visibleColumns in sync with custom columns
  useEffect(() => {
    if (customCols.length > 0) {
      setColumnOrder((prev) => {
        const activeKeys = customCols.filter((c) => c.isActive).map((c) => c.key);
        const missing = activeKeys.filter((k) => !prev.includes(k));
        if (missing.length > 0) {
          const next = [...prev, ...missing];
          try {
            localStorage.setItem("cms_fir_column_order", JSON.stringify(next));
          } catch {}
          return next;
        }
        return prev;
      });
      setVisibleColumns((prev) => {
        const next = { ...prev };
        let changed = false;
        customCols.forEach((c) => {
          if (next[c.key] === undefined) {
            next[c.key] = c.isActive;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }
  }, [customCols]);

  const [draggedCol, setDraggedCol] = useState<FIRColKey | null>(null);
  const [dragOverCol, setDragOverCol] = useState<FIRColKey | null>(null);

  const handleColumnDrop = (targetCol: FIRColKey) => {
    if (!draggedCol || draggedCol === targetCol) return;
    setColumnOrder((prev) => {
      const next = [...prev];
      const srcIdx = next.indexOf(draggedCol);
      const tgtIdx = next.indexOf(targetCol);
      if (srcIdx === -1 || tgtIdx === -1) return prev;
      next.splice(srcIdx, 1);
      next.splice(tgtIdx, 0, draggedCol);
      try {
        localStorage.setItem("cms_fir_column_order", JSON.stringify(next));
      } catch {}
      return next;
    });
    setDraggedCol(null);
    setDragOverCol(null);
  };

  const resetColumnOrder = () => {
    const fullOrder = [
      ...DEFAULT_FIR_COLUMN_ORDER,
      ...customCols.filter((c) => c.isActive).map((c) => c.key),
    ];
    setColumnOrder(fullOrder);
    try {
      localStorage.removeItem("cms_fir_column_order");
    } catch {}
  };

  // Column-specific search states (click column name to search, click arrow to sort)
  const [columnSearch, setColumnSearch] = useState<Record<string, string>>(() => {
    const saved = readFirRegisterView().columnSearch;
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, string>) : {};
  });
  const [activeSearchCol, setActiveSearchCol] = useState<string | null>(null);

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("cms_fir_visible_columns", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const resetColumns = () => {
    const base: Record<string, boolean> = {
      firNumber: true,
      dateTime: true,
      complainant: true,
      actsPlace: true,
      status: true,
      assignedIo: true,
      daysPending: true,
      action: true,
    };
    customCols.forEach((c) => {
      base[c.key] = c.isActive;
    });
    setVisibleColumns(base);
    try {
      localStorage.removeItem("cms_fir_visible_columns");
    } catch {}
    resetColumnOrder();
  };

  // Master Filter Tabs
  const [masterFilterTab, setMasterFilterTab] = useState<string>(() => {
    const saved = readFirRegisterView().masterFilterTab;
    return typeof saved === "string" && saved ? saved : "ALL";
  });

  const handleMasterTabChange = (tab: string) => {
    setMasterFilterTab(tab);
    if (tab === "ALL") {
      setSelectedStatuses(ALL_FIR_STATUS_KEYS);
    } else if (tab === "UNDER_INVESTIGATION") {
      setSelectedStatuses(["UNDER_INVESTIGATION"]);
    } else if (tab === "PENDING_REVIEW") {
      setSelectedStatuses(["PENDING_SUPERVISORY_REVIEW"]);
    } else if (tab === "CHARGESHEET") {
      setSelectedStatuses(["CHARGESHEET_FILED"]);
    } else if (tab === "CLOSURE") {
      setSelectedStatuses(["CLOSURE_REPORT_FILED"]);
    } else if (tab === "UNTRACED_CANCELLED") {
      setSelectedStatuses(["UNTRACED", "CANCELLED"]);
    }
  };

  useEffect(() => {
    if (selectedStatuses.length === ALL_FIR_STATUS_KEYS.length) {
      setMasterFilterTab("ALL");
    } else if (selectedStatuses.length === 1 && selectedStatuses[0] === "UNDER_INVESTIGATION") {
      setMasterFilterTab("UNDER_INVESTIGATION");
    } else if (selectedStatuses.length === 1 && selectedStatuses[0] === "PENDING_SUPERVISORY_REVIEW") {
      setMasterFilterTab("PENDING_REVIEW");
    } else if (selectedStatuses.length === 1 && selectedStatuses[0] === "CHARGESHEET_FILED") {
      setMasterFilterTab("CHARGESHEET");
    } else if (selectedStatuses.length === 1 && selectedStatuses[0] === "CLOSURE_REPORT_FILED") {
      setMasterFilterTab("CLOSURE");
    } else if (
      selectedStatuses.length === 2 &&
      selectedStatuses.includes("UNTRACED") &&
      selectedStatuses.includes("CANCELLED")
    ) {
      setMasterFilterTab("UNTRACED_CANCELLED");
    }
  }, [selectedStatuses]);

  // Sorting — deliberately NOT restored from the saved desk state: the register
  // always opens newest-first (firDate desc), so a stray header click cannot
  // leave the desk stuck on oldest-first across visits. Within a sitting the
  // chosen sort keeps working (and resets page 1 via the signature effect).
  const [sortField, setSortField] = useState<FIRSortField>("firDate");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  // Receipt Modal
  const [receiptFir, setReceiptFir] = useState<FIRItem | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  // IO Assignment Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [selectedFirForAssign, setSelectedFirForAssign] = useState<FIRItem | null>(null);
  const [selectedIoId, setSelectedIoId] = useState("");
  const { officers: ioRoster, loading: ioRosterLoading, error: ioRosterError } = useFirIoRoster(selectedFirForAssign?.policeStation, selectedFirForAssign?.district);
  const [assignmentDirections, setAssignmentDirections] = useState("");
  const [assignmentSubmitting, setAssignmentSubmitting] = useState(false);

  // Transfer FIR & Link/Duplicate FIR Modals
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isLinkDuplicateModalOpen, setIsLinkDuplicateModalOpen] = useState(false);
  const [selectedFirForAction, setSelectedFirForAction] = useState<string | undefined>(undefined);

  useEscapeKey(isAssignModalOpen, () => setIsAssignModalOpen(false));
  useEscapeKey(statusDropdownOpen, () => setStatusDropdownOpen(false));
  useEscapeKey(columnDropdownOpen, () => setColumnDropdownOpen(false));
  useEscapeKey(Boolean(activeSearchCol), () => setActiveSearchCol(null));

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (columnDropdownRef.current && !columnDropdownRef.current.contains(event.target as Node)) {
        setColumnDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Fetch FIRs
  const fetchFirs = () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = firService.getAllFirs();
      setFirs(data);

      // FIR Register is the master list: every FIR in scope, whatever its
      // tracking state (Part A, Part B, completed) or status (closed, untraced,
      // cancelled). The workflow split lives in /fir/ui.
      const relevantData = data.filter((f) => isFirVisibleToUser(currentUser, f));

      const underInvestigation = relevantData.filter((f) => f.status === "UNDER_INVESTIGATION").length;
      const chargesheetFiled = relevantData.filter((f) => f.status === "CHARGESHEET_FILED").length;
      const closureFiled = relevantData.filter((f) => f.status === "CLOSURE_REPORT_FILED").length;
      const untracedCancelled = relevantData.filter((f) => f.status === "UNTRACED" || f.status === "CANCELLED").length;
      const pendingReview = relevantData.filter((f) => f.status === "PENDING_SUPERVISORY_REVIEW").length;

      setStatusCounts({
        all: relevantData.length,
        underInvestigation,
        chargesheetFiled,
        closureFiled,
        untracedCancelled,
        pendingReview,
      });
    } catch (err) {
      console.error("Failed to load FIRs:", err);
      setLoadError(err instanceof Error ? err.message : "Failed to load FIR records.");
    } finally {
      setLoading(false);
    }
  };

  // Re-pull the authoritative register from the server before rendering counts.
  // fetchFirs() alone only re-reads the browser store, which silently hides
  // records synced after sign-in (e.g. bulk FIR imports from another session).
  const refreshFirs = () => {
    setLoading(true);
    firPersistence.refresh().catch(() => {}).finally(() => fetchFirs());
  };

  useEffect(() => {
    const unsubscribe = firService.subscribe(() => {
      fetchFirs();
    });
    fetchFirs();
    // Re-hydrate from the server on every visit: the browser store only refreshes
    // at sign-in, so FIRs synced/imported after sign-in stay invisible (the
    // register kept showing an older count until a re-login).
    firPersistence.refresh().catch(() => {});
    return unsubscribe;
  }, []);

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

  // Filtered FIRs
  // IO options for the advance filter, limited to the ticked stations.
  const ioFilterOptions = useMemo(
    () => {
      const inScope = isAllStationsSelection(supervisoryStations)
        ? firs
        : firs.filter((f) => supervisoryStations.includes(f.policeStation || ""));
      return Array.from(new Set(inScope.map((f) => f.assignedIoName).filter((v): v is string => !!v))).sort();
    },
    [firs, supervisoryStations]
  );

  // When the station selection changes, drop an IO filter that is no longer valid.
  useEffect(() => {
    if (ioFilter !== "ALL" && ioFilter !== "MINE" && !ioFilterOptions.includes(ioFilter)) {
      setIoFilter("ALL");
    }
  }, [ioFilter, ioFilterOptions]);

  const filteredFirs = useMemo(() => {
    return firs.filter((fir) => {
      // Status Check
      if (!selectedStatuses.includes(firStatusFilterKey(fir))) {
        return false;
      }

      // Role and Police Station Visibility Check:
      // SHO & MHC see all FIRs of their police station.
      // Superior Officers (SP, DSP, ASP) see all FIRs across the district.
      // IO sees only FIRs assigned to them.
      if (!isFirVisibleToUser(currentUser, fir)) {
        return false;
      }

      // Advance filter: investigating officer — "MINE" keeps only the IO's own cases.
      if (ioFilter === "MINE") {
        const mine =
          (fir.assignedIoId && fir.assignedIoId === currentUser?.id) ||
          (!!currentUser?.name && fir.assignedIoName === currentUser.name);
        if (!mine) return false;
      } else if (ioFilter !== "ALL" && (fir.assignedIoName || "") !== ioFilter) {
        return false;
      }

      // District superiors can narrow the register to a ticked set of stations.
      if (
        (currentUser?.role === "DSP_SUBDIV" || currentUser?.role === "SP_DISTRICT" || currentUser?.role === "SUPER_ADMIN" || currentUser?.role === "ASP") &&
        !isAllStationsSelection(supervisoryStations) &&
        !supervisoryStations.includes(fir.policeStation || "")
      ) {
        return false;
      }

      // Search Filter — every field is read type-safely: imported records have
      // carried numeric values where strings are expected (e.g. accused names),
      // and calling string methods on them crashes the whole register view.
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const text = (value: unknown): string =>
          typeof value === "string" ? value.toLowerCase() : typeof value === "number" ? String(value) : "";
        const textMatch = (value: unknown): boolean => text(value).includes(query);
        // FIR numbers end with the registration year ("FIR/0202/2024"), so a plain
        // substring search for "202" matched every 2024 record and the register
        // looked unfiltered. Numeric queries now search the number body only, and
        // the year is matched separately when the query is a four-digit year.
        const numberMatch = (value: unknown): boolean => {
          const raw = text(value);
          if (!raw) return false;
          if (!/^\d+$/.test(query)) return raw.includes(query);
          return raw.replace(/[\/-]\d{4}$/, "").includes(query);
        };
        const yearMatch = /^(19|20)\d{2}$/.test(query) && String(fir.firYear || "").includes(query);
        const matchesNo = numberMatch(fir.firNumber) || yearMatch;
        const matchesCms = numberMatch(fir.cmsFirNumber) || yearMatch;
        const matchesComplaint = numberMatch(fir.sourceComplaintNumber) || yearMatch;
        const matchesComplainant = textMatch(fir.complainantName);
        const matchesPhone = textMatch(fir.complainantMobile);
        const matchesActs = textMatch(fir.actsAndSections);
        const matchesPlace = textMatch(fir.incidentPlace);
        const matchesIoName = textMatch(fir.assignedIoName);
        const matchesAccused = Array.isArray(fir.accusedList)
          ? fir.accusedList.some((acc) => textMatch(acc?.name))
          : false;

        if (
          !matchesNo &&
          !matchesCms &&
          !matchesComplaint &&
          !matchesComplainant &&
          !matchesPhone &&
          !matchesActs &&
          !matchesPlace &&
          !matchesIoName &&
          !matchesAccused
        ) {
          return false;
        }
      }

      // Column-specific search filters — same type-safe reads as above.
      for (const [col, term] of Object.entries(columnSearch)) {
        if (!term || !term.trim()) continue;
        const q = term.toLowerCase().trim();
        const text = (value: unknown): string =>
          typeof value === "string" ? value.toLowerCase() : typeof value === "number" ? String(value) : "";
        if (col === "firNumber") {
          // "202" must not match the "/2024" year suffix on every record.
          const numberText = (value: unknown): string =>
            /^\d+$/.test(q) ? text(value).replace(/[\/-]\d{4}$/, "") : text(value);
          const match =
            numberText(fir.firNumber).includes(q) ||
            numberText(fir.cmsFirNumber).includes(q) ||
            numberText(fir.sourceComplaintNumber).includes(q);
          if (!match) return false;
        } else if (col === "firDate") {
          const formatted = fir.firDate ? formatDate(fir.firDate) : "";
          const match =
            text(fir.firDate).includes(q) ||
            formatted.toLowerCase().includes(q) ||
            text(fir.firTime).includes(q);
          if (!match) return false;
        } else if (col === "policeStation") {
          const match = text(fir.policeStation).includes(q) || text(fir.district).includes(q);
          if (!match) return false;
        } else if (col === "complainantName") {
          const match = text(fir.complainantName).includes(q) || text(fir.complainantMobile).includes(q);
          if (!match) return false;
        } else if (col === "actsAndSections") {
          const match = text(fir.actsAndSections).includes(q) || text(fir.incidentPlace).includes(q);
          if (!match) return false;
        } else if (col === "status") {
          const match = text(fir.status).includes(q) || text(fir.mainStatus).includes(q);
          if (!match) return false;
        } else if (col === "assignedIoName") {
          if (!text(fir.assignedIoName).includes(q)) return false;
        } else if (col === "daysPending") {
          if (!String(fir.daysPending || 0).includes(q)) return false;
        }
      }

      // Date Range Filter (From - To)
      if (dateFrom || dateTo) {
        const firDateStr = (fir.firDate || fir.incidentDateFrom || "").slice(0, 10);
        if (dateFrom && firDateStr && firDateStr < dateFrom) {
          return false;
        }
        if (dateTo && firDateStr && firDateStr > dateTo) {
          return false;
        }
      }

      return true;
    });
  }, [firs, selectedStatuses, searchQuery, dateFrom, dateTo, columnSearch, isIo, isSho, isSuperior, isMhc, currentUser, supervisoryStation]);

  // Sorted FIRs
  const sortedFirs = useMemo(() => {
    return [...filteredFirs].sort((a, b) => {
      let aVal: any = a[sortField];
      let bVal: any = b[sortField];

      if (sortField === "daysPending") {
        aVal = a.daysPending || 0;
        bVal = b.daysPending || 0;
      }

      // FIR No. column: year first (the record's firYear), then the serial
      // number — never the raw string, which mixes FIR/00001/2024 with
      // FIR/00001/2025 and breaks on zero-padded serials.
      if (sortField === "firNumber") {
        const cmp = (Number(a.firYear) || 0) - (Number(b.firYear) || 0) || firSerialNumber(aVal) - firSerialNumber(bVal);
        return sortDirection === "asc" ? cmp : -cmp;
      }

      // DATE & TIME column: comparing the date string alone ignores the
      // registration time, so same-day records kept an arbitrary order. Combine
      // date + time (both fixed-width) into one chronological key.
      if (sortField === "firDate") {
        const key = (fir: { firDate?: string; firTime?: string }) =>
          `${fir.firDate || ""} ${(fir.firTime || "00:00").padStart(5, "0")}`;
        const cmp = key(a).localeCompare(key(b));
        return sortDirection === "asc" ? cmp : -cmp;
      }

      if (aVal === undefined || aVal === null) aVal = "";
      if (bVal === undefined || bVal === null) bVal = "";

      if (typeof aVal === "string" || typeof bVal === "string") {
        return sortDirection === "asc"
          ? String(aVal).localeCompare(String(bVal))
          : String(bVal).localeCompare(String(aVal));
      }
      return sortDirection === "asc" ? aVal - bVal : bVal - aVal;
    });
  }, [filteredFirs, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(sortedFirs.length / pageSize));
  const paginatedFirs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedFirs.slice(start, start + pageSize);
  }, [sortedFirs, currentPage, pageSize]);

  // Return to page 1 only when the desk CHANGES a filter, sort or page size —
  // never when the underlying list length changes (server re-pull, subscribe)
  // and never on the restored mount, so returning from an FIR profile stays on
  // the page where the profile was opened.
  const firViewSignature = [
    selectedStatuses.join(","),
    searchQuery,
    dateFrom,
    dateTo,
    pageSize,
    sortField,
    sortDirection,
    masterFilterTab,
    JSON.stringify(columnSearch),
  ].join("|");
  const prevFirViewSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevFirViewSignatureRef.current === null) {
      prevFirViewSignatureRef.current = firViewSignature;
      return;
    }
    if (prevFirViewSignatureRef.current !== firViewSignature) {
      prevFirViewSignatureRef.current = firViewSignature;
      setCurrentPage(1);
    }
  }, [firViewSignature]);

  // If the current page fell out of range because data shrank (transfers,
  // closures), clamp to the last available page instead of showing an empty one.
  useEffect(() => {
    if (!loading && firs.length > 0 && currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [loading, firs.length, currentPage, totalPages]);

  // Restore scroll position when returning from an FIR profile
  useEffect(() => {
    if (loading || firs.length === 0 || typeof window === "undefined") return;
    const savedY = sessionStorage.getItem("fir_register_scroll_y");
    if (savedY !== null) {
      sessionStorage.removeItem("fir_register_scroll_y");
      const y = Number(savedY);
      if (Number.isFinite(y) && y > 0) {
        const timer = setTimeout(() => {
          window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
        }, 120);
        return () => clearTimeout(timer);
      }
    }
  }, [loading, firs.length]);

  // Persist the desk state after every change; sessionStorage keeps it per tab
  // so the profile round trip (open FIR → back) restores filters, page and
  // panels. Sort is intentionally excluded — the register must open
  // newest-first every time.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const view: FirRegisterViewState = {
      searchQuery,
      dateFrom,
      dateTo,
      selectedStatuses,
      currentPage,
      pageSize,
      masterFilterTab,
      columnSearch,
      showAdvanceFilters,
      showDateFilter,
    };
    try {
      window.sessionStorage.setItem(FIR_VIEW_STORAGE_KEY, JSON.stringify(view));
    } catch {
      // Storage unavailable — the register simply won't persist its desk state.
    }
  }, [searchQuery, dateFrom, dateTo, selectedStatuses, currentPage, pageSize, masterFilterTab, columnSearch, showAdvanceFilters, showDateFilter, ioFilter]);

  // Remember scroll depth while browsing so the round trip lands at the same
  // row instead of the top of the register (rAF-throttled continuous save).
  useEffect(() => {
    if (typeof window === "undefined") return;
    let frame = 0;
    const saveNow = () => {
      try {
        window.sessionStorage.setItem(FIR_SCROLL_STORAGE_KEY, String(window.scrollY));
      } catch {
        // ignore — scroll memory is best-effort
      }
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        saveNow();
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
      }
    };
  }, []);

  // Capture the final position synchronously at unmount. This is a layout
  // effect on purpose: its cleanup runs in the commit's mutation phase —
  // before Next.js resets the window to the top for the navigation that
  // unmounts this page, so the desk's real depth is what gets saved.
  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    return () => {
      try {
        window.sessionStorage.setItem(FIR_SCROLL_STORAGE_KEY, String(window.scrollY));
      } catch {
        // ignore — scroll memory is best-effort
      }
    };
  }, []);

  // Restore the saved scroll ONLY when the desk is returning from an FIR
  // profile (the profile sets the return flag on unmount). Next.js App Router
  // scrolls the window back to the top after a push navigation — sometimes
  // after this page's own effects — so the saved position is also re-asserted
  // over the next few frames. That re-assertion cancels the moment the desk
  // scrolls itself (wheel / touch / keyboard / mouse), so it never fights the
  // user, and a fresh navigation into the register keeps opening at the top.
  // The flag consumption itself is the one-shot guard (StrictMode-safe).
  useIsomorphicLayoutEffect(() => {
    if (typeof window === "undefined") return;
    if (loading || firs.length === 0) return;
    let returning = false;
    try {
      returning = window.sessionStorage.getItem(FIR_SCROLL_RETURN_FLAG) === "1";
      if (returning) window.sessionStorage.removeItem(FIR_SCROLL_RETURN_FLAG);
    } catch {
      // ignore — treat a blocked storage as "not returning"
    }
    const saved = Number(window.sessionStorage.getItem(FIR_SCROLL_STORAGE_KEY) || 0);
    if (!returning || !(saved > 0)) return;

    const cancelEvents: Array<[string, Window]> = [
      ["wheel", window],
      ["touchstart", window],
      ["keydown", window],
      ["mousedown", window],
    ];
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      for (const [name, target] of cancelEvents) target.removeEventListener(name, cancel);
    };
    for (const [name, target] of cancelEvents) target.addEventListener(name, cancel, { passive: true });

    const scrollToSaved = () => {
      if (!cancelled) window.scrollTo(0, saved);
    };
    scrollToSaved();
    const raf1 = window.requestAnimationFrame(scrollToSaved);
    const raf2 = window.requestAnimationFrame(scrollToSaved);
    const timer = window.setTimeout(scrollToSaved, 150);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.clearTimeout(timer);
      cancel();
    };
  }, [loading, firs.length]);

  const handleSort = (field: FIRSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      // Date and FIR-reference columns read naturally with the newest case on
      // top, so the first click sorts newest-first; text columns start A→Z.
      setSortDirection(field === "firDate" || field === "firNumber" ? "desc" : "asc");
    }
  };

  const renderColumnHeader = (colKey: FIRColKey) => {
    const field = (FIR_COL_TO_SORT_FIELD[colKey] || colKey) as any;
    const label = getColLabel(colKey);
    const isSearching = activeSearchCol === field;
    const filterValue = columnSearch[field] || "";
    const isSorted = sortField === field;

    return (
      <div className="space-y-1 relative" data-column-search-box="true">
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          {/* Grab Handle + Column Name / Inline Search */}
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <span
              className="text-slate-400 hover:text-slate-700 cursor-grab active:cursor-grabbing p-0.5 rounded shrink-0 transition-colors"
              title={t("कॉलम पकड़कर इधर-उधर खींचें (Grab & drag to reorder position)", "Drag the column header to reorder it")}
            >
              <GripVertical className="w-3 h-3" />
            </span>

            {isSearching ? (
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex-1 min-w-0 animate-in fade-in-50"
              >
                <div className="relative">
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
                    style={{ color: "#000000", WebkitTextFillColor: "#000000", backgroundColor: "#ffffff" }}
                    className="cms-column-search-input w-full h-7 min-h-0! leading-none text-[12px]! px-2 py-0 bg-white! border-0! rounded outline-none! ring-0! shadow-none font-semibold pr-5 text-black! normal-case placeholder:text-slate-500!"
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
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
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
                className="flex items-center gap-1 font-bold text-slate-700 hover:text-blue-700 transition-colors text-left uppercase text-[11px] tracking-wider group cursor-pointer leading-tight min-w-0"
              >
                <span className="whitespace-normal break-words leading-tight">{label}</span>
                {filterValue && (
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse shrink-0" />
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
            className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
              isSorted
                ? "text-amber-300 bg-white/15"
                : "text-slate-300 hover:text-white hover:bg-white/10"
            }`}
          >
            <MoveVertical className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Active Filter Badge */}
        {!isSearching && filterValue ? (
          <div style={{ color: "#ffffff", backgroundColor: "#0b2b63" }} className="inline-flex items-center gap-1 text-[10px] text-white bg-[#0b2b63] px-1.5 py-0.5 rounded font-mono border border-blue-300">
            <span style={{ color: "#ffffff" }} className="truncate max-w-[90px] normal-case">&ldquo;{filterValue}&rdquo;</span>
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
              style={{ color: "#ffffff" }}
              className="bg-transparent text-white hover:text-red-300 ml-auto"
            >
              &times;
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  const renderFirCell = (colKey: FIRColKey, fir: FIRItem) => {
    switch (colKey) {
      case "firNumber":
        return (
          <td key="firNumber" className="py-2.5 px-2.5 align-top">
            <div className="space-y-1">
              <Link
                href={`/fir/${fir.id}`}
                className="font-mono font-bold text-red-700 hover:text-red-900 hover:underline flex items-center gap-1 text-xs"
              >
                <span>{fir.firNumber}</span>
              </Link>

              {fir.cmsFirNumber && fir.cmsFirNumber !== fir.firNumber && (
                <div className="flex items-center gap-1 text-[10px] text-slate-500 font-mono">
                  <span className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded">
                    {fir.cmsFirNumber}
                  </span>
                  {fir.cmsSyncStatus === "SYNCED" && (
                    <span className="text-emerald-600 font-bold" title="CMS Synced">
                      ✓
                    </span>
                  )}
                </div>
              )}

              {fir.sourceComplaintNumber && (
                <div className="pt-0.5">
                  <Link
                    href={`/complaints/${fir.sourceComplaintId || ""}`}
                    className="inline-flex items-center gap-1 text-[10px] font-mono text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 hover:bg-blue-100"
                    title="View Linked Complaint"
                  >
                    <span>Comp: {fir.sourceComplaintNumber}</span>
                  </Link>
                </div>
              )}

              {fir.isTransferred && (
                <div className="pt-0.5">
                  <span
                    className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-300"
                    title={`Transferred to ${fir.transferredToPoliceStation || ""}, ${fir.transferredToDistrict || ""}, ${fir.transferredToState || ""}`}
                  >
                    <ArrowRightLeft className="w-2.5 h-2.5 text-amber-600" />
                    <span>Transferred ({fir.transferredToState || "Inter-State"})</span>
                  </span>
                </div>
              )}

              {fir.isDuplicate && (
                <div className="pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold text-purple-800 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-300">
                    <Copy className="w-2.5 h-2.5 text-purple-600" />
                    <span>Duplicate FIR</span>
                  </span>
                </div>
              )}

              {fir.isCrossFir && (
                <div className="pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold text-rose-800 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-300">
                    <span>Cross-FIR</span>
                  </span>
                </div>
              )}

              {!fir.isDuplicate && !fir.isCrossFir && (fir.linkedFirsList?.length ?? 0) > 0 && (
                <div className="pt-0.5">
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold text-blue-800 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-300">
                    <Link2 className="w-2.5 h-2.5 text-blue-600" />
                    <span>Linked ({fir.linkedFirsList?.length})</span>
                  </span>
                </div>
              )}
            </div>
          </td>
        );

      case "policeStation":
        return (
          <td key="policeStation" className="py-2.5 px-2.5 align-top">
            <div className="text-xs font-semibold text-slate-800 leading-tight">
              {fir.policeStation || "—"}
            </div>
          </td>
        );

      case "dateTime":
        return (
          <td key="dateTime" className="py-2.5 px-2.5 align-top whitespace-nowrap">
            <div className="text-slate-800 font-semibold">{formatDate(fir.firDate)}</div>
            <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3 text-slate-400" />
              <span>{fir.firTime || "10:00"} hrs</span>
            </div>
          </td>
        );

      case "complainant":
        return (
          <td key="complainant" className="py-2.5 px-2.5 align-top max-w-[165px]">
            <div className="font-bold text-slate-900">{fir.complainantName}</div>
            {fir.complainantFatherSpouse && (
              <div className="text-[10px] text-slate-500">
                {/* CMP-05 fix: the stored value already carries its own marker
                    ("W/o …" / "Sh. …") — printing a hardcoded S/o before it
                    produced "S/o W/o …" for female complainants. */}
                {fir.complainantFatherSpouse}
              </div>
            )}
            <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
              <Phone className="w-3 h-3 text-slate-400" />
              <span>{fir.complainantMobile || "—"}</span>
            </div>
          </td>
        );

      case "actsPlace":
        return (
          <td key="actsPlace" className="py-2.5 px-2.5 align-top max-w-[210px]">
            <div className="font-bold text-slate-800 text-xs">
              <ActsSectionsHoverTooltip
                actsAndSections={fir.actsAndSections}
                actsAndSectionsList={fir.actsAndSectionsList}
                firNumber={fir.firNumber}
                className="line-clamp-2"
              />
            </div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-1 truncate">
              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate">{fir.incidentPlace}</span>
            </div>
          </td>
        );

      case "status": {
        const displayStatus = getMainFIRStatus(fir);
        return (
          <td key="status" className="py-2.5 px-2 align-top whitespace-nowrap">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                displayStatus === "Completed"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : fir.status === "UNDER_INVESTIGATION"
                  ? "bg-amber-50 text-amber-800 border-amber-200"
                  : fir.status === "CHARGESHEET_FILED"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : fir.status === "CLOSURE_REPORT_FILED"
                  ? "bg-blue-50 text-blue-800 border-blue-200"
                  : "bg-slate-100 text-slate-800 border-slate-200"
              }`}
            >
              {displayStatus}
            </span>
          </td>
        );
      }

      case "assignedIo":
        {
        const completed = isCompletedFir(fir);
        return (
          <td key="assignedIo" className="py-2.5 px-2.5 align-top max-w-[160px]">
            {fir.assignedIoName ? (
              <div className="space-y-1">
                <div className="font-bold text-slate-800 flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                  <span>{fir.assignedIoName}</span>
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {formatPoliceRank(fir.assignedIoRank) || "IO"} {fir.assignedIoBeltNumber ? `(${fir.assignedIoBeltNumber})` : ""}
                </div>
                {canSupervisoryTransfer && !completed && (
                  <div className="flex items-center gap-1 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSupervisoryModalState({
                          open: true,
                          mode: "ASSIGN_IO",
                          target: {
                            kind: "FIR",
                            id: fir.id,
                            reference: fir.firNumber,
                            policeStation: fir.policeStation,
                            district: fir.district,
                            currentOfficerName: fir.assignedIoName,
                            recordTransfers: fir.recordTransfers,
                          },
                        })
                      }
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                    >
                      Change IO
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSupervisoryModalState({
                          open: true,
                          mode: "TRANSFER",
                          target: {
                            kind: "FIR",
                            id: fir.id,
                            reference: fir.firNumber,
                            policeStation: fir.policeStation,
                            district: fir.district,
                            currentOfficerName: fir.assignedIoName,
                            recordTransfers: fir.recordTransfers,
                          },
                        })
                      }
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 cursor-pointer"
                    >
                      Transfer
                    </button>
                  </div>
                )}
              </div>
            ) : canSupervisoryTransfer ? (
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    setSupervisoryModalState({
                      open: true,
                      mode: "ASSIGN_IO",
                      target: {
                        kind: "FIR",
                        id: fir.id,
                        reference: fir.firNumber,
                        policeStation: fir.policeStation,
                        district: fir.district,
                        recordTransfers: fir.recordTransfers,
                      },
                    })
                  }
                  disabled={completed}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 px-2 py-1 rounded border border-blue-200 transition-colors ${
                    completed ? "opacity-40 cursor-not-allowed" : "hover:bg-blue-100 cursor-pointer"
                  }`}
                >
                  <UserCheck className="w-3 h-3" />
                  <span>Assign IO</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSupervisoryModalState({
                      open: true,
                      mode: "TRANSFER",
                      target: {
                        kind: "FIR",
                        id: fir.id,
                        reference: fir.firNumber,
                        policeStation: fir.policeStation,
                        district: fir.district,
                        recordTransfers: fir.recordTransfers,
                      },
                    })
                  }
                  disabled={completed}
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 px-2 py-1 rounded border border-amber-200 transition-colors ${
                    completed ? "opacity-40 cursor-not-allowed" : "hover:bg-amber-100 cursor-pointer"
                  }`}
                >
                  <span>Transfer</span>
                </button>
              </div>
            ) : isSho ? (
              <button
                type="button"
                onClick={() => handleOpenAssign(fir)}
                disabled={completed}
                className={`inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-blue-50 px-2.5 py-1 rounded border border-blue-200 transition-colors ${
                  completed ? "opacity-40 cursor-not-allowed" : "hover:bg-blue-100 cursor-pointer"
                }`}
                title={completed ? "Completed FIR — IO assignment is locked" : "Assign Investigating Officer (IO)"}
              >
                <UserCheck className="w-3 h-3" />
                <span>Assign IO</span>
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-slate-500">Unassigned</span>
            )}
          </td>
        );
        }

      case "daysPending":
        return (
          <td key="daysPending" className="py-3 px-2 align-top text-center">
            <span className="font-mono font-bold text-slate-700">
              {fir.daysPending || 0}d
            </span>
          </td>
        );

      default: {
        const customDef = customCols.find((c) => c.key === colKey);
        return (
          <td key={colKey} className="py-3 px-3.5 align-top text-xs text-slate-700">
            <span className="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
              {customDef?.defaultValue || "—"}
            </span>
          </td>
        );
      }
    }
  };

  const handleOpenAssign = (fir: FIRItem) => {
    if (!isSho) {
      alert("Access Denied: Investigating Officer must be assigned by SHO only (PPR Rule 22.48).");
      return;
    }
    if (isCompletedFir(fir)) {
      alert(`${fir.firNumber} is completed. IO assignment is locked for completed FIRs.`);
      return;
    }
    setSelectedFirForAssign(fir);
    setSelectedIoId(fir.assignedIoId || "");
    setAssignmentDirections(fir.assignedDirections || "");
    setIsAssignModalOpen(true);
  };

  const handleConfirmAssign = async () => {
    if (!isSho) {
      alert("Access Denied: Investigating Officer must be assigned by SHO only (PPR Rule 22.48).");
      return;
    }
    if (selectedFirForAssign && isCompletedFir(selectedFirForAssign)) {
      alert(`${selectedFirForAssign.firNumber} is completed. IO assignment is locked for completed FIRs.`);
      setIsAssignModalOpen(false);
      setSelectedFirForAssign(null);
      return;
    }
    if (!selectedFirForAssign || !selectedIoId) return;
    const selectedOfficer = ioRoster.find((eo) => eo.id === selectedIoId);
    if (!selectedOfficer) return;

    setAssignmentSubmitting(true);
    try {
      await firService.assignIo(
        selectedFirForAssign.id,
        selectedOfficer.id,
        selectedOfficer.name,
        selectedOfficer.rank,
        assignmentDirections,
        currentUser.name,
        selectedOfficer
      );
      setIsAssignModalOpen(false);
      setSelectedFirForAssign(null);
    } catch (err) {
      console.error("Failed to assign IO:", err);
    } finally {
      setAssignmentSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in-50">
      {/* Column-search field: white with black text in every theme. Kept inline
          so the rule ships with the component bundle instead of a cached CSS chunk. */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            input.cms-column-search-input:not(#cms-column-search-never) {
              background-color: #ffffff !important;
              color: #000000 !important;
              -webkit-text-fill-color: #000000 !important;
              caret-color: #000000 !important;
              border-color: #94a3b8 !important;
              opacity: 1 !important;
            }
            input.cms-column-search-input:not(#cms-column-search-never)::placeholder {
              color: #64748b !important;
              -webkit-text-fill-color: #64748b !important;
              opacity: 1 !important;
            }
          `,
        }}
      />
      {/* Top Actions: FIR Register title (left) + Register FIR, Transfer FIR, Link / Duplicate FIR, Advance Filters */}
      <div className="cms-fir-toolbar flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 min-w-0">
        <TransferredIoBanner mode="fir" policeStation={supervisoryStation} />
        <h1 className="text-base sm:text-xl font-bold text-[#102348] dark:text-white mr-auto whitespace-nowrap">
          {t("एफ.आई.आर. रजिस्टर", "FIR Register")}
        </h1>
        {canRegisterFir(currentUser.role) && <Link href="/fir/register" className="cms-register-fir-action hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-bold"><PlusCircle className="w-3.5 h-3.5" />Register FIR</Link>}
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0">
        <Button
          type="button"
          onClick={() => {
            setSelectedFirForAction(undefined);
            setIsTransferModalOpen(true);
          }}
          className="flex-1 sm:flex-none justify-center bg-[#203c88] hover:bg-[#172e70] text-white font-semibold sm:font-bold text-xs h-10 sm:h-9 min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3.5 rounded-lg sm:rounded-xl shadow-2xs sm:shadow-xs flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all cursor-pointer border border-[#203c88]"
          title="Transfer FIR to another Police Station / District / State under BNSS"
        >
          <ArrowRightLeft className="hidden sm:inline w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="sm:hidden">{t("स्थानांतरण", "Transfer")}</span>
          <span className="hidden sm:inline">{t("एफ.आई.आर. स्थानांतरण", "Transfer FIR")}</span>
        </Button>

        <Button
          type="button"
          onClick={() => {
            setSelectedFirForAction(undefined);
            setIsLinkDuplicateModalOpen(true);
          }}
          className="flex-1 sm:flex-none justify-center bg-[#203c88] hover:bg-[#172e70] text-white font-semibold sm:font-bold text-xs h-10 sm:h-9 min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3.5 rounded-lg sm:rounded-xl shadow-2xs sm:shadow-xs flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-all cursor-pointer border border-[#203c88]"
          title="Link two FIRs (Duplicate / Cross-FIR / Connected)"
        >
          <span className="sm:hidden">{t("लिंक FIR", "Link FIR")}</span>
          <span className="hidden sm:inline">{t("लिंक / डुप्लीकेट FIR", "Link / Duplicate FIR")}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => setShowAdvanceFilters((prev) => !prev)}
          className={`flex-1 sm:flex-none justify-center flex items-center gap-1.5 h-10 sm:h-9 min-h-[40px] sm:min-h-[36px] px-2.5 sm:px-3 rounded-lg sm:rounded-xl text-xs font-semibold whitespace-nowrap transition-all border ${
            showAdvanceFilters
              ? "bg-slate-100 border-slate-400 text-slate-800 shadow-inner"
              : "bg-white border-slate-300 text-slate-700 hover:bg-slate-50 shadow-2xs"
          }`}
          title="Toggle Advance Filters"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600 shrink-0" />
          <span className="sm:hidden">{t("फ़िल्टर", "Filters")}</span>
          <span className="hidden sm:inline">{t("उन्नत फ़िल्टर", "Advance Filters")}</span>
          <ChevronDown
            className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-200 ${
              showAdvanceFilters ? "rotate-180" : ""
            }`}
          />
        </Button>
        </div>
      </div>

      {/* Search (Always Visible) & Table Filter Controls (Toggleable via Advance Filters) */}
      <div className="cms-fir-toolbar flex flex-col gap-2">
        {/* Row 1 (Mobile): Search + Date Toggle + Refresh | Desktop: Search + Status + IO + Columns + Refresh + Dates */}
        <div className="flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center gap-2">
          {/* Search + Mobile Date Toggle & Refresh */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 lg:flex-initial lg:w-[260px] xl:w-[300px]">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder={t("एफ.आई.आर. नं., शिकायतकर्ता, धारा, IO खोजें...", "Search FIR No., Complainant, Section, IO...")}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 pl-9 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 bg-white focus:outline-hidden focus:ring-2 focus:ring-red-500/20 focus:border-red-500 transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Clear Search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {showAdvanceFilters && (
              <>
                {/* Mobile Date Toggle */}
                <button
                  type="button"
                  onClick={() => setShowDateFilter((prev) => !prev)}
                  className={`lg:hidden h-9 px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer animate-in fade-in-50 duration-200 ${
                    showDateFilter || dateFrom || dateTo
                      ? "bg-slate-100 border-slate-400 text-slate-900"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                  title="Filter by Date Range"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span>{t("दिनांक", "Dates")}</span>
                  {(dateFrom || dateTo) && <span className="w-1.5 h-1.5 rounded-full bg-red-600" />}
                </button>

                {/* Mobile Refresh */}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={refreshFirs}
                  className="lg:hidden h-9 w-9 p-0 border-slate-200 bg-white text-slate-700 shadow-2xs shrink-0 animate-in fade-in-50 duration-200"
                  title="Refresh FIR Register"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                </Button>
              </>
            )}
          </div>

          {showAdvanceFilters && (
            <>
              {/* Row 2 (Mobile): Full-width Status | Desktop: Inline Tools */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 animate-in fade-in-50 duration-200">

              {/* Status Multi-select */}
              <div className="relative min-w-0" ref={statusDropdownRef}>
                <button
                  onClick={() => setStatusDropdownOpen(!statusDropdownOpen)}
                  className="w-full h-9 flex items-center justify-between gap-1.5 px-2.5 lg:px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <Filter className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">{t("स्थिति", "Status")}</span>
                    <span className="w-5 h-5 rounded-full bg-slate-100 text-[10px] flex items-center justify-center font-bold shrink-0">
                      {selectedStatuses.length}
                    </span>
                  </span>
                  <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                </button>

              {statusDropdownOpen && (
                <div className="absolute left-0 sm:left-auto right-0 mt-1.5 w-full sm:w-60 bg-white border border-slate-200 rounded-xl shadow-xl z-30 p-2 text-xs animate-in fade-in-50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 px-1">
                    <span className="font-bold text-slate-800">{t("स्थिति के अनुसार फ़िल्टर", "Filter by Status")}</span>
                    <button
                      onClick={() =>
                        setSelectedStatuses(
                          isAllSelected ? [] : ALL_FIR_STATUS_KEYS
                        )
                      }
                      className="text-[11px] text-red-600 hover:underline font-medium"
                    >
                      {isAllSelected ? t("सभी हटाएं", "Deselect All") : t("सभी चुनें", "Select All")}
                    </button>
                  </div>
                  <div className="space-y-1 py-1 max-h-56 overflow-y-auto">
                    {FIR_STATUS_OPTIONS.map((opt) => {
                      const isChecked = selectedStatuses.includes(opt.key);
                      return (
                        <label
                          key={opt.key}
                          className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-slate-700 select-none"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              if (isChecked) {
                                setSelectedStatuses(selectedStatuses.filter((k) => k !== opt.key));
                              } else {
                                setSelectedStatuses([...selectedStatuses, opt.key]);
                              }
                            }}
                            className="w-3.5 h-3.5 rounded text-red-600 focus:ring-red-500 border-slate-300"
                          />
                          <span>{opt.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Investigating Officer Filter — SHO/MHC pick an IO, an IO sees own cases */}
            <div className="relative min-w-0">
              <div className="relative flex items-center">
                <UserCheck className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
                <select
                  value={ioFilter}
                  onChange={(e) => setIoFilter(e.target.value)}
                  className="w-full h-10 sm:h-9 pl-8 pr-8 py-1.5 text-xs font-semibold text-slate-700 bg-white bg-none border border-slate-200 rounded-lg hover:bg-slate-50 focus:ring-2 focus:ring-red-500/20 focus:border-red-500 focus:outline-hidden transition-colors shadow-2xs cursor-pointer appearance-none [-webkit-appearance:none] [-moz-appearance:none] truncate"
                  title={t("जांच अधिकारी के अनुसार फ़िल्टर", "Filter by Investigating Officer")}
                >
                  <option value="ALL">{t("सभी जांच अधिकारी", "All Investigating Officers")}</option>
                  <option value="MINE">{t("मेरी एफ.आई.आर. (स्वयं)", "My FIRs (assigned to me)")}</option>
                  {ioFilterOptions.map((io) => (
                    <option key={io} value={io}>
                      {io}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
              </div>
            </div>

            {/* Columns Selector (Desktop only — hidden on < md mobile view) */}
            <div className="relative hidden md:block" ref={columnDropdownRef}>
              <button
                onClick={() => setColumnDropdownOpen(!columnDropdownOpen)}
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors shadow-2xs"
                title="Configure Table Columns"
              >
                <Columns3 className="w-3.5 h-3.5 text-slate-500" />
                <span>Columns</span>
                <ChevronDown className="w-3 h-3 text-slate-400" />
              </button>

              {columnDropdownOpen && (
                <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-30 p-2 text-xs animate-in fade-in-50">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100 px-1">
                    <span className="font-bold text-slate-800">Toggle Columns</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={resetColumnOrder}
                        className="text-[11px] text-slate-600 hover:text-slate-900 hover:underline font-medium cursor-pointer"
                        title={t("कॉलम क्रम रीसेट करें", "Reset column order")}
                      >
                        Reset Order
                      </button>
                      <button
                        onClick={resetColumns}
                        className="text-[11px] text-red-600 hover:underline font-medium cursor-pointer"
                      >
                        Reset All
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1 py-1">
                    {Object.entries({
                      firNumber: "FIR Number",
                      dateTime: "Date & Time",
                      complainant: "Complainant",
                      actsPlace: "Acts & Occurrence",
                      status: "Status",
                      assignedIo: "Investigating Officer",
                      daysPending: "Days in Progress",
                      action: "Actions",
                    }).map(([key, label]) => {
                      const isChecked = visibleColumns[key as keyof typeof visibleColumns];
                      return (
                        <label
                          key={key}
                          className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-slate-50 cursor-pointer text-slate-700 select-none"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleColumn(key as keyof typeof visibleColumns)}
                            className="w-3.5 h-3.5 rounded text-red-600 focus:ring-red-500 border-slate-300"
                          />
                          <span>{label}</span>
                        </label>
                      );
                    })}

                    {customCols.length > 0 && (
                      <div className="pt-2 border-t border-slate-100">
                        <span className="text-[10px] font-bold text-indigo-700 uppercase px-1">
                          Custom Columns (Table Manager)
                        </span>
                        <div className="space-y-1 mt-1">
                          {customCols.map((c) => {
                            const isChecked = visibleColumns[c.key] ?? c.isActive;
                            return (
                              <label
                                key={c.key}
                                className="flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-indigo-50/50 cursor-pointer text-slate-700 select-none text-[11px]"
                              >
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => toggleColumn(c.key)}
                                  className="w-3.5 h-3.5 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                                />
                                <span className="truncate">{c.label}</span>
                                <span className="text-[9px] font-semibold bg-indigo-100 text-indigo-700 px-1 rounded ml-auto">
                                  Custom
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-slate-100 space-y-1 px-1">
                    <div className="text-[10px] text-slate-500">
                      💡 <em>{t("कॉलम का क्रम बदलने के लिए उसका शीर्षक खींचें।", "Drag column headers to reorder them.")}</em>
                    </div>
                    <Link
                      href="/settings?tab=table-manager"
                      className="flex items-center justify-between text-[11px] font-bold text-indigo-600 hover:text-indigo-800 pt-1"
                    >
                      <span>{t("+ कॉलम जोड़ें या प्रबंधित करें", "+ Add/Manage Columns")}</span>
                      <span>&rarr;</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Desktop Refresh Button */}
            <Button
              variant="outline"
              size="sm"
              onClick={refreshFirs}
              className="hidden lg:inline-flex border-slate-200 text-slate-700 shadow-2xs"
              title="Refresh FIR Register"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>

          {/* Desktop Inline Date Range Search: From - To */}
          <div className="hidden lg:flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0 whitespace-nowrap">From:</span>
              <div className="w-[128px]">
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

            <span className="text-slate-300 font-light">|</span>

            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-tight shrink-0 whitespace-nowrap">To:</span>
              <div className="w-[128px]">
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
                title={t("Clear Date Filter (दिनांक फ़िल्टर हटाएं)", "Clear date filter")}
                className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1 rounded-md transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
            </>
          )}
        </div>

        {/* Mobile Collapsible Date Range Row */}
        {showAdvanceFilters && (showDateFilter || dateFrom || dateTo) && (
            <div className="lg:hidden flex flex-wrap items-center gap-2 bg-white p-2 rounded-lg border border-slate-200 shadow-2xs">
              <div className="flex items-center gap-1 flex-1 min-w-[130px]">
                <span className="text-[11px] font-bold text-slate-500 uppercase">From:</span>
                <div className="flex-1">
                  <DatePickerDDMMYYYY
                    size="sm"
                    value={dateFrom}
                    max={dateTo || getTodayIsoIST()}
                    onValueChange={(val) => setDateFrom(val)}
                    title="Date From (DD/MM/YYYY)"
                    className="bg-white border-slate-200"
                  />
                </div>
              </div>
              <div className="flex items-center gap-1 flex-1 min-w-[130px]">
                <span className="text-[11px] font-bold text-slate-500 uppercase">To:</span>
                <div className="flex-1">
                  <DatePickerDDMMYYYY
                    size="sm"
                    value={dateTo}
                    min={dateFrom || undefined}
                    max={getTodayIsoIST()}
                    onValueChange={(val) => setDateTo(val)}
                    title="Date To (DD/MM/YYYY)"
                    className="bg-white border-slate-200"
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
                  title={t("Clear Date Filter (दिनांक फ़िल्टर हटाएं)", "Clear date filter")}
                  className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded-md transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
      </div>

      {/* Main FIR View: List View or Table View */}
      {viewMode === "list" ? (
        <div className="space-y-2.5">
          {loading ? (
            <Card className="border-slate-200 shadow-xs bg-white p-6">
              <LoadingSkeleton count={3} />
            </Card>
          ) : loadError ? (
            <Card className="border-slate-200 shadow-xs bg-white p-6 text-center">
              <div className="inline-flex flex-col items-center gap-2 p-4 bg-red-50/70 border border-red-200 rounded-xl">
                <AlertCircle className="w-6 h-6 text-red-600" />
                <p className="text-xs font-semibold text-red-800">{loadError}</p>
                <Button size="sm" variant="outline" onClick={refreshFirs} className="text-xs">
                  Retry
                </Button>
              </div>
            </Card>
          ) : sortedFirs.length === 0 ? (
            <EmptyState
              title={isIo ? `No FIRs Assigned to ${currentUser.name}` : "No FIRs Found"}
              description={
                searchQuery || dateFrom || dateTo || Object.values(columnSearch).some((term) => term.trim())
                  ? "No FIR records matched your search terms or date filter."
                  : isIo
                  ? "You currently have no First Information Reports assigned for investigation."
                  : "No First Information Reports in the selected category."
              }
            />
          ) : (
            paginatedFirs.map((fir) => {
              const firStatus = getMainFIRStatus(fir);
              return (
                <div
                  key={fir.id}
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      sessionStorage.setItem("fir_register_scroll_y", String(window.scrollY));
                    }
                    router.push(`/fir/${fir.id}`);
                  }}
                  className="bg-white border border-slate-200 rounded-xl p-3 shadow-2xs hover:border-slate-300 transition-all cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-extrabold text-red-700">
                      {fir.firNumber}
                    </span>
                    <StatusBadge status={firStatus} />
                  </div>

                  <div className="flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">
                        {fir.policeStation || "—"}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {fir.district ? `${fir.district}, Haryana • ` : ""}
                        Complainant: {fir.complainantName || "—"}
                      </div>
                    </div>
                    <div className="text-right text-[11px] font-semibold text-slate-600 shrink-0 whitespace-nowrap">
                      <div>{formatDate(fir.firDate)}</div>
                      {fir.firTime && <div className="text-[10px] text-slate-400">{fir.firTime} hrs</div>}
                    </div>
                  </div>

                  {fir.actsAndSections && (
                    <div className="text-[11px] text-slate-700 truncate">
                      <span className="font-bold text-slate-900">Sections: </span>
                      <ActsSectionsHoverTooltip
                        actsAndSections={fir.actsAndSections}
                        actsAndSectionsList={fir.actsAndSectionsList}
                        firNumber={fir.firNumber}
                        className="inline"
                      />
                    </div>
                  )}

                  <div
                    className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1.5 text-[11px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <span className="font-bold text-blue-800 truncate">
                      IO: {fir.assignedIoName || "Unassigned"}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setReceiptFir(fir);
                          setIsReceiptOpen(true);
                        }}
                        className="h-11 w-11 sm:h-7 sm:w-7 p-0 border-slate-200 bg-white text-slate-600 hover:text-blue-600"
                        title="Print Statutory FIR Copy"
                        aria-label="Print Statutory FIR Copy"
                      >
                        <Printer className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                      </Button>
                      {isSho && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenAssign(fir)}
                          disabled={isCompletedFir(fir)}
                          className="h-11 w-11 sm:h-7 sm:w-7 p-0 border-slate-200 bg-white text-slate-600 hover:text-amber-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          title={isCompletedFir(fir) ? "Completed FIR — IO assignment is locked" : fir.assignedIoId ? "Change IO" : "Assign IO"}
                          aria-label={fir.assignedIoId ? "Change IO" : "Assign IO"}
                        >
                          <UserCheck className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </Button>
                      )}
                      <Link
                        href={`/fir/${fir.id}`}
                        className="inline-flex items-center min-h-[44px] sm:min-h-0 px-2 sm:px-0 sm:pl-1 font-bold text-slate-700 hover:text-red-700 whitespace-nowrap"
                      >
                        Open →
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
      <Card className="cms-fir-table border-slate-200 shadow-xs overflow-hidden bg-white max-w-full">
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                {columnOrder.map((col) => {
                  if (!visibleColumns[col]) return null;
                  const isDragging = draggedCol === col;
                  const isOver = dragOverCol === col;

                  // Keep header chrome (drag handle + label + search + sort) readable;
                  // a narrower table scrolls horizontally instead of crushing labels.
                  const minWidthClass =
                    col === "daysPending"
                      ? "min-w-[115px]"
                      : col === "assignedIo"
                      ? "min-w-[195px]"
                      : col === "complainant"
                      ? "min-w-[165px]"
                      : col === "firNumber"
                      ? "min-w-[160px]"
                      : col === "actsPlace"
                      ? "min-w-[165px]"
                      : col === "policeStation" || col === "status" || col === "dateTime"
                      ? "min-w-[135px]"
                      : "min-w-[135px]";

                  return (
                    <th
                      key={col}
                      draggable={!activeSearchCol}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", col);
                        setDraggedCol(col);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                      }}
                      onDragEnter={() => {
                        if (draggedCol && draggedCol !== col) {
                          setDragOverCol(col);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (e.currentTarget === e.target) {
                          setDragOverCol(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleColumnDrop(col);
                      }}
                      onDragEnd={() => {
                        setDraggedCol(null);
                        setDragOverCol(null);
                      }}
                      className={`py-2.5 px-2 transition-all select-none cursor-grab active:cursor-grabbing ${minWidthClass} ${
                        col === "daysPending" ? "text-center" : ""
                      } ${
                        isDragging ? "opacity-30 bg-slate-200" : ""
                      } ${
                        isOver ? "border-l-4 border-l-blue-600 bg-blue-50/80 shadow-inner" : ""
                      }`}
                    >
                      {renderColumnHeader(col)}
                    </th>
                  );
                })}

                {visibleColumns.action && (
                  <th className="py-2.5 px-2 text-right align-top pt-3 lg:w-[8%]">Actions</th>
                )}
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <LoadingSkeleton count={3} />
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <div className="inline-flex flex-col items-center gap-2 p-6 bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl">
                      <AlertCircle className="w-6 h-6 text-red-600" />
                      <p className="text-xs font-semibold text-red-800 dark:text-red-300">{loadError}</p>
                      <Button size="sm" variant="outline" onClick={refreshFirs} className="text-xs">
                        Retry
                      </Button>
                    </div>
                  </td>
                </tr>
              ) : sortedFirs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <EmptyState
                      title={isIo ? `No FIRs Assigned to ${currentUser.name}` : "No FIRs Found"}
                      description={
                        searchQuery || dateFrom || dateTo || Object.values(columnSearch).some((term) => term.trim())
                          ? "No FIR records matched your search terms or date filter."
                          : isIo
                          ? "You currently have no First Information Reports assigned for investigation."
                          : "No First Information Reports in the selected category."
                      }
                    />
                  </td>
                </tr>
              ) : (
                paginatedFirs.map((fir) => {
                  return (
                    <tr
                      key={fir.id}
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (target?.closest("a, button, input, select, textarea, [role='button']")) {
                          return;
                        }
                        if (typeof window !== "undefined") {
                          sessionStorage.setItem("fir_register_scroll_y", String(window.scrollY));
                        }
                        router.push(`/fir/${fir.id}`);
                      }}
                      className="fir-register-row hover:bg-slate-50/80 transition-colors group cursor-pointer"
                    >
                      {columnOrder.map((col) => {
                        if (!visibleColumns[col]) return null;
                        return renderFirCell(col, fir);
                      })}

                      {/* Actions */}
                      {visibleColumns.action && (
                        <td
                          className="py-2.5 px-2 align-top text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-nowrap items-center justify-end gap-1">
                            {/* Print / Statutory Copy */}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReceiptFir(fir);
                                setIsReceiptOpen(true);
                              }}
                              className="h-7 w-7 shrink-0 p-0 border-slate-200 text-slate-600 hover:text-blue-600"
                              title="Print Statutory FIR Copy"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </Button>

                            {/* Assign / Change IO (SHO only) */}
                            {isSho && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenAssign(fir)}
                                disabled={isCompletedFir(fir)}
                                className="h-7 w-7 shrink-0 p-0 border-slate-200 text-slate-600 hover:text-amber-700 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                                title={isCompletedFir(fir) ? "Completed FIR — IO assignment is locked" : fir.assignedIoId ? "Change IO" : "Assign IO"}
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                              </Button>
                            )}
                            {isDevAdmin && (
                              <>
                                <Link
                                  href={`/fir/${fir.id}/edit`}
                                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
                                  title="Developer Admin: edit this FIR"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </Link>
                                <Button
                                  size="sm"
                                  variant="outline"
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
                                    refreshFirs();
                                  }}
                                  className="h-7 w-7 shrink-0 p-0 border-rose-300 text-rose-600 hover:bg-rose-50"
                                  title="Developer Admin: delete this FIR row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      {sortedFirs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              aria-label="Rows per page"
              className="min-h-[36px] rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#003366]"
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
              <option value={300}>300</option>
              <option value={500}>500</option>
            </select>
            <span className="ml-1 sm:ml-2 whitespace-nowrap">
              Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, sortedFirs.length)} of {sortedFirs.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="min-h-[36px] px-3 text-xs"
            >
              Previous
            </Button>
            <span className="font-medium text-slate-700 whitespace-nowrap">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[36px] px-3 text-xs"
            >
              Next
            </Button>
          </div>
        </div>
      )}

      {/* Statutory Receipt / Uploaded FIR Print Modal */}
      {isReceiptOpen && receiptFir && (() => {
        const uploadedFirDoc = (receiptFir.documents || []).find(
          (d) =>
            Boolean(d.fileUrl) &&
            (d.category?.toUpperCase().includes("FIR (IIF-I)") ||
              d.category?.toUpperCase().includes("FIR & COMPLAINT") ||
              d.id?.includes("iif1"))
        );
        if (uploadedFirDoc?.fileUrl) {
          const pdfSrc = uploadedFirDoc.fileUrl.includes("#")
            ? uploadedFirDoc.fileUrl
            : `${uploadedFirDoc.fileUrl}#navpanes=0&zoom=page-width`;
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4">
              <div
                className="fixed inset-0 bg-black/60 backdrop-blur-xs"
                onClick={() => {
                  setIsReceiptOpen(false);
                  setReceiptFir(null);
                }}
              />
              <div role="dialog" aria-modal="true" className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[92vh] flex flex-col z-10 overflow-hidden">
                <div className="p-4 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800 shrink-0">
                  <div className="min-w-0 pr-4">
                    <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 font-mono">
                      {uploadedFirDoc.category || "UPLOADED FIR (IIF-I)"}
                    </span>
                    <h3 className="font-bold text-sm sm:text-base text-white truncate mt-1">
                      {uploadedFirDoc.title || receiptFir.firNumber}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={uploadedFirDoc.fileUrl}
                      download={uploadedFirDoc.fileName || `${receiptFir.firNumber}.pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold transition-colors"
                    >
                      <span>Download</span>
                    </a>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setIsReceiptOpen(false);
                        setReceiptFir(null);
                      }}
                      className="text-xs bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
                    >
                      Close
                    </Button>
                  </div>
                </div>
                <div className="flex-1 bg-slate-100 p-2 sm:p-3 overflow-hidden">
                  <iframe
                    title={uploadedFirDoc.title || receiptFir.firNumber}
                    src={pdfSrc}
                    className="w-full min-h-[680px] h-[78vh] bg-white rounded-xl border border-slate-300 shadow-md"
                  />
                </div>
              </div>
            </div>
          );
        }
        return (
          <FIRReceiptModal
            fir={receiptFir}
            isOpen={isReceiptOpen}
            onClose={() => {
              setIsReceiptOpen(false);
              setReceiptFir(null);
            }}
          />
        );
      })()}

      {/* Assign IO Modal */}
      {isAssignModalOpen && selectedFirForAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in-50">
          <div role="dialog" aria-modal="true" className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full overflow-hidden">
            <div className="p-4 bg-[#0b192c] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-400" />
                <h3 className="font-bold text-sm">
                  {selectedFirForAssign?.assignedIoId ? "Change Investigating Officer (IO)" : "Assign Investigating Officer (IO)"}
                </h3>
              </div>
              <button
                onClick={() => setIsAssignModalOpen(false)}
                className="text-white hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="text-[11px] font-bold uppercase text-slate-500">
                  FIR Number
                </label>
                <p className="font-mono font-bold text-red-900 text-sm">
                  {selectedFirForAssign.firNumber}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {selectedFirForAssign.actsAndSections}
                </p>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-slate-600 block mb-1">
                  Select Investigating Officer (IO) *
                </label>
                <select
                  value={selectedIoId}
                  onChange={(e) => setSelectedIoId(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 bg-white font-medium focus:ring-2 focus:ring-red-500/20"
                >
                  <option value="">-- Choose Officer --</option>
                  {ioRosterLoading && <option disabled>Loading officers…</option>}
                  {ioRosterError && <option disabled>{ioRosterError}</option>}
                  {!ioRosterLoading && !ioRosterError && ioRoster.length === 0 && <option disabled>No eligible officers</option>}
                  {selectedFirForAssign.assignedIoId && !ioRoster.some(officer => officer.id === selectedFirForAssign.assignedIoId) && <option value={selectedFirForAssign.assignedIoId} disabled>Current IO: {selectedFirForAssign.assignedIoName || selectedFirForAssign.assignedIoId}</option>}
                  {ioRoster.map((officer) => (
                    <option key={officer.id} value={officer.id}>
                      {officer.name} ({formatPoliceRank(officer.rank)} • UPC: {officer.pno})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase text-slate-600 block mb-1">
                  Supervisory Directions (SHO Order)
                </label>
                <textarea
                  rows={3}
                  value={assignmentDirections}
                  onChange={(e) => setAssignmentDirections(e.target.value)}
                  placeholder="E.g. Visit spot immediately, examine CCTV footage, record statements under BNSS 180, and file Zimni within 24 hours."
                  className="w-full text-xs p-2.5 rounded-lg border border-slate-300 focus:ring-2 focus:ring-red-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAssignModalOpen(false)}
                  className="text-xs"
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleConfirmAssign}
                  disabled={!ioRoster.some(officer => officer.id === selectedIoId) || assignmentSubmitting}
                  className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
                >
                  {assignmentSubmitting ? "Saving..." : (selectedFirForAssign?.assignedIoId ? "Confirm Change IO" : "Confirm IO Assignment")}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transfer FIR Modal (Inter-State Only) */}
      <TransferFIRModal
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        firs={firs}
        onSuccess={() => {
          fetchFirs();
        }}
        preSelectedFirId={selectedFirForAction}
      />

      {/* SP / Unallotted DSP Direct Transfer & Assign IO Modal (with Station/CIA -> Officer marking + DB history) */}
      <SupervisoryTransferModal
        isOpen={supervisoryModalState.open}
        mode={supervisoryModalState.mode}
        target={supervisoryModalState.target}
        units={transferUnits}
        defaultDistrict={currentUser?.district}
        onClose={() => setSupervisoryModalState((prev) => ({ ...prev, open: false }))}
        onSuccess={() => {
          firPersistence.refresh().catch(() => {}).finally(() => fetchFirs());
        }}
      />

      {/* Link / Duplicate FIR Modal */}
      <LinkDuplicateFIRModal
        isOpen={isLinkDuplicateModalOpen}
        onClose={() => setIsLinkDuplicateModalOpen(false)}
        firs={firs}
        onSuccess={() => {
          fetchFirs();
        }}
        preSelectedFirId={selectedFirForAction}
      />
    </div>
  );
}

export default function FIRRegisterPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading FIR Register...</div>}>
      <FIRRegisterPageContent />
    </Suspense>
  );
}
