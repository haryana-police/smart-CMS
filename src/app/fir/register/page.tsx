"use client";
import { TimeInput24h } from "@/components/ui/time-input-24h";

import { RegistrationService } from "@/services/registrationService";

import { isMhcOrMmRole } from "@/lib/officerRoles";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import React, { useState, useEffect, useRef, Suspense, useMemo, useCallback } from "react";
import Link from "next/link";
import { canRegisterFir } from "@/lib/firIntegrity";
import { nextZeroFirNumber } from "@/lib/zeroFir";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Shield,
  ShieldAlert,
  User,
  MapPin,
  FileText,
  AlertCircle,
  CheckCircle2,
  Printer,
  ArrowRight,
  ArrowLeft,
  Users,
  Building,
  Calendar,
  Phone,
  BookOpen,
  Clock,
  Trash2,
  Edit2,
  Plus,
  Scale,
  Sparkles,
  UserCheck,
  Eye,
  Save,
  PenTool,
  Crosshair,
  Package,
  Activity,
  Layers,
  X,
  RotateCcw,
  Upload,
  Search,
  Check,
  CheckSquare,
  Square,
  ChevronDown,
  RefreshCw,
  Info,
  UploadCloud,
  Database,
  Loader2,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { persistentFirService as firService, firPersistence } from "@/services/persistentFirService";
import { ComplaintService } from "@/services/complaintService";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { ActsService } from "@/services/actsService";
import {
  firAutoFillService,
  ProcessedFIRDocumentRecord,
} from "@/services/firAutoFillService";
import { FIRUploadAutoFillModal } from "@/components/fir/FIRUploadAutoFillModal";
import {
  getUnifiedActsCatalog,
  UnifiedActOption,
  UnifiedSectionOption,
} from "@/lib/cmsActsData";
import {
  ComplaintItem,
  AccusedPerson,
  FIRItem,
  FIRActSectionEntry,
  FIRMajorMinorHeadEntry,
  FIROccurrenceItem,
  FIRAliasEntry,
  FIRIdentificationEntry,
  FIRPropertyItem,
  FIRDepartmentEntry,
  FIRUidbEntry,
  FIRHurtDetails,
  FIRSignatureData,
  getMainComplaintStatus,
} from "@/types";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { getTodayIsoIST, toIsoDateString, parseTimeTo24Hour, parseGdActivityDateTime, formatDate } from "@/lib/utils";
import { getFirTimePeriod } from "@/lib/firOccurrence";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { AutoSuggestField } from "@/components/ui/auto-suggest-field";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import { MOCK_GD_ENTRIES } from "@/lib/mockData";
import { FIRReceiptModal } from "@/components/fir/FIRReceiptModal";

const formatShortGdNumber = (raw?: string | number | null, sequencePerDay?: number | null): string => {
  if (typeof sequencePerDay === "number" && Number.isFinite(sequencePerDay) && sequencePerDay > 0) {
    return String(sequencePerDay).padStart(2, "0");
  }
  const str = String(raw ?? "").trim();
  if (!str) return "";
  const lastSeg = str.split(/[-/]/).pop()?.trim() || str;
  if (/^\d+$/.test(lastSeg)) {
    return String(Number(lastSeg)).padStart(2, "0");
  }
  return lastSeg;
};
import {
  getStatesList,
  getDistrictsForState,
  getPoliceStationsForDistrict,
} from "@/lib/jurisdictionData";

// Sub-dialogs and Inline Form Sections
import { GDLookupDialog, GDLookupResult, isFinalizedSavedGd, isCriminalCaseGd } from "@/components/fir/dialogs/GDLookupDialog";
import { ComplaintLookupDialog } from "@/components/fir/dialogs/ComplaintLookupDialog";
import { ConfirmActionDialog } from "@/components/fir/dialogs/ConfirmActionDialog";
import { InlineOccurrenceSection, ExtendedFIROccurrenceItem } from "@/components/fir/sections/InlineOccurrenceSection";
import { InlineVictimSection, VictimItemData } from "@/components/fir/sections/InlineVictimSection";
import { InlineAccusedSection, ExtendedAccusedPerson } from "@/components/fir/sections/InlineAccusedSection";
import {
  SOURCE_OF_COMPLAINT_OPTIONS,
  DIRECTION_FROM_PS_OPTIONS,
  GENDER_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  RELATION_TYPE_OPTIONS,
  CASTE_CATEGORY_OPTIONS,
  IDENTIFICATION_TYPE_OPTIONS,
  ACTION_TAKEN_OPTIONS,
  PROPERTY_CATEGORIES,
  PROPERTY_TYPES_BY_CATEGORY,
  NATURE_OF_PROPERTY_OPTIONS,
  getDynamicSourceOfComplaint,
  getDynamicDirectionFromPs,
  getDynamicActionTakenOptions,
  getDynamicCasteCategories,
  getDynamicMajorHeads,
} from "@/components/fir/firDropdownConstants";

// Exactly 7 Main Tabs in strict order — Tag FIR is excluded
export type MainTabKey =
  | "act_section"
  | "occurrence"
  | "complainant"
  | "fir_content"
  | "accused"
  | "property";

const TAB_CONFIG: { key: MainTabKey; label: string; icon: any; shortTitle: string }[] = [
  { key: "act_section", label: "1. Act & Section", shortTitle: "Act & Section", icon: Scale },
  { key: "occurrence", label: "2. Occurrence", shortTitle: "Occurrence", icon: MapPin },
  { key: "complainant", label: "3. Complainant & Victim Details", shortTitle: "Complainant & Victim", icon: Users },
  { key: "fir_content", label: "4. FIR Content & Action Taken", shortTitle: "Content & Action", icon: FileText },
  { key: "accused", label: "5. Accused", shortTitle: "Accused", icon: Crosshair },
  { key: "property", label: "6. Property, Hurt Details & Signature", shortTitle: "Property & Signature", icon: Package },
];

const MAJOR_HEADS = [
  "Crime Against Property",
  "Crime Against Body",
  "Crime Against Women",
  "Economic Offences",
  "Cyber Crime",
  "Narcotic Drugs",
  "Public Peace & Order",
  "Special & Local Laws",
  "Traffic & Motor Vehicles",
];

const MINOR_HEADS: Record<string, string[]> = {
  "Crime Against Property": ["Theft", "Burglary", "Robbery", "Dacoity", "Extortion", "Criminal Trespass", "Mischief"],
  "Crime Against Body": ["Murder", "Attempt to Murder", "Culpable Homicide", "Grievous Hurt", "Simple Hurt", "Kidnapping", "Abduction"],
  "Crime Against Women": ["Rape", "Molestation / Outraging Modesty", "Dowry Harassment", "Cruelty by Husband/Relatives", "Stalking"],
  "Economic Offences": ["Cheating", "Criminal Breach of Trust", "Forgery", "Counterfeiting", "Bank Fraud"],
  "Cyber Crime": ["Financial Cyber Fraud", "Identity Theft", "Hacking", "Cyber Stalking", "Obscene Content"],
  "Narcotic Drugs": ["Possession of Commercial Quantity", "Intermediate Quantity", "Small Quantity", "Trafficking"],
  "Public Peace & Order": ["Rioting", "Unlawful Assembly", "Affray", "Obstruction of Public Servant"],
  "Special & Local Laws": ["Arms Act Violation", "Excise Act Violation", "Gambling Act Violation"],
  "Traffic & Motor Vehicles": ["Rash and Negligent Driving", "Fatal Accident", "Hit and Run"],
};

function weekdayForDate(date: string) {
  const parsed = new Date(toIsoDateString(date) + "T00:00:00Z");
  return Number.isNaN(parsed.getTime()) ? "" : new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(parsed);
}

function getNowLocal() {
  const date = getTodayIsoIST();
  try {
    const time = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
    return { date, time };
  } catch {
    const now = new Date();
    return {
      date,
      time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
    };
  }
}

function RegisterFIRForm({ onReset }: { onReset: () => void }) {
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const searchParams = useSearchParams();
  const complaintIdParam = searchParams.get("complaintId");
  const gdNumberParam = searchParams.get("gdNumber");
  const openGdLookupParam = searchParams.get("openGdLookup");

  const isMhc = isMhcOrMmRole(currentUser.role);
  const isSuperior = currentUser ? (currentUser.role === "DSP_SUBDIV" || currentUser.role === "SP_DISTRICT" || currentUser.role === "SUPER_ADMIN") : false;
  const isSho = currentUser ? ((currentUser.role === "SHO" || currentUser.id === "usr_sho_1") && !isMhc) : false;

  const [activeTab, setActiveTab] = useState<MainTabKey>("act_section");
  const [visitedTabs, setVisitedTabs] = useState<MainTabKey[]>([]);

  // Dynamic real-time clock state for maximum allowable limits
  const [currentNow, setCurrentNow] = useState(() => getNowLocal());

  // Periodically refresh currentNow every 15s to ensure dynamic boundary check
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentNow(getNowLocal());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Linked Complaint & Status
  const [linkedComplaint, setLinkedComplaint] = useState<ComplaintItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [registeredFir, setRegisteredFir] = useState<FIRItem | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  // Distinguishes the read-only Preview (IIF-I) from the post-registration receipt.
  const [receiptMode, setReceiptMode] = useState<"preview" | "registered" | null>(null);
  const draftKey = useMemo(() => {
    const owner = JSON.stringify([currentUser?.id, currentUser?.stationName, currentUser?.district]);
    if (complaintIdParam) return `${owner}:complaint_${complaintIdParam}`;
    if (gdNumberParam) return `${owner}:gd_${gdNumberParam}`;
    return `${owner}:general`;
  }, [complaintIdParam, gdNumberParam, currentUser?.id, currentUser?.stationName, currentUser?.district]);
  const draftFinalized = useRef(false);
  const discardDraft = () => {
    draftFinalized.current = true;
    firService.clearFirDraft(draftKey);
  };
  const [isDraftLoaded, setIsDraftLoaded] = useState(false);
  const [draftSaveError, setDraftSaveError] = useState("");
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [draftRestoredNotice, setDraftRestoredNotice] = useState<string | null>(null);
  const [saveDraftFeedback, setSaveDraftFeedback] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Jurisdiction & Header
  const [state, setState] = useState("Haryana");
  const [district, setDistrict] = useState(() => currentUser?.district || "Panipat");
  const [policeStation, setPoliceStation] = useState(() => currentUser?.stationName || "PS City Panipat");
  const { officers: ioRoster, loading: ioRosterLoading, error: ioRosterError } = useFirIoRoster(policeStation, district, isSho);

  // Auto-populate latest local date & time
  const [firDate, setFirDate] = useState(() => getNowLocal().date);
  const [firTime, setFirTime] = useState(() => getNowLocal().time);

  const isNcrMode = searchParams.get("type")?.toUpperCase() === "NCR";
  const fromZeroFirIdParam = searchParams.get("fromZeroFir");
  const [isZeroFirMode, setIsZeroFirMode] = useState<boolean>(
    () => !isNcrMode && !fromZeroFirIdParam && searchParams.get("zeroFir") === "true"
  );
  const [zeroFirTransferType, setZeroFirTransferType] = useState<"INTRA_STATE" | "OUT_OF_STATE">("INTRA_STATE");
  const [zeroFirTargetState, setZeroFirTargetState] = useState("Haryana");
  const [zeroFirTargetDistrict, setZeroFirTargetDistrict] = useState("");
  const [zeroFirTargetPs, setZeroFirTargetPs] = useState("");
  const [zeroFirTargetAddress, setZeroFirTargetAddress] = useState("");
  const [stateStations, setStateStations] = useState<{ districts: string[]; byDistrict: Record<string, string[]> }>({
    districts: [],
    byDistrict: {},
  });

  useEffect(() => {
    if (!isZeroFirMode) return;
    let active = true;
    fetch("/api/fir/zero/stations")
      .then((res) => (res.ok ? res.json() : { districts: [], byDistrict: {} }))
      .then((data) => {
        if (!active) return;
        setStateStations({
          districts: Array.isArray(data?.districts) ? data.districts : [],
          byDistrict: data?.byDistrict && typeof data.byDistrict === "object" ? data.byDistrict : {},
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isZeroFirMode]);

  // Generated FIR/NCR Number for display (Strictly per Police Station and Year)
  const [autoFirNumber, setAutoFirNumber] = useState<{ firNumber: string; firYear: number }>(() => {
    const station = currentUser?.stationName || "PS City Panipat";
    const date = getNowLocal().date;
    if (isNcrMode) return RegistrationService.generateNextNcrNumber(station, date);
    if (!fromZeroFirIdParam && searchParams.get("zeroFir") === "true") {
      const year = Number(date.slice(0, 4)) || new Date().getFullYear();
      return { firNumber: nextZeroFirNumber(firService.getAllFirs(), station, year), firYear: year };
    }
    return firService.generateNextFirNumber(station, date, currentUser?.district || "Panipat");
  });
  const [isManualFirNumber, setIsManualFirNumber] = useState(false);

  // Keep FIR/NCR/Zero FIR number reactive to policeStation, firDate, and Zero FIR toggle unless manually edited
  useEffect(() => {
    if (isManualFirNumber) return;
    if (isNcrMode) {
      setAutoFirNumber(RegistrationService.generateNextNcrNumber(policeStation, firDate));
    } else if (isZeroFirMode) {
      const year = Number((firDate || "").slice(0, 4)) || new Date().getFullYear();
      setAutoFirNumber({ firNumber: nextZeroFirNumber(firService.getAllFirs(), policeStation, year), firYear: year });
    } else {
      setAutoFirNumber(firService.generateNextFirNumber(policeStation, firDate, district));
    }
  }, [policeStation, firDate, district, isNcrMode, isZeroFirMode, isManualFirNumber]);

  // The number is allocated from this station's register, which is hydrated from
  // the server after the first paint and changes whenever another FIR is saved.
  // Recompute on every store publish so the form never shows a stale FIR/0001
  // (once this form itself has been submitted, or the user manually edited the
  // number, keep the current value).
  useEffect(() => {
    if (submitting || registeredFir || isManualFirNumber) return;
    const syncNumber = () => {
      const next = isNcrMode
        ? RegistrationService.generateNextNcrNumber(policeStation, firDate)
        : firService.generateNextFirNumber(policeStation, firDate, district);
      setAutoFirNumber((prev) =>
        prev.firNumber === next.firNumber && prev.firYear === next.firYear ? prev : next
      );
    };
    return firService.subscribe(syncNumber);
  }, [policeStation, firDate, district, isNcrMode, submitting, registeredFir, isManualFirNumber]);

  // Auto-populate latest date and time on initial mount
  useEffect(() => {
    const latest = getNowLocal();
    setFirDate(latest.date);
    setFirTime(latest.time);
  }, []);

  // The auto number can only be as fresh as this browser's copy of the station
  // register. Pull it again when the form opens, so FIRs uploaded after sign-in
  // are counted and the officer is not handed a number the station already used.
  useEffect(() => {
    firPersistence.refresh().catch(() => {});
  }, []);

  const maxAllowedFirDate = currentNow.date;
  const maxAllowedFirTime = firDate >= maxAllowedFirDate ? currentNow.time : undefined;

  const handleFirDateChange = (newDate: string) => {
    const now = getNowLocal();
    let clampedDate = newDate;
    if (clampedDate && clampedDate > now.date) {
      clampedDate = now.date;
    }
    setFirDate(clampedDate);

    // If date is today, clamp time if it exceeds current time
    if (clampedDate >= now.date && firTime > now.time) {
      setFirTime(now.time);
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.firDate;
      return next;
    });
  };

  const handleFirTimeChange = (newTime: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    let clampedTime = newTime;
    if (firDate >= now.date && clampedTime > now.time) {
      clampedTime = now.time;
      if (targetEl) targetEl.value = clampedTime;
    }
    setFirTime(clampedTime);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.firTime;
      return next;
    });
  };

  // Cascading Jurisdiction Lists and Handlers
  const availableStates = useMemo(() => getStatesList(), []);
  const availableDistricts = useMemo(() => getDistrictsForState(state), [state]);
  const availablePoliceStations = useMemo(
    () => getPoliceStationsForDistrict(state, district),
    [state, district]
  );

  const handleStateChange = (newState: string) => {
    setState(newState);
    const districts = getDistrictsForState(newState);
    const nextDistrict = districts.includes(district) ? district : (districts[0] || "");
    setDistrict(nextDistrict);
    const pss = getPoliceStationsForDistrict(newState, nextDistrict);
    const nextPs = pss.includes(policeStation) ? policeStation : (pss[0] || "");
    setPoliceStation(nextPs);
  };

  const handleDistrictChange = (newDistrict: string) => {
    setDistrict(newDistrict);
    const pss = getPoliceStationsForDistrict(state, newDistrict);
    const nextPs = pss.includes(policeStation) ? policeStation : (pss[0] || "");
    setPoliceStation(nextPs);
  };

  const handlePoliceStationChange = (newPs: string) => {
    setPoliceStation(newPs);
  };

  // Dialog Visibility & Edit States
  const [showGDLookupDialog, setShowGDLookupDialog] = useState(false);
  const [showComplaintLookupDialog, setShowComplaintLookupDialog] = useState(false);
  const [complaintDate, setComplaintDate] = useState("");
  const [showViewComplaintModal, setShowViewComplaintModal] = useState(false);
  const [viewComplaintData, setViewComplaintData] = useState<ComplaintItem | null>(null);
  const [loadingViewComplaint, setLoadingViewComplaint] = useState(false);
  const [viewComplaintError, setViewComplaintError] = useState<string | null>(null);

  const handleOpenViewComplaint = async () => {
    const trimmedNo = complaintNumber.trim();
    if (!linkedComplaint && !trimmedNo) return;

    setViewComplaintError(null);
    if (
      linkedComplaint &&
      (!trimmedNo || linkedComplaint.complaintNumber?.toLowerCase() === trimmedNo.toLowerCase())
    ) {
      window.open(`/complaints/${encodeURIComponent(linkedComplaint.id)}`, "_blank", "noopener,noreferrer");
      return;
    }

    setViewComplaintData(null);
    setLoadingViewComplaint(true);
    try {
      const list = await ComplaintService.getComplaints();
      const match = (Array.isArray(list) ? list : []).find(
        (c) => c.complaintNumber?.trim().toLowerCase() === trimmedNo.toLowerCase()
      );
      if (match) {
        window.open(`/complaints/${encodeURIComponent(match.id)}`, "_blank", "noopener,noreferrer");
      } else {
        setViewComplaintError(`No complaint found matching "${trimmedNo}".`);
        setShowViewComplaintModal(true);
      }
    } catch (err) {
      console.error("Failed to load complaint overview:", err);
      setViewComplaintError("Failed to load complaint details. Please try again.");
    } finally {
      setLoadingViewComplaint(false);
    }
  };
  const [showUploadAutoFillModal, setShowUploadAutoFillModal] = useState(false);
  const [hasProcessedDocument, setHasProcessedDocument] = useState(false);

  useEffect(() => {
    const checkDocument = () => {
      if (autoFirNumber?.firNumber) {
        const rec = firAutoFillService.getByFirNumber(autoFirNumber.firNumber);
        setHasProcessedDocument(!!rec);
      }
    };
    checkDocument();
    window.addEventListener("cms-fir-autofill-updated", checkDocument);
    return () => window.removeEventListener("cms-fir-autofill-updated", checkDocument);
  }, [autoFirNumber?.firNumber]);

  // Occurrence Inline Handlers
  const handleAddOccurrence = (item: ExtendedFIROccurrenceItem) => {
    setOccurrencesList((prev) => [...prev, item]);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.occurrence;
      return next;
    });
  };
  const handleUpdateOccurrence = (item: ExtendedFIROccurrenceItem) => {
    setOccurrencesList((prev) => prev.map((it) => (it.id === item.id ? item : it)));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.occurrence;
      return next;
    });
  };
  const handleDeleteOccurrence = (id: string) => {
    setOccurrencesList((prev) => prev.filter((it) => it.id !== id));
  };

  // Victim Inline Handlers
  const handleAddVictim = (item: VictimItemData) => {
    setVictimsList((prev) => [...prev, item]);
  };
  const handleUpdateVictim = (item: VictimItemData) => {
    setVictimsList((prev) => prev.map((it) => (it.id === item.id ? item : it)));
  };
  const handleDeleteVictim = (id: string) => {
    setVictimsList((prev) => prev.filter((it) => it.id !== id));
  };

  // Accused Inline Handlers
  const handleAddAccused = (item: ExtendedAccusedPerson) => {
    setAccusedList((prev) => [...prev, item]);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.accused;
      return next;
    });
  };
  const handleUpdateAccused = (item: ExtendedAccusedPerson) => {
    setAccusedList((prev) => prev.map((it) => (it.id === item.id ? item : it)));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.accused;
      return next;
    });
  };
  const handleDeleteAccused = (id: string) => {
    setAccusedList((prev) => prev.filter((it) => it.id !== id));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.accused;
      return next;
    });
  };

  // Common Action Confirmation Modal
  const [confirmConfig, setConfirmConfig] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: "danger" | "warning" | "primary";
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    description: "",
    onConfirm: () => {},
  });

  // TAB 1: Act & Section
  const [gdEntryNumber, setGdEntryNumber] = useState("");
  const [caseType, setCaseType] = useState<string>("");
  const [gdDate, setGdDate] = useState("");
  const [gdTime, setGdTime] = useState("");

  const maxAllowedGdTime = gdDate && gdDate >= currentNow.date ? currentNow.time : undefined;

  const handleGdDateChange = (newDate: string) => {
    const now = getNowLocal();
    let clampedDate = newDate;
    if (clampedDate && clampedDate > now.date) {
      clampedDate = now.date;
    }
    setGdDate(clampedDate);
    if (clampedDate && clampedDate >= now.date && gdTime > now.time) {
      setGdTime(now.time);
    }
  };

  const handleGdTimeChange = (newTime: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    let clampedTime = newTime;
    if (gdDate && gdDate >= now.date && clampedTime > now.time) {
      clampedTime = now.time;
      if (targetEl) targetEl.value = clampedTime;
    }
    setGdTime(clampedTime);
  };

  const [sourceOfComplaint, setSourceOfComplaint] = useState("");
  const [complaintNumber, setComplaintNumber] = useState("");
  const [isHeinousCrime, setIsHeinousCrime] = useState(false);
  const [isSensitiveFIR, setIsSensitiveFIR] = useState(false);
  const [originalDateTime, setOriginalDateTime] = useState("");

  // Zero FIR Transferred-In States
  const [isZeroFirTransferIn, setIsZeroFirTransferIn] = useState(false);
  const [originalZeroFirNumber, setOriginalZeroFirNumber] = useState("");
  const [originalZeroFirPs, setOriginalZeroFirPs] = useState("");
  const [originalZeroFirDistrict, setOriginalZeroFirDistrict] = useState("");
  const [originalZeroFirDate, setOriginalZeroFirDate] = useState("");

  const handleOriginalDateTimeChange = (newVal: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    const maxVal = `${now.date}T${now.time}`;
    let clamped = newVal;
    if (clamped && clamped > maxVal) {
      clamped = maxVal;
      if (targetEl) targetEl.value = clamped;
    }
    setOriginalDateTime(clamped);
    if (errors.originalDateTime || (!clamped && errors.actRemarks)) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.originalDateTime;
        if (!clamped) delete next.actRemarks;
        return next;
      });
    }
  };

  const [actRemarks, setActRemarks] = useState("");
  const [typeOfInfo, setTypeOfInfo] = useState<"WRITTEN" | "ORAL">("WRITTEN");

  // Act & Section list
  const [unifiedActs, setUnifiedActs] = useState<UnifiedActOption[]>(() => {
    return getUnifiedActsCatalog(ActsService.getAllActs());
  });
  const [selectedActId, setSelectedActId] = useState<string>("");
  const [currentAct, setCurrentAct] = useState("");
  const [actSearchQuery, setActSearchQuery] = useState("");
  const [isActDropdownOpen, setIsActDropdownOpen] = useState(false);
  const actDropdownRef = useRef<HTMLDivElement | null>(null);
  const actSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [sectionSearchQuery, setSectionSearchQuery] = useState("");
  const [currentSection, setCurrentSection] = useState("");
  const [isSectionDropdownOpen, setIsSectionDropdownOpen] = useState(false);
  const sectionDropdownRef = useRef<HTMLDivElement | null>(null);
  const formBodyRef = useRef<HTMLFormElement | null>(null);
  const mobileTabBarRef = useRef<HTMLDivElement | null>(null);
  const desktopTabBarRef = useRef<HTMLDivElement | null>(null);
  const [actsAndSectionsList, setActsAndSectionsList] = useState<FIRActSectionEntry[]>([]);

  // Major / Minor Head list
  const [currentMajorHead, setCurrentMajorHead] = useState("");
  const [currentMinorHead, setCurrentMinorHead] = useState("");
  const [majorMinorHeadsList, setMajorMinorHeadsList] = useState<FIRMajorMinorHeadEntry[]>([]);

  // Dynamic Options from DropdownManagerService
  const [sourceOfComplaintList, setSourceOfComplaintList] = useState<string[]>(getDynamicSourceOfComplaint);
  const [actionTakenList, setActionTakenList] = useState<string[]>(getDynamicActionTakenOptions);
  const [casteCategoryList, setCasteCategoryList] = useState<string[]>(getDynamicCasteCategories);
  const [majorHeadsOptions, setMajorHeadsOptions] = useState<string[]>(() => getDynamicMajorHeads(MAJOR_HEADS));

  useEffect(() => {
    const refreshDropdowns = () => {
      setSourceOfComplaintList(getDynamicSourceOfComplaint());
      setActionTakenList(getDynamicActionTakenOptions());
      setCasteCategoryList(getDynamicCasteCategories());
      setMajorHeadsOptions(getDynamicMajorHeads(MAJOR_HEADS));
    };
    window.addEventListener("cms-dropdowns-updated", refreshDropdowns);
    return () => window.removeEventListener("cms-dropdowns-updated", refreshDropdowns);
  }, []);

  // Track fields that were auto-filled to highlight them distinctly in green
  const [autoFilledFields, setAutoFilledFields] = useState<Record<string, boolean>>({});
  const isComplaintNumberLocked = Boolean(
    complaintNumber.trim() && (autoFilledFields.complaintNumber || linkedComplaint)
  );

  const getFieldHighlightClass = (fieldName: string) => {
    if (
      errors[fieldName] ||
      (fieldName === "firContentText" && errors.fir_content) ||
      (fieldName === "complainantFirstName" && errors.complainant)
    ) {
      return "mandatory-glow-error";
    }
    if (autoFilledFields[fieldName]) {
      return "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100 transition-all";
    }
    return "";
  };

  // TAB 2: Occurrence
  const [occurrencesList, setOccurrencesList] = useState<ExtendedFIROccurrenceItem[]>([]);


  // TAB 3: Complainant (3 Subtabs)
  // 3.1 Personal
  const [complainantUid, setComplainantUid] = useState("");
  const [complainantFirstName, setComplainantFirstName] = useState("");
  const [complainantMiddleName, setComplainantMiddleName] = useState("");
  const [complainantLastName, setComplainantLastName] = useState("");
  const [complainantAliases, setComplainantAliases] = useState<FIRAliasEntry[]>([]);
  const [tempAlias, setTempAlias] = useState("");
  const [complainantGender, setComplainantGender] = useState<string>("");
  const [complainantMaritalStatus, setComplainantMaritalStatus] = useState<string>("");
  const [complainantCategory, setComplainantCategory] = useState<string>("GENERAL");
  const [complainantMobile, setComplainantMobile] = useState("");
  const [complainantLandline, setComplainantLandline] = useState("");
  const [complainantEmail, setComplainantEmail] = useState("");
  const [complainantRelationType, setComplainantRelationType] = useState<string>("Father");
  const [complainantRelativeName, setComplainantRelativeName] = useState("");
  const [complainantRelativeAlias, setComplainantRelativeAlias] = useState("");
  const [complainantSameAsVictim, setComplainantSameAsVictim] = useState(false);
  const [victimAutofillData, setVictimAutofillData] = useState<any>(null);
  const [victimAutofillTrigger, setVictimAutofillTrigger] = useState<number>(0);
  const [complainantDob, setComplainantDob] = useState("");
  const [complainantYearOfBirth, setComplainantYearOfBirth] = useState("");
  const [complainantAge, setComplainantAge] = useState<string>("");
  const [complainantAgeMonths, setComplainantAgeMonths] = useState<string>("");
  const [complainantAgeRange, setComplainantAgeRange] = useState<string>("Not Specified");

  const YEAR_OPTIONS = useMemo(() => {
    const current = new Date().getFullYear();
    return Array.from({ length: 110 }, (_, i) => current - i);
  }, []);

  // 3.2 Address
  const [permHouseNo, setPermHouseNo] = useState("");
  const [permStreet, setPermStreet] = useState("");
  const [permColony, setPermColony] = useState("");
  const [permCity, setPermCity] = useState("Panipat");
  const [permTehsil, setPermTehsil] = useState("Panipat");
  const [permCountry, setPermCountry] = useState("India");
  const [permState, setPermState] = useState("Haryana");
  const [permDistrict, setPermDistrict] = useState("Panipat");
  const [permPs, setPermPs] = useState("PS City Panipat");
  const [permPincode, setPermPincode] = useState("");
  const [presentSameAsPerm, setPresentSameAsPerm] = useState(true);
  const [presHouseNo, setPresHouseNo] = useState("");
  const [presStreet, setPresStreet] = useState("");
  const [presColony, setPresColony] = useState("");
  const [presCity, setPresCity] = useState("Panipat");
  const [presTehsil, setPresTehsil] = useState("Panipat");
  const [presPs, setPresPs] = useState("PS City Panipat");
  const [presDistrict, setPresDistrict] = useState("Panipat");
  const [presState, setPresState] = useState("Haryana");
  const [presPincode, setPresPincode] = useState("");
  const [presAddressFull, setPresAddressFull] = useState("");

  // 3.3 Other Info
  const [complainantOccupation, setComplainantOccupation] = useState("Private Service");
  const [complainantNationality, setComplainantNationality] = useState("Indian");
  const [passportNumber, setPassportNumber] = useState("");
  const [passportIssueDate, setPassportIssueDate] = useState("");
  const [passportIssuePlace, setPassportIssuePlace] = useState("");
  const [identificationsList, setIdentificationsList] = useState<FIRIdentificationEntry[]>([]);
  const [tempIdType, setTempIdType] = useState<string>("Aadhar Card");
  const [tempIdNumber, setTempIdNumber] = useState("");

  // TAB 4: FIR Content (No voice buttons, 10,000 char counter)
  const [firContentText, setFirContentText] = useState("");
  const [briefFacts, setBriefFacts] = useState("");

  // Pre-fill Regular FIR form when converting a received Zero FIR (?fromZeroFir=<id>)
  const zeroFirHydratedRef = useRef(false);
  useEffect(() => {
    if (!fromZeroFirIdParam || zeroFirHydratedRef.current) return;
    const source = firService.getAllFirs().find((f) => f.id === fromZeroFirIdParam);
    if (!source) return;
    zeroFirHydratedRef.current = true;
    setIsZeroFirMode(false);
    setIsZeroFirTransferIn(true);
    setSourceOfComplaint("Zero FIR Transfer In (u/s 173(1) BNSS)");
    setOriginalZeroFirNumber(source.firNumber || "");
    setOriginalZeroFirPs(source.zeroFirSourcePs || source.policeStation || "");
    setOriginalZeroFirDistrict(source.zeroFirSourceDistrict || source.district || "");
    setOriginalZeroFirDate(source.firDate || "");
    if (Array.isArray(source.actsAndSectionsList) && source.actsAndSectionsList.length) {
      setActsAndSectionsList(source.actsAndSectionsList);
    }
    if (Array.isArray(source.occurrencesList) && source.occurrencesList.length) {
      setOccurrencesList(source.occurrencesList as ExtendedFIROccurrenceItem[]);
    }
    if (source.firContentText || source.incidentDetails) {
      setFirContentText(source.firContentText || source.incidentDetails || "");
    }
    if (source.briefFacts) {
      setBriefFacts(source.briefFacts);
    }
  }, [fromZeroFirIdParam]);
  const [reasonsForDelay, setReasonsForDelay] = useState("");
  const [uploadedContentFiles, setUploadedContentFiles] = useState<string[]>([]);

  // TAB 5: Action Taken
  const [isSecretFir, setIsSecretFir] = useState(false);
  const [actionType, setActionType] = useState<string>("");
  const [assignedIoId, setAssignedIoId] = useState("");
  const [refusedReason, setRefusedReason] = useState("");
  const [transferredPs, setTransferredPs] = useState("");
  const [transferredDistrict, setTransferredDistrict] = useState("");
  const [assignedDirections, setAssignedDirections] = useState("");
  const [departmentList, setDepartmentList] = useState<FIRDepartmentEntry[]>([]);
  const [tempDeptName, setTempDeptName] = useState("");
  const [tempDeptEmail, setTempDeptEmail] = useState("");
  const [inquestReportNo, setInquestReportNo] = useState("");
  const [courtDispatchDateTime, setCourtDispatchDateTime] = useState(() => {
    const now = getNowLocal();
    return `${now.date}T${now.time}`;
  });
  const [roacConfirmed, setRoacConfirmed] = useState(true);
  const [freeCopyGiven, setFreeCopyGiven] = useState(true);

  // TAB 6: Victim Information
  const [victimsList, setVictimsList] = useState<any[]>([]);

  // TAB 7: Accused
  const [isAccusedKnown, setIsAccusedKnown] = useState(true);
  const [accusedMoreThan, setAccusedMoreThan] = useState("");
  const [accusedList, setAccusedList] = useState<ExtendedAccusedPerson[]>([]);

  // TAB 8: Property of Interest & Hurt Case Details
  const [propertiesList, setPropertiesList] = useState<FIRPropertyItem[]>([]);
  const [showAddPropertyForm, setShowAddPropertyForm] = useState(false);
  const [tempPropCategory, setTempPropCategory] = useState<string>(PROPERTY_CATEGORIES[0]);
  const [tempPropType, setTempPropType] = useState<string>(PROPERTY_TYPES_BY_CATEGORY[PROPERTY_CATEGORIES[0]][0]);
  const [tempPropNature, setTempPropNature] = useState<string>(NATURE_OF_PROPERTY_OPTIONS[0]);
  const [tempPropDescription, setTempPropDescription] = useState("");
  const [tempPropValue, setTempPropValue] = useState("");

  // Hurt Case Details (Merged in Tab 8)
  const [countDeceased, setCountDeceased] = useState("0");
  const [countSeriouslyHurt, setCountSeriouslyHurt] = useState("0");
  const [countSimpleHurt, setCountSimpleHurt] = useState("0");
  const [countNonInjured, setCountNonInjured] = useState("0");
  const [injuryDescription, setInjuryDescription] = useState("");
  const [weaponUsed, setWeaponUsed] = useState("Physical assault / Blunt");
  const [videoFootageAvailable, setVideoFootageAvailable] = useState(false);
  const [uploadedMedicalDocs, setUploadedMedicalDocs] = useState<string[]>([]);

  // TAB 9: Signature
  const [signatureCanvasDrawn, setSignatureCanvasDrawn] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hardwareOfflineNotice, setHardwareOfflineNotice] = useState(false);
  const [officerName, setOfficerName] = useState(() => currentUser?.name || "");
  const [officerRank, setOfficerRank] = useState(() => currentUser?.rankDisplay || currentUser?.roleDisplay || "");
  const [officerNumber, setOfficerNumber] = useState(() => currentUser?.pno || "");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const complainantSigInputRef = useRef<HTMLInputElement | null>(null);
  const officerSigInputRef = useRef<HTMLInputElement | null>(null);
  const [complainantSigDataUrl, setComplainantSigDataUrl] = useState<string>("");
  const [complainantSigError, setComplainantSigError] = useState<string>("");
  const [officerSigDataUrl, setOfficerSigDataUrl] = useState<string>("");
  const [officerSigError, setOfficerSigError] = useState<string>("");

  useEffect(() => {
    if (currentUser) {
      setOfficerName(currentUser.name || "");
      setOfficerRank(currentUser.rankDisplay || currentUser.roleDisplay || "");
      setOfficerNumber(currentUser.pno || "");
    }
  }, [currentUser]);

  // Dropdown click outside listener
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (sectionDropdownRef.current && !sectionDropdownRef.current.contains(event.target as Node)) {
        setIsSectionDropdownOpen(false);
      }
      if (actDropdownRef.current && !actDropdownRef.current.contains(event.target as Node)) {
        setIsActDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Update dependent Property Types when category changes
  useEffect(() => {
    const types = PROPERTY_TYPES_BY_CATEGORY[tempPropCategory] || [];
    if (types.length > 0) {
      setTempPropType(types[0]);
    } else {
      setTempPropType("");
    }
  }, [tempPropCategory]);

  // Comprehensive helper to populate FIR form from a linked Complaint
  const applyComplaintToFir = useCallback((c: any, preserveSections = false) => {
    if (!c) return;
    setLinkedComplaint(c);
    setComplaintNumber(c.complaintNumber);
    const rawSource = String(c.sourceOfComplaint || c.intakeMode || c.sourceOffice || "").trim();
    if (rawSource) {
      const matched = sourceOfComplaintList.find(
        (opt) => opt.trim().toLowerCase() === rawSource.toLowerCase()
      );
      setSourceOfComplaint(matched || rawSource);
    } else {
      setSourceOfComplaint((prev) => prev || "");
    }

    const names = (c.complainantName || "").trim().split(/\s+/);
    setComplainantFirstName(names[0] || "");
    setComplainantLastName(names.slice(1).join(" ") || "");
    setComplainantRelativeName(c.complainantFatherSpouse || c.complainantRelativeName || "");
    const rawGender = String(c.complainantGender || "").trim();
    const matchedGender = GENDER_OPTIONS.find((opt) => opt.toLowerCase() === rawGender.toLowerCase())
      || (rawGender.toUpperCase() === "THIRD_GENDER" ? GENDER_OPTIONS.find((opt) => /transgender/i.test(opt)) : undefined)
      || "";
    setComplainantGender(matchedGender);
    if (c.complainantAge) setComplainantAge(String(c.complainantAge));
    setComplainantMobile(c.complainantMobile || "");
    setPermHouseNo(c.complainantAddress || "");
    setPermCity(c.complainantCity || "Panipat");
    setPermDistrict(c.complainantDistrict || "Panipat");
    const noticeDocs = Array.isArray(c.documents)
      ? c.documents.filter((d: any) => d?.fileCategory === "NOTICE" || /notice/i.test(d?.fileName || ""))
      : [];
    const enquiryNotesList = Array.isArray(c.enquiryNotes) ? c.enquiryNotes : [];
    const carryForwardLines: string[] = [];
    if (noticeDocs.length > 0) {
      carryForwardLines.push(
        `Issued Notices (${noticeDocs.length}): ${noticeDocs.map((d: any) => d.fileName).join(", ")}`
      );
    }
    if (enquiryNotesList.length > 0) {
      const latestNote = enquiryNotesList[enquiryNotesList.length - 1];
      if (latestNote?.content) {
        carryForwardLines.push(`Latest Enquiry Note: ${latestNote.content}`);
      }
    }
    const baseIncident = c.incidentDetails || "";
    const enrichedIncident =
      carryForwardLines.length > 0
        ? `${baseIncident}${baseIncident ? "\n\n" : ""}[Synced from Complaint ${c.complaintNumber || ""}]\n${carryForwardLines.join("\n")}`
        : baseIncident;
    setFirContentText(enrichedIncident);
    setBriefFacts(baseIncident.slice(0, 300) || "");
    if ((c as any).gdEntryNumber && isFinalizedSavedGd((c as any).gdEntryNumber)) {
      setGdEntryNumber(formatShortGdNumber((c as any).gdEntryNumber));
    }
    if (c.assignedEoId && isSho) setAssignedIoId(c.assignedEoId);

    // Legal analysis prefill (only if not preserving already found sections)
    if (!preserveSections) {
      if (c.legalAnalysis?.suggestedSections && c.legalAnalysis.suggestedSections.length > 0) {
        // STRICT FILTER: Keep ONLY substantive penal offenses (PRIMARY_OFFENCE / CORROBORATING_OFFENCE)
        // EXCLUDE procedural provisions (PROCEDURAL_MANDATE, EVIDENTIARY_RULE) and procedural acts (BNSS, BSA)
        const substantiveSections = c.legalAnalysis.suggestedSections.filter((s: any) => {
          const recType = s.recommendationType || "";
          const act = (s.actShortName || s.actTitle || "").toUpperCase();
          if (recType === "PROCEDURAL_MANDATE" || recType === "EVIDENTIARY_RULE") return false;
          if (act.includes("BNSS") || act.includes("NAGARIK SURAKSHA") || act.includes("BSA") || act.includes("SAKSHYA")) return false;
          return true;
        });

        if (substantiveSections.length > 0) {
          const acts: FIRActSectionEntry[] = substantiveSections.map((s: any, idx: number) => {
            let actName = s.actTitle || s.actShortName || "Bharatiya Nyaya Sanhita, 2023 (BNS)";
            if (actName.toUpperCase().includes("BNS")) actName = "BHARATIYA NYAYA SANHITA, 2023";
            const rawSec = (s.sectionNumber || "").replace(/^Sec(tion)?\.?\s*/i, "").trim();
            return {
              id: `act-pre-${idx}`,
              srNo: idx + 1,
              act: actName,
              sections: rawSec,
            };
          });
          setActsAndSectionsList(acts);
        } else if (c.firSections) {
          const cleanSections = c.firSections
            .replace(/BNSS\s*\d+(\(\d+\))?/gi, "")
            .replace(/^Sec(tion)?\.?\s*/i, "")
            .split(/[,;]/)
            .map((s: string) => s.trim().replace(/^Sec(tion)?\.?\s*/i, ""))
            .filter(Boolean);
          const sectionsList = cleanSections.length ? cleanSections : ["351(3)", "331(4)", "191(2)", "352", "3(5)"];
          setActsAndSectionsList(sectionsList.map((sec: string, idx: number) => ({
            id: `act-${idx + 1}`,
            srNo: idx + 1,
            act: "BHARATIYA NYAYA SANHITA, 2023",
            sections: sec,
          })));
        } else {
          const defaultSections = ["351(3)", "331(4)", "191(2)", "352", "3(5)"];
          setActsAndSectionsList(defaultSections.map((sec, idx) => ({
            id: `act-${idx + 1}`,
            srNo: idx + 1,
            act: "BHARATIYA NYAYA SANHITA, 2023",
            sections: sec,
          })));
        }
      } else if (c.firSections) {
        const cleanSections = c.firSections
          .replace(/BNSS\s*\d+(\(\d+\))?/gi, "")
          .replace(/^Sec(tion)?\.?\s*/i, "")
          .split(/[,;]/)
          .map((s: string) => s.trim().replace(/^Sec(tion)?\.?\s*/i, ""))
          .filter(Boolean);
        const sectionsList = cleanSections.length ? cleanSections : ["351(3)", "331(4)", "191(2)", "352", "3(5)"];
        setActsAndSectionsList(sectionsList.map((sec: string, idx: number) => ({
          id: `act-${idx + 1}`,
          srNo: idx + 1,
          act: "BHARATIYA NYAYA SANHITA, 2023",
          sections: sec,
        })));
      } else {
        const defaultSections = ["351(3)", "331(4)", "191(2)", "352", "3(5)"];
        setActsAndSectionsList(defaultSections.map((sec, idx) => ({
          id: `act-${idx + 1}`,
          srNo: idx + 1,
          act: "BHARATIYA NYAYA SANHITA, 2023",
          sections: sec,
        })));
      }
    }

    // Occurrence prefill
    setOccurrencesList([
      {
        id: "occ-1",
        srNo: 1,
        day: weekdayForDate(c.incidentDate || getTodayIsoIST()),
        dateFrom: c.incidentDate || getTodayIsoIST(),
        dateTo: c.incidentDate || getTodayIsoIST(),
        timeFrom: c.incidentTime || "10:00",
        timeTo: "12:00",
        timePeriod: getFirTimePeriod(c.incidentTime || "10:00"),
        infoReceivedDate: getTodayIsoIST(),
        infoReceivedTime: new Date().toTimeString().slice(0, 5),
        directionFromPs: "",
        distanceKm: "",
        area: c.incidentPlace || "Commercial Area",
        city: c.complainantCity || "Panipat",
        beatNo: "",
        isKnownDate: true,
        isForestPlace: false,
      },
    ]);

    // Accused details mapping
    const rawAccused: any[] = Array.isArray(c.accusedList) && c.accusedList.length > 0
      ? c.accusedList
      : c.accusedName
      ? [{ name: c.accusedName, address: c.accusedAddress, phone: c.accusedPhone, alias: c.accusedAlias }]
      : [];

    if (rawAccused.length > 0) {
      const mappedAccused: ExtendedAccusedPerson[] = rawAccused.map((acc: any, index: number) => {
        const accName = (acc.name || "").trim();
        const nameParts = accName ? accName.split(/\s+/) : [];
        const isKnownAccused =
          c.isAccusedKnown !== false &&
          accName !== "Unknown Accused" &&
          accName !== "Accused is not known" &&
          acc.isKnown !== false;

        return {
          id: acc.id || `accused-cmp-${index + 1}-${Date.now()}`,
          name: accName || "Unknown Accused",
          firstName: nameParts[0] || "",
          middleName: nameParts.length > 2 ? nameParts.slice(1, -1).join(" ") : "",
          lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : "",
          alias: acc.alias || "",
          aliases: acc.alias ? [{ id: `alias-${index}`, aliasName: acc.alias }] : [],
          fatherName: acc.fatherName || acc.relativeName || (acc.alias && (acc.alias.includes("पुत्र") || acc.alias.includes("पत्नी") || acc.alias.includes("पुत्री")) ? acc.alias : ""),
          relativeName: acc.relativeName || acc.fatherName || "",
          relationType: acc.relationType || acc.relationWithComplainant || "Father",
          relationWithComplainant: acc.relationWithComplainant || "",
          gender: acc.gender || "Male",
          age: acc.age || "",
          mobile: acc.phone || acc.mobile || "",
          address: acc.address || "",
          addressesList: acc.address
            ? [{ id: `addr-${index}`, colony: acc.address, city: c.complainantCity || "Panipat", district: c.complainantDistrict || "Panipat", state: "Haryana", country: "India" }]
            : [],
          city: c.complainantCity || "Panipat",
          district: c.complainantDistrict || "Panipat",
          state: "Haryana",
          country: "India",
          isKnown: isKnownAccused,
          isIdentified: isKnownAccused,
          accusedType: isKnownAccused ? "Known" : "Unknown-Seen",
          status: "SUSPECT",
          custodyStatus: "SUSPECT",
        };
      });

      setAccusedList(mappedAccused);
      const anyKnown = mappedAccused.some((a) => a.isKnown !== false && a.accusedType !== "Unknown-Seen");
      setIsAccusedKnown(anyKnown);
    } else if (c.isAccusedKnown === false) {
      setIsAccusedKnown(false);
    }

    setAutoFilledFields((prev) => ({
      ...prev,
      complaintNumber: true,
      sourceOfComplaint: true,
      complainantFirstName: Boolean(names[0]),
      complainantLastName: Boolean(names.slice(1).join(" ")),
      complainantRelativeName: Boolean(c.complainantFatherSpouse || c.complainantRelativeName),
      complainantGender: Boolean(matchedGender),
      complainantAge: Boolean(c.complainantAge),
      complainantMobile: Boolean(c.complainantMobile),
      permHouseNo: Boolean(c.complainantAddress),
      permCity: true,
      permDistrict: true,
      firContentText: Boolean(c.incidentDetails),
      briefFacts: Boolean(c.incidentDetails),
      actsAndSections: true,
      occurrence: true,
      occurrenceDate: Boolean(c.incidentDate),
      occurrenceTime: Boolean(c.incidentTime),
      occurrencePlace: Boolean(c.incidentPlace),
      occurrenceCity: true,
      accused: rawAccused.length > 0,
      ...(Boolean((c as any).gdEntryNumber) ? { gdEntryNumber: true } : {}),
    }));
  }, [isSho, isSuperior, isMhc]);

  // Helper to parse acts & sections from structured lists, delimited strings, or narrative
  const parseActsAndSectionsToEntries = (
    sectionsListRaw?: any,
    sectionsStr?: string,
    majorActFallback: string = "Bharatiya Nyaya Sanhita, 2023 (BNS)"
  ): FIRActSectionEntry[] => {
    // 1. Array of structured entries
    if (Array.isArray(sectionsListRaw) && sectionsListRaw.length > 0) {
      const list: FIRActSectionEntry[] = [];
      sectionsListRaw.forEach((item, idx) => {
        const act = String(item.act || item.majorAct || majorActFallback).trim();
        const rawSecs = item.sections || (Array.isArray(item.sectionsList) ? item.sectionsList.join(", ") : "") || item.section || item.sectionNumber;
        const sections = String(rawSecs || "").trim();
        if (sections) {
          list.push({
            id: item.id || `act-gd-${Date.now()}-${idx + 1}`,
            srNo: list.length + 1,
            act,
            sections,
          });
        }
      });
      if (list.length > 0) return list;
    }

    // 2. Delimited string (e.g. "BNS: 303(2), 351(3); Arms Act: 25" or "303(2), 351(3)")
    if (sectionsStr && sectionsStr.trim()) {
      const raw = sectionsStr.trim();
      const list: FIRActSectionEntry[] = [];
      const parts = raw.split(";").map((p) => p.trim()).filter(Boolean);

      for (const part of parts) {
        if (part.includes(":")) {
          const colonIdx = part.indexOf(":");
          const act = part.slice(0, colonIdx).trim() || majorActFallback;
          const secs = part.slice(colonIdx + 1).replace(/^(?:जेर धारा|धारा|Sections?|Sec\.?)\s*/i, "").trim();
          if (secs) {
            list.push({
              id: `act-gd-${Date.now()}-${list.length + 1}`,
              srNo: list.length + 1,
              act,
              sections: secs,
            });
          }
        } else {
          const cleanSecs = part.replace(/^(?:जेर धारा|धारा|Sections?|Sec\.?)\s*/i, "").replace(/\s*(?:BNS|IPC|भारतीय न्याय संहिता)$/i, "").trim();
          if (cleanSecs) {
            list.push({
              id: `act-gd-${Date.now()}-${list.length + 1}`,
              srNo: list.length + 1,
              act: majorActFallback,
              sections: cleanSecs,
            });
          }
        }
      }
      if (list.length > 0) return list;
    }

    return [];
  };

  // Search and auto-fill details from General Diary (Roznamcha Rukka / Criminal Case Entry)
  const handleSearchAndAutofillGD = async (targetGdNumber?: string, selectedEntry?: GDLookupResult) => {
    const query = (targetGdNumber || gdEntryNumber || "").trim();
    if (!query && !selectedEntry) {
      setShowGDLookupDialog(true);
      return;
    }

    try {
      let found: any = null;
      if (selectedEntry) {
        found = {
          gdNumber: selectedEntry.gdNumber || selectedEntry.diaryNumber,
          sequencePerDay: (selectedEntry as any).sequencePerDay,
          activityDateTime: `${selectedEntry.gdDate || selectedEntry.entryDate} ${selectedEntry.gdTime || selectedEntry.entryTime}`,
          caseType: selectedEntry.caseType,
          actsAndSections: selectedEntry.actsAndSections,
          actsAndSectionsList: selectedEntry.actsAndSectionsList,
          majorAct: selectedEntry.majorAct,
          typeDisplay: selectedEntry.entryType || "Criminal case",
          subject: selectedEntry.subject,
          narrative: selectedEntry.brief,
          relatedRecords: {
            caseType: selectedEntry.caseType,
            actsAndSections: selectedEntry.actsAndSections,
            actsAndSectionsList: selectedEntry.actsAndSectionsList,
            majorAct: selectedEntry.majorAct,
            complaintNumber: selectedEntry.complaintNumber,
          },
        };
      }

      if (!found) {
        const allGd = await GeneralDiaryService.getEntries();
        const cleanQ = query.toLowerCase();
        found = allGd.find(
          (g) =>
            isFinalizedSavedGd(g) &&
            isCriminalCaseGd(g) &&
            (g.gdNumber.toLowerCase() === cleanQ ||
              g.id.toLowerCase() === cleanQ ||
              formatShortGdNumber(g.gdNumber, (g as any).sequencePerDay).toLowerCase() === cleanQ ||
              g.gdNumber.toLowerCase().includes(cleanQ))
        );

        if (!found) {
          const mockFound = MOCK_GD_ENTRIES.filter(isFinalizedSavedGd).filter(isCriminalCaseGd).find((g) => g.gdNumber.toLowerCase().includes(cleanQ));
          if (!mockFound) {
            setShowGDLookupDialog(true);
            return;
          }
          found = mockFound;
        }
      }

      // Found in General Diary
      setGdEntryNumber(formatShortGdNumber(found.gdNumber, found.sequencePerDay));
      const parsedGd = parseGdActivityDateTime(found.activityDateTime || `${found.entryDate || ""} ${found.entryTime || ""}`);
      if (parsedGd.dateIso) setGdDate(parsedGd.dateIso);
      if (parsedGd.time24) setGdTime(parsedGd.time24);

      const foundCaseType = found.caseType || found.relatedRecords?.caseType;
      setCaseType(foundCaseType || "ADULT");

      const foundSectionsList = found.actsAndSectionsList || found.relatedRecords?.actsAndSectionsList;
      const foundSections = found.actsAndSections || found.relatedRecords?.actsAndSections;
      const foundMajorAct = found.majorAct || found.relatedRecords?.majorAct || "Bharatiya Nyaya Sanhita, 2023 (BNS)";

      let resolvedActsList = parseActsAndSectionsToEntries(
        foundSectionsList,
        foundSections,
        foundMajorAct
      );

      // Fallback: try extracting from narrative or subject if still empty
      if (resolvedActsList.length === 0) {
        const combinedText = `${found.subject || ""} ${found.narrative || ""}`;
        const secMatch = combinedText.match(/(?:जेर धारा|धारा|under sections?|under sec\.?)\s*([0-9A-Za-z\(\),\s/+-]+?)(?:\s*(?:BNS|IPC|भारतीय न्याय संहिता|\.|\n|$))/i);
        if (secMatch && secMatch[1].trim()) {
          resolvedActsList.push({
            id: `act-gd-${Date.now()}-1`,
            srNo: 1,
            act: foundMajorAct,
            sections: secMatch[1].trim(),
          });
        }
      }

      // Resolve linked complaint
      let linkedCompNo = found.relatedRecords?.complaintNumber || complaintIdParam;
      if (!linkedCompNo) {
        const fullText = `${found.narrative || ""} ${found.subject || ""}`;
        const match = fullText.match(/(?:CMP-[A-Za-z0-9-]+|COMP\/[A-Za-z0-9/-]+|COMP-[A-Za-z0-9-]+)/i);
        if (match) {
          linkedCompNo = match[0];
        }
      }

      if (linkedCompNo) {
        let c = null;
        try {
          if (complaintIdParam) {
            c = await ComplaintService.getComplaintById(complaintIdParam);
          }
          if (!c) {
            c = await ComplaintService.getComplaintByNumber(linkedCompNo);
          }
          if (!c) {
            const allC = await ComplaintService.getComplaints();
            c =
              allC.find(
                (item) =>
                  item.id === linkedCompNo ||
                  item.complaintNumber === linkedCompNo ||
                  item.complaintNumber.toLowerCase().includes(linkedCompNo.toLowerCase())
              ) || null;
          }
        } catch {
          // ignore
        }

        if (c) {
          applyComplaintToFir(c, resolvedActsList.length > 0);
          setAutoFilledFields((prev) => ({
            ...prev,
            gdEntryNumber: true,
            gdDate: true,
            gdTime: true,
          }));
        }
      } else {
        setFirContentText(found.narrative || "");
        setBriefFacts(found.narrative?.slice(0, 300) || "");
        setAutoFilledFields((prev) => ({
          ...prev,
          gdEntryNumber: true,
          gdDate: true,
          gdTime: true,
          actsAndSections: true,
        }));
      }

      // Always apply resolved Acts & Sections from GD entry
      if (resolvedActsList.length > 0) {
        setActsAndSectionsList(resolvedActsList);
        setErrors((prev) => {
          const next = { ...prev };
          delete next.act_section;
          return next;
        });
        setAutoFilledFields((prev) => ({
          ...prev,
          actsAndSections: true,
        }));
      }

      setShowGDLookupDialog(false);
    } catch (err) {
      console.warn("GD Lookup error:", err);
      setShowGDLookupDialog(true);
    }
  };

  // Load Draft or Linked Complaint on Mount
  useEffect(() => {
    ActsService.getAllActsAsync()
      .then((acts) => {
        setUnifiedActs(getUnifiedActsCatalog(acts));
      })
      .catch(() => {});

    const initData = async () => {
      if (complaintIdParam) {
        try {
          const c = await ComplaintService.getComplaintById(complaintIdParam);
          if (c) {
            applyComplaintToFir(c);
          }
        } catch (e) {
          console.warn("Prefill error:", e);
        }
      }

      if (openGdLookupParam === "1") {
        if (gdNumberParam) setGdEntryNumber(formatShortGdNumber(gdNumberParam));
        setShowGDLookupDialog(true);
      } else if (gdNumberParam) {
        await handleSearchAndAutofillGD(gdNumberParam);
      }

      // Auto-restore draft on mount
      const savedDraft = typeof firService?.getFirDraft === "function" ? firService.getFirDraft(draftKey) : null;
      if (savedDraft && savedDraft.savedAt) {
        applyDraftData(savedDraft);
      }

      setIsDraftLoaded(true);
    };

    initData();
  }, [complaintIdParam, gdNumberParam, openGdLookupParam, draftKey, applyComplaintToFir]);

  const hasData = Boolean(
      gdEntryNumber ||
      complaintNumber ||
      complainantFirstName ||
      complainantLastName ||
      complainantMobile ||
      firContentText ||
      briefFacts ||
      actsAndSectionsList.length > 0 ||
      occurrencesList.length > 0 ||
      victimsList.length > 0 ||
      accusedList.length > 0 ||
      propertiesList.length > 0
    );

  // Synchronous auto-save right before page unload (preserves data even on hard refresh Ctrl+F5)
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (isDraftLoaded && hasData && !draftFinalized.current && latestDraftRef.current) {
        try {
          firService.saveFirDraft(latestDraftRef.current, draftKey);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      handleBeforeUnload();
    };
  }, [isDraftLoaded, draftKey, hasData]);

  // Continuous auto-save with 700ms debounce whenever any field is filled or updated
  useEffect(() => {
    if (!isDraftLoaded) return;

    if (!hasData) return;

    const timer = setTimeout(() => {
      handleSaveDraft(true);
    }, 700);

    return () => clearTimeout(timer);
  }, [
    isDraftLoaded,
    state,
    district,
    policeStation,
    firDate,
    firTime,
    activeTab,
    gdEntryNumber,
    caseType,
    gdDate,
    gdTime,
    sourceOfComplaint,
    complaintNumber,
    isHeinousCrime,
    isSensitiveFIR,
    originalDateTime,
    actRemarks,
    typeOfInfo,
    selectedActId,
    currentAct,
    actsAndSectionsList,
    majorMinorHeadsList,
    autoFilledFields,
    occurrencesList,
    complainantUid,
    complainantFirstName,
    complainantMiddleName,
    complainantLastName,
    complainantAliases,
    complainantGender,
    complainantMaritalStatus,
    complainantCategory,
    complainantMobile,
    complainantLandline,
    complainantEmail,
    complainantRelationType,
    complainantRelativeName,
    complainantRelativeAlias,
    complainantSameAsVictim,
    complainantDob,
    complainantYearOfBirth,
    complainantAge,
    complainantAgeMonths,
    complainantAgeRange,
    permHouseNo,
    permStreet,
    permColony,
    permCity,
    permTehsil,
    permCountry,
    permState,
    permDistrict,
    permPs,
    permPincode,
    presentSameAsPerm,
    presHouseNo,
    presStreet,
    presColony,
    presCity,
    presTehsil,
    presPs,
    presDistrict,
    presState,
    presPincode,
    presAddressFull,
    complainantOccupation,
    complainantNationality,
    passportNumber,
    passportIssueDate,
    passportIssuePlace,
    identificationsList,
    firContentText,
    briefFacts,
    reasonsForDelay,
    uploadedContentFiles,
    isSecretFir,
    actionType,
    assignedIoId,
    refusedReason,
    transferredPs,
    transferredDistrict,
    assignedDirections,
    departmentList,
    inquestReportNo,
    courtDispatchDateTime,
    roacConfirmed,
    freeCopyGiven,
    victimsList,
    isAccusedKnown,
    accusedMoreThan,
    accusedList,
    propertiesList,
    countDeceased,
    countSeriouslyHurt,
    countSimpleHurt,
    countNonInjured,
    injuryDescription,
    weaponUsed,
    videoFootageAvailable,
    uploadedMedicalDocs,
    signatureCanvasDrawn,
    officerName,
    officerRank,
    officerNumber,
  ]);

  // Construct complete snapshot of all fields across all 10 tabs
  const buildCurrentDraft = () => {
    return {
      state,
      district,
      policeStation,
      firDate,
      firTime,
      activeTab,
      gdEntryNumber,
      caseType,
      gdDate,
      gdTime,
      sourceOfComplaint,
      complaintNumber,
      isHeinousCrime,
      isSensitiveFIR,
      originalDateTime,
      actRemarks,
      typeOfInfo,
      selectedActId,
      currentAct,
      actsAndSectionsList,
      majorMinorHeadsList,
      autoFilledFields,
      occurrencesList,
      complainantUid,
      complainantFirstName,
      complainantMiddleName,
      complainantLastName,
      complainantAliases,
      complainantGender,
      complainantMaritalStatus,
      complainantCategory,
      complainantMobile,
      complainantLandline,
      complainantEmail,
      complainantRelationType,
      complainantRelativeName,
      complainantRelativeAlias,
      complainantSameAsVictim,
      complainantDob,
      complainantYearOfBirth,
      complainantAge,
      complainantAgeMonths,
      complainantAgeRange,
      permHouseNo,
      permStreet,
      permColony,
      permCity,
      permTehsil,
      permCountry,
      permState,
      permDistrict,
      permPs,
      permPincode,
      presentSameAsPerm,
      presHouseNo,
      presStreet,
      presColony,
      presCity,
      presTehsil,
      presPs,
      presDistrict,
      presState,
      presPincode,
      presAddressFull,
      complainantOccupation,
      complainantNationality,
      passportNumber,
      passportIssueDate,
      passportIssuePlace,
      identificationsList,
      firContentText,
      briefFacts,
      reasonsForDelay,
      uploadedContentFiles,
      isSecretFir,
      actionType,
      assignedIoId,
      refusedReason,
      transferredPs,
      transferredDistrict,
      assignedDirections,
      departmentList,
      inquestReportNo,
      courtDispatchDateTime,
      roacConfirmed,
      freeCopyGiven,
      victimsList,
      isAccusedKnown,
      accusedMoreThan,
      accusedList,
      propertiesList,
      countDeceased,
      countSeriouslyHurt,
      countSimpleHurt,
      countNonInjured,
      injuryDescription,
      weaponUsed,
      videoFootageAvailable,
      uploadedMedicalDocs,
      signatureCanvasDrawn,
      officerName,
      officerRank,
      officerNumber,
      savedAt: new Date().toISOString(),
    };
  };

  // Keep a reference to latest draft object so auto-save & beforeunload never suffer from stale closures
  const latestDraftRef = useRef<any>(null);
  latestDraftRef.current = buildCurrentDraft();

  // Comprehensively apply saved draft fields to states
  const applyDraftData = (draft: any) => {
    if (!draft) return;
    try {
      if (draft.state) setState(draft.state);
      if (draft.district) setDistrict(draft.district);
      if (draft.policeStation) setPoliceStation(draft.policeStation);
      if (draft.firDate) setFirDate(draft.firDate);
      if (draft.firTime) setFirTime(draft.firTime);
      if (draft.gdEntryNumber !== undefined) {
        if (isFinalizedSavedGd(draft.gdEntryNumber)) {
          setGdEntryNumber(formatShortGdNumber(draft.gdEntryNumber));
        } else {
          setGdEntryNumber("");
        }
      }
      if (draft.caseType) setCaseType(draft.caseType);
      if (draft.gdDate) setGdDate(draft.gdDate);
      if (draft.gdTime) setGdTime(draft.gdTime);
      if (draft.sourceOfComplaint) setSourceOfComplaint(draft.sourceOfComplaint);
      if (draft.complaintNumber !== undefined) setComplaintNumber(draft.complaintNumber);
      if (draft.isHeinousCrime !== undefined) setIsHeinousCrime(draft.isHeinousCrime);
      if (draft.isSensitiveFIR !== undefined) setIsSensitiveFIR(draft.isSensitiveFIR);
      if (draft.originalDateTime !== undefined) setOriginalDateTime(draft.originalDateTime);
      if (draft.actRemarks !== undefined) {
        const cleaned = draft.actRemarks.replace(/GD:\s*GD-[^;]+(?:;\s*)?/gi, "").trim();
        setActRemarks(cleaned);
      }
      if (draft.typeOfInfo) setTypeOfInfo(draft.typeOfInfo);
      if (draft.selectedActId) setSelectedActId(draft.selectedActId);
      if (draft.currentAct) setCurrentAct(draft.currentAct);
      if (Array.isArray(draft.actsAndSectionsList)) setActsAndSectionsList(draft.actsAndSectionsList);
      if (Array.isArray(draft.majorMinorHeadsList)) setMajorMinorHeadsList(draft.majorMinorHeadsList);
      if (draft.autoFilledFields) setAutoFilledFields(draft.autoFilledFields);

      if (Array.isArray(draft.occurrencesList)) setOccurrencesList(draft.occurrencesList);

      if (draft.complainantUid !== undefined) setComplainantUid(draft.complainantUid);
      if (draft.complainantFirstName !== undefined) setComplainantFirstName(draft.complainantFirstName);
      if (draft.complainantMiddleName !== undefined) setComplainantMiddleName(draft.complainantMiddleName);
      if (draft.complainantLastName !== undefined) setComplainantLastName(draft.complainantLastName);
      if (Array.isArray(draft.complainantAliases)) setComplainantAliases(draft.complainantAliases);
      if (draft.complainantGender !== undefined) setComplainantGender(draft.complainantGender);
      if (draft.complainantMaritalStatus !== undefined) setComplainantMaritalStatus(draft.complainantMaritalStatus);
      if (draft.complainantCategory !== undefined) setComplainantCategory(draft.complainantCategory);
      if (draft.complainantMobile !== undefined) setComplainantMobile(draft.complainantMobile);
      if (draft.complainantLandline !== undefined) setComplainantLandline(draft.complainantLandline);
      if (draft.complainantEmail !== undefined) setComplainantEmail(draft.complainantEmail);
      if (draft.complainantRelationType !== undefined) setComplainantRelationType(draft.complainantRelationType);
      if (draft.complainantRelativeName !== undefined) setComplainantRelativeName(draft.complainantRelativeName);
      if (draft.complainantRelativeAlias !== undefined) setComplainantRelativeAlias(draft.complainantRelativeAlias);
      if (draft.complainantSameAsVictim !== undefined) setComplainantSameAsVictim(draft.complainantSameAsVictim);
      if (draft.complainantDob !== undefined) setComplainantDob(draft.complainantDob);
      if (draft.complainantYearOfBirth !== undefined) setComplainantYearOfBirth(draft.complainantYearOfBirth);
      if (draft.complainantAge !== undefined) setComplainantAge(draft.complainantAge);
      if (draft.complainantAgeMonths !== undefined) setComplainantAgeMonths(draft.complainantAgeMonths);
      if (draft.complainantAgeRange !== undefined) setComplainantAgeRange(draft.complainantAgeRange);

      if (draft.permHouseNo !== undefined) setPermHouseNo(draft.permHouseNo);
      if (draft.permStreet !== undefined) setPermStreet(draft.permStreet);
      if (draft.permColony !== undefined) setPermColony(draft.permColony);
      if (draft.permCity !== undefined) setPermCity(draft.permCity);
      if (draft.permTehsil !== undefined) setPermTehsil(draft.permTehsil);
      if (draft.permCountry !== undefined) setPermCountry(draft.permCountry);
      if (draft.permState !== undefined) setPermState(draft.permState);
      if (draft.permDistrict !== undefined) setPermDistrict(draft.permDistrict);
      if (draft.permPs !== undefined) setPermPs(draft.permPs);
      if (draft.permPincode !== undefined) setPermPincode(draft.permPincode);
      if (draft.presentSameAsPerm !== undefined) setPresentSameAsPerm(draft.presentSameAsPerm);
      if (draft.presHouseNo !== undefined) setPresHouseNo(draft.presHouseNo);
      if (draft.presStreet !== undefined) setPresStreet(draft.presStreet);
      if (draft.presColony !== undefined) setPresColony(draft.presColony);
      if (draft.presCity !== undefined) setPresCity(draft.presCity);
      if (draft.presTehsil !== undefined) setPresTehsil(draft.presTehsil);
      if (draft.presPs !== undefined) setPresPs(draft.presPs);
      if (draft.presDistrict !== undefined) setPresDistrict(draft.presDistrict);
      if (draft.presState !== undefined) setPresState(draft.presState);
      if (draft.presPincode !== undefined) setPresPincode(draft.presPincode);
      if (draft.presAddressFull !== undefined) setPresAddressFull(draft.presAddressFull);

      if (draft.complainantOccupation !== undefined) setComplainantOccupation(draft.complainantOccupation);
      if (draft.complainantNationality !== undefined) setComplainantNationality(draft.complainantNationality);
      if (draft.passportNumber !== undefined) setPassportNumber(draft.passportNumber);
      if (draft.passportIssueDate !== undefined) setPassportIssueDate(draft.passportIssueDate);
      if (draft.passportIssuePlace !== undefined) setPassportIssuePlace(draft.passportIssuePlace);
      if (Array.isArray(draft.identificationsList)) setIdentificationsList(draft.identificationsList);

      if (draft.firContentText !== undefined) setFirContentText(draft.firContentText);
      if (draft.briefFacts !== undefined) setBriefFacts(draft.briefFacts);
      if (draft.reasonsForDelay !== undefined) setReasonsForDelay(draft.reasonsForDelay);
      if (Array.isArray(draft.uploadedContentFiles)) setUploadedContentFiles(draft.uploadedContentFiles);

      if (draft.isSecretFir !== undefined) setIsSecretFir(draft.isSecretFir);
      if (draft.actionType !== undefined) setActionType(draft.actionType);
      if (draft.assignedIoId !== undefined) setAssignedIoId(draft.assignedIoId);
      if (draft.refusedReason !== undefined) setRefusedReason(draft.refusedReason);
      if (draft.transferredPs !== undefined) setTransferredPs(draft.transferredPs);
      if (draft.transferredDistrict !== undefined) setTransferredDistrict(draft.transferredDistrict);
      if (draft.assignedDirections !== undefined) setAssignedDirections(draft.assignedDirections);
      if (Array.isArray(draft.departmentList)) setDepartmentList(draft.departmentList);
      if (draft.inquestReportNo !== undefined) setInquestReportNo(draft.inquestReportNo);
      if (draft.courtDispatchDateTime !== undefined) setCourtDispatchDateTime(draft.courtDispatchDateTime);
      if (draft.roacConfirmed !== undefined) setRoacConfirmed(draft.roacConfirmed);
      if (draft.freeCopyGiven !== undefined) setFreeCopyGiven(draft.freeCopyGiven);

      if (Array.isArray(draft.victimsList)) setVictimsList(draft.victimsList);

      if (draft.isAccusedKnown !== undefined) setIsAccusedKnown(draft.isAccusedKnown);
      if (draft.accusedMoreThan !== undefined) setAccusedMoreThan(draft.accusedMoreThan);
      if (Array.isArray(draft.accusedList) && draft.accusedList.length > 0) {
        setAccusedList(draft.accusedList);
      }

      if (Array.isArray(draft.propertiesList)) setPropertiesList(draft.propertiesList);
      if (draft.countDeceased !== undefined) setCountDeceased(draft.countDeceased);
      if (draft.countSeriouslyHurt !== undefined) setCountSeriouslyHurt(draft.countSeriouslyHurt);
      if (draft.countSimpleHurt !== undefined) setCountSimpleHurt(draft.countSimpleHurt);
      if (draft.countNonInjured !== undefined) setCountNonInjured(draft.countNonInjured);
      if (draft.injuryDescription !== undefined) setInjuryDescription(draft.injuryDescription);
      if (draft.weaponUsed !== undefined) setWeaponUsed(draft.weaponUsed);
      if (draft.videoFootageAvailable !== undefined) setVideoFootageAvailable(draft.videoFootageAvailable);
      if (Array.isArray(draft.uploadedMedicalDocs)) setUploadedMedicalDocs(draft.uploadedMedicalDocs);

      if (draft.signatureCanvasDrawn !== undefined) setSignatureCanvasDrawn(draft.signatureCanvasDrawn);
      if (draft.officerName) setOfficerName(draft.officerName);
      if (draft.officerRank) setOfficerRank(draft.officerRank);
      if (draft.officerNumber) setOfficerNumber(draft.officerNumber);

      if (draft.activeTab) setActiveTab((draft.activeTab as string) === "signature" ? "property" : draft.activeTab);

      if (draft.savedAt) {
        const timeStr = new Date(draft.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setLastSavedTime(timeStr);
        setDraftRestoredNotice(`Draft automatically restored from ${timeStr}`);
      }
    } catch (e) {
      console.error("Failed to apply draft data:", e);
    }
  };

  // Save draft action (silent for auto-save, with notification for manual button)
  const handleSaveDraft = (isAuto: boolean | React.MouseEvent = false) => {
    if (draftFinalized.current) return;
    const isAutoSave = typeof isAuto === "boolean" ? isAuto : false;
    try {
      const snap = latestDraftRef.current || buildCurrentDraft();
      firService.saveFirDraft(snap, draftKey);
      const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setLastSavedTime(timeStr);
      setDraftSaveError("");
      if (!isAutoSave) {
        setSaveDraftFeedback(`Draft saved at ${timeStr}`);
        setTimeout(() => setSaveDraftFeedback(null), 3000);
      }
    } catch {
      setSaveDraftFeedback(null);
      setLastSavedTime(null);
      setDraftSaveError("Draft could not be saved on this device. Keep this page open and retry Save Draft.");
    }
  };

  // Restore draft action (manual button trigger)
  const handleRestoreDraft = () => {
    const draft = typeof firService?.getFirDraft === "function" ? firService.getFirDraft(draftKey) : null;
    if (draft) {
      applyDraftData(draft);
      setSaveDraftFeedback("Draft restored successfully!");
      setTimeout(() => setSaveDraftFeedback(null), 3000);
    }
  };

  // Discard draft action
  const handleDiscardDraft = () => {
    handleClearAll();
  };

  // Apply auto-fill from uploaded and processed complaint document
  const handleApplyAutoFill = (record: ProcessedFIRDocumentRecord) => {
    const data = record.processedData;
    if (!data) return;

    const newlyFilled: Record<string, boolean> = {};

    if (data.state?.trim()) { setState(data.state.trim()); newlyFilled.state = true; }
    if (data.district?.trim()) { setDistrict(data.district.trim()); newlyFilled.district = true; }
    if (data.policeStation?.trim()) { setPoliceStation(data.policeStation.trim()); newlyFilled.policeStation = true; }

    if (data.gdEntryNumber?.trim()) { setGdEntryNumber(formatShortGdNumber(data.gdEntryNumber.trim())); newlyFilled.gdEntryNumber = true; }
    if (data.gdDate?.trim()) { setGdDate(data.gdDate.trim()); newlyFilled.gdDate = true; }
    if (data.gdTime?.trim()) { setGdTime(data.gdTime.trim()); newlyFilled.gdTime = true; }
    if (data.sourceOfComplaint?.trim()) { setSourceOfComplaint(data.sourceOfComplaint.trim()); newlyFilled.sourceOfComplaint = true; }
    if (data.complaintNumber?.trim()) { setComplaintNumber(data.complaintNumber.trim()); newlyFilled.complaintNumber = true; }

    // Complainant - only set fields explicitly extracted
    if (data.complainant) {
      if (data.complainant.firstName?.trim()) { setComplainantFirstName(data.complainant.firstName.trim()); newlyFilled.complainantFirstName = true; }
      if (data.complainant.middleName?.trim()) { setComplainantMiddleName(data.complainant.middleName.trim()); newlyFilled.complainantMiddleName = true; }
      if (data.complainant.lastName?.trim()) { setComplainantLastName(data.complainant.lastName.trim()); newlyFilled.complainantLastName = true; }
      if (data.complainant.fatherOrSpouse?.trim()) { setComplainantRelativeName(data.complainant.fatherOrSpouse.trim()); newlyFilled.complainantRelativeName = true; }
      if (data.complainant.relationType?.trim()) { setComplainantRelationType(data.complainant.relationType.trim()); newlyFilled.complainantRelationType = true; }
      if (data.complainant.mobile?.trim()) { setComplainantMobile(data.complainant.mobile.trim()); newlyFilled.complainantMobile = true; }
      if (data.complainant.gender?.trim()) { setComplainantGender(data.complainant.gender.trim()); newlyFilled.complainantGender = true; }
      if (data.complainant.age?.trim()) { setComplainantAge(data.complainant.age.trim()); newlyFilled.complainantAge = true; }
      if (data.complainant.houseNo?.trim()) { setPermHouseNo(data.complainant.houseNo.trim()); newlyFilled.permHouseNo = true; }
      if (data.complainant.city?.trim()) { setPermCity(data.complainant.city.trim()); newlyFilled.permCity = true; }
      if (data.complainant.district?.trim()) { setPermDistrict(data.complainant.district.trim()); newlyFilled.permDistrict = true; }
      if (data.complainant.state?.trim()) { setPermState(data.complainant.state.trim()); newlyFilled.permState = true; }
    }

    // Incident / Occurrence - strictly populate only what is present in document
    if (data.occurrence) {
      const hasOccurrenceData = Boolean(
        data.occurrence.place?.trim() ||
        data.occurrence.dateFrom?.trim() ||
        data.occurrence.timeFrom?.trim() ||
        data.occurrence.distanceKm?.trim() ||
        data.occurrence.directionFromPs?.trim() ||
        data.occurrence.landmark?.trim() ||
        data.occurrence.beatNo?.trim()
      );

      if (hasOccurrenceData) {
        const occItem: ExtendedFIROccurrenceItem = {
          id: `occ-${Date.now()}`,
          dateFrom: data.occurrence.dateFrom?.trim() || "",
          dateTo: data.occurrence.dateTo?.trim() || data.occurrence.dateFrom?.trim() || "",
          timeFrom: data.occurrence.timeFrom?.trim() || "",
          timeTo: data.occurrence.timeTo?.trim() || "",
          day: "",
          directionFromPs: data.occurrence.directionFromPs?.trim() || "",
          distanceKm: data.occurrence.distanceKm?.trim() || "",
          area: data.occurrence.place?.trim() || "",
          city: data.district?.trim() || district,
          beatNo: data.occurrence.beatNo?.trim() || "",
          landmark: data.occurrence.landmark?.trim() || "",
        };
        setOccurrencesList([occItem]);
        newlyFilled.occurrence = true;
        if (data.occurrence.dateFrom?.trim()) newlyFilled.occurrenceDate = true;
        if (data.occurrence.timeFrom?.trim()) newlyFilled.occurrenceTime = true;
        if (data.occurrence.place?.trim()) newlyFilled.occurrencePlace = true;
        newlyFilled.occurrenceCity = true;
        if (data.occurrence.directionFromPs?.trim()) newlyFilled.directionFromPs = true;
        if (data.occurrence.distanceKm?.trim()) newlyFilled.distanceKm = true;
        if (data.occurrence.beatNo?.trim()) newlyFilled.beatNo = true;
        if (data.occurrence.landmark?.trim()) newlyFilled.landmark = true;
      }
    }

    // Accused - strictly populate only named/identified accused from document
    if (data.accusedList && data.accusedList.length > 0) {
      const validAccused = data.accusedList.filter((a) => a.name && a.name.trim().length > 0);
      if (validAccused.length > 0) {
        const formattedAccused: ExtendedAccusedPerson[] = validAccused.map((a, idx) => ({
          id: a.id || `acc-${Date.now()}-${idx}`,
          name: a.name.trim(),
          relativeName: a.relativeName?.trim() || "",
          gender: (a.gender as any) || "Unknown",
          age: a.age?.trim() || "",
          address: a.address?.trim() || "",
          phone: a.phone?.trim() || "",
          physicalDescription: a.physicalDescription?.trim() || "",
          isKnown: Boolean(a.isIdentified),
          isIdentified: Boolean(a.isIdentified),
          status: "Suspect",
        }));
        setAccusedList(formattedAccused);
        setIsAccusedKnown(validAccused.some((a) => a.isIdentified));
        newlyFilled.accused = true;
      }
    }

    // FIR Content & Facts
    if (data.firContentText?.trim()) { setFirContentText(data.firContentText.trim()); newlyFilled.firContentText = true; }
    if (data.briefFacts?.trim()) { setBriefFacts(data.briefFacts.trim()); newlyFilled.briefFacts = true; }

    // Acts & Sections
    if (data.actsAndSections && data.actsAndSections.length > 0) {
      const formattedActs: FIRActSectionEntry[] = data.actsAndSections.map((item, idx) => ({
        id: `act-${Date.now()}-${idx}`,
        act: item.act.trim(),
        sections: item.sections.trim(),
      }));
      setActsAndSectionsList(formattedActs);
      newlyFilled.actsAndSections = true;
    }

    // Major / Minor Head
    if (data.majorHead?.trim()) { setCurrentMajorHead(data.majorHead.trim()); newlyFilled.majorHead = true; }
    if (data.minorHead?.trim()) { setCurrentMinorHead(data.minorHead.trim()); newlyFilled.minorHead = true; }

    setAutoFilledFields((prev) => ({ ...prev, ...newlyFilled }));

    setSaveDraftFeedback(
      `Document "${record.rawDocument.fileName}" processed & FIR Form auto-filled successfully! (Database Record Linked)`
    );
    setTimeout(() => setSaveDraftFeedback(null), 5000);
  };

  // Clear All Form Fields
  const handleClearAll = () => {
    setConfirmConfig({
      isOpen: true,
      title: "Clear All FIR Data?",
      description: `This will reset all ${TAB_CONFIG.length} tabs and erase all entered acts, occurrences, complainant details, and facts. This action cannot be reversed.`,
      variant: "danger",
      confirmLabel: "Yes, Clear All Fields",
      onConfirm: () => {
        discardDraft();
        onReset();
      },
    });
  };

  // Close / Exit Confirmation
  const handleCloseForm = () => {
    if (hasData) {
      setConfirmConfig({
        isOpen: true,
        title: "Discard Unsaved FIR Changes?",
        description: "You have unsaved information entered in this FIR registration form. Are you sure you want to close and return to the FIR list?",
        variant: "warning",
        confirmLabel: "Discard & Exit",
        onConfirm: () => {
          discardDraft();
          router.push(isNcrMode ? "/registrations?tab=NCR" : "/fir");
        },
      });
    } else {
      discardDraft();
      router.push("/fir");
    }
  };

  // Reset Age Details
  const handleResetAge = () => {
    setComplainantDob("");
    setComplainantYearOfBirth("");
    setComplainantAge("");
    setComplainantAgeMonths("");
    setComplainantAgeRange("Not Specified");
  };

  const updateComplainantAgeRange = (calcAge: number) => {
    if (calcAge < 18) setComplainantAgeRange("Under 18 (Minor / Child)");
    else if (calcAge <= 30) setComplainantAgeRange("18 - 30 Years (Young Adult)");
    else if (calcAge <= 50) setComplainantAgeRange("31 - 50 Years (Middle Age)");
    else if (calcAge <= 60) setComplainantAgeRange("51 - 60 Years (Senior)");
    else setComplainantAgeRange("Above 60 Years (Elderly / Senior Citizen)");
  };

  const handleComplainantDobChange = (newDobIso: string) => {
    const todayIso = getNowLocal().date;
    let clampedDate = newDobIso;
    if (clampedDate && clampedDate > todayIso) {
      clampedDate = todayIso;
    }
    setComplainantDob(clampedDate);

    if (errors.complainantAge) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.complainantAge;
        return next;
      });
    }

    if (clampedDate) {
      const bDate = new Date(clampedDate);
      if (!isNaN(bDate.getTime())) {
        const birthYear = bDate.getFullYear();
        setComplainantYearOfBirth(String(birthYear));
        const today = new Date();
        let calcAge = today.getFullYear() - birthYear;
        const m = today.getMonth() - bDate.getMonth();
        if (m < 0 || (m === 0 && today.getDate() < bDate.getDate())) {
          calcAge--;
        }
        calcAge = Math.max(0, calcAge);
        setComplainantAge(String(calcAge));
        updateComplainantAgeRange(calcAge);
      }
    }
  };

  const handleComplainantYearChange = (yearStr: string) => {
    const cleanYear = yearStr.replace(/\D/g, "").slice(0, 4);
    const currentYear = new Date().getFullYear();
    let validYear = cleanYear;
    if (cleanYear.length === 4) {
      const numY = Number(cleanYear);
      if (numY > currentYear) {
        validYear = String(currentYear);
      } else if (numY < 1900) {
        validYear = "1900";
      }
    }
    setComplainantYearOfBirth(validYear);

    if (errors.complainantAge) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.complainantAge;
        return next;
      });
    }

    if (validYear.length === 4) {
      const yNum = Number(validYear);
      const today = new Date();
      const calcAge = Math.max(0, today.getFullYear() - yNum);
      setComplainantAge(String(calcAge));
      updateComplainantAgeRange(calcAge);

      if (complainantDob) {
        const parts = complainantDob.split("-");
        if (parts.length === 3) {
          const updatedDob = `${validYear}-${parts[1]}-${parts[2]}`;
          const todayIso = getNowLocal().date;
          setComplainantDob(updatedDob > todayIso ? todayIso : updatedDob);
        }
      } else {
        const defaultDob = `${validYear}-01-01`;
        const todayIso = getNowLocal().date;
        setComplainantDob(defaultDob > todayIso ? todayIso : defaultDob);
      }
    }
  };

  // Helper to compile all known complainant fields for autofilling victim info
  const getComplainantAsVictimData = () => {
    return {
      firstName: complainantFirstName,
      middleName: complainantMiddleName,
      lastName: complainantLastName,
      aliases: complainantAliases,
      gender: complainantGender,
      maritalStatus: complainantMaritalStatus,
      relationType: complainantRelationType,
      relativeName: complainantRelativeName,
      relativeAliasName: complainantRelativeAlias,
      mobile: complainantMobile,
      landline: complainantLandline,
      email: complainantEmail,
      category: complainantCategory,
      uid: complainantUid,
      dob: complainantDob,
      yearOfBirth: complainantYearOfBirth,
      ageYears: complainantAge,
      ageMonths: complainantAgeMonths,
      permHouseNo: permHouseNo,
      permStreet: permStreet,
      permColony: permColony,
      permCity: permCity,
      permTehsil: permTehsil,
      permCountry: permCountry,
      permState: permState,
      permDistrict: permDistrict,
      permPs: permPs,
      permPincode: permPincode,
      presentSameAsPerm: presentSameAsPerm,
      presHouseNo: presentSameAsPerm ? permHouseNo : presHouseNo,
      presStreet: presentSameAsPerm ? permStreet : presStreet,
      presColony: presentSameAsPerm ? permColony : presColony,
      presCity: presentSameAsPerm ? permCity : presCity,
      presTehsil: presentSameAsPerm ? permTehsil : presTehsil,
      presPs: presentSameAsPerm ? permPs : presPs,
      presDistrict: presentSameAsPerm ? permDistrict : presDistrict,
      presState: presentSameAsPerm ? permState : presState,
      presPincode: presentSameAsPerm ? permPincode : presPincode,
      occupation: complainantOccupation,
      nationality: complainantNationality,
    };
  };

  const handleToggleComplainantSameAsVictim = (checked: boolean) => {
    setComplainantSameAsVictim(checked);
    if (checked) {
      setVictimAutofillData(getComplainantAsVictimData());
      setVictimAutofillTrigger(Date.now());
    }
  };

  // Automatically keep Present Address in sync when presentSameAsPerm is checked
  useEffect(() => {
    if (presentSameAsPerm) {
      setPresHouseNo(permHouseNo);
      setPresStreet(permStreet);
      setPresColony(permColony);
      setPresCity(permCity);
      setPresTehsil(permTehsil);
      setPresPs(permPs);
      setPresDistrict(permDistrict);
      setPresState(permState);
      setPresPincode(permPincode);
    }
  }, [
    presentSameAsPerm,
    permHouseNo,
    permStreet,
    permColony,
    permCity,
    permTehsil,
    permPs,
    permDistrict,
    permState,
    permPincode,
  ]);

  // Keep Victim info updated when complainantSameAsVictim is active
  useEffect(() => {
    if (complainantSameAsVictim) {
      setVictimAutofillData(getComplainantAsVictimData());
      setVictimAutofillTrigger(Date.now());
    }
  }, [
    complainantSameAsVictim,
    complainantFirstName,
    complainantMiddleName,
    complainantLastName,
    complainantGender,
    complainantMobile,
    complainantDob,
    complainantAge,
    complainantAgeMonths,
    complainantYearOfBirth,
    complainantUid,
    permHouseNo,
    permStreet,
    permColony,
    permCity,
    permTehsil,
    permPs,
    permDistrict,
    permState,
    permPincode,
    presHouseNo,
    presStreet,
    presColony,
    presCity,
    presTehsil,
    presPs,
    presDistrict,
    presState,
    presPincode,
    presentSameAsPerm,
    complainantOccupation,
    complainantNationality,
    complainantRelationType,
    complainantRelativeName,
    complainantRelativeAlias,
    complainantCategory,
    complainantMaritalStatus,
    complainantLandline,
    complainantEmail,
  ]);

  // Validate Integer Hurt Count
  const handleHurtCountChange = (setter: (v: string) => void, val: string) => {
    const num = parseInt(val, 10);
    if (isNaN(num) || num < 0) {
      setter("0");
    } else {
      setter(String(num));
    }
  };

  // Canvas Drawing Handlers
  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = "touches" in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = "touches" in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = "touches" in e ? e.touches[0].clientX - rect.left : e.clientX - rect.left;
    const y = "touches" in e ? e.touches[0].clientY - rect.top : e.clientY - rect.top;
    ctx.strokeStyle = "#0b192c";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineTo(x, y);
    ctx.stroke();
    setSignatureCanvasDrawn(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setSignatureCanvasDrawn(false);
    setOfficerSigDataUrl("");
    setOfficerSigError("");
    if (officerSigInputRef.current) officerSigInputRef.current.value = "";
  };

  const MAX_SIGNATURE_BYTES = 200 * 1024; // 200 KB limit
  const handleSignatureImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "complainant" | "officer"
  ) => {
    const file = e.target.files?.[0];
    const setErr = target === "complainant" ? setComplainantSigError : setOfficerSigError;
    const setUrl = target === "complainant" ? setComplainantSigDataUrl : setOfficerSigDataUrl;
    setErr("");
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setErr("Only PNG, JPG, JPEG, or WEBP image files are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_SIGNATURE_BYTES) {
      setErr(`File too large (${Math.round(file.size / 1024)} KB). Maximum allowed size is 200 KB.`);
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (dataUrl) {
        setUrl(dataUrl);
        if (target === "officer") {
          setSignatureCanvasDrawn(false);
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext("2d");
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
          }
        }
      }
    };
    reader.onerror = () => setErr("Failed to read image file. Please try again.");
    reader.readAsDataURL(file);
  };

  // Tab 1 Inline Act & Section Helpers
  const handleSelectAct = (actId: string) => {
    setSelectedActId(actId);
    const found = unifiedActs.find((a) => a.id === actId);
    if (found) setCurrentAct(found.name);
    setSelectedSections([]);
    setSectionSearchQuery("");
  };

  const handleToggleSection = (secNum: string) => {
    setSelectedSections((prev) =>
      prev.includes(secNum) ? prev.filter((s) => s !== secNum) : [...prev, secNum]
    );
  };

  const handleAddCustomSection = (rawInput: string) => {
    const trimmed = rawInput.trim().replace(/^Sec(tion)?\.?\s*/i, "");
    if (!trimmed) return;
    if (!selectedSections.includes(trimmed)) {
      setSelectedSections((prev) => [...prev, trimmed]);
    }
    setSectionSearchQuery("");
  };

  const handleAddActSectionInline = () => {
    const finalSections = [...selectedSections];
    if (sectionSearchQuery.trim()) {
      const typed = sectionSearchQuery.trim().replace(/^Sec(tion)?\.?\s*/i, "");
      if (typed && !finalSections.includes(typed)) finalSections.push(typed);
    } else if (currentSection.trim()) {
      const parts = currentSection
        .split(",")
        .map((s) => s.trim().replace(/^Sec(tion)?\.?\s*/i, ""))
        .filter(Boolean);
      for (const p of parts) {
        if (!finalSections.includes(p)) finalSections.push(p);
      }
    }

    if (finalSections.length === 0) {
      alert("Please select or type at least one section number for this Act.");
      return;
    }

    const currentActObj = unifiedActs.find((a) => a.id === selectedActId);
    if (!currentActObj) {
      alert("Please select an Act first.");
      return;
    }
    const actName = currentActObj.name;

    const newEntry: FIRActSectionEntry = {
      id: `act-${Date.now()}`,
      srNo: actsAndSectionsList.length + 1,
      act: actName,
      sections: finalSections.join(", "),
    };
    setActsAndSectionsList([...actsAndSectionsList, newEntry]);
    setErrors((prev) => {
      const next = { ...prev };
      delete next.act_section;
      return next;
    });
    setSelectedSections([]);
    setSectionSearchQuery("");
    setCurrentSection("");
    setIsSectionDropdownOpen(false);
  };

  // Major / Minor Head helpers
  const handleAddMajorMinorHead = () => {
    if (!currentMajorHead || !currentMinorHead) return;
    const newEntry: FIRMajorMinorHeadEntry = {
      id: `head-${Date.now()}`,
      srNo: majorMinorHeadsList.length + 1,
      majorHead: currentMajorHead,
      minorHead: currentMinorHead,
    };
    setMajorMinorHeadsList([...majorMinorHeadsList, newEntry]);
  };

  // Complainant Aliases & IDs helpers
  const handleAddAlias = () => {
    if (!tempAlias.trim()) return;
    setComplainantAliases([
      ...complainantAliases,
      { id: `alias-${Date.now()}`, aliasName: tempAlias.trim() },
    ]);
    setTempAlias("");
  };

  const handleAddIdentification = () => {
    if (!tempIdNumber.trim()) return;
    setIdentificationsList([
      ...identificationsList,
      { id: `id-${Date.now()}`, idType: tempIdType, idNumber: tempIdNumber.trim() },
    ]);
    setTempIdNumber("");
  };

  // Department Table helpers (Tab 5)
  const handleAddDepartment = () => {
    if (!tempDeptName.trim()) return;
    setDepartmentList([
      ...departmentList,
      {
        id: `dept-${Date.now()}`,
        departmentName: tempDeptName.trim(),
        departmentEmail: tempDeptEmail.trim(),
      },
    ]);
    setTempDeptName("");
    setTempDeptEmail("");
  };

  // Link Complainant as Victim (Tab 6 / Tab 3)
  const handleLinkComplainantAsVictim = () => {
    handleToggleComplainantSameAsVictim(true);
    const compVictim: VictimItemData = {
      id: `vic-${Date.now()}`,
      srNo: victimsList.length + 1,
      name: `${complainantFirstName} ${complainantLastName}`.trim() || "Complainant",
      fullName: `${complainantFirstName} ${complainantLastName}`.trim() || "Complainant",
      firstName: complainantFirstName || "Complainant",
      lastName: complainantLastName || undefined,
      gender: complainantGender || "Male",
      victimClassification: "Adult",
      medicalExamRequiredForAge: false,
      permCity: permCity || "Panipat",
      permDistrict: permDistrict || "Panipat",
      permState: permState || "Haryana",
      permCountry: permCountry || "India",
      nationality: complainantNationality || "Indian",
      age: complainantAge || "Adult",
      victimType: "Complainant",
      address: permHouseNo ? `${permHouseNo}, ${permCity}, ${permDistrict}` : "As per Complainant Record",
      mobile: complainantMobile,
      relativeName: complainantRelativeName,
      statements: [],
    };
    setVictimsList([...victimsList, compVictim]);
  };

  // Property of Interest helpers (Tab 8)
  const handleAddProperty = () => {
    if (!tempPropDescription.trim()) {
      alert("Please enter property description.");
      return;
    }
    const newProp: FIRPropertyItem = {
      id: `prop-${Date.now()}`,
      srNo: propertiesList.length + 1,
      propertyCategory: tempPropCategory,
      propertyType: tempPropType || "Miscellaneous",
      natureOfProperty: tempPropNature === "select" ? "" : tempPropNature,
      description: tempPropDescription.trim(),
      estimatedValue: tempPropValue ? Number(tempPropValue) : 0,
    };
    setPropertiesList([...propertiesList, newProp]);
    setTempPropNature(NATURE_OF_PROPERTY_OPTIONS[0]);
    setTempPropDescription("");
    setTempPropValue("");
    setShowAddPropertyForm(false);
  };

  // Build full FIR object for Draft / Submit / Preview
  const buildCurrentFirItem = (forPreview = false): FIRItem => {
    const canAssignIo = isSho;
    const actsStr = actsAndSectionsList.map((a) => `${a.act}: ${a.sections}`).join("; ") || (forPreview ? "" : "Bharatiya Nyaya Sanhita, 2023 (BNS): 351(3), 331(4), 191(2), 352, 3(5)");
    const selectedOfficer = canAssignIo ? ioRoster.find((eo) => eo.id === assignedIoId) : undefined;

    const primaryOcc = occurrencesList[0] || (forPreview
      ? {
          dateFrom: "",
          dateTo: "",
          timeFrom: "",
          timeTo: "",
          day: "",
          timePeriod: "",
          directionFromPs: "",
          distanceKm: "",
          area: "",
          city: district,
          beatNo: "",
        }
      : {
          dateFrom: firDate,
          dateTo: firDate,
          timeFrom: "10:00",
          timeTo: "12:00",
          day: weekdayForDate(firDate),
          directionFromPs: "",
          distanceKm: "",
          area: "",
          city: district,
          beatNo: "",
        });

    const unitSlug = `${district || "haryana"}-${policeStation || "station"}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    return {
      id: `fir-${unitSlug}-${autoFirNumber.firNumber.replace(/\//g, "-")}`,
      firNumber: autoFirNumber.firNumber,
      firYear: autoFirNumber.firYear,
      firDate,
      firTime,
      policeStation,
      district,
      state,
      sourceComplaintId: linkedComplaint?.id,
      sourceComplaintNumber: linkedComplaint?.complaintNumber || complaintNumber,
      category: "GENERAL",
      categoryDisplay: majorMinorHeadsList[0]?.majorHead || (forPreview ? "" : "Cognizable Offence"),
      priority: isHeinousCrime ? "URGENT" : isSensitiveFIR ? "HIGH" : "NORMAL",
      status: "UNDER_INVESTIGATION",
      mainStatus: "Under Investigation",
      gdNumber: gdEntryNumber,
      gdEntryNumber,
      gdDate,
      gdTime,
      sourceOfComplaint,
      complaintNumber,
      isHeinousCrime,
      isSensitiveFIR,
      originalDateTime,
      isZeroFirTransferIn,
      originalZeroFirNumber: isZeroFirTransferIn ? originalZeroFirNumber : undefined,
      originalZeroFirPs: isZeroFirTransferIn ? originalZeroFirPs : undefined,
      originalZeroFirDistrict: isZeroFirTransferIn ? originalZeroFirDistrict : undefined,
      originalZeroFirDate: isZeroFirTransferIn ? originalZeroFirDate : undefined,
      ...(isZeroFirMode
        ? {
            isZeroFir: true,
            zeroFirSourcePs: policeStation,
            zeroFirSourceDistrict: district,
            zeroFirStatus: (zeroFirTargetPs || transferredPs).trim() ? "TRANSFERRED" : "PENDING",
            zeroFirTransferType: (zeroFirTargetPs || transferredPs).trim() ? zeroFirTransferType : undefined,
            zeroFirTargetState:
              (zeroFirTargetPs || transferredPs).trim()
                ? zeroFirTransferType === "OUT_OF_STATE"
                  ? zeroFirTargetState.trim() || "Other State"
                  : "Haryana"
                : undefined,
            zeroFirTargetDistrict: (zeroFirTargetDistrict || transferredDistrict).trim() || undefined,
            zeroFirTargetPs: (zeroFirTargetPs || transferredPs).trim() || undefined,
            zeroFirTargetAddress: zeroFirTargetAddress.trim() || undefined,
          }
        : {}),
      remarks: isZeroFirTransferIn && originalZeroFirNumber
        ? `${actRemarks ? actRemarks + " | " : ""}Re-registered upon transfer from Zero FIR No. ${originalZeroFirNumber} (${originalZeroFirPs || "Other PS"}, ${originalZeroFirDistrict || ""})`
        : actRemarks,
      typeOfInformation: typeOfInfo,
      caseType,
      actsAndSections: actsStr,
      actsAndSectionsList,
      majorMinorHeadsList,
      occurrencesList,
      incidentDateFrom: primaryOcc.dateFrom,
      incidentDateTo: primaryOcc.dateTo,
      incidentTimeFrom: primaryOcc.timeFrom,
      incidentTimeTo: primaryOcc.timeTo,
      incidentDay: primaryOcc.day,
      incidentTimePeriod: getFirTimePeriod(primaryOcc.timeFrom),
      distanceFromPs: primaryOcc.distanceKm
        ? `${primaryOcc.distanceKm} KM ${primaryOcc.directionFromPs || ""}`.trim()
        : (primaryOcc.directionFromPs || ""),
      incidentPlace: primaryOcc.area || primaryOcc.city || "",
      incidentLandmark: primaryOcc.landmark,
      beatNumber: primaryOcc.beatNo,
      complainantName: `${complainantFirstName} ${complainantLastName}`.trim() || (forPreview ? "" : "Complainant"),
      complainantFatherSpouse: complainantRelativeName,
      complainantRelationType,
      complainantDob,
      complainantYearOfBirth,
      complainantAge: complainantAge ? Number(complainantAge) : undefined,
      complainantGender,
      complainantMaritalStatus,
      complainantCategory,
      complainantMobile,
      complainantEmail,
      complainantAddress: permHouseNo
        ? `${permHouseNo}, ${permStreet ? permStreet + ", " : ""}${permColony ? permColony + ", " : ""}${permCity}`
        : (forPreview ? "" : "Address on file"),
      complainantCity: permCity,
      complainantDistrict: permDistrict,
      complainantState: permState,
      complainantUid,
      complainantOccupation,
      complainantNationality,
      complainantPincode: permPincode,
      isAccusedKnown,
      accusedList,
      victimsList,
      propertiesList,
      totalPropertyEstimatedValue: propertiesList.reduce(
        (acc, p) => acc + (Number(p.estimatedValue) || 0),
        0
      ),
      firContentText: firContentText || briefFacts,
      incidentDetails: firContentText || briefFacts,
      reasonsForDelay,
      registeredBy: `${officerName} (${officerRank})`,
      assignedIoId: canAssignIo && actionType === "Investigation/Assign IO" ? selectedOfficer?.id : undefined,
      assignedIoPno: selectedOfficer?.pno,
      assignedIoName: canAssignIo
        ? (actionType === "Investigation/Assign IO"
            ? selectedOfficer?.name
            : actionType === "Self Investigation"
            ? officerName
            : undefined)
        : undefined,
      assignedIoRank: canAssignIo
        ? (actionType === "Investigation/Assign IO"
            ? selectedOfficer?.rank
            : actionType === "Self Investigation"
            ? officerRank
            : undefined)
        : undefined,
      assignedIoBeltNumber: canAssignIo
        ? (actionType === "Investigation/Assign IO"
            ? selectedOfficer?.beltNumber || selectedOfficer?.pno
            : actionType === "Self Investigation"
            ? officerNumber
            : undefined)
        : undefined,
      assignedIoPhone: canAssignIo && actionType === "Investigation/Assign IO" ? selectedOfficer?.phone : undefined,
      assignedDirections: canAssignIo ? assignedDirections : "",
      actionTakenData: {
        actionType,
        isSecretFir,
        directedIoId: actionType === "Investigation/Assign IO" ? selectedOfficer?.id : undefined,
        directedIoName:
          actionType === "Investigation/Assign IO"
            ? selectedOfficer?.name
            : actionType === "Self Investigation"
            ? officerName
            : undefined,
        directedIoRank:
          actionType === "Investigation/Assign IO"
            ? selectedOfficer?.rank
            : actionType === "Self Investigation"
            ? officerRank
            : undefined,
        directedIoBelt:
          actionType === "Investigation/Assign IO"
            ? selectedOfficer?.beltNumber || selectedOfficer?.pno
            : actionType === "Self Investigation"
            ? officerNumber
            : undefined,
        refusedReason,
        transferredPs,
        transferredDistrict,
        inquestReportNo,
        courtDispatchDateTime,
        roacConfirmed,
        freeCopyGiven,
      },
      signatureData: {
        complainantSignatureType: complainantSigDataUrl ? "UPLOAD" : "EXEMPT",
        complainantSignatureDataUrl: complainantSigDataUrl || undefined,
        officerSignatureDataUrl:
          officerSigDataUrl ||
          (signatureCanvasDrawn && canvasRef.current
            ? canvasRef.current.toDataURL("image/png")
            : undefined),
        officerInChargeName: officerName,
        officerInChargeRank: officerRank,
        officerInChargeNumber: officerNumber,
      },
      inquestReportNo,
      courtDispatchDateTime,
      daysPending: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  };


  // Centralized Tab Validation Errors
  const getTabValidationErrors = (tabKey: MainTabKey): Record<string, string> => {
    const tabErrors: Record<string, string> = {};

    if (tabKey === "act_section") {
      const nowValidation = getNowLocal();
      if (!firDate) {
        tabErrors.firDate = "FIR Registration date is mandatory.";
      } else if (firDate > nowValidation.date) {
        tabErrors.firDate = "Registration date cannot be in the future.";
      }
      if (!firTime) {
        tabErrors.firTime = "FIR Registration time is mandatory.";
      } else if (firDate === nowValidation.date && firTime > nowValidation.time) {
        tabErrors.firTime = "Registration time cannot be ahead of current time.";
      }
      if (!gdDate) {
        tabErrors.gdDate = "GD Entry date is mandatory.";
      } else if (gdDate > nowValidation.date) {
        tabErrors.gdDate = "GD Entry date cannot be in the future.";
      }
      if (gdTime && gdDate >= nowValidation.date && gdTime > nowValidation.time) {
        tabErrors.gdTime = "GD Entry time cannot be ahead of current time.";
      }
      if (originalDateTime && originalDateTime > `${nowValidation.date}T${nowValidation.time}`) {
        tabErrors.originalDateTime = "Original Date & Time cannot be ahead of current time.";
      }
      if (!gdEntryNumber || !gdEntryNumber.trim()) {
        tabErrors.gdEntryNumber = "GD / SD / DD Number is mandatory.";
      }
      if (!caseType || caseType === "Select") {
        tabErrors.caseType = "Case Type is mandatory.";
      }
      if (!sourceOfComplaint || !sourceOfComplaint.trim()) {
        tabErrors.sourceOfComplaint = "Source of Complaint is mandatory.";
      }
      if (Boolean(originalDateTime && originalDateTime.trim()) && !actRemarks.trim()) {
        tabErrors.actRemarks = "Remarks are mandatory when Original Date & Time is filled.";
      }
      if (actsAndSectionsList.length === 0) {
        tabErrors.act_section = "At least one Act and Section must be added.";
      }
    }

    if (tabKey === "occurrence") {
      if (occurrencesList.length === 0) {
        tabErrors.occurrence = t(
          "कृपया घटना स्थल फॉर्म भरकर 'Save / Record Occurrence' पर क्लिक करें।",
          "At least one Occurrence entry must be recorded in the Occurrence list."
        );
      } else {
        const invalidOcc = occurrencesList.find(
          (occ) =>
            !occ.dateFrom?.trim() ||
            !occ.timeFrom?.trim() ||
            !occ.dateTo?.trim() ||
            !occ.timeTo?.trim() ||
            !occ.infoReceivedDate?.trim() ||
            !occ.infoReceivedTime?.trim() ||
            !occ.city?.trim() ||
            !occ.directionFromPs?.trim() ||
            !String(occ.distanceKm ?? "").trim() ||
            Number(occ.distanceKm) < 0
        );
        if (invalidOcc) {
          tabErrors.occurrence = "In Occurrence panel: Date/Time (From & To), Information Receipt Date/Time, Village/Town/City, Direction, and non-negative Distance from PS are mandatory.";
        } else {
          const todayStr = getNowLocal().date;
          const invertedDateOcc = occurrencesList.find(
            (occ) => occ.dateFrom && occ.dateTo && occ.dateFrom > occ.dateTo
          );
          if (invertedDateOcc) {
            tabErrors.occurrence = "Occurrence Date (From) cannot be after Date (To).";
          } else {
            const futureOcc = occurrencesList.find(
              (occ) => (occ.dateFrom && occ.dateFrom > todayStr) || (occ.dateTo && occ.dateTo > todayStr) || (occ.infoReceivedDate && occ.infoReceivedDate > todayStr)
            );
            if (futureOcc) {
              tabErrors.occurrence = "Occurrence dates and Information receipt date cannot be in the future.";
            }
          }
        }
      }
    }

    if (tabKey === "complainant") {
      if (!complainantFirstName.trim()) {
        tabErrors.complainant = "Complainant First Name is mandatory.";
        tabErrors.complainantFirstName = "Complainant First Name is mandatory.";
      }
      if (!complainantGender || !complainantGender.trim()) {
        tabErrors.complainantGender = "Complainant Gender is mandatory.";
      }
      if (!complainantDob?.trim() && !complainantAge?.trim() && !complainantYearOfBirth?.trim()) {
        tabErrors.complainantAge = "Age & Date of Birth Particulars (DOB or Age in Years) is mandatory.";
      }
      if (complainantDob && complainantDob > getNowLocal().date) {
        tabErrors.complainantAge = "Date of Birth cannot be in the future.";
      }
      if (complainantAge && Number(complainantAge) < 0) {
        tabErrors.complainantAge = "Age cannot be negative.";
      }
      if (!complainantMobile.trim()) {
        tabErrors.complainantMobile = "Complainant Mobile number is mandatory.";
      } else if (complainantMobile.trim().length !== 10) {
        tabErrors.complainantMobile = "Complainant Mobile number must be exactly 10 digits.";
      }
      if (!permDistrict || !permDistrict.trim()) {
        tabErrors.permDistrict = "Complainant District is mandatory in Address Details.";
      }
      if (!permState || !permState.trim()) {
        tabErrors.permState = "Complainant State is mandatory in Address Details.";
      }
      if (!complainantNationality || !complainantNationality.trim()) {
        tabErrors.complainantNationality = "Complainant Nationality is mandatory.";
      }
    }

    if (tabKey === "fir_content") {
      if (!firContentText.trim() && !briefFacts.trim()) {
        tabErrors.fir_content = "FIR Contents text is mandatory.";
        tabErrors.firContentText = "FIR Contents text is mandatory.";
      }
      if (isSho && actionType === "Investigation/Assign IO" && !ioRoster.some(officer => officer.id === assignedIoId)) {
        tabErrors.assignedIoId = "Select an eligible investigating officer.";
      }
      if (!actionType || !actionType.trim()) {
        tabErrors.actionType = "Action Taken by Station House Officer (SHO) is mandatory.";
      }
    }

    if (tabKey === "accused") {
      if (isAccusedKnown && accusedList.length > 0) {
        const invalidAccused = accusedList.find((acc) => {
          const isKnownAcc =
            acc.isKnown !== false &&
            acc.name !== "Accused is not known" &&
            acc.name !== "Unknown Accused" &&
            acc.accusedType !== "Unknown-Seen";
          if (!isKnownAcc) return false;
          const hasName = Boolean(acc.name?.trim());
          const hasGender = Boolean(acc.gender?.trim());
          const hasAge = Boolean(
            (acc.dob && acc.dob.trim()) ||
            (acc.yearOfBirth && acc.yearOfBirth.trim()) ||
            (acc.ageYears && acc.ageYears.trim()) ||
            (acc.ageRangeFrom && acc.ageRangeFrom.trim()) ||
            acc.age
          );
          const firstAddr = acc.addressesList?.[0];
          const hasCity = Boolean((acc.city && acc.city.trim()) || (firstAddr?.city && firstAddr.city.trim()));
          const hasDistrict = Boolean((acc.district && acc.district.trim()) || (firstAddr?.district && firstAddr.district.trim()));
          const hasState = Boolean((acc.state && acc.state.trim()) || (firstAddr?.state && firstAddr.state.trim()));
          const hasCountry = Boolean((acc.country && acc.country.trim()) || (firstAddr?.country && firstAddr.country.trim()));
          const hasNationality = Boolean(acc.nationality && acc.nationality.trim());
          return !hasName || !hasGender || !hasAge || !hasCity || !hasDistrict || !hasState || !hasCountry || !hasNationality;
        });
        if (invalidAccused) {
          tabErrors.accused = "In Accused panel: First Name, Gender, Age Determination, Village/Town/City, District, State, Country, and Country of Nationality are mandatory for known accused.";
        }
      }
    }

    return tabErrors;
  };

  // Full form validator (checks all tabs)
  const validateForm = (): boolean => {
    const combinedErrors: Record<string, string> = {};
    for (const tab of TAB_CONFIG) {
      const tabErrors = getTabValidationErrors(tab.key);
      Object.assign(combinedErrors, tabErrors);
    }

    setErrors(combinedErrors);

    if (Object.keys(combinedErrors).length > 0) {
      // Navigate to the first tab that has an error
      for (const tab of TAB_CONFIG) {
        const tabErrors = getTabValidationErrors(tab.key);
        if (Object.keys(tabErrors).length > 0) {
          setActiveTab(tab.key);
          break;
        }
      }
      return false;
    }
    return true;
  };

  // Final Submit Handler with Confirmation Dialog
  const handleInitiateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Only allow submission from the final tab
    if (currentTabIndex !== TAB_CONFIG.length - 1) {
      handleNextTab();
      return;
    }
    if (!validateForm()) return;

    const trimmedFirNumber = autoFirNumber.firNumber.trim();
    if (!trimmedFirNumber) {
      alert("FIR Number cannot be empty.");
      return;
    }
    if (!isNcrMode) {
      const normalizedStation = String(policeStation || "").trim().toLowerCase();
      const duplicate = firService.getAllFirs().find(
        (f) =>
          String(f.firNumber || "").trim().toLowerCase() === trimmedFirNumber.toLowerCase() &&
          String(f.policeStation || "").trim().toLowerCase() === normalizedStation &&
          Number(f.firYear) === Number(autoFirNumber.firYear)
      );
      if (duplicate) {
        alert(`FIR Number ${trimmedFirNumber} already exists for ${policeStation} (${autoFirNumber.firYear}). Please enter a different number or click Auto.`);
        return;
      }
    }

    setConfirmConfig({
      isOpen: true,
      title: "Confirm Statutory FIR Registration",
      description: `You are about to register ${isZeroFirMode ? "Zero FIR" : "FIR"} No. ${trimmedFirNumber} under Section 173 BNSS at ${policeStation}, ${district}.${isZeroFirMode ? " This will be saved in the Zero FIR Register (regular FIR serial number will not be used)." : " Once registered, statutory notifications will be issued to the Court and supervisory officers."}`,
      variant: "primary",
      confirmLabel: isZeroFirMode ? "Yes, Register Zero FIR" : "Yes, Register FIR",
      onConfirm: () => {
        setConfirmConfig((prev) => ({ ...prev, isOpen: false }));
        executeRegistration();
      },
    });
  };

  const executeRegistration = async () => {
    setSubmitting(true);
    try {
      if (linkedComplaint?.id) {
        const existing = firService.getFirBySourceComplaintId(linkedComplaint.id);
        if (linkedComplaint.isFirRegistered || linkedComplaint.firNumber || existing) {
          throw new Error("FIR is already registered for this complaint. Another FIR cannot be registered.");
        }
      }
      const liveItem = buildCurrentFirItem();
      let created = await firService.registerFir(liveItem);
      created = await firService.synchronizeSourceComplaint(created.id);

      // Send FIR registration auto-suggestion to GD Roznamcha (instead of direct GD entry)
      try {
        await GeneralDiaryService.generateSuggestionFromSystemEvent({
          eventType: "FIR_LODGED",
          typeCode: "FIR_REGISTRATION",
          typeDisplay: "FIR Registered",
          subject: `FIR No. ${created.firNumber} Registered${created.sourceComplaintNumber ? ` (Complaint ${created.sourceComplaintNumber})` : ""}`,
          narrative: `FIR No. ${created.firNumber} registered at PS ${created.policeStation || policeStation}. Sections: ${created.actsAndSections || "N/A"}. Complainant: ${created.complainantName || "N/A"}.`,
          officer: {
            name: currentUser?.name || "Duty Officer",
            rank: (currentUser as any)?.rank || currentUser?.role || "SI",
            beltNumber: (currentUser as any)?.beltNumber || "",
            pno: currentUser?.pno || currentUser?.id || "",
          },
          policeStation: created.policeStation || policeStation,
          district: created.district || district,
          relatedRecords: {
            firNumber: created.firNumber,
            complaintNumber: created.sourceComplaintNumber || complaintNumber || undefined,
          },
        });
      } catch (gdSyncErr) {
        console.warn("FIR registered, but GD Roznamcha auto-suggestion failed:", gdSyncErr);
      }

      draftFinalized.current = true;
      firService.clearFirDraft(draftKey);
      setDraftRestoredNotice(null);
      setLastSavedTime(null);
      setRegisteredFir(created);
      setReceiptMode("registered");
      setShowReceiptModal(true);
    } catch (err: any) {
      console.error("Failed to register FIR:", err);
      alert("Failed to register FIR: " + (err.message || "Unknown error"));
    } finally {
      setSubmitting(false);
    }
  };

  // Tab Navigation Helpers
  const currentTabIndex = TAB_CONFIG.findIndex((t) => t.key === activeTab);

  // Registration is allowed only when every panel's mandatory fields are complete.
  const allMandatoryFieldsFilled = TAB_CONFIG.every(
    (tab) => Object.keys(getTabValidationErrors(tab.key)).length === 0
  );

  // Tab navigation is always free; mandatory fields are enforced only by the Register FIR button.
  const markTabVisited = (tabKey: MainTabKey) => {
    setVisitedTabs((prev) => (prev.includes(tabKey) ? prev : [...prev, tabKey]));
    const tabErrors = getTabValidationErrors(tabKey);
    if (Object.keys(tabErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...tabErrors }));
    }
  };

  // Bring the top of the newly selected panel into view, just below the sticky tab bar.
  const scrollToActiveTabStart = () => {
    window.requestAnimationFrame(() => {
      const form = formBodyRef.current;
      if (!form) return;
      const topbar = document.querySelector<HTMLElement>("header.cms-topbar");
      const topbarHeight = topbar ? topbar.getBoundingClientRect().height : 0;
      const tabBars = [desktopTabBarRef.current, mobileTabBarRef.current];
      const stickyBottom = tabBars.reduce((bottom, bar) => {
        if (!bar) return bottom;
        const rect = bar.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return bottom;
        const style = window.getComputedStyle(bar);
        const top = style.position === "sticky" ? parseFloat(style.top) || 0 : topbarHeight;
        return Math.max(bottom, top + rect.height);
      }, 0);
      const formTop = form.getBoundingClientRect().top + window.scrollY;
      let prev = form.previousElementSibling as HTMLElement | null;
      while (prev && window.getComputedStyle(prev).display === "none") {
        prev = prev.previousElementSibling as HTMLElement | null;
      }
      const gap = Math.max(
        parseFloat(window.getComputedStyle(form).marginTop) || 0,
        prev ? parseFloat(window.getComputedStyle(prev).marginBottom) || 0 : 0,
      );
      window.scrollTo({ top: Math.max(0, formTop - stickyBottom - gap), behavior: "smooth" });
    });
  };

  const handleNextTab = () => {
    if (currentTabIndex < TAB_CONFIG.length - 1) {
      markTabVisited(activeTab);
      setActiveTab(TAB_CONFIG[currentTabIndex + 1].key);
      scrollToActiveTabStart();
    }
  };

  const handlePrevTab = () => {
    if (currentTabIndex > 0) {
      markTabVisited(activeTab);
      setActiveTab(TAB_CONFIG[currentTabIndex - 1].key);
      scrollToActiveTabStart();
    }
  };

  // Any panel can be opened directly without completing earlier panels.
  const handleTabClick = (targetTabKey: MainTabKey) => {
    if (targetTabKey !== activeTab) {
      markTabVisited(activeTab);
    }
    setActiveTab(targetTabKey);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-28 animate-in fade-in-50 text-slate-800 min-w-0">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between border-b border-slate-200 pb-3 sm:pb-4 gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleCloseForm}
            className="h-10 w-10 sm:h-9 sm:w-9 p-0 text-slate-500 hover:text-slate-800 shrink-0"
          >
            <ArrowLeft className="w-[22px] h-[22px]" />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <span
                role="heading"
                aria-level={1}
                className="text-[20px] leading-[26px] font-black text-[#0b192c] tracking-tight truncate"
              >
                Register FIR
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {draftSaveError && <span role="alert" className="text-xs text-red-700">{draftSaveError}</span>}
          {lastSavedTime && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 animate-in fade-in">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Auto-saved ({lastSavedTime})
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearAll}
            aria-label="Clear All"
            title="Clear All"
            className="min-h-[40px] sm:min-h-0 text-xs text-red-700 border-red-200 hover:bg-red-50 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear All</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowUploadAutoFillModal(true)}
            aria-label="Upload & Auto Fill FIR Form"
            className="min-h-[40px] sm:min-h-0 text-xs text-blue-800 border-blue-300 bg-blue-50/80 hover:bg-blue-100 flex items-center gap-1.5 font-semibold shadow-xs transition-all"
            title="Upload complaint document to auto-fill FIR fields and cache raw document in database"
          >
            <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
            <span className="hidden sm:inline">Upload &amp; Auto Fill FIR Form</span>
            {hasProcessedDocument && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" title="Database record linked" />
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCloseForm}
            aria-label="Close"
            title="Close"
            className="min-h-[40px] sm:min-h-0 text-xs text-slate-700 hover:bg-slate-100 flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5 sm:hidden" />
            <span className="hidden sm:inline">Close</span>
          </Button>
        </div>
      </div>

      {/* Draft Restored Banner */}
      {draftRestoredNotice && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-amber-900 font-medium">
            <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{draftRestoredNotice}</span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={handleDiscardDraft}
              className="text-xs bg-white border-amber-300 text-red-700 hover:bg-red-50"
            >
              Discard Draft
            </Button>
            <button
              onClick={() => setDraftRestoredNotice(null)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {saveDraftFeedback && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-2.5 flex items-center gap-2 text-xs text-emerald-900 font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveDraftFeedback}</span>
        </div>
      )}

      {/* Linked Complaint Banner */}
      {linkedComplaint && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-blue-700 shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-blue-900">
                Registering FIR from Linked Complaint #{linkedComplaint.complaintNumber}
              </p>
              <p className="text-[11px] text-blue-700 mt-0.5">
                Complainant: {linkedComplaint.complainantName} • Category: {linkedComplaint.categoryDisplay || linkedComplaint.category} • IO: {linkedComplaint.assignedEoName || "Unassigned"}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono bg-blue-200/80 text-blue-900 px-2.5 py-1 rounded-md font-bold">
            Synchronized Mode
          </span>
        </div>
      )}

      {/* A. FIR HEADER / BASIC DETAILS PANEL */}
      <Card className="border-slate-200 shadow-xs bg-white">
        <CardContent className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs bg-slate-50/70 border-b border-slate-200">
          <div className="lg:col-span-2">
            <div className="flex items-center justify-between gap-1">
              <label className="text-[10px] uppercase font-bold text-slate-500 block">
                {isZeroFirMode ? "Zero FIR No." : "FIR Number"}
              </label>
              <div className="flex items-center gap-2">
                {!isNcrMode && !fromZeroFirIdParam && (
                  <label className="flex items-center gap-1 text-[10px] font-bold text-purple-800 cursor-pointer select-none whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={isZeroFirMode}
                      onChange={(e) => {
                        setIsZeroFirMode(e.target.checked);
                        setIsManualFirNumber(false);
                        if (e.target.checked) {
                          setActionType("Transferred");
                        } else {
                          setActionType((prev) => (prev === "Transferred" ? "" : prev));
                        }
                      }}
                      className="rounded border-purple-400 text-purple-700 focus:ring-purple-500 w-3 h-3"
                    />
                    Zero FIR
                  </label>
                )}
                {isManualFirNumber && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsManualFirNumber(false);
                      if (isNcrMode) {
                        setAutoFirNumber(RegistrationService.generateNextNcrNumber(policeStation, firDate));
                      } else if (isZeroFirMode) {
                        const year = Number((firDate || "").slice(0, 4)) || new Date().getFullYear();
                        setAutoFirNumber({ firNumber: nextZeroFirNumber(firService.getAllFirs(), policeStation, year), firYear: year });
                      } else {
                        setAutoFirNumber(firService.generateNextFirNumber(policeStation, firDate, district));
                      }
                    }}
                    className="text-[10px] font-semibold text-blue-700 hover:underline cursor-pointer"
                    title="Reset to next auto-generated number"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>
            <input
              type="text"
              value={autoFirNumber.firNumber}
              onChange={(e) => {
                const value = e.target.value;
                if (!value.trim()) {
                  setIsManualFirNumber(false);
                  const next = isNcrMode
                    ? RegistrationService.generateNextNcrNumber(policeStation, firDate)
                    : firService.generateNextFirNumber(policeStation, firDate, district);
                  setAutoFirNumber(next);
                  return;
                }
                const yearMatch = /\/(\d{4})\s*$/.exec(value.trim());
                const nextYear = yearMatch ? Number(yearMatch[1]) : autoFirNumber.firYear;
                setIsManualFirNumber(true);
                setAutoFirNumber({ firNumber: value, firYear: nextYear });
              }}
              className="w-full mt-0.5 p-1.5 rounded border border-slate-300 bg-white font-mono font-bold text-red-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3 min-w-0">
            <label className="text-[10px] uppercase font-bold text-slate-500 block">Reg. Date &amp; Time</label>
            <div className="flex gap-1.5 mt-0.5">
              <div className="w-[132px] shrink-0">
                <DatePickerDDMMYYYY
                  value={firDate}
                  max={maxAllowedFirDate}
                  onChange={(e) => handleFirDateChange(e.target.value)}
                  placeholder="DD/MM/YYYY"
                  size="sm"
                  className={getFieldHighlightClass("firDate")}
                />
              </div>
              <div className="w-[92px] shrink-0">
                <TimeInput24h
                  value={firTime}
                  max={maxAllowedFirTime}
                  onChange={(e) => handleFirTimeChange(e.target.value, e.target)}
                  onInput={(e) => {
                    const now = getNowLocal();
                    if (firDate >= now.date && e.currentTarget.value > now.time) {
                      e.currentTarget.value = now.time;
                      setFirTime(now.time);
                    }
                  }}
                  onBlur={(e) => {
                    const now = getNowLocal();
                    if (firDate >= now.date && (e.currentTarget.value > now.time || firTime > now.time)) {
                      e.currentTarget.value = now.time;
                      setFirTime(now.time);
                    }
                  }}
                  className={`w-full p-1.5 rounded border border-slate-300 bg-white text-xs font-mono ${getFieldHighlightClass("firTime")}`}
                  title={firDate >= maxAllowedFirDate ? `Latest allowed time: ${currentNow.time}` : undefined}
                />
              </div>
            </div>
            {(errors.firDate || errors.firTime) && (
              <p className="text-[10px] text-red-600 mt-1 font-medium">{errors.firDate || errors.firTime}</p>
            )}
          </div>
          {(() => {
            const isDocketLocked = Boolean(
              isComplaintNumberLocked ||
                (linkedComplaint?.complaintNumber && complaintNumber.trim()) ||
                (gdEntryNumber.trim() && complaintNumber.trim())
            );
            return (
              <>
                <div className="sm:col-span-2 lg:col-span-4 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <label className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1.5">
                      <span>Complaint / Docket No.</span>
                      {isDocketLocked && (
                        <span className="text-[9px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-1 py-0.2 rounded normal-case">
                          Locked
                        </span>
                      )}
                    </label>
                    {!isDocketLocked && (
                      <VoiceInputButton
                        onTranscript={(t) => setComplaintNumber(t)}
                        currentValue={complaintNumber}
                        fieldLabel="Complaint Docket No"
                        iconOnly={true}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <input
                      type="text"
                      placeholder="e.g. COMP/2026/00142"
                      value={complaintNumber}
                      readOnly={isDocketLocked}
                      aria-readonly={isDocketLocked}
                      title={
                        isDocketLocked
                          ? "Auto-populated from GD / Linked Complaint (read-only)"
                          : undefined
                      }
                      onChange={(e) => {
                        if (!isDocketLocked) setComplaintNumber(e.target.value);
                      }}
                      className={`w-[190px] sm:w-[210px] shrink-0 p-1.5 rounded border font-mono text-xs ${
                        isDocketLocked
                          ? "border-slate-200 bg-slate-100 text-slate-700 cursor-not-allowed select-all opacity-90"
                          : "border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500"
                      } ${getFieldHighlightClass("complaintNumber")}`}
                    />
                    <button
                      type="button"
                      onClick={handleOpenViewComplaint}
                      disabled={!linkedComplaint && !complaintNumber.trim()}
                      title={
                        linkedComplaint || complaintNumber.trim()
                          ? "Open complaint profile in a new tab"
                          : "Select or enter a Complaint No. first"
                      }
                      className="h-[30px] px-2.5 shrink-0 rounded-lg bg-[#203c88] hover:bg-[#172e70] disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed text-white font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>View Complaint</span>
                    </button>
                  </div>
                </div>
              </>
            );
          })()}
        </CardContent>
      </Card>

      {/* MOBILE TOP STEP & ACTION BAR (replaces tab bar on mobile only) */}
      <div ref={mobileTabBarRef} className="sm:hidden sticky top-14 z-40 bg-white border border-slate-200 p-2.5 rounded-xl shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1 basis-[180px]">
          {(() => {
            const hasIncomplete = Object.keys(getTabValidationErrors(TAB_CONFIG[currentTabIndex].key)).length > 0;
            return (
              <span className={`text-xs font-semibold leading-snug ${hasIncomplete ? "text-red-600" : "text-slate-500"}`}>
                Step {currentTabIndex + 1}/{TAB_CONFIG.length}:{" "}
                <span className={`font-bold ${hasIncomplete ? "text-red-700" : "text-slate-800"}`}>
                  {TAB_CONFIG[currentTabIndex].label}
                </span>
              </span>
            );
          })()}
        </div>
        <div className="flex items-center gap-1.5 shrink-0 justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentTabIndex === 0}
            onClick={handlePrevTab}
            aria-label="Previous Tab"
            title="Previous Tab"
            className="min-h-[40px] min-w-[40px] text-xs flex items-center justify-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={currentTabIndex === TAB_CONFIG.length - 1}
            onClick={handleNextTab}
            aria-label="Next Tab"
            title="Next Tab"
            className="min-h-[40px] min-w-[40px] text-xs flex items-center justify-center gap-1"
          >
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleSaveDraft(false)}
            aria-label="Save Draft"
            title="Save Draft"
            className="min-h-[40px] min-w-[40px] text-xs text-slate-700 flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5 text-blue-600" />
          </Button>
          {currentTabIndex === TAB_CONFIG.length - 1 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRegisteredFir(buildCurrentFirItem(true));
                setReceiptMode("preview");
                setShowReceiptModal(true);
              }}
              aria-label="Preview (IIF-I)"
              title="Preview (IIF-I)"
              className="min-h-[40px] min-w-[40px] text-xs text-slate-700 flex items-center justify-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5 text-purple-600" />
            </Button>
          )}
          {currentTabIndex === TAB_CONFIG.length - 1 && (
            <Button
              type="submit"
              disabled={submitting || !allMandatoryFieldsFilled}
              aria-label={submitting ? "Registering..." : "Register FIR"}
              title={!allMandatoryFieldsFilled ? "Please fill all mandatory fields (*) in every panel before registering the FIR." : "Register FIR"}
              className="min-h-[40px] min-w-[40px] bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md px-3 py-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Scale className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      {/* B. MAIN 7 TABS NAVIGATION BAR (desktop/tablet only) */}
      <div ref={desktopTabBarRef} className="hidden sm:block sticky top-14 z-40 bg-white border border-slate-200 rounded-xl p-1.5 shadow-sm overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {TAB_CONFIG.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            const tabErrors = getTabValidationErrors(tab.key);
            const hasError = Object.keys(tabErrors).length > 0 && Object.keys(errors).some((k) => k in tabErrors);
            const hasVisitedIncomplete = !isActive && !hasError && visitedTabs.includes(tab.key) && Object.keys(tabErrors).length > 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabClick(tab.key)}
                title={
                  hasVisitedIncomplete
                    ? `Missing required field(s): ${Object.values(tabErrors).slice(0, 2).join(" • ")}`
                    : undefined
                }
                className={`flex items-center gap-2 px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-all ${
                  isActive
                    ? "bg-[#0b192c] text-white shadow-xs font-bold"
                    : "text-slate-600 hover:text-slate-950 hover:bg-slate-100"
                } ${hasError ? "ring-2 ring-red-500" : hasVisitedIncomplete ? "ring-1 ring-amber-400 bg-amber-50/60" : ""}`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-red-400" : "text-slate-400"}`} />
                <span>{tab.label}</span>
                {hasError ? (
                  <span className="w-2 h-2 rounded-full bg-red-500" title="Validation error" />
                ) : hasVisitedIncomplete ? (
                  <span className="w-2 h-2 rounded-full bg-amber-500" title="Required fields pending" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* FORM BODY */}
      <form
        ref={formBodyRef}
        onSubmit={handleInitiateSubmit}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.target as HTMLElement)?.tagName === "INPUT") {
            const inputType = (e.target as HTMLInputElement).type;
            if (inputType !== "submit" && inputType !== "button") {
              e.preventDefault();
            }
          }
        }}
        className="space-y-6"
      >
        {/* ========================================================================= */}
        {/* TAB 1: ACT & SECTION */}
        {/* ========================================================================= */}
        {activeTab === "act_section" && (
          <div className="space-y-5 animate-in fade-in-30">
            {/* GD & General Details Panel */}
            <Card className="border-slate-200 bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-sm sm:text-base font-bold text-slate-800 uppercase tracking-wider flex items-center">
                  General &amp; General Diary Details
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 grid grid-cols-1 lg:grid-cols-[minmax(350px,1.15fr)_minmax(280px,1.1fr)_minmax(240px,0.85fr)] gap-x-5 gap-y-4 text-sm bg-slate-50 !bg-[#f7f9fc] overflow-hidden" style={{ backgroundColor: "#f7f9fc" }}>
                {/* ROW 1, COL 1: GD Number (3-char compact + Search icon) + GD Date & Time */}
                <div className="min-w-0 flex flex-wrap sm:flex-nowrap items-end gap-x-3 gap-y-2.5">
                  <div className="shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      GD / SD / DD No. <span className="text-red-600">*</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="w-[68px] shrink-0">
                        <input
                          type="text"
                          maxLength={3}
                          placeholder="000"
                          value={gdEntryNumber}
                          onChange={(e) => setGdEntryNumber(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              handleSearchAndAutofillGD(gdEntryNumber);
                            }
                          }}
                          className={`w-full h-9 px-2 text-center rounded-lg border border-slate-300 bg-white font-mono text-xs focus:ring-1 focus:ring-blue-600 ${getFieldHighlightClass("gdEntryNumber")}`}
                          required
                        />
                      </div>
                      <Button
                        type="button"
                        onClick={() => setShowGDLookupDialog(true)}
                        className="h-9 w-9 p-0 bg-[#203c88] hover:bg-[#1a3273] text-white shrink-0 shadow-2xs"
                        title="Search Finalized General Diary"
                        aria-label="Search Finalized General Diary"
                      >
                        <Search className="w-4 h-4 text-white" />
                      </Button>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      GD Date &amp; Time <span className="text-red-600">*</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="w-[132px] shrink-0">
                        <DatePickerDDMMYYYY
                          value={gdDate}
                          max={maxAllowedFirDate}
                          onChange={(e) => handleGdDateChange(e.target.value)}
                          placeholder="DD/MM/YYYY"
                          size="sm"
                          className={getFieldHighlightClass("gdDate")}
                        />
                      </div>
                      <div className="w-[104px] shrink-0">
                        <TimeInput24h
                          value={gdTime}
                          max={maxAllowedGdTime}
                          onChange={(e) => handleGdTimeChange(e.target.value, e.target)}
                          onInput={(e) => {
                            const now = getNowLocal();
                            if (gdDate >= now.date && e.currentTarget.value > now.time) {
                              e.currentTarget.value = now.time;
                              setGdTime(now.time);
                            }
                          }}
                          onBlur={(e) => {
                            const now = getNowLocal();
                            if (gdDate >= now.date && (e.currentTarget.value > now.time || gdTime > now.time)) {
                              e.currentTarget.value = now.time;
                              setGdTime(now.time);
                            }
                          }}
                          className={`w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs ${getFieldHighlightClass("gdTime")}`}
                          title={gdDate >= maxAllowedFirDate ? `Latest allowed time: ${currentNow.time}` : undefined}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* ROW 1, COL 2: Source of Complaint */}
                <div className="min-w-0">
                  <label className="font-bold text-slate-700 block mb-1">
                    Source of Complaint <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={sourceOfComplaint}
                    title={sourceOfComplaint || undefined}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSourceOfComplaint(val);
                      setIsZeroFirTransferIn(val.toLowerCase().includes("zero") || val === "Other Police Stations");
                      if (errors.sourceOfComplaint) {
                        setErrors((prev) => {
                          const n = { ...prev };
                          delete n.sourceOfComplaint;
                          return n;
                        });
                      }
                    }}
                    className={`w-full h-9 px-2.5 py-2 rounded-lg border bg-white text-xs leading-normal ${
                      errors.sourceOfComplaint ? "border-red-500 bg-red-50/50" : "border-slate-300"
                    } ${getFieldHighlightClass("sourceOfComplaint")}`}
                    required
                  >
                    <option value="">-- Select Source of Complaint --</option>
                    {sourceOfComplaintList.map((source) => (
                      <option key={source} value={source}>
                        {source}
                      </option>
                    ))}
                    {sourceOfComplaint &&
                      !sourceOfComplaintList.includes(sourceOfComplaint) &&
                      sourceOfComplaint !== "Zero FIR Transfer In (u/s 173(1) BNSS)" && (
                        <option value={sourceOfComplaint}>{sourceOfComplaint}</option>
                      )}
                    {!sourceOfComplaintList.includes("Zero FIR Transfer In (u/s 173(1) BNSS)") && (
                      <option value="Zero FIR Transfer In (u/s 173(1) BNSS)">
                        Zero FIR Transfer In (u/s 173(1) BNSS)
                      </option>
                    )}
                  </select>
                  {errors.sourceOfComplaint && (
                    <p className="text-red-600 text-[11px] font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> {errors.sourceOfComplaint}
                    </p>
                  )}
                </div>

                {/* ROW 1, COL 3: Case Type */}
                <div className="min-w-0">
                  <label className="font-bold text-slate-700 block mb-1">
                    Case Type <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={caseType}
                    onChange={(e) => {
                      setCaseType(e.target.value);
                      if (errors.caseType) {
                        setErrors((prev) => {
                          const n = { ...prev };
                          delete n.caseType;
                          return n;
                        });
                      }
                    }}
                    className={`w-full lg:w-[243px] h-9 px-2.5 py-2 rounded-lg border text-xs font-bold text-slate-900 bg-white leading-normal ${
                      errors.caseType ? "border-red-500 bg-red-50/50" : "border-slate-300"
                    }`}
                  >
                    <option value="">-- Select Case Type --</option>
                    <option value="ADULT">ADULT</option>
                    <option value="JUVENILE & ADULT">JUVENILE & ADULT</option>
                    <option value="ONLY JUVENILE">ONLY JUVENILE</option>
                  </select>
                  {errors.caseType && (
                    <p className="text-red-600 text-[11px] font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> {errors.caseType}
                    </p>
                  )}
                </div>

                {/* Zero FIR Transferred-In Banner & Cross-Reference Box */}
                {(isZeroFirTransferIn || sourceOfComplaint.toLowerCase().includes("zero") || sourceOfComplaint === "Other Police Stations") && (
                  <div className="lg:col-span-3 w-full min-w-0 max-w-full overflow-hidden bg-amber-50/80 border border-amber-300 p-3.5 rounded-xl space-y-2.5 animate-in fade-in-40">
                    <p className="text-[11px] text-amber-900 leading-relaxed break-words">
                      {t(
                        "इस पुलिस स्टेशन के अधिकार क्षेत्र में ट्रांसफर होकर आई Zero FIR को थाने के",
                        "The Zero FIR transferred into this police station's jurisdiction is being registered as a regular FIR under the station's"
                      )}{" "}
                      <strong>
                        {t("FIR रजिस्टर के अगले अनुक्रमिक नंबर", "next sequential FIR Register number")} ({autoFirNumber.firNumber})
                      </strong>
                      {t(" के तहत नियमित FIR के रूप में दर्ज किया जा रहा है।", ".")}
                    </p>
                    <div className="flex flex-wrap items-end gap-2.5 min-w-0">
                      <div className="flex-1 min-w-[160px]">
                        <label className="text-[10px] uppercase font-bold text-amber-900 block mb-0.5">Original Zero FIR No.</label>
                        <input
                          type="text"
                          placeholder="e.g. 0/2026 or 004/2026"
                          value={originalZeroFirNumber}
                          onChange={(e) => setOriginalZeroFirNumber(e.target.value)}
                          className="w-full min-w-0 h-9 px-2.5 rounded border border-amber-300 bg-white font-mono text-xs"
                        />
                      </div>
                      <div className="flex-1 min-w-[160px]">
                        <label className="text-[10px] uppercase font-bold text-amber-900 block mb-0.5">Original Police Station</label>
                        <input
                          type="text"
                          placeholder="e.g. PS City Sonipat"
                          value={originalZeroFirPs}
                          onChange={(e) => setOriginalZeroFirPs(e.target.value)}
                          className="w-full min-w-0 h-9 px-2.5 rounded border border-amber-300 bg-white text-xs"
                        />
                      </div>
                      <div className="flex-1 min-w-[150px]">
                        <label className="text-[10px] uppercase font-bold text-amber-900 block mb-0.5">Original District</label>
                        <input
                          type="text"
                          placeholder="e.g. Sonipat"
                          value={originalZeroFirDistrict}
                          onChange={(e) => setOriginalZeroFirDistrict(e.target.value)}
                          className="w-full min-w-0 h-9 px-2.5 rounded border border-amber-300 bg-white text-xs"
                        />
                      </div>
                      <div className="w-[140px] shrink-0">
                        <label className="text-[10px] uppercase font-bold text-amber-900 block mb-0.5 whitespace-nowrap">Transfer Dispatch Date</label>
                        <DatePickerDDMMYYYY
                          value={originalZeroFirDate}
                          max={maxAllowedFirDate}
                          onChange={(e) => setOriginalZeroFirDate(e.target.value)}
                          placeholder="DD/MM/YYYY"
                          size="sm"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ROW 2, COL 1: FIR Classification / Category */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">FIR Classification / Category</label>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="min-h-[36px] sm:min-h-0 flex items-center gap-2 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={isHeinousCrime}
                        onChange={(e) => setIsHeinousCrime(e.target.checked)}
                        className="w-4 h-4 rounded text-red-600"
                      />
                      <span className="font-bold text-red-800">Heinous Crime</span>
                    </label>
                    <label className="min-h-[36px] sm:min-h-0 flex items-center gap-2 cursor-pointer text-sm">
                      <input
                        type="checkbox"
                        checked={isSensitiveFIR}
                        onChange={(e) => setIsSensitiveFIR(e.target.checked)}
                        className="w-4 h-4 rounded text-purple-600"
                      />
                      <span className="font-bold text-purple-800">Sensitive FIR</span>
                    </label>
                  </div>
                </div>

                {/* ROW 2, COL 2: Type of Information */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1.5">Type of Information</label>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="min-h-[36px] sm:min-h-0 flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="typeOfInfo"
                        checked={typeOfInfo === "WRITTEN"}
                        onChange={() => setTypeOfInfo("WRITTEN")}
                        className="w-4 h-4 text-blue-600"
                      />
                      <span className="font-semibold text-slate-800">Written</span>
                    </label>
                    <label className="min-h-[36px] sm:min-h-0 flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="typeOfInfo"
                        checked={typeOfInfo === "ORAL"}
                        onChange={() => setTypeOfInfo("ORAL")}
                        className="w-4 h-4 text-blue-600"
                      />
                      <span className="font-semibold text-slate-800">Oral</span>
                    </label>
                  </div>
                </div>

                {/* ROW 2, COL 3: Original Date & Time (Offence/Info) */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">Original Date &amp; Time (Offence/Info)</label>
                  <div className="flex items-center gap-1.5">
                    <div className="w-[132px] shrink-0">
                      <DatePickerDDMMYYYY
                        value={toIsoDateString(originalDateTime.split("T")[0] || "")}
                        max={currentNow.date}
                        onValueChange={(newDate) => {
                          if (!newDate) {
                            handleOriginalDateTimeChange("");
                            return;
                          }
                          const existingTime = parseTimeTo24Hour(originalDateTime.split("T")[1] || "") || currentNow.time;
                          const clampedTime = newDate >= currentNow.date && existingTime > currentNow.time ? currentNow.time : existingTime;
                          handleOriginalDateTimeChange(`${newDate}T${clampedTime}`);
                        }}
                        placeholder="DD/MM/YYYY"
                        size="sm"
                        className={errors.originalDateTime ? "border-red-500 bg-red-50/40" : ""}
                      />
                    </div>
                    <div className="w-[104px] shrink-0">
                      <TimeInput24h
                        value={parseTimeTo24Hour(originalDateTime.split("T")[1] || "") || (originalDateTime.split("T")[1] || "").slice(0, 5)}
                        max={originalDateTime.split("T")[0] >= currentNow.date ? currentNow.time : undefined}
                        onChange={(e) => {
                          const datePart = toIsoDateString(originalDateTime.split("T")[0] || "") || currentNow.date;
                          const timeVal = e.target.value || "00:00";
                          handleOriginalDateTimeChange(`${datePart}T${timeVal}`, e.target);
                        }}
                        className={`w-full h-9 px-2 rounded-lg border bg-white text-xs font-mono ${
                          errors.originalDateTime ? "border-red-500 bg-red-50/40" : "border-slate-300"
                        }`}
                        title={`Latest allowed date & time: ${currentNow.date} ${currentNow.time}`}
                      />
                    </div>
                  </div>
                  {errors.originalDateTime && (
                    <p className="text-[11px] text-red-600 font-semibold mt-1">{errors.originalDateTime}</p>
                  )}
                </div>

                {/* ROW 3, COL 1: Remarks */}
                <div className="min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">
                      Remarks {Boolean(originalDateTime && originalDateTime.trim()) && <span className="text-red-600">*</span>}
                    </label>
                    <VoiceInputButton
                      onTranscript={(t) => {
                        setActRemarks((prev) => (prev ? prev + " " + t : t));
                        if (errors.actRemarks) {
                          setErrors((prev) => {
                            const n = { ...prev };
                            delete n.actRemarks;
                            return n;
                          });
                        }
                      }}
                      currentValue={actRemarks}
                      fieldLabel="GD Remarks"
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder={
                      Boolean(originalDateTime && originalDateTime.trim())
                        ? "GD reference or delay/administrative remarks (Mandatory)"
                        : "GD reference or administrative remarks (Optional)"
                    }
                    value={actRemarks}
                    onChange={(e) => {
                      setActRemarks(e.target.value);
                      if (errors.actRemarks) {
                        setErrors((prev) => {
                          const n = { ...prev };
                          delete n.actRemarks;
                          return n;
                        });
                      }
                    }}
                    className={`w-full lg:max-w-[364px] h-9 px-2.5 rounded-lg border bg-white text-xs ${
                      errors.actRemarks ? "border-red-500 bg-red-50/50" : "border-slate-300"
                    }`}
                    required={Boolean(originalDateTime && originalDateTime.trim())}
                  />
                  {errors.actRemarks && (
                    <p className="text-red-600 text-[11px] font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> {errors.actRemarks}
                    </p>
                  )}
                </div>

                {/* ROW 3, COL 2: Complaint / Docket No. */}
                {(() => {
                  const isDocketLocked = Boolean(
                    isComplaintNumberLocked ||
                      (linkedComplaint?.complaintNumber && complaintNumber.trim()) ||
                      (gdEntryNumber.trim() && complaintNumber.trim())
                  );
                  return (
                    <div className="min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 flex items-center gap-1.5">
                          <span>Complaint / Docket No.</span>
                          {isDocketLocked && (
                            <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.2 rounded">
                              Locked
                            </span>
                          )}
                        </label>
                        {!isDocketLocked && (
                          <VoiceInputButton
                            onTranscript={(t) => setComplaintNumber(t)}
                            currentValue={complaintNumber}
                            fieldLabel="Complaint Docket No"
                            iconOnly={true}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="e.g. COMP/2026/00142"
                          value={complaintNumber}
                          readOnly={isDocketLocked}
                          aria-readonly={isDocketLocked}
                          title={
                            isDocketLocked
                              ? "Auto-populated from GD / Linked Complaint (read-only)"
                              : undefined
                          }
                          onChange={(e) => {
                            if (!isDocketLocked) setComplaintNumber(e.target.value);
                          }}
                          className={`flex-1 min-w-0 h-9 px-2.5 rounded-lg border font-mono text-xs ${
                            isDocketLocked
                              ? "border-slate-200 bg-slate-100 text-slate-700 cursor-not-allowed select-all opacity-90"
                              : "border-slate-300 bg-white"
                          } ${getFieldHighlightClass("complaintNumber")}`}
                        />
                        {!isDocketLocked && (
                          <button
                            type="button"
                            onClick={() => setShowComplaintLookupDialog(true)}
                            title="Search & link complaint from Complaint Register"
                            aria-label="Search Complaint Register"
                            className="h-9 w-9 shrink-0 rounded-lg bg-[#203c88] hover:bg-[#172e70] text-white inline-flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                          >
                            <Search className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* ROW 3, COL 3: Clean empty spacer */}
                <div className="hidden lg:block" aria-hidden="true" />
              </CardContent>
            </Card>

            {/* Acts and Sections Repeatable Panel */}
            <Card className="border-slate-200 overflow-visible relative z-20 bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between gap-2" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-sm sm:text-base font-bold text-slate-800 uppercase tracking-wider flex items-center min-w-0">
                  <span>Acts and Sections Applicable <span className="hidden sm:inline text-red-600">*</span></span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4 text-sm overflow-visible bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                {/* Inline Acts and Sections Selection */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end relative overflow-visible z-20">
                  <div className="md:col-span-5 relative z-30" ref={actDropdownRef}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Select Act</label>
                    </div>

                    <div
                      onClick={() => {
                        setIsActDropdownOpen((prev) => {
                          const nextState = !prev;
                          if (nextState) {
                            setIsSectionDropdownOpen(false);
                            setTimeout(() => actSearchInputRef.current?.focus(), 50);
                          }
                          return nextState;
                        });
                      }}
                      className="w-full min-h-[38px] p-2 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer flex items-center justify-between gap-1 shadow-2xs hover:border-slate-400 focus-within:ring-2 focus-within:ring-[#0b192c]"
                    >
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        {(() => {
                          const act = unifiedActs.find((a) => a.id === selectedActId);
                          if (!act) return <span className="text-slate-400">Select an Act...</span>;
                          return (
                            <div className="flex items-center gap-1.5 min-w-0 truncate">
                              <span className="font-semibold text-slate-800 truncate">
                                {act.name}
                              </span>
                              <span className="bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded text-[10px] font-mono shrink-0">
                                {act.sections.length} Sec
                              </span>
                              {act.isCustom && (
                                <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[9px] font-semibold shrink-0">
                                  Custom
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                          isActDropdownOpen ? "rotate-180" : ""
                        }`}
                      />
                    </div>

                    {isActDropdownOpen && (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-0 w-full sm:min-w-[420px] md:min-w-[480px] max-w-[calc(100vw-2.5rem)] top-full mt-1.5 bg-white border border-slate-300 rounded-xl shadow-2xl z-[120] p-2.5 space-y-2.5"
                      >
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                          <input
                            ref={actSearchInputRef}
                            type="text"
                            placeholder="Type to search Act name or category..."
                            value={actSearchQuery}
                            onChange={(e) => setActSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") {
                                setIsActDropdownOpen(false);
                              }
                            }}
                            className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-[#0b192c]"
                          />
                          {actSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setActSearchQuery("")}
                              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        {(() => {
                          const q = actSearchQuery.toLowerCase().trim();
                          const filtered = unifiedActs.filter((a) => {
                            if (!q) return true;
                            return (
                              a.name.toLowerCase().includes(q) ||
                              a.title.toLowerCase().includes(q) ||
                              a.category.toLowerCase().includes(q) ||
                              a.id.toLowerCase().includes(q)
                            );
                          });

                          if (filtered.length === 0) {
                            return (
                              <div className="p-4 text-center text-xs text-slate-500">
                                No matching acts found for &quot;{actSearchQuery}&quot;
                              </div>
                            );
                          }

                          const categories = Array.from(new Set(filtered.map((a) => a.category)));

                          return (
                            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                              {categories.map((cat) => {
                                const actsInCat = filtered.filter((a) => a.category === cat);
                                return (
                                  <div key={cat} className="p-1">
                                    <div className="px-2 py-1 text-[10px] font-bold tracking-wider uppercase text-slate-400 bg-slate-50/80 rounded">
                                      {cat}
                                    </div>
                                    <div className="space-y-0.5 mt-0.5">
                                      {actsInCat.map((act) => {
                                        const isSelected = selectedActId === act.id;
                                        return (
                                          <div
                                            key={act.id}
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleSelectAct(act.id);
                                              setIsActDropdownOpen(false);
                                              setActSearchQuery("");
                                            }}
                                            className={`p-2 flex items-center justify-between cursor-pointer text-xs rounded-md transition-colors ${
                                              isSelected
                                                ? "bg-blue-50 text-blue-950 font-semibold border border-blue-200"
                                                : "hover:bg-slate-50 text-slate-700"
                                            }`}
                                          >
                                            <div className="min-w-0 pr-2">
                                              <div className="font-semibold text-slate-800 leading-tight">
                                                {act.name}
                                              </div>
                                              <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                                                {act.isCustom && (
                                                  <span className="text-amber-700 font-medium">
                                                    [Custom Bare Act]
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            {isSelected && (
                                              <Check className="w-4 h-4 text-blue-600 shrink-0 font-bold" />
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-5 relative z-30" ref={sectionDropdownRef}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Select Section &amp; Sub Section</label>
                      {selectedSections.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSections([]);
                          }}
                          className="text-[10px] text-red-600 hover:underline font-semibold"
                        >
                          Clear ({selectedSections.length})
                        </button>
                      )}
                    </div>

                    <div
                      onClick={() => {
                        setIsSectionDropdownOpen((prev) => {
                          if (!prev) setIsActDropdownOpen(false);
                          return !prev;
                        });
                      }}
                      className="w-full min-h-[38px] p-1.5 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer flex items-center justify-between gap-1 shadow-2xs hover:border-slate-400 focus-within:ring-2 focus-within:ring-[#0b192c]"
                    >
                      <div className="flex flex-wrap gap-1 items-center flex-1 min-w-0">
                        {selectedSections.length > 0 ? (
                          selectedSections.map((sec) => (
                            <span
                              key={sec}
                              className="inline-flex items-center gap-1 bg-[#0b192c] text-white px-2 py-0.5 rounded text-[11px] font-mono font-bold shrink-0"
                            >
                              <span>Sec {sec}</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleSection(sec);
                                }}
                                className="hover:text-red-300 ml-0.5"
                              >
                                ×
                              </button>
                            </span>
                          ))
                        ) : (
                          <span className="text-slate-400">Click to select sections...</span>
                        )}
                      </div>
                      <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                    </div>

                    {isSectionDropdownOpen && (
                      <div
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-0 w-full sm:min-w-[420px] md:min-w-[480px] max-w-[calc(100vw-2.5rem)] top-full mt-1.5 bg-white border border-slate-300 rounded-xl shadow-2xl z-[120] p-2.5 space-y-2.5"
                      >
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                          <input
                            type="text"
                            placeholder="Type to filter or add custom section..."
                            value={sectionSearchQuery}
                            onChange={(e) => setSectionSearchQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                if (sectionSearchQuery.trim()) {
                                  handleAddCustomSection(sectionSearchQuery);
                                }
                              }
                            }}
                            className="w-full pl-8 pr-16 py-1.5 rounded-lg border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-[#0b192c]"
                          />
                          {sectionSearchQuery.trim() && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddCustomSection(sectionSearchQuery);
                              }}
                              className="absolute right-1 top-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold"
                            >
                              + Add
                            </button>
                          )}
                        </div>

                        {(() => {
                          const activeObj = unifiedActs.find((a) => a.id === selectedActId);
                          const secList = activeObj?.sections || [];
                          const q = sectionSearchQuery.toLowerCase().trim();
                          const filtered = secList.filter((s) => {
                            if (!q) return true;
                            return (
                              s.sectionNumber.toLowerCase().includes(q) ||
                              (s.title && s.title.toLowerCase().includes(q))
                            );
                          });

                          return (
                            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                              {filtered.length > 0 ? (
                                filtered.map((sec, secIdx) => {
                                  const isSelected = selectedSections.includes(sec.sectionNumber);
                                  return (
                                    <div
                                      key={`${sec.sectionNumber}-${secIdx}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleSection(sec.sectionNumber);
                                      }}
                                      className={`p-2 flex items-center justify-between cursor-pointer text-xs rounded-md transition-colors ${
                                        isSelected
                                          ? "bg-blue-50 text-blue-950 font-semibold border border-blue-200"
                                          : "hover:bg-slate-50 text-slate-700"
                                      }`}
                                    >
                                      <div className="flex items-start gap-2 min-w-0">
                                        <div
                                          className={`w-3.5 h-3.5 mt-0.5 rounded flex items-center justify-center shrink-0 text-[10px] border ${
                                            isSelected
                                              ? "bg-blue-600 text-white border-blue-600 font-bold"
                                              : "border-slate-300"
                                          }`}
                                        >
                                          {isSelected ? "✓" : ""}
                                        </div>
                                        <div className="min-w-0 leading-tight">
                                          <span className="font-mono font-bold text-blue-900 mr-1.5">
                                            {sec.sectionNumber}
                                          </span>
                                          {sec.title && (
                                            <span className="text-[11px] text-slate-800 font-bold">
                                              — {sec.title}
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                  );
                                })
                              ) : (
                                <div className="p-3 text-center text-slate-500 text-xs">
                                  <p>No section found for &ldquo;{sectionSearchQuery}&rdquo;.</p>
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        <div className="pt-1.5 flex items-center justify-between border-t border-slate-100 text-[11px]">
                          <span className="text-slate-600 font-medium">
                            {selectedSections.length} section(s) selected
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsSectionDropdownOpen(false);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs cursor-pointer touch-manipulation"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-2">
                    <Button
                      type="button"
                      onClick={handleAddActSectionInline}
                      className="w-full bg-[#0b192c] hover:bg-slate-800 text-white text-xs flex items-center justify-center gap-1 h-[38px]"
                    >
                      Add Act
                    </Button>
                  </div>
                </div>

                {/* Table */}
                {actsAndSectionsList.length > 0 ? (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 w-14">S.No.</th>
                          <th className="p-2.5">Acts</th>
                          <th className="p-2.5">Sections</th>
                          <th className="p-2.5 w-20 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {actsAndSectionsList.map((row, idx) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-bold text-slate-500">{row.srNo || idx + 1}</td>
                            <td className="p-2.5 font-semibold text-slate-900">{row.act}</td>
                            <td className="p-2.5 font-mono text-blue-900 font-bold">{row.sections}</td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setActsAndSectionsList(
                                    actsAndSectionsList.filter((_, i) => i !== idx).map((it, i) => ({ ...it, srNo: i + 1 }))
                                  )
                                }
                                className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className={`text-center py-4 rounded-lg border border-dashed ${
                    errors.act_section
                      ? "mandatory-glow-error text-red-700 bg-red-50/70 border-red-300 font-semibold"
                      : "text-slate-500 bg-white/60 border-slate-300"
                  }`}>
                    No acts &amp; sections added yet. Please select an Act and Section(s) above and click &quot;Add Act&quot;.
                  </div>
                )}
                {errors.act_section && (
                  <p className="text-red-600 text-[11px] font-bold flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {errors.act_section}
                  </p>
                )}
              </CardContent>
            </Card>

            {/* Major Head & Minor Head Panel */}
            <Card className="border-slate-200 bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader
                className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-x-3 gap-y-2 text-xs"
                style={{ backgroundColor: "#ffffff" }}
              >
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center whitespace-nowrap shrink-0">
                  Major &amp; Minor Heads (Crime Classification)
                </CardTitle>
                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <label className="font-bold text-slate-700 whitespace-nowrap">Major Head</label>
                  <select
                    value={currentMajorHead}
                    title={currentMajorHead || "Select Major Head..."}
                    onChange={(e) => {
                      setCurrentMajorHead(e.target.value);
                      setCurrentMinorHead("");
                    }}
                    className={`w-full sm:w-[225px] h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border border-slate-300 bg-white text-xs font-medium ${
                      currentMajorHead ? "text-slate-800" : "text-slate-400"
                    } ${getFieldHighlightClass("majorHead")}`}
                  >
                    <option value="" className="text-slate-400">
                      Select Major Head...
                    </option>
                    {majorHeadsOptions.map((mh) => (
                      <option key={mh} value={mh} className="text-slate-800">
                        {mh}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <label className="font-bold text-slate-700 whitespace-nowrap">Minor Head</label>
                  <select
                    value={currentMinorHead}
                    title={currentMinorHead || "Select Minor Head..."}
                    onChange={(e) => setCurrentMinorHead(e.target.value)}
                    className={`w-full sm:w-[255px] h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border border-slate-300 bg-white text-xs font-medium ${
                      currentMinorHead ? "text-slate-800" : "text-slate-400"
                    } ${getFieldHighlightClass("minorHead")}`}
                  >
                    <option value="" className="text-slate-400">
                      Select Minor Head...
                    </option>
                    {(MINOR_HEADS[currentMajorHead] || []).map((min) => (
                      <option key={min} value={min} className="text-slate-800">
                        {min}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="w-full sm:w-auto shrink-0">
                  <Button
                    type="button"
                    onClick={handleAddMajorMinorHead}
                    className="w-full sm:w-[104px] bg-[#0b192c] hover:bg-slate-800 text-white text-xs flex items-center justify-center gap-1 h-[38px]"
                  >
                    Add Head
                  </Button>
                </div>
              </CardHeader>
              {majorMinorHeadsList.length > 0 && (
                <CardContent className="p-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 w-14">S.No.</th>
                          <th className="p-2.5">Major Heads</th>
                          <th className="p-2.5">Minor Heads</th>
                          <th className="p-2.5 w-20 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {majorMinorHeadsList.map((row, idx) => (
                          <tr key={row.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-bold text-slate-500">{row.srNo || idx + 1}</td>
                            <td className="p-2.5 font-semibold text-slate-900">{row.majorHead}</td>
                            <td className="p-2.5 font-medium text-slate-700">{row.minorHead}</td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() =>
                                  setMajorMinorHeadsList(
                                    majorMinorHeadsList.filter((_, i) => i !== idx).map((it, i) => ({ ...it, srNo: i + 1 }))
                                  )
                                }
                                className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              )}
            </Card>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: OCCURRENCE */}
        {/* ========================================================================= */}
        {/* TAB 2: OCCURRENCE (DIRECT INLINE ENTRY & RECORDED LIST) */}
        {/* ========================================================================= */}
        {activeTab === "occurrence" && (
          <div className="space-y-5 animate-in fade-in-30">
            {errors.occurrence && (
              <div className="p-3 bg-red-50 border border-red-300 rounded-lg text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errors.occurrence}</span>
              </div>
            )}
            <InlineOccurrenceSection
              occurrencesList={occurrencesList}
              onAddOccurrence={handleAddOccurrence}
              onUpdateOccurrence={handleUpdateOccurrence}
              onDeleteOccurrence={handleDeleteOccurrence}
              autoFilledFields={autoFilledFields}
              hasValidationErrors={Boolean(errors.occurrence)}
              validationErrorMsg={errors.occurrence}
            />
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: COMPLAINANT & VICTIM INFORMATION (ALL DETAILS IN SINGLE PANEL) */}
        {/* ========================================================================= */}
        {activeTab === "complainant" && (
          <div className="space-y-4 animate-in fade-in-30">
            {/* Unified Complainant Details Card */}
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center">
                  Complainant Details (शिकायतकर्ता का विवरण)
                </CardTitle>
                <span className="text-[11px] text-slate-500 font-medium">
                  Fields marked with <span className="text-red-600 font-bold">*</span> are mandatory
                </span>
              </CardHeader>
              <CardContent className="p-4 space-y-6 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                {/* 1. Personal Information */}
                <div>
                  <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                    Personal Information (व्यक्तिगत विवरण)
                  </h4>
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 block">
                          First Name <span className="text-red-600">*</span>
                        </label>
                        <VoiceInputButton
                          onTranscript={(t) => {
                            setComplainantFirstName(t);
                            if (errors.complainant) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next.complainant;
                                return next;
                              });
                            }
                          }}
                          currentValue={complainantFirstName}
                          fieldLabel="Complainant First Name"
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="First Name"
                        value={complainantFirstName}
                        onChange={(e) => {
                          setComplainantFirstName(e.target.value);
                          if (errors.complainant) {
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.complainant;
                              return next;
                            });
                          }
                        }}
                        className={`w-full h-9 px-2.5 rounded-lg border font-semibold ${
                          errors.complainant ? "border-red-500 bg-red-50 ring-1 ring-red-400" : "border-slate-300"
                        } ${getFieldHighlightClass("complainantFirstName")}`}
                        required
                      />
                      {errors.complainant && (
                        <p className="text-red-600 text-[10px] mt-0.5">{errors.complainant}</p>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 block">Middle Name</label>
                        <VoiceInputButton
                          onTranscript={(t) => setComplainantMiddleName(t)}
                          currentValue={complainantMiddleName}
                          fieldLabel="Complainant Middle Name"
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Middle Name"
                        value={complainantMiddleName}
                        onChange={(e) => setComplainantMiddleName(e.target.value)}
                        className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 ${getFieldHighlightClass("complainantMiddleName")}`}
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 block">Last Name</label>
                        <VoiceInputButton
                          onTranscript={(t) => setComplainantLastName(t)}
                          currentValue={complainantLastName}
                          fieldLabel="Complainant Last Name"
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Last Name"
                        value={complainantLastName}
                        onChange={(e) => setComplainantLastName(e.target.value)}
                        className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 font-semibold ${getFieldHighlightClass("complainantLastName")}`}
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Gender <span className="text-red-600">*</span>
                      </label>
                      <select
                        value={complainantGender}
                        onChange={(e) => {
                          setComplainantGender(e.target.value);
                          if (errors.complainantGender) {
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.complainantGender;
                              return next;
                            });
                          }
                        }}
                        className={`w-full h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border font-medium ${
                          errors.complainantGender ? "border-red-500 bg-red-50 ring-1 ring-red-400" : "border-slate-300"
                        } ${getFieldHighlightClass("complainantGender")}`}
                        required
                      >
                        <option value="">-- Select --</option>
                        {GENDER_OPTIONS.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                      {errors.complainantGender && (
                        <p className="text-red-600 text-[10px] mt-0.5">{errors.complainantGender}</p>
                      )}
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Marital Status</label>
                      <select
                        value={complainantMaritalStatus}
                        onChange={(e) => setComplainantMaritalStatus(e.target.value)}
                        className={`w-full h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border border-slate-300 font-medium ${getFieldHighlightClass("complainantMaritalStatus")}`}
                      >
                        <option value="">Select</option>
                        {MARITAL_STATUS_OPTIONS.map((ms) => (
                          <option key={ms} value={ms}>
                            {ms}
                          </option>
                        ))}
                      </select>
                    </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.05fr_0.85fr_1.9fr] gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Category</label>
                      <select
                        value={complainantCategory}
                        title={complainantCategory}
                        onChange={(e) => setComplainantCategory(e.target.value)}
                        className="w-full h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border border-slate-300 font-medium"
                      >
                        {casteCategoryList.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Mobile Number (+91) <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        placeholder="10-digit mobile number"
                        value={complainantMobile}
                        onChange={(e) => {
                          const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                          setComplainantMobile(digitsOnly);
                          if (errors.complainantMobile && digitsOnly.length === 10) {
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.complainantMobile;
                              return next;
                            });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (
                            !/^\d$/.test(e.key) &&
                            !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                            !e.ctrlKey &&
                            !e.metaKey
                          ) {
                            e.preventDefault();
                          }
                        }}
                        className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 font-mono ${getFieldHighlightClass("complainantMobile")}`}
                        required
                      />
                      {errors.complainantMobile && (
                        <p className="text-red-600 text-[10px] mt-0.5">{errors.complainantMobile}</p>
                      )}
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Relation Type</label>
                      <select
                        value={complainantRelationType}
                        onChange={(e) => setComplainantRelationType(e.target.value)}
                        className={`w-full h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate overflow-hidden rounded-lg border border-slate-300 ${getFieldHighlightClass("complainantRelationType")}`}
                      >
                        {RELATION_TYPE_OPTIONS.map((rt) => (
                          <option key={rt} value={rt}>
                            {rt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 block">Relative Name</label>
                        <VoiceInputButton
                          onTranscript={(t) => setComplainantRelativeName(t)}
                          currentValue={complainantRelativeName}
                          fieldLabel="Relative Name"
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Father's or Husband's Full Name"
                        value={complainantRelativeName}
                        onChange={(e) => setComplainantRelativeName(e.target.value)}
                        className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 ${getFieldHighlightClass("complainantRelativeName")}`}
                      />
                    </div>
                    </div>
                  </div>

                  {/* Comprehensive Age Panel with Reset */}
                  <div className={`p-3.5 rounded-xl border space-y-3 transition-colors ${
                    errors.complainantAge ? "bg-red-50/50 border-red-500 ring-1 ring-red-400" : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 uppercase text-[11px] flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-blue-600" />
                        Age &amp; Date of Birth Particulars <span className="text-red-600">*</span>
                      </span>
                      <button
                        type="button"
                        onClick={handleResetAge}
                        className="text-[11px] font-bold text-red-600 hover:text-red-800 flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset Age
                      </button>
                    </div>
                    {errors.complainantAge && (
                      <p className="text-red-600 text-[11px] font-bold flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{errors.complainantAge}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap items-end gap-3">
                      {/* Date of Birth */}
                      <div className="w-full sm:w-[180px] shrink-0">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] text-slate-500 block whitespace-nowrap">Date of Birth (DOB)</span>
                          <span className="text-[10px] text-slate-400 font-semibold whitespace-nowrap">(Max: Today)</span>
                        </div>
                        <div className="mt-1">
                          <DatePickerDDMMYYYY
                            value={complainantDob}
                            max={maxAllowedFirDate}
                            onChange={(e) => handleComplainantDobChange(e.target.value)}
                            placeholder="DD/MM/YYYY"
                            size="sm"
                          />
                        </div>
                      </div>

                      {/* Year of Birth */}
                      <div className="w-full sm:w-[92px] shrink-0">
                        <span className="text-[11px] text-slate-500 block whitespace-nowrap">Year of Birth</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={1900}
                          max={new Date().getFullYear()}
                          placeholder="YYYY"
                          value={complainantYearOfBirth}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => handleComplainantYearChange(e.target.value)}
                          className="w-full mt-1 p-2 rounded border border-slate-300 font-mono text-xs text-center"
                        />
                      </div>

                      {/* Age in Years */}
                      <div className="w-full sm:w-[82px] shrink-0">
                        <span className="text-[11px] text-slate-500 block whitespace-nowrap" title="Age in Years">
                          Age in Years
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="125"
                          placeholder="Yrs"
                          value={complainantAge}
                          onKeyDown={(e) => {
                            if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                          }}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "");
                            if (!val) {
                              setComplainantAge("");
                              return;
                            }
                            const num = Math.max(0, parseInt(val, 10));
                            setComplainantAge(String(num));
                            if (errors.complainantAge) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next.complainantAge;
                                return next;
                              });
                            }
                            const curYear = new Date().getFullYear();
                            const calcYear = curYear - num;
                            if (calcYear >= 1900) {
                              setComplainantYearOfBirth(String(calcYear));
                              if (complainantDob) {
                                const parts = complainantDob.split("-");
                                if (parts.length === 3) {
                                  const updatedDob = `${calcYear}-${parts[1]}-${parts[2]}`;
                                  const todayIso = getNowLocal().date;
                                  setComplainantDob(updatedDob > todayIso ? todayIso : updatedDob);
                                }
                              }
                            }
                            updateComplainantAgeRange(num);
                          }}
                          className={`w-full mt-1 p-2 rounded border border-slate-300 font-mono text-xs text-center ${getFieldHighlightClass("complainantAge")}`}
                        />
                      </div>

                      {/* Age in Months */}
                      <div className="w-full sm:w-[90px] shrink-0">
                        <span className="text-[11px] text-slate-500 block whitespace-nowrap" title="Age in Months">
                          Age in Months
                        </span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="11"
                          placeholder="0-11"
                          value={complainantAgeMonths}
                          onKeyDown={(e) => {
                            if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                          }}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "");
                            setComplainantAgeMonths(val ? String(Math.max(0, Math.min(11, parseInt(val, 10)))) : "");
                          }}
                          className="w-full mt-1 p-2 rounded border border-slate-300 font-mono text-xs text-center"
                        />
                      </div>

                      {/* Age Range */}
                      <div className="w-full sm:w-[220px] shrink-0">
                        <span className="text-[11px] text-slate-500 block whitespace-nowrap">Age Range</span>
                        <select
                          value={complainantAgeRange}
                          onChange={(e) => setComplainantAgeRange(e.target.value)}
                          className="w-full mt-1 p-2 rounded border border-slate-300 text-xs font-medium"
                        >
                          <option value="Not Specified">Not Specified</option>
                          <option value="Under 18 (Minor / Child)">Under 18 (Minor / Child)</option>
                          <option value="18 - 30 Years (Young Adult)">18 - 30 Years (Young Adult)</option>
                          <option value="31 - 50 Years (Middle Age)">31 - 50 Years (Middle Age)</option>
                          <option value="51 - 60 Years (Senior)">51 - 60 Years (Senior)</option>
                          <option value="Above 60 Years (Elderly / Senior Citizen)">
                            Above 60 Years (Elderly)
                          </option>
                        </select>
                      </div>

                      {/* Aliases / Nicknames */}
                      <div className="w-full lg:flex-1 lg:min-w-[240px]">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-800 uppercase text-[11px]">
                            Aliases / Nicknames (उपनाम)
                          </span>
                          <VoiceInputButton
                            onTranscript={(t) => setTempAlias(t)}
                            currentValue={tempAlias}
                            fieldLabel="Alias / Nickname"
                            iconOnly={true}
                          />
                        </div>
                        <div className="mt-1 flex gap-2">
                          <input
                            type="text"
                            placeholder="Alias / Nickname"
                            value={tempAlias}
                            onChange={(e) => setTempAlias(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                handleAddAlias();
                              }
                            }}
                            className="flex-1 p-2 rounded border border-slate-300 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleAddAlias}
                            className="text-xs bg-slate-700 text-white shrink-0 px-3"
                          >
                            Add Alias
                          </Button>
                        </div>
                      </div>
                    </div>

                    {/* Added Aliases List */}
                    {complainantAliases.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-600 uppercase">
                          Added Aliases ({complainantAliases.length}):
                        </span>
                        {complainantAliases.map((a, idx) => (
                          <span
                            key={a.id || idx}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold text-slate-800 shadow-sm"
                          >
                            <span className="text-slate-400 font-mono text-[10px]">#{idx + 1}</span>
                            <span>{a.aliasName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setComplainantAliases(complainantAliases.filter((_, i) => i !== idx))
                              }
                              className="text-slate-400 hover:text-red-600 transition-colors ml-1 p-0.5 rounded hover:bg-slate-100"
                              title="Remove alias"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-800 pt-1">
                    <input
                      type="checkbox"
                      checked={complainantSameAsVictim}
                      onChange={(e) => handleToggleComplainantSameAsVictim(e.target.checked)}
                      className="rounded text-blue-600 w-4 h-4"
                    />
                    <span>Complainant is also the Victim in this offence (शिकायतकर्ता ही इस अपराध में पीड़ित है)</span>
                  </label>
                </div>

                {/* 2. Address Details */}
                <div className="pt-4 border-t border-slate-200">
                  <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                    Address Details (पते का विवरण)
                  </h4>
                  <div>
                    <h5 className="font-bold text-slate-800 uppercase text-[11px] mb-2 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-blue-600" />
                      Permanent Address (स्थाई पता)
                    </h5>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">House / Flat No.</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermHouseNo(t)}
                            currentValue={permHouseNo}
                            fieldLabel="House No"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="House No."
                          value={permHouseNo}
                          onChange={(e) => setPermHouseNo(e.target.value)}
                          className={`w-full p-2 rounded border border-slate-300 ${getFieldHighlightClass("permHouseNo")}`}
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">Street / Gali</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermStreet(t)}
                            currentValue={permStreet}
                            fieldLabel="Street"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="Street Name"
                          value={permStreet}
                          onChange={(e) => setPermStreet(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">Colony / Area</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermColony(t)}
                            currentValue={permColony}
                            fieldLabel="Colony / Sector"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="Colony / Sector"
                          value={permColony}
                          onChange={(e) => setPermColony(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">Village / City *</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermCity(t)}
                            currentValue={permCity}
                            fieldLabel="Village / City"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={permCity}
                          onChange={(e) => setPermCity(e.target.value)}
                          className={`w-full p-2 rounded border border-slate-300 ${getFieldHighlightClass("permCity")}`}
                          required
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">Tehsil / Sub-Division</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermTehsil(t)}
                            currentValue={permTehsil}
                            fieldLabel="Tehsil"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={permTehsil}
                          onChange={(e) => setPermTehsil(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">Police Station</label>
                          <VoiceInputButton
                            onTranscript={(t) => setPermPs(t)}
                            currentValue={permPs}
                            fieldLabel="Police Station"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={permPs}
                          onChange={(e) => setPermPs(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">
                            District <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(t) => {
                              setPermDistrict(t);
                              if (errors.permDistrict) {
                                setErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.permDistrict;
                                  return next;
                                });
                              }
                            }}
                            currentValue={permDistrict}
                            fieldLabel="District"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={permDistrict}
                          onChange={(e) => {
                            setPermDistrict(e.target.value);
                            if (errors.permDistrict) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next.permDistrict;
                                return next;
                              });
                            }
                          }}
                          className={`w-full p-2 rounded border font-semibold ${
                            errors.permDistrict ? "border-red-500 bg-red-50 ring-1 ring-red-400" : "border-slate-300"
                          } ${getFieldHighlightClass("permDistrict")}`}
                          required
                        />
                        {errors.permDistrict && (
                          <p className="text-red-600 text-[10px] mt-0.5">{errors.permDistrict}</p>
                        )}
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700 block">
                            State <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(t) => {
                              setPermState(t);
                              if (errors.permState) {
                                setErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.permState;
                                  return next;
                                });
                              }
                            }}
                            currentValue={permState}
                            fieldLabel="State"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={permState}
                          onChange={(e) => {
                            setPermState(e.target.value);
                            if (errors.permState) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next.permState;
                                return next;
                              });
                            }
                          }}
                          className={`w-full p-2 rounded border font-semibold ${
                            errors.permState ? "border-red-500 bg-red-50 ring-1 ring-red-400" : "border-slate-300"
                          } ${getFieldHighlightClass("permState")}`}
                          required
                        />
                        {errors.permState && (
                          <p className="text-red-600 text-[10px] mt-0.5">{errors.permState}</p>
                        )}
                      </div>
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          placeholder="6-digit pincode"
                          value={permPincode}
                          onChange={(e) => setPermPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          onKeyDown={(e) => {
                            if (
                              !/^\d$/.test(e.key) &&
                              !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                              !e.ctrlKey &&
                              !e.metaKey
                            ) {
                              e.preventDefault();
                            }
                          }}
                          className="w-full p-2 rounded border border-slate-300 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800 text-xs">
                      <input
                        type="checkbox"
                        checked={presentSameAsPerm}
                        onChange={(e) => setPresentSameAsPerm(e.target.checked)}
                        className="rounded text-blue-600"
                      />
                      <span>Present Address is same as Permanent Address</span>
                    </label>

                    {!presentSameAsPerm && (
                      <div className="mt-3 bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
                        <h5 className="font-bold text-slate-700 uppercase text-[10px]">Present Address Details</h5>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">House / Flat No.</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresHouseNo(t)}
                                currentValue={presHouseNo}
                                fieldLabel="Present House No"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="House No."
                              value={presHouseNo}
                              onChange={(e) => setPresHouseNo(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">Street / Gali</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresStreet(t)}
                                currentValue={presStreet}
                                fieldLabel="Present Street"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="Street Name"
                              value={presStreet}
                              onChange={(e) => setPresStreet(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">Colony / Area</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresColony(t)}
                                currentValue={presColony}
                                fieldLabel="Present Colony"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="Colony / Sector"
                              value={presColony}
                              onChange={(e) => setPresColony(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">Village / City</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresCity(t)}
                                currentValue={presCity}
                                fieldLabel="Present City"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="City / Village"
                              value={presCity}
                              onChange={(e) => setPresCity(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">Tehsil / Sub-Division</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresTehsil(t)}
                                currentValue={presTehsil}
                                fieldLabel="Present Tehsil"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="Tehsil"
                              value={presTehsil}
                              onChange={(e) => setPresTehsil(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">Police Station</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresPs(t)}
                                currentValue={presPs}
                                fieldLabel="Present Police Station"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="Police Station"
                              value={presPs}
                              onChange={(e) => setPresPs(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">District</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresDistrict(t)}
                                currentValue={presDistrict}
                                fieldLabel="Present District"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="District"
                              value={presDistrict}
                              onChange={(e) => setPresDistrict(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label className="font-bold text-slate-700 block">State</label>
                              <VoiceInputButton
                                onTranscript={(t) => setPresState(t)}
                                currentValue={presState}
                                fieldLabel="Present State"
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              placeholder="State"
                              value={presState}
                              onChange={(e) => setPresState(e.target.value)}
                              className="w-full p-2 rounded border border-slate-300 bg-white"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              placeholder="6-digit pincode"
                              value={presPincode}
                              onChange={(e) => setPresPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                              onKeyDown={(e) => {
                                if (
                                  !/^\d$/.test(e.key) &&
                                  !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                                  !e.ctrlKey &&
                                  !e.metaKey
                                ) {
                                  e.preventDefault();
                                }
                              }}
                              className="w-full p-2 rounded border border-slate-300 bg-white font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Other Information & Identification */}
                <div className="pt-4 border-t border-slate-200">
                  <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                    <FileText className="w-3.5 h-3.5 text-purple-600" />
                    Other Information &amp; Identification (अन्य विवरण एवं पहचान पत्र)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Occupation</label>
                      <select
                        value={complainantOccupation}
                        onChange={(e) => setComplainantOccupation(e.target.value)}
                        className="w-full p-2 rounded border border-slate-300 bg-white"
                      >
                        <option value="Private Service">Private Service</option>
                        <option value="Government Employee">Government Employee</option>
                        <option value="Business / Trader">Business / Trader</option>
                        <option value="Farmer / Agriculture">Farmer / Agriculture</option>
                        <option value="Student">Student</option>
                        <option value="Homemaker">Homemaker</option>
                        <option value="Advocate / Legal">Advocate / Legal</option>
                        <option value="Doctor / Healthcare">Doctor / Healthcare</option>
                        <option value="Daily Wage / Worker">Daily Wage / Worker</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-bold text-slate-700 block">
                          Nationality <span className="text-red-600">*</span>
                        </label>
                        <VoiceInputButton
                          onTranscript={(t) => {
                            setComplainantNationality(t);
                            if (errors.complainantNationality) {
                              setErrors((prev) => {
                                const next = { ...prev };
                                delete next.complainantNationality;
                                return next;
                              });
                            }
                          }}
                          currentValue={complainantNationality}
                          fieldLabel="Nationality"
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="e.g. Indian"
                        value={complainantNationality}
                        onChange={(e) => {
                          setComplainantNationality(e.target.value);
                          if (errors.complainantNationality) {
                            setErrors((prev) => {
                              const next = { ...prev };
                              delete next.complainantNationality;
                              return next;
                            });
                          }
                        }}
                        className={`w-full p-2 rounded border bg-white font-semibold ${
                          errors.complainantNationality ? "border-red-500 bg-red-50 ring-1 ring-red-400" : "border-slate-300"
                        } ${getFieldHighlightClass("complainantNationality")}`}
                        required
                      />
                      {errors.complainantNationality && (
                        <p className="text-red-600 text-[10px] mt-0.5">{errors.complainantNationality}</p>
                      )}
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Aadhaar (UID) Number</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        placeholder="12-digit Aadhaar Number"
                        value={complainantUid}
                        onChange={(e) => setComplainantUid(e.target.value.replace(/\D/g, "").slice(0, 12))}
                        onKeyDown={(e) => {
                          if (
                            !/^\d$/.test(e.key) &&
                            !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                            !e.ctrlKey &&
                            !e.metaKey
                          ) {
                            e.preventDefault();
                          }
                        }}
                        className="w-full p-2 rounded border border-slate-300 bg-white font-mono"
                      />
                    </div>
                  </div>

                  {/* Passport Details */}
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <span className="font-bold text-slate-800 uppercase text-[11px] block mb-2">
                      Passport Details (if applicable)
                    </span>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[10px] text-slate-500 block">Passport Number</span>
                          <VoiceInputButton
                            onTranscript={(t) => setPassportNumber(t)}
                            currentValue={passportNumber}
                            fieldLabel="Passport Number"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="e.g. Z1234567"
                          value={passportNumber}
                          onChange={(e) => setPassportNumber(e.target.value)}
                          className="w-full p-1.5 rounded border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block mb-0.5">Date of Issue</span>
                        <DatePickerDDMMYYYY
                          value={passportIssueDate}
                          max={maxAllowedFirDate}
                          onChange={(e) => setPassportIssueDate(e.target.value)}
                          placeholder="DD/MM/YYYY"
                          size="sm"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[10px] text-slate-500 block">Place of Issue</span>
                          <VoiceInputButton
                            onTranscript={(t) => setPassportIssuePlace(t)}
                            currentValue={passportIssuePlace}
                            fieldLabel="Place of Issue"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="e.g. Delhi"
                          value={passportIssuePlace}
                          onChange={(e) => setPassportIssuePlace(e.target.value)}
                          className="w-full p-1.5 rounded border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Identification Documents Repeatable Table */}
                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 space-y-3">
                    <label className="font-bold text-slate-800 block text-[11px] uppercase">
                      Identification Documents
                    </label>
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end">
                      <div className="md:col-span-5">
                        <span className="text-[10px] text-slate-500 block mb-0.5">ID Type</span>
                        <select
                          value={tempIdType}
                          onChange={(e) => setTempIdType(e.target.value)}
                          className="w-full p-1.5 rounded border border-slate-300 bg-white"
                        >
                          {IDENTIFICATION_TYPE_OPTIONS.map((idType) => (
                            <option key={idType} value={idType}>
                              {idType}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="md:col-span-5">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[10px] text-slate-500 block">ID Number</span>
                          <VoiceInputButton
                            onTranscript={(t) => setTempIdNumber(t)}
                            currentValue={tempIdNumber}
                            fieldLabel="ID Number"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          inputMode={tempIdType === "Aadhar Card" ? "numeric" : "text"}
                          maxLength={tempIdType === "Aadhar Card" ? 12 : undefined}
                          placeholder={tempIdType === "Aadhar Card" ? "12-digit Aadhaar Number" : "e.g. DL-04201100234"}
                          value={tempIdNumber}
                          onChange={(e) => {
                            if (tempIdType === "Aadhar Card") {
                              setTempIdNumber(e.target.value.replace(/\D/g, "").slice(0, 12));
                            } else {
                              setTempIdNumber(e.target.value);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (
                              tempIdType === "Aadhar Card" &&
                              !/^\d$/.test(e.key) &&
                              !["Backspace", "Delete", "ArrowLeft", "ArrowRight", "Tab", "Enter"].includes(e.key) &&
                              !e.ctrlKey &&
                              !e.metaKey
                            ) {
                              e.preventDefault();
                            }
                          }}
                          className="w-full p-1.5 rounded border border-slate-300 bg-white font-mono"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleAddIdentification}
                          className="w-full text-xs bg-slate-800 text-white"
                        >
                          Add ID
                        </Button>
                      </div>
                    </div>

                    {identificationsList.length > 0 && (
                      <div className="overflow-x-auto border border-slate-200 rounded">
                        <table className="w-full text-left text-xs bg-white">
                          <thead className="bg-slate-100 font-bold border-b border-slate-200">
                            <tr>
                              <th className="p-2 w-12">S.No.</th>
                              <th className="p-2">ID Type</th>
                              <th className="p-2">ID Number</th>
                              <th className="p-2 w-16 text-center">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {identificationsList.map((idItem, idx) => (
                              <tr key={idItem.id}>
                                <td className="p-2 font-bold text-slate-500">{idx + 1}</td>
                                <td className="p-2 font-semibold">{idItem.idType}</td>
                                <td className="p-2 font-mono">{idItem.idNumber}</td>
                                <td className="p-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setIdentificationsList(identificationsList.filter((_, i) => i !== idx))
                                    }
                                    className="text-red-500 hover:text-red-700"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Victim Information Section (Merged into Tab 3) */}
            <InlineVictimSection
              victimsList={victimsList}
              onAddVictim={handleAddVictim}
              onUpdateVictim={handleUpdateVictim}
              onDeleteVictim={handleDeleteVictim}
              onLinkComplainantAsVictim={handleLinkComplainantAsVictim}
              autofillComplainantData={victimAutofillData}
              autofillTrigger={victimAutofillTrigger}
            />
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: FIR CONTENT (10,000 CHAR LIMIT & COUNTER - NO VOICE BUTTONS) */}
        {/* ========================================================================= */}
        {activeTab === "fir_content" && (
          <div className="space-y-4 animate-in fade-in-30">
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center">
                  FIR Contents <span className="text-red-600 ml-1">*</span>
                </CardTitle>
                <div className="flex items-center gap-3">
                  <VoiceInputButton
                    onTranscript={(t) =>
                      setFirContentText((prev) => (prev ? prev + " " + t : t))
                    }
                    currentValue={firContentText}
                    fieldLabel="FIR Contents"
                  />
                  <span
                    className={`text-[11px] font-mono font-bold ${
                      firContentText.length > 9500 ? "text-red-600" : "text-slate-500"
                    }`}
                  >
                    {firContentText.length} / 10,000 characters
                  </span>
                  {firContentText.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFirContentText("")}
                      className="text-[11px] text-red-600 hover:underline font-semibold"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                <div>
                  <AutoSuggestField
                    as="textarea"
                    rows={12}
                    entryType="FIR_CONTENT"
                    maxLength={10000}
                    placeholder="Enter verbatim complaint statement / written complaint contents as received from complainant. FIR content is statutory and mandatory u/s 173 BNSS."
                    value={firContentText}
                    onChange={(val) => setFirContentText(val)}
                    inputClassName={`font-serif leading-relaxed text-xs focus:ring-2 focus:ring-blue-500 ${getFieldHighlightClass("firContentText")}`}
                    enableGhost={false}
                    showAcceptBadge={false}
                    required
                  />
                  {errors.fir_content && (
                    <p className="text-red-600 text-[11px] font-bold mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> {errors.fir_content}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">
                      Brief Facts / Case Summary (For Police Records)
                    </label>
                    <div className="flex items-center gap-2">
                      <VoiceInputButton
                        onTranscript={(t) =>
                          setBriefFacts((prev) => (prev ? prev + " " + t : t))
                        }
                        currentValue={briefFacts}
                        fieldLabel="Brief Facts"
                        iconOnly={true}
                      />
                      <span className="text-[10px] font-mono text-slate-400">
                        {briefFacts.length} chars
                      </span>
                    </div>
                  </div>
                  <AutoSuggestField
                    as="textarea"
                    rows={3}
                    entryType="BRIEF_FACTS"
                    placeholder="Short summary of facts for investigation assignment and monitoring"
                    value={briefFacts}
                    onChange={(val) => setBriefFacts(val)}
                    inputClassName={`text-xs ${getFieldHighlightClass("briefFacts")}`}
                    enableGhost={false}
                    showAcceptBadge={false}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">
                      Reasons for Delay in reporting by Complainant / Informant (Printed Section 8)
                    </label>
                    <VoiceInputButton
                      onTranscript={(t) =>
                        setReasonsForDelay((prev) => (prev ? prev + " " + t : t))
                      }
                      currentValue={reasonsForDelay}
                      fieldLabel="Reasons for Delay"
                      iconOnly={true}
                    />
                  </div>
                  <AutoSuggestField
                    as="textarea"
                    rows={2}
                    entryType="DELAY_REASONS"
                    placeholder="If any delay occurred in reporting, record the specific reason here (e.g. hospitalization, medical examination, threat by accused, delay in discovering theft)"
                    value={reasonsForDelay}
                    onChange={(val) => setReasonsForDelay(val)}
                    inputClassName="text-xs"
                    enableGhost={false}
                    showAcceptBadge={false}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Action Taken Card (Merged from former Tab 5) */}
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader
                className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2"
                style={{ backgroundColor: "#ffffff" }}
              >
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center shrink-0">
                  Statutory Action Taken u/s 173 BNSS
                </CardTitle>

                {/* Secret / Invisible FIR Toggle */}
                <div className="flex flex-col items-start gap-0.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-bold text-purple-900 whitespace-nowrap">
                      Do you need to keep FIR Secret / Invisible?
                    </span>
                    <div className="flex items-center gap-3 text-slate-900">
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
                        <input
                          type="radio"
                          name="secretFir"
                          checked={isSecretFir}
                          onChange={() => setIsSecretFir(true)}
                          className="text-purple-600"
                        />
                        <span className="text-slate-900">Yes</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
                        <input
                          type="radio"
                          name="secretFir"
                          checked={!isSecretFir}
                          onChange={() => setIsSecretFir(false)}
                          className="text-purple-600"
                        />
                        <span className="text-slate-900">No</span>
                      </label>
                    </div>
                  </div>
                  <span className="text-[11px] text-purple-700 leading-tight">
                    For POCSO, sexual offences, national security, or sensitive organized crime
                  </span>
                </div>
              </CardHeader>
              <CardContent className="p-4 space-y-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                {/* Action Taken Options */}
                <div>
                  <div
                    className={`flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 py-1 transition-all ${
                      errors.actionType
                        ? "mandatory-glow-error border border-red-500 bg-red-50/40 ring-1 ring-red-400 rounded-lg px-3 py-2.5"
                        : ""
                    }`}
                  >
                    <label className="font-bold text-slate-700 whitespace-nowrap shrink-0">
                      Action Taken by Station House Officer (SHO) <span className="text-red-600">*</span>
                    </label>
                    <div
                      className={`flex flex-wrap lg:flex-nowrap items-center gap-x-8 gap-y-2 lg:flex-1 ${
                        isZeroFirMode ? "lg:justify-start lg:ml-6" : "lg:justify-around"
                      }`}
                    >
                      {actionTakenList
                        .filter((opt) => (isZeroFirMode ? opt === "Transferred" : isSho || opt !== "Investigation/Assign IO"))
                        .map((opt) => (
                        <label
                          key={opt}
                          className={`flex items-center gap-2 cursor-pointer whitespace-nowrap transition-colors ${
                            actionType === opt
                              ? "text-blue-950 font-bold"
                              : errors.actionType
                              ? "text-red-900 hover:text-red-700"
                              : "text-slate-800 hover:text-slate-950"
                          }`}
                        >
                          <input
                            type="radio"
                            name="actionType"
                            value={opt}
                            checked={actionType === opt}
                            onChange={() => {
                              setActionType(opt);
                              if (errors.actionType) {
                                setErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.actionType;
                                  return next;
                                });
                              }
                            }}
                            className="text-blue-600"
                            required
                          />
                          <span className="text-xs">{opt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                  {errors.actionType && (
                    <p className="text-red-600 text-xs font-bold mt-1.5 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{errors.actionType}</span>
                    </p>
                  )}
                </div>

                {/* IO Assignment Box */}
                {actionType === "Investigation/Assign IO" && (
                  isSho ? (
                    <div className="pt-3 border-t border-slate-200/70 space-y-2.5 animate-in fade-in-30">
                      {/* FIR-03 fix: empty-station-roster guidance. Without this the
                          Register FIR button stays disabled with no visible reason. */}
                      {!ioRosterLoading && !ioRosterError && ioRoster.length === 0 && (
                        <div className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 animate-in fade-in-30">
                          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                          <div className="text-xs leading-relaxed">
                            <p className="font-bold">No eligible investigating officer in this station&apos;s roster.</p>
                            <p className="mt-0.5">
                              Registration cannot proceed with &quot;Investigation/Assign IO&quot; until an eligible officer is seeded in the
                              roster. Choose{" "}
                              <button
                                type="button"
                                onClick={() => {
                                  setActionType("Self Investigation");
                                  setErrors((prev) => {
                                    const next = { ...prev };
                                    delete next.assignedIoId;
                                    return next;
                                  });
                                }}
                                className="underline font-bold hover:text-amber-950"
                              >
                                &quot;Self Investigation&quot;
                              </button>{" "}
                              to register the FIR under your own supervision.
                            </p>
                          </div>
                        </div>
                      )}
                      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                          <label className="font-bold text-blue-900 text-xs whitespace-nowrap shrink-0">
                            Select Investigating Officer (IO)
                          </label>
                          <div className="w-full sm:w-[310px] shrink-0">
                            <select
                              value={assignedIoId}
                              onChange={(e) => setAssignedIoId(e.target.value)}
                              className="w-full h-9 px-2.5 py-2 leading-normal whitespace-nowrap truncate rounded-lg border border-blue-300 bg-white font-semibold text-xs"
                            >
                              <option value="">-- Select Investigating Officer --</option>
                              {ioRosterLoading && <option disabled>Loading officers…</option>}
                              {ioRosterError && <option disabled>{ioRosterError}</option>}
                              {!ioRosterLoading && !ioRosterError && ioRoster.length === 0 && <option disabled>No eligible officers</option>}
                              {ioRoster.map((eo) => (
                                <option key={eo.id} value={eo.id}>
                                  {eo.name} ({formatPoliceRank(eo.rank)}) - UPC: {eo.pno}
                                </option>
                              ))}
                            </select>
                            {errors.assignedIoId && <p role="alert" className="text-xs text-red-700 mt-1">{errors.assignedIoId}</p>}
                          </div>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 lg:flex-1 lg:justify-end min-w-0">
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-xs text-slate-700 font-semibold whitespace-nowrap">Directions / Guidelines to IO</span>
                            <VoiceInputButton
                              onTranscript={(t) => setAssignedDirections((prev) => (prev ? prev + " " + t : t))}
                              currentValue={assignedDirections}
                              fieldLabel="Directions to IO"
                              iconOnly={true}
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Directions / Guidelines to IO"
                            value={assignedDirections}
                            onChange={(e) => setAssignedDirections(e.target.value)}
                            className="w-full lg:flex-1 lg:max-w-[340px] h-9 px-2.5 rounded-lg border border-blue-300 bg-white text-xs min-w-0"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-50/90 border border-amber-300 p-3.5 rounded-lg space-y-2 animate-in fade-in-30">
                      <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold text-amber-900">
                              Statutory Authority (PPR Rule 22.48 / 22.49)
                            </h4>
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-200 text-amber-900">
                              Pending SHO Assignment
                            </span>
                          </div>
                          <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                            The <strong>Station House Officer (SHO)</strong> or a superior officer assigns the Investigating Officer (IO) after review.
                          </p>
                          <p className="text-[11px] text-amber-700 italic mt-1">
                            This FIR will be registered with IO pending allocation and placed in the SHO&apos;s supervisory queue.
                          </p>
                        </div>
                      </div>
                    </div>
                  )
                )}

                {/* Refused Reason Box */}
                {actionType === "Refused" && (
                  <div className="bg-amber-50/70 p-3 rounded-lg border border-amber-200 space-y-2 animate-in fade-in-30">
                    <div className="flex items-center justify-between">
                      <label className="font-bold text-amber-900 block text-xs">
                        Reason for Refusal of Investigation u/s 173(1) BNSS
                      </label>
                      <VoiceInputButton
                        onTranscript={(t) => setRefusedReason((prev) => (prev ? prev + " " + t : t))}
                        currentValue={refusedReason}
                        fieldLabel="Reason for Refusal"
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. Offence purely of non-cognizable civil dispute / No sufficient ground..."
                      value={refusedReason}
                      onChange={(e) => setRefusedReason(e.target.value)}
                      className="w-full p-2.5 rounded-lg border border-amber-300 bg-white text-xs"
                    />
                  </div>
                )}

                {/* Transferred PS Details Box */}
                {(actionType === "Transferred" || isZeroFirMode) && (
                  <div className="bg-amber-50/70 p-3 rounded-lg border border-amber-200 space-y-2.5 animate-in fade-in-30">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-bold text-amber-900 block text-xs">
                        {isZeroFirMode
                          ? "Zero FIR Transfer Destination (Optional — leave blank to keep Pending)"
                          : "Transferred Police Station & District (Zero FIR)"}
                      </label>
                      {isZeroFirMode && (
                        <div className="flex items-center gap-3 text-xs font-semibold text-slate-700">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="radio"
                              checked={zeroFirTransferType === "INTRA_STATE"}
                              onChange={() => {
                                setZeroFirTransferType("INTRA_STATE");
                                setZeroFirTargetState("Haryana");
                                setZeroFirTargetPs("");
                              }}
                            />
                            Within State (Haryana)
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input
                              type="radio"
                              checked={zeroFirTransferType === "OUT_OF_STATE"}
                              onChange={() => {
                                setZeroFirTransferType("OUT_OF_STATE");
                                setZeroFirTargetState("");
                                setZeroFirTargetDistrict("");
                                setZeroFirTargetPs("");
                              }}
                            />
                            Out of State
                          </label>
                        </div>
                      )}
                    </div>
                    {isZeroFirMode && zeroFirTransferType === "INTRA_STATE" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <span className="text-[10px] text-slate-500 block mb-1">District (Haryana)</span>
                          <select
                            value={zeroFirTargetDistrict}
                            onChange={(e) => {
                              setZeroFirTargetDistrict(e.target.value);
                              setZeroFirTargetPs("");
                              setTransferredDistrict(e.target.value);
                              setTransferredPs("");
                            }}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs font-medium"
                          >
                            <option value="">Select District (Optional)</option>
                            {stateStations.districts.map((d) => (
                              <option key={d} value={d}>{d}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block mb-1">Police Station</span>
                          <select
                            value={zeroFirTargetPs}
                            onChange={(e) => {
                              setZeroFirTargetPs(e.target.value);
                              setTransferredPs(e.target.value);
                            }}
                            disabled={!zeroFirTargetDistrict}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs font-medium disabled:opacity-60"
                          >
                            <option value="">Select Police Station</option>
                            {(stateStations.byDistrict[zeroFirTargetDistrict] || []).map((ps) => (
                              <option key={ps} value={ps}>{ps}</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ) : isZeroFirMode && zeroFirTransferType === "OUT_OF_STATE" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <span className="text-[10px] text-slate-500 block mb-1">State</span>
                          <input
                            type="text"
                            placeholder="e.g. Delhi / Uttar Pradesh"
                            value={zeroFirTargetState}
                            onChange={(e) => setZeroFirTargetState(e.target.value)}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block mb-1">District</span>
                          <input
                            type="text"
                            placeholder="Target District"
                            value={zeroFirTargetDistrict}
                            onChange={(e) => {
                              setZeroFirTargetDistrict(e.target.value);
                              setTransferredDistrict(e.target.value);
                            }}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block mb-1">Police Station</span>
                          <input
                            type="text"
                            placeholder="Target Police Station Name"
                            value={zeroFirTargetPs}
                            onChange={(e) => {
                              setZeroFirTargetPs(e.target.value);
                              setTransferredPs(e.target.value);
                            }}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <span className="text-[10px] text-slate-500 block mb-1">PS Address / Forwarding Details</span>
                          <input
                            type="text"
                            placeholder="Optional full address, SHO contact, or forwarding memo details..."
                            value={zeroFirTargetAddress}
                            onChange={(e) => setZeroFirTargetAddress(e.target.value)}
                            className="w-full p-2 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] text-slate-500">Transferred Police Station</span>
                            <VoiceInputButton
                              onTranscript={(t) => setTransferredPs(t)}
                              currentValue={transferredPs}
                              fieldLabel="Transferred Police Station"
                              iconOnly={true}
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Transferred Police Station Name"
                            value={transferredPs}
                            onChange={(e) => setTransferredPs(e.target.value)}
                            className="w-full p-2.5 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] text-slate-500">Transferred District</span>
                            <VoiceInputButton
                              onTranscript={(t) => setTransferredDistrict(t)}
                              currentValue={transferredDistrict}
                              fieldLabel="Transferred District"
                              iconOnly={true}
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Transferred District"
                            value={transferredDistrict}
                            onChange={(e) => setTransferredDistrict(e.target.value)}
                            className="w-full p-2.5 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: ACCUSED (DIRECT INLINE ENTRY & RECORDED LIST) */}
        {/* ========================================================================= */}
        {activeTab === "accused" && (
          <div className="space-y-4 animate-in fade-in-30">
            {errors.accused && (
              <div className="p-3 bg-red-50 border border-red-300 rounded-xl text-red-700 flex items-center gap-2 font-semibold text-xs shadow-xs">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                <span>{errors.accused}</span>
              </div>
            )}
            <InlineAccusedSection
              accusedList={accusedList}
              isAccusedKnown={isAccusedKnown}
              setIsAccusedKnown={setIsAccusedKnown}
              accusedMoreThan={accusedMoreThan}
              setAccusedMoreThan={setAccusedMoreThan}
              onAddAccused={handleAddAccused}
              onUpdateAccused={handleUpdateAccused}
              onDeleteAccused={handleDeleteAccused}
              hasValidationErrors={Boolean(errors.accused)}
              validationErrorMsg={errors.accused}
            />
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: PROPERTY, HURT DETAILS & SIGNATURE (MERGED PANEL) */}
        {/* ========================================================================= */}
        {(activeTab === "property" || (activeTab as string) === "signature") && (
          <div className="space-y-4 animate-in fade-in-30">
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Particulars of Properties of Interest
                </CardTitle>
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
                  <div className="font-mono text-xs font-bold text-red-900 bg-red-50 border border-red-200 px-2.5 py-1 rounded whitespace-nowrap">
                    Total Value: ₹{propertiesList.reduce((acc, p) => acc + (Number(p.estimatedValue) || 0), 0).toLocaleString("en-IN")}/-
                  </div>
                  {!showAddPropertyForm && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowAddPropertyForm(true)}
                      className="bg-[#0b192c] hover:bg-slate-800 text-white text-xs min-h-[44px] sm:min-h-0 sm:h-7 px-3.5 sm:px-3 inline-flex items-center gap-1 shadow-xs whitespace-nowrap shrink-0"
                    >
                      <span>Add New</span>
                    </Button>
                  )}
                </div>
              </CardHeader>
              {(propertiesList.length > 0 || showAddPropertyForm) && (
              <CardContent className="p-4 space-y-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                {/* Properties Table - with Nature of Property column */}
                {propertiesList.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-100 font-bold border-b border-slate-200">
                        <tr>
                          <th className="p-2.5 w-12">S.No.</th>
                          <th className="p-2.5">Category</th>
                          <th className="p-2.5">Type</th>
                          <th className="p-2.5">Nature of Property</th>
                          <th className="p-2.5">Description</th>
                          <th className="p-2.5 text-right">Est. Value (₹)</th>
                          <th className="p-2.5 w-16 text-center">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {propertiesList.map((prop, idx) => (
                          <tr key={prop.id} className="hover:bg-slate-50">
                            <td className="p-2.5 font-bold text-slate-500">{prop.srNo || idx + 1}</td>
                            <td className="p-2.5 font-semibold text-slate-900">{prop.propertyCategory}</td>
                            <td className="p-2.5 font-medium text-slate-700">{prop.propertyType}</td>
                            <td className="p-2.5 font-medium text-slate-700">{prop.natureOfProperty || ""}</td>
                            <td className="p-2.5 text-slate-700">{prop.description}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-red-900">
                              ₹{Number(prop.estimatedValue || 0).toLocaleString("en-IN")}
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setPropertiesList(propertiesList.filter((_, i) => i !== idx))}
                                className="text-red-500 hover:text-red-700"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Bottom Add New button when properties exist and form is hidden */}
                {!showAddPropertyForm && propertiesList.length > 0 && (
                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => setShowAddPropertyForm(true)}
                      className="bg-[#0b192c] hover:bg-slate-800 text-white text-xs px-3.5 py-1.5 inline-flex items-center gap-1.5 shadow-xs whitespace-nowrap min-h-[44px] sm:min-h-0"
                    >
                      <span>Add New</span>
                    </Button>
                  </div>
                )}

                {/* Add Property Form - Dependent Type Mapping, visible only when showAddPropertyForm is true */}
                {showAddPropertyForm && (
                  <div className={`space-y-3.5 animate-in fade-in-50 ${propertiesList.length > 0 ? "pt-3 border-t border-slate-200/70" : ""}`}>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <span className="text-[10px] text-slate-500 block mb-0.5">Property Category</span>
                        <select
                          value={tempPropCategory}
                          onChange={(e) => setTempPropCategory(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300 bg-white font-medium text-xs"
                        >
                          {PROPERTY_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 block mb-0.5">Property Type</span>
                        <select
                          value={tempPropType}
                          onChange={(e) => setTempPropType(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300 bg-white font-medium text-xs"
                        >
                          {(PROPERTY_TYPES_BY_CATEGORY[tempPropCategory] || []).map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 block mb-0.5">Nature of Property</span>
                        <select
                          value={tempPropNature}
                          onChange={(e) => setTempPropNature(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300 bg-white font-medium text-xs"
                        >
                          {NATURE_OF_PROPERTY_OPTIONS.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-500 block mb-0.5">Estimated Value (₹)</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="e.g. 45000"
                          value={tempPropValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === "" || Number(val) >= 0) setTempPropValue(val);
                          }}
                          className="w-full p-2 rounded border border-slate-300 bg-white font-mono text-xs"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-[10px] text-slate-500 block">
                            Description (Make, Model, Serial, Specs, Registration)
                          </span>
                          <VoiceInputButton
                            onTranscript={(t) => setTempPropDescription((prev) => (prev ? prev + " " + t : t))}
                            currentValue={tempPropDescription}
                            fieldLabel="Property Description"
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="e.g. Samsung Galaxy S23 Ultra, IMEI 3589410291..., Black Color"
                          value={tempPropDescription}
                          onChange={(e) => setTempPropDescription(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300 bg-white text-xs"
                        />
                      </div>

                      <div className="flex items-end gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleAddProperty}
                          className="flex-1 bg-[#0b192c] hover:bg-slate-800 text-white text-xs h-[38px]"
                        >
                          <Plus className="w-3.5 h-3.5 mr-1" />
                          Add Property
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setShowAddPropertyForm(false);
                            setTempPropDescription("");
                            setTempPropValue("");
                          }}
                          className="h-[38px] px-3 text-slate-600 border-slate-300 hover:bg-slate-100 text-xs"
                        >
                          Cancel
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </CardContent>
              )}
            </Card>

            {/* Hurt & Injury Details Card (Merged from former Tab 9) */}
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader
                className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs"
                style={{ backgroundColor: "#ffffff" }}
              >
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center whitespace-nowrap shrink-0">
                  Hurt &amp; Injury Details
                </CardTitle>

                {/* Inline Counts - Validated non-negative integers */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] font-bold text-red-900 whitespace-nowrap">Deceased</label>
                    <input
                      type="number"
                      min={0}
                      value={countDeceased}
                      onChange={(e) => handleHurtCountChange(setCountDeceased, e.target.value)}
                      className="w-[58px] h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 font-mono text-xs text-center font-bold"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] font-bold text-amber-900 whitespace-nowrap">Seriously Hurt</label>
                    <input
                      type="number"
                      min={0}
                      value={countSeriouslyHurt}
                      onChange={(e) => handleHurtCountChange(setCountSeriouslyHurt, e.target.value)}
                      className="w-[58px] h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 font-mono text-xs text-center font-bold"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] font-bold text-blue-900 whitespace-nowrap">Simple Hurt</label>
                    <input
                      type="number"
                      min={0}
                      value={countSimpleHurt}
                      onChange={(e) => handleHurtCountChange(setCountSimpleHurt, e.target.value)}
                      className="w-[58px] h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 font-mono text-xs text-center font-bold"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="text-[11px] font-bold text-slate-700 whitespace-nowrap">Non-Injured</label>
                    <input
                      type="number"
                      min={0}
                      value={countNonInjured}
                      onChange={(e) => handleHurtCountChange(setCountNonInjured, e.target.value)}
                      className="w-[58px] h-8 px-1.5 rounded-md border border-slate-300 bg-white text-slate-900 font-mono text-xs text-center font-bold"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCountDeceased("0");
                    setCountSeriouslyHurt("0");
                    setCountSimpleHurt("0");
                    setCountNonInjured("0");
                    setInjuryDescription("");
                  }}
                  className="text-[11px] text-red-600 hover:underline font-semibold cursor-pointer whitespace-nowrap shrink-0 self-start lg:self-auto"
                >
                  Clear Hurt Details
                </button>
              </CardHeader>
              <CardContent className="p-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                  <div className="w-full lg:flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Injury Description</label>
                      <VoiceInputButton
                        onTranscript={(t) => setInjuryDescription((prev) => (prev ? prev + " " + t : t))}
                        currentValue={injuryDescription}
                        fieldLabel="Injury Description"
                        iconOnly={true}
                      />
                    </div>
                    <AutoSuggestField
                      as="textarea"
                      rows={1}
                      entryType="INJURY"
                      placeholder="Details of physical injuries, wounds, fractures, MLR number, Hospital admitted"
                      value={injuryDescription}
                      onChange={(val) => setInjuryDescription(val)}
                      inputClassName="w-full h-10 p-2.5 rounded-lg border border-slate-300 bg-white text-xs overflow-hidden transition-[height] duration-75"
                      enableGhost={false}
                      showAcceptBadge={false}
                    />
                  </div>
                  <div className="w-full lg:w-[255px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Means / Weapon of Causing Injury
                    </label>
                    <select
                      value={weaponUsed}
                      onChange={(e) => setWeaponUsed(e.target.value)}
                      className="w-full h-10 px-2.5 py-2 leading-normal whitespace-nowrap truncate rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="Physical assault / Blunt">Physical assault / Blunt object</option>
                      <option value="Sharp weapon / Knife / Dagger">Sharp weapon / Knife / Dagger</option>
                      <option value="Firearm / Gun">Firearm / Gun</option>
                      <option value="Vehicular impact / Accident">Vehicular impact / Accident</option>
                      <option value="Poison / Chemical">Poison / Chemical</option>
                      <option value="Fire / Burns">Fire / Burns</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div className="w-full lg:w-auto shrink-0 flex flex-col lg:items-end">
                    <span className="font-bold text-slate-800 whitespace-nowrap mb-1">
                      Whether CCTV / Video Footage Available?
                    </span>
                    <div className="h-10 flex items-center gap-4 text-slate-900">
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
                        <input
                          type="radio"
                          name="footage"
                          checked={videoFootageAvailable}
                          onChange={() => setVideoFootageAvailable(true)}
                          className="text-blue-600"
                        />
                        <span>Yes</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
                        <input
                          type="radio"
                          name="footage"
                          checked={!videoFootageAvailable}
                          onChange={() => setVideoFootageAvailable(false)}
                          className="text-blue-600"
                        />
                        <span>No</span>
                      </label>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Signature & Authentication Section (Merged into Tab 6) */}
            <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
              <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200" style={{ backgroundColor: "#ffffff" }}>
                <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-blue-600" />
                  Signature &amp; Authentication
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Complainant Signature & Upload */}
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 block text-xs uppercase">
                        Informant / Complainant Verification
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          ref={complainantSigInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleSignatureImageUpload(e, "complainant")}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => complainantSigInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-300 bg-blue-50 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{complainantSigDataUrl ? "Replace" : "Upload (max 200 KB)"}</span>
                        </button>
                        {complainantSigDataUrl && (
                          <button
                            type="button"
                            onClick={() => {
                              setComplainantSigDataUrl("");
                              setComplainantSigError("");
                              if (complainantSigInputRef.current) complainantSigInputRef.current.value = "";
                            }}
                            className="text-[11px] text-red-600 hover:underline font-semibold cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Upload thumb impression / signature image (PNG/JPG/WEBP, max 200 KB) — saved to database.
                    </p>
                    {complainantSigError && (
                      <p role="alert" className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
                        {complainantSigError}
                      </p>
                    )}
                    <div className="h-36 border-2 border-dashed border-slate-300 rounded-lg flex flex-col items-center justify-center bg-white p-2 overflow-hidden">
                      {complainantSigDataUrl ? (
                        <img
                          src={complainantSigDataUrl}
                          alt="Complainant signature or thumb impression"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <>
                          <CheckCircle2 className="w-7 h-7 text-emerald-600 mb-1" />
                          <span className="text-xs font-semibold text-slate-700">
                            {complainantFirstName} {complainantLastName || ""}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5">
                            Verified via Grievance Portal / Written Complaint Endorsement
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Officer Signature Canvas, Upload & Details */}
                  <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 block text-xs uppercase">
                        Station House Officer (SHO) Digital Signature Pad
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          ref={officerSigInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleSignatureImageUpload(e, "officer")}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => officerSigInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-300 bg-blue-50 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                        >
                          <Upload className="w-3 h-3" />
                          <span>{officerSigDataUrl ? "Replace" : "Upload (max 200 KB)"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearSignature}
                          className="text-[11px] text-red-600 hover:underline font-semibold cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    {officerSigError && (
                      <p role="alert" className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">
                        {officerSigError}
                      </p>
                    )}

                    {/* Hardware Offline Indicator */}
                    <div className="flex items-center justify-between p-2 rounded bg-amber-50 border border-amber-200 text-[11px]">
                      <div className="flex items-center gap-1.5 text-amber-900 font-medium">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>
                        <span>Hardware Digitizer Pad: <strong>OFFLINE</strong></span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setHardwareOfflineNotice(!hardwareOfflineNotice)}
                        className="text-[10px] text-amber-800 underline font-semibold"
                      >
                        Connect / Retry
                      </button>
                    </div>

                    {hardwareOfflineNotice && (
                      <div className="text-[10px] text-amber-800 bg-amber-100/60 p-2 rounded border border-amber-200">
                        External USB signature pad device not detected on COM port. Please use on-screen canvas pad below or touchscreen stylus.
                      </div>
                    )}

                    {/* Canvas Signature Pad or Uploaded Image Preview */}
                    <div className="border border-slate-300 rounded-lg bg-white overflow-hidden shadow-2xs">
                      {officerSigDataUrl ? (
                        <div className="h-28 flex items-center justify-center p-2 bg-white">
                          <img
                            src={officerSigDataUrl}
                            alt="SHO signature or thumb impression"
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      ) : (
                        <canvas
                          ref={canvasRef}
                          width={460}
                          height={120}
                          onMouseDown={startDrawing}
                          onMouseMove={draw}
                          onMouseUp={stopDrawing}
                          onMouseLeave={stopDrawing}
                          onTouchStart={startDrawing}
                          onTouchMove={draw}
                          onTouchEnd={stopDrawing}
                          className="w-full h-28 cursor-crosshair block bg-white"
                        />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 text-center">
                      {officerSigDataUrl
                        ? "Uploaded signature/thumb image (saved to database on FIR submit)"
                        : "Draw signature above or upload PNG/JPG/WEBP (max 200 KB)"}
                    </p>

                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <div>
                        <span className="text-[10px] text-slate-500 block">Officer Name</span>
                        <input
                          type="text"
                          value={officerName}
                          onChange={(e) => setOfficerName(e.target.value)}
                          className="w-full p-2 rounded border border-slate-300 bg-white font-semibold text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <span className="text-[10px] text-slate-500 block">Rank</span>
                          <input
                            type="text"
                            value={officerRank}
                            onChange={(e) => setOfficerRank(e.target.value)}
                            className="w-full p-2 rounded border border-slate-300 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 block">Belt / UPC No.</span>
                          <input
                            type="text"
                            value={officerNumber}
                            onChange={(e) => setOfficerNumber(e.target.value)}
                            className="w-full p-2 rounded border border-slate-300 bg-white font-mono text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Validation Error Notice if active tab has missing mandatory fields */}
        {Object.keys(errors).length > 0 &&
          Object.keys(getTabValidationErrors(activeTab)).some((k) => k in errors) && (
            <div className="p-3 bg-red-50 border border-red-300 rounded-xl text-red-700 text-xs font-semibold flex items-center gap-2 shadow-xs animate-in fade-in-20">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                {t(
                  "आगे बढ़ने से पहले कृपया इस पैनल के सभी अनिवार्य फ़ील्ड (*) भरें।",
                  "Please fill all mandatory fields marked with * in this panel before proceeding."
                )}
              </span>
            </div>
          )}

        {/* MOBILE NON-OVERLAPPING BOTTOM ACTION BAR */}
        <div className="sm:hidden bg-white border border-slate-200 p-3 rounded-xl shadow-xs space-y-2.5">
          <div className="text-xs font-semibold text-slate-600">
            Step {currentTabIndex + 1} of {TAB_CONFIG.length}:{" "}
            <span className="text-slate-900 font-bold">{TAB_CONFIG[currentTabIndex].label}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentTabIndex === 0}
              onClick={handlePrevTab}
              className="min-h-[44px] flex-1 text-xs flex items-center justify-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentTabIndex === TAB_CONFIG.length - 1}
              onClick={handleNextTab}
              className="min-h-[44px] flex-1 text-xs flex items-center justify-center gap-1"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSaveDraft(false)}
              className="min-h-[44px] flex-1 text-xs text-slate-700 flex items-center justify-center gap-1"
            >
              <Save className="w-3.5 h-3.5 text-blue-600" />
              <span>Save</span>
            </Button>
            {currentTabIndex === TAB_CONFIG.length - 1 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setRegisteredFir(buildCurrentFirItem(true));
                    setReceiptMode("preview");
                    setShowReceiptModal(true);
                  }}
                  className="min-h-[44px] flex-1 text-xs text-slate-700 flex items-center justify-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5 text-purple-600" />
                  <span>Preview</span>
                </Button>
                <Button
                  type="submit"
                  disabled={submitting || !allMandatoryFieldsFilled}
                  className="min-h-[44px] w-full bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
                >
                  <Scale className="w-4 h-4" />
                  <span>{submitting ? "Registering..." : isZeroFirMode ? "Register Zero FIR" : "Register FIR"}</span>
                </Button>
              </>
            )}
          </div>
        </div>

        {/* BOTTOM NAVIGATION FOOTER */}
        <div className="hidden sm:flex bg-white border border-slate-200 p-2.5 sm:p-3.5 rounded-xl shadow-xs flex-row items-center justify-between gap-2 sm:gap-3">
          {/* Step Indicator on Left */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs font-semibold text-slate-500 truncate">
              Step {currentTabIndex + 1} of {TAB_CONFIG.length}: <span className="text-slate-800 font-bold">{TAB_CONFIG[currentTabIndex].label}</span>
            </span>
          </div>

          {/* Action Buttons on Right */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentTabIndex === 0}
              onClick={handlePrevTab}
              aria-label="Previous Tab"
              title="Previous Tab"
              className="text-xs flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Previous Tab</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={currentTabIndex === TAB_CONFIG.length - 1}
              onClick={handleNextTab}
              aria-label="Next Tab"
              title="Next Tab"
              className="text-xs flex items-center gap-1"
            >
              <span className="hidden sm:inline">Next Tab</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleSaveDraft(false)}
              aria-label="Save Draft"
              title="Save Draft"
              className="text-xs text-slate-700 flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5 text-blue-600" />
              <span className="hidden sm:inline">Save Draft</span>
            </Button>

            {/* Preview (IIF-I) - ONLY visible on the last panel */}
            {currentTabIndex === TAB_CONFIG.length - 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setRegisteredFir(buildCurrentFirItem(true));
                  setReceiptMode("preview");
                  setShowReceiptModal(true);
                }}
                aria-label="Preview (IIF-I)"
                title="Preview (IIF-I)"
                className="text-xs text-slate-700 flex items-center gap-1.5"
              >
                <Eye className="w-3.5 h-3.5 text-purple-600" />
                <span className="hidden sm:inline">Preview (IIF-I)</span>
              </Button>
            )}

            {/* Register FIR button - ONLY visible on the last panel */}
            {currentTabIndex === TAB_CONFIG.length - 1 && (
              <Button
                type="submit"
                disabled={submitting || !allMandatoryFieldsFilled}
                aria-label={submitting ? "Registering..." : "Register FIR"}
                title={!allMandatoryFieldsFilled ? "Please fill all mandatory fields (*) in every panel before registering the FIR." : "Register FIR"}
                className="bg-red-600 hover:bg-red-700 active:bg-red-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-md px-3 sm:px-5 py-2 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Scale className="w-4 h-4" />
                <span className="hidden sm:inline">{submitting ? "Registering..." : isZeroFirMode ? "Register Zero FIR" : "Register FIR"}</span>
              </Button>
            )}
          </div>
        </div>
      </form>

      {/* ========================================================================= */}
      {/* DIALOG COMPONENTS */}
      {/* ========================================================================= */}

      {/* 1. GD Lookup Dialog */}
      <ComplaintLookupDialog
        isOpen={showComplaintLookupDialog}
        onClose={() => setShowComplaintLookupDialog(false)}
        currentPoliceStation={policeStation}
        onSelectComplaint={(selected) => {
          applyComplaintToFir(selected, actsAndSectionsList.length > 0);
        }}
      />

      {/* Complaint Overview Modal (from View Complaint button) */}
      {showViewComplaintModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in-50"
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#203c88] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-200" />
                <h3 className="font-bold text-sm">Complaint Overview</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowViewComplaintModal(false)}
                className="text-white/80 hover:text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {loadingViewComplaint ? (
                <div className="py-10 flex items-center justify-center gap-2 text-slate-500">
                  <Loader2 className="w-4 h-4 animate-spin text-[#203c88]" />
                  <span>Loading complaint overview...</span>
                </div>
              ) : viewComplaintError ? (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{viewComplaintError}</span>
                </div>
              ) : viewComplaintData ? (
                <>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">
                        Complaint No.
                      </span>
                      <span className="font-mono font-bold text-sm text-[#0b192c]">
                        {viewComplaintData.complaintNumber}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge status={getMainComplaintStatus(viewComplaintData)} />
                      {viewComplaintData.createdAt && (
                        <span className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                          {formatDate(viewComplaintData.createdAt)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">
                        Complainant
                      </span>
                      <div className="font-bold text-slate-900 text-xs">
                        {viewComplaintData.complainantName || "—"}
                      </div>
                      {viewComplaintData.complainantMobile && (
                        <div className="text-[11px] text-slate-600 font-mono">
                          Mob: {viewComplaintData.complainantMobile}
                        </div>
                      )}
                      {viewComplaintData.complainantAddress && (
                        <div className="text-[11px] text-slate-600">
                          {viewComplaintData.complainantAddress}
                        </div>
                      )}
                    </div>

                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">
                        Jurisdiction &amp; Enquiry Officer
                      </span>
                      <div className="font-semibold text-slate-900">
                        {viewComplaintData.policeStation || "—"}
                        {viewComplaintData.district ? `, ${viewComplaintData.district}` : ""}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Source:{" "}
                        {(viewComplaintData as { sourceOfComplaint?: string }).sourceOfComplaint ||
                          viewComplaintData.intakeMode ||
                          viewComplaintData.sourceOffice ||
                          "—"}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        EO: {viewComplaintData.assignedEoName || "Unassigned"}
                      </div>
                    </div>
                  </div>

                  {(viewComplaintData.subject || viewComplaintData.complaintSubject) && (
                    <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">
                        Subject
                      </span>
                      <p className="font-semibold text-slate-900">
                        {viewComplaintData.subject || viewComplaintData.complaintSubject}
                      </p>
                    </div>
                  )}

                  <div className="p-3 bg-white border border-slate-200 rounded-xl space-y-1">
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">
                      Incident Details / Brief Facts
                    </span>
                    <p className="text-slate-700 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
                      {viewComplaintData.incidentDetails || "No incident details recorded."}
                    </p>
                  </div>
                </>
              ) : null}
            </div>

            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowViewComplaintModal(false)}
              >
                Close
              </Button>
              {viewComplaintData?.id && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    const targetId = viewComplaintData.id;
                    setShowViewComplaintModal(false);
                    router.push(`/complaints/${encodeURIComponent(targetId)}`);
                  }}
                  className="bg-[#203c88] hover:bg-[#172e70] text-white font-bold text-xs gap-1.5"
                >
                  <span>Go to Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      <GDLookupDialog
        isOpen={showGDLookupDialog}
        initialQuery={gdEntryNumber}
        onClose={() => setShowGDLookupDialog(false)}
        onSelectEntry={(entry: GDLookupResult) => {
          handleSearchAndAutofillGD(entry.diaryNumber, entry);
        }}
      />


      {/* 6. Action Confirmation Dialog (Clear All, Discard/Close, Register FIR) */}
      <ConfirmActionDialog
        isOpen={confirmConfig.isOpen}
        title={confirmConfig.title}
        description={confirmConfig.description}
        confirmLabel={confirmConfig.confirmLabel}
        cancelLabel={confirmConfig.cancelLabel}
        variant={confirmConfig.variant}
        onConfirm={confirmConfig.onConfirm}
        onClose={() => setConfirmConfig((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Official IIF-I Modal */}
      {showReceiptModal && (
        <FIRReceiptModal
          fir={registeredFir}
          isOpen={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            setRegisteredFir(null);
            if (receiptMode === "registered") {
              setReceiptMode(null);
              router.push(isNcrMode ? "/registrations?tab=NCR" : "/fir");
              return;
            }
            // Preview (IIF-I): stay on the registration form with all data intact.
            setReceiptMode(null);
          }}
        />
      )}

      {/* Upload & Auto Fill FIR Modal */}
      <FIRUploadAutoFillModal
        isOpen={showUploadAutoFillModal}
        onClose={() => setShowUploadAutoFillModal(false)}
        targetFirNumber={autoFirNumber.firNumber}
        targetFirYear={autoFirNumber.firYear}
        currentStation={policeStation}
        currentDistrict={district}
        onApplyAutoFill={handleApplyAutoFill}
      />
    </div>
  );
}

export default function RegisterFIRPage() {
  const { currentUser, isAuthenticated } = useAuth();
  const [resetCount, setResetCount] = useState(0);
  if (isAuthenticated && !canRegisterFir(currentUser.role)) {
    return <div className="mx-auto max-w-xl p-8 text-center"><p>Your account can work on assigned FIRs. FIR registration requires an intake role.</p><Link className="mt-3 inline-block underline" href="/fir">Open FIR Register</Link></div>;
  }
  return (
    <Suspense
      fallback={
        <div className="max-w-5xl mx-auto p-12 text-center text-slate-400 text-sm">
          Loading FIR Registration Form...
        </div>
      }
    >
      {isAuthenticated && currentUser && <RegisterFIRForm key={JSON.stringify([currentUser.id, currentUser.stationName, currentUser.district, resetCount])} onReset={() => setResetCount(count => count + 1)} />}
    </Suspense>
  );
}
