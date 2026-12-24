"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Search,
  Plus,
  Trash2,
  Edit2,
  Eye,
  X,
  Check,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  Upload,
  FileText,
  Image as ImageIcon,
  Save,
  Shield,
  Users,
  Scale,
  FileCheck2,
  AlertCircle,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useAuth } from "@/context/AuthContext";
import { getTodayIsoIST } from "@/lib/utils";
import { firSequenceNumber, firYearOf } from "@/lib/firIntegrity";
import {
  getUnifiedActsCatalog,
  type UnifiedActOption,
} from "@/lib/cmsActsData";
import {
  GDLookupDialog,
  type GDLookupResult,
} from "@/components/fir/dialogs/GDLookupDialog";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { PreventiveActionService } from "@/services/preventiveActionService";
import { AddressFieldsBlock } from "./AddressFieldsBlock";
import {
  createEmptyAddress,
  formatAddressCompact,
  formatPersonFullName,
  PREVENTIVE_CATEGORY_OPTIONS,
  PREVENTIVE_FILE_SUBTYPE_OPTIONS,
  PREVENTIVE_FILE_TYPE_OPTIONS,
  PREVENTIVE_ID_TYPE_OPTIONS,
  PREVENTIVE_MAX_FILE_BYTES,
  PREVENTIVE_RELATION_OPTIONS,
  PREVENTIVE_SOURCE_OPTIONS,
  type PreventiveActionAccused,
  type PreventiveActionActSection,
  type PreventiveActionAddress,
  type PreventiveActionAttachment,
  type PreventiveActionRecord,
  type PreventiveActionSurety,
  type PreventiveActionSuretyId,
  type PreventiveActionWitness,
} from "@/types/preventiveAction";

type TabKey = "basic_acts" | "parties" | "incident_docs" | "surety";

type ExistingAccusedCandidate = {
  key: string;
  sourceType: "FIR" | "NCR";
  firNumber: string;
  firDate: string;
  name: string;
  firstName: string;
  middleName: string;
  lastName: string;
  relationType: string;
  relativeName: string;
  mobile: string;
  address: string;
  age: string;
};

const EXISTING_ACCUSED_PAGE_SIZE = 50;

const TABS: { key: TabKey; label: string; shortLabel: string; icon: React.ElementType }[] = [
  { key: "basic_acts", label: "1. Basic Info & Acts", shortLabel: "Basic & Acts", icon: Scale },
  { key: "parties", label: "2. Parties (Petitioner, Accused & Witness)", shortLabel: "Parties", icon: Users },
  { key: "incident_docs", label: "3. Incident & Documents", shortLabel: "Incident & Docs", icon: FileText },
  { key: "surety", label: "4. Surety Details", shortLabel: "Surety", icon: Shield },
];

const inputCls =
  "w-full h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500";
const textareaCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:bg-slate-50 disabled:text-slate-500";
const labelCls = "block text-xs font-medium text-slate-700 mb-1";

function getNowTime24(): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
  } catch {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}

function ageFromDob(dob: string): { years: string; months: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) return { years: "", months: "" };
  const [year, month, day] = dob.split("-").map(Number);
  const [todayYear, todayMonth, todayDay] = getTodayIsoIST().split("-").map(Number);
  let years = todayYear - year;
  let months = todayMonth - month;
  if (todayDay < day) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0 || years > 150) return { years: "", months: "" };
  return { years: String(years), months: String(months) };
}

function makeInitialRecord(
  user: { id?: string; name?: string; rankDisplay?: string; rank?: string; district?: string; stationName?: string } | null
): PreventiveActionRecord {
  const today = getTodayIsoIST();
  const time = getNowTime24();
  const addrDefaults = {
    state: "Haryana",
    district: user?.district || "",
    policeStation: user?.stationName || "",
  };
  return {
    id: `pa_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    regNumber: "",
    regYear: Number(today.slice(0, 4)) || new Date().getFullYear(),
    sequence: 0,
    status: "DRAFT",
    state: "Haryana",
    district: user?.district || "Panipat",
    policeStation: user?.stationName || "PS City Panipat",
    createdByOfficerId: user?.id || "",
    createdByOfficerName: user?.name || "",
    createdByRank: user?.rankDisplay || user?.rank || "SHO",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    gdNumber: "",
    gdDate: "",
    gdTime: "",
    gdType: "Preventive Action",
    sourceOfInformation: "",
    reportingDate: today,
    reportingTime: time,
    placeOfIncident: "",
    incidentDate: today,
    incidentTime: time,
    actsAndSections: [],
    hasPetitioner: false,
    petitioner: {
      uid: "",
      firstName: "",
      middleName: "",
      lastName: "",
      landlineNo: "",
      mobileNo: "",
      presentAddress: createEmptyAddress(addrDefaults),
      sameAsPresent: true,
      permanentAddress: createEmptyAddress(addrDefaults),
    },
    accusedList: [],
    witnessList: [],
    actionTaken: "",
    followUpDevelopments: "",
    executiveMagistrateName: "",
    courtName: "",
    orderDate: "",
    orderNo: "",
    sendForJudicialCustody: "",
    remarks: "",
    attachments: [],
    detailsOfIncident: "",
    suretyAvailable: false,
    suretyList: [],
  };
}

interface PreventiveActionFormModalProps {
  initialRecord?: PreventiveActionRecord | null;
  readOnly?: boolean;
  onClose: () => void;
  onSaved: (record: PreventiveActionRecord) => void;
}

export function PreventiveActionFormModal({
  initialRecord,
  readOnly = false,
  onClose,
  onSaved,
}: PreventiveActionFormModalProps) {
  const { currentUser } = useAuth();
  const [form, setForm] = useState<PreventiveActionRecord>(() =>
    initialRecord ? structuredClone(initialRecord) : makeInitialRecord(currentUser)
  );
  const [activeTab, setActiveTab] = useState<TabKey>("basic_acts");
  const [errorMsg, setErrorMsg] = useState("");
  const [saving, setSaving] = useState(false);

  // GD lookup dialog
  const [showGdDialog, setShowGdDialog] = useState(false);

  // Acts catalog (from existing app)
  const actsCatalog: UnifiedActOption[] = useMemo(() => {
    try {
      return getUnifiedActsCatalog();
    } catch {
      return [];
    }
  }, []);
  const [selectedActId, setSelectedActId] = useState("act_bnss_2023");
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [actFilter, setActFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [isActDropdownOpen, setIsActDropdownOpen] = useState(false);
  const [isSectionDropdownOpen, setIsSectionDropdownOpen] = useState(false);
  const [actDropdownPos, setActDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const [sectionDropdownPos, setSectionDropdownPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const actDropdownRef = useRef<HTMLDivElement>(null);
  const sectionDropdownRef = useRef<HTMLDivElement>(null);
  const actDropdownPanelRef = useRef<HTMLDivElement>(null);
  const sectionDropdownPanelRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [previewAttachment, setPreviewAttachment] =
    useState<PreventiveActionAttachment | null>(null);
  const [editingAttachment, setEditingAttachment] =
    useState<PreventiveActionAttachment | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        actDropdownRef.current &&
        !actDropdownRef.current.contains(e.target as Node) &&
        !actDropdownPanelRef.current?.contains(e.target as Node)
      ) {
        setIsActDropdownOpen(false);
      }
      if (
        sectionDropdownRef.current &&
        !sectionDropdownRef.current.contains(e.target as Node) &&
        !sectionDropdownPanelRef.current?.contains(e.target as Node)
      ) {
        setIsSectionDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // The dropdown panels are rendered in a portal so they can overlay the
  // Save Draft footer instead of being clipped by the tab scroll container.
  useEffect(() => {
    if (!isActDropdownOpen && !isSectionDropdownOpen) return;
    const reposition = () => {
      if (isActDropdownOpen && actDropdownRef.current) {
        const rect = actDropdownRef.current.getBoundingClientRect();
        setActDropdownPos({
          top: rect.bottom + 6,
          left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
          width: rect.width,
        });
      }
      if (isSectionDropdownOpen && sectionDropdownRef.current) {
        const rect = sectionDropdownRef.current.getBoundingClientRect();
        setSectionDropdownPos({
          top: rect.bottom + 6,
          left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
          width: rect.width,
        });
      }
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (
        target &&
        (actDropdownPanelRef.current?.contains(target) ||
          sectionDropdownPanelRef.current?.contains(target))
      ) {
        return;
      }
      reposition();
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [isActDropdownOpen, isSectionDropdownOpen]);

  const filteredActs = useMemo(() => {
    const q = actFilter.trim().toLowerCase();
    if (!q) return actsCatalog;
    return actsCatalog.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.id.toLowerCase().includes(q)
    );
  }, [actsCatalog, actFilter]);

  const activeAct = useMemo(
    () =>
      actsCatalog.find((a) => a.id === selectedActId) ||
      actsCatalog[0] ||
      null,
    [actsCatalog, selectedActId]
  );

  const filteredSections = useMemo(() => {
    const list = activeAct?.sections || [];
    const q = sectionFilter.trim().toLowerCase();
    if (!q) return list.slice(0, 200);
    return list
      .filter(
        (s) =>
          s.sectionNumber.toLowerCase().includes(q) ||
          (s.title || "").toLowerCase().includes(q)
      )
      .slice(0, 200);
  }, [activeAct, sectionFilter]);

  // Sub-modals for Parties & Surety
  const [accusedModal, setAccusedModal] = useState<{
    data: PreventiveActionAccused;
    isEdit: boolean;
  } | null>(null);
  const accusedInlineRef = useRef<HTMLDivElement | null>(null);
  const witnessInlineRef = useRef<HTMLDivElement | null>(null);
  const accusedSectionRef = useRef<HTMLDivElement | null>(null);
  const witnessSectionRef = useRef<HTMLDivElement | null>(null);
  const scrollToSection = (ref: React.RefObject<HTMLDivElement | null>) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
  };
  const [showExistingAccusedModal, setShowExistingAccusedModal] = useState(false);
  const [existingSearch, setExistingSearch] = useState("");
  const [existingRelationType, setExistingRelationType] = useState("");
  const [existingRelativeName, setExistingRelativeName] = useState("");
  const [existingSourceType, setExistingSourceType] = useState<"FIR" | "NCR">("FIR");
  const [existingDateFrom, setExistingDateFrom] = useState("");
  const [existingDateTo, setExistingDateTo] = useState("");
  const [existingPage, setExistingPage] = useState(0);

  const [witnessModal, setWitnessModal] = useState<{
    data: PreventiveActionWitness;
    isEdit: boolean;
  } | null>(null);

  const [suretyModal, setSuretyModal] = useState<{
    data: PreventiveActionSurety;
    isEdit: boolean;
    idTypeInput: string;
    idNoInput: string;
  } | null>(null);

  // File Upload draft state
  const [uploadFileType, setUploadFileType] = useState("Documents");
  const [uploadFileSubType, setUploadFileSubType] = useState("Address Proof");
  const [uploadDescription, setUploadDescription] = useState("");

  // Confirm submit modal
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);

  const anySubModalOpen = Boolean(
    showGdDialog ||
      accusedModal ||
      showExistingAccusedModal ||
      witnessModal ||
      suretyModal ||
      previewAttachment ||
      editingAttachment ||
      showConfirmSubmit
  );
  useEscapeKey(!anySubModalOpen, onClose);

  useEffect(() => {
    const subs = PREVENTIVE_FILE_SUBTYPE_OPTIONS[uploadFileType] || ["Other"];
    if (!subs.includes(uploadFileSubType)) {
      setUploadFileSubType(subs[0]);
    }
  }, [uploadFileType, uploadFileSubType]);

  const updateForm = (patch: Partial<PreventiveActionRecord>) => {
    setErrorMsg("");
    setForm((prev) => ({ ...prev, ...patch }));
  };

  // Handle GD Lookup selection
  const handleSelectGd = (gd: GDLookupResult) => {
    updateForm({
      gdNumber: gd.shortDiaryNumber || gd.gdNumber || gd.diaryNumber || "",
      gdDate: gd.gdDate || gd.entryDate || "",
      gdTime: gd.gdTime || gd.entryTime || "",
      gdType: gd.entryType || "Preventive Action",
    });
    setShowGdDialog(false);
  };

  // Add Act & Sections (FIR-style multi-select)
  const handleToggleSection = (secNum: string) => {
    setSelectedSections((prev) =>
      prev.includes(secNum) ? prev.filter((s) => s !== secNum) : [...prev, secNum]
    );
  };

  const handleAddActSection = () => {
    if (!activeAct || selectedSections.length === 0) {
      setErrorMsg("Please select an Act and at least one Section.");
      return;
    }
    const additions: PreventiveActionActSection[] = [];
    for (const secNum of selectedSections) {
      const exists = form.actsAndSections.some(
        (it) => it.actId === activeAct.id && it.section === secNum
      );
      if (exists) continue;
      const secObj = activeAct.sections.find((s) => s.sectionNumber === secNum);
      additions.push({
        id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        actId: activeAct.id,
        actName: activeAct.name || activeAct.title,
        section: secNum,
        sectionTitle: secObj?.title,
      });
    }
    if (additions.length === 0) {
      setErrorMsg("Selected section(s) are already added.");
      return;
    }
    updateForm({ actsAndSections: [...form.actsAndSections, ...additions] });
    setSelectedSections([]);
    setSectionFilter("");
    setIsSectionDropdownOpen(false);
  };

  // Existing accused lookup across both FIR and NCR records. NCR registrations
  // live in the FIR register with an NCR- number prefix.
  const existingAccusedPool = useMemo<ExistingAccusedCandidate[]>(() => {
    if (!showExistingAccusedModal) return [];
    // Latest FIR first: year descending, then FIR sequence number descending.
    const firs = [...firService.getAllFirs()].sort((a, b) => {
      const yearA = firYearOf(a);
      const yearB = firYearOf(b);
      const safeYearA = Number.isFinite(yearA) ? yearA : 0;
      const safeYearB = Number.isFinite(yearB) ? yearB : 0;
      if (safeYearA !== safeYearB) return safeYearB - safeYearA;
      const sequenceA = firSequenceNumber(a.firNumber, safeYearA);
      const sequenceB = firSequenceNumber(b.firNumber, safeYearB);
      const safeSequenceA = Number.isFinite(sequenceA) ? sequenceA : -1;
      const safeSequenceB = Number.isFinite(sequenceB) ? sequenceB : -1;
      if (safeSequenceA !== safeSequenceB) return safeSequenceB - safeSequenceA;
      const dateComp = String(b.firDate || "").localeCompare(String(a.firDate || ""));
      if (dateComp !== 0) return dateComp;
      return String(b.firNumber || "").localeCompare(String(a.firNumber || ""));
    });
    const out: ExistingAccusedCandidate[] = [];
    for (const fir of firs) {
      const list = Array.isArray((fir as any).accusedList)
        ? (fir as any).accusedList
        : [];
      const firNumber = String(fir.firNumber || "-").trim();
      const sourceType: ExistingAccusedCandidate["sourceType"] =
        /^NCR(?:[-/\s]|$)/i.test(firNumber) ? "NCR" : "FIR";
      for (let accIndex = 0; accIndex < list.length; accIndex += 1) {
        const acc = list[accIndex];
        if (!acc || typeof acc !== "object") continue;
        const firstName = String(acc.firstName || "").trim();
        const middleName = String(acc.middleName || "").trim();
        const lastName = String(acc.lastName || "").trim();
        const fullName = String(acc.name || "").trim();
        const partsName = [firstName, middleName, lastName].filter(Boolean).join(" ");
        const name = fullName || partsName;
        if (!name) continue;
        const relativeName = String(
          acc.relativeName || acc.fatherName || acc.fatherOrHusbandName || ""
        ).trim();
        const relationType = String(
          acc.relationType ||
            acc.relationWithComplainant ||
            (acc.fatherName || acc.relativeName || acc.relation === "S/O"
              ? "Father"
              : acc.relation) ||
            ""
        ).trim();
        out.push({
          key: `${fir.id}_${acc.id || name}_${accIndex}`,
          sourceType,
          firNumber,
          firDate: String(fir.firDate || "").trim(),
          name,
          firstName,
          middleName,
          lastName,
          relationType,
          relativeName,
          mobile: String(acc.mobile || acc.mobileNo || acc.phone || "").trim(),
          address: String(acc.address || "").trim(),
          age: String(acc.age || "").trim(),
        });
      }
    }
    return out;
  }, [showExistingAccusedModal]);

  const existingRelationOptions = useMemo(() => {
    const options = [...PREVENTIVE_RELATION_OPTIONS];
    const seen = new Set(options.map((option) => option.toLowerCase()));
    for (const candidate of existingAccusedPool) {
      if (candidate.relationType && !seen.has(candidate.relationType.toLowerCase())) {
        options.push(candidate.relationType);
        seen.add(candidate.relationType.toLowerCase());
      }
    }
    return options;
  }, [existingAccusedPool]);

  const existingAccusedCandidates = useMemo(() => {
    const sourceFilter = existingSourceType;
    const dateFrom = existingDateFrom;
    const dateTo = existingDateTo;
    const tokens = existingSearch
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const relationFilter = existingRelationType.trim().toLowerCase();
    const relativeFilter = existingRelativeName.trim().toLowerCase();
    return existingAccusedPool
      .filter((candidate) => {
        if (sourceFilter && candidate.sourceType !== sourceFilter) {
          return false;
        }
        if (dateFrom && (!candidate.firDate || candidate.firDate < dateFrom)) {
          return false;
        }
        if (dateTo && (!candidate.firDate || candidate.firDate > dateTo)) {
          return false;
        }
        if (relationFilter && candidate.relationType.toLowerCase() !== relationFilter) {
          return false;
        }
        if (
          relativeFilter &&
          !candidate.relativeName.toLowerCase().includes(relativeFilter)
        ) {
          return false;
        }
        if (!tokens.length) return true;
        const haystack = [
          candidate.name,
          candidate.firstName,
          candidate.middleName,
          candidate.lastName,
          candidate.firNumber,
          candidate.sourceType,
        ]
          .join(" ")
          .toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
  }, [
    existingAccusedPool,
    existingSearch,
    existingRelationType,
    existingRelativeName,
    existingSourceType,
    existingDateFrom,
    existingDateTo,
  ]);

  const existingTotalPages = Math.max(
    1,
    Math.ceil(existingAccusedCandidates.length / EXISTING_ACCUSED_PAGE_SIZE)
  );
  const existingSafePage = Math.min(existingPage, existingTotalPages - 1);
  const visibleExistingAccused = useMemo(
    () =>
      existingAccusedCandidates.slice(
        existingSafePage * EXISTING_ACCUSED_PAGE_SIZE,
        (existingSafePage + 1) * EXISTING_ACCUSED_PAGE_SIZE
      ),
    [existingAccusedCandidates, existingSafePage]
  );

  useEffect(() => {
    setExistingPage(0);
  }, [
    showExistingAccusedModal,
    existingSearch,
    existingRelationType,
    existingRelativeName,
    existingSourceType,
    existingDateFrom,
    existingDateTo,
  ]);

  // Multi-file upload handler (PDF, JPG, PNG — max 10 MB per file)
  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    const newAtts: PreventiveActionAttachment[] = [];
    for (const file of files) {
      const isAllowed =
        /^(image\/(jpeg|jpg|png)|application\/pdf)$/i.test(file.type) ||
        /\.(pdf|jpe?g|png)$/i.test(file.name);
      if (!isAllowed) {
        setErrorMsg(`"${file.name}" skipped: Only PDF, JPG, and PNG files are allowed.`);
        continue;
      }
      if (file.size > PREVENTIVE_MAX_FILE_BYTES) {
        setErrorMsg(`"${file.name}" exceeds the 10 MB per-file limit.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Read failed"));
        reader.readAsDataURL(file);
      });
      newAtts.push({
        id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        fileType: uploadFileType,
        fileSubType: uploadFileSubType,
        fileDescription: uploadDescription.trim().slice(0, 100),
        mimeType: file.type || (file.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg"),
        sizeBytes: file.size,
        dataUrl,
        uploadedAt: new Date().toISOString(),
      });
    }
    if (newAtts.length) {
      updateForm({ attachments: [...form.attachments, ...newAtts] });
      setUploadDescription("");
    }
  };

  // Validate before final Submit
  const validateForSubmit = (): string | null => {
    if (!form.gdNumber.trim()) {
      setActiveTab("basic_acts");
      return "GD / SD / DD Number is required (search or type directly).";
    }
    if (!form.sourceOfInformation.trim()) {
      setActiveTab("basic_acts");
      return "Please select Source of Information.";
    }
    if (!form.placeOfIncident.trim()) {
      setActiveTab("basic_acts");
      return "Please enter Place of Incident.";
    }
    if (form.actsAndSections.length === 0) {
      setActiveTab("basic_acts");
      return "Please add at least one Act & Section from the catalog.";
    }
    if (form.accusedList.length === 0) {
      setActiveTab("parties");
      return "At least 1 Accused is mandatory before submitting.";
    }
    if (form.witnessList.length === 0) {
      setActiveTab("parties");
      return "At least 1 Witness is mandatory before submitting.";
    }
    if (!form.detailsOfIncident.trim()) {
      setActiveTab("incident_docs");
      return "Details of Incident is required.";
    }
    if (form.suretyAvailable && form.suretyList.length === 0) {
      setActiveTab("surety");
      return "Surety is set to Available — please add at least 1 Surety or switch to Not Available.";
    }
    return null;
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    setErrorMsg("");
    try {
      const saved = await PreventiveActionService.save({
        ...form,
        status: form.status === "SUBMITTED" ? "SUBMITTED" : "DRAFT",
      });
      onSaved(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not save draft.");
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSubmit = () => {
    const err = validateForSubmit();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setShowConfirmSubmit(true);
  };

  const handleConfirmSubmit = async () => {
    setShowConfirmSubmit(false);
    setSaving(true);
    setErrorMsg("");
    try {
      const saved = await PreventiveActionService.save({
        ...form,
        status: "SUBMITTED",
      });
      onSaved(saved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not submit Preventive Action.");
    } finally {
      setSaving(false);
    }
  };

  const tabIdx = TABS.findIndex((t) => t.key === activeTab);
  const goPrev = () => {
    if (tabIdx > 0) setActiveTab(TABS[tabIdx - 1].key);
  };
  const goNext = () => {
    if (tabIdx < TABS.length - 1) setActiveTab(TABS[tabIdx + 1].key);
  };

  const addrDefaults = {
    state: form.state || "Haryana",
    district: form.district || "",
    policeStation: form.policeStation || "",
  };

  const openNewAccused = () => {
    setAccusedModal({
      isEdit: false,
      data: {
        id: `acc_${Date.now()}`,
        firstName: "",
        middleName: "",
        lastName: "",
        mobileNo: "",
        landlineNo: "",
        relationType: "Father",
        relativeName: "",
        category: "",
        arrestDetail: "",
        uid: "",
        npr: "",
        dob: "",
        yearOfBirth: "",
        ageYears: "",
        ageMonths: "",
        ageRangeFrom: "",
        ageRangeTo: "",
        presentAddress: createEmptyAddress(addrDefaults),
        sameAsPresent: true,
        permanentAddress: createEmptyAddress(addrDefaults),
      },
    });
  };

  const openNewWitness = () => {
    setWitnessModal({
      isEdit: false,
      data: {
        id: `wit_${Date.now()}`,
        firstName: "",
        middleName: "",
        lastName: "",
        emailId: "",
        landlineNo: "",
        mobileNo1: "",
        mobileNo2: "",
        relationType: "Father",
        relativeName: "",
        gender: "",
        uid: "",
        dob: "",
        yearOfBirth: "",
        ageYears: "",
        ageMonths: "",
        ageRangeFrom: "",
        ageRangeTo: "",
        presentAddress: createEmptyAddress(addrDefaults),
        sameAsPresent: false,
        permanentAddress: createEmptyAddress(addrDefaults),
      },
    });
  };

  // Witness panel is open by default when entering the Parties tab and no
  // witness has been added yet. If the user closes it manually, it stays
  // closed until they switch tabs or click "Add Witness".
  const witnessAutoOpenRef = useRef(false);
  useEffect(() => {
    if (activeTab !== "parties") {
      witnessAutoOpenRef.current = false;
      return;
    }
    if (readOnly || witnessAutoOpenRef.current) return;
    if (form.witnessList.length > 0 || witnessModal) return;
    if (!witnessInlineRef.current) return;
    witnessAutoOpenRef.current = true;
    openNewWitness();
  }, [activeTab, readOnly, form.witnessList.length, witnessModal]);

  const openNewSurety = () => {
    setSuretyModal({
      isEdit: false,
      idTypeInput: "Aadhaar Card",
      idNoInput: "",
      data: {
        id: `sur_${Date.now()}`,
        firstName: "",
        middleName: "",
        lastName: "",
        relationType: "Father",
        relativeName: "",
        nationality: "India",
        idDocuments: [],
        suretyAmount: "",
        presentAddress: createEmptyAddress(addrDefaults),
        sameAsPresent: false,
        permanentAddress: createEmptyAddress(addrDefaults),
      },
    });
  };

  return (
    <div className="w-full min-h-[calc(100vh-64px)] bg-[#f4f6f9] flex flex-col">
      <div className="bg-[#f4f6f9] w-full flex-1 flex flex-col">
        {/* Modal Header */}
        <div className="bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
              {readOnly
                ? "View Preventive Action / Istagasa / Kalandara"
                : initialRecord
                ? "Edit Preventive Action / Istagasa / Kalandara"
                : "Register Preventive Action / Istagasa / Kalandara"}
            </h2>
          </div>
          {form.regNumber && (
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-blue-50 text-[#203c88] border border-blue-200">
                Reg No: {form.regNumber}
              </span>
            </div>
          )}
        </div>

        {/* 4 Grouped Tabs Stepper */}
        <div className="bg-white border-b border-slate-200 px-4 py-2.5 shrink-0 overflow-x-auto">
          <div className="flex items-center gap-2 min-w-max">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 cursor-pointer mr-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                    isActive
                      ? "bg-[#203c88] text-white border-[#203c88] shadow-sm"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden md:inline">{tab.label}</span>
                  <span className="md:hidden">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto py-4 sm:py-5 space-y-4">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg("")}
                className="ml-auto text-red-500 hover:text-red-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TAB 1: BASIC INFO & ACTS */}
          {activeTab === "basic_acts" && (
            <div className="space-y-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-slate-900">General Information</h3>
                  <span className="text-[11px] font-medium text-red-600">* Mandatory Fields</span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-[max-content_max-content_minmax(220px,1fr)] gap-x-5 gap-y-3.5 items-end">
                  {/* Row 1, Col 1: GD Number (3-char compact + Search icon) + GD Date & Time */}
                  <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
                    <div className="shrink-0">
                      <label className={labelCls}>
                        GD / SD / DD No. <span className="text-red-500">*</span>
                      </label>
                      <div className="flex items-center gap-1.5">
                        <div className="w-[68px] shrink-0">
                          <input
                            type="text"
                            maxLength={3}
                            className={`${inputCls} text-center px-2`}
                            disabled={readOnly}
                            value={form.gdNumber}
                            onChange={(e) => updateForm({ gdNumber: e.target.value })}
                            placeholder="000"
                          />
                        </div>
                        {!readOnly && (
                          <Button
                            type="button"
                            onClick={() => setShowGdDialog(true)}
                            title="Lookup GD"
                            aria-label="Lookup GD"
                            className="bg-[#203c88] hover:bg-[#1a3273] text-white h-9 w-9 p-0 shrink-0"
                          >
                            <Search className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0">
                      <label className={labelCls}>GD Date & Time</label>
                      <div className="flex items-center gap-1.5">
                        <div className="w-[140px] shrink-0">
                          <DatePickerDDMMYYYY
                            value={form.gdDate}
                            onValueChange={(v) => updateForm({ gdDate: v })}
                            disabled={readOnly}
                          />
                        </div>
                        <div className="w-[96px] shrink-0">
                          <input
                            type="time"
                            className={`${inputCls} px-2`}
                            disabled={readOnly}
                            value={form.gdTime}
                            onChange={(e) => updateForm({ gdTime: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Row 1, Col 2: Date / Time of Reporting */}
                  <div>
                    <label className={labelCls}>
                      Date / Time of Reporting <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="w-[140px] shrink-0">
                        <DatePickerDDMMYYYY
                          value={form.reportingDate}
                          onValueChange={(v) => updateForm({ reportingDate: v })}
                          disabled={readOnly}
                        />
                      </div>
                      <div className="w-[96px] shrink-0">
                        <input
                          type="time"
                          className={`${inputCls} px-2`}
                          disabled={readOnly}
                          value={form.reportingTime}
                          onChange={(e) => updateForm({ reportingTime: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Row 1, Col 3: Spacer */}
                  <div className="hidden lg:block" aria-hidden="true" />

                  {/* Row 2, Col 1: Source of Information (exact width of GD No. + GD Date & Time) */}
                  <div>
                    <label className={labelCls}>
                      Source of Information <span className="text-red-500">*</span>
                    </label>
                    <select
                      className={`${inputCls} py-0 leading-9`}
                      disabled={readOnly}
                      value={form.sourceOfInformation}
                      onChange={(e) => updateForm({ sourceOfInformation: e.target.value })}
                    >
                      <option value="">Select Source...</option>
                      {PREVENTIVE_SOURCE_OPTIONS.map((src) => (
                        <option key={src} value={src}>
                          {src}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Row 2, Col 2: Date / Time of Incident (shares exact grid column with Reporting) */}
                  <div>
                    <label className={labelCls}>
                      Date / Time of Incident <span className="text-red-500">*</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="w-[140px] shrink-0">
                        <DatePickerDDMMYYYY
                          value={form.incidentDate}
                          onValueChange={(v) => updateForm({ incidentDate: v })}
                          disabled={readOnly}
                        />
                      </div>
                      <div className="w-[96px] shrink-0">
                        <input
                          type="time"
                          className={`${inputCls} px-2`}
                          disabled={readOnly}
                          value={form.incidentTime}
                          onChange={(e) => updateForm({ incidentTime: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Row 2, Col 3: Place of Incident */}
                  <div>
                    <label className={labelCls}>
                      Place of Incident <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      disabled={readOnly}
                      value={form.placeOfIncident}
                      onChange={(e) => updateForm({ placeOfIncident: e.target.value })}
                      placeholder="e.g. Sector 29 Market, Panipat"
                    />
                  </div>
                </div>
              </div>

              {/* Act & Sections (Exact FIR/NCR searchable combobox UI) */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3">
                {readOnly ? (
                  <h3 className="text-sm font-bold text-slate-900">
                    Act & Sections <span className="text-red-500">*</span>
                  </h3>
                ) : (
                  <div className="flex flex-col md:flex-row md:items-end gap-3">
                    <h3 className="text-sm font-bold text-slate-900 shrink-0 md:pb-2 whitespace-nowrap">
                      Act & Sections <span className="text-red-500">*</span>
                    </h3>

                    {/* Searchable Categorized Act Dropdown */}
                    <div className="flex-1 min-w-0 relative" ref={actDropdownRef}>
                      <label className={`${labelCls} text-center`}>Act</label>
                      <button
                        type="button"
                        onClick={() => {
                          if (isActDropdownOpen) {
                            setIsActDropdownOpen(false);
                          } else {
                            const rect = actDropdownRef.current?.getBoundingClientRect();
                            if (rect) {
                              setActDropdownPos({
                                top: rect.bottom + 6,
                                left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
                                width: rect.width,
                              });
                            }
                            setIsActDropdownOpen(true);
                          }
                          setIsSectionDropdownOpen(false);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between text-xs text-slate-800 hover:border-slate-300 cursor-pointer"
                      >
                        <span className="truncate font-medium">
                          {activeAct ? activeAct.name || activeAct.title : "Select Act..."}
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                      </button>

                      {isActDropdownOpen && actDropdownPos && typeof document !== "undefined" && createPortal(
                        <div
                          ref={actDropdownPanelRef}
                          style={{
                            top: actDropdownPos.top,
                            left: actDropdownPos.left,
                            width: actDropdownPos.width,
                          }}
                          className="fixed z-[55] rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-2"
                        >
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                            <input
                              type="text"
                              autoFocus
                              value={actFilter}
                              onChange={(e) => setActFilter(e.target.value)}
                              placeholder="Search Act (BNS, BNSS, CrPC, Police...)"
                              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-[#203c88]/20"
                            />
                            {actFilter && (
                              <button
                                type="button"
                                onClick={() => setActFilter("")}
                                className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                            {filteredActs.length === 0 ? (
                              <div className="p-3 text-center text-xs text-slate-500">
                                No matching acts found.
                              </div>
                            ) : (
                              Array.from(new Set(filteredActs.map((a) => a.category))).map(
                                (cat) => (
                                  <div key={cat} className="p-1">
                                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 bg-slate-50 rounded">
                                      {cat}
                                    </div>
                                    <div className="space-y-0.5 mt-0.5">
                                      {filteredActs
                                        .filter((a) => a.category === cat)
                                        .map((act) => {
                                          const isSelected = activeAct?.id === act.id;
                                          return (
                                            <div
                                              key={act.id}
                                              onClick={() => {
                                                setSelectedActId(act.id);
                                                setSelectedSections([]);
                                                setSectionFilter("");
                                                setIsActDropdownOpen(false);
                                                setActFilter("");
                                              }}
                                              className={`p-2 flex items-center justify-between cursor-pointer text-xs rounded-md transition-colors ${
                                                isSelected
                                                  ? "bg-blue-50 text-blue-950 font-semibold border border-blue-200"
                                                  : "hover:bg-slate-50 text-slate-700"
                                              }`}
                                            >
                                              <span className="truncate pr-2">
                                                {act.name || act.title}
                                              </span>
                                              {isSelected && (
                                                <Check className="w-4 h-4 text-blue-600 shrink-0" />
                                              )}
                                            </div>
                                          );
                                        })}
                                    </div>
                                  </div>
                                )
                              )
                            )}
                          </div>
                        </div>,
                        document.body
                      )}
                    </div>

                    {/* Multi-Select Checkbox Section Dropdown */}
                    <div className="flex-1 min-w-0 relative" ref={sectionDropdownRef}>
                      <label className={`${labelCls} text-center`}>Section(s)</label>
                      <button
                        type="button"
                        disabled={!activeAct}
                        onClick={() => {
                          if (isSectionDropdownOpen) {
                            setIsSectionDropdownOpen(false);
                          } else {
                            const rect = sectionDropdownRef.current?.getBoundingClientRect();
                            if (rect) {
                              setSectionDropdownPos({
                                top: rect.bottom + 6,
                                left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
                                width: rect.width,
                              });
                            }
                            setIsSectionDropdownOpen(true);
                          }
                          setIsActDropdownOpen(false);
                        }}
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white flex items-center justify-between text-xs text-slate-800 hover:border-slate-300 cursor-pointer disabled:bg-slate-50"
                      >
                        <span className="truncate font-mono">
                          {selectedSections.length > 0
                            ? selectedSections.join(", ")
                            : "Select Section(s)..."}
                        </span>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-2" />
                      </button>

                      {isSectionDropdownOpen && activeAct && sectionDropdownPos && typeof document !== "undefined" && createPortal(
                        <div
                          ref={sectionDropdownPanelRef}
                          style={{
                            top: sectionDropdownPos.top,
                            left: sectionDropdownPos.left,
                            width: sectionDropdownPos.width,
                          }}
                          className="fixed z-[55] rounded-xl border border-slate-200 bg-white shadow-xl p-2 space-y-2"
                        >
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                            <input
                              type="text"
                              autoFocus
                              value={sectionFilter}
                              onChange={(e) => setSectionFilter(e.target.value)}
                              placeholder="Search section number or title..."
                              className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#203c88]/20"
                            />
                            {sectionFilter && (
                              <button
                                type="button"
                                onClick={() => setSectionFilter("")}
                                className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                            {filteredSections.length > 0 ? (
                              filteredSections.map((sec, secIdx) => {
                                const isSelected = selectedSections.includes(sec.sectionNumber);
                                return (
                                  <div
                                    key={`${sec.sectionNumber}-${secIdx}`}
                                    onClick={() => handleToggleSection(sec.sectionNumber)}
                                    className={`p-2 flex items-start gap-2 cursor-pointer text-xs rounded-md transition-colors ${
                                      isSelected
                                        ? "bg-blue-50 text-blue-950 font-semibold border border-blue-200"
                                        : "hover:bg-slate-50 text-slate-700"
                                    }`}
                                  >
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
                                        <span className="text-[11px] text-slate-600 font-normal">
                                          — {sec.title}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })
                            ) : (
                              <div className="p-3 text-center text-xs text-slate-500">
                                No section found for &ldquo;{sectionFilter}&rdquo;.
                              </div>
                            )}
                          </div>
                          <div className="pt-1 flex items-center justify-between border-t border-slate-100 text-[11px]">
                            <span className="text-slate-600 font-medium">
                              {selectedSections.length} section(s) selected
                            </span>
                            <button
                              type="button"
                              onClick={() => setIsSectionDropdownOpen(false)}
                              className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Done
                            </button>
                          </div>
                        </div>,
                        document.body
                      )}
                    </div>

                    <div className="shrink-0">
                      <Button
                        type="button"
                        onClick={handleAddActSection}
                        className="h-9 px-5 bg-[#203c88] hover:bg-[#1a3273] text-white font-semibold"
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left w-14">S.No.</th>
                        <th className="px-3 py-2 text-left">Act Name</th>
                        <th className="px-3 py-2 text-left">Section</th>
                        {!readOnly && <th className="px-3 py-2 text-right w-20">Action</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {form.actsAndSections.length === 0 ? (
                        <tr>
                          <td
                            colSpan={readOnly ? 3 : 4}
                            className="px-3 py-4 text-center text-slate-400"
                          >
                            No Acts & Sections added yet.
                          </td>
                        </tr>
                      ) : (
                        form.actsAndSections.map((item, idx) => (
                          <tr key={item.id} className="border-b last:border-b-0 border-slate-100">
                            <td className="px-3 py-2 font-medium text-slate-700">{idx + 1}</td>
                            <td className="px-3 py-2 text-slate-900">{item.actName}</td>
                            <td className="px-3 py-2">
                              <span className="inline-block px-2 py-0.5 rounded bg-blue-50 text-[#203c88] font-semibold">
                                Sec {item.section}
                              </span>
                              {item.sectionTitle && (
                                <span className="ml-2 text-slate-500">{item.sectionTitle}</span>
                              )}
                            </td>
                            {!readOnly && (
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateForm({
                                      actsAndSections: form.actsAndSections.filter(
                                        (a) => a.id !== item.id
                                      ),
                                    })
                                  }
                                  className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                  title="Remove"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PARTIES (Petitioner Yes/No, Accused Mandatory, Witness Optional) */}
          {activeTab === "parties" && (
            <div className="space-y-4">
              {/* Petitioner Section */}
              <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Petitioner Details</h3>
                    <p className="text-xs text-slate-500">Any Petitioner Details?</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => updateForm({ hasPetitioner: false })}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                        !form.hasPetitioner
                          ? "bg-[#203c88] text-white border-[#203c88]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => updateForm({ hasPetitioner: true })}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                        form.hasPetitioner
                          ? "bg-[#203c88] text-white border-[#203c88]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Yes
                    </button>
                  </div>
                </div>

                {form.hasPetitioner && form.petitioner && (
                  <div className="space-y-4 pt-3 border-t border-slate-100">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className={labelCls}>UID (Aadhaar)</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.uid || ""}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, uid: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>First Name</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.firstName}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, firstName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Middle Name</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.middleName || ""}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, middleName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Last Name</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.lastName || ""}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, lastName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Mobile No.</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.mobileNo || ""}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, mobileNo: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Landline No.</label>
                        <input
                          type="text"
                          className={inputCls}
                          disabled={readOnly}
                          value={form.petitioner.landlineNo || ""}
                          onChange={(e) =>
                            updateForm({
                              petitioner: { ...form.petitioner!, landlineNo: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>

                    <AddressFieldsBlock
                      title="Present Address"
                      address={form.petitioner.presentAddress}
                      disabled={readOnly}
                      onChange={(next) =>
                        updateForm({
                          petitioner: {
                            ...form.petitioner!,
                            presentAddress: next,
                            permanentAddress: form.petitioner!.sameAsPresent
                              ? next
                              : form.petitioner!.permanentAddress,
                          },
                        })
                      }
                    />

                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={readOnly}
                        checked={form.petitioner.sameAsPresent}
                        onChange={(e) =>
                          updateForm({
                            petitioner: {
                              ...form.petitioner!,
                              sameAsPresent: e.target.checked,
                              permanentAddress: e.target.checked
                                ? form.petitioner!.presentAddress
                                : form.petitioner!.permanentAddress,
                            },
                          })
                        }
                      />
                      Permanent Address same as Present Address
                    </label>

                    {!form.petitioner.sameAsPresent && (
                      <AddressFieldsBlock
                        title="Permanent Address"
                        address={form.petitioner.permanentAddress}
                        disabled={readOnly}
                        onChange={(next) =>
                          updateForm({
                            petitioner: { ...form.petitioner!, permanentAddress: next },
                          })
                        }
                      />
                    )}
                  </div>
                )}
              </div>

              {/* Accused Section (MANDATORY min 1) */}
              <div
                ref={accusedSectionRef}
                className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Accused Details <span className="text-red-500">*</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      At least 1 accused is mandatory before final submit.
                    </p>
                  </div>
                  {!readOnly && !accusedModal && (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setShowExistingAccusedModal(true)}
                        className="h-8 text-xs gap-1.5"
                      >
                        <Search className="w-3.5 h-3.5" /> Add from Existing
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={openNewAccused}
                        className="h-8 text-xs bg-[#203c88] hover:bg-[#1a3273] text-white gap-1.5"
                      >
                        <UserPlus className="w-3.5 h-3.5" /> Add New
                      </Button>
                    </div>
                  )}
                </div>

                <div ref={accusedInlineRef} />

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left w-14">S.No.</th>
                        <th className="px-3 py-2 text-left">Name & Parentage</th>
                        <th className="px-3 py-2 text-left">Mobile / Age</th>
                        <th className="px-3 py-2 text-left">Address</th>
                        {!readOnly && <th className="px-3 py-2 text-right w-24">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {form.accusedList.length === 0 ? (
                        <tr>
                          <td
                            colSpan={readOnly ? 4 : 5}
                            className="px-3 py-4 text-center text-slate-400"
                          >
                            No accused added yet.
                          </td>
                        </tr>
                      ) : (
                        form.accusedList.map((a, idx) => (
                          <tr key={a.id} className="border-b last:border-b-0 border-slate-100">
                            <td className="px-3 py-2 font-medium">{idx + 1}</td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">
                                {formatPersonFullName(a)}
                              </div>
                              {a.relativeName && (
                                <div className="text-slate-500">
                                  {a.relationType || "Rel"}: {a.relativeName}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {a.mobileNo || "-"}
                              {a.ageYears ? ` • ${a.ageYears} yrs` : ""}
                              {a.ageMonths ? ` ${a.ageMonths} mo` : ""}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatAddressCompact(a.presentAddress) || "-"}
                            </td>
                            {!readOnly && (
                              <td className="px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setAccusedModal({
                                        data: structuredClone(a),
                                        isEdit: true,
                                      })
                                    }
                                    className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                    title="Edit"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateForm({
                                        accusedList: form.accusedList.filter((x) => x.id !== a.id),
                                      })
                                    }
                                    className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                    title="Delete"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Witness Section (MANDATORY min 1) */}
              <div
                ref={witnessSectionRef}
                className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Witness Details <span className="text-red-500">*</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      At least 1 witness is mandatory before final submit.
                    </p>
                  </div>
                  {!readOnly && !witnessModal && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={openNewWitness}
                      className="h-8 text-xs gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Witness
                    </Button>
                  )}
                </div>

                <div ref={witnessInlineRef} />

                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-left w-14">S.No.</th>
                        <th className="px-3 py-2 text-left">Witness Name</th>
                        <th className="px-3 py-2 text-left">Mobile / Gender</th>
                        <th className="px-3 py-2 text-left">Address</th>
                        {!readOnly && <th className="px-3 py-2 text-right w-24">Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {form.witnessList.length === 0 ? (
                        <tr>
                          <td
                            colSpan={readOnly ? 4 : 5}
                            className="px-3 py-4 text-center text-slate-400"
                          >
                            No witnesses added yet.
                          </td>
                        </tr>
                      ) : (
                        form.witnessList.map((w, idx) => (
                          <tr key={w.id} className="border-b last:border-b-0 border-slate-100">
                            <td className="px-3 py-2 font-medium">{idx + 1}</td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">
                                {formatPersonFullName(w)}
                              </div>
                              {w.relativeName && (
                                <div className="text-slate-500">
                                  {w.relationType || "Rel"}: {w.relativeName}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {w.mobileNo1 || "-"}
                              {w.gender ? ` • ${w.gender}` : ""}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatAddressCompact(w.presentAddress) || "-"}
                            </td>
                            {!readOnly && (
                              <td className="px-3 py-2 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setWitnessModal({
                                        data: structuredClone(w),
                                        isEdit: true,
                                      })
                                    }
                                    className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateForm({
                                        witnessList: form.witnessList.filter((x) => x.id !== w.id),
                                      })
                                    }
                                    className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: INCIDENT & DOCUMENTS (Details of Incident BELOW Upload Files) */}
          {activeTab === "incident_docs" && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-5">
              <h3 className="text-sm font-bold text-slate-900">
                Incident Details, Magistrate Order & Supporting Documents
              </h3>

              {/* 2-Column Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <div>
                    <label className={labelCls}>Action Taken</label>
                    <textarea
                      rows={3}
                      className={textareaCls}
                      disabled={readOnly}
                      value={form.actionTaken}
                      onChange={(e) => updateForm({ actionTaken: e.target.value })}
                      placeholder="Brief action taken by police..."
                    />
                  </div>
                  <div>
                    <label className={labelCls}>
                      Follow-up Developments (u/s 137–143 BNSS / u/s 118–124 CrPC)
                    </label>
                    <textarea
                      rows={3}
                      className={textareaCls}
                      disabled={readOnly}
                      value={form.followUpDevelopments}
                      onChange={(e) => updateForm({ followUpDevelopments: e.target.value })}
                      placeholder="Follow-up proceedings under BNSS 137–143 / Legacy CrPC 118–124..."
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Name of Executive Magistrate</label>
                    <input
                      type="text"
                      className={inputCls}
                      disabled={readOnly}
                      value={form.executiveMagistrateName}
                      onChange={(e) => updateForm({ executiveMagistrateName: e.target.value })}
                      placeholder="e.g. SDM / Executive Magistrate"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className={labelCls}>Order No.</label>
                    <input
                      type="text"
                      className={inputCls}
                      disabled={readOnly}
                      value={form.orderNo}
                      onChange={(e) => updateForm({ orderNo: e.target.value })}
                      placeholder="Order Number (if issued)"
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Send For Judicial Custody</label>
                    <select
                      className={inputCls}
                      disabled={readOnly}
                      value={form.sendForJudicialCustody}
                      onChange={(e) => updateForm({ sendForJudicialCustody: e.target.value })}
                    >
                      <option value="">Select</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Court Name</label>
                    <input
                      type="text"
                      className={inputCls}
                      disabled={readOnly}
                      value={form.courtName}
                      onChange={(e) => updateForm({ courtName: e.target.value })}
                      placeholder={`e.g. Court of SDM, ${form.district}`}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Date of Order Issued</label>
                    <DatePickerDDMMYYYY
                      value={form.orderDate}
                      onValueChange={(v) => updateForm({ orderDate: v })}
                      disabled={readOnly}
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Remarks</label>
                    <input
                      type="text"
                      className={inputCls}
                      disabled={readOnly}
                      value={form.remarks}
                      onChange={(e) => updateForm({ remarks: e.target.value })}
                      placeholder="Additional remarks (if any)"
                    />
                  </div>
                </div>
              </div>

              {/* Supporting Documents Upload (Full-width, Multiple, Max 10 MB each) */}
              <div className="rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Upload className="w-4 h-4 text-[#203c88]" />
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Upload Supporting Documents
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Multiple PDF, JPG, PNG — Max 10 MB per file
                      </div>
                    </div>
                  </div>
                </div>

                {!readOnly && (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                      <label className={labelCls}>File Type</label>
                      <select
                        className={inputCls}
                        value={uploadFileType}
                        onChange={(e) => setUploadFileType(e.target.value)}
                      >
                        {PREVENTIVE_FILE_TYPE_OPTIONS.map((ft) => (
                          <option key={ft} value={ft}>
                            {ft}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className={labelCls}>File Sub Type</label>
                      <select
                        className={inputCls}
                        value={uploadFileSubType}
                        onChange={(e) => setUploadFileSubType(e.target.value)}
                      >
                        {(PREVENTIVE_FILE_SUBTYPE_OPTIONS[uploadFileType] || ["Other"]).map(
                          (st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div className="sm:col-span-4">
                      <label className={labelCls}>Description (max 100 chars)</label>
                      <input
                        type="text"
                        maxLength={100}
                        className={inputCls}
                        value={uploadDescription}
                        onChange={(e) => setUploadDescription(e.target.value)}
                        placeholder="Optional note..."
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        className="hidden"
                        onChange={handleFilesSelected}
                      />
                      <Button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-9 bg-[#203c88] hover:bg-[#1a3273] text-white text-xs font-semibold gap-1.5"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload File
                      </Button>
                    </div>
                  </div>
                )}

                {form.attachments.length > 0 && (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="px-3 py-2 text-left w-12">S.No.</th>
                          <th className="px-3 py-2 text-left">File Name</th>
                          <th className="px-3 py-2 text-left">Type / Sub Type</th>
                          <th className="px-3 py-2 text-left">Description</th>
                          <th className="px-3 py-2 text-right w-28">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {form.attachments.map((att, idx) => (
                          <tr key={att.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-2 font-medium text-slate-600">{idx + 1}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                {att.mimeType.startsWith("image/") ? (
                                  <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                ) : (
                                  <FileText className="w-3.5 h-3.5 text-red-500 shrink-0" />
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPreviewAttachment(att)}
                                  className="font-medium text-slate-900 hover:text-[#203c88] hover:underline truncate max-w-[220px] cursor-pointer"
                                >
                                  {att.fileName}
                                </button>
                                <span className="text-[10px] text-slate-400">
                                  {(att.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                                </span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {att.fileType} — {att.fileSubType}
                            </td>
                            <td className="px-3 py-2 text-slate-500">
                              {att.fileDescription || "-"}
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewAttachment(att)}
                                  className="p-1 text-slate-600 hover:bg-slate-100 hover:text-[#203c88] rounded cursor-pointer"
                                  title="Preview Document"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {!readOnly && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingAttachment(structuredClone(att))
                                      }
                                      className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                      title="Edit Document Details"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateForm({
                                          attachments: form.attachments.filter(
                                            (x) => x.id !== att.id
                                          ),
                                        })
                                      }
                                      className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                      title="Delete Document"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Details of Incident * — PLACED BELOW UPLOAD FILES */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-800">
                    Details of Incident <span className="text-red-500">*</span>
                  </label>
                  {!readOnly && (
                    <VoiceInputButton
                      onTranscript={(text) =>
                        updateForm({
                          detailsOfIncident: form.detailsOfIncident
                            ? `${form.detailsOfIncident} ${text}`
                            : text,
                        })
                      }
                    />
                  )}
                </div>
                <textarea
                  rows={5}
                  className={textareaCls}
                  disabled={readOnly}
                  value={form.detailsOfIncident}
                  onChange={(e) => updateForm({ detailsOfIncident: e.target.value })}
                  placeholder="Enter complete facts and circumstances of the preventive action / kalandara..."
                />
              </div>
            </div>
          )}

          {/* TAB 4: SURETY DETAILS — INLINE FORM (No Separate Modal) */}
          {activeTab === "surety" && (
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900">
                    Surety Type <span className="text-red-500">*</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        updateForm({ suretyAvailable: false });
                        setSuretyModal(null);
                      }}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                        !form.suretyAvailable
                          ? "bg-[#203c88] text-white border-[#203c88]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Not Available
                    </button>
                    <button
                      type="button"
                      disabled={readOnly}
                      onClick={() => {
                        updateForm({ suretyAvailable: true });
                        if (!suretyModal) openNewSurety();
                      }}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-all ${
                        form.suretyAvailable
                          ? "bg-[#203c88] text-white border-[#203c88]"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      Available
                    </button>
                  </div>
                </div>
                {form.suretyAvailable && !readOnly && !suretyModal && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={openNewSurety}
                    className="h-8 text-xs bg-[#203c88] hover:bg-[#1a3273] text-white gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Another Surety
                  </Button>
                )}
              </div>

              {/* Inline Surety Fields when Available is selected */}
              {form.suretyAvailable && !readOnly && suretyModal && (
                <div className="rounded-xl border border-blue-200 bg-slate-50/60 p-4 sm:p-5 space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <h4 className="text-sm font-bold text-[#203c88]">
                      {suretyModal.isEdit ? "Edit Surety Details" : "Enter Surety Details"}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setSuretyModal(null)}
                      className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Clear Form
                    </button>
                  </div>

                  {/* Personal Information */}
                  <div className="space-y-3">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Personal Information
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <div>
                        <label className={labelCls}>
                          First Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          className={inputCls}
                          value={suretyModal.data.firstName}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, firstName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Middle Name</label>
                        <input
                          className={inputCls}
                          value={suretyModal.data.middleName || ""}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, middleName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Last Name</label>
                        <input
                          className={inputCls}
                          value={suretyModal.data.lastName || ""}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, lastName: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>
                          Relation Type <span className="text-red-500">*</span>
                        </label>
                        <select
                          className={inputCls}
                          value={suretyModal.data.relationType}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, relationType: e.target.value },
                            })
                          }
                        >
                          {PREVENTIVE_RELATION_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelCls}>
                          Relative Name <span className="text-red-500">*</span>
                        </label>
                        <input
                          className={inputCls}
                          value={suretyModal.data.relativeName}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, relativeName: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* Address */}
                  <AddressFieldsBlock
                    title="Present Address"
                    address={suretyModal.data.presentAddress}
                    requiredVillage
                    requiredRegion
                    onChange={(next) =>
                      setSuretyModal({
                        ...suretyModal,
                        data: {
                          ...suretyModal.data,
                          presentAddress: next,
                          permanentAddress: suretyModal.data.sameAsPresent
                            ? next
                            : suretyModal.data.permanentAddress,
                        },
                      })
                    }
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={suretyModal.data.sameAsPresent}
                      onChange={(e) =>
                        setSuretyModal({
                          ...suretyModal,
                          data: {
                            ...suretyModal.data,
                            sameAsPresent: e.target.checked,
                            permanentAddress: e.target.checked
                              ? suretyModal.data.presentAddress
                              : suretyModal.data.permanentAddress,
                          },
                        })
                      }
                    />
                    Permanent Address same as Present Address
                  </label>
                  {!suretyModal.data.sameAsPresent && (
                    <AddressFieldsBlock
                      title="Permanent Address"
                      address={suretyModal.data.permanentAddress}
                      requiredRegion
                      onChange={(next) =>
                        setSuretyModal({
                          ...suretyModal,
                          data: { ...suretyModal.data, permanentAddress: next },
                        })
                      }
                    />
                  )}

                  {/* ID Details & Surety Amount */}
                  <div className="space-y-3">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1.5">
                      ID Details & Surety Amount
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelCls}>Country of Nationality</label>
                        <input
                          className={inputCls}
                          value={suretyModal.data.nationality || "India"}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, nationality: e.target.value },
                            })
                          }
                        />
                      </div>
                      <div>
                        <label className={labelCls}>
                          Surety Amount (₹) <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="number"
                          className={inputCls}
                          value={suretyModal.data.suretyAmount}
                          onChange={(e) =>
                            setSuretyModal({
                              ...suretyModal,
                              data: { ...suretyModal.data, suretyAmount: e.target.value },
                            })
                          }
                          placeholder="e.g. 25000"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                      <div className="sm:col-span-4">
                        <label className={labelCls}>ID Type</label>
                        <select
                          className={inputCls}
                          value={suretyModal.idTypeInput}
                          onChange={(e) =>
                            setSuretyModal({ ...suretyModal, idTypeInput: e.target.value })
                          }
                        >
                          {PREVENTIVE_ID_TYPE_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-6">
                        <label className={labelCls}>ID No.</label>
                        <input
                          className={inputCls}
                          value={suretyModal.idNoInput}
                          onChange={(e) =>
                            setSuretyModal({ ...suretyModal, idNoInput: e.target.value })
                          }
                          placeholder="Enter ID number"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Button
                          type="button"
                          className="w-full h-9 bg-[#203c88] hover:bg-[#1a3273] text-white"
                          onClick={() => {
                            if (!suretyModal.idNoInput.trim()) return;
                            const doc: PreventiveActionSuretyId = {
                              id: `sid_${Date.now()}`,
                              idType: suretyModal.idTypeInput,
                              idNumber: suretyModal.idNoInput.trim(),
                            };
                            setSuretyModal({
                              ...suretyModal,
                              idNoInput: "",
                              data: {
                                ...suretyModal.data,
                                idDocuments: [...suretyModal.data.idDocuments, doc],
                              },
                            });
                          }}
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                    {suretyModal.data.idDocuments.length > 0 && (
                      <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200">
                            <tr>
                              <th className="px-3 py-1.5 text-left w-12">S.No.</th>
                              <th className="px-3 py-1.5 text-left">ID Type</th>
                              <th className="px-3 py-1.5 text-left">ID No.</th>
                              <th className="px-3 py-1.5 text-right w-16">Delete</th>
                            </tr>
                          </thead>
                          <tbody>
                            {suretyModal.data.idDocuments.map((d, i) => (
                              <tr key={d.id} className="border-b last:border-b-0 border-slate-100">
                                <td className="px-3 py-1.5">{i + 1}</td>
                                <td className="px-3 py-1.5 font-medium">{d.idType}</td>
                                <td className="px-3 py-1.5">{d.idNumber}</td>
                                <td className="px-3 py-1.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSuretyModal({
                                        ...suretyModal,
                                        data: {
                                          ...suretyModal.data,
                                          idDocuments: suretyModal.data.idDocuments.filter(
                                            (x) => x.id !== d.id
                                          ),
                                        },
                                      })
                                    }
                                    className="text-red-500 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 inline" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                    <Button
                      type="button"
                      size="sm"
                      className="bg-[#203c88] hover:bg-[#1a3273] text-white"
                      onClick={() => {
                        if (!suretyModal.data.firstName.trim() || !suretyModal.data.relativeName.trim()) {
                          setErrorMsg("Surety First Name and Relative Name are required.");
                          return;
                        }
                        if (!suretyModal.data.suretyAmount.trim()) {
                          setErrorMsg("Please enter Surety Amount.");
                          return;
                        }
                        const suretyAddressBlocks = suretyModal.data.sameAsPresent
                          ? [{ label: "Present Address", addr: suretyModal.data.presentAddress }]
                          : [
                              { label: "Present Address", addr: suretyModal.data.presentAddress },
                              { label: "Permanent Address", addr: suretyModal.data.permanentAddress },
                            ];
                        for (const { label, addr } of suretyAddressBlocks) {
                          if (!(addr.country || "India").trim()) {
                            setErrorMsg(`${label}: Country is required.`);
                            return;
                          }
                          if (!addr.state?.trim()) {
                            setErrorMsg(`${label}: State is required.`);
                            return;
                          }
                          if (!addr.district?.trim()) {
                            setErrorMsg(`${label}: District is required.`);
                            return;
                          }
                        }
                        const list = suretyModal.isEdit
                          ? form.suretyList.map((s) =>
                              s.id === suretyModal.data.id ? suretyModal.data : s
                            )
                          : [...form.suretyList, suretyModal.data];
                        updateForm({ suretyList: list });
                        setSuretyModal(null);
                      }}
                    >
                      {suretyModal.isEdit ? "Update Surety" : "Save Surety"}
                    </Button>
                  </div>
                </div>
              )}

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left w-14">S.No.</th>
                      <th className="px-3 py-2 text-left">Name</th>
                      <th className="px-3 py-2 text-left">Address</th>
                      <th className="px-3 py-2 text-left">ID Details</th>
                      <th className="px-3 py-2 text-right">Surety Amount</th>
                      {!readOnly && <th className="px-3 py-2 text-right w-24">Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {!form.suretyAvailable || form.suretyList.length === 0 ? (
                      <tr>
                        <td
                          colSpan={readOnly ? 5 : 6}
                          className="px-3 py-6 text-center text-slate-400"
                        >
                          {form.suretyAvailable
                            ? "No surety saved yet. Fill the details above and click Save Surety."
                            : "Surety marked as Not Available."}
                        </td>
                      </tr>
                    ) : (
                      form.suretyList.map((s, idx) => (
                        <tr key={s.id} className="border-b last:border-b-0 border-slate-100">
                          <td className="px-3 py-2 font-medium">{idx + 1}</td>
                          <td className="px-3 py-2">
                            <div className="font-semibold text-slate-900">
                              {formatPersonFullName(s)}
                            </div>
                            <div className="text-slate-500">
                              {s.relationType}: {s.relativeName}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {formatAddressCompact(s.presentAddress) || "-"}
                          </td>
                          <td className="px-3 py-2 text-slate-700">
                            {s.idDocuments.length > 0
                              ? s.idDocuments
                                  .map((d) => `${d.idType}: ${d.idNumber}`)
                                  .join(", ")
                              : "-"}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-slate-900">
                            ₹{Number(s.suretyAmount || 0).toLocaleString("en-IN")}
                          </td>
                          {!readOnly && (
                            <td className="px-3 py-2 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSuretyModal({
                                      data: structuredClone(s),
                                      isEdit: true,
                                      idTypeInput: "Aadhaar Card",
                                      idNoInput: "",
                                    })
                                  }
                                  className="p-1 text-blue-600 hover:bg-blue-50 rounded cursor-pointer"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateForm({
                                      suretyList: form.suretyList.filter((x) => x.id !== s.id),
                                    })
                                  }
                                  className="p-1 text-red-500 hover:bg-red-50 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer Bar — Save Draft | Previous | Next/Submit (No Close Button) */}
        <div className="bg-white border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-end gap-2 shrink-0">
          {!readOnly && form.status !== "SUBMITTED" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={handleSaveDraft}
              className="h-9 gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Draft
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={tabIdx === 0}
            onClick={goPrev}
            className="h-9 gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Previous
          </Button>
          {tabIdx < TABS.length - 1 ? (
            <Button
              type="button"
              size="sm"
              onClick={goNext}
              className="h-9 bg-[#203c88] hover:bg-[#1a3273] text-white gap-1.5"
            >
              Next <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          ) : !readOnly ? (
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={handleRequestSubmit}
              className="h-9 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <FileCheck2 className="w-4 h-4" />
              {saving
                ? "Saving..."
                : form.status === "SUBMITTED"
                ? "Save Changes"
                : "Submit Preventive Action"}
            </Button>
          ) : null}
        </div>
      </div>

      {/* GD Lookup Popup */}
      <GDLookupDialog
        isOpen={showGdDialog}
        onClose={() => setShowGdDialog(false)}
        filterMode="preventive"
        useShortDiaryNumber
        initialQuery={form.gdNumber}
        onSelectRecord={handleSelectGd}
      />

      {/* Add from Existing Accused Modal */}
      {showExistingAccusedModal && (
        <div className="fixed inset-0 z-[60] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#0b1f3a] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">Add Accused from Existing FIR / NCR Records</h3>
              <button
                type="button"
                onClick={() => setShowExistingAccusedModal(false)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 flex-1 overflow-y-auto">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div
                  className="flex items-center gap-3 text-xs text-slate-700"
                  role="radiogroup"
                  aria-label="Search FIR or NCR records"
                >
                  <span className="font-medium">Search in:</span>
                  {(["FIR", "NCR"] as const).map((source) => (
                    <label
                      key={source}
                      className="inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="existing-accused-source"
                        value={source}
                        checked={existingSourceType === source}
                        onChange={() => setExistingSourceType(source)}
                        className="accent-[#203c88]"
                      />
                      {source}
                    </label>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-slate-700">Date Range:</span>
                  <div className="w-[140px]">
                    <DatePickerDDMMYYYY
                      value={existingDateFrom}
                      onValueChange={setExistingDateFrom}
                      placeholder="From"
                      min="1900-01-01"
                      max={existingDateTo || getTodayIsoIST()}
                    />
                  </div>
                  <span className="text-slate-400 text-xs">–</span>
                  <div className="w-[140px]">
                    <DatePickerDDMMYYYY
                      value={existingDateTo}
                      onValueChange={setExistingDateTo}
                      placeholder="To"
                      min={existingDateFrom || "1900-01-01"}
                      max={getTodayIsoIST()}
                    />
                  </div>
                  {existingDateFrom || existingDateTo ? (
                    <button
                      type="button"
                      onClick={() => {
                        setExistingDateFrom("");
                        setExistingDateTo("");
                      }}
                      className="text-xs font-medium text-red-600 hover:text-red-700 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">(optional)</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_170px_170px] gap-2">
                <input
                  type="text"
                  className={inputCls}
                  value={existingSearch}
                  onChange={(e) => setExistingSearch(e.target.value)}
                  placeholder={`Search ${existingSourceType} No. or Accused Name (First / Middle / Last)...`}
                />
                <select
                  className={inputCls}
                  value={existingRelationType}
                  onChange={(e) => setExistingRelationType(e.target.value)}
                  aria-label="Filter by relation type"
                >
                  <option value="">Relation Type: All</option>
                  {existingRelationOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  className={inputCls}
                  value={existingRelativeName}
                  onChange={(e) => setExistingRelativeName(e.target.value)}
                  placeholder="Relative Name"
                  aria-label="Filter by relative name"
                />
              </div>
              {visibleExistingAccused.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-400">
                  No matching existing accused found.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>
                      Showing {existingSafePage * EXISTING_ACCUSED_PAGE_SIZE + 1}–
                      {Math.min(
                        (existingSafePage + 1) * EXISTING_ACCUSED_PAGE_SIZE,
                        existingAccusedCandidates.length
                      )}{" "}
                      of {existingAccusedCandidates.length} matching accused
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {visibleExistingAccused.map((c) => (
                    <div
                      key={c.key}
                      className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{c.name}</div>
                        <div className="text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span
                            className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              c.sourceType === "NCR"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-blue-50 text-[#203c88]"
                            }`}
                          >
                            {c.sourceType}
                          </span>
                          <span>{c.firNumber}</span>
                          {c.mobile ? <span>{c.mobile}</span> : null}
                          {c.age ? <span>Age: {c.age}</span> : null}
                        </div>
                        {(c.relationType || c.relativeName) && (
                          <div className="text-slate-500 mt-0.5">
                            {c.relationType || "Relation"}
                            {c.relativeName ? `: ${c.relativeName}` : ""}
                          </div>
                        )}
                        {c.address && (
                          <div
                            className="text-slate-400 mt-0.5 max-w-[520px] truncate"
                            title={c.address}
                          >
                            Address: {c.address}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-xs bg-[#203c88] hover:bg-[#1a3273] text-white shrink-0"
                        onClick={() => {
                          const parts = c.name.trim().split(/\s+/);
                          const firstName = c.firstName || parts[0] || c.name;
                          const middleName =
                            c.middleName ||
                            (parts.length > 2 ? parts.slice(1, -1).join(" ") : "");
                          const lastName =
                            c.lastName ||
                            (parts.length > 1 ? parts[parts.length - 1] : "");
                          const acc: PreventiveActionAccused = {
                            id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                            firstName,
                            middleName,
                            lastName,
                            relativeName: c.relativeName,
                            relationType: c.relationType || "Father",
                            ageYears: c.age,
                            mobileNo: c.mobile,
                            presentAddress: {
                              ...createEmptyAddress(addrDefaults),
                              villageTownCity: c.address,
                            },
                            sameAsPresent: true,
                            permanentAddress: {
                              ...createEmptyAddress(addrDefaults),
                              villageTownCity: c.address,
                            },
                          };
                          updateForm({ accusedList: [...form.accusedList, acc] });
                          setShowExistingAccusedModal(false);
                        }}
                      >
                        Add
                      </Button>
                    </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      Page {existingSafePage + 1} of {existingTotalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={existingSafePage <= 0}
                        onClick={() => setExistingPage(Math.max(0, existingSafePage - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        disabled={existingSafePage >= existingTotalPages - 1}
                        onClick={() =>
                          setExistingPage(Math.min(existingTotalPages - 1, existingSafePage + 1))
                        }
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Accused inline form */}
      {accusedModal && accusedInlineRef.current && createPortal(
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs w-full flex flex-col overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 text-slate-900 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold">
              {accusedModal.isEdit ? "Edit Accused Details" : "Add Accused Details"}
            </h3>
            <button
              type="button"
              onClick={() => setAccusedModal(null)}
              className="p-1 rounded hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-4 flex-1 space-y-4">
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-slate-900">Personal Information</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className={labelCls}>UID</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.uid || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, uid: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>NPR</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.npr || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, npr: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>
                        First Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.firstName}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, firstName: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Middle Name</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.middleName || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, middleName: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Last Name</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.lastName || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, lastName: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Mobile No.</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.mobileNo || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, mobileNo: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Relation Type</label>
                      <select
                        className={inputCls}
                        value={accusedModal.data.relationType || "Father"}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, relationType: e.target.value },
                          })
                        }
                      >
                        {PREVENTIVE_RELATION_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Relative Name</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.relativeName || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, relativeName: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Category</label>
                      <select
                        className={inputCls}
                        value={accusedModal.data.category || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, category: e.target.value },
                          })
                        }
                      >
                        <option value="">Select</option>
                        {PREVENTIVE_CATEGORY_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-3">
                      <label className={labelCls}>Arrest Detail</label>
                      <textarea
                        rows={2}
                        className={textareaCls}
                        value={accusedModal.data.arrestDetail || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, arrestDetail: e.target.value },
                          })
                        }
                      />
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div>
                      <label className={labelCls}>Date of Birth</label>
                      <DatePickerDDMMYYYY
                        value={accusedModal.data.dob || ""}
                        onValueChange={(v) => {
                          const age = ageFromDob(v);
                          setAccusedModal({
                            ...accusedModal,
                            data: {
                              ...accusedModal.data,
                              dob: v,
                              yearOfBirth: v ? v.slice(0, 4) : "",
                              ageYears: age.years,
                              ageMonths: age.months,
                            },
                          });
                        }}
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Year of Birth</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.yearOfBirth || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, yearOfBirth: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Age (Years)</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.ageYears || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, ageYears: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelCls}>Age (Months)</label>
                      <input
                        className={inputCls}
                        value={accusedModal.data.ageMonths || ""}
                        onChange={(e) =>
                          setAccusedModal({
                            ...accusedModal,
                            data: { ...accusedModal.data, ageMonths: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div className="col-span-2">
                      <label className={labelCls}>Age Range (From–To)</label>
                      <div className="flex gap-1">
                        <input
                          className={inputCls}
                          placeholder="From"
                          value={accusedModal.data.ageRangeFrom || ""}
                          onChange={(e) =>
                            setAccusedModal({
                              ...accusedModal,
                              data: { ...accusedModal.data, ageRangeFrom: e.target.value },
                            })
                          }
                        />
                        <input
                          className={inputCls}
                          placeholder="To"
                          value={accusedModal.data.ageRangeTo || ""}
                          onChange={(e) =>
                            setAccusedModal({
                              ...accusedModal,
                              data: { ...accusedModal.data, ageRangeTo: e.target.value },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
              <h4 className="text-xs font-bold text-slate-900">Address</h4>
              <div className="space-y-4">
                <AddressFieldsBlock
                    title="Present Address"
                    address={accusedModal.data.presentAddress}
                    requiredVillage
                    requiredRegion
                    onChange={(next) =>
                      setAccusedModal({
                        ...accusedModal,
                        data: {
                          ...accusedModal.data,
                          presentAddress: next,
                          permanentAddress: accusedModal.data.sameAsPresent
                            ? next
                            : accusedModal.data.permanentAddress,
                        },
                      })
                    }
                  />
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={accusedModal.data.sameAsPresent}
                      onChange={(e) =>
                        setAccusedModal({
                          ...accusedModal,
                          data: {
                            ...accusedModal.data,
                            sameAsPresent: e.target.checked,
                            permanentAddress: e.target.checked
                              ? accusedModal.data.presentAddress
                              : accusedModal.data.permanentAddress,
                          },
                        })
                      }
                    />
                    Permanent Address same as Present Address
                  </label>
                  {!accusedModal.data.sameAsPresent && (
                    <AddressFieldsBlock
                      title="Permanent Address"
                      address={accusedModal.data.permanentAddress}
                      requiredRegion
                      onChange={(next) =>
                        setAccusedModal({
                          ...accusedModal,
                          data: { ...accusedModal.data, permanentAddress: next },
                        })
                      }
                    />
                  )}
                </div>
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <Button variant="outline" size="sm" onClick={() => setAccusedModal(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-[#203c88] hover:bg-[#1a3273] text-white"
                onClick={() => {
                  if (!accusedModal.data.firstName.trim()) {
                    setErrorMsg("Accused First Name is required.");
                    return;
                  }
                  const addressBlocksToCheck = accusedModal.data.sameAsPresent
                    ? [{ label: "Present Address", addr: accusedModal.data.presentAddress }]
                    : [
                        { label: "Present Address", addr: accusedModal.data.presentAddress },
                        { label: "Permanent Address", addr: accusedModal.data.permanentAddress },
                      ];
                  for (const { label, addr } of addressBlocksToCheck) {
                    if (!(addr.country || "India").trim()) {
                      setErrorMsg(`${label}: Country is required.`);
                      return;
                    }
                    if (!addr.state?.trim()) {
                      setErrorMsg(`${label}: State is required.`);
                      return;
                    }
                    if (!addr.district?.trim()) {
                      setErrorMsg(`${label}: District is required.`);
                      return;
                    }
                  }
                  const list = accusedModal.isEdit
                    ? form.accusedList.map((a) =>
                        a.id === accusedModal.data.id ? accusedModal.data : a
                      )
                    : [...form.accusedList, accusedModal.data];
                  updateForm({ accusedList: list });
                  setAccusedModal(null);
                  scrollToSection(accusedSectionRef);
                }}
              >
                Save Accused
              </Button>
            </div>
          </div>,
          accusedInlineRef.current
      )}

      {/* Witness inline form */}
      {witnessModal && witnessInlineRef.current && createPortal(
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs w-full flex flex-col overflow-hidden">
          <div className="p-4 flex-1 space-y-4">
            <div className="space-y-4">
              <h4 className="text-xs font-bold text-slate-900">Personal Information</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className={labelCls}>
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.firstName}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, firstName: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Middle Name</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.middleName || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, middleName: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Last Name</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.lastName || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, lastName: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Mobile No. 1</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.mobileNo1 || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, mobileNo1: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Mobile No. 2</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.mobileNo2 || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, mobileNo2: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Email ID</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.emailId || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, emailId: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Relation Type</label>
                    <select
                      className={inputCls}
                      value={witnessModal.data.relationType || "Father"}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, relationType: e.target.value },
                        })
                      }
                    >
                      {PREVENTIVE_RELATION_OPTIONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Relative Name</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.relativeName || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, relativeName: e.target.value },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label className={labelCls}>Gender</label>
                    <select
                      className={inputCls}
                      value={witnessModal.data.gender || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, gender: e.target.value },
                        })
                      }
                    >
                      <option value="">Select</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>Age (Years)</label>
                    <input
                      className={inputCls}
                      value={witnessModal.data.ageYears || ""}
                      onChange={(e) =>
                        setWitnessModal({
                          ...witnessModal,
                          data: { ...witnessModal.data, ageYears: e.target.value },
                        })
                      }
                    />
                  </div>
                </div>
              <h4 className="text-xs font-bold text-slate-900">Address</h4>
              <AddressFieldsBlock
                  title="Present Address"
                  address={witnessModal.data.presentAddress}
                  requiredVillage
                  requiredRegion
                  onChange={(next) =>
                    setWitnessModal({
                      ...witnessModal,
                      data: {
                        ...witnessModal.data,
                        presentAddress: next,
                        permanentAddress: witnessModal.data.sameAsPresent
                          ? next
                          : witnessModal.data.permanentAddress,
                      },
                    })
                  }
                />
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={witnessModal.data.sameAsPresent}
                  onChange={(e) =>
                    setWitnessModal({
                      ...witnessModal,
                      data: {
                        ...witnessModal.data,
                        sameAsPresent: e.target.checked,
                        permanentAddress: e.target.checked
                          ? witnessModal.data.presentAddress
                          : witnessModal.data.permanentAddress,
                      },
                    })
                  }
                />
                Permanent Address same as Present Address
              </label>
              {!witnessModal.data.sameAsPresent && (
                <AddressFieldsBlock
                  title="Permanent Address"
                  address={witnessModal.data.permanentAddress}
                  requiredRegion
                  onChange={(next) =>
                    setWitnessModal({
                      ...witnessModal,
                      data: { ...witnessModal.data, permanentAddress: next },
                    })
                  }
                />
              )}
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <Button variant="outline" size="sm" onClick={() => setWitnessModal(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-[#203c88] hover:bg-[#1a3273] text-white"
                onClick={() => {
                  if (!witnessModal.data.firstName.trim()) {
                    setErrorMsg("Witness First Name is required.");
                    return;
                  }
                  const witnessAddressBlocks = witnessModal.data.sameAsPresent
                    ? [{ label: "Present Address", addr: witnessModal.data.presentAddress }]
                    : [
                        { label: "Present Address", addr: witnessModal.data.presentAddress },
                        { label: "Permanent Address", addr: witnessModal.data.permanentAddress },
                      ];
                  for (const { label, addr } of witnessAddressBlocks) {
                    if (!(addr.country || "India").trim()) {
                      setErrorMsg(`${label}: Country is required.`);
                      return;
                    }
                    if (!addr.state?.trim()) {
                      setErrorMsg(`${label}: State is required.`);
                      return;
                    }
                    if (!addr.district?.trim()) {
                      setErrorMsg(`${label}: District is required.`);
                      return;
                    }
                  }
                  const list = witnessModal.isEdit
                    ? form.witnessList.map((w) =>
                        w.id === witnessModal.data.id ? witnessModal.data : w
                      )
                    : [...form.witnessList, witnessModal.data];
                  updateForm({ witnessList: list });
                  setWitnessModal(null);
                  scrollToSection(witnessSectionRef);
                }}
              >
                Save Witness
              </Button>
            </div>
          </div>,
          witnessInlineRef.current
      )}

      {/* Document Preview Modal */}
      {previewAttachment && (
        <div className="fixed inset-0 z-[70] bg-slate-900/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-[#0b1f3a] text-white flex items-center justify-between shrink-0">
              <div className="min-w-0 pr-3">
                <h3 className="text-sm font-semibold truncate">{previewAttachment.fileName}</h3>
                <p className="text-[11px] text-slate-300">
                  {previewAttachment.fileType} — {previewAttachment.fileSubType}
                  {previewAttachment.fileDescription ? ` • ${previewAttachment.fileDescription}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewAttachment.dataUrl}
                  download={previewAttachment.fileName}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1.5 rounded hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center">
              {previewAttachment.mimeType.startsWith("image/") ? (
                <img
                  src={previewAttachment.dataUrl}
                  alt={previewAttachment.fileName}
                  className="max-w-full max-h-[75vh] rounded shadow bg-white"
                />
              ) : (
                <iframe
                  src={previewAttachment.dataUrl}
                  title={previewAttachment.fileName}
                  className="w-full h-[75vh] rounded border border-slate-300 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Document Edit Metadata Modal */}
      {editingAttachment && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-4 py-3 bg-[#0b1f3a] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">Edit Document Details</h3>
              <button
                type="button"
                onClick={() => setEditingAttachment(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className={labelCls}>File Name</label>
                <input
                  className={inputCls}
                  value={editingAttachment.fileName}
                  onChange={(e) =>
                    setEditingAttachment({ ...editingAttachment, fileName: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={labelCls}>File Type</label>
                <select
                  className={inputCls}
                  value={editingAttachment.fileType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    const subs = PREVENTIVE_FILE_SUBTYPE_OPTIONS[nextType] || ["Other"];
                    setEditingAttachment({
                      ...editingAttachment,
                      fileType: nextType,
                      fileSubType: subs[0],
                    });
                  }}
                >
                  {PREVENTIVE_FILE_TYPE_OPTIONS.map((ft) => (
                    <option key={ft} value={ft}>
                      {ft}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>File Sub Type</label>
                <select
                  className={inputCls}
                  value={editingAttachment.fileSubType}
                  onChange={(e) =>
                    setEditingAttachment({
                      ...editingAttachment,
                      fileSubType: e.target.value,
                    })
                  }
                >
                  {(PREVENTIVE_FILE_SUBTYPE_OPTIONS[editingAttachment.fileType] || ["Other"]).map(
                    (st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className={labelCls}>Description (max 100 chars)</label>
                <input
                  maxLength={100}
                  className={inputCls}
                  value={editingAttachment.fileDescription || ""}
                  onChange={(e) =>
                    setEditingAttachment({
                      ...editingAttachment,
                      fileDescription: e.target.value,
                    })
                  }
                />
              </div>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <Button variant="outline" size="sm" onClick={() => setEditingAttachment(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="bg-[#203c88] hover:bg-[#1a3273] text-white"
                onClick={() => {
                  updateForm({
                    attachments: form.attachments.map((a) =>
                      a.id === editingAttachment.id ? editingAttachment : a
                    ),
                  });
                  setEditingAttachment(null);
                }}
              >
                Save Changes
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Submit Dialog */}
      {showConfirmSubmit && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Confirm Submission
            </h3>
            <p className="text-sm text-slate-600">
              Are you sure you want to submit this Preventive Action / Istagasa / Kalandara record?
              A registration number in format <b>0001/{form.regYear}</b> will be assigned automatically.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowConfirmSubmit(false)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmSubmit}
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Yes, Submit
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
