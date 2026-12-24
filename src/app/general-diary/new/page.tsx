"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  User,
  Save,
  RotateCcw,
  Sparkles,
  FileText,
  Search,
  Check,
  ChevronDown,
  Plus,
  Scale,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { GeneralDiaryService, cleanGdNarrative } from "@/services/generalDiaryService";
import { universalEvidenceService } from "@/services/universalEvidenceService";
import {
  GeneralDiaryRecord,
  GDEntryTypeConfig,
  GDOfficerParticulars,
  GDUploadedDocument,
} from "@/types/generalDiary";
import {
  Upload,
  Paperclip,
  Trash2,
  Eye,
  Loader2,
  FileDown,
  Image as ImageIcon,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ActsService } from "@/services/actsService";
import { getUnifiedActsCatalog, UnifiedActOption } from "@/lib/cmsActsData";
import { FIRActSectionEntry } from "@/types";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { AutoSuggestField } from "@/components/ui/auto-suggest-field";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { DropdownManagerService } from "@/services/dropdownManagerService";
import { LEGACY_GD_TYPE_CODES } from "@/lib/generalDiaryConfig";
import { CmsAgentService } from "@/services/agent/cmsAgentService";
import {
  formatGDDateKey,
  formatGDTimeDisplay24,
  parseGDActivityDateTime,
  toDDMMYYYY,
} from "@/lib/gdDateTime";

function parse24HourParts(hhmm24: string): { hour: number; minute: number } {
  const [hs, ms] = (hhmm24 || "").split(":");
  const h = Number.parseInt(hs || "0", 10);
  const m = Number.parseInt(ms || "0", 10);
  return {
    hour: Number.isFinite(h) ? Math.min(23, Math.max(0, h)) : 0,
    minute: Number.isFinite(m) ? Math.min(59, Math.max(0, m)) : 0,
  };
}

// Strict officer ranking priority hierarchy:
// 1. Inspector / SHO (Priority 50)
// 2. Sub-Inspector / SI (Priority 40)
// 3. Assistant Sub-Inspector / ASI (Priority 30) - STRICTLY BELOW SI
// 4. Head Constable / HC (Priority 20)
// 5. Constable / Ct (Priority 10)
// 6. Other (Priority 0)
export const getRankPriority = (rankStr: string = "", nameStr: string = ""): number => {
  const upperRank = (rankStr || "").toUpperCase().trim();
  const upperName = (nameStr || "").toUpperCase().trim();
  const text = `${upperRank} ${upperName}`;

  // 1. ASI check FIRST: Must be evaluated before SI and Inspector because
  // "Assistant Sub-Inspector" contains "Sub-Inspector" and "Inspector"
  if (
    upperRank.includes("ASSISTANT SUB-INSPECTOR") ||
    upperRank.includes("ASSISTANT SUB INSPECTOR") ||
    /\bASI\b/.test(upperRank) ||
    upperName.startsWith("ASI ") ||
    upperName.startsWith("ASI.") ||
    /\bASI\b/.test(upperName) ||
    text.includes("ASSISTANT SUB-INSPECTOR") ||
    text.includes("ASSISTANT SUB INSPECTOR")
  ) {
    return 30; // ASI (below SI, above HC)
  }

  // 2. Sub-Inspector / SI check SECOND: Must be evaluated before Inspector because
  // "Sub-Inspector" contains "Inspector"
  if (
    upperRank.includes("SUB-INSPECTOR") ||
    upperRank.includes("SUB INSPECTOR") ||
    /\bSI\b/.test(upperRank) ||
    upperName.startsWith("SI ") ||
    upperName.startsWith("SI.") ||
    /\bSI\b/.test(upperName) ||
    text.includes("SUB-INSPECTOR") ||
    text.includes("SUB INSPECTOR")
  ) {
    return 40; // SI (above ASI, below Inspector)
  }

  // 3. Inspector / SHO check
  if (
    upperRank.includes("INSPECTOR") ||
    upperRank.includes("INSP") ||
    upperRank.includes("SHO") ||
    upperName.startsWith("INSPECTOR ") ||
    upperName.startsWith("INSP ") ||
    upperName.startsWith("SHO ") ||
    text.includes("INSPECTOR") ||
    text.includes("INSP") ||
    text.includes("SHO")
  ) {
    return 50; // Inspector (top rank)
  }

  // 4. Head Constable / HC check
  if (
    upperRank.includes("HEAD CONSTABLE") ||
    upperRank.includes("HEAD-CONSTABLE") ||
    /\bHC\b/.test(upperRank) ||
    /\bEHC\b/.test(upperRank) ||
    upperName.startsWith("HC ") ||
    upperName.startsWith("HC.") ||
    upperName.startsWith("EHC ") ||
    /\bHC\b/.test(upperName)
  ) {
    return 20; // HC (below ASI, above Constable)
  }

  // 5. Constable / Ct check
  if (
    upperRank.includes("CONSTABLE") ||
    /\bCT\b/.test(upperRank) ||
    upperName.startsWith("CT ") ||
    upperName.startsWith("CONSTABLE ") ||
    /\bCT\b/.test(upperName)
  ) {
    return 10; // Constable (lowest rank)
  }

  return 0; // Other / Custom
};

import { sortOfficersByRankAndName } from "@/lib/complaintFormatters";
export const sortOfficersList = <T extends { role?: string; rank?: string; name: string }>(list: T[]): T[] => {
  return sortOfficersByRankAndName(list);
};

function NewGDEntryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser } = useAuth();

  const editDraftId = searchParams.get("editDraft");
  const preselectedType = searchParams.get("type");

  const { officers: stationOfficers, loading: officersLoading, error: officersError } =
    useFirIoRoster(currentUser.stationName, currentUser.district, true, "diary");
  const [officerSearchQuery, setOfficerSearchQuery] = useState("");
  const sortedOfficers = useMemo(() => sortOfficersList(stationOfficers), [stationOfficers]);
  const filteredOfficers = useMemo(() => {
    if (!officerSearchQuery.trim()) return sortedOfficers;
    const q = officerSearchQuery.toLowerCase().trim();
    return sortedOfficers.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.rank.toLowerCase().includes(q) ||
        (o.pno && o.pno.toLowerCase().includes(q)) ||
        (o.beltNumber && o.beltNumber.toLowerCase().includes(q))
    );
  }, [sortedOfficers, officerSearchQuery]);
  const [draftOfficer, setDraftOfficer] = useState<GDOfficerParticulars | null>(null);

  // Form State
  const [types, setTypes] = useState<GDEntryTypeConfig[]>([]);
  const [selectedOfficerId, setSelectedOfficerId] = useState<string>(() => currentUser?.id || "");
  const [selectedType, setSelectedType] = useState<string>(preselectedType || "");

  useEffect(() => {
    if (currentUser?.id) {
      setSelectedOfficerId(currentUser.id);
    }
  }, [currentUser?.id]);

  // Officer dropdown and Add Officer state
  const [officerDropdownOpen, setOfficerDropdownOpen] = useState(false);
  const officerDropdownRef = useRef<HTMLDivElement>(null);
  const typeDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (officerDropdownRef.current && !officerDropdownRef.current.contains(e.target as Node)) {
        setOfficerDropdownOpen(false);
      }
      if (typeDropdownRef.current && !typeDropdownRef.current.contains(e.target as Node)) {
        setTypeDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Date & Time of Activity — user-selectable (back-dating allowed).
  // Defaults always show current date and time by default (never blank).
  const [activityDate, setActivityDate] = useState(() => formatGDDateKey(new Date())); // yyyy-mm-dd
  const [activityDateDisplay, setActivityDateDisplay] = useState(() => toDDMMYYYY(formatGDDateKey(new Date()))); // DD/MM/YYYY format
  const hiddenDateInputRef = useRef<HTMLInputElement>(null);
  const initialTimeParts = useMemo(() => parse24HourParts(formatGDTimeDisplay24(new Date())), []);
  const [hourSel, setHourSel] = useState(initialTimeParts.hour);
  const [minuteSel, setMinuteSel] = useState(initialTimeParts.minute);
  const serverNowRef = useRef<{ dateISO: string; time24: string } | null>(null);
  const suppressAutoTemplateRef = useRef(false);

  // Keep visible input always strictly in DD/MM/YYYY format and never blank
  useEffect(() => {
    if (activityDate) {
      setActivityDateDisplay(toDDMMYYYY(activityDate));
    } else {
      const todayISO = formatGDDateKey(new Date());
      setActivityDate(todayISO);
      setActivityDateDisplay(toDDMMYYYY(todayISO));
    }
  }, [activityDate]);

  // Subject & Brief Narrative
  const [subject, setSubject] = useState("");
  const [narrative, setNarrative] = useState("");
  const subjectInputRef = useRef<HTMLInputElement>(null);
  const narrativeTextareaRef = useRef<HTMLTextAreaElement>(null);

  // Criminal Case specific fields (mirrors FIR register)
  const [caseType, setCaseType] = useState<string>("ADULT");
  const [actsAndSections, setActsAndSections] = useState<string>("");
  const [majorAct, setMajorAct] = useState<string>("");
  const [actsAndSectionsList, setActsAndSectionsList] = useState<FIRActSectionEntry[]>([]);

  // Unified Acts & Sections Selector state (mirrors FIR Register exactly)
  const [unifiedActs, setUnifiedActs] = useState<UnifiedActOption[]>(() =>
    getUnifiedActsCatalog(ActsService.getAllActs())
  );
  const [selectedActId, setSelectedActId] = useState<string>("");
  const [actSearchQuery, setActSearchQuery] = useState("");
  const [isActDropdownOpen, setIsActDropdownOpen] = useState(false);
  const actDropdownRef = useRef<HTMLDivElement | null>(null);
  const actSearchInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [sectionSearchQuery, setSectionSearchQuery] = useState("");
  const [isSectionDropdownOpen, setIsSectionDropdownOpen] = useState(false);
  const sectionDropdownRef = useRef<HTMLDivElement | null>(null);

  // Synchronize actsAndSections string with actsAndSectionsList
  useEffect(() => {
    if (actsAndSectionsList.length > 0) {
      const formatted = actsAndSectionsList.map((a) => `${a.act}: ${a.sections}`).join("; ");
      setActsAndSections(formatted);
      if (actsAndSectionsList[0]?.act) {
        setMajorAct(actsAndSectionsList[0].act);
      }
    } else {
      setActsAndSections("");
    }
  }, [actsAndSectionsList]);

  // Load unified acts catalog asynchronously
  useEffect(() => {
    ActsService.getAllActsAsync()
      .then((acts) => {
        setUnifiedActs(getUnifiedActsCatalog(acts));
      })
      .catch(() => {});
  }, []);

  // Click-outside listener for act & section dropdowns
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

  const handleSelectAct = (actId: string) => {
    setSelectedActId(actId);
    const found = unifiedActs.find((a) => a.id === actId);
    if (found) setMajorAct(found.name);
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
    setActsAndSectionsList((prev) => [...prev, newEntry]);
    setSelectedSections([]);
    setSectionSearchQuery("");
    setIsSectionDropdownOpen(false);
  };

  // Auto-resize narrative textarea as content changes so all typed lines are visible
  const adjustTextareaHeight = () => {
    const el = narrativeTextareaRef.current;
    if (!el) return;
    // Preserve the page scroll position. Setting height to "auto" momentarily
    // collapses the textarea (and the document), which makes the browser clamp
    // scrollY back to 0 — the "page jumps to the top" symptom on long briefs.
    const scrollY = window.scrollY;
    el.style.height = "auto";
    const newHeight = Math.max(130, el.scrollHeight + 4);
    el.style.height = `${newHeight}px`;
    if (Math.abs(window.scrollY - scrollY) > 1) {
      window.scrollTo(0, scrollY);
    }
  };

  useEffect(() => {
    adjustTextareaHeight();
  }, [narrative]);

  useEffect(() => {
    window.addEventListener("resize", adjustTextareaHeight);
    return () => window.removeEventListener("resize", adjustTextareaHeight);
  }, []);

  // Attachments & Autofill State
  const [attachments, setAttachments] = useState<GDUploadedDocument[]>([]);
  const [isExtracting, setIsExtracting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<GDUploadedDocument | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEscapeKey(Boolean(previewDoc), () => setPreviewDoc(null));
  useEscapeKey(isActDropdownOpen && !previewDoc, () => setIsActDropdownOpen(false));
  useEscapeKey(isSectionDropdownOpen && !previewDoc, () => setIsSectionDropdownOpen(false));
  useEscapeKey(officerDropdownOpen && !previewDoc, () => setOfficerDropdownOpen(false));

  const loadedDraftIdRef = useRef<string | null>(null);
  const loadedDraftNarrativeRef = useRef<string | null>(null);

  // Status
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleFileUploadAndAutofill = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsExtracting(true);
    setError(null);

    try {
      const formData = new FormData();
      for (let i = 0; i < files.length; i++) {
        formData.append("files", files[i]);
      }

      const res = await fetch("/api/general-diary/extract", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to extract text from documents");
      }

      // 1. Add uploaded documents to attachments state
      if (data.files && Array.isArray(data.files)) {
        setAttachments((prev) => [...prev, ...data.files]);

        // Register each file persistently in universal evidence store
        data.files.forEach((f: any) => {
          universalEvidenceService
            .registerAndProcess({
              dataUrl: f.dataUrl,
              text: f.extractedText,
              fileName: f.name,
              fileId: f.id,
              module: "GENERAL_DIARY",
              uploadedBy: currentUser?.name || "GD Writer",
            })
            .catch((err) => console.warn("GD universal evidence registration error:", err));
        });
      }

      // 2. Autofill extracted text ONLY into GD Brief (narrative)
      if (data.extractedText) {
        setNarrative((prev) => {
          const cleanPrev = (prev || "").trim();
          const cleanExtracted = data.extractedText.trim();
          if (!cleanPrev) return cleanExtracted;
          return `${cleanPrev}\n\n${cleanExtracted}`;
        });
      }
    } catch (err: any) {
      console.error("Extraction error:", err);
      setError(err?.message || "Failed to process and extract text from uploaded files.");
    } finally {
      setIsExtracting(false);
      // Reset input so same file can be re-uploaded if desired
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemoveAttachment = (docId: string) => {
    setAttachments((prev) => prev.filter((doc) => doc.id !== docId));
  };

  // Official Haryana CMS GD types are ALWAYS shown; extra custom types
  // added via the Dropdown Manager (Settings) are appended on top.
  useEffect(() => {
    const appendCustom = (base: GDEntryTypeConfig[]) => {
      const dynamicGdTypes = DropdownManagerService.getItems("gd_types", true);
      if (!dynamicGdTypes || dynamicGdTypes.length === 0) return base;
      const customs: GDEntryTypeConfig[] = dynamicGdTypes
        .filter(
          (d) =>
            d.isActive &&
            !base.some((t) => t.code === d.code) &&
            !LEGACY_GD_TYPE_CODES.has(d.code)
        )
        .map((d) => ({
          code: d.code,
          category: "MISCELLANEOUS" as const,
          nameEn: d.label,
          nameHi: d.label,
          description: d.description || d.label,
          isEnabled: true,
          usedCount: 0,
          requiresOfficer: true,
          defaultTemplates: [],
        }));
      return [...base, ...customs];
    };

    setTypes(appendCustom(GeneralDiaryService.getTypes()));

    const handleUpdate = () => {
      setTypes(appendCustom(GeneralDiaryService.getTypes()));
    };
    window.addEventListener("cms-dropdowns-updated", handleUpdate);
    return () => window.removeEventListener("cms-dropdowns-updated", handleUpdate);
  }, []);

  // Fetch SERVER date/time as the DEFAULT for the selectable date & time
  useEffect(() => {
    if (editDraftId) return;
    let alive = true;
    GeneralDiaryService.getServerNow()
      .then((n) => {
        if (!alive) return;
        const dateISO = n.serverDateISO || formatGDDateKey(new Date());
        const time24 = n.serverTime24 || n.serverTimeDisplay || formatGDTimeDisplay24(new Date());
        setActivityDate(dateISO);
        const p = parse24HourParts(time24);
        setHourSel(p.hour);
        setMinuteSel(p.minute);
        serverNowRef.current = { dateISO, time24 };
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [editDraftId]);

  const currentOfficer = draftOfficer ||
    stationOfficers.find(officer => officer.id === selectedOfficerId) ||
    sortedOfficers[0] || { name: "", rank: "", pno: "", beltNumber: "" };

  // Quick Preset Templates generator based on selectedType and currentOfficer
  const applyTemplateForType = (typeCode: string, officerName: string) => {
    const offName = officerName || "the selected officer";

    switch (typeCode) {
      case "OPENING_OF_GD":
      case "AAGAZ_ROZNAMCHA":
        setSubject("Aagaz");
        setNarrative(
          `At 12:00 AM, it is entered that the General Diary was formally opened in accordance with Punjab Police Rule 22.48. Sentry guard inspection and lockup status verified. Current lockup strength: 0 detainees. Station armory, weapon registers, and cash chest verified. Sentry guard and MHC charge assumed. All station affairs reported in order.`
        );
        break;

      case "SAFAI_THANA":
        setSubject("Safai Thana");
        setNarrative(
          `At 06:30 AM, comprehensive cleaning and sanitary inspection of police station premises, lockup, mal-khana, barracks, and public reception was conducted. Sanitation and drinking water verified in order.`
        );
        break;

      case "ROLL_CALL":
      case "STAFF_GINTI":
        setSubject("Ginti Staff");
        setNarrative(
          `At 08:00 AM, morning roll call and staff count conducted. 18 personnel present on parade, 2 on sanctioned leave, 1 on court duty. Personnel briefed on supervisory directives, law & order vigilance, and duty assignments.`
        );
        break;

      case "DEPARTURE":
      case "RAVANGI_OFFICER":
        setSubject(`Ravangi - ${offName} for Investigation`);
        setNarrative(
          `At this time, ${offName} departed from the Police Station along with staff in government vehicle for official duty and field investigation in case enquiry. Arms and vehicle logbook verified. Entered in General Diary.`
        );
        break;

      case "ARRIVAL_RETURN":
      case "WAPSI_OFFICER":
        setSubject(`Wapsi - ${offName} from Duty`);
        setNarrative(
          `At this time, ${offName} returned safely to the Police Station along with staff after successfully concluding field investigation and spot verification. Arms deposited in order. Entered in General Diary.`
        );
        break;

      case "CLOSE_OF_GD":
      case "BANDI_ROZNAMCHA":
        setSubject("Bandi - 24-Hour Closure");
        setNarrative(
          `At 11:59 PM, the General Diary for the 24-hour cycle was formally closed and locked. All daily entries verified and recorded. Lockup secure and weapons accounted for. Register closed under PPR 22.49.`
        );
        break;

      case "DUTY_ASSIGNMENT":
        setSubject("Duty Change - Sentry Relief");
        setNarrative(
          `At this time, sentry guard and shift turnover took place. Government arms, ammunition, and lockup charge handed over in proper condition. New sentry alert on duty.`
        );
        break;

      case "COMPLAINT_RECEIVED":
        setSubject("Complaint Received - Citizen Application");
        setNarrative(
          `At this time, citizen submitted a written complaint. Intake acknowledged, computerized docket generated in CMS, and placed before SHO for enquiry officer assignment.`
        );
        break;

      case "CRIMINAL_CASE":
      case "FIR_REGISTRATION":
        setSubject("FIR Registered - Criminal Case Lodged");
        setNarrative(
          `At this time, formal FIR was registered under relevant legal sections upon substantiation of cognizable offence. Investigation assigned to investigating officer.`
        );
        break;

      case "ARREST_ACCUSED":
        setSubject("Arrest of Accused - Custodial Intake");
        setNarrative(
          `At this time, accused person was produced under arrest following legal procedure. Medical examination conducted and intimation given to family members.`
        );
        break;

      case "RELEASE_ACCUSED":
        setSubject("Release of Accused - Court Bail Granted");
        setNarrative(
          `At this time, accused person was released from police custody following valid bail order from the competent court.`
        );
        break;

      case "PROPERTY_DEPOSIT":
        setSubject("Malkhana - Case Property Deposited");
        setNarrative(
          `At this time, case property/seized items were formally deposited into the Malkhana under Register No. XIX.`
        );
        break;

      case "COURT_PRODUCTION":
        setSubject("Court Production - Accused Produced Before Magistrate");
        setNarrative(
          `At this time, accused was escorted under secure guard to the competent court for remand/judicial hearing.`
        );
        break;

      case "VEHICLE_MOVEMENT":
        setSubject("Government Vehicle - Movement Recorded");
        setNarrative(
          `At this time, government patrol vehicle departed / returned for official police duties. Logbook kilometer reading and fuel verified.`
        );
        break;

      case "BEAT_PATROLLING":
        setSubject("Beat Duty - Area Patrolling & Chequing");
        setNarrative(
          `At this time, beat patrolling staff dispatched for intensive night patrolling, vehicle chequing, and crime prevention in market and residential areas.`
        );
        break;

      case "SUPERVISORY_CHECKING":
        setSubject("Supervisory Inspection - Senior Officer Visit");
        setNarrative(
          `At this time, senior supervisory officer arrived for surprise checking of the Police Station, records, lockup, and staff alertness.`
        );
        break;

      case "INFORMATION_RECEIVED":
        setSubject("Information Received - General Station Entry");
        setNarrative(
          `At this time, information received regarding local law and order development. Relevant entries noted for station record.`
        );
        break;

      case "NAKABANDI":
        setSubject("Nakabandi - Check Point Establishment");
        setNarrative(
          `At this time, nakabandi was established at a strategic point under the supervision of the officer on duty. Vehicles and suspects were checked, identities verified against records, and the operation concluded without untoward incident.`
        );
        break;

      case "MISSING_PERSON":
        setSubject("Missing Person - Information Recorded");
        setNarrative(
          `At this time, information regarding a missing person was received and recorded. Description, last seen particulars, and photograph particulars were noted. Necessary action for tracing the missing person initiated.`
        );
        break;

      default:
        // No confirmed CMS template for this type — leave Subject and
        // GD Brief EMPTY for the officer to fill in themselves.
        break;
    }
  };

  // By default, Subject and GD Brief remain blank for the officer to enter.
  // The optional applyTemplateForType helper is retained for on-demand use if requested.

  // Preserve unsaved "Add New GD Entry" form work across Back / sidebar tab navigation
  const autosaveKey = `cms_gd_new_unsaved_draft_${currentUser?.id || "anon"}`;
  const autosaveRestoredRef = useRef(false);
  const skipNextPersistRef = useRef(false);

  const clearAutosaveDraft = () => {
    try {
      sessionStorage.removeItem(autosaveKey);
    } catch {
      // Ignore storage errors (private mode / quota)
    }
  };

  useEffect(() => {
    if (editDraftId || autosaveRestoredRef.current) return;
    autosaveRestoredRef.current = true;
    try {
      const raw = sessionStorage.getItem(autosaveKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!saved || typeof saved !== "object") return;
      skipNextPersistRef.current = true;
      if (saved.selectedType) {
        suppressAutoTemplateRef.current = true;
        setSelectedType(String(saved.selectedType));
        setTypeSearchQuery("");
        setTypeDropdownOpen(false);
      }
      if (saved.selectedOfficerId) setSelectedOfficerId(String(saved.selectedOfficerId));
      if (typeof saved.subject === "string") setSubject(saved.subject);
      if (typeof saved.narrative === "string") setNarrative(saved.narrative);
      if (typeof saved.caseType === "string" && saved.caseType) setCaseType(saved.caseType);
      if (Array.isArray(saved.actsAndSectionsList) && saved.actsAndSectionsList.length > 0) {
        setActsAndSectionsList(saved.actsAndSectionsList);
      }
      if (typeof saved.activityDate === "string" && saved.activityDate) {
        setActivityDate(saved.activityDate);
      }
      if (typeof saved.hourSel === "number") setHourSel(saved.hourSel);
      if (typeof saved.minuteSel === "number") setMinuteSel(saved.minuteSel);
    } catch {
      // Ignore malformed cache
    }
  }, [editDraftId, autosaveKey]);

  useEffect(() => {
    if (editDraftId || !autosaveRestoredRef.current) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    const hasContent =
      Boolean(selectedType) ||
      Boolean(subject.trim()) ||
      Boolean(narrative.trim()) ||
      actsAndSectionsList.length > 0;
    try {
      if (!hasContent) {
        sessionStorage.removeItem(autosaveKey);
        return;
      }
      sessionStorage.setItem(
        autosaveKey,
        JSON.stringify({
          selectedOfficerId,
          selectedType,
          subject,
          narrative,
          caseType,
          actsAndSectionsList,
          activityDate,
          hourSel,
          minuteSel,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }, [
    editDraftId,
    autosaveKey,
    selectedOfficerId,
    selectedType,
    subject,
    narrative,
    caseType,
    actsAndSectionsList,
    activityDate,
    hourSel,
    minuteSel,
  ]);

  // Load draft ONCE per editDraftId (never overwrite unsaved edits when stationOfficers loads/updates)
  useEffect(() => {
    if (!editDraftId) {
      loadedDraftIdRef.current = null;
      loadedDraftNarrativeRef.current = null;
      return;
    }
    if (loadedDraftIdRef.current === editDraftId) return;

    let active = true;
    GeneralDiaryService.getDraftByIdAsync(editDraftId).then((draft) => {
      if (!active || !draft) return;
      loadedDraftIdRef.current = editDraftId;
      const cleanNarr = cleanGdNarrative(draft.narrative);
      loadedDraftNarrativeRef.current = cleanNarr;
      setSelectedType(draft.typeCode || draft.typeDisplay || "");
      setTypeSearchQuery("");
      setTypeDropdownOpen(false);
      setSubject(draft.subject || "");
      setNarrative(cleanNarr || "");
      // Restore the draft's stored activity date/time into the pickers
      const dt = parseGDActivityDateTime(draft.activityDateTime || "");
      setActivityDate(dt.dateISO);
      const tp = parse24HourParts(dt.time24);
      setHourSel(tp.hour);
      setMinuteSel(tp.minute);
      if (draft.entryForOfficer?.name) {
        setDraftOfficer(draft.entryForOfficer);
        const match = stationOfficers.find(
          (o) =>
            (draft.entryForOfficer.pno && o.pno === draft.entryForOfficer.pno) ||
            o.name.toLowerCase() === draft.entryForOfficer.name.toLowerCase()
        );
        if (match) {
          setSelectedOfficerId(match.id);
        }
      }
      if (draft.attachments && Array.isArray(draft.attachments)) {
        setAttachments(draft.attachments);
      } else if (draft.relatedRecords?.attachments && Array.isArray(draft.relatedRecords.attachments)) {
        setAttachments(draft.relatedRecords.attachments);
      }
      if (draft.caseType || draft.relatedRecords?.caseType) {
        setCaseType(draft.caseType || draft.relatedRecords?.caseType || "ADULT");
      }
      if (draft.relatedRecords?.actsAndSectionsList && Array.isArray(draft.relatedRecords.actsAndSectionsList) && draft.relatedRecords.actsAndSectionsList.length > 0) {
        setActsAndSectionsList(draft.relatedRecords.actsAndSectionsList);
      } else if (draft.actsAndSections || draft.relatedRecords?.actsAndSections) {
        const sec = draft.actsAndSections || draft.relatedRecords?.actsAndSections || "";
        setActsAndSections(sec);
        if (sec) {
          setActsAndSectionsList([
            {
              id: `act-draft-1`,
              srNo: 1,
              act: draft.majorAct || draft.relatedRecords?.majorAct || "Bharatiya Nyaya Sanhita, 2023 (BNS)",
              sections: sec,
            },
          ]);
        }
      }
      if (draft.majorAct || draft.relatedRecords?.majorAct) {
        setMajorAct(draft.majorAct || draft.relatedRecords?.majorAct || "");
      }
    });
    return () => {
      if (searchParams.get("editDraft") !== editDraftId) {
        active = false;
      }
    };
  }, [editDraftId, searchParams]);

  // Submit and Lock GD Entry
  const handleSaveAndLock = async () => {
    setError(null);
    if (!currentOfficer.pno) {
      setError("Select an officer from the active station roster.");
      return;
    }
    if (!selectedType) {
      setError("Please select the GD Type first.");
      return;
    }
    if (!activityDate) {
      setError("Please select the Date of the activity.");
      return;
    }
    if (!subject.trim()) {
      setError("Please enter the Subject for this General Diary entry.");
      return;
    }
    if (!narrative.trim()) {
      setError("Please enter the GD Brief (description) for this entry.");
      return;
    }
    const isCriminalCase =
      selectedType === "CRIMINAL_CASE" ||
      selectedTypeLabel.toLowerCase().includes("criminal case");
    if (isCriminalCase) {
      if (!caseType.trim()) {
        setError("Please select the Case Type for this Criminal Case GD entry.");
        return;
      }
      const hasValidActAndSection = actsAndSectionsList.some(
        (item) => Boolean(item.act?.trim()) && Boolean(item.sections?.trim())
      );
      if (!hasValidActAndSection) {
        setError(
          "Please add at least one Act and Section before saving & locking a Criminal Case GD entry."
        );
        return;
      }
    }
    // Guard: an entry can never be filed for a future moment
    const selMs = new Date(`${activityDate}T${activityTime24}:00`).getTime();
    if (selMs > Date.now() + 5 * 60 * 1000) {
      setError("GD entry date/time cannot be in the future. Pick the actual date & time of the activity.");
      return;
    }

    setIsSubmitting(true);
    try {
      const typeConfig = types.find((t) => t.code === selectedType);
      const officerData: GDOfficerParticulars = {
        name: currentOfficer.name,
        rank: currentOfficer.rank,
        beltNumber: currentOfficer.beltNumber,
        pno: currentOfficer.pno,
      };

      const authorData: GDOfficerParticulars = {
        name: currentUser.name || "Station Writer",
        rank: currentUser.rankDisplay || "Officer",
        beltNumber: (currentUser as any).beltNumber || currentUser.pno || "—",
        pno: currentUser.pno || "—",
      };

      // Save directly as locked entry — back-dated date/time allowed; the server
// inserts it chronologically and renumbers later GD numbers of that day
      const newRecord = await GeneralDiaryService.addEntry({
        typeCode: selectedType,
        category: typeConfig?.category || "ROUTINE_ADMINISTRATION",
        typeDisplay: typeConfig?.nameEn || selectedType,
        typeDisplayHi: typeConfig?.nameEn || selectedType,
        subject: subject.trim(),
        narrative: narrative.trim(),
        activityDate,
        activityTime: activityTime24,
        entryForOfficer: officerData,
        actualAuthor: authorData,
        policeStation: currentUser.stationName || "PS City Panipat",
        district: currentUser.district || "Panipat",
        source: "MANUAL_ENTRY",
        caseType: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? caseType : undefined,
        actsAndSections: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? actsAndSections : undefined,
        actsAndSectionsList: (selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case")) && actsAndSectionsList.length > 0 ? actsAndSectionsList : undefined,
        majorAct: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? majorAct : undefined,
        relatedRecords: {
          caseType: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? caseType : undefined,
          actsAndSections: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? actsAndSections : undefined,
          actsAndSectionsList: (selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case")) && actsAndSectionsList.length > 0 ? actsAndSectionsList : undefined,
          majorAct: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? majorAct : undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
        },
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      if (editDraftId) {
        await GeneralDiaryService.deleteDraft(editDraftId);
      }
      clearAutosaveDraft();

      setSuccessMessage(
        `General Diary entry #${newRecord.sequencePerDay} (${newRecord.gdNumber}) successfully recorded and locked!`
      );
      setTimeout(() => {
        router.push("/general-diary");
      }, 1200);
    } catch (err: any) {
      setError(err?.message || "Failed to record entry in General Diary.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Save Draft
  const handleSaveDraft = async () => {
    setError(null);
    if (!currentOfficer.pno) {
      setError("Select an officer from the active station roster.");
      return;
    }
    if (!activityDate) {
      setError("Please select the Date of the activity.");
      return;
    }
    if (!subject.trim()) {
      setError("Please enter at least a Subject to save a draft.");
      return;
    }

    try {
      const typeConfig = types.find((t) => t.code === selectedType);
      await GeneralDiaryService.saveDraft({
        id: editDraftId || undefined,
        typeCode: selectedType,
        category: typeConfig?.category || "ROUTINE_ADMINISTRATION",
        typeDisplay: typeConfig?.nameEn || selectedType,
        subject: subject.trim(),
        narrative: narrative.trim(),
        caseType: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? caseType : undefined,
        actsAndSections: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? actsAndSections : undefined,
        actsAndSectionsList: (selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case")) && actsAndSectionsList.length > 0 ? actsAndSectionsList : undefined,
        majorAct: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? majorAct : undefined,
        activityDate,
        activityTime: activityTime24,
        entryForOfficer: currentOfficer,
        policeStation: currentUser.stationName || "PS City Panipat",
        relatedRecords: {
          caseType: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? caseType : undefined,
          actsAndSections: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? actsAndSections : undefined,
          actsAndSectionsList: (selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case")) && actsAndSectionsList.length > 0 ? actsAndSectionsList : undefined,
          majorAct: selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case") ? majorAct : undefined,
          attachments: attachments.length > 0 ? attachments : undefined,
        },
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      clearAutosaveDraft();
      setSuccessMessage("Draft saved successfully!");
      setTimeout(() => {
        router.push("/general-diary?tab=SUGGESTIONS_DRAFTS");
      }, 1000);
    } catch (err: any) {
      setError(err?.message || "Failed to save draft.");
    }
  };

  // Clear Form — truly clears all fields (no template re-fill afterwards)
  const handleReset = () => {
    clearAutosaveDraft();
    setAttachments([]);
    setPreviewDoc(null);
    suppressAutoTemplateRef.current = true;
    if (!selectedType) {
      // Type already empty: the template effect will not refire,
      // so consume the suppression immediately
      suppressAutoTemplateRef.current = false;
    }
    setSelectedOfficerId(currentUser.id);
    setDraftOfficer(null);
    setSelectedType("");
    setTypeSearchQuery("");
    setTypeDropdownOpen(false);
    setSubject("");
    setNarrative("");
    // Date & time fall back to the server defaults (never blank)
    const sn = serverNowRef.current;
    if (sn) {
      setActivityDate(sn.dateISO);
      const p = parse24HourParts(sn.time24);
      setHourSel(p.hour);
      setMinuteSel(p.minute);
    } else {
      const todayISO = formatGDDateKey(new Date());
      setActivityDate(todayISO);
      const p = parse24HourParts(formatGDTimeDisplay24(new Date()));
      setHourSel(p.hour);
      setMinuteSel(p.minute);
    }
    setError(null);
    setSuccessMessage(null);
  };

  // Searchable GD Type dropdown (official CMS list — user must select first)
  const [typeDropdownOpen, setTypeDropdownOpen] = useState(false);
  const [highlightedTypeIndex, setHighlightedTypeIndex] = useState(-1);
  const typeListRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!typeDropdownOpen || !typeListRef.current) return;
    const activeBtn = typeListRef.current.children[highlightedTypeIndex] as HTMLElement | undefined;
    activeBtn?.scrollIntoView({ block: "nearest" });
  }, [highlightedTypeIndex, typeDropdownOpen]);
  const [typeSearchQuery, setTypeSearchQuery] = useState("");

  const filteredTypes = useMemo(() => {
    const q = typeSearchQuery.trim().toLowerCase();
    if (!q) return types;
    return types.filter(
      (t) => t.nameEn.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)
    );
  }, [types, typeSearchQuery]);

  const selectedTypeLabel = useMemo(() => {
    if (!selectedType) return "";
    const found = types.find(
      (t) =>
        t.code === selectedType ||
        t.code.toUpperCase() === selectedType.toUpperCase() ||
        t.nameEn.toLowerCase() === selectedType.toLowerCase() ||
        t.nameHi?.toLowerCase() === selectedType.toLowerCase()
    );
    return found ? found.nameEn : selectedType;
  }, [types, selectedType]);

  const handleSelectType = (code: string) => {
    setSelectedType(code);
    const found = types.find((t) => t.code === code);
    const label = found ? found.nameEn : code;
    setTypeSearchQuery(label);
    setTypeDropdownOpen(false);
    setTimeout(() => {
      subjectInputRef.current?.focus();
    }, 50);
  };

  // Keep typeSearchQuery in sync with selectedType
  useEffect(() => {
    if (selectedType) {
      const found = types.find(
        (t) =>
          t.code === selectedType ||
          t.code.toUpperCase() === selectedType.toUpperCase() ||
          t.nameEn.toLowerCase() === selectedType.toLowerCase() ||
          t.nameHi?.toLowerCase() === selectedType.toLowerCase()
      );
      const label = found ? found.nameEn : selectedType;
      setTypeSearchQuery(label);
    }
  }, [selectedType, types]);

  // Sync URL ?type= param if navigated dynamically
  useEffect(() => {
    if (preselectedType) {
      setSelectedType(preselectedType);
      setTypeDropdownOpen(false);
      setTypeSearchQuery("");
    }
  }, [preselectedType]);

  // Listen for live CMS AI Agent GD Form Fill commands (Event + sessionStorage handoff)
  useEffect(() => {
    const applyAgentPayload = (data: any) => {
      if (!data) return;

      let resolvedCode = data.typeCode as string | undefined;
      if (!resolvedCode && (data.fieldId === "gdEntryType" || data.fieldId === "typeCode") && data.value) {
        const matched = CmsAgentService.matchGDTypeFromQuery(String(data.value));
        resolvedCode = matched?.code || String(data.value);
      }

      if (resolvedCode) {
        setSelectedType(resolvedCode);
        setTypeDropdownOpen(false);
        setTypeSearchQuery("");
      }

      if (data.caseType) {
        setCaseType(data.caseType);
      }

      if (Array.isArray(data.sections) && data.sections.length > 0) {
        const actLabel = "Bharatiya Nyaya Sanhita, 2023 (BNS)";
        setMajorAct(actLabel);
        setActsAndSections(data.sections.join(", "));
        setActsAndSectionsList((prev) => {
          const existingSections = new Set(prev.map((p) => p.sections));
          const additions: FIRActSectionEntry[] = data.sections
            .filter((s: string) => !existingSections.has(s))
            .map((s: string, idx: number) => ({
              id: `act-agent-${Date.now()}-${idx}`,
              srNo: prev.length + idx + 1,
              act: actLabel,
              sections: s,
            }));
          return [...prev, ...additions];
        });
      }

      if (data.officerName) {
        const qName = String(data.officerName).toLowerCase();
        const foundOfficer = stationOfficers.find((o) =>
          o.name.toLowerCase().includes(qName)
        );
        if (foundOfficer) {
          setSelectedOfficerId(foundOfficer.id);
        }
      }

      if (data.subject || (data.fieldId === "gdSubject" && data.value)) {
        setSubject(String(data.subject || data.value));
      }

      if (data.narrative || (data.fieldId === "gdNarrative" && data.value)) {
        setNarrative(String(data.narrative || data.value));
      }

      if (data.applyTemplate && (resolvedCode || selectedType)) {
        applyTemplateForType(resolvedCode || selectedType, currentOfficer.name);
      }
    };

    // 1. Check pending sessionStorage handoff (when navigating from another page)
    try {
      const pendingRaw = sessionStorage.getItem("cms_agent_pending_gd_autofill");
      if (pendingRaw) {
        sessionStorage.removeItem("cms_agent_pending_gd_autofill");
        const parsed = JSON.parse(pendingRaw);
        applyAgentPayload(parsed);
      }
    } catch {
      // ignore storage errors
    }

    // 2. Listen for live custom events while already on /general-diary/new
    const handleAgentAutofill = (evt: Event) => {
      const customEvt = evt as CustomEvent;
      applyAgentPayload(customEvt.detail);
    };

    window.addEventListener("cms-agent-gd-autofill", handleAgentAutofill);
    window.addEventListener("cms-agent-fill-field", handleAgentAutofill);
    return () => {
      window.removeEventListener("cms-agent-gd-autofill", handleAgentAutofill);
      window.removeEventListener("cms-agent-fill-field", handleAgentAutofill);
    };
  }, [stationOfficers, selectedType, currentOfficer.name]);

  // 24-hour key from the 24-hour picker parts
  const activityTime24 = useMemo(
    () => `${String(hourSel).padStart(2, "0")}:${String(minuteSel).padStart(2, "0")}`,
    [hourSel, minuteSel]
  );

  const todayISO = useMemo(() => formatGDDateKey(new Date()), []);

  return (
    <div className="space-y-3">
      {/* Main Friendly Form Card */}
      <Card className="border-slate-200 shadow-sm bg-white overflow-hidden">
        {/* Banner */}
        <div className="bg-[#203c88] text-white px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push("/general-diary");
                }
              }}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title={editDraftId ? "Back" : "Back to Roznamcha GD"}
              aria-label={editDraftId ? "Back" : "Back to Roznamcha GD"}
            >
              <ArrowLeft className="w-4 h-4 text-white" />
            </button>
            <div>
              <h2 className="text-base font-bold text-white">
                {editDraftId ? "Edit GD Draft / Suggestion" : "Add New GD Entry"}
              </h2>
            </div>
          </div>
        </div>

        <CardContent className="p-5 sm:p-7 space-y-6">
          {/* Success Banner */}
          {successMessage && (
            <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-xl flex items-center gap-2.5 text-sm font-semibold animate-in fade-in-50">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-4 bg-red-50 border border-red-300 text-red-800 rounded-xl flex items-center gap-2.5 text-sm font-medium animate-in fade-in-50">
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-3.5 pt-2 border-t border-slate-100 items-start">
            {/* LEFT COLUMN: Who & When (Officer + Date & Time of Activity) */}
            <div className="space-y-3.5">
              {/* 1. Entry for Officer */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 relative" ref={officerDropdownRef}>
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 sm:w-[180px] shrink-0 whitespace-nowrap">
                  <User className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Entry for – Officer *</span>
                </label>

                <div className="relative flex-1 min-w-0 max-w-[268px]">
                  <button
                    type="button"
                    onClick={() => setOfficerDropdownOpen((prev) => !prev)}
                    className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs sm:text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-[#0b192c] cursor-pointer text-left shadow-2xs"
                  >
                    <div className="truncate">
                      {currentOfficer.name ? `${currentOfficer.name} (${formatPoliceRank(currentOfficer.rank)}${currentOfficer.beltNumber ? ` - ${currentOfficer.beltNumber}` : ""})` : officersLoading ? "Loading station officers…" : "Select an officer"}
                    </div>
                    <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform shrink-0 ${officerDropdownOpen ? "rotate-180" : ""}`} />
                  </button>

                  {/* Custom Dropdown Menu with Ranking Hierarchy & Search */}
                  {officerDropdownOpen && (
                    <div className="absolute z-40 mt-1 w-full bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden max-h-72 overflow-y-auto animate-in fade-in-50 zoom-in-95 duration-100">
                      <div className="p-2 border-b border-slate-100 bg-slate-50 sticky top-0 z-10" onClick={(e) => e.stopPropagation()}>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                          <input
                            type="text"
                            placeholder="Search officer by name, rank, or UPC..."
                            value={officerSearchQuery}
                            onChange={(e) => setOfficerSearchQuery(e.target.value)}
                            className="w-full pl-8 pr-7 py-1.5 bg-white rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-[#0b192c]"
                          />
                          {officerSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setOfficerSearchQuery("")}
                              className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                              title="Clear search"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {filteredOfficers.map((o) => (
                          <div
                            key={o.id}
                            onClick={() => {
                              setSelectedOfficerId(o.id);
                              setDraftOfficer(null);
                              setOfficerDropdownOpen(false);
                              setOfficerSearchQuery("");
                            }}
                            className={`w-full flex items-center justify-between px-3 py-2 text-xs transition-colors cursor-pointer group ${
                              o.id === selectedOfficerId
                                ? "bg-blue-50/80 font-bold text-blue-950"
                                : "text-slate-800 hover:bg-slate-50"
                            }`}
                          >
                            <div className="flex-1 min-w-0 pr-2">
                              <p className="font-semibold text-slate-900 truncate">{o.name}</p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {formatPoliceRank(o.rank)} • {o.role === "ENQUIRY_OFFICER" ? "IO" : o.role === "MHC_GD_INCHARGE" ? "MHC" : o.role} • {o.pno}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>

                      {filteredOfficers.length === 0 && (
                        <p role="status" className="px-3 py-2 text-xs text-slate-600">
                          {officerSearchQuery ? `No officers found matching "${officerSearchQuery}".` : (officersLoading ? "Loading station officers…" : officersError || "No active officers at this station.")}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Date & Time of Activity — user-selectable (back-dating allowed) */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 sm:w-[180px] shrink-0 whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Date &amp; Time of Activity *</span>
                </label>
                <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                  <div className="w-[140px] shrink-0">
                    <DatePickerDDMMYYYY
                      value={activityDate}
                      placeholder="DD/MM/YYYY"
                      onChange={(e) => {
                        if (e.target.value) {
                          setActivityDate(e.target.value);
                        }
                      }}
                      title="Activity Date (DD/MM/YYYY)"
                    />
                  </div>
                  <select
                    value={hourSel}
                    onChange={(e) => setHourSel(Number(e.target.value))}
                    aria-label="Hour (24-hour)"
                    title="Hour (00-23)"
                    className="w-[58px] shrink-0 px-1.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold text-slate-900 focus:ring-2 focus:ring-[#0b192c] cursor-pointer"
                  >
                    {Array.from({ length: 24 }, (_, i) => i).map((h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                  <select
                    value={minuteSel}
                    onChange={(e) => setMinuteSel(Number(e.target.value))}
                    aria-label="Minute"
                    title="Minute (00-59)"
                    className="w-[58px] shrink-0 px-1.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold text-slate-900 focus:ring-2 focus:ring-[#0b192c] cursor-pointer"
                  >
                    {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                      <option key={m} value={m}>
                        {String(m).padStart(2, "0")}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: What (GD Type + Subject) */}
            <div className="space-y-3.5">
              {/* 3. GD Type — searchable select */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 relative" ref={typeDropdownRef}>
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 sm:w-[92px] shrink-0 whitespace-nowrap">
                  <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>GD Type *</span>
                </label>
                <div className="relative flex-1 min-w-0 flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="text"
                      value={
                        typeSearchQuery ||
                        (typeDropdownOpen && highlightedTypeIndex >= 0
                          ? filteredTypes[highlightedTypeIndex]?.nameEn || ""
                          : typeDropdownOpen
                          ? ""
                          : selectedTypeLabel)
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        setTypeSearchQuery(val);
                        setTypeDropdownOpen(true);
                        setHighlightedTypeIndex(-1);
                        if (!val.trim()) {
                          setSelectedType("");
                        }
                      }}
                      onFocus={(e) => {
                        setTypeDropdownOpen(true);
                        if (selectedType && !typeSearchQuery) {
                          setTypeSearchQuery(selectedTypeLabel);
                        }
                        e.target.select();
                      }}
                      onClick={() => {
                        setTypeDropdownOpen(true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "ArrowDown") {
                          e.preventDefault();
                          setTypeDropdownOpen(true);
                          setHighlightedTypeIndex((i) =>
                            i < 0 ? 0 : Math.min(i + 1, Math.max(0, filteredTypes.length - 1))
                          );
                        } else if (e.key === "ArrowUp") {
                          e.preventDefault();
                          setTypeDropdownOpen(true);
                          setHighlightedTypeIndex((i) => Math.max(i - 1, 0));
                        } else if (e.key === "Escape") {
                          setTypeDropdownOpen(false);
                        } else if (e.key === "Enter") {
                          if (typeDropdownOpen && filteredTypes.length > 0) {
                            e.preventDefault();
                            const target = filteredTypes[highlightedTypeIndex] || filteredTypes[0];
                            handleSelectType(target.code);
                          }
                        } else if (e.key === "Tab" && !e.shiftKey) {
                          if (typeDropdownOpen && filteredTypes.length > 0 && !selectedType) {
                            handleSelectType(filteredTypes[0].code);
                          }
                        }
                      }}
                      placeholder="Type to search from official CMS list…"
                      className="w-full pl-3 pr-14 py-2 border rounded-lg text-xs sm:text-sm font-semibold focus:ring-2 focus:ring-[#0b192c] bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 placeholder:font-normal"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {(typeSearchQuery || selectedType) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedType("");
                            setTypeSearchQuery("");
                            setTypeDropdownOpen(true);
                          }}
                          className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                          title="Clear GD Type"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTypeDropdownOpen((prev) => !prev);
                        }}
                        className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                        title={typeDropdownOpen ? "Close list" : "Open list"}
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform ${typeDropdownOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                    {typeDropdownOpen && (
                      <div
                        ref={typeListRef}
                        className="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto bg-white border border-slate-300 rounded-lg shadow-lg"
                        onMouseDown={(e) => e.preventDefault()}
                      >
                        {filteredTypes.length === 0 ? (
                          <p className="px-3 py-2.5 text-xs text-slate-500">
                            No GD type matches &quot;{typeSearchQuery}&quot;
                          </p>
                        ) : (
                          filteredTypes.map((t, idx) => (
                            <button
                              key={t.code}
                              type="button"
                              onClick={() => handleSelectType(t.code)}
                              onMouseEnter={() => setHighlightedTypeIndex(idx)}
                              className={`w-full text-left px-3 py-2 text-xs transition-colors cursor-pointer ${
                                idx === highlightedTypeIndex
                                  ? "bg-blue-100 text-blue-900 font-semibold"
                                  : t.code === selectedType
                                  ? "bg-blue-50 font-bold text-blue-900"
                                  : "text-slate-800 hover:bg-slate-100"
                              }`}
                            >
                              {t.nameEn}
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  <VoiceInputButton
                    onTranscript={(spoken) => {
                      const matched = CmsAgentService.matchGDTypeFromQuery(spoken);
                      if (matched) {
                        handleSelectType(matched.code);
                      } else {
                        setTypeSearchQuery(spoken.trim());
                        setTypeDropdownOpen(true);
                      }
                    }}
                    fieldLabel="GD Type"
                    preferredLang="en-IN"
                    iconOnly={true}
                  />
                </div>
              </div>

              {/* 4. Subject */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5 sm:w-[92px] shrink-0 whitespace-nowrap">
                  <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  <span>Subject *</span>
                </label>
                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                  <input
                    ref={subjectInputRef}
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        if (narrativeTextareaRef.current) {
                          narrativeTextareaRef.current.focus();
                          const len = narrativeTextareaRef.current.value.length;
                          narrativeTextareaRef.current.setSelectionRange(len, len);
                        }
                      }
                    }}
                    placeholder="e.g. Aagaz or Ravangi for Investigation"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-950 placeholder:text-slate-400 placeholder:font-normal focus:ring-2 focus:ring-[#0b192c]"
                  />
                  <VoiceInputButton
                    onTranscript={(text) => setSubject((prev) => (prev ? `${prev} ${text}` : text))}
                    fieldLabel="GD Subject"
                    preferredLang="en-IN"
                    iconOnly={true}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Criminal Case Specific Fields: Case Type & Acts and Sections Applicable */}
          {(selectedType === "CRIMINAL_CASE" || selectedTypeLabel.toLowerCase().includes("criminal case")) && (
            <div className="space-y-4 animate-in fade-in-50">
              {/* 1 & 2. Combined Single-Row Case Type + Acts and Sections Panel */}
              <div className="space-y-2 text-xs overflow-visible relative z-20">
                  {/* Single Compact Inline Row: Case Type * | Act | Sections | Add Act */}
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200 flex flex-col lg:flex-row lg:items-center gap-2 relative overflow-visible z-20">
                    <div className="flex items-center gap-2 shrink-0 lg:pr-2.5 lg:border-r lg:border-slate-200">
                      <label className="text-xs font-bold text-slate-800 shrink-0 whitespace-nowrap">
                        Case Type <span className="text-red-500">*</span>
                      </label>
                      <div className="w-[182px] shrink-0">
                        <select
                          value={caseType}
                          onChange={(e) => setCaseType(e.target.value)}
                          className="w-full h-[38px] px-2.5 py-0 leading-[36px] bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:ring-2 focus:ring-[#0b192c]"
                        >
                          <option value="">Select</option>
                          <option value="ADULT">ADULT</option>
                          <option value="JUVENILE & ADULT">JUVENILE & ADULT</option>
                          <option value="ONLY JUVENILE">ONLY JUVENILE</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 relative z-50" ref={actDropdownRef}>

                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isActDropdownOpen}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setIsActDropdownOpen((prev) => {
                              const nextState = !prev;
                              if (nextState) {
                                setIsSectionDropdownOpen(false);
                                setTimeout(() => actSearchInputRef.current?.focus(), 50);
                              }
                              return nextState;
                            });
                          } else if (e.key === "Escape") {
                            setIsActDropdownOpen(false);
                          }
                        }}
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
                        className="w-full min-h-[38px] p-2 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer flex items-center justify-between gap-1 shadow-2xs hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#203c88]"
                      >
                        <div className="flex items-center gap-1.5 flex-1 min-w-0">
                          {(() => {
                            const act = unifiedActs.find((a) => a.id === selectedActId);
                            if (!act) return <span className="text-slate-400">Select an Act... <span className="text-red-500">*</span></span>;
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
                          className="absolute left-0 w-full sm:min-w-[420px] md:min-w-[480px] max-w-[calc(100vw-2.5rem)] top-full mt-1.5 bg-white border border-slate-300 rounded-xl shadow-2xl z-50 p-2.5 space-y-2.5"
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
                                                  <span className="font-mono text-blue-700 font-bold">
                                                    {act.sections.length} Sections
                                                  </span>
                                                  {act.isCustom && (
                                                    <span className="text-amber-700 font-medium">
                                                      • [Custom Bare Act]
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

                    <div className="flex-1 min-w-0 relative z-40" ref={sectionDropdownRef}>
                      {selectedSections.length > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSections([]);
                          }}
                          className="absolute -top-4 right-0 text-[10px] text-red-600 hover:underline font-semibold"
                        >
                          Clear ({selectedSections.length})
                        </button>
                      )}

                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isSectionDropdownOpen}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setIsSectionDropdownOpen((prev) => {
                              if (!prev) setIsActDropdownOpen(false);
                              return !prev;
                            });
                          } else if (e.key === "Escape") {
                            setIsSectionDropdownOpen(false);
                          }
                        }}
                        onClick={() => {
                          setIsSectionDropdownOpen((prev) => {
                            if (!prev) setIsActDropdownOpen(false);
                            return !prev;
                          });
                        }}
                        className="w-full min-h-[38px] p-1.5 rounded-lg border border-slate-300 bg-white text-xs cursor-pointer flex items-center justify-between gap-1 shadow-2xs hover:border-slate-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#203c88]"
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
                            <span className="text-slate-400">Click to select sections... <span className="text-red-500">*</span></span>
                          )}
                        </div>
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      </div>

                      {isSectionDropdownOpen && (
                        <div
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 w-full sm:min-w-[420px] md:min-w-[480px] max-w-[calc(100vw-2.5rem)] top-full mt-1.5 bg-white border border-slate-300 rounded-xl shadow-2xl z-50 p-2.5 space-y-2.5"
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
                              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-[#0b192c]"
                            />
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
                                              <span className="text-[11px] text-slate-600 font-normal">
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
                              className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs"
                            >
                              Done
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="shrink-0">
                      <Button
                        type="button"
                        onClick={handleAddActSectionInline}
                        className="px-4 bg-[#0b192c] hover:bg-slate-800 text-white text-xs flex items-center justify-center h-[38px]"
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
                                    setActsAndSectionsList((prev) =>
                                      prev.filter((_, i) => i !== idx).map((it, i) => ({ ...it, srNo: i + 1 }))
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
                    <div className="text-center py-4 text-slate-400 bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
                      No acts &amp; sections added yet. Click &quot;Add Acts &amp; Sections (Dialog)&quot; or use the inline selector above.
                    </div>
                  )}
              </div>
            </div>
          )}

          {/* 4. GD Brief (Narrative) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="text-xs font-bold text-slate-800 flex items-center gap-1">
                  <span>GD Brief (Description) *</span>
                </label>
              </div>
              <div className="flex items-center gap-2">

                {/* Hidden Multi-file input */}
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUploadAndAutofill}
                  multiple
                  accept="image/*,application/pdf,.doc,.docx,.txt"
                  className="hidden"
                />

                {/* Upload and autofill Button (Left side of VoiceInputButton) */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isExtracting}
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100 hover:text-indigo-900 dark:bg-indigo-950/70 dark:border-indigo-700 dark:text-indigo-200 dark:hover:bg-indigo-900/80 text-xs font-bold gap-1.5 h-8 px-2.5 transition-all shadow-2xs"
                  title="Upload multiple documents/images to auto-extract text into GD Brief description"
                >
                  {isExtracting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                      <span>Extracting…</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Upload and autofill</span>
                    </>
                  )}
                </Button>

                {/* Voice Input Button */}
                <VoiceInputButton
                  onTranscript={(text) => setNarrative((prev) => (prev ? `${prev} ${text}` : text))}
                  fieldLabel="GD Brief"
                  preferredLang="en-IN"
                />
              </div>
            </div>

            {/* Uploaded Documents List */}
            {attachments.length > 0 && (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                  <span className="flex items-center gap-1">
                    <Paperclip className="w-3 h-3 text-indigo-600" />
                    <span>Uploaded Documents ({attachments.length}):</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Will be saved with this GD entry
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {attachments.map((doc) => {
                    const isImg = doc.type.startsWith("image/");
                    return (
                      <div
                        key={doc.id}
                        className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-md px-2 py-1 text-xs shadow-2xs group"
                      >
                        {isImg ? (
                          <ImageIcon className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        ) : (
                          <FileText className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        )}
                        <span
                          className="max-w-[130px] sm:max-w-[180px] truncate font-medium text-slate-800 text-[11px]"
                          title={doc.name}
                        >
                          {doc.name}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          ({(doc.size / 1024).toFixed(0)} KB)
                        </span>
                        {doc.dataUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="text-blue-600 hover:text-blue-800 p-0.5 rounded cursor-pointer"
                            title="Preview Document"
                          >
                            <Eye className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveAttachment(doc.id)}
                          className="text-red-500 hover:text-red-700 p-0.5 rounded cursor-pointer"
                          title="Delete Document"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <AutoSuggestField
              as="textarea"
              rows={5}
              value={narrative}
              onChange={(val) => setNarrative(val)}
              entryType={selectedType || "MISCELLANEOUS_EVENT"}
              enableGhost={!editDraftId || narrative !== loadedDraftNarrativeRef.current}
              placeholder="Enter brief description of the police station activity..."
              inputClassName="px-3.5 py-3 text-xs sm:text-sm leading-relaxed text-slate-900 focus:ring-2 focus:ring-[#0b192c] min-h-[130px]"
            />
          </div>

          {/* Action Buttons — Mobile View Only */}
          <div className="pt-3 border-t border-slate-200 flex flex-col gap-2.5 sm:hidden">
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={handleSaveAndLock}
              disabled={isSubmitting}
              className="w-full justify-center bg-[#0b192c] hover:bg-slate-900 text-white font-bold px-4 py-2.5 shadow-md gap-2 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{isSubmitting ? "Locking..." : "Save & Lock"}</span>
            </Button>

            <div className="grid grid-cols-2 gap-2.5 w-full">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSaveDraft}
                className="w-full justify-center text-slate-700 gap-1.5"
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>Save as Draft</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReset}
                className="w-full justify-center text-slate-600 gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Clear Form</span>
              </Button>
            </div>
          </div>

          {/* Action Buttons — Desktop / Tablet */}
          <div className="hidden sm:flex pt-4 border-t border-slate-200 flex-wrap items-center justify-between gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleReset}
              className="text-slate-600 gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Form</span>
            </Button>

            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleSaveDraft}
                className="text-slate-700 gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save as Draft</span>
              </Button>

              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={handleSaveAndLock}
                disabled={isSubmitting}
                className="bg-[#0b192c] hover:bg-slate-900 text-white font-bold px-6 shadow-md gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>{isSubmitting ? "Locking..." : "Save & Lock"}</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={previewDoc.name}
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 bg-[#0b192c] text-white">
              <div className="flex items-center gap-2 truncate">
                <Paperclip className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-bold text-sm truncate">{previewDoc.name}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="text-white hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-auto flex-1 flex items-center justify-center bg-slate-100">
              {previewDoc.type.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewDoc.dataUrl}
                  alt={previewDoc.name}
                  className="max-h-[65vh] max-w-full object-contain rounded shadow"
                />
              ) : previewDoc.type === "application/pdf" ? (
                <iframe
                  src={previewDoc.dataUrl}
                  title={previewDoc.name}
                  className="w-full h-[65vh] rounded border border-slate-300"
                />
              ) : (
                <div className="text-center p-6 space-y-3">
                  <FileText className="w-12 h-12 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600 font-medium">
                    Preview not available directly for this file format.
                  </p>
                  {previewDoc.dataUrl && (
                    <a
                      href={previewDoc.dataUrl}
                      download={previewDoc.name}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded-md text-xs font-semibold hover:bg-blue-700"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>Download File</span>
                    </a>
                  )}
                </div>
              )}
            </div>
            <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500">
              <span>Size: {(previewDoc.size / 1024).toFixed(1)} KB</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPreviewDoc(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewGDEntryPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading Smart General Diary Form...
        </div>
      }
    >
      <NewGDEntryContent />
    </Suspense>
  );
}
