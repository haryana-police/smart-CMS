"use client";

import { isMhcOrMmRole, canRegisterComplaintRole, isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { SupervisoryTransferModal, type SupervisoryTransferTarget } from "@/components/common/SupervisoryTransferModal";
import { formatOfficerLabel, sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import { useLanguage } from "@/context/LanguageContext";
import { TransferredIoBanner } from "@/components/complaints/TransferredIoBanner";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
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
  Eye,
  Check,
  CheckCircle,
  X,
  FileText,
  AlertTriangle,
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronDown,
  Paperclip,
  Video,
  Music,
  Image as ImageIcon,
  Bell,
  Send,
  Printer,
  AlertCircle,
  Edit3,
  Trash2,
  Scale,
  SlidersHorizontal,
  Columns3,
  PlusCircle,
  RotateCcw,
  ArrowRightLeft,
  Link2,
  Unlink,
  LayoutList,
  Table2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ComplaintService } from "@/services/complaintService";
import { ComplaintItem, OfficerNotification, getMainComplaintStatus } from "@/types";
import { isUserAssignedEo } from "@/utils/complaintPermissions";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge, PriorityBadge } from "@/components/ui/badge";
import { EmptyState, LoadingSkeleton } from "@/components/ui/state-views";
import { useFirIoRoster, type FirIo } from "@/hooks/useFirIoRoster";
import { useSupervisoryStation, isAllStationsSelection } from "@/hooks/useSupervisoryStation";
import { formatDate, formatDateTime, getTodayIsoIST, getDateDaysAgoIsoIST, getOneMonthAgoIsoIST, toIsoDateString } from "@/lib/utils";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { ActionsDropdown } from "@/components/ui/actions-dropdown";
import { ComplaintReceiptModal } from "@/components/complaints/ComplaintReceiptModal";
import { EoSendingToShoModal, EOCategoryOption } from "@/components/complaints/EoSendingToShoModal";
import { ShoApproveCategoryModal, SHOCategoryOption } from "@/components/complaints/ShoApproveCategoryModal";
import { TableManagerService, ManagedColumn } from "@/services/tableManagerService";
import { TransferComplaintModal } from "@/components/complaints/TransferComplaintModal";
import { LinkDelinkComplaintsModal } from "@/components/complaints/LinkDelinkComplaintsModal";
import { ReopenComplaintModal, isComplaintClosedStatus } from "@/components/complaints/ReopenComplaintModal";
import { SOURCE_OF_COMPLAINT_OPTIONS } from "@/components/fir/firDropdownConstants";

type ComplaintSortField =
  | "complaintNumber"
  | "policeStation"
  | "createdAt"
  | "complainantName"
  | "categoryDisplay"
  | "status"
  | "assignedEoName"
  | "daysPending";

const STATUS_OPTIONS = [
  { key: "NOT_ASSIGNED", label: "Not Assigned" },
  { key: "PENDING", label: "Pending" },
  { key: "COMPLETE", label: "Complete" },
  { key: "FIR_RECOMMEND", label: "FIR Recommend" },
  { key: "FIR_REGISTER", label: "Direct FIR (FIR Register)" },
  { key: "FIR_REGISTERED", label: "FIR Registered" },
  { key: "CORRECTION_REQUIRED", label: "Correction Required" },
];

const ALL_STATUS_KEYS = [
  "NOT_ASSIGNED",
  "PENDING",
  "COMPLETE",
  "FIR_RECOMMEND",
  "FIR_REGISTER",
  "FIR_REGISTERED",
  "CORRECTION_REQUIRED",
];

const DIRECTION_TEMPLATES = [
  {
    key: "SPOT_VERIFY",
    label: "Preliminary Spot Verification (BNSS 173(3))",
    text: "Conduct preliminary spot verification & inspect the scene within 48 hours. Record statements of immediate witnesses and local residents.",
    recommendedDays: 7,
  },
  {
    key: "SECTION_35_NOTICE",
    label: "Notice to Accused (Section 35(3) BNSS)",
    text: "Issue formal appearance notice under Section 35(3) BNSS to named suspect(s). Verify defense version and record formal explanation.",
    recommendedDays: 7,
  },
  {
    key: "DIGITAL_CCTV",
    label: "Collect CCTV & Digital Evidence",
    text: "Secure and preserve CCTV camera recordings from the spot, obtain bank transaction statements / UPI references, and preserve mobile communication records.",
    recommendedDays: 5,
  },
  {
    key: "MEDIATION",
    label: "Mediation & Mutual Settlement",
    text: "Convene joint meeting with both parties at Station Helpdesk. Facilitate peaceful mutual settlement or lawful compromise without coercion.",
    recommendedDays: 10,
  },
  {
    key: "MEDICAL_MLR",
    label: "Hospital MLR & Medical Verification",
    text: "Liaise with Government Civil Hospital to obtain formal Medico-Legal Report (MLR). Verify injury severity (simple vs grievous) with medical officer.",
    recommendedDays: 3,
  },
  {
    key: "REVENUE_LAND",
    label: "Revenue Patwari Land Demarcation",
    text: "Coordinate with Halqa Patwari / Tehsildar to inspect Khasra/Khatoni revenue demarcation and determine lawful possession of disputed land.",
    recommendedDays: 14,
  },
  {
    key: "CUSTOM",
    label: "Custom Supervisory Direction...",
    text: "",
    recommendedDays: 14,
  },
];

function ComplaintListContent() {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPriority = searchParams.get("priority") || "ALL";
  const initialStatusParam = searchParams.get("status");
  const initialSearchParam = searchParams.get("search") || "";
  const unassignedComplaintNo = searchParams.get("unassigned");

  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const { supervisoryStations } = useSupervisoryStation();
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const fetchRequestIdRef = useRef(0);
  const [advancedFilters,setAdvancedFilters]=useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth < 640) {
      setAdvancedFilters(true);
    }
  }, []);
  const [registerPage,setRegisterPage]=useState({key:"",page:1});
  const [pageSize, setPageSize] = useState<number>(() => {
    if (typeof window === "undefined") return 200;
    try {
      const saved = Number(localStorage.getItem("cms_complaint_page_size"));
      if (saved === 25 || saved === 50 || saved === 100 || saved === 200 || saved === 300 || saved === 500) {
        return saved;
      }
    } catch {}
    return 200;
  });
  const [searchQuery, setSearchQuery] = useState(initialSearchParam);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearchParam);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Status Filter with Dropdown and Checkboxes
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>(() => {
    if (!initialStatusParam || initialStatusParam.toUpperCase() === "ALL") return ALL_STATUS_KEYS;
    const normalized = initialStatusParam.trim().toUpperCase().replace(/\s+/g, "_");
    return ALL_STATUS_KEYS.includes(normalized) ? [normalized] : ALL_STATUS_KEYS;
  });
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [mobileViewMode, setMobileViewMode] = useState<"list" | "table">("table");
  const statusDropdownRef = useRef<HTMLDivElement | null>(null);

  const [statusCounts, setStatusCounts] = useState({
    all: 0,
    notAssigned: 0,
    pending: 0,
    complete: 0,
    firRegister: 0,
    firRecommend: 0,
    firRegistered: 0,
    correctionRequired: 0,
    unassigned: 0,
    underEnquiry: 0,
    underReview: 0,
    disposed: 0,
  });

  const isAllSelected = selectedStatuses.length === ALL_STATUS_KEYS.length;

  const isMhc = isMhcOrMmRole(currentUser.role);
  const isSho = currentUser.role === "SHO" || currentUser.id === "usr_sho_1";
  const isSuperior = currentUser.role === "DSP_SUBDIV" || currentUser.role === "SP_DISTRICT" || currentUser.role === "SUPER_ADMIN";
  const isEo = currentUser.role === "ENQUIRY_OFFICER" || (!isSho && !isMhc && !isSuperior);
  const canRegisterComplaint = canRegisterComplaintRole(currentUser);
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
  const isDevAdmin = currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";
  const eoFilterParam = isEo ? (currentUser.pno || currentUser.name) : undefined;

  // Column Selection Checkboxes state
  const [columnDropdownOpen, setColumnDropdownOpen] = useState(false);
  const columnDropdownRef = useRef<HTMLDivElement | null>(null);
  // Custom columns from Table Manager
  const [customCols, setCustomCols] = useState<ManagedColumn[]>(() => {
    return TableManagerService.getCustomColumns("complaints");
  });

  useEffect(() => {
    const handleUpdate = () => {
      setCustomCols(TableManagerService.getCustomColumns("complaints"));
    };
    window.addEventListener("cms_table_columns_changed", handleUpdate);
    return () => window.removeEventListener("cms_table_columns_changed", handleUpdate);
  }, []);

  const DEFAULT_COMPLAINT_VISIBLE_COLUMNS: Record<string, boolean> = {
    srNo: false,
    complaintId: true,
    policeStation: true,
    dateTime: true,
    complainant: true,
    categoryLocation: false,
    status: true,
    assignedEo: true,
    daysPending: false,
    action: true,
  };

  const [visibleColumns, setVisibleColumns] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem("cms_complaint_visible_columns");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") {
          return { ...DEFAULT_COMPLAINT_VISIBLE_COLUMNS, ...parsed };
        }
      }
    } catch {}
    return DEFAULT_COMPLAINT_VISIBLE_COLUMNS;
  });

  // Column order (fixed; drag-to-reorder feature removed)
  type ComplaintColKey = string;
  const DEFAULT_COMPLAINT_COLUMN_ORDER: ComplaintColKey[] = [
    "srNo",
    "complaintId",
    "policeStation",
    "dateTime",
    "complainant",
    "categoryLocation",
    "status",
    "assignedEo",
    "daysPending",
  ];

  const COMPLAINT_COL_TO_SORT_FIELD: Record<string, ComplaintSortField> = {
    complaintId: "complaintNumber",
    policeStation: "policeStation",
    dateTime: "createdAt",
    complainant: "complainantName",
    categoryLocation: "categoryDisplay",
    status: "status",
    assignedEo: "assignedEoName",
    daysPending: "daysPending",
  };

  const COMPLAINT_COL_LABELS: Record<string, string> = {
    srNo: "Sr No.",
    complaintId: "Complaint ID",
    policeStation: "Police Station",
    dateTime: "Date & Time",
    complainant: "Complainant",
    categoryLocation: "Category & Incident Location",
    status: "Enquiry Status",
    assignedEo: "Enquiry Officer",
    daysPending: "Days Registered",
  };

  const getColLabel = (colKey: string) => {
    if (COMPLAINT_COL_LABELS[colKey]) return COMPLAINT_COL_LABELS[colKey];
    const custom = customCols.find((c) => c.key === colKey);
    return custom ? custom.label : colKey;
  };

  const columnOrder: ComplaintColKey[] = [
    ...DEFAULT_COMPLAINT_COLUMN_ORDER,
    ...customCols.filter((c) => c.isActive).map((c) => c.key),
  ];

  // Keep custom column visibility in sync with Table Manager columns
  useEffect(() => {
    if (customCols.length > 0) {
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

  const toggleColumn = (key: string) => {
    setVisibleColumns((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem("cms_complaint_visible_columns", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const resetColumns = () => {
    const base: Record<string, boolean> = {
      srNo: true,
      complaintId: true,
      dateTime: true,
      complainant: true,
      categoryLocation: true,
      status: true,
      assignedEo: true,
      daysPending: true,
      action: true,
    };
    customCols.forEach((c) => {
      base[c.key] = c.isActive;
    });
    setVisibleColumns(base);
    try {
      localStorage.removeItem("cms_complaint_visible_columns");
    } catch {}
  };

  const [priorityFilter, setPriorityFilter] = useState(initialPriority);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  // Enquiry Officer filter — SHO/MHC pick an EO; an EO defaults to own cases.
  const [eoFilter, setEoFilter] = useState<string>(() =>
    currentUser?.role === "ENQUIRY_OFFICER" ? "MINE" : "ALL"
  );
  // Multi-select searchable Source of Complaint filter
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [sourceDropdownOpen, setSourceDropdownOpen] = useState(false);
  const [sourceSearchQuery, setSourceSearchQuery] = useState("");
  const sourceDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!sourceDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sourceDropdownRef.current && !sourceDropdownRef.current.contains(e.target as Node)) {
        setSourceDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSourceDropdownOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [sourceDropdownOpen]);

  const getComplaintSources = (c: ComplaintItem): string[] => {
    const out: string[] = [];
    const raw = c as unknown as Record<string, any>;
    if (typeof raw.sourceOfComplaint === "string" && raw.sourceOfComplaint.trim()) {
      out.push(raw.sourceOfComplaint.trim());
    }
    if (typeof raw.source === "string" && raw.source.trim()) {
      out.push(raw.source.trim());
    }
    if (Array.isArray(raw.complainants)) {
      for (const comp of raw.complainants) {
        if (typeof comp?.sourceOfComplaint === "string" && comp.sourceOfComplaint.trim()) {
          out.push(comp.sourceOfComplaint.trim());
        }
      }
    }
    return Array.from(new Set(out));
  };

  const allSourceOptions = useMemo(() => {
    const set = new Set<string>(SOURCE_OF_COMPLAINT_OPTIONS);
    for (const c of complaints) {
      for (const s of getComplaintSources(c)) set.add(s);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [complaints]);

  const filteredSourceOptions = useMemo(() => {
    const q = sourceSearchQuery.trim().toLowerCase();
    if (!q) return allSourceOptions;
    return allSourceOptions.filter((s) => s.toLowerCase().includes(q));
  }, [allSourceOptions, sourceSearchQuery]);

  const [sortField, setSortField] = useState<ComplaintSortField>("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Column-specific search states (click column name to search, click arrow to sort)
  const [columnSearch, setColumnSearch] = useState<Record<string, string>>({});
  const [activeSearchCol, setActiveSearchCol] = useState<string | null>(null);

  // Selected complaint for drawer/modal inspection
  const [selectedComplaint, setSelectedComplaint] = useState<ComplaintItem | null>(null);

  // Workflow Modals: SHO & EO Decision
  const [shoApproveModalComplaint, setShoApproveModalComplaint] = useState<ComplaintItem | null>(null);
  const [shoApproveRemarks, setShoApproveRemarks] = useState("");
  const [isApproving, setIsApproving] = useState(false);

  const [shoReEnquiryModalComplaint, setShoReEnquiryModalComplaint] = useState<ComplaintItem | null>(null);
  const [reEnquiryReason, setReEnquiryReason] = useState("");
  const [isSubmittingReEnquiry, setIsSubmittingReEnquiry] = useState(false);

  const [shoRejectModalComplaint, setShoRejectModalComplaint] = useState<ComplaintItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [isSubmittingReject, setIsSubmittingReject] = useState(false);

  const [firRegisterModalComplaint, setFirRegisterModalComplaint] = useState<ComplaintItem | null>(null);
  const [firNumberInput, setFirNumberInput] = useState("");
  const [firSectionsInput, setFirSectionsInput] = useState("");
  const [firCaseTypeInput, setFirCaseTypeInput] = useState<string>("ADULT");
  const [firMajorActInput, setFirMajorActInput] = useState<string>("Bharatiya Nyaya Sanhita, 2023 (BNS)");
  const [firDateInput, setFirDateInput] = useState("");
  const [isRegisteringFir, setIsRegisteringFir] = useState(false);

  const [eoSendToShoModalComplaint, setEoSendToShoModalComplaint] = useState<ComplaintItem | null>(null);
  const [eoSendRemarks, setEoSendRemarks] = useState("");
  const [isSendingToSho, setIsSendingToSho] = useState(false);

  // Assignment Modal & Directions
  const [assigningComplaint, setAssigningComplaint] = useState<ComplaintItem | null>(null);
  const [selectedEoId, setSelectedEoId] = useState("");
  const [directionTemplate, setDirectionTemplate] = useState("SPOT_VERIFY");
  const [assignedDirections, setAssignedDirections] = useState(
    DIRECTION_TEMPLATES[0].text
  );
  const [targetDays, setTargetDays] = useState(14);
  const [lastAssignedNotification, setLastAssignedNotification] = useState<OfficerNotification | null>(null);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignSuccess, setAssignSuccess] = useState(false);

  // Official Receipt of Registered Complaints modal state
  const [receiptComplaint, setReceiptComplaint] = useState<ComplaintItem | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  // Quick Assign EO dropdown state (directly opens dropdown on click, no dialogue box)
  const [assignDropdownComplaintId, setAssignDropdownComplaintId] = useState<string | null>(null);
  // Inline Reassign EO menu state — portaled so table overflow never clips it
  const [reassignMenu, setReassignMenu] = useState<{ id: string; top: number; left: number } | null>(null);

  useEffect(() => {
    if (!reassignMenu) return;
    const close = () => setReassignMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [reassignMenu]);

  // Inline Print menu (Receipt / Complaint Preview) state — rendered in portal so table overflow never clips it
  const [printMenu, setPrintMenu] = useState<{ id: string; top: number; left: number } | null>(null);

  useEffect(() => {
    if (!printMenu) return;
    const close = () => setPrintMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [printMenu]);
  const assignmentRecord = complaints.find(item => item.id === assignDropdownComplaintId) || assigningComplaint || selectedComplaint;
  const assignmentScope = assignmentRecord?.custodyUnit;
  const { officers: eoRoster, loading: eoRosterLoading, error: eoRosterError } = useFirIoRoster(assignmentScope?.name || assignmentRecord?.policeStation, assignmentScope?.district || assignmentRecord?.district, isSho && !isMhc);
  const [assignToast, setAssignToast] = useState<string | null>(null);
  const [isQuickAssigning, setIsQuickAssigning] = useState<boolean>(false);

  // Transfer and Link/Delink Modals
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isLinkDelinkModalOpen, setIsLinkDelinkModalOpen] = useState(false);
  const [reopenComplaint, setReopenComplaint] = useState<ComplaintItem | null>(null);

  // Personal Saved Complaint Drafts (PostgreSQL-backed, strictly scoped to current user)
  const [savedDrafts, setSavedDrafts] = useState<Array<{
    id: string;
    title: string;
    complainantName: string;
    subject: string;
    policeStation: string;
    updatedAt: string;
  }>>([]);
  const [isSavedDraftsModalOpen, setIsSavedDraftsModalOpen] = useState(false);
  const [draftsLoading, setDraftsLoading] = useState(false);

  const fetchSavedDrafts = async () => {
    setDraftsLoading(true);
    try {
      const res = await fetch("/api/complaints/drafts", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.success && Array.isArray(json.drafts)) {
        setSavedDrafts(json.drafts);
      }
    } catch {
      // Ignore transient load error
    } finally {
      setDraftsLoading(false);
    }
  };

  useEffect(() => {
    fetchSavedDrafts();
  }, []);

  const handleDeleteSavedDraft = async (draftId: string) => {
    if (!confirm("Delete this saved draft permanently?")) return;
    try {
      const res = await fetch(`/api/complaints/drafts?id=${encodeURIComponent(draftId)}`, { method: "DELETE" });
      if (res.ok) {
        setSavedDrafts((prev) => prev.filter((d) => d.id !== draftId));
      }
    } catch {
      alert("Failed to delete draft.");
    }
  };
  const [modalPreselectedComplaintId, setModalPreselectedComplaintId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-assign-dropdown]")) {
        setAssignDropdownComplaintId(null);
      }
    };
    if (assignDropdownComplaintId) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [assignDropdownComplaintId]);

  const handleQuickAssignEO = async (complaintId: string, eo: FirIo) => {
    if (isMhc || !isSho) {
      setAssignToast("Access Denied: MHC cannot assign EO/IO. Allocation must be done by SHO only (PPR Rule 22.48).");
      setTimeout(() => setAssignToast(null), 4000);
      return;
    }
    try {
      setIsQuickAssigning(true);
      const label = eo.name.startsWith(eo.rank) ? eo.name : `${eo.rank} ${eo.name}`;
      await ComplaintService.assignEnquiryOfficer(
        complaintId,
        eo.id,
        eo.name,
        eo.rank,
        eo.pno,
        currentUser.name,
        "Conduct preliminary spot verification & verify facts as per Section 173(3) BNSS.",
        14,
        currentUser
      );
      setAssignDropdownComplaintId(null);
      await fetchComplaints();
      setAssignToast(`Enquiry Officer assigned: ${label}`);
      setTimeout(() => setAssignToast(null), 3500);
    } catch (err) {
      console.error("Failed to assign EO:", err);
      setAssignToast("Failed to assign Enquiry Officer.");
      setTimeout(() => setAssignToast(null), 3000);
    } finally {
      setIsQuickAssigning(false);
    }
  };

  const selectedEo = useMemo(() => {
    return eoRoster.find((e) => e.id === selectedEoId) || null;
  }, [selectedEoId, eoRoster]);

  const handleOpenAssignModal = (complaint: ComplaintItem) => {
    setAssigningComplaint(complaint);
    setAssignSuccess(false);
    setLastAssignedNotification(null);

    let defaultTemplate = "SPOT_VERIFY";
    if (complaint.category === "LAND_PROPERTY_DISPUTE") {
      defaultTemplate = "REVENUE_LAND";
    } else if (complaint.category === "DOMESTIC_VIOLENCE_DOWRY") {
      defaultTemplate = "MEDIATION";
    } else if (complaint.category === "PHYSICAL_ASSAULT_AFFRAY") {
      defaultTemplate = "MEDICAL_MLR";
    } else if (complaint.category === "CYBER_CRIME" || complaint.category === "FINANCIAL_FRAUD_CHEATING") {
      defaultTemplate = "DIGITAL_CCTV";
    }

    const tmpl = DIRECTION_TEMPLATES.find((t) => t.key === defaultTemplate);
    setSelectedEoId(complaint.assignedEoId || "");
    setDirectionTemplate(defaultTemplate);
    setAssignedDirections(tmpl?.text || "");
    setTargetDays(tmpl?.recommendedDays || 14);
  };

  const handleSelectEo = (eoId: string) => {
    setSelectedEoId(eoId);
  };

  const handleTemplateChange = (key: string) => {
    setDirectionTemplate(key);
    const tmpl = DIRECTION_TEMPLATES.find((t) => t.key === key);
    if (tmpl) {
      if (key !== "CUSTOM") {
        setAssignedDirections(tmpl.text);
      }
      setTargetDays(tmpl.recommendedDays);
    }
  };

  const handleAssignEO = async () => {
    if (!assigningComplaint || !selectedEoId) return;
    const eo = eoRoster.find((e) => e.id === selectedEoId);
    if (!eo) return;
    setIsAssigning(true);

    try {
      const result = await ComplaintService.assignEnquiryOfficer(
        assigningComplaint.id,
        eo.id,
        eo.name,
        eo.rank,
        eo.pno,
        currentUser.name,
        assignedDirections,
        targetDays
      );

      setLastAssignedNotification(result.notification);
      setAssignSuccess(true);
      fetchComplaints();

      // Immediately open Receipt of Registered Complaints modal!
      setReceiptComplaint(result.complaint);
      setShowReceiptModal(true);

      setTimeout(() => {
        setAssignSuccess(false);
        setAssigningComplaint(null);
        setLastAssignedNotification(null);
      }, 500);
    } catch (err) {
      console.error(err);
    } finally {
      setIsAssigning(false);
    }
  };

  const handleShoApprove = async (payload?: { finalCategory: SHOCategoryOption; remarks: string }) => {
    if (!shoApproveModalComplaint) return;
    setIsApproving(true);
    try {
      await ComplaintService.shoApprove(
        shoApproveModalComplaint.id,
        currentUser.name,
        currentUser.pno || "HR-04291882",
        payload?.remarks ?? shoApproveRemarks,
        payload?.finalCategory
      );
      setShoApproveModalComplaint(null);
      setShoApproveRemarks("");
      fetchComplaints();
      if (payload?.finalCategory === "FIR_RECOMMEND") {
        alert(`SHO recommendation recorded: FIR Recommend. Open the complaint and click “Send To SO” or “Dispose” on the generated SHO report.`);
      } else {
        const label = payload?.finalCategory === "CLOSURE" ? "Closure" : "NCR";
        alert(`SHO decision recorded: ${label}. Complaint status is now Complete.`);
      }
    } catch (e) {
      console.error(e);
      alert("Error approving report");
    } finally {
      setIsApproving(false);
    }
  };

  const handleShoReEnquiry = async () => {
    if (!shoReEnquiryModalComplaint || !reEnquiryReason.trim()) {
      alert("Please provide the reason / instructions for re-enquiry.");
      return;
    }
    setIsSubmittingReEnquiry(true);
    try {
      await ComplaintService.shoReEnquiry(
        shoReEnquiryModalComplaint.id,
        currentUser.name,
        currentUser.pno || "HR-04291882",
        reEnquiryReason
      );
      setShoReEnquiryModalComplaint(null);
      setReEnquiryReason("");
      fetchComplaints();
    } catch (e) {
      console.error(e);
      alert("Error ordering re-enquiry");
    } finally {
      setIsSubmittingReEnquiry(false);
    }
  };

  const handleShoReject = async () => {
    if (!shoRejectModalComplaint || !rejectionReason.trim()) {
      alert("Please provide the rejection reason / instructions for correction.");
      return;
    }
    setIsSubmittingReject(true);
    try {
      await ComplaintService.shoReject(
        shoRejectModalComplaint.id,
        currentUser.name,
        currentUser.pno || "HR-04291882",
        rejectionReason.trim()
      );
      setShoRejectModalComplaint(null);
      setRejectionReason("");
      fetchComplaints();
    } catch (e) {
      console.error(e);
      alert("Error rejecting report");
    } finally {
      setIsSubmittingReject(false);
    }
  };

  const handleOpenFirRegisterModal = (c: ComplaintItem) => {
    setFirCaseTypeInput(c.caseType || "ADULT");
    setFirSectionsInput(c.firSections || "Section 303(2), 115(2), 3(5) BNS, 2023");
    setFirMajorActInput("Bharatiya Nyaya Sanhita, 2023 (BNS)");
    setFirRegisterModalComplaint(c);
  };

  const handleRegisterFirSubmit = async () => {
    if (!firRegisterModalComplaint) return;
    setIsRegisteringFir(true);
    try {
      const { gdRecord } = await ComplaintService.createFirCriminalCaseGdEntry(
        firRegisterModalComplaint.id,
        {
          caseType: firCaseTypeInput,
          actsAndSections: firSectionsInput.trim() || "Section 303(2), 115(2), 3(5) BNS, 2023",
          majorAct: firMajorActInput,
          officerName: currentUser.name,
          officerPno: currentUser.pno || "HR-04291882",
        }
      );
      const targetComplaintId = firRegisterModalComplaint.id;
      setFirRegisterModalComplaint(null);
      fetchComplaints();
      const gdQuery = gdRecord?.gdNumber && gdRecord.gdNumber !== "GD-PENDING-SUGGESTION" ? `&gdNumber=${encodeURIComponent(gdRecord.gdNumber)}` : "";
      router.push(`/fir/register?complaintId=${encodeURIComponent(targetComplaintId)}${gdQuery}`);
    } catch (e) {
      console.error(e);
      alert("Error logging GD / preparing FIR");
    } finally {
      setIsRegisteringFir(false);
    }
  };

  const handleEoSendToShoSubmit = async (payload?: { recommendedCategory: EOCategoryOption; remarks: string }) => {
    if (!eoSendToShoModalComplaint) return;
    setIsSendingToSho(true);
    try {
      await ComplaintService.sendReportToSho(
        eoSendToShoModalComplaint.id,
        currentUser.name,
        currentUser.pno || "HR-04291882",
        payload?.remarks ?? eoSendRemarks,
        {
          recommendedCategory: payload?.recommendedCategory,
          eoId: currentUser.id,
          reportTitle: eoSendToShoModalComplaint.reports?.[0]?.title || "Enquiry Report",
        }
      );
      setEoSendToShoModalComplaint(null);
      setEoSendRemarks("");
      fetchComplaints();
    } catch (e) {
      console.error(e);
      alert("Error sending report to SHO");
    } finally {
      setIsSendingToSho(false);
    }
  };

  // Close status dropdown, column dropdown, and column search on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(event.target as Node)) {
        setStatusDropdownOpen(false);
      }
      if (columnDropdownRef.current && !columnDropdownRef.current.contains(event.target as Node)) {
        setColumnDropdownOpen(false);
      }
      const target = event.target as HTMLElement;
      if (!target?.closest?.("[data-column-search-box]")) {
        setActiveSearchCol(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEscapeKey(statusDropdownOpen, () => setStatusDropdownOpen(false));
  useEscapeKey(columnDropdownOpen, () => setColumnDropdownOpen(false));
  useEscapeKey(Boolean(activeSearchCol), () => setActiveSearchCol(null));
  useEscapeKey(Boolean(assignDropdownComplaintId), () => setAssignDropdownComplaintId(null));
  useEscapeKey(Boolean(selectedComplaint && !assignDropdownComplaintId), () => setSelectedComplaint(null));
  useEscapeKey(Boolean(shoReEnquiryModalComplaint), () => setShoReEnquiryModalComplaint(null));
  useEscapeKey(Boolean(shoRejectModalComplaint), () => setShoRejectModalComplaint(null));
  useEscapeKey(Boolean(firRegisterModalComplaint), () => setFirRegisterModalComplaint(null));

  const handleToggleAll = () => {
    if (isAllSelected && priorityFilter === "ALL") {
      setSelectedStatuses([]);
    } else {
      setSelectedStatuses([...ALL_STATUS_KEYS]);
      setPriorityFilter("ALL");
    }
  };

  const handleToggleStatus = (key: string) => {
    setSelectedStatuses((prev) => {
      // If currently all statuses are selected (default state),
      // clicking an individual status isolates it immediately as the single selected filter
      if (prev.length === ALL_STATUS_KEYS.length) {
        return [key];
      }
      // If user has already chosen custom selection, toggle this status on/off
      if (prev.includes(key)) {
        const next = prev.filter((k) => k !== key);
        // If everything becomes unchecked, revert back to all selected
        return next.length === 0 ? [...ALL_STATUS_KEYS] : next;
      } else {
        const next = [...prev, key];
        return next;
      }
    });
  };

  const getStatusButtonLabel = () => {
    const isCmWindow = priorityFilter === "CM_WINDOW_VIP";
    if (isAllSelected) {
      return isCmWindow ? "CM Window" : "All Complaints";
    }
    if (selectedStatuses.length === 0) {
      return isCmWindow ? "CM Window • No Status" : "No Status Selected";
    }
    if (selectedStatuses.length === 1) {
      const opt = STATUS_OPTIONS.find((o) => o.key === selectedStatuses[0]);
      const base = opt ? opt.label : "1 Selected";
      return isCmWindow ? `CM Window • ${base}` : base;
    }
    if (selectedStatuses.length === 2) {
      const labels = selectedStatuses
        .map((k) => STATUS_OPTIONS.find((o) => o.key === k)?.label)
        .filter(Boolean);
      const base = labels.join(", ");
      return isCmWindow ? `CM Window • ${base}` : base;
    }
    const base = `${selectedStatuses.length} Statuses Selected`;
    return isCmWindow ? `CM Window • ${base}` : base;
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchComplaints = async () => {
    const reqId = ++fetchRequestIdRef.current;
    setLoading(true);
    setFetchError(null);
    try {
    const [data, counts] = await Promise.all([
      ComplaintService.getComplaints({
        search: debouncedSearch,
        statuses: selectedStatuses.length === 0 ? ["NONE_MATCHING"] : (isAllSelected ? undefined : selectedStatuses),
        priority: priorityFilter,
        category: categoryFilter,
        assignedEo: eoFilterParam,
        viewerRole: currentUser.role,
        viewerStation: currentUser.stationName,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
      ComplaintService.getStatusCounts(eoFilterParam, currentUser.stationName, currentUser.role),
    ]);
    if (reqId !== fetchRequestIdRef.current) return;
    setComplaints(data);
    setStatusCounts(counts);
    } catch(error) {
      if (reqId !== fetchRequestIdRef.current) return;
      const msg = error instanceof Error ? error.message : "Complaints could not be loaded.";
      setFetchError(msg);
      setAssignToast(msg);
    } finally {
      if (reqId === fetchRequestIdRef.current) setLoading(false);
    }
  };

  const lastAutoSyncRef = useRef(0);
  const autoSyncInFlightRef = useRef(false);

  useEffect(() => {
    fetchComplaints();
    const handleUpdate = () => {
      fetchComplaints();
      fetchSavedDrafts();
    };
    const handleFailure=(event:Event)=>setAssignToast(String((event as CustomEvent).detail));
    const runAutoSync = (force = false) => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (autoSyncInFlightRef.current) return;
      if (!force && now - lastAutoSyncRef.current < 8_000) return;
      lastAutoSyncRef.current = now;
      autoSyncInFlightRef.current = true;
      Promise.allSettled([fetchComplaints(), fetchSavedDrafts()]).finally(() => {
        autoSyncInFlightRef.current = false;
      });
    };
    const handleVisibilityOrFocus = () => runAutoSync(false);
    const intervalId = window.setInterval(() => runAutoSync(true), 30_000);
    window.addEventListener("complaints_save_error",handleFailure);
    window.addEventListener("complaints_updated", handleUpdate);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("complaints_updated", handleUpdate);
      window.removeEventListener("complaints_save_error",handleFailure);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [debouncedSearch, selectedStatuses, priorityFilter, categoryFilter, dateFrom, dateTo, currentUser]);

  // Keep filter state aligned with URL deep-link changes
  useEffect(() => {
    const urlId = searchParams.get("id");
    if (urlId) {
      ComplaintService.getComplaintById(urlId).then((found) => {
        if (found) setSelectedComplaint(found);
      });
    }
    const statusParam = searchParams.get("status");
    if (statusParam) {
      const normalized = statusParam.trim().toUpperCase().replace(/\s+/g, "_");
      if (normalized === "ALL") {
        setSelectedStatuses([...ALL_STATUS_KEYS]);
      } else if (ALL_STATUS_KEYS.includes(normalized)) {
        setSelectedStatuses([normalized]);
      }
    }
    const prioParam = searchParams.get("priority");
    setPriorityFilter(prioParam || "ALL");
    const searchParam = searchParams.get("search");
    if (searchParam !== null) {
      setSearchQuery(searchParam);
      setDebouncedSearch(searchParam);
    }
    const actionParam = searchParams.get("action");
    if (actionParam === "transfer") {
      setModalPreselectedComplaintId(undefined);
      setIsTransferModalOpen(true);
    } else if (actionParam === "link") {
      setModalPreselectedComplaintId(undefined);
      setIsLinkDelinkModalOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const handleComplaintAction = (e: Event) => {
      const action = (e as CustomEvent<{ action?: "transfer" | "link" }>).detail?.action;
      if (action === "transfer") {
        setModalPreselectedComplaintId(undefined);
        setIsTransferModalOpen(true);
      } else if (action === "link") {
        setModalPreselectedComplaintId(undefined);
        setIsLinkDelinkModalOpen(true);
      }
    };
    window.addEventListener("cms:complaint-action", handleComplaintAction);
    return () => window.removeEventListener("cms:complaint-action", handleComplaintAction);
  }, []);


  const handleSort = (field: ComplaintSortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortOrder("asc");
    }
  };

  const eoFilterOptions = useMemo(
    () => {
      const inScope = isAllStationsSelection(supervisoryStations)
        ? complaints
        : complaints.filter((c) => supervisoryStations.includes(c.policeStation || ""));
      return Array.from(new Set(inScope.map((c) => c.assignedEoName).filter((v): v is string => !!v))).sort();
    },
    [complaints, supervisoryStations]
  );

  // Drop an EO filter that no longer belongs to the ticked stations.
  useEffect(() => {
    if (eoFilter !== "ALL" && eoFilter !== "MINE" && !eoFilterOptions.includes(eoFilter)) {
      setEoFilter("ALL");
    }
  }, [eoFilter, eoFilterOptions]);

  const sortedComplaints = useMemo(() => {
    let list = [...complaints];
    if (
      (currentUser?.role === "DSP_SUBDIV" || currentUser?.role === "SP_DISTRICT" || currentUser?.role === "SUPER_ADMIN" || currentUser?.role === "ASP") &&
      !isAllStationsSelection(supervisoryStations)
    ) {
      list = list.filter((c) => supervisoryStations.includes(c.policeStation || ""));
    }

    // Enquiry Officer / My complaints filter.
    if (eoFilter === "MINE") {
      list = list.filter(
        (c) =>
          (!!c.assignedEoId && c.assignedEoId === currentUser?.id) ||
          (!!currentUser?.name && c.assignedEoName === currentUser.name) ||
          (!!c.createdById && c.createdById === currentUser?.id)
      );
    } else if (eoFilter !== "ALL") {
      list = list.filter((c) => (c.assignedEoName || "") === eoFilter);
    }

    // Source of Complaint multi-select filter
    if (selectedSources.length > 0) {
      const wanted = new Set(selectedSources.map((s) => s.toLowerCase()));
      list = list.filter((c) =>
        getComplaintSources(c).some((src) => wanted.has(src.toLowerCase()))
      );
    }

    // Column-specific search filters
    for (const [col, term] of Object.entries(columnSearch)) {
      if (!term || !term.trim()) continue;
      const q = term.toLowerCase().trim();
      list = list.filter((c) => {
        if (col === "complaintNumber") {
          return (
            c.complaintNumber.toLowerCase().includes(q) || (c.fivePNumber?.toLowerCase().includes(q) ?? false) || (c.policeStation?.toLowerCase().includes(q) ?? false) ||
            (c.priority?.toLowerCase().includes(q) ?? false)
          );
        } else if (col === "createdAt") {
          const formatted = formatDate(c.createdAt);
          const rawDigitsTerm = q.replace(/\D/g, "");
          const rawDigitsDate = formatted.replace(/\D/g, "");
          const dmyMatch = formatted.toLowerCase().includes(q);
          const rawMatch = c.createdAt.toLowerCase().includes(q);
          const digitsMatch = rawDigitsTerm.length > 0 && rawDigitsDate.includes(rawDigitsTerm);
          return dmyMatch || rawMatch || digitsMatch;
        } else if (col === "complainantName") {
          return (
            c.complainantName.toLowerCase().includes(q) ||
            (c.complainantMobile?.includes(q) ?? false)
          );
        } else if (col === "categoryDisplay") {
          return (
            (c.categoryDisplay?.toLowerCase().includes(q) ?? false) ||
            (c.incidentPlace?.toLowerCase().includes(q) ?? false)
          );
        } else if (col === "status") {
          const mainStatus = getMainComplaintStatus(c, currentUser?.role);
          const statusText = String(mainStatus || "").toLowerCase();

          // 1. Direct match on the visible column status text
          if (statusText.includes(q)) {
            return true;
          }

          // 2. Exact status-specific aliases (bounded strictly to avoid overlap)
          if ((q === "closed" || q === "closure" || q === "disposed") && statusText === "complete") {
            return true;
          }
          if ((q === "unassigned" || q === "no eo") && statusText === "not assigned") {
            return true;
          }
          if ((q === "re-enquiry" || q === "rejected") && statusText === "correction required") {
            return true;
          }
          if (q === "enquiry" && statusText === "pending") {
            return true;
          }

          return false;
        } else if (col === "assignedEoName") {
          const isDirectFir = Boolean(c.directSendToFir || c.status === "FIR_REGISTER" || c.workflowState === "FIR_REGISTER");
          const eoMatch = c.assignedEoName?.toLowerCase().includes(q) ?? false;
          const eoPnoMatch = c.assignedEoPno?.toLowerCase().includes(q) ?? false;
          const eoBeltMatch = c.assignedEoBeltNumber?.toLowerCase().includes(q) ?? false;
          const directMatch = isDirectFir && (q.includes("fir") || q.includes("direct") || q.includes("no eo"));
          return eoMatch || eoPnoMatch || eoBeltMatch || directMatch;
        } else if (col === "daysPending") {
          return String(c.daysPending || 0).includes(q);
        }
        return true;
      });
    }

    // Date Range filtering (From & To)
    if (dateFrom) {
      const fromIso = toIsoDateString(dateFrom);
      if (fromIso) {
        list = list.filter((c) => {
          const rawIso = toIsoDateString(c.createdAt || c.incidentDate);
          return !rawIso || rawIso >= fromIso;
        });
      }
    }

    if (dateTo) {
      const toIso = toIsoDateString(dateTo);
      if (toIso) {
        list = list.filter((c) => {
          const rawIso = toIsoDateString(c.createdAt || c.incidentDate);
          return !rawIso || rawIso <= toIso;
        });
      }
    }

    return list.sort((a, b) => {
      if (sortField === "daysPending") {
        const aDays = typeof a.daysPending === "number" && a.daysPending > 0
          ? a.daysPending
          : (a.createdAt ? Math.max(0, Math.floor((Date.now() - new Date(a.createdAt).getTime()) / 86400000)) : 0);
        const bDays = typeof b.daysPending === "number" && b.daysPending > 0
          ? b.daysPending
          : (b.createdAt ? Math.max(0, Math.floor((Date.now() - new Date(b.createdAt).getTime()) / 86400000)) : 0);
        return sortOrder === "asc" ? aDays - bDays : bDays - aDays;
      }
      if (sortField === "createdAt") {
        const aTime = new Date(a.createdAt).getTime();
        const bTime = new Date(b.createdAt).getTime();
        return sortOrder === "asc" ? aTime - bTime : bTime - aTime;
      }
      const aVal = (a[sortField] || "").toString().toLowerCase();
      const bVal = (b[sortField] || "").toString().toLowerCase();
      if (aVal < bVal) return sortOrder === "asc" ? -1 : 1;
      if (aVal > bVal) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [complaints, columnSearch, sortField, sortOrder, dateFrom, dateTo, currentUser?.role, currentUser?.id, currentUser?.name, eoFilter, selectedSources, supervisoryStations]);

  const pageKey=JSON.stringify([searchQuery,selectedStatuses,priorityFilter,categoryFilter,dateFrom,dateTo,columnSearch,sortField,sortOrder,selectedSources,pageSize]);
  const pageCount=Math.max(1,Math.ceil(sortedComplaints.length/pageSize));
  const page=registerPage.key===pageKey?Math.min(registerPage.page,pageCount):1;
  const pageComplaints=sortedComplaints.slice((page-1)*pageSize,page*pageSize);
  const isColumnShown = (col: string) =>
    col === "policeStation" ? isSuperior && Boolean(visibleColumns[col]) : Boolean(visibleColumns[col]);
  const visibleColumnCount = columnOrder.filter((col) => isColumnShown(col)).length
    + (visibleColumns.action ? 1 : 0);
  const hasColumnSearch = Object.values(columnSearch).some((term) => term.trim());

  function clearComplaintFilters() {
    setSearchQuery("");
    setColumnSearch({});
    setActiveSearchCol(null);
    setSelectedStatuses([...ALL_STATUS_KEYS]);
    setPriorityFilter("ALL");
    setCategoryFilter("ALL");
    setDateFrom("");
    setDateTo("");
    setSelectedSources([]);
  }

  const emptyComplaints = (
    <EmptyState
      title={hasColumnSearch ? "No matching complaints" : "No complaints found"}
      description={hasColumnSearch
        ? "Try a different column search or clear the filters."
        : isEo
          ? "Complaints assigned to you will appear here when they match the current filters."
          : "Try clearing your search or changing the selected filters."}
      actionLabel="Clear Filters"
      onAction={clearComplaintFilters}
    />
  );
  const renderComplaintColumnHeader = (colKey: ComplaintColKey) => {
    if (colKey === "srNo") {
      return (
        <span className="inline-flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 text-center whitespace-nowrap text-xs">
          Sr No.
        </span>
      );
    }
    const field = (COMPLAINT_COL_TO_SORT_FIELD[colKey] || colKey) as any;
    const label = getColLabel(colKey);
    const isSearching = activeSearchCol === field;
    const filterValue = columnSearch[field] || "";
    const isSorted = sortField === field;

    return (
      <div className="space-y-1 relative" data-column-search-box="true">
        <div className="flex items-center justify-between gap-1">
          {/* Column Name / Inline Search */}
          <div className="flex items-center gap-1 min-w-0 flex-1">
            {isSearching ? (
              <div
                onClick={(e) => e.stopPropagation()}
                data-filter-control="true"
                className="flex-1 min-w-0 animate-in fade-in-50"
              >
                <div className="relative">
                  <input
                    type="text"
                    autoFocus
                    inputMode={colKey === "dateTime" ? "numeric" : undefined}
                    value={filterValue}
                    onChange={(e) => {
                      let val = e.target.value;
                      if (colKey === "dateTime") {
                        const digits = val.replace(/\D/g, "").slice(0, 8);
                        if (digits.length <= 2) {
                          val = digits;
                        } else if (digits.length <= 4) {
                          val = `${digits.slice(0, 2)}/${digits.slice(2)}`;
                        } else {
                          val = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
                        }
                      }
                      setColumnSearch((prev) => ({ ...prev, [field]: val }));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" || e.key === "Enter") {
                        setActiveSearchCol(null);
                      }
                    }}
                    placeholder={colKey === "dateTime" ? "DD/MM/YYYY" : `Search ${label}...`}
                    maxLength={colKey === "dateTime" ? 10 : undefined}
                  className={`h-6 !min-h-0 leading-none text-[11px] px-2 py-0 bg-white border border-slate-300 focus:border-slate-400 rounded !outline-none !ring-0 !shadow-none font-normal pr-6 !text-slate-900 ${
                      colKey === "dateTime" ? "w-32 max-w-full" : "w-full max-w-[160px]"
                    }`}
                  />
                  {filterValue && (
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
                      title="Clear column search"
                      className="absolute right-1 top-1/2 -translate-y-1/2 p-0.5 !text-slate-500 hover:!text-red-600 hover:bg-slate-100 rounded transition-colors flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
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
                title="Click to Search Column"
                className="flex items-center gap-1 font-semibold text-slate-700 hover:text-blue-700 transition-colors text-left group cursor-pointer leading-tight min-w-0"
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
            title={`Sort by ${label}`}
            className={`p-1 rounded hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0 ${
              isSorted ? "text-blue-700 bg-blue-50" : "text-slate-400 hover:text-slate-700"
            }`}
          >
            {isSorted ? (
              sortOrder === "asc" ? (
                <ArrowUp className="w-3.5 h-3.5 font-bold text-blue-700" />
              ) : (
                <ArrowDown className="w-3.5 h-3.5 font-bold text-blue-700" />
              )
            ) : (
              <ArrowUpDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Active Filter Badge */}
        {!isSearching && filterValue && (
          <div
            data-filter-control="true"
            style={{ color: "#ffffff", backgroundColor: "#0b2b63" }}
            className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white bg-[#0b2b63] px-2 py-0.5 rounded shadow-xs border border-blue-300"
          >
            <span style={{ color: "#ffffff" }} className="truncate max-w-[90px] font-mono text-white">&ldquo;{filterValue}&rdquo;</span>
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
              title="Clear filter"
              style={{ color: "#ffffff" }}
              className="p-0.5 bg-transparent text-white hover:text-red-300 hover:bg-white/10 rounded transition-colors ml-auto flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderComplaintCell = (colKey: ComplaintColKey, c: ComplaintItem, index?: number) => {
    switch (colKey) {
      case "srNo":
        return (
          <td key="srNo" className="py-3 px-2 text-center font-mono text-xs text-slate-500 w-14 max-w-[56px] font-semibold">
            {typeof index === 'number' ? index + 1 : '—'}
          </td>
        );

      case "complaintId":
        return (
          <td key="complaintId" className="py-3 px-4 font-mono">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Link
                href={`/complaints/${c.id}`}
                className="font-bold text-[#0b192c] hover:text-blue-600 hover:underline block"
              >
                {c.complaintNumber}
              </Link>
              {c.fivePNumber && (
                <span
                  title={`5-P Office Number: ${c.fivePNumber} (Source: ${c.sourceOffice || "SP Office"})`}
                  className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-purple-100 text-purple-900 border border-purple-300 shrink-0"
                >
                  5-P: {c.fivePNumber}
                </span>
              )}
            </div>
            {!isSuperior && c.policeStation && (
              <span className="text-[10px] text-slate-400 block font-sans">
                {c.policeStation}
              </span>
            )}
            {(c.isTransferred || ((c.linkedComplaintsList && c.linkedComplaintsList.length > 0) || c.linkedComplaintNumber)) && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                {c.isTransferred && (
                  <span
                    title={`Transferred to: ${c.transferredToPoliceStation || "Other Station"}`}
                    className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-0.5"
                  >
                    <ArrowRightLeft className="w-2.5 h-2.5 text-amber-700" />
                    <span>Transferred</span>
                  </span>
                )}
                {((c.linkedComplaintsList && c.linkedComplaintsList.length > 0) || c.linkedComplaintNumber) && (
                  <span
                    title={c.isCrossComplaint ? "Cross-Complaint" : "Linked Complaint"}
                    className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-900 border border-indigo-200 flex items-center gap-0.5"
                  >
                    <Link2 className="w-2.5 h-2.5 text-indigo-700" />
                    <span>{c.isCrossComplaint ? "Cross" : `Linked (${c.linkedComplaintsList?.length || 1})`}</span>
                  </span>
                )}
              </div>
            )}
          </td>
        );

      case "policeStation":
        return (
          <td key="policeStation" className="py-3 px-4">
            <span className="font-semibold text-slate-800 block whitespace-nowrap">
              {c.policeStation || "—"}
            </span>
          </td>
        );

      case "dateTime":
        return (
          <td key="dateTime" className="py-3 px-4 whitespace-nowrap">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Calendar className="w-3.5 h-3.5 text-blue-600" />
              <span>{formatDate(c.createdAt)}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {new Date(c.createdAt).toLocaleTimeString("en-IN", {
                  hour: "2-digit",
                  minute: "2-digit",
                  hour12: false,
                })}
              </span>
            </div>
          </td>
        );

      case "complainant":
        return (
          <td key="complainant" className="py-3 px-4">
            <Link
              href={`/complaints/${c.id}`}
              className="font-bold text-slate-900 hover:text-blue-600 hover:underline block break-words"
            >
              {c.complainantName}
            </Link>
            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 font-mono">
              <Phone className="w-3.5 h-3.5 text-slate-400" />
              <span>+91 {c.complainantMobile}</span>
            </div>
          </td>
        );

      case "categoryLocation":
        return (
          <td key="categoryLocation" className="py-3 px-4">
            <div className="font-semibold text-slate-900">{c.categoryDisplay}</div>
            <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="line-clamp-2">{c.incidentPlace}</span>
            </div>
          </td>
        );

      case "status":
        return (
          <td key="status" className="py-3 px-4">
            <StatusBadge status={getMainComplaintStatus(c)} />
          </td>
        );

      case "assignedEo":
        return (
          <td key="assignedEo" className="py-3 px-4">
            {c.directSendToFir || c.status === "FIR_REGISTER" || c.workflowState === "FIR_REGISTER" ? (
              <div className="space-y-1">
                <span className="text-purple-700 bg-purple-50 border border-purple-200 font-bold text-[10px] px-2 py-0.5 rounded-full inline-block">
                  Direct to FIR (No EO)
                </span>
              </div>
            ) : c.assignedEoName ? (
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900">{c.assignedEoName}</p>
                <p className="text-[10px] text-slate-500 font-mono">UPC: {c.assignedEoPno}</p>
                {canSupervisoryTransfer && (
                  <div className="flex items-center gap-1 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSupervisoryModalState({
                          open: true,
                          mode: "ASSIGN_IO",
                          target: {
                            kind: "COMPLAINT",
                            id: c.id,
                            reference: c.complaintNumber,
                            policeStation: c.policeStation,
                            district: c.district,
                            currentOfficerName: c.assignedEoName,
                            recordTransfers: c.recordTransfers,
                          },
                        })
                      }
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 cursor-pointer"
                    >
                      Change IO
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalPreselectedComplaintId(c.id);
                        setIsTransferModalOpen(true);
                      }}
                      className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 cursor-pointer"
                    >
                      Transfer
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                {canSupervisoryTransfer && !c.directSendToFir && c.status !== "FIR_REGISTERED" && c.workflowState !== "FIR_REGISTERED" && (
                  <div className="flex items-center gap-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSupervisoryModalState({
                          open: true,
                          mode: "ASSIGN_IO",
                          target: {
                            kind: "COMPLAINT",
                            id: c.id,
                            reference: c.complaintNumber,
                            policeStation: c.policeStation,
                            district: c.district,
                            recordTransfers: c.recordTransfers,
                          },
                        })
                      }
                      className="text-xs font-bold text-white bg-[#0b192c] hover:bg-slate-800 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                      <span>Assign IO</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalPreselectedComplaintId(c.id);
                        setIsTransferModalOpen(true);
                      }}
                      className="text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 px-2 py-1 rounded-lg cursor-pointer"
                    >
                      Transfer
                    </button>
                  </div>
                )}
                {isSho && !isMhc && !canSupervisoryTransfer && !c.directSendToFir && c.status !== "FIR_REGISTERED" && c.workflowState !== "FIR_REGISTERED" && (
                  <div className="relative inline-block mt-1" data-assign-dropdown>
                    <button
                      type="button"
                      onClick={() => setAssignDropdownComplaintId((prev) => prev === c.id ? null : c.id)}
                      className="text-xs font-bold text-white bg-[#0b192c] hover:bg-slate-800 px-2.5 py-1 rounded-lg flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                      <span>Assign EO ▾</span>
                    </button>
                    {assignDropdownComplaintId === c.id && (
                      <div className="absolute left-0 top-full mt-1 z-50 w-56 bg-white border border-slate-200 rounded-xl shadow-xl py-1 animate-in fade-in-50 text-left">
                        <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                          <span>Select EO / IO</span>
                          <span className="text-slate-400 font-mono text-[9px]">Rank &amp; Name</span>
                        </div>
                        <div className="max-h-56 overflow-y-auto py-0.5">
                          {eoRoster.length === 0 && (
                            <p role="status" className="px-3 py-2 text-xs text-slate-600">
                              {eoRosterLoading ? "Loading station officers…" : eoRosterError || "No active EO/IO at this station."}
                            </p>
                          )}
                          {sortOfficersByRankAndName(eoRoster).map((eo) => {
                            const label = formatOfficerLabel(eo.rank, eo.name);
                            return (
                              <button
                                key={eo.id}
                                type="button"
                                disabled={isQuickAssigning}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickAssignEO(c.id, eo);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-900 transition-colors flex items-center justify-between cursor-pointer"
                              >
                                <span className="truncate">{label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </td>
        );

      case "daysPending": {
        const pendingDays =
          typeof c.daysPending === "number" && c.daysPending > 0
            ? c.daysPending
            : c.createdAt
            ? Math.max(0, Math.floor((Date.now() - new Date(c.createdAt).getTime()) / (1000 * 60 * 60 * 24)))
            : 0;
        return (
          <td key="daysPending" className="py-3 px-4 text-center">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                pendingDays > 10
                  ? "bg-red-50 text-red-700 border border-red-200"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {pendingDays}d
            </span>
          </td>
        );
      }

      default: {
        const customDef = customCols.find((col) => col.key === colKey);
        return (
          <td key={colKey} className="py-3 px-4 text-xs text-slate-700">
            <span className="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
              {customDef?.defaultValue || "—"}
            </span>
          </td>
        );
      }
    }
  };

  return (
    <div className="cms-complaints space-y-2 sm:space-y-3 animate-in fade-in-50">
      {/* Top Header — actions available on mobile as well */}
      <div className="cms-page-heading flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
          {/* Search Bar (inline on left of top toolbar; shrinks gracefully when sidebar is open) */}
          {/* Mobile Compact 2-Row Header (< 640px): Search + Refresh, then Clean Chip Strip */}
          <div className="flex sm:hidden flex-col gap-1.5 w-full">
            <div className="flex items-center gap-1.5 w-full">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search complaint, phone..."
                  className="w-full h-9 pl-8 pr-8 text-[12.5px] bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-[#0b192c]/20 focus:border-[#0b192c] focus:outline-none placeholder:text-slate-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  fetchComplaints();
                  fetchSavedDrafts();
                }}
                aria-label="Refresh Complaints Register"
                title="Refresh Complaints Register"
                className="w-9 h-9 shrink-0 bg-white border border-slate-200 rounded-lg flex items-center justify-center text-slate-600 active:bg-slate-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 w-full">
              <button
                type="button"
                aria-expanded={advancedFilters}
                onClick={() => setAdvancedFilters(!advancedFilters)}
                className={`flex-1 min-w-0 h-8.5 px-2 rounded-lg border text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                  advancedFilters
                    ? "bg-[#172f70] border-[#172f70] text-white"
                    : "bg-white border-slate-200 text-slate-700"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                <span>{t("फ़िल्टर", "Filters")}</span>
                <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${advancedFilters ? "rotate-180" : ""}`} />
              </button>

              <button
                type="button"
                onClick={() => {
                  fetchSavedDrafts();
                  setIsSavedDraftsModalOpen(true);
                }}
                className="flex-1 min-w-0 h-8.5 px-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <span>Drafts</span>
                <span className="min-w-[16px] h-[16px] px-1 inline-flex items-center justify-center rounded-full bg-blue-600 text-white text-[9.5px] font-bold shrink-0">
                  {savedDrafts.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalPreselectedComplaintId(undefined);
                  setIsTransferModalOpen(true);
                }}
                className="flex-1 min-w-0 h-8.5 px-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Transfer</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setModalPreselectedComplaintId(undefined);
                  setIsLinkDelinkModalOpen(true);
                }}
                className="flex-1 min-w-0 h-8.5 px-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-[11.5px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                <span>Link</span>
              </button>
            </div>
          </div>

          <div className="hidden sm:block cms-search relative w-full sm:flex-1 sm:min-w-[120px] sm:max-w-[300px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, name, phone, accused, station"
              className="w-full min-h-[44px] sm:min-h-0 sm:h-8.5 pl-8 pr-11 sm:pr-8 text-xs bg-white sm:bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:ring-2 focus:ring-[#0b192c] focus:outline-none placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-0 sm:right-2.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer text-xs font-bold"
                title="Clear Search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {/* Advance Filters Toggle Button (Desktop) */}
          <button
            type="button"
            aria-expanded={advancedFilters}
            onClick={() => setAdvancedFilters(!advancedFilters)}
            className={`hidden sm:flex h-8 px-2 sm:px-2.5 text-xs font-semibold rounded-lg border items-center gap-1 transition-all shadow-2xs cursor-pointer whitespace-nowrap shrink-0 ${
              advancedFilters
                ? "bg-slate-100 border-slate-400 text-slate-800 shadow-inner"
                : "bg-white border-slate-300 hover:bg-slate-50 text-slate-700"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
            <span>{t("उन्नत फ़िल्टर", "Advanced filters")}{(dateFrom || dateTo || categoryFilter !== 'ALL' || (!isAllSelected && selectedStatuses.length > 0) || searchQuery) ? ' •' : ''}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                advancedFilters ? "rotate-180" : ""
              }`}
            />
          </button>

          {/* Quick Refresh Button (Desktop) */}
          <button
            type="button"
            onClick={() => {
              fetchComplaints();
              fetchSavedDrafts();
            }}
            aria-label="Refresh Complaints Register"
            className="hidden sm:flex h-8 px-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold items-center gap-1 shadow-2xs hover:text-slate-900 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title="Refresh Complaints Register"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Refresh</span>
          </button>

          {/* Saved Drafts Button (Desktop) */}
          <button
            type="button"
            onClick={() => {
              fetchSavedDrafts();
              setIsSavedDraftsModalOpen(true);
            }}
            className="hidden sm:flex h-8 px-2 bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-800 rounded-lg text-xs font-semibold items-center gap-1 shadow-2xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            title="View your saved complaint drafts"
          >
            <FileText className="w-3.5 h-3.5 text-blue-600" />
            <span>Saved Drafts</span>
            <span className="px-1.5 py-0.5 text-[10px] font-bold bg-blue-700 text-white rounded-full leading-none">
              {savedDrafts.length}
            </span>
          </button>
        </div>

        {/* Top Right Actions (Desktop) */}
        <div className="hidden sm:flex flex-wrap lg:flex-nowrap items-center gap-1.5 shrink-0">
          {/* Primary High-Contrast Action Button (hidden on mobile; bottom nav has Register Complaint) */}
          {canRegisterComplaint && <Link href="/complaints/register" className="hidden sm:inline-flex">
            <Button
              type="button"
              className="bg-[#1e3a8a] hover:bg-[#152865] text-white font-bold text-xs h-8 sm:h-9 px-2.5 sm:px-3 rounded-lg sm:rounded-xl shadow-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4 text-white" />
              <span>Register Complaint</span>
            </Button>
          </Link>}

          {/* Secondary Actions with plain light border */}
          <Button
            type="button"
            onClick={() => {
              setModalPreselectedComplaintId(undefined);
              setIsTransferModalOpen(true);
            }}
            className="bg-[#203c88] hover:bg-[#172e70] text-white font-semibold text-[11px] sm:text-xs h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg sm:rounded-xl border border-[#203c88] shadow-2xs flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
          >
            <ArrowRightLeft className="w-3.5 h-3.5 text-white" />
            <span>Transfer</span>
          </Button>

          <Button
            type="button"
            onClick={() => {
              setModalPreselectedComplaintId(undefined);
              setIsLinkDelinkModalOpen(true);
            }}
            className="bg-[#203c88] hover:bg-[#172e70] text-white font-semibold text-[11px] sm:text-xs h-8 sm:h-9 px-2 sm:px-2.5 rounded-lg sm:rounded-xl border border-[#203c88] shadow-2xs flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5 text-white" />
            <span>Link / Delink</span>
          </Button>
        </div>
      </div>

      {/* IO transferred / retired alert — scoped to the stations in view */}
      <TransferredIoBanner
        currentUserId={currentUser?.id}
        onReassigned={fetchComplaints}
        policeStation={supervisoryStations}
      />

      {/* Quick Assign Success Toast */}
      {assignToast && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center justify-between text-xs text-emerald-950 font-bold shadow-xs animate-in fade-in-50">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{assignToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setAssignToast(null)}
            className="text-emerald-700 hover:text-emerald-900 p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Unassigned Complaint Alert Banner (Directly routed to SHO) */}
      {unassignedComplaintNo && (
        <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-xl flex items-start justify-between gap-3 text-xs text-amber-950 animate-in fade-in-50 shadow-xs">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-sm text-amber-950">
                Complaint #{unassignedComplaintNo} Registered — Awaiting EO Assignment
              </p>
              <p className="text-amber-800 leading-relaxed">
                {t("यह शिकायत ░ीय जिस्टर से सीधे थाना भारी को ली ╣ै। जाँच कारी ┐युक्त ░ें। युक्ति के बाद ┐कायत की ░सीद बन जाएगी।", "The central register sent this complaint directly to the SHO. Assign an enquiry officer to generate the complaint receipt.")}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Advanced Filter Controls (shown when toggled open) */}
      {advancedFilters && (
      <Card
        className="cms-filter-panel !overflow-visible relative z-30 animate-in fade-in-50 duration-200 !bg-white !border !border-slate-200 !rounded-xl !shadow-xs"
      >
        <CardContent className="!p-2 sm:!p-2.5 space-y-1.5 sm:space-y-2 !overflow-visible">
          {/* Main Controls: Compact 3-Row Grid on Mobile, Single Row Flex Bar on Desktop */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
            {true && (
              <>
              {/* 2. Status Dropdown Button with Checkboxes + Mobile List/Table Switch */}
                <div className="flex items-center gap-1.5 w-full order-1 sm:contents">
                <div className="relative z-40 shrink-0 flex-1 sm:flex-none sm:w-auto sm:min-w-[150px]" ref={statusDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setStatusDropdownOpen((prev) => !prev)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        if (!statusDropdownOpen) setStatusDropdownOpen(true);
                        const container = e.currentTarget.parentElement;
                        setTimeout(() => {
                          const first = container?.querySelector<HTMLElement>(
                            'input[type="checkbox"]'
                          );
                          first?.focus();
                        }, 0);
                      } else if (e.key === "Escape") {
                        setStatusDropdownOpen(false);
                      }
                    }}
                    className={`w-full h-9 sm:h-8.5 px-2.5 text-xs font-semibold rounded-lg border flex items-center justify-between gap-2 transition-all shadow-2xs cursor-pointer ${
                      statusDropdownOpen
                        ? "border-blue-600 ring-2 ring-blue-100 bg-white text-blue-900"
                        : (!isAllSelected && selectedStatuses.length > 0) || priorityFilter !== "ALL"
                        ? "border-blue-300 bg-blue-50/70 text-blue-900"
                        : "border-slate-200 bg-white sm:bg-slate-50 hover:bg-slate-100 text-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Filter className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{getStatusButtonLabel()}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {selectedStatuses.length > 0 && selectedStatuses.length < ALL_STATUS_KEYS.length && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">
                          {selectedStatuses.length}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-3.5 h-3.5 text-slate-500 transition-transform duration-200 ${
                          statusDropdownOpen ? "rotate-180" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {/* Status Dropdown Menu with Checkboxes */}
                  {statusDropdownOpen && (
                    <div
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setStatusDropdownOpen(false);
                          return;
                        }
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                          e.preventDefault();
                          const focusables = Array.from(
                            e.currentTarget.querySelectorAll<HTMLElement>(
                              'input[type="checkbox"], button'
                            )
                          );
                          const idx = focusables.indexOf(document.activeElement as HTMLElement);
                          const nextIdx =
                            e.key === "ArrowDown"
                              ? Math.min(idx + 1, focusables.length - 1)
                              : Math.max(idx - 1, 0);
                          focusables[nextIdx]?.focus();
                        }
                      }}
                      className="absolute left-0 top-full mt-1.5 w-full sm:w-72 max-h-[45dvh] sm:max-h-[75vh] flex flex-col z-50 bg-white border border-slate-200 rounded-xl shadow-2xl p-3 animate-in fade-in-50 zoom-in-95 ring-1 ring-slate-900/10"
                    >
                      <div className="shrink-0 flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Filter by Status
                        </span>
                        <button
                          type="button"
                          onClick={handleToggleAll}
                          className="min-h-[44px] sm:min-h-0 px-2 text-[11px] font-bold text-blue-700 hover:text-blue-900 transition-colors cursor-pointer"
                        >
                          {isAllSelected && priorityFilter === "ALL" ? "Deselect All" : "Select All"}
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto min-h-0 pr-0.5">
                        <div className="space-y-1">
                        {/* All Complaints Option with Checkbox */}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={handleToggleAll}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleToggleAll(); }}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors border select-none ${
                            isAllSelected && priorityFilter === "ALL"
                              ? "bg-blue-50 border-blue-200 text-blue-950 font-bold"
                              : "hover:bg-slate-50 border-transparent text-slate-800"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={isAllSelected && priorityFilter === "ALL"}
                              onChange={() => {}}
                              className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300 focus:ring-blue-500 pointer-events-none"
                            />
                            <span className="text-xs">All Complaints</span>
                          </div>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                            {statusCounts.all}
                          </span>
                        </div>

                        {/* Specific Status Options with Checkboxes */}
                        {STATUS_OPTIONS.map((opt) => {
                          const isChecked =
                            priorityFilter === "CM_WINDOW_VIP" && isAllSelected
                              ? false
                              : selectedStatuses.includes(opt.key);
                          const count =
                            opt.key === "NOT_ASSIGNED"
                              ? statusCounts.notAssigned
                              : opt.key === "PENDING"
                              ? statusCounts.pending
                              : opt.key === "COMPLETE"
                              ? statusCounts.complete
                              : opt.key === "FIR_RECOMMEND"
                              ? statusCounts.firRecommend
                              : opt.key === "FIR_REGISTER"
                              ? statusCounts.firRegister
                              : opt.key === "FIR_REGISTERED"
                              ? statusCounts.firRegistered
                              : statusCounts.correctionRequired;

                          return (
                            <React.Fragment key={opt.key}>
                              {opt.key === "CORRECTION_REQUIRED" && (
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() => {
                                    if (priorityFilter === "CM_WINDOW_VIP") {
                                      setPriorityFilter("ALL");
                                    } else {
                                      setPriorityFilter("CM_WINDOW_VIP");
                                      setSelectedStatuses([...ALL_STATUS_KEYS]);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter" || e.key === " ") {
                                      if (priorityFilter === "CM_WINDOW_VIP") {
                                        setPriorityFilter("ALL");
                                      } else {
                                        setPriorityFilter("CM_WINDOW_VIP");
                                        setSelectedStatuses([...ALL_STATUS_KEYS]);
                                      }
                                    }
                                  }}
                                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors select-none ${
                                    priorityFilter === "CM_WINDOW_VIP"
                                      ? "bg-slate-100 text-slate-900 font-semibold"
                                      : "hover:bg-slate-50 text-slate-700"
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={priorityFilter === "CM_WINDOW_VIP" || (isAllSelected && priorityFilter === "ALL")}
                                      onChange={() => {}}
                                      className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300 focus:ring-blue-500 pointer-events-none"
                                    />
                                    <span className="text-xs">CM Window</span>
                                  </div>
                                </div>
                              )}
                              <div
                                role="button"
                                tabIndex={0}
                                onClick={() => handleToggleStatus(opt.key)}
                                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") handleToggleStatus(opt.key); }}
                                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors select-none ${
                                  isChecked
                                    ? "bg-slate-100 text-slate-900 font-semibold"
                                    : "hover:bg-slate-50 text-slate-700"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => {}}
                                    className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300 focus:ring-blue-500 pointer-events-none"
                                  />
                                  <span className="text-xs">
                                    {opt.key === "FIR_REGISTER" ? (
                                      <>
                                        Direct FIR <span className="hidden sm:inline">(FIR Register)</span>
                                      </>
                                    ) : (
                                      opt.label
                                    )}
                                  </span>
                                </div>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    isChecked
                                      ? "bg-white border border-slate-200 text-slate-800"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {count}
                                </span>
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>

                      {/* Category Filter inside All Complaints Dropdown */}
                      <div className="pt-2 mt-2 border-t border-slate-100 space-y-1">
                        {[
                          { value: "NCR", label: "NCR" },
                          { value: "FIR_RECOMMEND", label: "FIR Recommend" },
                          { value: "CLOSURE", label: "Closure" },
                        ].map((cat) => {
                          const isSelected = categoryFilter === cat.value;
                          return (
                            <div
                              key={cat.value}
                              role="button"
                              tabIndex={0}
                              onClick={() => setCategoryFilter(isSelected ? "ALL" : cat.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") setCategoryFilter(isSelected ? "ALL" : cat.value);
                              }}
                              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors select-none ${
                                isSelected
                                  ? "bg-slate-100 text-slate-900 font-semibold"
                                  : "hover:bg-slate-50 text-slate-700"
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => {}}
                                  className="w-3.5 h-3.5 rounded text-blue-600 border-slate-300 focus:ring-blue-500 pointer-events-none"
                                />
                                <span className="text-xs">{cat.label}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      </div>

                      {/* Dropdown Footer */}
                      <div className="shrink-0 pt-2 mt-2 border-t border-slate-100 flex items-center justify-between gap-2 bg-white">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStatuses([...ALL_STATUS_KEYS]);
                            setCategoryFilter("ALL");
                            setPriorityFilter("ALL");
                          }}
                          className="min-h-[44px] sm:min-h-0 px-2 text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                        >
                          Reset Filter
                        </button>
                        <button
                          type="button"
                          onClick={() => setStatusDropdownOpen(false)}
                          className="min-h-[44px] sm:min-h-0 px-4 sm:px-3 py-1 text-xs font-bold bg-[#0b192c] hover:bg-slate-800 text-white rounded-md transition-colors shadow-2xs cursor-pointer"
                        >
                          Apply
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Mobile-only compact Clear button (inline on Row 1, zero extra vertical height) */}
                {((!isAllSelected && selectedStatuses.length > 0) || priorityFilter !== "ALL" || dateFrom || dateTo || searchQuery || selectedSources.length > 0 || eoFilter !== "ALL" || Object.values(columnSearch).some(Boolean)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStatuses([...ALL_STATUS_KEYS]);
                      setPriorityFilter("ALL");
                      setDateFrom("");
                      setDateTo("");
                      setSearchQuery("");
                      setEoFilter("ALL");
                      setSelectedSources([]);
                      setColumnSearch({});
                    }}
                    title="Clear all filters"
                    aria-label="Clear all filters"
                    className="sm:hidden inline-flex items-center justify-center gap-1 h-9 px-2 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 rounded-lg text-[11px] font-semibold shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <X className="w-3 h-3 shrink-0" />
                    <span>Clear</span>
                  </button>
                )}

                {/* Mobile-only List / Table View Switch Button */}
                <button
                  type="button"
                  onClick={() => setMobileViewMode((prev) => (prev === "list" ? "table" : "list"))}
                  aria-label={mobileViewMode === "list" ? "Switch to Table View" : "Switch to List View"}
                  title={mobileViewMode === "list" ? "Switch to Table View" : "Switch to List View"}
                  className="md:hidden inline-flex items-center justify-center bg-white hover:bg-slate-50 border border-slate-200 text-[#203c88] rounded-lg h-9 w-9 shadow-2xs shrink-0 transition-colors cursor-pointer"
                >
                  {mobileViewMode === "list" ? (
                    <Table2 className="w-4 h-4" />
                  ) : (
                    <LayoutList className="w-4 h-4" />
                  )}
                </button>
                </div>

                {/* 4. Compact Date Range Filter (single combined inline row on mobile, unchanged on desktop) */}
                <div className="cms-date-range-container order-3 sm:order-none grid grid-cols-2 divide-x divide-slate-200 sm:divide-x-0 sm:flex items-center gap-0 sm:gap-1 bg-white sm:bg-slate-50 border border-slate-200 rounded-lg h-9 sm:h-auto px-0 sm:px-2 py-0 sm:py-1 w-full sm:w-auto shrink-0 focus-within:bg-white focus-within:border-[#203c88] sm:focus-within:border-slate-200 sm:focus-within:ring-2 sm:focus-within:ring-[#0b192c] transition-all">
                  <div className="flex flex-row items-center gap-1 min-w-0 px-1.5 sm:px-0">
                    <span className="text-[9.5px] sm:text-[11px] font-bold sm:font-semibold uppercase sm:normal-case text-slate-500 flex items-center gap-1 shrink-0">
                      <Calendar className="hidden sm:inline-block w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span>From</span>
                    </span>
                    <div className="flex-1 sm:flex-none sm:w-[130px] min-w-0">
                      <DatePickerDDMMYYYY
                        size="sm"
                        max={getTodayIsoIST()}
                        value={dateFrom}
                        onValueChange={setDateFrom}
                        placeholder="DD/MM/YY"
                        title="Date from (DD/MM/YYYY)"
                        className="!min-h-0 !h-8 !border-0 !shadow-none !bg-transparent sm:!border sm:!border-slate-200 sm:!bg-white !pl-0.5 !pr-6 sm:!pl-2 sm:!pr-7 !text-[12px] sm:!text-[11.5px] !font-medium sm:!font-semibold focus:!ring-0 focus:!outline-none focus-visible:!outline-none sm:focus:!ring-2"
                      />
                    </div>
                  </div>
                  <span className="hidden sm:inline text-slate-300 text-xs shrink-0">-</span>
                  <div className="flex flex-row items-center gap-1 min-w-0 px-1.5 sm:px-0">
                    <span className="text-[9.5px] sm:text-[11px] font-bold sm:font-semibold uppercase sm:normal-case text-slate-500 shrink-0">To</span>
                    <div className="flex-1 sm:flex-none sm:w-[130px] min-w-0">
                      <DatePickerDDMMYYYY
                        size="sm"
                        min={dateFrom || undefined}
                        max={getTodayIsoIST()}
                        value={dateTo}
                        onValueChange={setDateTo}
                        placeholder="DD/MM/YY"
                        title="Date to (DD/MM/YYYY)"
                        className="!min-h-0 !h-8 !border-0 !shadow-none !bg-transparent sm:!border sm:!border-slate-200 sm:!bg-white !pl-0.5 !pr-6 sm:!pl-2 sm:!pr-7 !text-[12px] sm:!text-[11.5px] !font-medium sm:!font-semibold focus:!ring-0 focus:!outline-none focus-visible:!outline-none sm:focus:!ring-2"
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
                      className="hidden sm:inline-flex p-0.5 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer shrink-0"
                      title="Clear dates"
                      aria-label="Clear dates"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* 5 & 5b. Mobile 50/50 row for Officers + Sources (unchanged flex siblings on desktop via sm:contents) */}
                <div className="order-2 sm:contents grid grid-cols-2 gap-1.5 w-full">
                {/* 5. Enquiry Officer filter */}
                <div className="flex items-center justify-between gap-2 w-full sm:w-auto shrink-0 min-w-0">
                  <div className="relative w-full sm:w-auto shrink-0 min-w-0">
                    <div className="relative flex items-center">
                      <UserCheck className="hidden sm:block w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
                      <select
                        value={eoFilter}
                        onChange={(e) => setEoFilter(e.target.value)}
                        title="Filter by Enquiry Officer"
                        style={{ appearance: "none", WebkitAppearance: "none", backgroundImage: "none" }}
                        className="w-full sm:w-auto h-8 sm:h-9 pl-2.5 sm:pl-8 pr-6 sm:pr-7 py-1 text-[11.5px] sm:text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 focus:ring-2 focus:ring-[#0b192c]/20 focus:border-[#0b192c] focus:outline-hidden transition-colors shadow-2xs cursor-pointer appearance-none truncate sm:max-w-[230px]"
                      >
                        <option value="ALL">All Officers</option>
                        <option value="MINE">My complaints</option>
                        {eoFilterOptions.map((eo) => (
                          <option key={eo} value={eo}>
                            {eo}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3 h-3 text-slate-400 absolute right-2 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* 5b. Searchable Multi-Select Source of Complaint Filter */}
                <div className="relative w-full sm:w-auto shrink-0 min-w-0" ref={sourceDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setSourceDropdownOpen((prev) => !prev)}
                    title="Filter by Source of Complaint"
                    className={`w-full sm:w-auto h-8 sm:h-8.5 px-2.5 text-[11.5px] sm:text-xs font-semibold rounded-lg border flex items-center justify-between sm:justify-start gap-1.5 transition-colors shadow-2xs cursor-pointer whitespace-nowrap ${
                      selectedSources.length > 0
                        ? "bg-blue-50 border-blue-400 text-blue-900"
                        : "bg-white border-slate-200 hover:border-slate-300 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <Filter className="hidden sm:inline-block w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate sm:max-w-[160px]">
                      {selectedSources.length === 0
                        ? "All Sources"
                        : selectedSources.length === 1
                          ? selectedSources[0]
                          : `${selectedSources.length} Sources`}
                    </span>
                    <ChevronDown
                      className={`w-3 h-3 text-slate-400 shrink-0 transition-transform ${
                        sourceDropdownOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {sourceDropdownOpen && (
                    <div className="absolute right-0 sm:right-auto sm:left-0 top-full mt-1.5 w-[min(18rem,calc(100vw-2rem))] sm:w-72 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 animate-in fade-in-50 zoom-in-95 ring-1 ring-slate-900/10">
                      <div className="relative mb-2">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={sourceSearchQuery}
                          onChange={(e) => setSourceSearchQuery(e.target.value)}
                          placeholder="Search source..."
                          className="w-full h-8 pl-8 pr-7 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-600 focus:outline-none"
                        />
                        {sourceSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setSourceSearchQuery("")}
                            aria-label="Clear source search"
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>

                      <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-100 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => setSelectedSources([...allSourceOptions])}
                          className="text-blue-700 hover:text-blue-900 cursor-pointer"
                        >
                          Select All
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedSources([]);
                            setSourceSearchQuery("");
                          }}
                          className="text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-0.5 text-xs">
                        {filteredSourceOptions.length === 0 ? (
                          <p className="text-[11px] text-slate-400 text-center py-3">
                            No matching source
                          </p>
                        ) : (
                          filteredSourceOptions.map((src) => {
                            const checked = selectedSources.includes(src);
                            return (
                              <label
                                key={src}
                                className={`flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                                  checked
                                    ? "bg-blue-50 text-blue-900 font-semibold"
                                    : "text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setSelectedSources((prev) =>
                                      prev.includes(src)
                                        ? prev.filter((item) => item !== src)
                                        : [...prev, src]
                                    )
                                  }
                                  className="w-3.5 h-3.5 rounded text-blue-600 shrink-0"
                                />
                                <span className="truncate">{src}</span>
                              </label>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
                </div>

                {/* 6. Column Visibility Dropdown (Desktop only — hidden on < md mobile view) */}
                <div className="relative shrink-0 hidden md:block" ref={columnDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setColumnDropdownOpen((prev) => !prev)}
                    className="hidden md:inline-flex h-8.5 px-2.5 bg-white border border-slate-200 hover:border-slate-300 text-slate-700 rounded-lg text-xs font-semibold items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                    title="Select which columns are visible in the register table"
                  >
                    <Columns3 className="w-3.5 h-3.5 text-blue-600" />
                    <span>Columns</span>
                    <ChevronDown className={`w-3 h-3 text-slate-400 transition-transform ${columnDropdownOpen ? "rotate-180" : ""}`} />
                  </button>

                  {columnDropdownOpen && (
                    <div className="absolute left-0 xl:left-auto xl:right-0 top-full mt-1.5 w-60 z-50 bg-white border border-slate-200 rounded-xl shadow-xl p-3 animate-in fade-in-50 zoom-in-95 ring-1 ring-slate-900/10">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                          Visible Columns
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={resetColumns}
                            className="text-[10px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer"
                          >
                            Reset All
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1.5 text-xs text-slate-700 max-h-72 overflow-y-auto">
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.srNo}
                            onChange={() => toggleColumn("srNo")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Sr No.</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.complaintId}
                            onChange={() => toggleColumn("complaintId")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Complaint ID</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.dateTime}
                            onChange={() => toggleColumn("dateTime")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Date &amp; Time</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.complainant}
                            onChange={() => toggleColumn("complainant")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Complainant</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.categoryLocation}
                            onChange={() => toggleColumn("categoryLocation")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Category &amp; Location</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.status}
                            onChange={() => toggleColumn("status")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Enquiry Status</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.assignedEo}
                            onChange={() => toggleColumn("assignedEo")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Enquiry Officer</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.daysPending}
                            onChange={() => toggleColumn("daysPending")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Days Registered</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1 rounded">
                          <input
                            type="checkbox"
                            checked={visibleColumns.action}
                            onChange={() => toggleColumn("action")}
                            className="w-3.5 h-3.5 rounded text-blue-600"
                          />
                          <span>Action</span>
                        </label>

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
                      <div className="pt-2 mt-2 border-t border-slate-100 space-y-1">
                        <Link
                          href="/settings?tab=table-manager"
                          className="flex items-center justify-between text-[11px] font-bold text-indigo-600 hover:text-indigo-800 pt-1"
                        >
                          <span>{t("+ कॉलम ╝ें या बéधित ░ें", "+ Add/Manage Columns")}</span>
                          <span>&rarr;</span>
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </>
              )}
          </div>

          {/* Active Status & Date Badges / Filter Summary */}
          {advancedFilters && ((!isAllSelected && selectedStatuses.length > 0) || dateFrom || dateTo || searchQuery || Object.values(columnSearch).some(Boolean)) && (
              <div className="hidden sm:flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Filters:</span>
                {/* Search Badge */}
                {searchQuery && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 border border-slate-300 text-slate-800 rounded-md text-[11px] font-medium">
                    <Search className="w-3 h-3 text-slate-600" />
                    <span className="font-mono">&ldquo;{searchQuery}&rdquo;</span>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="p-0.5 text-slate-500 hover:text-red-600 rounded transition-colors cursor-pointer flex items-center justify-center"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {/* Date Filter Badge */}
                {(dateFrom || dateTo) && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-[11px] font-medium">
                    <Calendar className="w-3 h-3 text-amber-700" />
                    <span>
                      {dateFrom && dateTo
                        ? `${formatDate(dateFrom)} to ${formatDate(dateTo)}`
                        : dateFrom
                        ? `From: ${formatDate(dateFrom)}`
                        : `To: ${formatDate(dateTo)}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom("");
                        setDateTo("");
                      }}
                      className="p-0.5 text-amber-700 hover:text-red-600 rounded transition-colors cursor-pointer flex items-center justify-center"
                      title="Remove date filter"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </span>
                )}
                {!isAllSelected && selectedStatuses.map((k) => {
                  const opt = STATUS_OPTIONS.find((o) => o.key === k);
                  return (
                    <span
                      key={k}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-800 rounded-md text-[11px] font-medium"
                    >
                      <span>{opt?.label}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(k)}
                        className="p-0.5 text-blue-700 hover:text-red-600 rounded transition-colors cursor-pointer flex items-center justify-center"
                        title="Remove status filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
                {/* Column Specific Search Badges */}
                {Object.entries(columnSearch).map(([col, term]) => {
                  if (!term) return null;
                  let colLabel = col;
                  for (const [k, v] of Object.entries(COMPLAINT_COL_TO_SORT_FIELD)) {
                    if (v === col) {
                      colLabel = COMPLAINT_COL_LABELS[k] || k;
                      break;
                    }
                  }
                  return (
                    <span
                      key={col}
                      className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 border border-blue-200 text-blue-900 rounded-md text-[11px] font-medium"
                    >
                      <span className="font-semibold text-blue-700">{colLabel}:</span>
                      <span className="font-mono">&ldquo;{term}&rdquo;</span>
                      <button
                        type="button"
                        onClick={() =>
                          setColumnSearch((prev) => {
                            const next = { ...prev };
                            delete next[col];
                            return next;
                          })
                        }
                        className="p-0.5 text-blue-600 hover:text-red-600 rounded transition-colors cursor-pointer flex items-center justify-center"
                        title={`Remove ${colLabel} filter`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStatuses([...ALL_STATUS_KEYS]);
                    setPriorityFilter("ALL");
                    setDateFrom("");
                    setDateTo("");
                    setSearchQuery("");
                    setColumnSearch({});
                  }}
                  className="hidden sm:inline-block text-[11px] text-blue-700 hover:text-blue-900 underline font-semibold ml-1 cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Main Content: Table on Desktop, Cards on Mobile */}
      {loading ? (
        <LoadingSkeleton count={4} />
      ) : fetchError ? (
        <Card className="border-red-200 bg-red-50/70">
          <CardContent className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-red-950">Failed to load complaints register</h3>
                <p className="text-xs text-red-800 mt-1">{fetchError}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={fetchComplaints} className="border-red-300 bg-white text-red-900 hover:bg-red-100 shrink-0 cursor-pointer">
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {/* Desktop Table View with Horizontal Scrolling & Column Customization */}
          <div className={`cms-register-table ${mobileViewMode === "table" ? "block" : "hidden md:block"} bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden max-h-[calc(100vh-16rem)] overflow-y-auto`}>
            <div className="overflow-x-auto min-w-full">
              <table className="min-w-[1050px] w-full text-left text-xs">
                <thead className="!bg-[#203c88] [&_tr]:!bg-[#203c88] [&_th]:!bg-[#203c88] text-white font-bold border-b border-[#172e70] sticky top-0 z-20 shadow-2xs [&_th]:!text-white [&_span]:!text-white [&_div]:!text-white [&_button]:!text-white [&_svg]:!text-white">
                  <tr>
                    {columnOrder.map((col) => {
                      if (!isColumnShown(col)) return null;

                      return (
                        <th
                          key={col}
                          className={`transition-all select-none ${
                            col === "srNo"
                              ? "py-3 px-2 w-14 max-w-[56px] text-center"
                              : `py-3 px-4 ${col === "dateTime" ? "whitespace-nowrap" : ""}`
                          }`}
                        >
                          {renderComplaintColumnHeader(col)}
                        </th>
                      );
                    })}

                    {visibleColumns.action && (
                      <th className="py-3 px-4 text-right align-top pt-3.5">Next action</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedComplaints.length === 0 && (
                    <tr>
                      <td colSpan={Math.max(1, visibleColumnCount)}>
                        {emptyComplaints}
                      </td>
                    </tr>
                  )}
                  {pageComplaints.map((c, idx) => (
                    <tr
                      key={c.id}
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (target?.closest("a, button, input, select, textarea, [role='button']")) {
                          return;
                        }
                        router.push(`/complaints/${c.id}`);
                      }}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer"
                    >
                      {columnOrder.map((col) => {
                        if (!isColumnShown(col)) return null;
                        return renderComplaintCell(col, c, (page - 1) * pageSize + idx);
                      })}

                      {visibleColumns.action && (
                        <td
                          className="py-2.5 px-4 text-right align-middle"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex flex-col items-end gap-1.5 min-w-[130px]">

{isSho && !isMhc && !c.isFirRegistered && (c.directSendToFir || c.status === "FIR_REGISTER" || c.workflowState === "FIR_REGISTER") && (
                              <Link href={`/fir/register?complaintId=${c.id}`} className="w-full">
                                <Button
                                  size="sm"
                                  className="w-full text-xs font-bold gap-1 justify-center bg-red-600 hover:bg-red-700 text-white cursor-pointer shadow-2xs animate-pulse"
                                >
                                  <Scale className="w-3.5 h-3.5" />
                                  <span>Register FIR</span>
                                </Button>
                              </Link>
                            )}
{isSho && !isMhc && (
                              c.isFirApprovedBySho ||
                              c.workflowState === "FIR_REGISTRATION_PENDING" ||
                              c.finalCategory === "FIR Recommend" ||
                              c.status === "FIR Recommend"
                            ) && !c.isFirRegistered && !c.directSendToFir && (
                              <Button
                                size="sm"
                                onClick={() => handleOpenFirRegisterModal(c)}
                                className="w-full text-xs font-bold gap-1 justify-center bg-red-600 hover:bg-red-700 text-white cursor-pointer shadow-2xs animate-pulse"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>Register FIR</span>
                              </Button>
                            )}
<div className="flex items-center justify-end gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
  {/* Inline Print Icon Dropdown (portaled to body so table overflow never clips it) */}
  <div className="relative shrink-0">
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (printMenu?.id === c.id) {
          setPrintMenu(null);
          return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const menuW = 180;
        const menuH = 76;
        const top =
          window.innerHeight - rect.bottom >= menuH + 8
            ? rect.bottom + 4
            : Math.max(8, rect.top - menuH - 4);
        const left = Math.min(Math.max(8, rect.right - menuW), window.innerWidth - menuW - 8);
        setPrintMenu({ id: c.id, top, left });
      }}
      title="Print (Receipt / Complaint Preview)"
      aria-label="Print options"
      className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
    >
      <Printer className="w-3.5 h-3.5" />
    </button>
    {printMenu?.id === c.id &&
      typeof document !== "undefined" &&
      createPortal(
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ top: printMenu.top, left: printMenu.left, width: 180 }}
          className="fixed z-[9999] rounded-lg border border-slate-200 bg-white py-1 shadow-xl text-left"
        >
          <button
            type="button"
            onClick={() => {
              setPrintMenu(null);
              setReceiptComplaint(c);
              setShowReceiptModal(true);
            }}
            className="w-full px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>Receipt</span>
          </button>
          <Link
            href={`/complaints/${c.id}`}
            onClick={() => setPrintMenu(null)}
            className="w-full px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 flex items-center gap-2 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <span>Complaint Preview</span>
          </Link>
        </div>,
        document.body
      )}
  </div>

  {/* Inline Reassign EO Icon (SHO only, when EO already assigned; portaled so never clipped) */}
  {isSho && !isMhc && c.assignedEoName && !c.directSendToFir && c.status !== "FIR_REGISTER" && (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (reassignMenu?.id === c.id) {
            setReassignMenu(null);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          const menuW = 224;
          const menuH = 260;
          const top =
            window.innerHeight - rect.bottom >= menuH + 8
              ? rect.bottom + 4
              : Math.max(8, rect.top - menuH - 4);
          const left = Math.min(Math.max(8, rect.right - menuW), window.innerWidth - menuW - 8);
          setReassignMenu({ id: c.id, top, left });
        }}
        title="Reassign EO"
        aria-label="Reassign EO"
        className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-blue-200 bg-blue-50 text-[#203c88] hover:bg-blue-100 transition-colors cursor-pointer"
      >
        <UserCheck className="w-3.5 h-3.5" />
      </button>
      {reassignMenu?.id === c.id &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ top: reassignMenu.top, left: reassignMenu.left, width: 224 }}
            className="fixed z-[9999] bg-white border border-slate-200 rounded-xl shadow-xl py-1 text-left"
          >
            <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
              <span>Reassign EO / IO</span>
              <span className="text-slate-400 font-mono text-[9px]">Rank &amp; Name</span>
            </div>
            <div className="max-h-56 overflow-y-auto py-0.5">
              {eoRoster.length === 0 && (
                <p role="status" className="px-3 py-2 text-xs text-slate-600">
                  {eoRosterLoading ? "Loading station officers…" : eoRosterError || "No active EO/IO at this station."}
                </p>
              )}
              {sortOfficersByRankAndName(eoRoster).map((eo) => {
                const label = formatOfficerLabel(eo.rank, eo.name);
                return (
                  <button
                    key={eo.id}
                    type="button"
                    disabled={isQuickAssigning}
                    onClick={(e) => {
                      e.stopPropagation();
                      setReassignMenu(null);
                      handleQuickAssignEO(c.id, eo);
                    }}
                    className="w-full text-left px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-900 transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <span className="truncate">{label}</span>
                    {c.assignedEoId === eo.id && <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  )}

  {/* Inline Re-open Complaint Icon (SHO only, on closed/complete complaints) */}
  {isSho && !isMhc && isComplaintClosedStatus(c.status) && (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setReopenComplaint(c);
      }}
      title="Re-open Complaint"
      aria-label="Re-open Complaint"
      className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer shrink-0"
    >
      <svg
        viewBox="0 0 64 56"
        className="w-5 h-5"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        {/* Back coral folder tab */}
        <path
          d="M5 12C5 8.686 7.686 6 11 6H23L27 12H36V44H5V12Z"
          fill="#FF7A66"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        {/* Front golden folder */}
        <path
          d="M11 49L14 16C14.2 13.7 16.1 12 18.4 12H36L40 7H55C57.8 7 60 9.2 60 12V45C60 47.8 57.8 50 55 50H11Z"
          fill="#FFCA63"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        {/* Subtle top highlight */}
        <path
          d="M16.5 15.5H36.5L40.5 10.5H54.5"
          stroke="#FFE6A8"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Circular reopen arrows */}
        <path
          d="M27.5 31C28.8 25.6 33.6 22 39 22C43.5 22 47.4 24.5 49.4 28.2"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M46.5 27.6L49.8 29.2L51.3 25.8"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M46.5 31C45.2 36.4 40.4 40 35 40C30.5 40 26.6 37.5 24.6 33.8"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M27.5 34.4L24.2 32.8L22.7 36.2"
          stroke="#263445"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  )}
</div>
{/* Workflow actions rendered inline (no empty ⋮ menu) */}
<div className="flex flex-col items-end gap-1 mt-1 empty:hidden" onClick={(e) => e.stopPropagation()}>
{/* Direct FIR for SHO account: Show "Register FIR" button */}
{/* If FIR registered, show link to FIR Register */}
{(c.isFirRegistered || c.firNumber) && (
                              <Link href="/fir" className="w-full">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="w-full text-[11px] font-bold gap-1 justify-center border-red-300 text-red-700 hover:bg-red-50 cursor-pointer shadow-2xs"
                                >
                                  <Scale className="w-3.5 h-3.5" />
                                  <span>FIR: {c.firNumber || "Registered"}</span>
                                </Button>
                              </Link>
                            )}
{/* EO: If Report prepared with Complete or FIR Recommend and not yet sent - strictly only assigned EO */}
{isUserAssignedEo(currentUser, c) && (c.eoOutcome === "Complete" || c.eoOutcome === "FIR Recommend" || c.isRecommendedForFir) && !c.isSentToSho && c.status !== "COMPLETE" && c.workflowState !== "CORRECTION_REQUIRED" && (
                              <Button
                                size="sm"
                                onClick={() => setEoSendToShoModalComplaint(c)}
                                className="w-full text-xs font-bold gap-1 justify-center bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-2xs"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>Send to SHO</span>
                              </Button>
                            )}
{/* EO: Display Rejection Reason & Correct Button if rejected by SHO */}
{isEo && (c.workflowState === "CORRECTION_REQUIRED" || c.shoDecision === "REJECT" || c.status === "CORRECTION_REQUIRED") && (
                              <div className="w-full text-left bg-amber-50 border border-amber-300 rounded p-1.5 text-[11px] text-amber-900 space-y-1">
                                <div className="font-bold flex items-center gap-1 text-amber-800">
                                  <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>Correction Required</span>
                                </div>
                                <p className="line-clamp-2 text-[10px] text-amber-950 font-medium bg-white/80 p-1 rounded border border-amber-200">
                                  <strong>Reason:</strong> {c.rejectionReason || "Report rejected by SHO. Correction required."}
                                </p>
                                <Link href={`/complaints/${c.id}`} className="block">
                                  <Button
                                    size="sm"
                                    className="w-full text-[11px] font-bold justify-center bg-amber-600 hover:bg-amber-700 text-white cursor-pointer h-6 px-1"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Correct &amp; Resubmit</span>
                                  </Button>
                                </Link>
                              </div>
                            )}
{/* SHO: Action on Completed EO Report -> View Report first, then Approve / Reject */}
{isSho && !isMhc && !c.isFirRegistered && !c.directSendToFir && c.status !== "FIR_REGISTER" && (
                              c.isSentToSho ||
                              c.status === "COMPLETE" ||
                              c.workflowState === "COMPLETE" ||
                              c.status === "REPORT_SUBMITTED" ||
                              c.status === "RECOMMENDED_FOR_FIR" ||
                              c.workflowState === "SENT_TO_SHO" ||
                              c.workflowState === "FIR_RECOMMENDED" ||
                              c.eoOutcome === "Complete" ||
                              c.eoOutcome === "FIR Recommend" ||
                              Boolean(c.eoRecommendedCategory) ||
                              (c.reports && c.reports.some((r) => r.sentToSho || r.isSentToSho))
                            ) && !c.isFirApprovedBySho && c.workflowState !== "CORRECTION_REQUIRED" && c.status !== "CORRECTION_REQUIRED" && c.shoDecision !== "REJECT" && c.shoDecision !== "APPROVE" && (
                              !c.isReportViewedBySho ? (
                                <Link
                                  href={`/complaints/${c.id}?tab=reports`}
                                  className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-md h-7 px-2 shadow-2xs transition-colors cursor-pointer"
                                  title="View enquiry report before approving or rejecting"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>View Report</span>
                                </Link>
                              ) : (
                                <div className="flex items-center gap-1 w-full">
                                  <Button
                                    size="sm"
                                    onClick={() => setShoApproveModalComplaint(c)}
                                    className="flex-1 text-[11px] font-bold justify-center bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer h-7 px-1.5"
                                  >
                                    <CheckCircle className="w-3.5 h-3.5" />
                                    <span>Approve</span>
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() => {
                                      setShoRejectModalComplaint(c);
                                      setRejectionReason("");
                                    }}
                                    className="flex-1 text-[11px] font-bold justify-center bg-rose-600 hover:bg-rose-700 text-white cursor-pointer h-7 px-1.5"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    <span>Reject</span>
                                  </Button>
                                </div>
                              )
                            )}
{/* SHO: Regular FIR Registration when recommended & approved */}
</div>
{isDevAdmin && (
  <div className="mt-1 flex items-center justify-end gap-1">
    <Link
      href={`/complaints/${c.id}`}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100"
      title="Developer Admin: open this complaint"
    >
      <Edit3 className="w-3.5 h-3.5" />
    </Link>
    <button
      type="button"
      onClick={async () => {
        if (!window.confirm(`Delete complaint ${c.complaintNumber}? A 24-hour backup will be kept.`)) return;
        const response = await fetch(
          `/api/dev-admin/row?table=ComplaintRecord&id=${encodeURIComponent(c.id)}`,
          { method: "DELETE" }
        );
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          alert(data?.error || "Delete failed.");
          return;
        }
        fetchComplaints();
      }}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-rose-300 text-rose-600 hover:bg-rose-50"
      title="Developer Admin: delete this complaint row"
    >
      <Trash2 className="w-3.5 h-3.5" />
    </button>
  </div>
)}
</div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card-Based View */}
          <div className={`${mobileViewMode === "list" ? "md:hidden" : "hidden"} space-y-2`}>
            {sortedComplaints.length === 0 && emptyComplaints}
            {pageComplaints.map((c) => (
              <Card
                key={c.id}
                onClick={() => router.push(`/complaints/${c.id}`)}
                className={`border-slate-200 shadow-xs cursor-pointer hover:border-blue-300 transition-all overflow-visible ${
                  assignDropdownComplaintId === c.id ? "relative z-30" : ""
                }`}
              >
                <CardContent className="p-2.5 space-y-1.5">
                  {/* Row 1: Complaint No + Status Pill */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <Link
                        href={`/complaints/${c.id}`}
                        className="font-mono text-xs font-bold text-[#0b192c] hover:underline truncate"
                      >
                        {c.complaintNumber}
                      </Link>
                      {c.fivePNumber && (
                        <span className="text-[9px] font-mono font-bold px-1 rounded bg-purple-100 text-purple-900 border border-purple-300">
                          5-P: {c.fivePNumber}
                        </span>
                      )}
                    </div>
                    <div className="shrink-0">
                      <StatusBadge status={getMainComplaintStatus(c)} />
                    </div>
                  </div>

                  {/* Row 2: Complainant Name + Phone | Date & Time */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Link
                        href={`/complaints/${c.id}`}
                        className="font-bold text-slate-900 hover:underline truncate"
                      >
                        {c.complainantName}
                      </Link>
                      {c.complainantMobile && (
                        <span className="text-[11px] text-slate-500 font-mono shrink-0">
                          · {c.complainantMobile}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500 font-medium shrink-0 whitespace-nowrap">
                      {formatDate(c.createdAt)} ·{" "}
                      {new Date(c.createdAt).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </span>
                  </div>

                  {/* Complainant Address (compact 1-line) */}
                  {[c.complainantAddress, c.complainantCity, c.complainantDistrict].filter(Boolean).length > 0 && (
                    <p className="text-[11px] text-slate-500 truncate">
                      {[c.complainantAddress, c.complainantCity, c.complainantDistrict].filter(Boolean).join(", ")}
                    </p>
                  )}

                  {/* Subject (compact 1-line) */}
                  {(c.complaintSubject || (c as any).subject) && (
                    <p className="text-[11px] font-semibold text-slate-800 truncate">
                      Subject: {c.complaintSubject || (c as any).subject}
                    </p>
                  )}

                  {/* Row 3: Compact 1-line Summary + EO */}
                  <div className="px-2 py-1 rounded-md bg-slate-50 border border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-600 truncate min-w-0">
                      {c.incidentDetails || "—"}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-700 shrink-0 whitespace-nowrap">
                      {c.directSendToFir || c.status === "FIR_REGISTER" || c.workflowState === "FIR_REGISTER"
                        ? t("Direct to FIR")
                        : `${t("जांच अधिकारी", "EO")}: ${c.assignedEoName || t("Not Assigned")}`}
                    </span>
                  </div>

                  {/* Row 4: Conditional Action Buttons (View Profile & Receipt hidden on mb; card tap opens profile) */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="pt-1 flex flex-col gap-1.5 border-t border-slate-100 empty:hidden empty:pt-0 empty:border-t-0"
                  >
                    {!c.assignedEoName && isSho && !isMhc && !c.directSendToFir && c.status !== "FIR_REGISTER" && c.workflowState !== "FIR_REGISTER" && (
                      <div className="relative w-full" data-assign-dropdown>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => setAssignDropdownComplaintId((prev) => prev === c.id ? null : c.id)}
                          className="w-full min-h-[44px] h-auto py-2 text-xs font-bold gap-1 bg-[#0b192c] text-white hover:bg-slate-800"
                        >
                          <UserCheck className="w-3.5 h-3.5 text-amber-300" /> Assign EO ▾
                        </Button>
                        {assignDropdownComplaintId === c.id && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={(e) => {
                                e.stopPropagation();
                                setAssignDropdownComplaintId(null);
                              }}
                            />
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-50 w-full bg-white border border-slate-200 rounded-xl shadow-2xl py-1 text-left animate-in fade-in-50">
                              <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between bg-slate-50/70 rounded-t-xl">
                                <span>Select EO / IO</span>
                                <span className="text-slate-400 font-mono text-[9px]">Rank &amp; Name</span>
                              </div>
                              <div className="max-h-52 overflow-y-auto py-0.5 divide-y divide-slate-100">
                                {eoRoster.length === 0 && (
                                  <p role="status" className="px-3 py-2 text-xs text-slate-600">
                                    {eoRosterLoading ? "Loading station officers…" : eoRosterError || "No active EO/IO at this station."}
                                  </p>
                                )}
                                {sortOfficersByRankAndName(eoRoster).map((eo) => {
                                  const label = formatOfficerLabel(eo.rank, eo.name);
                                  const isSelected = c.assignedEoId === eo.id || c.assignedEoName?.toLowerCase().includes(eo.name.toLowerCase());
                                  return (
                                    <button
                                      key={eo.id}
                                      type="button"
                                      disabled={isQuickAssigning}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickAssignEO(c.id, eo);
                                      }}
                                      className={`w-full min-h-[44px] text-left px-3 py-2 text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer ${
                                        isSelected ? "bg-blue-50 text-blue-900 font-bold" : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                      }`}
                                    >
                                      <span className="truncate">{label}</span>
                                      {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    {/* Direct FIR on mobile for SHO */}
                    {isSho && !isMhc && !c.isFirRegistered && (c.directSendToFir || c.status === "FIR_REGISTER" || c.workflowState === "FIR_REGISTER") && (
                      <Button
                        size="sm"
                        onClick={() => handleOpenFirRegisterModal(c)}
                        className="w-full text-xs font-bold gap-1 bg-red-600 hover:bg-red-700 text-white animate-pulse"
                      >
                        <FileText className="w-3.5 h-3.5" /> Register FIR
                      </Button>
                    )}

                    {/* EO Rejection Banner & Correct Button on mobile */}
                    {isEo && (c.workflowState === "CORRECTION_REQUIRED" || c.shoDecision === "REJECT" || c.status === "CORRECTION_REQUIRED") && (
                      <div className="w-full text-left bg-amber-50 border border-amber-300 rounded p-2 text-xs text-amber-900 space-y-1">
                        <div className="font-bold flex items-center gap-1 text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Correction Required</span>
                        </div>
                        <p className="text-[11px] text-amber-950 font-medium bg-white/80 p-1.5 rounded border border-amber-200">
                          <strong>Reason:</strong> {c.rejectionReason || "Report rejected by SHO. Correction required."}
                        </p>
                        <Link href={`/complaints/${c.id}`} className="block">
                          <Button
                            size="sm"
                            className="w-full text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white mt-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Correct &amp; Resubmit
                          </Button>
                        </Link>
                      </div>
                    )}

                    {/* Additional action buttons on mobile - strictly only assigned EO */}
                    {isUserAssignedEo(currentUser, c) && (c.eoOutcome === "Complete" || c.eoOutcome === "FIR Recommend" || c.isRecommendedForFir) && !c.isSentToSho && c.status !== "COMPLETE" && c.workflowState !== "CORRECTION_REQUIRED" && (
                      <Button
                        size="sm"
                        onClick={() => setEoSendToShoModalComplaint(c)}
                        className="w-full text-xs font-bold gap-1 bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <Send className="w-3.5 h-3.5" /> Send to SHO
                      </Button>
                    )}

                    {/* SHO: Approve / Reject buttons on Mobile */}
                    {isSho && !isMhc && !c.isFirRegistered && !c.directSendToFir && c.status !== "FIR_REGISTER" && (
                      c.isSentToSho ||
                      c.status === "COMPLETE" ||
                      c.workflowState === "COMPLETE" ||
                      c.status === "REPORT_SUBMITTED" ||
                      c.status === "RECOMMENDED_FOR_FIR" ||
                      c.workflowState === "SENT_TO_SHO" ||
                      c.workflowState === "FIR_RECOMMENDED" ||
                      c.eoOutcome === "Complete" ||
                      c.eoOutcome === "FIR Recommend" ||
                      Boolean(c.eoRecommendedCategory) ||
                      (c.reports && c.reports.some((r) => r.sentToSho || r.isSentToSho))
                    ) && !c.isFirApprovedBySho && c.workflowState !== "CORRECTION_REQUIRED" && c.status !== "CORRECTION_REQUIRED" && c.shoDecision !== "REJECT" && c.shoDecision !== "APPROVE" && (
                      !c.isReportViewedBySho ? (
                        <Link
                          href={`/complaints/${c.id}?tab=reports`}
                          className="w-full text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white rounded-lg py-1.5 px-3 flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                        >
                          <Eye className="w-3.5 h-3.5 inline" /> View Report
                        </Link>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => setShoApproveModalComplaint(c)}
                            className="flex-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                          >
                            <CheckCircle className="w-3.5 h-3.5 mr-1 inline" /> Approve
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => {
                              setShoRejectModalComplaint(c);
                              setRejectionReason("");
                            }}
                            className="flex-1 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                          >
                            <X className="w-3.5 h-3.5 mr-1 inline" /> Reject
                          </Button>
                        </div>
                      )
                    )}

                    {isSho && !isMhc && (
                      c.isFirApprovedBySho ||
                      c.workflowState === "FIR_REGISTRATION_PENDING" ||
                      c.finalCategory === "FIR Recommend" ||
                      c.status === "FIR Recommend"
                    ) && !c.isFirRegistered && !c.directSendToFir && (
                      <Button
                        size="sm"
                        onClick={() => handleOpenFirRegisterModal(c)}
                        className="w-full text-xs font-bold bg-red-600 hover:bg-red-700 text-white animate-pulse"
                      >
                        <FileText className="w-3.5 h-3.5" /> Register FIR
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {sortedComplaints.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-3 rounded-xl border border-slate-200 bg-slate-50/70 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <span>{t("Rows per page:")}</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    const nextSize = Number(e.target.value);
                    setPageSize(nextSize);
                    setRegisterPage({ key: pageKey, page: 1 });
                    try {
                      localStorage.setItem("cms_complaint_page_size", String(nextSize));
                    } catch {}
                  }}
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
                  {t("Showing")} {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, sortedComplaints.length)} {t("of")} {sortedComplaints.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setRegisterPage({ key: pageKey, page: Math.max(1, page - 1) })}
                  className="min-h-[36px] px-3 text-xs"
                >
                  {t("Previous")}
                </Button>
                <span className="font-medium text-slate-700 whitespace-nowrap">
                  {t("Page")} {page} {t("of")} {pageCount}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={page >= pageCount}
                  onClick={() => setRegisterPage({ key: pageKey, page: Math.min(pageCount, page + 1) })}
                  className="min-h-[36px] px-3 text-xs"
                >
                  {t("Next")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Complaint Detail Inspection Modal / Drawer */}
      {selectedComplaint && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={() => setSelectedComplaint(null)}
          />

          <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col z-10 overflow-hidden animate-in fade-in-0 zoom-in-95">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 bg-[#081225] text-white flex items-center justify-between border-b border-slate-800">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-amber-400">
                    {selectedComplaint.complaintNumber}
                  </span>
                  <PriorityBadge priority={selectedComplaint.priority} />
                </div>
                <h3 className="text-base font-bold text-white">
                  Complaint Case File • {selectedComplaint.policeStation}
                </h3>
              </div>
              <button
                onClick={() => setSelectedComplaint(null)}
                className="p-1 rounded-md text-white hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs sm:text-sm">
              {/* Status and Officer Bar */}
              {/* Status and Officer Bar */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-slate-500 block">Current Status</span>
                  <StatusBadge status={selectedComplaint.status} />
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Assigned Enquiry Officer</span>
                  <p className="font-bold text-slate-900">
                    {selectedComplaint.assignedEoName ? (
                      <span>
                        {selectedComplaint.assignedEoName}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          ({selectedComplaint.assignedEoRank}, UPC: {selectedComplaint.assignedEoPno})
                        </span>
                      </span>
                    ) : (
                      "Not yet assigned"
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 block">Intake Date</span>
                  <p className="font-semibold text-slate-700 font-mono">
                    {formatDate(selectedComplaint.createdAt)}
                  </p>
                </div>
              </div>

              {/* Linked Complaints (Cross / Repeat / Related) */}
              {((selectedComplaint.linkedComplaintsList && selectedComplaint.linkedComplaintsList.length > 0) ||
                selectedComplaint.linkedComplaintNumber) && (
                <div className="p-3.5 bg-indigo-50/60 border border-indigo-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-indigo-200/70 pb-1.5">
                    <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                      <span>Linked Complaints (Cross / Repeat / Related)</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900">
                      {selectedComplaint.linkedComplaintsList?.length || 1} linked
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {(selectedComplaint.linkedComplaintsList && selectedComplaint.linkedComplaintsList.length > 0
                      ? selectedComplaint.linkedComplaintsList
                      : [
                          {
                            complaintId: "",
                            complaintNumber: selectedComplaint.linkedComplaintNumber || "",
                            linkType: selectedComplaint.isCrossComplaint ? "CROSS" : "RELATED",
                            reason: selectedComplaint.linkedComplaintReason || "Cross-referenced complaint",
                          },
                        ]
                    ).map((lnk, idx) => {
                      const targetId =
                        lnk.complaintId ||
                        complaints.find((item) => item.complaintNumber === lnk.complaintNumber)?.id ||
                        "";
                      return (
                        <div
                          key={lnk.complaintId || lnk.complaintNumber || idx}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-indigo-100"
                        >
                          <div className="min-w-0">
                            <span className="font-mono font-bold text-indigo-900">{lnk.complaintNumber}</span>
                            <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                              {lnk.linkType === "DUPLICATE" ? "Repeat / Duplicate" : lnk.linkType || "RELATED"}
                            </span>
                            {lnk.reason && (
                              <div className="text-[11px] text-slate-500 mt-0.5">{lnk.reason}</div>
                            )}
                          </div>
                          {targetId && (
                            <Link
                              href={`/complaints/${targetId}`}
                              className="text-[11px] font-bold text-blue-700 hover:underline shrink-0"
                            >
                              Open →
                            </Link>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Re-open History */}
              {selectedComplaint.reopenHistory && selectedComplaint.reopenHistory.length > 0 && (
                <div className="p-3.5 bg-amber-50/60 border border-amber-200 rounded-xl space-y-2 text-xs">
                  <div className="font-bold text-amber-950 border-b border-amber-200/70 pb-1.5">
                    Re-open History ({selectedComplaint.reopenHistory.length})
                  </div>
                  <div className="space-y-1.5">
                    {selectedComplaint.reopenHistory.map((h) => (
                      <div key={h.id} className="p-2 rounded-lg bg-white border border-amber-100 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-amber-900">{h.acknowledgementNo || "Re-opened"}</span>
                          <span className="text-[10px] text-slate-500">{new Date(h.reopenedAt).toLocaleString("en-IN")}</span>
                        </div>
                        <div className="text-[11px] text-slate-700">Reason: {h.reason}</div>
                        <div className="text-[10px] text-slate-500">
                          By: {h.reopenedBy}
                          {h.supplementaryDocName ? ` · Doc: ${h.supplementaryDocName}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* If assigned, show duty roster and directions box */}
              {selectedComplaint.assignedEoName && (
                <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-blue-200/60 pb-1.5">
                    <span className="font-bold text-blue-950 flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-blue-700" />
                      <span>Enquiry Officer Assignment & Roster Duty Details</span>
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-200/70 text-blue-900">
                      Active Investigation
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-700">
                    <div>
                      <span className="text-slate-500 font-medium">Assigned Officer:</span>{" "}
                      <span className="font-semibold text-slate-900">{selectedComplaint.assignedEoName}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 font-medium">Roster Duty:</span>{" "}
                      <span className="font-semibold text-blue-900">{selectedComplaint.assignedRosterDuty || "Beat Patrolling & Enquiries"}</span>
                    </div>
                    {selectedComplaint.targetResolutionDate && (
                      <div>
                        <span className="text-slate-500 font-medium">Target Completion:</span>{" "}
                        <span className="font-semibold text-slate-900">{formatDate(selectedComplaint.targetResolutionDate)}</span>
                      </div>
                    )}
                  </div>
                  {selectedComplaint.assignedDirections && (
                    <div className="pt-1">
                      <span className="text-slate-500 font-medium block mb-1">Supervisory Directions Transmitted:</span>
                      <div className="p-2 bg-white rounded border border-blue-200 text-slate-800 text-xs">
                        {selectedComplaint.assignedDirections}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Complainant Particulars */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <h4 className="font-bold text-slate-900 uppercase text-xs tracking-wider border-b border-slate-100 pb-1 text-[#0b192c]">
                  1. Complainant Particulars
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500">Full Name:</span>{" "}
                    <span className="font-bold text-slate-900">{selectedComplaint.complainantName}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Father/Spouse:</span>{" "}
                    <span className="font-medium text-slate-800">
                      {selectedComplaint.complainantFatherSpouse || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Contact Mobile:</span>{" "}
                    <span className="font-bold text-slate-900 font-mono">
                      {selectedComplaint.complainantMobile}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500">Gender / Age:</span>{" "}
                    <span className="font-medium text-slate-800">
                      {selectedComplaint.complainantGender} • {selectedComplaint.complainantAge ? `${selectedComplaint.complainantAge} Yrs` : "Age not specified"}
                    </span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Residential Address:</span>{" "}
                    <span className="font-medium text-slate-800">
                      {selectedComplaint.complainantAddress}, {selectedComplaint.complainantCity},{" "}
                      {selectedComplaint.complainantDistrict}
                    </span>
                  </div>
                </div>
              </div>

              {/* Incident Facts */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <h4 className="font-bold text-slate-900 uppercase text-xs tracking-wider border-b border-slate-100 pb-1 text-[#0b192c]">
                  2. Incident Facts & Allegations
                </h4>
                <div className="space-y-1.5 text-xs">
                  <div className="flex items-center gap-4 text-slate-600">
                    <span>
                      <strong>Date of Incident:</strong> {selectedComplaint.incidentDate ? formatDate(selectedComplaint.incidentDate) : "Not specified"}
                    </span>
                    <span>
                      <strong>Location:</strong> {selectedComplaint.incidentPlace}
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200/80 text-slate-800 leading-relaxed font-sans text-xs sm:text-sm">
                    {selectedComplaint.incidentDetails}
                  </div>
                </div>
              </div>

              {/* Attached Evidence Files (If Any) */}
              {selectedComplaint.attachments && selectedComplaint.attachments.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-1">
                    <h4 className="font-bold text-slate-900 uppercase text-xs tracking-wider text-[#0b192c] flex items-center gap-1.5">
                      <Paperclip className="w-3.5 h-3.5 text-blue-600" />
                      <span>Attached Evidence ({selectedComplaint.attachments.length})</span>
                    </h4>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                      Digitally Sealed
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {selectedComplaint.attachments.map((file) => (
                      <div
                        key={file.id}
                        className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {file.category === "video" && <Video className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
                            {file.category === "audio" && <Music className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                            {file.category === "image" && <ImageIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
                            {file.category === "document" && <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                            {file.category === "other" && <Paperclip className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                            <span className="font-semibold text-slate-900 truncate">{file.name}</span>
                          </div>
                          <span className="text-[10px] uppercase font-bold text-slate-500 shrink-0">
                            {file.category}
                          </span>
                        </div>

                        {file.category === "audio" && file.dataUrl && (
                          <audio controls src={file.dataUrl} className="w-full h-7 pt-1" />
                        )}

                        {file.category === "video" && file.dataUrl && (
                          <video controls src={file.dataUrl} className="w-full rounded max-h-36 bg-black" />
                        )}

                        {file.category === "image" && file.dataUrl && (
                          <img
                            src={file.dataUrl}
                            alt={file.name}
                            className="max-h-28 rounded object-contain border border-slate-200"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Accused Suspects */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <h4 className="font-bold text-slate-900 uppercase text-xs tracking-wider border-b border-slate-100 pb-1 text-[#0b192c]">
                  3. Accused / Suspect Information
                </h4>
                {selectedComplaint.accusedList && selectedComplaint.accusedList.length > 0 ? (
                  <div className="space-y-2">
                    {selectedComplaint.accusedList.map((acc, i) => (
                      <div key={i} className="p-2.5 bg-slate-50 rounded-lg text-xs space-y-1 border border-slate-100">
                        <p className="font-bold text-slate-900">{acc.name}</p>
                        {acc.address && <p className="text-slate-600">Address: {acc.address}</p>}
                        {acc.phone && <p className="text-slate-600 font-mono">Contact: {acc.phone}</p>}
                        {acc.relationWithComplainant && (
                          <p className="text-slate-600">Relation: {acc.relationWithComplainant}</p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 italic">No specific suspect named or unknown offender.</p>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Registered by: {selectedComplaint.registeredBy}
              </span>
              <div className="flex items-center gap-2">
                {isSho && !isMhc && isComplaintClosedStatus(selectedComplaint.status) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setReopenComplaint(selectedComplaint)}
                    className="text-xs font-bold gap-1 text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-700" /> Re-open Complaint
                  </Button>
                )}
                <Link href={`/complaints/${selectedComplaint.id}`}>
                  <Button size="sm" variant="primary" className="bg-[#0b192c] text-white hover:bg-slate-800 gap-1 text-xs">
                    <Eye className="w-3.5 h-3.5" /> Open Full Profile
                  </Button>
                </Link>
                {selectedComplaint.assignedEoName && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setReceiptComplaint(selectedComplaint);
                      setShowReceiptModal(true);
                    }}
                    className="text-xs font-semibold gap-1 text-emerald-800 border-emerald-300 bg-emerald-50 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-emerald-700" /> Print Receipt
                  </Button>
                )}
                {isSho && !isMhc && !selectedComplaint.directSendToFir && selectedComplaint.status !== "FIR_REGISTER" && selectedComplaint.workflowState !== "FIR_REGISTER" && (
                  <div className="relative" data-assign-dropdown>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setAssignDropdownComplaintId((prev) => prev === selectedComplaint.id ? null : selectedComplaint.id)}
                      className="text-xs font-bold gap-1 bg-[#0b192c] text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-amber-300" />
                      <span>{selectedComplaint.assignedEoName ? "Reassign EO ▾" : "Assign Enquiry Officer ▾"}</span>
                    </Button>
                    {assignDropdownComplaintId === selectedComplaint.id && (
                      <div className="absolute right-0 bottom-full mb-1.5 z-50 w-72 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-2xl py-1 text-left animate-in fade-in-50">
                        <div className="px-3 py-2 border-b border-slate-100 text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between bg-slate-50/70 rounded-t-xl">
                          <span>Select EO / IO</span>
                          <span className="text-slate-400 font-mono text-[9px]">Rank &amp; Name</span>
                        </div>
                        <div className="max-h-64 overflow-y-auto py-1 divide-y divide-slate-100">
                          {eoRoster.length === 0 && (
                            <p role="status" className="px-3 py-2 text-xs text-slate-600">
                              {eoRosterLoading ? "Loading station officers…" : eoRosterError || "No active EO/IO at this station."}
                            </p>
                          )}
                          {sortOfficersByRankAndName(eoRoster).map((eo) => {
                            const label = formatOfficerLabel(eo.rank, eo.name);
                            const isSelected = selectedComplaint.assignedEoId === eo.id || selectedComplaint.assignedEoName?.toLowerCase().includes(eo.name.toLowerCase());
                            return (
                              <button
                                key={eo.id}
                                type="button"
                                disabled={isQuickAssigning}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleQuickAssignEO(selectedComplaint.id, eo);
                                  setSelectedComplaint((prev) => prev ? { ...prev, assignedEoId: eo.id, assignedEoName: eo.name, assignedEoPno: eo.pno, status: "ENQUIRY_IN_PROGRESS" } : null);
                                }}
                                className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                  isSelected
                                    ? "bg-blue-50 text-blue-900 font-bold"
                                    : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-semibold text-slate-900">{label}</span>
                                  </div>
                                  <div className="flex items-center gap-2 text-[10px] text-slate-500 font-normal">
                                    <span>UPC: {eo.pno}</span>
                                  </div>
                                </div>
                                {isSelected && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <Button size="sm" variant="outline" onClick={() => setSelectedComplaint(null)} className="text-xs">
                  Close
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SHO Assign EO Modal removed: SHO uses instant inline dropdown showing Rank & Name only (no dialogue box) */}

      {/* SHO Approve Modal with 3 Categories */}
      <ShoApproveCategoryModal
        complaint={shoApproveModalComplaint}
        isOpen={Boolean(shoApproveModalComplaint)}
        onClose={() => setShoApproveModalComplaint(null)}
        onSubmit={handleShoApprove}
        isLoading={isApproving}
      />

      {/* SHO Re-Enquiry Modal */}
      {shoReEnquiryModalComplaint && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden">
            <div className="p-4 bg-amber-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-bold text-sm">Order Re-Enquiry by SHO</h3>
              </div>
              <button onClick={() => setShoReEnquiryModalComplaint(null)} className="text-white hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <p><strong>Complaint No:</strong> {shoReEnquiryModalComplaint.complaintNumber}</p>
                <p><strong>Complainant:</strong> {shoReEnquiryModalComplaint.complainantName}</p>
                <p><strong>Enquiry Officer:</strong> {shoReEnquiryModalComplaint.assignedEoName}</p>
                <p className="text-amber-800 font-semibold pt-1">
                  This complaint will be returned to the SAME Enquiry Officer ({shoReEnquiryModalComplaint.assignedEoName}), status will remain &quot;Pending&quot;, and the EO will be notified immediately.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Re-Enquiry Reason &amp; Specific Directions <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  value={reEnquiryReason}
                  onChange={(e) => setReEnquiryReason(e.target.value)}
                  placeholder="Explain why re-enquiry is required (e.g. key witnesses not examined, site plan missing, clarification required)..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShoReEnquiryModalComplaint(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleShoReEnquiry}
                disabled={isSubmittingReEnquiry || !reEnquiryReason.trim()}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold"
              >
                {isSubmittingReEnquiry ? "Submitting..." : "Order Re-Enquiry & Notify EO"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* SHO Reject Report Modal */}
      {shoRejectModalComplaint && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden">
            <div className="p-4 bg-rose-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="font-bold text-sm">Reject Enquiry Report &amp; Return to EO</h3>
              </div>
              <button onClick={() => setShoRejectModalComplaint(null)} className="text-white hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <p><strong>Complaint No:</strong> {shoRejectModalComplaint.complaintNumber}</p>
                <p><strong>Complainant:</strong> {shoRejectModalComplaint.complainantName}</p>
                <p><strong>Assigned EO:</strong> {shoRejectModalComplaint.assignedEoName} (UPC: {shoRejectModalComplaint.assignedEoPno})</p>
                <p className="text-rose-800 font-semibold pt-1">
                  On rejection submission, this complaint will be returned to the same assigned EO ({shoRejectModalComplaint.assignedEoName}) for correction and resubmission.
                  The complaint status will change to <strong>&ldquo;Correction Required&rdquo;</strong>, and the rejection reason will be clearly displayed in the EO account.
                </p>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Rejection Reason &amp; Specific Corrections Required <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={4}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Enter mandatory rejection reason and required corrections (e.g. statements incomplete, site plan missing, clarification required on suspect version)..."
                  className="w-full p-2.5 border border-slate-300 rounded-lg text-xs font-sans text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-rose-500"
                />
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShoRejectModalComplaint(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleShoReject}
                disabled={isSubmittingReject || !rejectionReason.trim()}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer"
              >
                {isSubmittingReject ? "Submitting..." : "Submit Rejection & Return to EO"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* SHO Register FIR Modal: Roznamcha Criminal Case GD Entry */}
      {firRegisterModalComplaint && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in-50">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden">
            <div className="p-4 bg-red-600 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5" />
                <div>
                  <h3 className="font-bold text-sm">Roznamcha GD Auto-Suggestion &amp; Register FIR</h3>
                  <p className="text-[11px] text-red-100">Criminal Case GD auto-suggestion will be sent to Auto-Suggestions &amp; Drafts</p>
                </div>
              </div>
              <button onClick={() => setFirRegisterModalComplaint(null)} className="text-white hover:opacity-80">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <p><strong>Complaint No:</strong> <span className="font-mono text-red-950 font-bold">{firRegisterModalComplaint.complaintNumber}</span></p>
                <p><strong>Complainant:</strong> {firRegisterModalComplaint.complainantName} ({firRegisterModalComplaint.complainantMobile || "N/A"})</p>
                <p><strong>Police Station:</strong> {firRegisterModalComplaint.policeStation}</p>
                <p>
                  <strong>Enquiry/Investigating Officer:</strong>{" "}
                  {firRegisterModalComplaint.assignedEoName ? `${firRegisterModalComplaint.assignedEoName} (${firRegisterModalComplaint.assignedEoRank || "EO"}, UPC: ${firRegisterModalComplaint.assignedEoPno || "HR-04291882"})` : `${currentUser.name} (SHO)`}
                </p>
              </div>

              {/* 1. Case Type dropdown */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  1. Case Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={firCaseTypeInput}
                  onChange={(e) => setFirCaseTypeInput(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 bg-white"
                >
                  <option value="">Select</option>
                  <option value="ADULT">ADULT</option>
                  <option value="JUVENILE & ADULT">JUVENILE & ADULT</option>
                  <option value="ONLY JUVENILE">ONLY JUVENILE</option>
                </select>
                <span className="text-[10px] text-slate-500">Classification of accused/offenders in Roznamcha entry.</span>
              </div>

              {/* 2. Acts & Sections Applicable (mirroring FIR register form) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    2. Acts &amp; Sections Applicable <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-red-600 font-mono">BNS, 2023</span>
                </div>
                <input
                  type="text"
                  value={firSectionsInput}
                  onChange={(e) => setFirSectionsInput(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded-lg text-xs font-mono font-bold"
                  placeholder="e.g. Section 303(2), 115(2), 3(5) BNS, 2023"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <span className="text-[10px] text-slate-500">Quick add:</span>
                  {["Sec 303(2) BNS", "Sec 115(2) BNS", "Sec 351(2) BNS", "Sec 3(5) BNS", "Sec 305 BNS", "Sec 316 BNS"].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setFirSectionsInput((prev) => {
                          if (!prev.trim()) return sec;
                          if (prev.includes(sec)) return prev;
                          return `${prev}, ${sec}`;
                        });
                      }}
                      className="px-2 py-0.5 bg-slate-100 hover:bg-red-50 hover:border-red-300 border border-slate-200 text-[10px] rounded font-mono text-slate-700 cursor-pointer"
                    >
                      + {sec}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-900 leading-relaxed text-[11px]">
                A <strong>Criminal case</strong> GD auto-suggestion will be generated in Roznamcha <strong>Auto-Suggestions &amp; Drafts</strong> with Complaint No., EO/IO details, and these sections. Then the FIR Register Form will open with all details auto-filled.
              </div>
            </div>
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setFirRegisterModalComplaint(null)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleRegisterFirSubmit}
                disabled={isRegisteringFir || !firCaseTypeInput}
                className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
              >
                {isRegisteringFir ? "Creating Suggestion & Opening FIR Form..." : "Create GD Auto-Suggestion & Register FIR"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* EO Send to SHO Modal with 3 Categories */}
      <EoSendingToShoModal
        complaint={eoSendToShoModalComplaint}
        isOpen={Boolean(eoSendToShoModalComplaint)}
        onClose={() => setEoSendToShoModalComplaint(null)}
        onSubmit={handleEoSendToShoSubmit}
        isLoading={isSendingToSho}
      />

      {/* Official Receipt of Registered Complaints Modal */}
      <ComplaintReceiptModal
        complaint={receiptComplaint}
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
      />

      {/* Transfer Complaint Modal */}
      <TransferComplaintModal
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        complaints={complaints}
        onTransferSuccess={() => {
          fetchComplaints();
        }}
        preSelectedComplaintId={modalPreselectedComplaintId}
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
          fetchComplaints();
        }}
      />

      {/* Re-open Closed Complaint Modal + Acknowledgement Slip */}
      {reopenComplaint && (
        <ReopenComplaintModal
          isOpen={Boolean(reopenComplaint)}
          complaint={reopenComplaint}
          currentUser={currentUser}
          onClose={() => setReopenComplaint(null)}
          onReopened={(updated) => {
            setSelectedComplaint(updated);
            void fetchComplaints();
          }}
        />
      )}

      {/* Link & Delink Complaints Modal */}
      <LinkDelinkComplaintsModal
        isOpen={isLinkDelinkModalOpen}
        onClose={() => setIsLinkDelinkModalOpen(false)}
        complaints={complaints}
        onSuccess={() => {
          fetchComplaints();
        }}
        preSelectedComplaintId={modalPreselectedComplaintId}
      />

      {/* Personal Saved Complaint Drafts Modal */}
      {isSavedDraftsModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0b192c] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <h3 className="font-bold text-sm">Saved Drafts ({savedDrafts.length})</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSavedDraftsModalOpen(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close Saved Drafts"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
              {draftsLoading ? (
                <p className="text-xs text-slate-500 text-center py-6">Loading drafts...</p>
              ) : savedDrafts.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">No saved drafts found.</p>
              ) : (
                savedDrafts.map((draft) => (
                  <div
                    key={draft.id}
                    className="p-3 border border-slate-200 rounded-xl bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {draft.subject || draft.title || "Untitled Draft"}
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        {draft.complainantName ? `Complainant: ${draft.complainantName}` : "No complainant name yet"}
                        {draft.policeStation ? ` • ${draft.policeStation}` : ""}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        Saved: {new Date(draft.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/complaints/register?draftId=${encodeURIComponent(draft.id)}`}
                        onClick={() => setIsSavedDraftsModalOpen(false)}
                        className="h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedDraft(draft.id)}
                        className="h-8 px-3 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ComplaintListPage() {
  return (
    <React.Suspense fallback={<LoadingSkeleton count={4} />}>
      <ComplaintListContent />
    </React.Suspense>
  );
}
