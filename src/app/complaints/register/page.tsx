"use client";
import { TimeInput24h } from "@/components/ui/time-input-24h";

import { isMhcOrMmRole, canRegisterComplaintRole, isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { computeAgePanelUpdate, AgePanelField } from "@/lib/agePanel";
import { recordedCalendarDate } from "@/lib/dataIntegrity";
import { complaintRelationFromSource, relativePrefix } from "@/lib/complaintRelation";
import React, { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Shield,
  User,
  MapPin,
  FileText,
  AlertCircle,
  CheckCircle2,
  Upload,
  Printer,
  ArrowRight,
  ArrowLeft,
  Users,
  Building,
  Calendar,
  Phone,
  FileCheck,
  BookOpen,
  Mic,
  Search,
  ChevronDown,
  ShieldAlert,
  RotateCcw,
  Sparkles,
  X,
  Link2,
  FileCheck2,
  Clock,
  ExternalLink,
  Trash2,
  Video,
  Music,
  Image as ImageIcon,
  Paperclip,
  File,
  Plus,
  Check,
  Info,
  UserCheck,
  Download,
  Eye,
  Scale,
  Save,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatOfficerLabel, sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import { ComplaintService } from "@/services/complaintService";
import { complaintAutoFillService, ProcessedComplaintDocumentRecord } from "@/services/complaintAutoFillService";
import { universalEvidenceService } from "@/services/universalEvidenceService";
import { evidenceBlobStore } from "@/services/evidenceBlobStore";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import {
  ComplaintItem,
  IntelligenceCheckResult,
  ComplaintEvidenceAttachment,
  ComplaintDocumentItem,
  AccusedPerson,
} from "@/types";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { AutoSuggestField } from "@/components/ui/auto-suggest-field";
import { ComplaintReceiptModal } from "@/components/complaints/ComplaintReceiptModal";
import {
  ComplaintVerificationModal,
  ComplaintPreviewData,
} from "@/components/complaints/ComplaintVerificationModal";
import { generateComplaintIntakeHtml } from "@/utils/complaintIntakeHtmlGenerator";
import { getTodayIsoIST, formatDate } from "@/lib/utils";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import {
  DropdownManagerService,
  DropdownItem,
} from "@/services/dropdownManagerService";
import { COUNTRY_OF_ORIGIN_OPTIONS } from "@/components/fir/firDropdownConstants";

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

interface ComplainantIdentificationItem {
  id: string;
  type: string;
  number: string;
}

interface ComplainantFormItem {
  id: string;
  name: string;
  uid?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  alias?: string;
  sourceOfComplaint?: string;
  typeOfAccused?: string;
  relationType?: string;
  relativeName?: string;
  gender?: "MALE" | "FEMALE" | "TRANSGENDER" | string;
  age?: string;
  ageMonths?: string;
  dateOfBirth?: string;
  yearOfBirth?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  landlineCountryCode?: string;
  landlineStd?: string;
  landlineNumber?: string;
  email?: string;
  nationalityChoice: "Indian" | "Other";
  otherNationality: string;
  nationality: string;
  countryCode: string;
  presentAddress: string;
  houseNo?: string;
  streetName?: string;
  colonyLocalityArea?: string;
  presentCity: string;
  tehsilBlockMandal?: string;
  presentDistrict: string;
  presentState: string;
  presentPoliceStation?: string;
  presentPincode?: string;
  countryChoice?: "India" | "Other";
  otherCountry?: string;
  presentCountry: string;
  isPermanentSameAsPresent: boolean;
  permanentAddress: string;
  permHouseNo?: string;
  permStreetName?: string;
  permColonyLocalityArea?: string;
  permanentCity: string;
  permTehsilBlockMandal?: string;
  permanentDistrict: string;
  permanentState: string;
  permPoliceStation?: string;
  permPincode?: string;
  permanentCountry: string;
  mobile: string;
  identifications?: ComplainantIdentificationItem[];
  pendingIdType?: string;
  pendingIdNumber?: string;
}

interface AccusedFormItem {
  id: string;
  name: string;
  address: string;
  phone?: string;
  alias?: string;
  relationWithComplainant?: string;
  // CCTNS ComplaintAccused -> General Information
  uid?: string;
  npr?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  mobileCountryCode?: string;
  landlineCountryCode?: string;
  landlineStd?: string;
  landlineNumber?: string;
  category?: string;
  dateOfBirth?: string;
  yearOfBirth?: string;
  ageYears?: string;
  ageMonths?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  // CCTNS ComplaintAccused -> Address (Present & Permanent)
  presentHouseNo?: string;
  presentStreet?: string;
  presentColony?: string;
  presentCity?: string;
  presentTehsil?: string;
  presentSameAsPermanent?: boolean;
  presentCountry?: string;
  presentState?: string;
  presentDistrict?: string;
  presentPoliceStation?: string;
  presentPincode?: string;
  permanentHouseNo?: string;
  permanentStreet?: string;
  permanentColony?: string;
  permanentCity?: string;
  permanentTehsil?: string;
  permanentCountry?: string;
  permanentState?: string;
  permanentDistrict?: string;
  permanentPoliceStation?: string;
  permanentPincode?: string;
}

const ACCUSED_CATEGORY_OPTIONS = [
  "GENERAL",
  "OTHER BACKWARD CLASSES (OBC)",
  "SCHEDULED CASTE",
  "SCHEDULED TRIBE",
] as const;

// Intelligent extractor for multiple accused from police complaint text (e.g. बरखिलाफ:- 1. ... 2. ... 3. ... 4. ...)
function extractAccusedFromComplaintText(fullText: string, fallbackAddress?: string): AccusedFormItem[] {
  if (!fullText) return [];
  const lines = fullText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let commonAddr = fallbackAddress || "";
  for (const line of lines) {
    const addrMatch = line.match(/(?:सभी|दोनो|दोनों)?\s*निवासी(?:गण)?\s*[:\-]?\s*(.+)/i);
    if (addrMatch && addrMatch[1]) {
      const extractedAddr = addrMatch[1].replace(/[।.]*$/, "").trim();
      if (extractedAddr.length > 3) {
        commonAddr = extractedAddr;
        break;
      }
    }
  }

  const results: AccusedFormItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const numMatch = line.match(/^([1-9]|10)[.)]\s*(.+)/);
    if (numMatch && numMatch[2]) {
      const content = numMatch[2].trim();
      if (
        content.startsWith("यह कि") ||
        content.startsWith("प्राथिया") ||
        content.startsWith("प्रार्थिया") ||
        content.startsWith("श्रीमान") ||
        content.length > 150
      ) {
        continue;
      }

      let phone = "";
      const phoneMatch = content.match(/(?:मो[0o०\.]*\s*नं[0o०\.]*|mob|phone|mobile)?\s*[:\-]?\s*([6-9]\d{9})/i);
      if (phoneMatch) {
        phone = phoneMatch[1];
      }

      let alias = "";
      let relation = "";
      const roleMatch = content.match(/\(([^)]+)\)/);
      if (roleMatch) {
        alias = roleMatch[1].trim();
        relation = roleMatch[1].trim();
      }

      let cleanName = content
        .replace(/(?:मो[0o०\.]*\s*नं[0o०\.]*|mob|phone|mobile)?\s*[:\-]?\s*[6-9]\d{9}/gi, "")
        .replace(/\([^)]+\)/g, "")
        .replace(/निवासी.*$/i, "")
        .replace(/[,\-–|।.]+$/, "")
        .trim();

      if (cleanName.length > 1 && cleanName.length < 80) {
        results.push({
          id: `acc_${Date.now()}_${results.length + 1}`,
          name: cleanName,
          address: commonAddr || "",
          phone,
          alias,
          relationWithComplainant: relation,
        });
      }
    }
  }

  return results;
}

/**
 * Generates a concise synopsis / summary (संक्षिप्त सार) from the full complaint text
 * so that `complaintDescription` holds a concise summary rather than duplicating the entire complaint.
 */
function summarizeComplaintText(
  fullText: string,
  subject?: string,
  complainantName?: string,
  accusedNames?: string[]
): string {
  if (!fullText || !fullText.trim()) return subject || "";

  const clean = fullText.replace(/\r\n/g, "\n").trim();
  const lines = clean.split("\n").map((l) => l.trim()).filter(Boolean);

  // Filter out formal header/salutations and footer signatures
  const substantiveLines = lines.filter((line) => {
    const l = line.toLowerCase();
    if (/^(सेवा में|श्रीमान|थाना प्रभारी|महोदय|सादर प्रणाम|निवेदन है|to,|the sho|sir,|विषय[:\s]|sub[:\s])/i.test(l)) {
      return false;
    }
    if (/^(प्रार्थी|भवदीय|हस्ताक्षर|applicant|yours faithfully|sd\/-|धन्यवाद|दिनांक)/i.test(l)) {
      return false;
    }
    return true;
  });

  const bodyText = substantiveLines.join(" ").trim();
  // If short already (<= 250 chars), return it directly
  if (bodyText.length <= 250) {
    return bodyText;
  }

  // Split into sentences (by purna viram '।', question mark, exclamation, or period)
  const sentences = bodyText
    .split(/(?<=[।!?.\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 15);

  if (sentences.length <= 3) {
    return sentences.join(" ");
  }

  // Take the key initial 2-3 substantive allegations + concluding prayer sentence
  const opening = sentences.slice(0, 2).join(" ");
  const closing = sentences[sentences.length - 1];
  const summary = `${opening} ${closing}`.trim();

  // If summary is reasonably sized, return it, otherwise trim to ~450 chars cleanly
  if (summary.length > 480) {
    return summary.slice(0, 460).replace(/\s+\S*$/, "") + "...";
  }
  return summary;
}

export default function RegisterComplaintPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  // Permissions: SHO, SP, ASP, Super Admin, and DSP can register complaints
  const isMhc = currentUser ? (isMhcOrMmRole(currentUser.role)) : false;
  const isSuperior = currentUser ? (currentUser.role === "DSP_SUBDIV" || currentUser.role === "SP_DISTRICT" || currentUser.role === "SUPER_ADMIN") : false;
  const isSho = currentUser ? ((currentUser.role === "SHO" || currentUser.id === "usr_sho_1" || isSuperior) && !isMhc) : false;
  const isSupervisoryRegistrar = isSpOrUnallottedDsp(currentUser);
  const isAllottedDsp = Boolean(currentUser?.role === "DSP_SUBDIV" && !isSupervisoryRegistrar);
  const showTargetStationPicker = isSupervisoryRegistrar || isAllottedDsp;
  const defaultTargetStation = isSupervisoryRegistrar
    ? `SP Office ${currentUser?.district || ""}`.trim()
    : currentUser?.stationName || "";
  const [selectedTargetStation, setSelectedTargetStation] = useState<string>("");
  const [districtStations, setDistrictStations] = useState<string[]>([]);

  useEffect(() => {
    if (!isSupervisoryRegistrar || !currentUser?.district) return;
    let active = true;
    fetch(`/api/reports/stations?district=${encodeURIComponent(currentUser.district)}`)
      .then((res) => (res.ok ? res.json() : { stations: [] }))
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.stations)
          ? data.stations.map((s: unknown) => String(s || "").trim()).filter(Boolean)
          : [];
        setDistrictStations(list);
      })
      .catch(() => {
        if (active) setDistrictStations([]);
      });
    return () => {
      active = false;
    };
  }, [isSupervisoryRegistrar, currentUser?.district]);

  const targetStationOptions = useMemo(() => {
    const raw = isSupervisoryRegistrar
      ? [defaultTargetStation, ...districtStations]
      : isAllottedDsp
      ? [currentUser?.stationName || "", ...(currentUser?.jurisdictionUnits || [])]
      : [currentUser?.stationName || ""];
    return Array.from(new Set(raw.map((s) => String(s || "").trim()).filter(Boolean)));
  }, [isSupervisoryRegistrar, isAllottedDsp, defaultTargetStation, districtStations, currentUser?.stationName, currentUser?.jurisdictionUnits]);

  const effectiveStationName =
    showTargetStationPicker && selectedTargetStation && targetStationOptions.includes(selectedTargetStation)
      ? selectedTargetStation
      : defaultTargetStation;

  // SHO, SP, ASP, Super Admin, and DSP (allotted & unallotted) can register complaints and assign EO/IO.
  const canAssignEo = currentUser ? (currentUser.role === "SHO" || currentUser.id === "usr_sho_1" || currentUser.role === "DSP_SUBDIV" || isSupervisoryRegistrar) && !isMhc : false;
  const canRegisterComplaint = canRegisterComplaintRole(currentUser);
  const { officers: eoRoster, loading: eoRosterLoading, error: eoRosterError } = useFirIoRoster(effectiveStationName, currentUser.district, canAssignEo);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const hasSuccessfullySubmittedRef = useRef(false);
  const [isFormSubmitted, setIsFormSubmitted] = useState(false);
  const submissionTokenRef = useRef(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `sub_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
  );
  const [createdComplaint, setCreatedComplaint] = useState<ComplaintItem | null>(null);
  const [isSendingGdSuggestion, setIsSendingGdSuggestion] = useState(false);
  const [gdSuggestionSent, setGdSuggestionSent] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showVerificationModal, setShowVerificationModal] = useState(false);
  const [isReadOnlyPreview, setIsReadOnlyPreview] = useState(false);
  const [previewVerificationData, setPreviewVerificationData] = useState<ComplaintPreviewData | null>(null);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [voiceLang, setVoiceLang] = useState<"hi-IN" | "en-IN">("hi-IN");
  const [shouldAssignEoNow, setShouldAssignEoNow] = useState(false);
  const [selectedEoId, setSelectedEoId] = useState("");
  const [showEoDropdown, setShowEoDropdown] = useState(false);
  const [directionTemplate, setDirectionTemplate] = useState("SPOT_VERIFY");
  const [assignedDirections, setAssignedDirections] = useState(DIRECTION_TEMPLATES[0].text);
  const [targetDays, setTargetDays] = useState(14);

  const handleTemplateChange = (tmplKey: string) => {
    setDirectionTemplate(tmplKey);
    const tmpl = DIRECTION_TEMPLATES.find((t) => t.key === tmplKey);
    if (tmpl) {
      if (tmpl.text) {
        setAssignedDirections(tmpl.text);
      }
      setTargetDays(tmpl.recommendedDays);
    }
  };

  // Top Section: Autofill from Uploaded Complaint Document
  const autofillAbort = useRef<AbortController | null>(null);
  const autofillFileInputRef = useRef<HTMLInputElement>(null);
  const [isAutofilling, setIsAutofilling] = useState(false);
  const [autofillProgress, setAutofillProgress] = useState(0);
  const [autofillStepText, setAutofillStepText] = useState("");
  const [processingFileInfo, setProcessingFileInfo] = useState<{
    name: string;
    size: number;
    category: string;
    typeLabel: string;
  } | null>(null);
  const [autofillSuccessNotice, setAutofillSuccessNotice] = useState<{
    transcriptOmitted?: boolean;
    identityNeedsReview?: boolean;
    fileName: string;
    category: string;
    typeLabel: string;
    dataUrl?: string;
    complainantName: string;
    complainantRelative: string;
    complainantMobile: string;
    accusedInfo: string;
    incidentPlace: string;
    categoryName: string;
    subject: string;
  } | null>(null);
  const [pendingProcessedRecords, setPendingProcessedRecords] = useState<ProcessedComplaintDocumentRecord[]>([]);
  const [currentProcessedRecord, setCurrentProcessedRecord] = useState<ProcessedComplaintDocumentRecord | null>(null);

  // Common Header Configuration
  const [sourceChannel, setSourceChannel] = useState<
    "WALK_IN_STATION" | "CM_WINDOW_HARYANA" | "CITIZEN_PORTAL_HARPATH" | "EMERGENCY_112" | "SP_OFFICE_REFERENCE"
  >("WALK_IN_STATION");
  const [priorityLevel, setPriorityLevel] = useState<"ROUTINE" | "URGENT" | "CRITICAL_SENSITIVE" | "CM_WINDOW_VIP">("ROUTINE");
  const [fivePNumber, setFivePNumber] = useState<string>("");
  const [officeReferenceNumber, setOfficeReferenceNumber] = useState<string>("");
  const [sourceOffice, setSourceOffice] = useState<string>("SP Office Panipat");
  const [autoStationComplaintNo, setAutoStationComplaintNo] = useState<string>("");

  // Auto-generate Station Complaint Number after hydrating authoritative backend complaints
  useEffect(() => {
    let active = true;
    const computeNext = async () => {
      try {
        const ps = effectiveStationName || currentUser?.stationName || "PS City Panipat";
        await ComplaintService.getComplaints({ viewerRole: currentUser?.role, viewerStation: ps });
        if (!active) return;
        const nextNo = ComplaintService.generateNextComplaintNumber(ps, undefined, currentUser?.district);
        setAutoStationComplaintNo(nextNo);
      } catch (e) {
        console.warn("Could not compute next complaint number:", e);
      }
    };
    void computeNext();
    const handleRefresh = () => {
      void computeNext();
    };
    window.addEventListener("complaints_updated", handleRefresh);
    return () => {
      active = false;
      window.removeEventListener("complaints_updated", handleRefresh);
    };
  }, [effectiveStationName, currentUser?.stationName, currentUser?.district, currentUser?.role]);

  // 1. Complainant Details (Supports multiple complainants)
  const [complainants, setComplainants] = useState<ComplainantFormItem[]>([
    {
      id: "comp_1",
      name: "",
      relationType: undefined,
      relativeName: "",
      gender: "MALE",
      age: "",
      nationalityChoice: "Indian",
      otherNationality: "",
      nationality: "Indian",
      countryCode: "+91",
      presentAddress: "",
      presentCity: "Panipat",
      presentDistrict: "Panipat",
      presentState: "Haryana",
      countryChoice: "India",
      otherCountry: "",
      presentCountry: "India",
      isPermanentSameAsPresent: true,
      permanentAddress: "",
      permanentCity: "Panipat",
      permanentDistrict: "Panipat",
      permanentState: "Haryana",
      permanentCountry: "India",
      mobile: "",
    },
  ]);

  // 2. Accused Details (Default: NO)
  const [isAccusedKnown, setIsAccusedKnown] = useState<boolean>(false);
  const [accusedList, setAccusedList] = useState<AccusedFormItem[]>([
    {
      id: "acc_1",
      name: "",
      address: "",
      phone: "",
      alias: "",
      relationWithComplainant: "",
    },
  ]);
  const [accusedSubTabs, setAccusedSubTabs] = useState<Record<string, "general" | "address">>({});

  // 3. Incident Details
  const [incidentPlace, setIncidentPlace] = useState("");
  const [incidentLandmark, setIncidentLandmark] = useState("");
  const [isDateTimeKnown, setIsDateTimeKnown] = useState<boolean>(true);
  const [incidentDate, setIncidentDate] = useState(() => getTodayIsoIST());
  const [incidentTime, setIncidentTime] = useState("11:30");
  const [incidentDateTo, setIncidentDateTo] = useState(() => getTodayIsoIST());
  const [incidentTimeTo, setIncidentTimeTo] = useState("");
  const [typeOfIncident, setTypeOfIncident] = useState("");
  const [incidentApproxPeriod, setIncidentApproxPeriod] = useState("");
  const [incidentCategoryOther, setIncidentCategoryOther] = useState("");
  const [incidentCategory, setIncidentCategory] = useState<string>("");
  const [incidentDetails, setIncidentDetails] = useState("");
  const [attachments, setAttachments] = useState<ComplaintEvidenceAttachment[]>([]);

  // 4. Complaint Details
  const [dateOfComplaint, setDateOfComplaint] = useState(() => getTodayIsoIST());
  const [intakeMode, setIntakeMode] = useState<string>("");
  const [complaintSubject, setComplaintSubject] = useState<string>("");
  const [complaintDescription, setComplaintDescription] = useState<string>("");
  const [complaintRemarks, setComplaintRemarks] = useState<string>("");
  const [isFirRegistered, setIsFirRegistered] = useState<boolean>(false);
  const [firNumber, setFirNumber] = useState<string>("");
  const [firDate, setFirDate] = useState<string>("");
  const [complaintAgeType, setComplaintAgeType] = useState<"FRESH" | "OLD">("FRESH");
  const [complaintClassification, setComplaintClassification] = useState<string>("COGNIZABLE_OFFENCE");
  const [typeOfComplaint, setTypeOfComplaint] = useState<string>("");
  const [typeOfComplainant, setTypeOfComplainant] = useState<string>("");
  const [complaintPurpose, setComplaintPurpose] = useState<string>("");


  // 6. Transfer Complaint States (CCTNS-aligned; text inputs for dropdown fields)
  const [isTransferComplaint, setIsTransferComplaint] = useState<boolean>(false);
  const [transferOfficeType, setTransferOfficeType] = useState<string>("");
  const [transferDistrict, setTransferDistrict] = useState<string>("");
  const [transferPoliceStation, setTransferPoliceStation] = useState<string>("");
  const [transferReason, setTransferReason] = useState<string>("");

  // 4. Intelligence Check States
  const [intelDropdownOpen, setIntelDropdownOpen] = useState(false);
  const [showIntelModal, setShowIntelModal] = useState(false);
  const [activeIntelTab, setActiveIntelTab] = useState<"all" | "cross" | "repeat" | "linked" | "fir">("all");
  const [intelResult, setIntelResult] = useState<IntelligenceCheckResult | null>(null);
  const [linkedComplaintNo, setLinkedComplaintNo] = useState<string>("");
  const [isCrossCaseTagged, setIsCrossCaseTagged] = useState<boolean>(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Evidence File Upload State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingFiles, setIsUploadingFiles] = useState(false);
  const [isDraggingEvidence, setIsDraggingEvidence] = useState(false);
  const [isDraggingAutofill, setIsDraggingAutofill] = useState(false);
  const [previewModalFile, setPreviewModalFile] = useState<{
    name: string;
    category: string;
    dataUrl?: string;
    size?: number | string;
  } | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  useEscapeKey(intelDropdownOpen, () => setIntelDropdownOpen(false));
  useEscapeKey(showIntelModal, () => setShowIntelModal(false));
  useEscapeKey(Boolean(previewModalFile), () => setPreviewModalFile(null));

  // Dynamic Dropdown Options from Dropdown Manager
  const [dynamicCategories, setDynamicCategories] = useState<DropdownItem[]>([]);
  const [dynamicRelations, setDynamicRelations] = useState<DropdownItem[]>([]);

  useEffect(() => {
    const cats = DropdownManagerService.getItems("complaint_categories", true);
    if (cats && cats.length > 0) setDynamicCategories(cats);
    const rels = DropdownManagerService.getItems("relation_types", true);
    if (rels && rels.length > 0) setDynamicRelations(rels);

    const handleUpdate = () => {
      const updatedCats = DropdownManagerService.getItems("complaint_categories", true);
      if (updatedCats && updatedCats.length > 0) setDynamicCategories(updatedCats);
      const updatedRels = DropdownManagerService.getItems("relation_types", true);
      if (updatedRels && updatedRels.length > 0) setDynamicRelations(updatedRels);
    };
    window.addEventListener("cms-dropdowns-updated", handleUpdate);
    return () => window.removeEventListener("cms-dropdowns-updated", handleUpdate);
  }, []);

  // Convert base64 dataUrl into Blob Object URL for reliable native PDF rendering
  useEffect(() => {
    if (!previewModalFile?.dataUrl) {
      setPreviewBlobUrl(null);
      return;
    }

    const isPdf =
      previewModalFile.name.toLowerCase().endsWith(".pdf") ||
      previewModalFile.dataUrl.startsWith("data:application/pdf");

    if (isPdf && previewModalFile.dataUrl.startsWith("data:")) {
      try {
        const parts = previewModalFile.dataUrl.split(",");
        const byteCharacters = atob(parts[1] || "");
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: "application/pdf" });
        const blobUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(blobUrl);

        return () => {
          URL.revokeObjectURL(blobUrl);
        };
      } catch (e) {
        console.warn("Could not create Blob URL for PDF:", e);
        setPreviewBlobUrl(previewModalFile.dataUrl);
      }
    } else {
      setPreviewBlobUrl(previewModalFile.dataUrl);
    }
  }, [previewModalFile]);

  // FORM DRAFT STORAGE KEYS: Resilient multi-tier draft storage system
  const FORM_DRAFT_KEY = "haryana_police_cms_register_form_draft_v1";
  const FORM_LAST_DRAFT_BACKUP_KEY = "haryana_police_cms_register_last_draft_backup_v1";
  const FORM_MANUAL_DRAFT_KEY = "haryana_police_cms_register_manual_draft_v1";
  const FORM_LAST_SUBMITTED_KEY = "haryana_police_cms_register_last_submitted_snapshot_v1";

  // DRAFT MANAGEMENT STATE
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [hasStoredDraft, setHasStoredDraft] = useState<boolean>(false);
  const [draftBannerDismissed, setDraftBannerDismissed] = useState<boolean>(false);
  const [draftToast, setDraftToast] = useState<string | null>(null);

  // AUTOFILL HIGHLIGHT TRACKING
  const [autofilledFieldKeys, setAutofilledFieldKeys] = useState<Set<string>>(new Set());

  // EVIDENCE UPLOAD ENHANCEMENTS
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const isAutofilled = (key: string) => autofilledFieldKeys.has(key);
  const getAutofillGreenClass = (key: string) =>
    isAutofilled(key)
      ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100 transition-all"
      : "";
  const markFieldAsEdited = (key: string) => {
    setAutofilledFieldKeys((prev) => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  // Helper: check if data has genuine user entries (not all blank/empty)
  // NOTE: assignedDirections default template must NEVER count as user input so fresh forms are not saved over drafts
  const hasFormContent = (data: any): boolean => {
    if (!data) return false;
    const hasComp = Array.isArray(data.complainants) && data.complainants.some(
      (c: any) => Boolean(
        c.name?.trim() ||
        c.relativeName?.trim() ||
        c.mobile?.trim() ||
        c.presentAddress?.trim() ||
        (c.age && String(c.age).trim())
      )
    );
    const hasInc = Boolean(
      data.incidentPlace?.trim() ||
      data.incidentLandmark?.trim() ||
      data.incidentDetails?.trim() ||
      data.complaintSubject?.trim() ||
      data.complaintDescription?.trim() ||
      data.firNumber?.trim()
    );
    const hasAcc = Array.isArray(data.accusedList) && data.accusedList.some(
      (a: any) => Boolean(a.name?.trim() || a.address?.trim() || a.phone?.trim() || a.alias?.trim())
    );
    const hasAttach = Array.isArray(data.attachments) && data.attachments.length > 0;
    return Boolean(hasComp || hasInc || hasAcc || hasAttach);
  };

  // Helper: fetch best available saved draft from persistent keys
  const getStoredDraftObject = (): { draft: any; source: string; key: string } | null => {
    if (typeof window === "undefined") return null;
    const sources = [
      { key: FORM_DRAFT_KEY, source: "active" },
      { key: FORM_LAST_DRAFT_BACKUP_KEY, source: "backup" },
      { key: FORM_MANUAL_DRAFT_KEY, source: "manual" },
      { key: FORM_LAST_SUBMITTED_KEY, source: "submitted" },
    ];
    for (const item of sources) {
      try {
        const raw = window.localStorage.getItem(item.key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && hasFormContent(parsed)) {
            return { draft: parsed, source: item.source, key: item.key };
          }
        }
      } catch {
        // Continue searching
      }
    }
    return null;
  };

  // Helper: apply all draft fields to React state
  const applyDraftData = (draft: any) => {
    if (!draft) return;
    if (draft.sourceChannel) setSourceChannel(draft.sourceChannel);
    if (draft.priorityLevel) setPriorityLevel(draft.priorityLevel);
    if (draft.fivePNumber) setFivePNumber(draft.fivePNumber);
    if (draft.officeReferenceNumber) setOfficeReferenceNumber(draft.officeReferenceNumber);
    if (draft.sourceOffice) setSourceOffice(draft.sourceOffice);
    if (Array.isArray(draft.complainants) && draft.complainants.length > 0) setComplainants(draft.complainants);
    if (typeof draft.isAccusedKnown === "boolean") setIsAccusedKnown(draft.isAccusedKnown);
    if (Array.isArray(draft.accusedList) && draft.accusedList.length > 0) setAccusedList(draft.accusedList);
    if (draft.incidentPlace !== undefined) setIncidentPlace(draft.incidentPlace);
    if (draft.incidentLandmark !== undefined) setIncidentLandmark(draft.incidentLandmark);
    if (typeof draft.isDateTimeKnown === "boolean") setIsDateTimeKnown(draft.isDateTimeKnown);
    if (draft.incidentDate !== undefined) setIncidentDate(draft.incidentDate);
    if (draft.incidentTime !== undefined) setIncidentTime(draft.incidentTime);
    if (draft.incidentApproxPeriod !== undefined) setIncidentApproxPeriod(draft.incidentApproxPeriod);
    if (draft.incidentCategory !== undefined) setIncidentCategory(draft.incidentCategory);
    if (draft.incidentCategoryOther !== undefined) setIncidentCategoryOther(String(draft.incidentCategoryOther ?? ""));
    if (draft.incidentDetails !== undefined) setIncidentDetails(draft.incidentDetails);
    if (Array.isArray(draft.attachments)) setAttachments(draft.attachments);
    if (draft.intakeMode !== undefined) setIntakeMode(draft.intakeMode);
    if (draft.complaintSubject !== undefined) setComplaintSubject(draft.complaintSubject);
    if (draft.complaintDescription !== undefined) setComplaintDescription(draft.complaintDescription);
    if (typeof draft.isFirRegistered === "boolean") setIsFirRegistered(draft.isFirRegistered);
    if (draft.firNumber !== undefined) setFirNumber(draft.firNumber);
    if (draft.firDate !== undefined) setFirDate(draft.firDate);
    if (draft.complaintAgeType !== undefined) setComplaintAgeType(draft.complaintAgeType);
    if (draft.complaintClassification !== undefined) setComplaintClassification(draft.complaintClassification);
    if (draft.complaintPurpose !== undefined) setComplaintPurpose(draft.complaintPurpose);
    if (draft.selectedEoId !== undefined) {
      setSelectedEoId(draft.selectedEoId);
      setShouldAssignEoNow(Boolean(draft.selectedEoId || draft.shouldAssignEoNow));
    } else if (typeof draft.shouldAssignEoNow === "boolean") {
      setShouldAssignEoNow(draft.shouldAssignEoNow);
    }
    if (draft.directionTemplate !== undefined) setDirectionTemplate(draft.directionTemplate);
    if (draft.assignedDirections !== undefined) setAssignedDirections(draft.assignedDirections);
    if (draft.targetDays !== undefined) setTargetDays(draft.targetDays);
    if (draft.linkedComplaintNo !== undefined) setLinkedComplaintNo(draft.linkedComplaintNo);
    if (typeof draft.isCrossCaseTagged === "boolean") setIsCrossCaseTagged(draft.isCrossCaseTagged);
    if (Array.isArray(draft.autofilledFieldKeys) && draft.autofilledFieldKeys.length > 0) {
      setAutofilledFieldKeys(new Set(draft.autofilledFieldKeys));
    }
    if (typeof window !== "undefined") {
      setTimeout(() => {
        window.dispatchEvent(new Event("cms-textarea-autoresize"));
      }, 60);
    }
  };

  // 1. Check and restore saved form draft on page mount
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = getStoredDraftObject();
      if (!stored) {
        setHasStoredDraft(false);
        return;
      }

      setHasStoredDraft(true);
      if (stored.draft.savedAt) {
        setDraftSavedAt(stored.draft.savedAt);
      }

      // Auto-restore so user never loses work when returning to this page
      applyDraftData(stored.draft);
    } catch (e) {
      console.warn("Could not restore form draft from localStorage:", e);
    }
  }, []);

  // 2. Automatically save filled form values to localStorage whenever valid content is entered (debounced)
  useEffect(() => {
    if (typeof window === "undefined" || createdComplaint || hasSuccessfullySubmittedRef.current || isFormSubmitted) return;

    const timer = setTimeout(() => {
      const currentData = {
        sourceChannel,
        priorityLevel,
        complainants,
        isAccusedKnown,
        accusedList,
        incidentPlace,
        incidentLandmark,
        isDateTimeKnown,
        incidentDate,
        incidentTime,
        incidentApproxPeriod,
        incidentCategory,
        incidentCategoryOther,
        incidentDetails,
        attachments: attachments.map((a: any) => ({ ...a, dataUrl: undefined })),
        intakeMode,
        complaintSubject,
        complaintDescription,
        isFirRegistered,
        firNumber,
        firDate,
        complaintAgeType,
        complaintClassification,
        complaintPurpose,
        selectedEoId,
        shouldAssignEoNow,
        directionTemplate,
        assignedDirections,
        targetDays,
        linkedComplaintNo,
        isCrossCaseTagged,
        autofilledFieldKeys: Array.from(autofilledFieldKeys),
      };

      if (!hasFormContent(currentData)) {
        return;
      }

      try {
        const nowStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        const draft = {
          ...currentData,
          savedAt: nowStr,
        };
        const serialized = JSON.stringify(draft);
        window.localStorage.setItem(FORM_DRAFT_KEY, serialized);
        window.localStorage.setItem(FORM_LAST_DRAFT_BACKUP_KEY, serialized);
        setDraftSavedAt(nowStr);
        setHasStoredDraft(true);
      } catch {
        // Silently ignore quota warning for draft
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [
    sourceChannel,
    priorityLevel,
    complainants,
    isAccusedKnown,
    accusedList,
    incidentPlace,
    incidentLandmark,
    isDateTimeKnown,
    incidentDate,
    incidentTime,
    incidentApproxPeriod,
    incidentCategory,
    incidentCategoryOther,
    incidentDetails,
    attachments,
    intakeMode,
    complaintSubject,
    complaintDescription,
    isFirRegistered,
    firNumber,
    firDate,
    complaintAgeType,
    complaintClassification,
    complaintPurpose,
    selectedEoId,
    shouldAssignEoNow,
    directionTemplate,
    assignedDirections,
    targetDays,
    linkedComplaintNo,
    isCrossCaseTagged,
    autofilledFieldKeys,
    createdComplaint,
  ]);

  const handleRestoreDraft = () => {
    if (typeof window === "undefined") return;
    try {
      const stored = getStoredDraftObject();
      if (!stored || !stored.draft) {
        setDraftToast("No saved draft found in local storage. Start filling the form to auto-save.");
        setTimeout(() => setDraftToast(null), 3500);
        return;
      }
      applyDraftData(stored.draft);
      const timeLabel = stored.draft.savedAt || new Date().toLocaleTimeString("en-IN");
      setDraftSavedAt(timeLabel);
      setHasStoredDraft(true);
      setDraftBannerDismissed(true);
      setDraftToast(`Last filled draft restored successfully! (${timeLabel})`);
      setTimeout(() => setDraftToast(null), 4000);
    } catch (e) {
      console.error("Failed to restore draft:", e);
      setDraftToast("Failed to restore draft.");
      setTimeout(() => setDraftToast(null), 3000);
    }
  };

  const handleManualSaveDraft = () => {
    if (typeof window === "undefined") return;
    try {
      const nowStr = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const draft = {
        sourceChannel,
        priorityLevel,
        complainants,
        isAccusedKnown,
        accusedList,
        incidentPlace,
        incidentLandmark,
        isDateTimeKnown,
        incidentDate,
        incidentTime,
        incidentApproxPeriod,
        incidentCategory,
        incidentCategoryOther,
        incidentDetails,
        attachments: attachments.map((a: any) => ({ ...a, dataUrl: undefined })),
        intakeMode,
        complaintSubject,
        complaintDescription,
        isFirRegistered,
        firNumber,
        firDate,
        complaintAgeType,
        complaintClassification,
        complaintPurpose,
        selectedEoId,
        shouldAssignEoNow,
        directionTemplate,
        assignedDirections,
        targetDays,
        linkedComplaintNo,
        isCrossCaseTagged,
        autofilledFieldKeys: Array.from(autofilledFieldKeys),
        savedAt: nowStr,
      };
      const serialized = JSON.stringify(draft);
      window.localStorage.setItem(FORM_DRAFT_KEY, serialized);
      window.localStorage.setItem(FORM_MANUAL_DRAFT_KEY, serialized);
      window.localStorage.setItem(FORM_LAST_DRAFT_BACKUP_KEY, serialized);
      setDraftSavedAt(nowStr);
      setHasStoredDraft(true);
      setDraftToast(`Form draft saved successfully at ${nowStr}! You can restore this draft anytime.`);
      setTimeout(() => setDraftToast(null), 3500);
    } catch {
      setDraftToast("Could not save draft. Local storage may be restricted.");
      setTimeout(() => setDraftToast(null), 3000);
    }
  };

  const handleDiscardDraft = () => {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(FORM_DRAFT_KEY);
    }
    const backupExists = Boolean(getStoredDraftObject());
    setHasStoredDraft(backupExists);
    setDraftBannerDismissed(true);
    setDraftToast("Saved draft banner dismissed.");
    setTimeout(() => setDraftToast(null), 3000);
  };

  // Close dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIntelDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const LAST_DROPDOWNS_KEY = `cms_complaint_last_dropdowns:${currentUser.id}`;

  type SavedComplaintDropdowns = {
    relationType?: ComplainantFormItem["relationType"];
    gender?: ComplainantFormItem["gender"];
    nationalityChoice?: ComplainantFormItem["nationalityChoice"];
    otherNationality?: string;
    nationality?: string;
    countryCode?: string;
    sourceOfComplaint?: string;
    typeOfAccused?: string;
    presentCity?: string;
    presentDistrict?: string;
    presentState?: string;
    countryChoice?: ComplainantFormItem["countryChoice"];
    otherCountry?: string;
    presentCountry?: string;
    isPermanentSameAsPresent?: boolean;
    permanentCity?: string;
    permanentDistrict?: string;
    permanentState?: string;
    permanentCountry?: string;
    incidentCategory?: any;
    incidentCategoryOther?: string;
    intakeMode?: any;
    complaintAgeType?: any;
    complaintClassification?: any;
    complaintPurpose?: string;
  };

  const applySavedDropdowns = (saved: SavedComplaintDropdowns) => {
    setComplainants((prev) => {
      const first = prev[0];
      if (!first) return prev;
      return [
        {
          ...first,
          ...(saved.relationType !== undefined ? { relationType: saved.relationType } : {}),
          ...(saved.gender ? { gender: saved.gender } : {}),
          ...(saved.nationalityChoice ? { nationalityChoice: saved.nationalityChoice } : {}),
          ...(saved.otherNationality !== undefined ? { otherNationality: saved.otherNationality } : {}),
          ...(saved.nationality ? { nationality: saved.nationality } : {}),
          ...(saved.countryCode ? { countryCode: saved.countryCode } : {}),
          ...(saved.sourceOfComplaint !== undefined ? { sourceOfComplaint: saved.sourceOfComplaint } : {}),
          ...(saved.typeOfAccused !== undefined ? { typeOfAccused: saved.typeOfAccused } : {}),
          ...(saved.presentCity ? { presentCity: saved.presentCity } : {}),
          ...(saved.presentDistrict ? { presentDistrict: saved.presentDistrict } : {}),
          ...(saved.presentState ? { presentState: saved.presentState } : {}),
          ...(saved.countryChoice ? { countryChoice: saved.countryChoice } : {}),
          ...(saved.otherCountry !== undefined ? { otherCountry: saved.otherCountry } : {}),
          ...(saved.presentCountry ? { presentCountry: saved.presentCountry } : {}),
          ...(saved.isPermanentSameAsPresent !== undefined ? { isPermanentSameAsPresent: saved.isPermanentSameAsPresent } : {}),
          ...(saved.permanentCity ? { permanentCity: saved.permanentCity } : {}),
          ...(saved.permanentDistrict ? { permanentDistrict: saved.permanentDistrict } : {}),
          ...(saved.permanentState ? { permanentState: saved.permanentState } : {}),
          ...(saved.permanentCountry ? { permanentCountry: saved.permanentCountry } : {}),
        },
        ...prev.slice(1),
      ];
    });
    if (saved.incidentCategory) setIncidentCategory(saved.incidentCategory);
    if (saved.incidentCategoryOther !== undefined) setIncidentCategoryOther(saved.incidentCategoryOther);
    if (saved.intakeMode) setIntakeMode(saved.intakeMode);
    if (saved.complaintAgeType) setComplaintAgeType(saved.complaintAgeType);
    if (saved.complaintClassification) setComplaintClassification(saved.complaintClassification);
    if (saved.complaintPurpose !== undefined) setComplaintPurpose(saved.complaintPurpose);
  };

  // Load saved draft when opened via /complaints/register?draftId=<id>
  useEffect(() => {
    const draftId = searchParams.get("draftId")?.trim();
    if (!draftId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/complaints/drafts?id=${encodeURIComponent(draftId)}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (cancelled || !res.ok || !json?.success || !json?.draft?.data) return;
        const d = json.draft.data as Record<string, any>;
        setActiveDraftId(json.draft.id);
        if (Array.isArray(d.complainants) && d.complainants.length) setComplainants(d.complainants);
        if (typeof d.isAccusedKnown === "boolean") setIsAccusedKnown(d.isAccusedKnown);
        if (Array.isArray(d.accusedList) && d.accusedList.length) setAccusedList(d.accusedList);
        if (typeof d.incidentPlace === "string") setIncidentPlace(d.incidentPlace);
        if (typeof d.incidentLandmark === "string") setIncidentLandmark(d.incidentLandmark);
        if (typeof d.isDateTimeKnown === "boolean") setIsDateTimeKnown(d.isDateTimeKnown);
        if (typeof d.incidentDate === "string") setIncidentDate(d.incidentDate);
        if (typeof d.incidentTime === "string") setIncidentTime(d.incidentTime);
        if (typeof d.incidentDateTo === "string") setIncidentDateTo(d.incidentDateTo);
        if (typeof d.incidentTimeTo === "string") setIncidentTimeTo(d.incidentTimeTo);
        if (typeof d.typeOfIncident === "string") setTypeOfIncident(d.typeOfIncident);
        if (typeof d.incidentApproxPeriod === "string") setIncidentApproxPeriod(d.incidentApproxPeriod);
        if (typeof d.incidentCategory === "string") setIncidentCategory(d.incidentCategory);
        if (typeof d.incidentCategoryOther === "string") setIncidentCategoryOther(d.incidentCategoryOther);
        if (typeof d.incidentDetails === "string") setIncidentDetails(d.incidentDetails);
        if (typeof d.dateOfComplaint === "string") setDateOfComplaint(d.dateOfComplaint);
        if (typeof d.intakeMode === "string") setIntakeMode(d.intakeMode);
        if (typeof d.complaintSubject === "string") setComplaintSubject(d.complaintSubject);
        if (typeof d.complaintDescription === "string") setComplaintDescription(d.complaintDescription);
        if (typeof d.complaintRemarks === "string") setComplaintRemarks(d.complaintRemarks);
        if (typeof d.isFirRegistered === "boolean") setIsFirRegistered(d.isFirRegistered);
        if (typeof d.firNumber === "string") setFirNumber(d.firNumber);
        if (typeof d.firDate === "string") setFirDate(d.firDate);
        if (d.complaintAgeType === "FRESH" || d.complaintAgeType === "OLD") setComplaintAgeType(d.complaintAgeType);
        if (typeof d.complaintClassification === "string") setComplaintClassification(d.complaintClassification);
        if (typeof d.typeOfComplaint === "string") setTypeOfComplaint(d.typeOfComplaint);
        if (typeof d.typeOfComplainant === "string") setTypeOfComplainant(d.typeOfComplainant);
        if (typeof d.complaintPurpose === "string") setComplaintPurpose(d.complaintPurpose);
        if (typeof d.isTransferComplaint === "boolean") setIsTransferComplaint(d.isTransferComplaint);
        if (typeof d.transferOfficeType === "string") setTransferOfficeType(d.transferOfficeType);
        if (typeof d.transferDistrict === "string") setTransferDistrict(d.transferDistrict);
        if (typeof d.transferPoliceStation === "string") setTransferPoliceStation(d.transferPoliceStation);
        if (typeof d.transferReason === "string") setTransferReason(d.transferReason);
        if (typeof d.selectedEoId === "string") setSelectedEoId(d.selectedEoId);
        if (typeof d.shouldAssignEoNow === "boolean") setShouldAssignEoNow(d.shouldAssignEoNow);
      } catch {
        // Ignore transient draft load failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  // Restore last submitted dropdowns for this user on fresh form load (unless draft is loaded)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const hasDraft =
        Boolean(window.localStorage.getItem(FORM_DRAFT_KEY)) ||
        Boolean(window.localStorage.getItem(FORM_MANUAL_DRAFT_KEY));
      if (hasDraft) return;
      const raw = window.localStorage.getItem(LAST_DROPDOWNS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as SavedComplaintDropdowns;
      if (saved && typeof saved === "object") {
        applySavedDropdowns(saved);
      }
    } catch {
      // ignore corrupted storage
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [LAST_DROPDOWNS_KEY]);

  // Function to completely clear all fields in Register Complaint form & preserve backup draft
  const handleClearForm = (isAfterSuccess = false) => {
    // Snapshot user's selected dropdowns BEFORE resetting when called after submit
    let dropdownSnapshot: SavedComplaintDropdowns | null = null;
    if (isAfterSuccess) {
      const c0 = complainants[0];
      dropdownSnapshot = {
        relationType: c0?.relationType,
        gender: c0?.gender,
        nationalityChoice: c0?.nationalityChoice,
        otherNationality: c0?.otherNationality,
        nationality: c0?.nationality,
        countryCode: c0?.countryCode,
        sourceOfComplaint: c0?.sourceOfComplaint,
        typeOfAccused: c0?.typeOfAccused,
        presentCity: c0?.presentCity,
        presentDistrict: c0?.presentDistrict,
        presentState: c0?.presentState,
        countryChoice: c0?.countryChoice,
        otherCountry: c0?.otherCountry,
        presentCountry: c0?.presentCountry,
        isPermanentSameAsPresent: c0?.isPermanentSameAsPresent,
        permanentCity: c0?.permanentCity,
        permanentDistrict: c0?.permanentDistrict,
        permanentState: c0?.permanentState,
        permanentCountry: c0?.permanentCountry,
        incidentCategory,
        incidentCategoryOther,
        intakeMode,
        complaintAgeType,
        complaintClassification,
        complaintPurpose,
      };
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(LAST_DROPDOWNS_KEY, JSON.stringify(dropdownSnapshot));
        }
      } catch {
        // ignore storage quota errors
      }
    } else {
      try {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(LAST_DROPDOWNS_KEY);
        }
      } catch {
        // ignore
      }
    }
    autofillAbort.current?.abort();
    setIsAutofilling(false);
    setProcessingFileInfo(null);
    setPendingProcessedRecords([]);
    setCurrentProcessedRecord(null);
    setAutofillSuccessNotice(null);
    window.localStorage.removeItem(FORM_LAST_DRAFT_BACKUP_KEY);
    if (isAfterSuccess) {
      hasSuccessfullySubmittedRef.current = true;
      setIsFormSubmitted(true);
      isSubmittingRef.current = true;
    } else {
      hasSuccessfullySubmittedRef.current = false;
      setIsFormSubmitted(false);
      isSubmittingRef.current = false;
      submissionTokenRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `sub_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }
    // 1. Reset Complainants
    setComplainants([
      {
        id: "comp_1",
        name: "",
        relationType: undefined,
        relativeName: "",
        gender: "MALE",
        age: "",
        nationalityChoice: "Indian",
        otherNationality: "",
        nationality: "Indian",
        countryCode: "+91",
        presentAddress: "",
        presentCity: "Panipat",
        presentDistrict: currentUser.district || "Panipat",
        presentState: "Haryana",
        countryChoice: "India",
        otherCountry: "",
        presentCountry: "India",
        isPermanentSameAsPresent: true,
        permanentAddress: "",
        permanentCity: "Panipat",
        permanentDistrict: currentUser.district || "Panipat",
        permanentState: "Haryana",
        permanentCountry: "India",
        mobile: "",
      },
    ]);

    // 2. Reset Accused
    setIsAccusedKnown(false);
    setAccusedList([
      {
        id: "acc_1",
        name: "",
        address: "",
        phone: "",
        alias: "",
        relationWithComplainant: "",
      },
    ]);

    // 3. Reset Incident
    setIncidentPlace("");
    setIncidentLandmark("");
    setIsDateTimeKnown(true);
    setIncidentDate(getTodayIsoIST());
    setIncidentTime("11:30");
    setIncidentApproxPeriod("");
    setIncidentCategory("FINANCIAL_FRAUD_CHEATING");
    setIncidentCategoryOther("");
    setIncidentDetails("");
    setAttachments([]);

    // 4. Reset Complaint Details
    setIntakeMode("WALK_IN_STATION");
    setComplaintSubject("");
    setComplaintDescription("");
    setIsFirRegistered(false);
    setFirNumber("");
    setFirDate("");
    setComplaintAgeType("FRESH");
    setComplaintClassification("COGNIZABLE_OFFENCE");
    setComplaintPurpose("");

    // 5. Reset Intel & Validation states
    setValidationErrors({});
    setAutofillSuccessNotice(null);
    setLinkedComplaintNo("");
    setIsCrossCaseTagged(false);
    setPreviewModalFile(null);
    setGdSuggestionSent(false);
    setIsSendingGdSuggestion(false);

    // 6. Clear all draft & backup keys from localStorage so refresh keeps the form blank
    // (When clearing after submit, keep user's last selected dropdowns saved until manual Clear!)
    if (isAfterSuccess && dropdownSnapshot) {
      applySavedDropdowns(dropdownSnapshot);
    }
    setAutofilledFieldKeys(new Set());
    setDraftBannerDismissed(true);
    try {
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(FORM_DRAFT_KEY);
        window.localStorage.removeItem(FORM_LAST_DRAFT_BACKUP_KEY);
        window.localStorage.removeItem(FORM_MANUAL_DRAFT_KEY);
        window.localStorage.removeItem(FORM_LAST_SUBMITTED_KEY);
      }
    } catch (e) {
      console.warn("Could not clear form draft from localStorage:", e);
    }

    setHasStoredDraft(false);
    setDraftSavedAt(null);
    setDraftToast("Form cleared.");
    setTimeout(() => setDraftToast(null), 4000);
  };

  // Complainant Handlers
  const handleAddComplainant = () => {
    setComplainants((prev) => [
      ...prev,
      {
        id: `comp_${Date.now()}`,
        name: "",
        relationType: undefined,
        relativeName: "",
        gender: "MALE",
        age: "",
        nationalityChoice: "Indian",
        otherNationality: "",
        nationality: "Indian",
        countryCode: "+91",
        presentAddress: "",
        presentCity: "Panipat",
        presentDistrict: "Panipat",
        presentState: "Haryana",
        countryChoice: "India",
        otherCountry: "",
        presentCountry: "India",
        isPermanentSameAsPresent: true,
        permanentAddress: "",
        permanentCity: "Panipat",
        permanentDistrict: "Panipat",
        permanentState: "Haryana",
        permanentCountry: "India",
        mobile: "",
      },
    ]);
  };

  const handleRemoveComplainant = (index: number) => {
    if (complainants.length <= 1) return;
    setComplainants((prev) => prev.filter((_, i) => i !== index));
  };

  const handleComplainantChange = (index: number, field: keyof ComplainantFormItem, value: any) => {
    setComplainants((prev) => {
      const updated = [...prev];
      const item = { ...updated[index] };

      if (field === "nationalityChoice") {
        item.nationalityChoice = value;
        if (value === "Indian") {
          item.nationality = "Indian";
          item.otherNationality = "";
          item.countryCode = "+91";
          item.countryChoice = "India";
          item.otherCountry = "";
          item.presentCountry = "India";
          if (item.isPermanentSameAsPresent) {
            item.permanentCountry = "India";
          }
          item.mobile = item.mobile.replace(/\D/g, "").slice(0, 10);
        } else {
          item.nationality = item.otherNationality || "";
          item.countryChoice = "Other";
          item.otherCountry = "";
          item.presentCountry = "";
          if (item.isPermanentSameAsPresent) {
            item.permanentCountry = "";
          }
        }
      } else if (field === "otherNationality") {
        item.otherNationality = value;
        item.nationality = value;
      } else if (field === "countryChoice") {
        item.countryChoice = value;
        if (value === "India") {
          item.presentCountry = "India";
          item.otherCountry = "";
          if (item.isPermanentSameAsPresent) {
            item.permanentCountry = "India";
          }
        } else {
          item.presentCountry = item.otherCountry || "";
          if (item.isPermanentSameAsPresent) {
            item.permanentCountry = item.otherCountry || "";
          }
        }
      } else if (field === "otherCountry") {
        item.otherCountry = value;
        item.presentCountry = value;
        if (item.isPermanentSameAsPresent) {
          item.permanentCountry = value;
        }
      } else if (field === "mobile") {
        if (item.nationalityChoice === "Indian") {
          item.mobile = String(value).replace(/\D/g, "").slice(0, 10);
        } else {
          item.mobile = String(value).replace(/[^\d\s\-]/g, "").slice(0, 15);
        }
      } else if (field === "isPermanentSameAsPresent") {
        item.isPermanentSameAsPresent = Boolean(value);
        if (value) {
          item.permanentAddress = item.presentAddress;
          item.permHouseNo = item.houseNo;
          item.permStreetName = item.streetName;
          item.permColonyLocalityArea = item.colonyLocalityArea;
          item.permanentCity = item.presentCity;
          item.permTehsilBlockMandal = item.tehsilBlockMandal;
          item.permanentDistrict = item.presentDistrict;
          item.permanentState = item.presentState;
          item.permPoliceStation = item.presentPoliceStation;
          item.permPincode = item.presentPincode;
          item.permanentCountry = item.presentCountry;
        }
      } else {
        (item as any)[field] = value;
        // Keep legacy fullName synced when First/Middle/Last Name are edited.
        if (field === "firstName" || field === "middleName" || field === "lastName") {
          item.name = [item.firstName, item.middleName, item.lastName]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
            .join(" ");
        }
        // Keep legacy presentAddress synced when CCTNS address parts are edited.
        if (field === "houseNo" || field === "streetName" || field === "colonyLocalityArea") {
          item.presentAddress = [item.houseNo, item.streetName, item.colonyLocalityArea]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
            .join(", ");
        }
        // Keep legacy permanentAddress synced when CCTNS permanent parts are edited.
        if (field === "permHouseNo" || field === "permStreetName" || field === "permColonyLocalityArea") {
          item.permanentAddress = [item.permHouseNo, item.permStreetName, item.permColonyLocalityArea]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
            .join(", ");
        }
        // Auto-sync all related Age Panel columns when any Age Panel field is edited.
        if (
          field === "dateOfBirth" ||
          field === "yearOfBirth" ||
          field === "age" ||
          field === "ageMonths" ||
          field === "ageRangeFrom" ||
          field === "ageRangeTo"
        ) {
          const panelField: AgePanelField = field === "age" ? "ageYears" : field;
          const synced = computeAgePanelUpdate(
            {
              dateOfBirth: item.dateOfBirth,
              yearOfBirth: item.yearOfBirth,
              ageYears: item.age,
              ageMonths: item.ageMonths,
              ageRangeFrom: item.ageRangeFrom,
              ageRangeTo: item.ageRangeTo,
            },
            panelField,
            String(value ?? "")
          );
          item.dateOfBirth = synced.dateOfBirth;
          item.yearOfBirth = synced.yearOfBirth;
          item.age = synced.ageYears;
          item.ageMonths = synced.ageMonths;
          item.ageRangeFrom = synced.ageRangeFrom;
          item.ageRangeTo = synced.ageRangeTo;
        }
        // If permanent is checked, sync address fields
        if (item.isPermanentSameAsPresent) {
          if (field === "presentAddress" || field === "houseNo" || field === "streetName" || field === "colonyLocalityArea") {
            item.permanentAddress = item.presentAddress;
          }
          if (field === "houseNo") item.permHouseNo = value;
          if (field === "streetName") item.permStreetName = value;
          if (field === "colonyLocalityArea") item.permColonyLocalityArea = value;
          if (field === "presentCity") item.permanentCity = value;
          if (field === "tehsilBlockMandal") item.permTehsilBlockMandal = value;
          if (field === "presentDistrict") item.permanentDistrict = value;
          if (field === "presentState") item.permanentState = value;
          if (field === "presentPoliceStation") item.permPoliceStation = value;
          if (field === "presentPincode") item.permPincode = value;
          if (field === "presentCountry") item.permanentCountry = value;
        }
      }

      updated[index] = item;
      return updated;
    });

    // Clear validation error if any
    const errorKey = `comp_${index}_${field}`;
    const linkedKeys: string[] = [errorKey];
    if (field === "firstName" || field === "middleName" || field === "lastName") {
      linkedKeys.push(`comp_${index}_name`);
    }
    if (field === "houseNo" || field === "streetName" || field === "colonyLocalityArea") {
      linkedKeys.push(`comp_${index}_presentAddress`);
    }
    if (field === "permHouseNo" || field === "permStreetName" || field === "permColonyLocalityArea") {
      linkedKeys.push(`comp_${index}_permanentAddress`);
    }
    if (linkedKeys.some((k) => validationErrors[k])) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        for (const k of linkedKeys) {
          delete next[k];
        }
        return next;
      });
    }
    if (field === "countryChoice" || field === "otherCountry") {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[`comp_${index}_countryChoice`];
        delete next[`comp_${index}_otherCountry`];
        delete next[`comp_${index}_presentCountry`];
        return next;
      });
    }
  };

  // Accused Handlers
  const handleAddAccused = () => {
    setAccusedList((prev) => [
      ...prev,
      {
        id: `acc_${Date.now()}`,
        name: "",
        address: "",
        phone: "",
        alias: "",
        relationWithComplainant: "",
      },
    ]);
  };

  const handleRemoveAccused = (index: number) => {
    if (accusedList.length <= 1) return;
    setAccusedList((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAccusedChange = (index: number, field: keyof AccusedFormItem, value: any) => {
    setAccusedList((prev) => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };
      if (
        field === "dateOfBirth" ||
        field === "yearOfBirth" ||
        field === "ageYears" ||
        field === "ageMonths" ||
        field === "ageRangeFrom" ||
        field === "ageRangeTo"
      ) {
        const synced = computeAgePanelUpdate(
          {
            dateOfBirth: item.dateOfBirth,
            yearOfBirth: item.yearOfBirth,
            ageYears: item.ageYears,
            ageMonths: item.ageMonths,
            ageRangeFrom: item.ageRangeFrom,
            ageRangeTo: item.ageRangeTo,
          },
          field,
          String(value ?? "")
        );
        item.dateOfBirth = synced.dateOfBirth;
        item.yearOfBirth = synced.yearOfBirth;
        item.ageYears = synced.ageYears;
        item.ageMonths = synced.ageMonths;
        item.ageRangeFrom = synced.ageRangeFrom;
        item.ageRangeTo = synced.ageRangeTo;
      }
      updated[index] = item;
      return updated;
    });

    const errorKey = `acc_${index}_${field}`;
    if (validationErrors[errorKey]) {
      setValidationErrors((prev) => {
        const next = { ...prev };
        delete next[errorKey];
        return next;
      });
    }
  };

  // File Upload Helper
  const getFileCategory = (file: File): "document" | "video" | "audio" | "image" | "other" => {
    const mime = file.type.toLowerCase();
    const ext = file.name.split(".").pop()?.toLowerCase() || "";

    if (mime.startsWith("audio/") || ["mp3", "wav", "m4a", "ogg", "aac", "flac"].includes(ext)) {
      return "audio";
    }
    if (mime.startsWith("video/") || ["mp4", "mov", "avi", "mkv", "webm", "3gp"].includes(ext)) {
      return "video";
    }
    if (mime.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif", "bmp", "svg"].includes(ext)) {
      return "image";
    }
    if (
      mime.includes("pdf") ||
      mime.includes("word") ||
      mime.includes("document") ||
      mime.includes("sheet") ||
      mime.includes("excel") ||
      mime.includes("text") ||
      ["pdf", "doc", "docx", "txt", "rtf", "odt", "xls", "xlsx", "csv"].includes(ext)
    ) {
      return "document";
    }
    return "other";
  };

  const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20 MB

  const handleFileUpload = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);

    const fileArray = Array.from(files);

    // Validate size limit up to 20 MB per file
    const oversized = fileArray.filter((f) => f.size > MAX_FILE_SIZE);
    if (oversized.length > 0) {
      setUploadError(
        `File size limit exceeded: ${oversized
          .map((f) => `"${f.name}" (${(f.size / (1024 * 1024)).toFixed(1)} MB)`)
          .join(", ")} exceeds the maximum allowed limit of 20 MB per file.`
      );
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setIsUploadingFiles(true);
    setUploadProgress(15);

    let loadedCount = 0;
    const newAttachments: ComplaintEvidenceAttachment[] = [];

    fileArray.forEach((file) => {
      const category = getFileCategory(file);
      const reader = new FileReader();

      reader.onload = (e) => {
        const attId = `ev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const dataUrlStr = e.target?.result as string;
        newAttachments.push({
          id: attId,
          name: file.name,
          size: file.size,
          type: file.type || "application/octet-stream",
          category,
          dataUrl: dataUrlStr,
          uploadedAt: new Date().toISOString(),
          description: "",
        });

        loadedCount++;
        const pct = Math.round((loadedCount / fileArray.length) * 100);
        setUploadProgress(pct);

        if (loadedCount === fileArray.length) {
          setAttachments((prev) => [...prev, ...newAttachments]);
          setIsUploadingFiles(false);
          setUploadProgress(null);
          if (fileInputRef.current) fileInputRef.current.value = "";
        }
      };

      reader.onerror = () => {
        loadedCount++;
        setUploadError(`Failed to process file "${file.name}". Please try uploading again.`);
        if (loadedCount === fileArray.length) {
          setIsUploadingFiles(false);
          setUploadProgress(null);
        }
      };

      reader.readAsDataURL(file);
    });
  };

  const handleRemoveAttachment = (id: string) => {
    const target = attachments.find((a) => a.id === id);
    if (
      currentProcessedRecord &&
      (currentProcessedRecord.documentId === id ||
        currentProcessedRecord.id === id ||
        (target && (currentProcessedRecord.rawDocument?.fileName === target.name || currentProcessedRecord.processedData?.classifiedDocumentName === target.name)))
    ) {
      complaintAutoFillService.deleteByDocumentId(id);
      if (currentProcessedRecord.rawDocument?.fileName) {
        complaintAutoFillService.deleteByFileName(currentProcessedRecord.rawDocument.fileName);
      }
      setCurrentProcessedRecord(null);
      setAutofillSuccessNotice(null);
    }
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  const handleAttachmentDescriptionChange = (id: string, desc: string) => {
    setAttachments((prev) => prev.map((a) => (a.id === id ? { ...a, description: desc } : a)));
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  // 0. Intelligent Autofill from Uploaded Written / Scanned / Audio / Photo Complaint Document
  const handleAutofillFileSelect = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    autofillAbort.current?.abort();
    autofillAbort.current = new AbortController();
    const uploadSignal = autofillAbort.current.signal;
    const file = files[0];

    // Determine media category and human label
    const category = getFileCategory(file);
    const isAudio = category === "audio" || /\.(mp3|wav|m4a|aac|ogg|wma)$/i.test(file.name);
    const isImage = category === "image" || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);

    let typeLabel = "Digital Written Petition (Text Document)";
    if (isAudio) typeLabel = "Citizen Voice / Audio Recording (Speech-to-Text)";
    else if (isImage) typeLabel = "Handwritten Application / Scanned Photo (OCR Vision)";
    else if (isPdf) typeLabel = "Scanned Police Complaint PDF (Layout Parser)";

    setIsAutofilling(true);
    setAutofillProgress(15);
    setAutofillStepText(`Scanning & reading ${file.name} (${typeLabel})...`);
    setProcessingFileInfo({
      name: file.name,
      size: file.size,
      category,
      typeLabel,
    });
    setAutofillSuccessNotice(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      if (uploadSignal.aborted) return;
      const dataUrl = e.target?.result as string;

      // 1. Seal this document into the complaint docket attachments with original name
      const attachedDoc: ComplaintEvidenceAttachment = {
        id: `ev_draft_${Date.now()}`,
        name: file.name,
        size: file.size,
        type: file.type || (isPdf ? "application/pdf" : isImage ? "image/jpeg" : isAudio ? "audio/mpeg" : "application/octet-stream"),
        category,
        dataUrl,
        uploadedAt: new Date().toISOString(),
        description: "",
      };
      (attachedDoc as any).originalName = file.name;

      // Persist original binary into IndexedDB immediately

      setAttachments((prev) => [attachedDoc, ...prev.filter((a) => a.name !== file.name)]);

      // Check if it's a readable text file
      if (file.type.startsWith("text/") || /\.(txt|md|csv|json)$/i.test(file.name)) {
        const textReader = new FileReader();
        textReader.onload = (te) => {
          if (uploadSignal.aborted) return;
          const textContent = te.target?.result as string;
          executeExtractionPipeline(file, dataUrl, typeLabel, category, textContent, attachedDoc.id);
        };
        textReader.readAsText(file);
      } else {
        executeExtractionPipeline(file, dataUrl, typeLabel, category, undefined, attachedDoc.id);
      }
    };

    reader.readAsDataURL(file);
  };

  // Execution pipeline powered by Gemini Model
  const executeExtractionPipeline = async (
    file: File,
    dataUrl: string,
    typeLabel: string,
    category: string,
    textContent?: string,
    attachedDocId?: string
  ) => {
    const signal = autofillAbort.current?.signal;
    try {
      setAutofillProgress(35);
      setAutofillStepText(`Analyzing document with Gemini AI model...`);

      const formData = new FormData();
      formData.append("file", file);
      if (attachedDocId) formData.append("fileId", attachedDocId);
      if (textContent) {
        formData.append("text", textContent);
      }

      setAutofillProgress(60);
      setAutofillStepText(textContent?.trim() ? "Gemini is extracting fields from the document text..." : "Reading the upload and extracting fields with Gemini. Scanned pages may take longer...");

      const res = await fetch("/api/complaints/autofill", {
        signal,
        method: "POST",
        body: formData,
      });

      const resJson = await res.json().catch(() => ({}));
      if (signal?.aborted) return;
      if (!res.ok || !resJson.success || !resJson.data) {
        throw new Error(resJson.error || "Gemini could not extract the document fields");
      }

      setAutofillProgress(90);
      setAutofillStepText("Applying extracted fields & renaming evidence with verified classification...");

      const geminiData = resJson.data;

      // Automatically detect verified classification and suggested title
      const classifiedName = geminiData.classifiedDocumentName || file.name;
      const verifiedTitle = geminiData.verifiedDocumentTitle || typeLabel;

      if (classifiedName && classifiedName !== file.name) {
      }

      // Keep original document with its ORIGINAL name so officer knows what was uploaded
      setAttachments((prev) =>
        prev.map((a) =>
          a.id === attachedDocId || a.name === file.name
            ? {
                ...a,
                name: file.name, // Original name preserved
                originalName: file.name,
                description: classifiedName !== file.name ? `Verified: ${classifiedName}` : "",
                isAutoFilled: true,
                isProcessed: true,
                processedRecordId: attachedDocId || `proc_${Date.now()}`,
              }
            : a
        )
      );

      // Populate Form Fields from Gemini extraction
      const c = geminiData.complainant || {};
      const a = geminiData.accused || {};
      const inc = geminiData.incident || {};
      const comp = geminiData.complaint || {};

      // 1. Complainant details - STRICT: ONLY fill what was found in the document!
      const extractedName = c.name ? String(c.name).trim() : "";
      const extractedAge = c.age && String(c.age).trim() !== "" ? String(c.age).trim() : "";
      const extractedCity = c.city ? String(c.city).trim() : "";
      const extractedDistrict = c.district ? String(c.district).trim() : "";
      const extractedState = c.state ? String(c.state).trim() : "";
      const extractedAddress = c.presentAddress ? String(c.presentAddress).trim() : "";
      const extractedMobile = c.mobile ? String(c.mobile).replace(/\D/g, "").slice(0, 10) : "";
      const sourceRelation = complaintRelationFromSource(textContent || geminiData.incident?.details || geminiData.rawText || "", extractedName);
      const extractedRelativeName = sourceRelation.relative || (typeof c.relativeName === "string" ? c.relativeName : "");
      const extractedRelationType = sourceRelation.type || (/^(S|D|W|C)\/O$/.test(c.relationType || "") ? c.relationType : undefined);
      const extractedGender = c.gender === "FEMALE" ? "FEMALE" : c.gender === "TRANSGENDER" ? "TRANSGENDER" : c.gender === "MALE" ? "MALE" : "MALE";

      setComplainants([
        {
          id: "comp_1",
          name: extractedName,
          relationType: extractedRelationType,
          relativeName: extractedRelativeName,
          gender: extractedGender,
          age: extractedAge, // Never default to "20"! If not in document, leave empty!
          nationalityChoice: c.nationality === "Indian" ? "Indian" : (c.nationality ? "Other" : "Indian"),
          otherNationality: c.nationality && c.nationality !== "Indian" ? c.nationality : "",
          nationality: c.nationality || "Indian",
          countryCode: "+91",
          presentAddress: extractedAddress,
          presentCity: extractedCity, // Never default to "Kurukshetra"! If not in document, leave empty!
          presentDistrict: extractedDistrict, // Never default to "Kurukshetra"! If not in document, leave empty!
          presentState: extractedState, // Never default to "Haryana"! If not in document, leave empty!
          countryChoice: "India",
          otherCountry: "",
          presentCountry: "India",
          isPermanentSameAsPresent: true,
          permanentAddress: extractedAddress,
          permanentCity: extractedCity,
          permanentDistrict: extractedDistrict,
          permanentState: extractedState,
          permanentCountry: "India",
          mobile: extractedMobile,
        },
      ]);

      // 2. Accused details (extract and populate EVERY accused into their OWN separate card)
      let candidateAccused: any[] = [];
      if (Array.isArray(geminiData.accusedList) && geminiData.accusedList.length > 0) {
        candidateAccused = geminiData.accusedList;
      } else if (Array.isArray(geminiData.accused) && geminiData.accused.length > 0) {
        candidateAccused = geminiData.accused;
      } else if (a && a.name) {
        candidateAccused = [a];
      }

      // Shared address if mentioned for all accused in document - NEVER default to dummy address
      const commonAddress =
        candidateAccused.find((item) => item.address && item.address.trim().length > 3)?.address ||
        a?.address ||
        "";

      // If an entry contains multiple names bundled together (same address or co-accused), split them into separate cards
      let expandedAccused: any[] = [];
      for (const item of candidateAccused) {
        const rawName = String(item?.name || "").trim();
        const itemAddress = item?.address && item.address.trim().length > 0 ? item.address.trim() : commonAddress;

        // Check for numbered lists: "1. Ram, 2. Shyam", "(1) Ram (2) Shyam", etc.
        const hasNumberedList = /(?:^|\n|\s+)(?:[1-9]\.|\([1-9]\)|[1-9]\))\s+/.test(rawName);
        if (hasNumberedList) {
          const splitParts = rawName
            .split(/(?:^|\n|\s+)(?:[1-9]\.|\([1-9]\)|[1-9]\))\s+/)
            .map((p: string) => p.trim())
            .filter((p: string) => p.length > 0);
          if (splitParts.length > 1) {
            for (const part of splitParts) {
              const addrMatch = part.split(/\s*(?:r\/o|w\/o|s\/o|निवासी|पता|address:)\s*/i);
              expandedAccused.push({
                name: addrMatch[0]?.replace(/[,\n]+$/, "").trim() || part,
                address: addrMatch[1] ? addrMatch[1].trim() : itemAddress,
                phone: item.phone || "",
                alias: item.alias || "",
                relationWithComplainant: item.relationWithComplainant || "",
              });
            }
            continue;
          }
        }

        // Check for newline separated names
        if (rawName.includes("\n")) {
          const lineParts = rawName.split("\n").map((p: string) => p.trim()).filter((p: string) => p.length > 0);
          if (lineParts.length > 1) {
            for (const line of lineParts) {
              expandedAccused.push({
                name: line.replace(/^[0-9\-*•.)\s]+/, "").trim(),
                address: itemAddress,
                phone: item.phone || "",
                alias: item.alias || "",
                relationWithComplainant: item.relationWithComplainant || "",
              });
            }
            continue;
          }
        }

        // Check for conjunctions joining 2 or more names e.g. "Ram Kumar aur Shyam Kumar dono niwasi..."
        const conjMatch = rawName.match(/^([^,]+?)\s+(?:aur|और|तथा|एवं|and|&)\s+([^,]+?)(?:\s+(?:dono|both|दोनो|दोनों|resident|niwasi|निवासी).*)?$/i);
        if (conjMatch && conjMatch[1] && conjMatch[2]) {
          expandedAccused.push({
            name: conjMatch[1].trim(),
            address: itemAddress,
            phone: item.phone || "",
            alias: item.alias || "",
            relationWithComplainant: item.relationWithComplainant || "",
          });
          expandedAccused.push({
            name: conjMatch[2].trim(),
            address: itemAddress,
            phone: item.phone || "",
            alias: item.alias || "",
            relationWithComplainant: item.relationWithComplainant || "",
          });
          continue;
        }

        // Standard single item with address guaranteed
        expandedAccused.push({
          ...item,
          address: itemAddress,
        });
      }

      let validAccusedCards: AccusedFormItem[] = expandedAccused
        .filter((item) => {
          if (!item || !item.name) return false;
          const n = String(item.name).trim().toLowerCase();
          return n.length > 0 && !n.includes("unknown") && !n.includes("अज्ञात");
        })
        .map((item, idx) => ({
          id: `acc_${Date.now()}_${idx + 1}`,
          name: String(item.name || "").trim(),
          address: String(item.address || commonAddress || "").trim(),
          phone: item.phone ? String(item.phone).trim() : "",
          alias: item.alias ? String(item.alias).trim() : "",
          relationWithComplainant: item.relationWithComplainant ? String(item.relationWithComplainant).trim() : "",
        }));

      // Fallback Safety Net: If AI returned only 1 or 0 accused, scan the full verbatim description for all accused
      if (validAccusedCards.length <= 1) {
        const textToScan = `${comp.description || ""} \n ${inc.details || ""} \n ${textContent || ""}`;
        const scannedFromText = extractAccusedFromComplaintText(textToScan, commonAddress || "");
        if (scannedFromText.length > validAccusedCards.length) {
          validAccusedCards = scannedFromText;
        }
      }

      const isKnown = Boolean(
        (geminiData.isAccusedKnown !== false && validAccusedCards.length > 0) ||
        (a.isKnown && validAccusedCards.length > 0)
      );

      setIsAccusedKnown(isKnown);
      if (isKnown && validAccusedCards.length > 0) {
        setAccusedList(validAccusedCards);
      } else {
        setAccusedList([
          {
            id: "acc_1",
            name: "",
            address: "",
            phone: "",
            alias: "",
            relationWithComplainant: "",
          },
        ]);
      }

      // 3. Incident details - Description of Incident holds the FULL COMPLAINT (पूरी शिकायत)
      setIncidentPlace(inc.place ? String(inc.place).trim() : "");
      setIsDateTimeKnown(Boolean(inc.isDateTimeKnown && inc.date));
      setIncidentDate(inc.date ? String(inc.date).trim() : "");
      setIncidentTime(inc.time ? String(inc.time).trim() : "");
      if (inc.category) setIncidentCategory(inc.category);
      
      const fullVerbatimComplaint = inc.details
        ? String(inc.details).trim()
        : geminiData.rawText
        ? String(geminiData.rawText).trim()
        : "";
      if (fullVerbatimComplaint) setIncidentDetails(fullVerbatimComplaint);

      // 4. Complaint details - Description of Complaint holds the CONCISE SUMMARY (शिकायत का संक्षिप्त विवरण / सारांश)
      if (comp.mode) setIntakeMode(comp.mode);
      setComplaintSubject(comp.subject ? String(comp.subject).trim() : "");
      
      // If comp.description is missing or identically duplicates the verbatim full text, generate a concise summary
      let summaryText = comp.description ? String(comp.description).trim() : "";
      if (!summaryText || summaryText === fullVerbatimComplaint) {
        summaryText = summarizeComplaintText(
          fullVerbatimComplaint,
          comp.subject,
          extractedName,
          validAccusedCards.map((a) => a.name).filter(Boolean)
        );
      }
      setComplaintDescription(summaryText);
      if (comp.type) setComplaintAgeType(comp.type);
      if (comp.isFirRegistered !== undefined) setIsFirRegistered(Boolean(comp.isFirRegistered));
      setFirNumber(comp.isFirRegistered === true && comp.firNumber ? String(comp.firNumber).trim() : "");
      setFirDate(comp.isFirRegistered === true && typeof comp.firDate === "string" ? recordedCalendarDate(comp.firDate) : "");

      setValidationErrors({});
      setAutofillProgress(100);
      setAutofillStepText("Fields successfully populated with verified data from document!");

      const filledKeys = new Set<string>();
      if (extractedName) filledKeys.add("complainantName");
      if (extractedRelativeName) filledKeys.add("complainantRelativeName");
      if (extractedRelationType) filledKeys.add("complainantRelationType");
      if (c.gender && String(c.gender).trim()) filledKeys.add("complainantGender");
      if (extractedAge) filledKeys.add("complainantAge");
      if (extractedMobile) filledKeys.add("complainantMobile");
      if (extractedAddress) filledKeys.add("complainantPresentAddress");
      if (extractedCity) filledKeys.add("complainantPresentCity");
      if (extractedDistrict) filledKeys.add("complainantPresentDistrict");
      if (extractedState) filledKeys.add("complainantPresentState");

      if (isKnown && validAccusedCards.length > 0) {
        filledKeys.add("isAccusedKnown");
        validAccusedCards.forEach((acc, idx) => {
          if (acc.name && acc.name.trim()) filledKeys.add(`accused_${idx}_name`);
          if (acc.address && acc.address.trim()) filledKeys.add(`accused_${idx}_address`);
          if (acc.phone && acc.phone.trim()) filledKeys.add(`accused_${idx}_phone`);
          if (acc.alias && acc.alias.trim()) filledKeys.add(`accused_${idx}_alias`);
          if (acc.relationWithComplainant && acc.relationWithComplainant.trim()) filledKeys.add(`accused_${idx}_relationWithComplainant`);
        });
      }

      if (inc.place && String(inc.place).trim()) filledKeys.add("incidentPlace");
      if (inc.landmark && String(inc.landmark).trim()) filledKeys.add("incidentLandmark");
      if (inc.category && String(inc.category).trim()) filledKeys.add("incidentCategory");
      if (inc.date && String(inc.date).trim()) filledKeys.add("incidentDate");
      if (inc.time && String(inc.time).trim()) filledKeys.add("incidentTime");
      if (fullVerbatimComplaint) filledKeys.add("incidentDetails");

      if (comp.mode && String(comp.mode).trim()) filledKeys.add("intakeMode");
      if (comp.subject && String(comp.subject).trim()) filledKeys.add("complaintSubject");
      if (summaryText) filledKeys.add("complaintDescription");
      if (comp.type && String(comp.type).trim()) filledKeys.add("complaintAgeType");
      if (comp.classification && String(comp.classification).trim()) filledKeys.add("complaintClassification");
      if (comp.purpose && String(comp.purpose).trim()) filledKeys.add("complaintPurpose");

      setAutofilledFieldKeys(filledKeys);

      // Build and save persistent processed document record in Database / localStorage
      const recId = attachedDocId || `proc_doc_${Date.now()}`;
      const rawText = geminiData.rawText || textContent || fullVerbatimComplaint || "";
      const isHindi = /[\u0900-\u097F]/.test(rawText);
      const isEnglish = /[a-zA-Z]/.test(rawText);
      const detectedLang: "hindi" | "english" | "bilingual" = isHindi && isEnglish ? "bilingual" : isHindi ? "hindi" : "english";

      const identifiedPersonsList: Array<{
        name: string;
        role: string;
        fatherOrSpouse?: string;
        phone?: string;
        address?: string;
      }> = [];

      if (extractedName) {
        identifiedPersonsList.push({
          name: extractedName,
          role: "Complainant",
          fatherOrSpouse: extractedRelativeName,
          phone: extractedMobile,
          address: extractedAddress,
        });
      }

      validAccusedCards.forEach((acc, idx) => {
        identifiedPersonsList.push({
          name: acc.name,
          role: `Accused #${idx + 1}`,
          phone: acc.phone,
          address: acc.address,
        });
      });

      const processedRecord: ProcessedComplaintDocumentRecord = {
        id: recId,
        documentId: attachedDocId || recId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        rawDocument: {
          fileName: classifiedName,
          fileSize: file.size,
          fileType: file.type || "application/octet-stream",
          dataUrl,
          rawExtractedText: rawText,
          detectedLanguage: detectedLang,
        },
        processedData: {
          classifiedDocumentName: classifiedName,
          verifiedDocumentTitle: verifiedTitle,
          typeLabel,
          category,
          complainant: {
            name: extractedName,
            relationType: extractedRelationType,
            relativeName: extractedRelativeName,
            gender: extractedGender,
            age: extractedAge,
            mobile: extractedMobile,
            presentAddress: extractedAddress,
            city: extractedCity,
            district: extractedDistrict,
            state: extractedState,
            nationality: c.nationality || "Indian",
          },
          isAccusedKnown: isKnown,
          accusedList: validAccusedCards,
          incident: {
            place: inc.place ? String(inc.place).trim() : "",
            landmark: inc.landmark ? String(inc.landmark).trim() : "",
            date: inc.date ? String(inc.date).trim() : "",
            time: inc.time ? String(inc.time).trim() : "",
            isDateTimeKnown: Boolean(inc.isDateTimeKnown && inc.date),
            category: inc.category || incidentCategory,
            details: fullVerbatimComplaint,
          },
          complaint: {
            mode: comp.mode || intakeMode,
            subject: comp.subject ? String(comp.subject).trim() : "",
            description: summaryText,
            type: comp.type || complaintAgeType,
            isFirRegistered: Boolean(comp.isFirRegistered),
            firNumber: comp.firNumber,
            classification: comp.classification || complaintClassification,
            purpose: comp.purpose || complaintPurpose,
          },
          analysis: {
            overviewSummary: summaryText,
            allegationsBrief: summaryText,
            identifiedPersons: identifiedPersonsList,
          },
        },
      };

      // Incomplete OCR may populate editable fields but is never saved as completed processing.
      if (!resJson.transcriptOmitted && fullVerbatimComplaint.trim()) {
        setCurrentProcessedRecord(processedRecord);
        setPendingProcessedRecords(prev => [...prev.filter(r => r.documentId !== processedRecord.documentId), processedRecord]);
      }

      // Persistently register raw evidence and structured case data across CMS

      // Set success notice
      setAutofillSuccessNotice({
        transcriptOmitted: resJson.transcriptOmitted === true,
        identityNeedsReview: resJson.identityNeedsReview === true,
        fileName: classifiedName,
        category,
        typeLabel: `${verifiedTitle} • AI Extracted`,
        dataUrl,
        complainantName: extractedName || "Not Mentioned in Document",
        complainantRelative: extractedRelativeName ? `${extractedRelationType} ${extractedRelativeName}` : "Not Mentioned",
        complainantMobile: extractedMobile || "Not Mentioned",
        accusedInfo: isKnown && validAccusedCards.length > 0 ? `${validAccusedCards[0].name}${validAccusedCards[0].address ? " (" + validAccusedCards[0].address + ")" : ""}` : "Unidentified Suspect(s)",
        incidentPlace: inc.place ? String(inc.place).trim() : "Not Specified",
        categoryName: (inc.category || "GENERAL").replace(/_/g, " "),
        subject: comp.subject ? String(comp.subject).trim() : "Extracted Complaint",
      });

      setIsAutofilling(false);
      if (autofillFileInputRef.current) autofillFileInputRef.current.value = "";
    } catch (err: any) {
      if (signal?.aborted || err?.name === "AbortError") return;
      console.warn("Gemini autofill error:", err);
      // STRICT: Never fabricate fake names or addresses when document processing fails!
      if (textContent && textContent.trim().length > 20) {
        extractStrictDataFromText(textContent, file.name, category, dataUrl, typeLabel, attachedDocId);
      } else {
        if (attachedDocId) {
        }
        alert(`Document Processing Notice: ${err?.message || "Could not extract fields from document"}. Please enter complaint details manually.`);
      }
      setIsAutofilling(false);
      if (autofillFileInputRef.current) autofillFileInputRef.current.value = "";
    }
  };

  // Strictly extract ONLY what is found in document text without inventing any fake data
  const extractStrictDataFromText = (
    textContent: string,
    fileName: string,
    category: string,
    dataUrl?: string,
    typeLabel?: string,
    attachedDocId?: string
  ) => {
    // 1. Mobile number: match 10-digit Indian mobile
    const mobMatch = textContent.match(/(?:मो[0o०\.]*\s*नं[0o०\.]*|mob|phone|mobile)?\s*[:\-]?\s*([6-9]\d{9})/i);
    const extractedMobile = mobMatch ? mobMatch[1] : "";

    // 2. Complainant Name
    let extractedName = "";
    const nameMatch = textContent.match(/(?:प्रार्थी|प्रार्थिया|complainant|applicant|दरखास्त\s*गुजार)[\s:]+([^\n,]+)/i);
    if (nameMatch && nameMatch[1]) {
      extractedName = nameMatch[1].replace(/(?:पुत्र|पुत्री|पत्नी|s\/o|d\/o|w\/o).*$/i, "").trim();
    }

    // 3. Relative Name
    const { relative: extractedRelative, type: extractedRelation } = complaintRelationFromSource(textContent, extractedName);

    // 4. Address
    let extractedAddr = "";
    const addrMatch = textContent.match(/(?:निवासी|r\/o|address)[\s:]+([^\n]+)/i);
    if (addrMatch && addrMatch[1]) {
      extractedAddr = addrMatch[1].replace(/[।.]*$/, "").trim();
    }

    // 5. Subject
    let extractedSub = "";
    const subMatch = textContent.match(/(?:विषय|subject)[\s:]+([^\n]+)/i);
    if (subMatch && subMatch[1]) {
      extractedSub = subMatch[1].trim();
    }

    // 6. Accused list strictly from text
    const extractedAccused = extractAccusedFromComplaintText(textContent, "");

    // ONLY set fields if found in text
    setComplainants([
      {
        id: "comp_1",
        name: extractedName,
        relationType: extractedRelation,
        relativeName: extractedRelative,
        gender: extractedRelation === "W/O" || extractedRelation === "D/O" ? "FEMALE" : "MALE",
        age: "",
        nationalityChoice: "Indian",
        otherNationality: "",
        nationality: "Indian",
        countryCode: "+91",
        presentAddress: extractedAddr,
        presentCity: "",
        presentDistrict: "",
        presentState: "",
        countryChoice: "India",
        otherCountry: "",
        presentCountry: "India",
        isPermanentSameAsPresent: true,
        permanentAddress: extractedAddr,
        permanentCity: "",
        permanentDistrict: "",
        permanentState: "",
        permanentCountry: "India",
        mobile: extractedMobile,
      },
    ]);

    const isKnown = extractedAccused.length > 0;
    setIsAccusedKnown(isKnown);
    if (isKnown) {
      setAccusedList(extractedAccused);
    } else {
      setAccusedList([
        {
          id: "acc_1",
          name: "",
          address: "",
          phone: "",
          alias: "",
          relationWithComplainant: "",
        },
      ]);
    }

    // Description of Incident receives the complete verbatim complaint
    setIncidentDetails(textContent);
    // Description of Complaint receives a concise summary (NOT the full duplicate complaint)
    const localSummary = summarizeComplaintText(
      textContent,
      extractedSub,
      extractedName,
      extractedAccused.map((a) => a.name).filter(Boolean)
    );
    setComplaintDescription(localSummary);
    setComplaintSubject(extractedSub);

    const filledKeys = new Set<string>();
    if (extractedName) filledKeys.add("complainantName");
    if (extractedRelative) filledKeys.add("complainantRelativeName");
    if (extractedAddr) filledKeys.add("complainantPresentAddress");
    if (extractedMobile) filledKeys.add("complainantMobile");
    if (extractedSub) filledKeys.add("complaintSubject");
    if (textContent) {
      filledKeys.add("complaintDescription");
      filledKeys.add("incidentDetails");
    }
    if (isKnown) {
      filledKeys.add("isAccusedKnown");
      extractedAccused.forEach((acc, idx) => {
        if (acc.name) filledKeys.add(`accused_${idx}_name`);
        if (acc.address) filledKeys.add(`accused_${idx}_address`);
        if (acc.phone) filledKeys.add(`accused_${idx}_phone`);
      });
    }
    setAutofilledFieldKeys(filledKeys);
    setAutofillProgress(100);
    setAutofillStepText("Fields extracted strictly from verified document text without fabrication!");

    // Build and save persistent processed document record in Database / localStorage
    const recId = attachedDocId || `proc_doc_${Date.now()}`;
    const isHindi = /[\u0900-\u097F]/.test(textContent);
    const isEnglish = /[a-zA-Z]/.test(textContent);
    const detectedLang: "hindi" | "english" | "bilingual" = isHindi && isEnglish ? "bilingual" : isHindi ? "hindi" : "english";

    const identifiedPersonsList: Array<{
      name: string;
      role: string;
      fatherOrSpouse?: string;
      phone?: string;
      address?: string;
    }> = [];

    if (extractedName) {
      identifiedPersonsList.push({
        name: extractedName,
        role: "Complainant",
        fatherOrSpouse: extractedRelative,
        phone: extractedMobile,
        address: extractedAddr,
      });
    }

    extractedAccused.forEach((acc, idx) => {
      identifiedPersonsList.push({
        name: acc.name,
        role: `Accused #${idx + 1}`,
        phone: acc.phone,
        address: acc.address,
      });
    });

    const processedRecord: ProcessedComplaintDocumentRecord = {
      id: recId,
      documentId: attachedDocId || recId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      rawDocument: {
        fileName,
        fileSize: textContent.length,
        fileType: "text/plain",
        dataUrl: dataUrl || `data:text/plain;charset=utf-8,${encodeURIComponent(textContent)}`,
        rawExtractedText: textContent,
        detectedLanguage: detectedLang,
      },
      processedData: {
        classifiedDocumentName: fileName,
        verifiedDocumentTitle: typeLabel || "Verified Text Application",
        typeLabel: typeLabel || "Verified Document",
        category,
        complainant: {
          name: extractedName,
          relationType: extractedRelation,
          relativeName: extractedRelative,
          gender: extractedRelation === "W/O" || extractedRelation === "D/O" ? "FEMALE" : "MALE",
          mobile: extractedMobile,
          presentAddress: extractedAddr,
          nationality: "Indian",
        },
        isAccusedKnown: isKnown,
        accusedList: extractedAccused,
        incident: {
          details: textContent,
        },
        complaint: {
          subject: extractedSub,
          description: localSummary,
        },
        analysis: {
          overviewSummary: localSummary,
          allegationsBrief: localSummary,
          identifiedPersons: identifiedPersonsList,
        },
      },
    };

    // Keep extraction only in this registration draft.
    setCurrentProcessedRecord(processedRecord);
    setPendingProcessedRecords(prev => [...prev.filter(r => r.documentId !== processedRecord.documentId), processedRecord]);

    // Tag attachment with processed flags
    setAttachments((prev) =>
      prev.map((a) =>
        a.id === attachedDocId || a.name === fileName
          ? {
              ...a,
              isAutoFilled: true,
              isProcessed: true,
              processedRecordId: processedRecord.id,
            }
          : a
      )
    );

    // Set success banner notice - strictly truthful, explicit Not Mentioned
    setAutofillSuccessNotice({
      fileName,
      category,
      typeLabel: typeLabel || "Verified Document",
      dataUrl,
      complainantName: extractedName || "Not Mentioned in Document",
      complainantRelative: extractedRelative ? `${extractedRelation} ${extractedRelative}` : "Not Mentioned in Document",
      complainantMobile: extractedMobile || "Not Mentioned in Document",
      accusedInfo: isKnown && extractedAccused.length > 0 ? `${extractedAccused[0].name}${extractedAccused[0].address ? " (" + extractedAccused[0].address + ")" : ""}` : "Unidentified Suspect(s)",
      incidentPlace: "Not Specified in Document",
      categoryName: category.replace(/_/g, " "),
      subject: extractedSub || "Extracted Complaint",
    });
  };


  // Run Intelligence Check locally without external model by checking specific filled fields in register complaint form
  const handleRunIntelCheck = async (tab: "all" | "cross" | "repeat" | "linked" | "fir" = "all") => {
    setIntelDropdownOpen(false);
    const primary = complainants[0] || {};
    const primaryAccused = isAccusedKnown && accusedList[0] ? accusedList[0] : null;

    // Make sure the station register is in memory first: on a direct load or a
    // refresh the store is still empty, which used to produce a false "Clean".
    await ComplaintService.ensureRegisterHydrated();

    // Check specific fields filled in this register complaint form locally
    const result = ComplaintService.checkComplaintIntelligence({
      complainantName: primary.name || "",
      complainantFatherSpouse: primary.relativeName || "",
      complainantMobile: primary.mobile || "",
      complainantAddress: primary.presentAddress || "",
      accusedName: primaryAccused?.name || undefined,
      accusedFatherName: undefined,
      accusedPhone: primaryAccused?.phone || undefined,
      accusedAddress: primaryAccused?.address || undefined,
      incidentPlace: incidentPlace || "",
      incidentDetails: incidentDetails || complaintDescription || complaintSubject || "",
    });
    setIntelResult(result);
    setActiveIntelTab(tab);
    setShowIntelModal(true);
  };

  // Unified Form Validation
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    // 1. Validate All Complainants
    complainants.forEach((comp, idx) => {
      if (comp.name.trim().length < 2) {
        errors[`comp_${idx}_name`] = `Complainant ${idx + 1}: Name must be at least 2 characters`;
      }
      if (comp.age && String(comp.age).trim() && (isNaN(Number(comp.age)) || Number(comp.age) < 10 || Number(comp.age) > 120)) {
        errors[`comp_${idx}_age`] = `Complainant ${idx + 1}: Valid age (10-120 years) is required`;
      }
      if (comp.nationalityChoice === "Other" && !comp.otherNationality.trim()) {
        errors[`comp_${idx}_otherNationality`] = `Complainant ${idx + 1}: Please specify nationality`;
      }
      if (comp.presentCity.trim().length < 2) {
        errors[`comp_${idx}_presentCity`] = `Complainant ${idx + 1}: Village / City must be at least 2 characters`;
      }
      if (comp.presentDistrict.trim().length < 2) {
        errors[`comp_${idx}_presentDistrict`] = `Complainant ${idx + 1}: District must be at least 2 characters`;
      }
      if (!comp.presentState.trim()) {
        errors[`comp_${idx}_presentState`] = `Complainant ${idx + 1}: State is required`;
      }
      if (comp.countryChoice === "Other" && !comp.otherCountry?.trim()) {
        errors[`comp_${idx}_otherCountry`] = `Complainant ${idx + 1}: Please specify country`;
      }
      if (!comp.presentCountry.trim()) {
        errors[`comp_${idx}_presentCountry`] = `Complainant ${idx + 1}: Country is required`;
      }

      // Permanent address if unchecked
      if (!comp.isPermanentSameAsPresent) {
        if (!comp.permanentCity.trim()) {
          errors[`comp_${idx}_permanentCity`] = `Complainant ${idx + 1}: Permanent city is required`;
        }
        if (!comp.permanentDistrict.trim()) {
          errors[`comp_${idx}_permanentDistrict`] = `Complainant ${idx + 1}: Permanent district is required`;
        }
        if (!comp.permanentState.trim()) {
          errors[`comp_${idx}_permanentState`] = `Complainant ${idx + 1}: Permanent state is required`;
        }
        if (!comp.permanentCountry.trim()) {
          errors[`comp_${idx}_permanentCountry`] = `Complainant ${idx + 1}: Permanent country is required`;
        }
      }

      if (!comp.sourceOfComplaint?.trim()) {
        errors[`comp_${idx}_sourceOfComplaint`] = `Complainant ${idx + 1}: Source of Complaint is required`;
      }
      if (!comp.typeOfAccused?.trim()) {
        errors[`comp_${idx}_typeOfAccused`] = `Complainant ${idx + 1}: Type of Accused is required`;
      }
      // Mobile validation:
      if (comp.nationalityChoice === "Indian") {
        if (!comp.mobile.trim() || !/^[6-9]\d{9}$/.test(comp.mobile)) {
          errors[`comp_${idx}_mobile`] = `Complainant ${idx + 1}: Valid 10-digit mobile number starting with 6-9 is required`;
        }
      } else {
        if (!comp.mobile.trim() || comp.mobile.length < 5) {
          errors[`comp_${idx}_mobile`] = `Complainant ${idx + 1}: Valid contact phone number is required`;
        }
      }
    });

    // 2. Accused fields in CCTNS (ComplaintAccused.aspx) are all optional (no mandatory * signs)

    // 3. Validate Incident Details
    if (!intakeMode.trim()) {
      errors["intakeMode"] = "Mode of Receipt is required";
    }
    if (!incidentCategory.trim()) {
      errors["incidentCategory"] = "Class of Incident is required";
    }
    if (!typeOfComplaint.trim()) {
      errors["typeOfComplaint"] = "Type of Complaint is required";
    }
    if (!typeOfComplainant.trim()) {
      errors["typeOfComplainant"] = "Type of Complainant is required";
    }
    if (!complaintPurpose.trim()) {
      errors["complaintPurpose"] = "Complaint Purpose is required";
    }
    if (incidentPlace.trim().length < 3) {
      errors["incidentPlace"] = "Place of incident must be at least 3 characters";
    }
    if (incidentCategory === "OTHER_GENERAL" && !incidentCategoryOther.trim()) {
      errors["incidentCategoryOther"] = "Please type the specific category for Other General Matter";
    }
    const todayStr = getTodayIsoIST();
    if (isDateTimeKnown && (!incidentDate.trim() || incidentDate > todayStr)) {
      errors["incidentDate"] = !incidentDate.trim() ? "Date of incident is required" : "Date of incident cannot be in the future";
    }

    // 4. Validate Complaint Details
    if (!complaintSubject.trim()) {
      errors["complaintSubject"] = "Subject is required";
    }
    if (isFirRegistered && !firNumber.trim()) {
      errors["firNumber"] = "FIR number is required when FIR registered is Yes";
    }

    // CMP-06 fix: the 5-P Complaint/Diary Number field is marked required (*) for
    // SP-office / 5-P branch intake but was never validated, so a submission
    // could pass without the mandatory reference number.
    if ((intakeMode === "SP_OFFICE_REFERENCE" || intakeMode === "FIVE_P_BRANCH") && !fivePNumber.trim()) {
      errors["fivePNumber"] = "5-P Complaint / Diary Number is required for this intake mode";
    }

    setValidationErrors(errors);

    return Object.keys(errors).length === 0;
  };

  // Helper: Assemble preview data from currently filled form fields
  const buildPreviewData = (): ComplaintPreviewData => {
    const primaryComp = complainants[0];
    const selectedEo = selectedEoId ? eoRoster.find((o) => o.id === selectedEoId) : undefined;

    return {
      sourceChannel,
      priorityLevel,
      dateOfComplaint,
      intakeMode,
      typeOfComplaint,
      typeOfComplainant,
      complaintAgeType,
      complainants: complainants.map((c) => ({
        name: [c.firstName, c.middleName, c.lastName].filter(Boolean).join(" ").trim() || c.name,
        uid: c.uid,
        firstName: c.firstName,
        middleName: c.middleName,
        lastName: c.lastName,
        alias: c.alias,
        relationType: c.relationType,
        relativeName: c.relativeName,
        sourceOfComplaint: c.sourceOfComplaint,
        typeOfAccused: c.typeOfAccused,
        gender: c.gender,
        age: c.age,
        nationalityChoice: c.nationalityChoice,
        otherNationality: c.otherNationality,
        mobile: c.nationalityChoice === "Indian" ? c.mobile : `${c.countryCode} ${c.mobile}`.trim(),
        landlineStd: c.landlineStd,
        landlineNumber: c.landlineNumber,
        email: c.email,
        presentAddress: c.presentAddress,
        presentCity: c.presentCity,
        presentDistrict: c.presentDistrict,
        presentState: c.presentState,
        presentCountry: c.presentCountry,
      })),
      isAccusedKnown,
      accusedList: isAccusedKnown ? accusedList : [],
      incidentPlace,
      incidentLandmark,
      isDateTimeKnown,
      incidentDate,
      incidentTime,
      incidentApproxPeriod,
      incidentCategory,
      incidentDetails,
      complaintSubject: complaintSubject.trim(),
      complaintDescription,
      isFirRegistered,
      firNumber: isFirRegistered ? firNumber : undefined,
      firDate: isFirRegistered ? firDate : undefined,
      complaintClassification,
      complaintPurpose,
      directSendToFir: false,
      directSendToFirChoice: "NO",
      attachmentsCount: attachments.length,
      isSho: canAssignEo,
      shouldAssignEoNow: Boolean(selectedEoId),
      selectedEoName: selectedEo?.name,
      selectedEoRank: selectedEo?.rank,
      selectedEoPno: selectedEo?.pno,
      assignedDirections: selectedEoId ? assignedDirections : undefined,
      targetDays: selectedEoId ? targetDays : undefined,
      policeStation: effectiveStationName,
      district: currentUser.district,
      registeredBy: currentUser.name,
    };
  };

  // Preview Button Handler: Opens clean preview modal with NO other action buttons inside
  const handleOpenPreviewOnly = (e: React.MouseEvent) => {
    e.preventDefault();
    const data = buildPreviewData();
    setPreviewVerificationData(data);
    setIsReadOnlyPreview(true);
    setShowVerificationModal(true);
  };

  // Step 1: When user clicks "Confirm & Register Complaint", validate and register directly
  const handleInitiateRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || isSubmitting || hasSuccessfullySubmittedRef.current || isFormSubmitted) {
      return;
    }
    if (!validateForm()) {
      setTimeout(() => {
        const firstErrorEl = document.querySelector(".border-red-500, [aria-invalid='true']");
        if (firstErrorEl) {
          firstErrorEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 50);
      return;
    }

    const previewData = buildPreviewData();
    setPreviewVerificationData(previewData);
    await handleFinalSubmit(previewData);
  };

  // Step 2: Creates the complaint and saves official registered complaint PDF document in documents subtab
  const handleFinalSubmit = async (customPreviewData?: ComplaintPreviewData) => {
    if (isSubmittingRef.current || isSubmitting || hasSuccessfullySubmittedRef.current || isFormSubmitted) {
      return;
    }
    const activePreviewData = customPreviewData || previewVerificationData;
    if (!activePreviewData) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    const primaryComp = complainants[0];
    const otherComplainants = complainants.slice(1);

    const formattedAccusedList: AccusedPerson[] = isAccusedKnown
      ? accusedList.map((a) => {
          const fullName =
            [a.firstName, a.middleName, a.lastName].filter(Boolean).join(" ").trim() ||
            a.name ||
            "";
          const builtAddress =
            [
              a.presentHouseNo,
              a.presentStreet,
              a.presentColony,
              a.presentCity,
              a.presentTehsil,
              a.presentPoliceStation,
              a.presentDistrict,
              a.presentState,
              a.presentCountry,
              a.presentPincode,
            ]
              .filter(Boolean)
              .join(", ")
              .trim() ||
            a.address ||
            "";
          return {
            name: fullName,
            address: builtAddress,
            phone: a.phone,
            alias: a.alias,
            relationWithComplainant: a.relationWithComplainant,
            uid: a.uid,
            npr: a.npr,
            firstName: a.firstName,
            middleName: a.middleName,
            lastName: a.lastName,
            mobileCountryCode: a.mobileCountryCode || "+91",
            landlineCountryCode: a.landlineCountryCode || "+91",
            landlineStd: a.landlineStd,
            landlineNumber: a.landlineNumber,
            category: a.category,
            dateOfBirth: a.dateOfBirth,
            yearOfBirth: a.yearOfBirth,
            ageYears: a.ageYears,
            ageMonths: a.ageMonths,
            ageRangeFrom: a.ageRangeFrom,
            ageRangeTo: a.ageRangeTo,
            presentHouseNo: a.presentHouseNo,
            presentStreet: a.presentStreet,
            presentColony: a.presentColony,
            presentCity: a.presentCity,
            presentTehsil: a.presentTehsil,
            presentSameAsPermanent: a.presentSameAsPermanent,
            presentCountry: a.presentCountry,
            presentState: a.presentState,
            presentDistrict: a.presentDistrict,
            presentPoliceStation: a.presentPoliceStation,
            presentPincode: a.presentPincode,
            permanentHouseNo: a.permanentHouseNo,
            permanentStreet: a.permanentStreet,
            permanentColony: a.permanentColony,
            permanentCity: a.permanentCity,
            permanentTehsil: a.permanentTehsil,
            permanentCountry: a.permanentCountry,
            permanentState: a.permanentState,
            permanentDistrict: a.permanentDistrict,
            permanentPoliceStation: a.permanentPoliceStation,
            permanentPincode: a.permanentPincode,
          };
        })
      : [];

    try {
      // Hydrate any attachment whose dataUrl was stripped during draft save/restore
      const hydratedAttachments = await Promise.all(
        attachments.map(async (att) => {
          if (att.dataUrl) return att;
          const fromIdb =
            (await evidenceBlobStore.get(att.id).catch(() => null)) ||
            (await evidenceBlobStore.get(`doc_${att.id}`).catch(() => null)) ||
            (await evidenceBlobStore.get(att.name).catch(() => null)) ||
            ((att as any).originalName
              ? await evidenceBlobStore.get((att as any).originalName).catch(() => null)
              : null);
          return fromIdb ? { ...att, dataUrl: fromIdb } : att;
        })
      );

      // Collect all uploaded evidence attachments, drag & drop files, and autofill files into documents
      const documentsToSave: ComplaintDocumentItem[] = [
        ...hydratedAttachments.map((att) => ({
          id: `doc_${att.id}`,
          complaintId: "",
          fileName: att.name,
          originalName: (att as any).originalName || att.name,
          fileCategory: att.category.toUpperCase(),
          uploadedBy: currentUser.name,
          createdByUserId: currentUser.id || currentUser.pno,
          uploadedAt: att.uploadedAt || new Date().toISOString(),
          fileSize: typeof att.size === "number" ? `${(att.size / 1024).toFixed(1)} KB` : String(att.size || "10 KB"),
          fileUrl: att.dataUrl,
          dataUrl: att.dataUrl,
          description: att.description || "",
          isAutoFilled: att.isAutoFilled,
          isProcessed: att.isProcessed,
          processedRecordId: att.processedRecordId,
          rawExtractedText: att.isProcessed && currentProcessedRecord ? currentProcessedRecord.rawDocument?.rawExtractedText : undefined,
          detectedLanguage: att.isProcessed && currentProcessedRecord ? currentProcessedRecord.rawDocument?.detectedLanguage : undefined,
        })),
      ];

      // Also persist all attachments to IndexedDB store right before registration
      for (const att of hydratedAttachments) {
        if (att.dataUrl) {
          evidenceBlobStore.put(att.id, att.dataUrl, { fileName: att.name, fileSize: att.size, mimeType: att.type });
          evidenceBlobStore.put(`doc_${att.id}`, att.dataUrl, { fileName: att.name, fileSize: att.size, mimeType: att.type });
          evidenceBlobStore.put(att.name, att.dataUrl, { fileName: att.name, fileSize: att.size, mimeType: att.type });
          if ((att as any).originalName) {
            evidenceBlobStore.put((att as any).originalName, att.dataUrl, { fileName: (att as any).originalName, fileSize: att.size, mimeType: att.type });
          }
        }
      }

      // If an autofill document was processed and is not yet in documentsToSave, add it as application copy
      if (
        autofillSuccessNotice &&
        autofillSuccessNotice.fileName &&
        !documentsToSave.some((d) => d.fileName.toLowerCase() === autofillSuccessNotice.fileName.toLowerCase())
      ) {
        documentsToSave.unshift({
          id: `doc_autofill_${Date.now()}`,
          complaintId: "",
          fileName: autofillSuccessNotice.fileName,
          originalName: autofillSuccessNotice.fileName,
          fileCategory: "APPLICATION / COMPLAINT COPY",
          uploadedBy: currentUser.name,
          createdByUserId: currentUser.id || currentUser.pno,
          uploadedAt: new Date().toISOString(),
          fileSize: "120 KB",
          fileUrl: autofillSuccessNotice.dataUrl,
          dataUrl: autofillSuccessNotice.dataUrl,
          description: "",
          isAutoFilled: true,
          isProcessed: true,
          processedRecordId: currentProcessedRecord?.id,
          rawExtractedText: currentProcessedRecord?.rawDocument?.rawExtractedText,
          detectedLanguage: currentProcessedRecord?.rawDocument?.detectedLanguage,
        });
        if (autofillSuccessNotice.dataUrl) {
          evidenceBlobStore.put(autofillSuccessNotice.fileName, autofillSuccessNotice.dataUrl, { fileName: autofillSuccessNotice.fileName });
        }
      }

      // 1. Create Complaint
      const complaint = await ComplaintService.createComplaint(
        {
          submissionToken: submissionTokenRef.current,
          source: sourceChannel,
          priority: priorityLevel,
      category: incidentCategory,
      subCategory: incidentCategory === "OTHER_GENERAL" && incidentCategoryOther.trim() ? incidentCategoryOther.trim() : undefined,
          fivePNumber: fivePNumber.trim() || undefined,
          officeReferenceNumber: officeReferenceNumber.trim() || fivePNumber.trim() || undefined,
          sourceOffice: sourceOffice.trim() || undefined,
          incidentDate: isDateTimeKnown ? incidentDate : (incidentApproxPeriod || "Undated"),
          incidentTime: isDateTimeKnown ? incidentTime : undefined,
          isIncidentDateTimeKnown: isDateTimeKnown,
          incidentPlace,
          incidentLandmark: undefined,
          incidentDetails: incidentDetails || "Written citizen application received and attached to docket.",
          complainantName: primaryComp.name,
          complainantRelationType: primaryComp.relationType?.trim().toUpperCase() || undefined,
          complainantRelativeName: primaryComp.relativeName,
          complainantFatherSpouse: primaryComp.relativeName,
          complainantGender: primaryComp.gender,
          complainantAge: primaryComp.age ? parseInt(primaryComp.age, 10) : undefined,
          complainantNationality: primaryComp.nationalityChoice === "Indian" ? "Indian" : primaryComp.otherNationality,
          complainantMobile: primaryComp.nationalityChoice === "Indian" ? primaryComp.mobile : `${primaryComp.countryCode} ${primaryComp.mobile}`.trim(),
          complainantAddress: primaryComp.presentAddress,
          complainantCity: primaryComp.presentCity,
          complainantDistrict: primaryComp.presentDistrict,
          complainantState: primaryComp.presentState,
          complainantCountry: primaryComp.presentCountry,
          complainantPermanentAddress: primaryComp.isPermanentSameAsPresent
            ? primaryComp.presentAddress
            : primaryComp.permanentAddress,
          complainantPermanentCity: primaryComp.isPermanentSameAsPresent
            ? primaryComp.presentCity
            : primaryComp.permanentCity,
          complainantPermanentDistrict: primaryComp.isPermanentSameAsPresent
            ? primaryComp.presentDistrict
            : primaryComp.permanentDistrict,
          complainantPermanentState: primaryComp.isPermanentSameAsPresent
            ? primaryComp.presentState
            : primaryComp.permanentState,
          complainantPermanentCountry: primaryComp.isPermanentSameAsPresent
            ? primaryComp.presentCountry
            : primaryComp.permanentCountry,
          isPermanentSameAsPresent: primaryComp.isPermanentSameAsPresent,
          additionalComplainants: otherComplainants.map((c) => ({
            ...c,
            age: c.age ? parseInt(c.age, 10) : undefined,
            nationality: c.nationalityChoice === "Indian" ? "Indian" : c.otherNationality,
            mobile: c.nationalityChoice === "Indian" ? c.mobile : `${c.countryCode} ${c.mobile}`.trim(),
          })) as any,
          // 4. Complaint Details
          intakeMode,
          complaintSubject: complaintSubject.trim(),
          subject: complaintSubject.trim(),
          complaintDescription,
          isFirRegistered,
          firNumber: isFirRegistered ? firNumber : undefined,
          firDate: isFirRegistered ? firDate : undefined,
          complaintAgeType,
          complaintClassification,
          complaintPurpose,
          directSendToFir: false,
          directSendToFirChoice: "NO",
          isAccusedKnown,
          accusedList: formattedAccusedList,
          accusedName: formattedAccusedList[0]?.name,
          accusedAddress: formattedAccusedList[0]?.address,
          linkedComplaintNumber: linkedComplaintNo || undefined,
          isCrossComplaint: isCrossCaseTagged || undefined,
          attachments: hydratedAttachments,
          documents: documentsToSave,
          processedDocuments: pendingProcessedRecords.filter(r => hydratedAttachments.some(a => a.id === r.documentId || a.name === r.rawDocument.fileName)),
        } as any,
        currentUser.name,
        effectiveStationName,
        currentUser.district,
        currentUser.pno
      );

      // Persist raw uploaded file bytes to PostgreSQL evidence store so preview/download
      // works across VM, other browsers, and other authorized officers (not just local IndexedDB).
      const serverEvidenceRecords = hydratedAttachments
        .filter((att) => att.dataUrl && att.dataUrl.length > 50)
        .map((att) => ({
          id: `ev_cmp_${complaint.id}_${att.id}`,
          fileId: att.id,
          caseId: complaint.id,
          caseNumber: complaint.complaintNumber,
          module: "COMPLAINTS",
          processingStatus: "COMPLETED",
          uploadedBy: currentUser.name,
          uploadedById: currentUser.id,
          createdAt: att.uploadedAt || new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          rawDocument: {
            fileName: att.name,
            originalFileName: (att as any).originalName || att.name,
            fileSize: typeof att.size === "number" ? att.size : 0,
            fileType: att.type || "application/octet-stream",
            dataUrl: att.dataUrl,
          },
        }));
      if (serverEvidenceRecords.length > 0) {
        await fetch("/api/evidence/store", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ records: serverEvidenceRecords }),
        }).catch((err) => {
          console.warn("Server evidence store sync failed:", err);
        });
      }

      // 2. Generate the verified registered complaint PDF document and save it in complaint.documents synchronously
      try {
        const previewHtml = generateComplaintIntakeHtml(activePreviewData, complaint.complaintNumber);
        const cleanNo = complaint.complaintNumber.replace(/[^a-zA-Z0-9_-]/g, "_");
        const docFileName = `Registered_Complaint_${cleanNo}.pdf`;
        const previewDataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(previewHtml)}`;
        const regDocRecordId = `proc_reg_${complaint.id}`;

        // Save into complaintAutoFillService so this registered complaint document is already processed and cached in DB
        const regDocProcessedRecord: ProcessedComplaintDocumentRecord = {
          id: regDocRecordId,
          documentId: `doc_reg_${complaint.id}`,
          relatedComplaintId: complaint.id,
          relatedComplaintNumber: complaint.complaintNumber,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          rawDocument: {
            fileName: docFileName,
            fileSize: previewHtml.length,
            fileType: "application/pdf",
            dataUrl: previewDataUrl,
            rawExtractedText: `${complaint.subject || ""}\n${complaint.complaintDescription || ""}\n${complaint.incidentDetails || ""}`,
            detectedLanguage: "bilingual",
          },
          processedData: {
            classifiedDocumentName: docFileName,
            verifiedDocumentTitle: "Official Registered Complaint Form (PDF)",
            typeLabel: "Official Registered Complaint Form (PDF)",
            category: "DOCUMENT",
            complainant: {
              name: primaryComp.name,
              relationType: primaryComp.relationType,
              relativeName: primaryComp.relativeName,
              gender: primaryComp.gender,
              age: primaryComp.age ? String(primaryComp.age) : undefined,
              mobile: primaryComp.mobile,
              presentAddress: primaryComp.presentAddress,
              city: primaryComp.presentCity,
              district: primaryComp.presentDistrict,
              state: primaryComp.presentState,
            },
            isAccusedKnown,
            accusedList: formattedAccusedList,
            incident: {
              place: incidentPlace,
              date: incidentDate,
              time: incidentTime,
              details: incidentDetails,
            },
            complaint: {
              subject: complaintSubject,
              description: complaintDescription,
            },
            analysis: {
              overviewSummary: complaintDescription,
              allegationsBrief: complaintDescription,
            },
          },
        };
        // Generated intake is derived from saved fields; it needs no AI reprocessing.

        await ComplaintService.addDocument(
          complaint.id,
          {
            fileName: docFileName,
            fileCategory: "REGISTERED COMPLAINT DOCKET",
            uploadedBy: currentUser.name,
            createdByUserId: currentUser.id || currentUser.pno,
            createdByRole: currentUser.role || "MHC_GD_INCHARGE",
            fileSize: `${(previewHtml.length / 1024).toFixed(1)} KB`,
            dataUrl: previewDataUrl,
            fileUrl: previewDataUrl,
            contentHtml: previewHtml,
            description: "Permanent Official Registered Complaint Docket (PDF Form) generated upon registration",
            isAutoFilled: true,
            isProcessed: true,
            processedRecordId: regDocRecordId,
            rawExtractedText: regDocProcessedRecord.rawDocument.rawExtractedText,
            detectedLanguage: "bilingual",
            isPermanentRegistrationDoc: true,
          } as any,
          currentUser as any
        );
      } catch (docErr) {
        console.error("Failed to auto-save registered complaint document:", docErr);
      }

      // Reset GD suggestion state for newly registered complaint (dispatched ONLY on button click)
      if (activeDraftId) {
        fetch(`/api/complaints/drafts?id=${encodeURIComponent(activeDraftId)}`, { method: "DELETE" }).catch(() => {});
        setActiveDraftId(null);
      }
      setGdSuggestionSent(false);
      setIsSendingGdSuggestion(false);
      setShowVerificationModal(false);

      if (canAssignEo && selectedEoId) {
        // If registered with an EO selected, immediately allocate to selected officer
        const eo = eoRoster.find((o) => o.id === selectedEoId);
        if (eo) {
          const assignRes = await ComplaintService.assignEnquiryOfficer(
            complaint.id,
            eo.id,
            eo.name,
            eo.rank,
            eo.pno,
            currentUser.name,
            assignedDirections || "Conduct preliminary spot verification & verify facts as per Section 173(3) BNSS.",
            targetDays || 14
          );
          setCreatedComplaint(assignRes.complaint);
          setShowReceiptModal(true);
        } else {
          setCreatedComplaint(complaint);
          setShowReceiptModal(true);
        }
      } else {
        // Registered without manual EO selection: backend auto-marks either to the
        // registering supervisory officer (no station selected) or to the selected
        // station's SHO / Incharge.
        setCreatedComplaint(complaint);
        setShowReceiptModal(true);
      }

      hasSuccessfullySubmittedRef.current = true;
      setIsFormSubmitted(true);
      isSubmittingRef.current = true;

      // A complaint was successfully registered: clear every draft/backup key so the
      // next visit to this page starts with a blank form instead of silently
      // pre-filling the citizen who was just submitted (data-leakage fix CMP-03).
      try {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(FORM_DRAFT_KEY);
          window.localStorage.removeItem(FORM_LAST_DRAFT_BACKUP_KEY);
          window.localStorage.removeItem(FORM_MANUAL_DRAFT_KEY);
          window.localStorage.removeItem(FORM_LAST_SUBMITTED_KEY);
        }
      } catch {}
      setHasStoredDraft(false);
      setDraftSavedAt(null);
      handleClearForm(true);
    } catch (err: any) {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      setValidationErrors({ submit: err.message || "Failed to register complaint." });
    } finally {
      if (!hasSuccessfullySubmittedRef.current) {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  // On-demand dispatcher: only sends suggestion to Roznamcha GD when user explicitly clicks "GD Auto-Suggestions (MHC Desk)"
  const handleSendToGdSuggestions = async () => {
    if (!createdComplaint) return;
    if (gdSuggestionSent) {
      router.push("/general-diary?tab=SUGGESTIONS_DRAFTS");
      return;
    }
    setIsSendingGdSuggestion(true);
    try {
      const timeStr = new Date().toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const primaryCompName = createdComplaint.complainantName || "नागरिक";
      const relationStr = createdComplaint.complainantFatherSpouse
        ? ` (${createdComplaint.complainantRelationType || ""} ${createdComplaint.complainantFatherSpouse})`
        : "";
      const mobileStr = createdComplaint.complainantMobile ? ` (मो: ${createdComplaint.complainantMobile})` : "";
      const addressStr = createdComplaint.incidentPlace || "इलाका थाना";
      const complaintTopic = createdComplaint.subject || createdComplaint.categoryDisplay || "दरख्वास्त शिकायत";
      const assignedInfo = createdComplaint.assignedEoName
        ? `तथा SHO महोदय के आदेशानुसार जांच अधिकारी ${createdComplaint.assignedEoName} (${createdComplaint.assignedEoRank || ""}) को BNSS 173(3) के तहत 14 दिन में प्रारंभिक जांच हेतु सौंपा गया।`
        : "तथा आगामी कानूनी कार्यवाही व SHO महोदय के अवलोकनार्थ प्रस्तुत किया गया।";

      const subjectStr = `प्राप्ति दरख्वास्त शिकायत - ${createdComplaint.complaintNumber} (${primaryCompName})`;
      const narrativeStr = `बवक्त हाजा (${timeStr}), मुसम्मी ${primaryCompName}${relationStr}${mobileStr} निवासी ${addressStr} द्वारा थाना में उपस्थित होकर लिखित दरख्वास्त पेश की गई, जिसका विषय '${complaintTopic}' है। दरख्वास्त को केंद्रीय शिकायत रजिस्टर में क्रमांक ${createdComplaint.complaintNumber} पर बा-कायदा दर्ज किया गया ${assignedInfo} रपट दर्ज रोजनामचा की गई।`;

      await GeneralDiaryService.generateSuggestionFromSystemEvent({
        eventType: "COMPLAINT_REGISTERED",
        subject: subjectStr,
        narrative: narrativeStr,
        officer: {
          name: createdComplaint.assignedEoName || currentUser.name || "Officer",
          rank: createdComplaint.assignedEoRank || currentUser.rankDisplay || "Sub-Inspector",
          beltNumber: (createdComplaint as any).assignedEoBeltNumber || (currentUser as any).beltNumber || "Station Staff",
          pno: createdComplaint.assignedEoPno || currentUser.pno || "00000000",
        },
        policeStation: effectiveStationName || "PS City Panipat",
        district: currentUser.district || "Panipat",
        relatedRecords: {
          complaintNumber: createdComplaint.complaintNumber,
          personName: primaryCompName,
          destinationLocation: createdComplaint.incidentPlace,
          purpose: complaintTopic,
        },
      });

      setGdSuggestionSent(true);
      router.push("/general-diary?tab=SUGGESTIONS_DRAFTS");
    } catch (gdSuggErr) {
      console.warn("Failed to generate GD auto suggestion for complaint registration:", gdSuggErr);
      alert("Failed to send suggestion to Roznamcha GD.");
    } finally {
      setIsSendingGdSuggestion(false);
    }
  };

  // Load saved draft when opened via /complaints/register?draftId=<id>
  useEffect(() => {
    const draftId = searchParams.get("draftId")?.trim();
    if (!draftId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/complaints/drafts?id=${encodeURIComponent(draftId)}`, { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (cancelled || !res.ok || !json?.success || !json?.draft?.data) return;
        const d = json.draft.data as Record<string, any>;
        setActiveDraftId(json.draft.id);
        if (Array.isArray(d.complainants) && d.complainants.length) setComplainants(d.complainants);
        if (typeof d.isAccusedKnown === "boolean") setIsAccusedKnown(d.isAccusedKnown);
        if (Array.isArray(d.accusedList) && d.accusedList.length) setAccusedList(d.accusedList);
        if (typeof d.incidentPlace === "string") setIncidentPlace(d.incidentPlace);
        if (typeof d.incidentLandmark === "string") setIncidentLandmark(d.incidentLandmark);
        if (typeof d.isDateTimeKnown === "boolean") setIsDateTimeKnown(d.isDateTimeKnown);
        if (typeof d.incidentDate === "string") setIncidentDate(d.incidentDate);
        if (typeof d.incidentTime === "string") setIncidentTime(d.incidentTime);
        if (typeof d.incidentDateTo === "string") setIncidentDateTo(d.incidentDateTo);
        if (typeof d.incidentTimeTo === "string") setIncidentTimeTo(d.incidentTimeTo);
        if (typeof d.typeOfIncident === "string") setTypeOfIncident(d.typeOfIncident);
        if (typeof d.incidentApproxPeriod === "string") setIncidentApproxPeriod(d.incidentApproxPeriod);
        if (typeof d.incidentCategory === "string") setIncidentCategory(d.incidentCategory);
        if (typeof d.incidentCategoryOther === "string") setIncidentCategoryOther(d.incidentCategoryOther);
        if (typeof d.incidentDetails === "string") setIncidentDetails(d.incidentDetails);
        if (typeof d.dateOfComplaint === "string") setDateOfComplaint(d.dateOfComplaint);
        if (typeof d.intakeMode === "string") setIntakeMode(d.intakeMode);
        if (typeof d.complaintSubject === "string") setComplaintSubject(d.complaintSubject);
        if (typeof d.complaintDescription === "string") setComplaintDescription(d.complaintDescription);
        if (typeof d.complaintRemarks === "string") setComplaintRemarks(d.complaintRemarks);
        if (typeof d.isFirRegistered === "boolean") setIsFirRegistered(d.isFirRegistered);
        if (typeof d.firNumber === "string") setFirNumber(d.firNumber);
        if (typeof d.firDate === "string") setFirDate(d.firDate);
        if (d.complaintAgeType === "FRESH" || d.complaintAgeType === "OLD") setComplaintAgeType(d.complaintAgeType);
        if (typeof d.complaintClassification === "string") setComplaintClassification(d.complaintClassification);
        if (typeof d.typeOfComplaint === "string") setTypeOfComplaint(d.typeOfComplaint);
        if (typeof d.typeOfComplainant === "string") setTypeOfComplainant(d.typeOfComplainant);
        if (typeof d.complaintPurpose === "string") setComplaintPurpose(d.complaintPurpose);
        if (typeof d.isTransferComplaint === "boolean") setIsTransferComplaint(d.isTransferComplaint);
        if (typeof d.transferOfficeType === "string") setTransferOfficeType(d.transferOfficeType);
        if (typeof d.transferDistrict === "string") setTransferDistrict(d.transferDistrict);
        if (typeof d.transferPoliceStation === "string") setTransferPoliceStation(d.transferPoliceStation);
        if (typeof d.transferReason === "string") setTransferReason(d.transferReason);
        if (typeof d.selectedEoId === "string") setSelectedEoId(d.selectedEoId);
        if (typeof d.shouldAssignEoNow === "boolean") setShouldAssignEoNow(d.shouldAssignEoNow);
      } catch {
        // Ignore transient draft load failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  // If registered, show official receipt & acknowledgement view
  if (createdComplaint) {
    return (
      <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in-50 p-4 sm:p-6">
        <Card className="border-emerald-300 shadow-lg">
          <CardContent className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-inner">
              <CheckCircle2 className="w-10 h-10" />
            </div>

            <div className="space-y-1">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                Official Police Intake Recorded
              </span>
              <h2 className="text-2xl font-black text-slate-900">
                Complaint Successfully Registered
              </h2>
              <p className="text-xs sm:text-sm text-slate-600">
                Formally entered in Central Register at {currentUser.stationName} (District: {currentUser.district})
              </p>
            </div>

            {/* Generated Complaint ID Badge */}
            <div className="p-4 bg-slate-900 text-white rounded-xl font-mono text-center space-y-1 max-w-md mx-auto shadow-md">
              <p className="text-[10px] text-amber-400 uppercase tracking-widest font-sans">
                Permanent Complaint Number
              </p>
              <p className="text-xl sm:text-2xl font-bold tracking-wider text-white">
                {createdComplaint.complaintNumber}
              </p>
            </div>


            {/* Summary Particulars */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-left text-xs space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500">Complainant:</span>
                  <p className="font-bold text-slate-900">
                    {createdComplaint.complainantName}
                    {createdComplaint.complainantFatherSpouse && (
                      <span className="text-slate-600 font-normal">
                        {" "}
                        ({[relativePrefix(createdComplaint.complainantRelationType, createdComplaint.complainantGender), createdComplaint.complainantFatherSpouse].filter(Boolean).join(" ")})
                      </span>
                    )}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Contact Number:</span>
                  <p className="font-bold text-slate-900 font-mono">+91 {createdComplaint.complainantMobile}</p>
                </div>
                <div>
                  <span className="text-slate-500">Incident Place:</span>
                  <p className="font-bold text-slate-900">{createdComplaint.incidentPlace}</p>
                </div>
                <div>
                  <span className="text-slate-500">Crime Class:</span>
                  <p className="font-bold text-slate-900">{createdComplaint.categoryDisplay}</p>
                </div>
              </div>
            </div>

            {/* Direct EO Allocation Confirmation Card */}
            {createdComplaint.assignedEoName && (
              <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl text-left text-xs space-y-2 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-emerald-950 font-bold">
                    <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Enquiry Officer Assigned: {createdComplaint.assignedEoName} ({createdComplaint.assignedEoRank})</span>
                  </div>
                  <span className="text-[10px] bg-emerald-200 text-emerald-900 font-bold px-2 py-0.5 rounded-full">
                    Target: {createdComplaint.targetResolutionDate}
                  </span>
                </div>
                <div className="text-[11px] text-emerald-900 space-y-0.5">
                  <p>
                    <strong>Officer UPC:</strong> {createdComplaint.assignedEoPno} • <strong>Status:</strong> ASSIGNED_TO_EO
                  </p>
                  {createdComplaint.assignedDirections && (
                    <p className="italic text-emerald-950 pt-1 border-t border-emerald-200/80">
                      &ldquo;{createdComplaint.assignedDirections}&rdquo;
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Direct Send to FIR Card */}
            {createdComplaint.directSendToFir && (
              <div className="p-4 bg-purple-50 border border-purple-300 rounded-xl text-left text-xs space-y-1.5 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-purple-950 font-bold">
                    <Scale className="w-4 h-4 text-purple-700 shrink-0" />
                    <span>Direct Send to FIR: Yes • Status: FIR Register</span>
                  </div>
                  <span className="text-[10px] bg-purple-200 text-purple-900 font-bold px-2 py-0.5 rounded-full">
                    FIR Register
                  </span>
                </div>
                <p className="text-[11px] text-purple-900">
                  यह शिकायत सीधे FIR दर्ज करने हेतु भेज दी गई है। EO असाइनमेंट की आवश्यकता नहीं है। SHO के Complaint Register में Action कॉलम में &ldquo;Register FIR&rdquo; बटन उपलब्ध रहेगा।
                </p>
              </div>
            )}

            {/* Unassigned EO SHO Desk Alert Card */}
            {!createdComplaint.assignedEoName && (
              <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-left text-xs space-y-1.5 animate-in fade-in-50">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-amber-950 font-bold">
                    <Shield className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Enquiry Officer Not Assigned (Pending SHO Queue)</span>
                  </div>
                  <span className="text-[10px] bg-amber-200 text-amber-900 font-bold px-2 py-0.5 rounded-full">
                    Awaiting SHO Allocation
                  </span>
                </div>
                <p className="text-[11px] text-amber-800">
                  यह शिकायत SHO की ID / Roster में भेज दी गई है। SHO Desk पर &ldquo;Assign EO&rdquo; बटन दबाते ही तुरंत अधिकृत पावती रसीद (Receipt of registered complaints) जनरेट हो जाएगी।
                </p>
              </div>
            )}

            {/* General Diary Auto-Suggestion Notice Card */}
            <div className={`p-4 rounded-xl text-left text-xs space-y-1.5 animate-in fade-in-50 border transition-all ${
              gdSuggestionSent
                ? "bg-emerald-50/80 border-emerald-300"
                : "bg-blue-50/80 border-blue-200"
            }`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-bold">
                  <BookOpen className={`w-4 h-4 shrink-0 ${gdSuggestionSent ? "text-emerald-700" : "text-blue-700"}`} />
                  <span className={gdSuggestionSent ? "text-emerald-950" : "text-blue-950"}>
                    {gdSuggestionSent
                      ? "General Diary (Roznamcha) Auto-Suggestion Sent"
                      : "General Diary (Roznamcha) Auto-Suggestion (Optional)"}
                  </span>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  gdSuggestionSent ? "bg-emerald-200 text-emerald-900" : "bg-blue-200 text-blue-900"
                }`}>
                  {gdSuggestionSent ? "Sent to MHC Desk" : "MHC Review Desk"}
                </span>
              </div>
              <p className={`text-[11px] leading-relaxed ${gdSuggestionSent ? "text-emerald-900" : "text-blue-900"}`}>
                {gdSuggestionSent
                  ? <>इस शिकायत का GD इंद्राज सुझाव Smart General Diary के <strong>&ldquo;Auto-Suggestions &amp; Drafts&rdquo;</strong> टैब में भेज दिया गया है। मुंशी (MHC) अपनी सुविधानुसार इसे <strong>Add to GD</strong> कर सकते हैं, <strong>Edit</strong> कर सकते हैं अथवा <strong>Delete</strong> कर सकते हैं।</>
                  : <>इस शिकायत का GD इंद्राज सुझाव Smart General Diary के <strong>&ldquo;Auto-Suggestions &amp; Drafts&rdquo;</strong> टैब में भेजने के लिए नीचे <strong>&ldquo;GD Auto-Suggestions (MHC Desk)&rdquo;</strong> बटन पर क्लिक करें। मुंशी (MHC) अपनी सुविधानुसार इसे <strong>Add to GD</strong> कर सकेंगे।</>}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
              <Link href={`/complaints/${createdComplaint.id}`}>
                <Button variant="primary" size="md" className="gap-2 bg-[#0b192c] hover:bg-slate-800 font-bold text-xs">
                  <ExternalLink className="w-4 h-4" />
                  View Complaint Profile
                </Button>
              </Link>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={handleSendToGdSuggestions}
                disabled={isSendingGdSuggestion}
                className={`gap-1.5 text-xs font-semibold cursor-pointer shadow-2xs transition-all ${
                  gdSuggestionSent
                    ? "border-emerald-400 text-emerald-900 bg-emerald-50 hover:bg-emerald-100"
                    : "border-blue-400 text-blue-900 bg-blue-50/70 hover:bg-blue-100 ring-1 ring-blue-300/50"
                }`}
                title="Click to generate and dispatch auto-suggestion to Roznamcha GD"
              >
                <BookOpen className={`w-4 h-4 ${gdSuggestionSent ? "text-emerald-700" : "text-blue-700"} ${isSendingGdSuggestion ? "animate-spin" : ""}`} />
                <span>
                  {isSendingGdSuggestion
                    ? "Sending to GD Desk..."
                    : gdSuggestionSent
                    ? "GD Suggestion Sent • Open MHC Desk"
                    : "GD Auto-Suggestions (MHC Desk)"}
                </span>
              </Button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="min-h-[44px] sm:min-h-0 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors shadow-2xs cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-200 shrink-0" />
                <span>{t("रसीद प्रिंट करें", "Print Receipt")}</span>
              </button>
              <Link href="/complaints">
                <Button variant="outline" size="md" className="text-xs">
                  Return to Complaints Register
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Complaint Receipt Modal */}
        <ComplaintReceiptModal
          complaint={createdComplaint}
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
        />
      </div>
    );
  }

  // Access Guard: Only MHC, SHO, and Superior officers can register complaints
  if (!canRegisterComplaint) {
    return (
      <div className="max-w-2xl mx-auto my-8 sm:my-12 p-5 sm:p-8 bg-white border border-slate-200 rounded-2xl shadow-sm text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200 shadow-inner">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-slate-900">{t("पहुँच प्रतिबंधित", "Access Restricted")}</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          {t(
            `शिकायत पंजीकरण केवल थाना MHC, SHO और पर्यवेक्षी अधिकारियों तक सीमित है। जांच अधिकारी (${currentUser?.name || ""}) के रूप में आपकी भूमिका आवंटित मामलों की जांच करना और जांच रिपोर्ट प्रस्तुत करना है।`,
            `Complaint registration is restricted to Station MHC, SHO, and Supervisory officers. As an Enquiry Officer (${currentUser?.name}), your role is to conduct enquiry and submit enquiry reports on assigned cases.`
          )}
        </p>
        <div className="pt-2">
          <Link href="/complaints">
            <Button variant="primary" className="min-h-[44px] bg-[#0b192c] hover:bg-slate-800 text-white cursor-pointer">
              {t("शिकायत रजिस्टर पर लौटें", "Return to Complaints Register")}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  // --- Server-backed Personal Drafts (PostgreSQL ImportedJsonDocument) ---
  const buildServerDraftData = () => ({
    complainants,
    isAccusedKnown,
    accusedList,
    incidentPlace,
    incidentLandmark,
    isDateTimeKnown,
    incidentDate,
    incidentTime,
    incidentDateTo,
    incidentTimeTo,
    typeOfIncident,
    incidentApproxPeriod,
    incidentCategory,
    incidentCategoryOther,
    incidentDetails,
    dateOfComplaint,
    intakeMode,
    complaintSubject,
    complaintDescription,
    complaintRemarks,
    isFirRegistered,
    firNumber,
    firDate,
    complaintAgeType,
    complaintClassification,
    typeOfComplaint,
    typeOfComplainant,
    complaintPurpose,
    isTransferComplaint,
    transferOfficeType,
    transferDistrict,
    transferPoliceStation,
    transferReason,
    selectedEoId,
    shouldAssignEoNow,
  });

  const hasMeaningfulDraftContent = () => {
    const primary = complainants[0];
    return Boolean(
      primary?.name?.trim() ||
        primary?.firstName?.trim() ||
        primary?.mobile?.trim() ||
        primary?.presentAddress?.trim() ||
        incidentPlace.trim() ||
        incidentDetails.trim() ||
        complaintSubject.trim() ||
        complaintDescription.trim() ||
        typeOfIncident.trim() ||
        transferReason.trim() ||
        (isAccusedKnown && accusedList.some((a) => a.name?.trim()))
    );
  };

  const saveDraftToServer = async (silent = false): Promise<string | null> => {
    setIsSavingDraft(true);
    try {
      const primary = complainants[0];
      const compName = (primary?.name || [primary?.firstName, primary?.middleName, primary?.lastName].filter(Boolean).join(" ")).trim();
      const res = await fetch("/api/complaints/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeDraftId || undefined,
          complainantName: compName,
          subject: complaintSubject.trim(),
          title: complaintSubject.trim() || compName || "Untitled Draft",
          data: buildServerDraftData(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success || !json?.draft?.id) {
        if (!silent) alert(json?.error || "Failed to save draft.");
        return null;
      }
      setActiveDraftId(json.draft.id);
      if (!silent) {
        setDraftNotice("Draft saved");
        setTimeout(() => setDraftNotice(null), 2500);
      }
      return json.draft.id;
    } catch {
      if (!silent) alert("Failed to save draft. Please try again.");
      return null;
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleBackWithAutoSave = async () => {
    if (!isFormSubmitted && hasMeaningfulDraftContent()) {
      await saveDraftToServer(true);
    }
    router.push("/complaints");
  };

  return (
    <div className="cms-complaint-form max-w-5xl mx-auto space-y-3 min-[1030px]:space-y-6 pb-0 sm:pb-12">
      {/* Top Header & Navigation */}
      <div className="sticky top-0 lg:top-12 z-30 bg-white/95 backdrop-blur-xs -mx-2 px-2 sm:-mx-6 sm:px-6 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleBackWithAutoSave}
              disabled={isSavingDraft}
              className="h-8 px-2.5 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 flex items-center gap-1 shadow-2xs transition-colors cursor-pointer shrink-0 disabled:opacity-60"
              title="Auto-save draft and return to Complaints Register"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t("वापस", "Back")}</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-black text-[#0b192c] dark:text-slate-100 leading-tight">{t("नागरिक शिकायत दर्ज करें", "Register Citizen Complaint")}</h1>
            </div>
          {/* Station auto-computed complaint number preview badge */}
          <div className="hidden sm:flex mt-0 flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-700 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-md flex items-center gap-1.5 font-mono shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="text-slate-500 font-sans font-semibold">{t("थाना रजिस्टर अगला क्रमांक:", "Station Register Next No:")}</span>
              <span className="text-slate-900 font-bold">{autoStationComplaintNo || t("लोड हो रहा है...", "Loading...")}</span>
              <span className="hidden text-[10px] text-slate-400 font-sans">({effectiveStationName || "PS City Panipat"})</span>
            </span>
          </div>
          </div>
        </div>

        {/* Top Clear & Save Draft Buttons */}
        <div className="flex items-center gap-2 shrink-0">
          {draftNotice && (
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-md">
              {draftNotice}
            </span>
          )}
          <button
            type="button"
            onClick={() => handleClearForm(false)}
            aria-label={t("फ़ॉर्म साफ़ करें", "Clear Form")}
            className="min-h-[44px] sm:min-h-0 max-[1029px]:min-h-0 max-[1029px]:h-8 max-[1029px]:w-8 max-[1029px]:p-0 max-[1029px]:justify-center px-2.5 sm:px-3 py-1 sm:py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-900 border border-rose-200 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center gap-1 sm:gap-1.5 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
            title="Reset and clear all form fields to blank"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span className="max-[1029px]:hidden">{t("फ़ॉर्म साफ़ करें", "Clear Form")}</span>
          </button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSavingDraft}
            onClick={() => saveDraftToServer(false)}
            className="text-xs font-semibold gap-1.5 border-blue-300 text-blue-800 bg-blue-50/70 hover:bg-blue-100 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSavingDraft ? "Saving..." : t("ड्राफ्ट सहेजें", "Save Draft")}</span>
          </Button>
        </div>
      </div>

      {/* Hidden File Input for Autofill Document (Accepts PDF, Images, Audio, Docs) */}
      <input
        ref={autofillFileInputRef}
        type="file"
        accept="image/*,application/pdf,audio/*,.docx,.xlsx,.xls,.txt"
        onChange={(e) => handleAutofillFileSelect(e.target.files)}
        className="hidden"
      />

      {/* Live Document Processing Progress Bar (Shown while uploading/analyzing) */}
      {isAutofilling && processingFileInfo && (
        <div className="p-3.5 bg-white border border-blue-200 rounded-xl space-y-2.5 shadow-2xs animate-in fade-in-50">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-6 h-6 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                {processingFileInfo.category === "image" ? (
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                ) : processingFileInfo.category === "audio" ? (
                  <Music className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <FileText className="w-3.5 h-3.5 text-blue-600" />
                )}
              </div>
              <span className="font-bold text-slate-800 truncate max-w-xs">{processingFileInfo.name}</span>
              <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                {processingFileInfo.typeLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 text-blue-700 font-bold shrink-0 font-mono">
              <RotateCcw className="w-3.5 h-3.5 animate-spin text-blue-600" />
              <span>{autofillProgress}%</span>
            </div>
          </div>

          <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200">
            <div
              className="bg-linear-to-r from-blue-600 to-indigo-600 h-full transition-all duration-300 rounded-full"
              style={{ width: `${autofillProgress}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span className="font-medium text-slate-700 flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-purple-600 shrink-0" />
              {autofillStepText}
            </span>
            <span>Gemini Autofill</span>
          </div>
        </div>
      )}

      {/* Autofill Success Alert & Extracted Fields Highlights */}
      {autofillSuccessNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2.5 text-xs text-emerald-950 animate-in fade-in-50">
          <div className="flex items-start justify-between gap-2 border-b border-emerald-200/60 pb-2">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <div>
                <h4 className="font-bold text-emerald-900 text-xs sm:text-sm">
                  Document Processed &amp; Form Fields Populated
                </h4>
                <p className="text-[11px] text-emerald-700">
                  Successfully processed <strong>{autofillSuccessNotice.fileName}</strong> ({autofillSuccessNotice.typeLabel}). All fields have been filled into the form below and are <strong>100% editable</strong>.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {autofillSuccessNotice.dataUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewModalFile({
                      name: autofillSuccessNotice.fileName,
                      category: autofillSuccessNotice.category,
                      dataUrl: autofillSuccessNotice.dataUrl,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-semibold transition-colors shadow-2xs"
                  title="Instant preview uploaded document"
                >
                  <Eye className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Preview Document</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutofillSuccessNotice(null)}
                className="p-1 text-emerald-700 hover:text-emerald-900 hover:bg-emerald-100 rounded-md transition-colors"
                title="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {autofillSuccessNotice.identityNeedsReview && <p role="status" className="text-sm text-amber-800">The handwritten complainant name could not be confirmed. Check the signed name line in the original attachment and enter it manually.</p>}
          {autofillSuccessNotice.transcriptOmitted && <p role="status" className="text-sm text-amber-800">Fields extracted. The full complaint text could not be recovered. Open the original attachment to review and enter the incident details.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 pt-0.5 text-[11px]">
            <div className="p-2 bg-white/80 rounded-lg border border-emerald-200/80 space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Complainant</span>
              <p className="font-bold text-slate-900 truncate">{autofillSuccessNotice.complainantName}</p>
              <p className="text-[10px] text-slate-500 truncate">{autofillSuccessNotice.complainantRelative} • {autofillSuccessNotice.complainantMobile}</p>
            </div>

            <div className="p-2 bg-white/80 rounded-lg border border-emerald-200/80 space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Accused / Suspect</span>
              <p className="font-bold text-slate-900 truncate">{autofillSuccessNotice.accusedInfo.split("(")[0]}</p>
              <p className="text-[10px] text-slate-500 truncate">Particulars recorded</p>
            </div>

            <div className="p-2 bg-white/80 rounded-lg border border-emerald-200/80 space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Incident Location</span>
              <p className="font-bold text-slate-900 truncate">{autofillSuccessNotice.incidentPlace}</p>
              <p className="text-[10px] text-slate-500 truncate">{autofillSuccessNotice.categoryName}</p>
            </div>

            <div className="p-2 bg-white/80 rounded-lg border border-emerald-200/80 space-y-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Evidence Docket</span>
              <p className="font-bold text-slate-900 truncate">Original File Sealed</p>
              <p className="text-[10px] text-slate-500 truncate">Saved in Section 3(e)</p>
            </div>
          </div>

          <div className="p-2 bg-emerald-100/60 rounded-lg text-[11px] text-emerald-900 flex items-center justify-between">
            <span>
              <strong>Subject:</strong> {autofillSuccessNotice.subject}
            </span>
            <span className="font-semibold text-emerald-800 text-[10px] uppercase bg-white px-2 py-0.5 rounded border border-emerald-200 shrink-0 ml-2">
              Ready to Review &amp; Edit
            </span>
          </div>
        </div>
      )}

      {/* Draft Notification Toast */}
      {draftToast && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 rounded-xl text-xs text-emerald-950 flex items-center justify-between gap-2 shadow-xs animate-in fade-in-50">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{draftToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setDraftToast(null)}
            className="text-emerald-700 hover:text-emerald-950 p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}


      <Card className="border-0 shadow-none bg-transparent">
        <CardContent className="p-0">
          <form
            onSubmit={handleInitiateRegister}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.target as HTMLElement)?.tagName === "INPUT") {
                const inputType = (e.target as HTMLInputElement).type;
                if (inputType !== "submit" && inputType !== "button") {
                  e.preventDefault();
                }
              }
            }}
            className="space-y-5 sm:space-y-8"
          >

            {/* =========================================================================
                1. COMPLAINANT DETAILS
               ========================================================================= */}
            <div id="sec-complainant" className="space-y-3 sm:space-y-4 p-3 sm:p-5 bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xs">
              <div className="border-b border-slate-200 dark:border-slate-700 pb-2.5 sm:pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2">
                    <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>{t("1. शिकायतकर्ता का विवरण", "1. Complainant Details")}</span>
                  </h2>
                </div>
                <div className="grid grid-cols-2 sm:flex sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => autofillFileInputRef.current?.click()}
                    disabled={isAutofilling}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingAutofill(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingAutofill(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setIsDraggingAutofill(false);
                      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                        handleAutofillFileSelect(e.dataTransfer.files);
                      }
                    }}
                    className={`min-h-[44px] sm:min-h-0 px-2 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 shadow-2xs transition-all cursor-pointer min-w-0 whitespace-nowrap ${
                      isDraggingAutofill
                        ? "bg-amber-500 text-slate-900 scale-105 ring-2 ring-amber-300"
                        : "bg-[#0b192c] hover:bg-slate-900 text-white"
                    }`}
                    title="Click or Drag & Drop handwritten photo, scanned PDF, document, or audio to autofill all fields"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">
                      {isAutofilling ? (
                        t("प्रोसेस हो रहा है...", "Processing...")
                      ) : isDraggingAutofill ? (
                        t("फ़ाइल छोड़ें", "Drop File")
                      ) : (
                        <>
                          <span className="sm:hidden">{t("अपलोड व ऑटोफिल", "Upload & Autofill")}</span>
                          <span className="hidden sm:inline">{t("अपलोड करें व फ़ॉर्म ऑटोफिल करें", "Upload & Autofill Form")}</span>
                        </>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAddComplainant}
                    className="min-h-[44px] sm:min-h-0 px-2 sm:px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 sm:gap-1.5 transition-colors shadow-2xs min-w-0 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      <span className="sm:hidden">{t("शिकायतकर्ता जोड़ें", "Add Complainant")}</span>
                      <span className="hidden sm:inline">{t("एक और शिकायतकर्ता जोड़ें", "Add Another Complainant")}</span>
                    </span>
                  </button>
                </div>
              </div>

              {complainants.map((comp, idx) => (
                <div
                  key={comp.id}
                  className={`space-y-4 transition-colors ${
                    complainants.length > 1
                      ? "p-3 sm:p-4 bg-slate-50/60 border border-slate-200 rounded-lg"
                      : "p-0 border-0 bg-transparent shadow-none"
                  }`}
                >
                  {complainants.length > 1 && (
                    <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                          {t(`शिकायतकर्ता #${idx + 1} विवरण`, `Complainant #${idx + 1} Particulars`)}
                        </h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveComplainant(idx)}
                        className="min-h-[44px] sm:min-h-0 text-red-600 hover:text-red-800 text-xs font-semibold flex items-center gap-1 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t("शिकायतकर्ता हटाएं", "Remove Complainant")}</span>
                      </button>
                    </div>
                  )}

                  {/* (a) Personal Information (CCTNS-aligned, single tab) */}
                  <div className="space-y-3">
                    {/* Row 1: UID | First Name * | Middle Name | Last Name */}
                    <div className="flex flex-wrap items-end gap-3.5">
                      {/* UID */}
                      <div className="w-[120px] shrink-0">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            UID
                          </label>
                        </div>
                        <input
                          type="text"
                          value={comp.uid || ""}
                          onChange={(e) => handleComplainantChange(idx, "uid", e.target.value)}
                          placeholder="UID"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* First Name * */}
                      <div className="flex-1 min-w-[160px]">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            First Name <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              handleComplainantChange(idx, "firstName", val);
                              if (idx === 0) markFieldAsEdited("complainantName");
                            }}
                            currentValue={comp.firstName ?? comp.name}
                            fieldLabel="First Name"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={comp.firstName ?? (comp.middleName || comp.lastName ? "" : comp.name)}
                          onChange={(e) => {
                            handleComplainantChange(idx, "firstName", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantName");
                          }}
                          placeholder="e.g. Rameshwar"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all font-medium ${
                            validationErrors[`comp_${idx}_name`]
                              ? "border-red-500 bg-red-50"
                              : isAutofilled("complainantName") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                        {validationErrors[`comp_${idx}_name`] && (
                          <p className="text-[11px] text-red-600 mt-0.5">{validationErrors[`comp_${idx}_name`]}</p>
                        )}
                      </div>

                      {/* Middle Name */}
                      <div className="flex-1 min-w-[160px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Middle Name
                          </label>
                        </div>
                        <input
                          type="text"
                          value={comp.middleName || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "middleName", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantName");
                          }}
                          placeholder="Middle Name (Optional)"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* Last Name */}
                      <div className="flex-1 min-w-[160px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Last Name
                          </label>
                        </div>
                        <input
                          type="text"
                          value={comp.lastName || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "lastName", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantName");
                          }}
                          placeholder="e.g. Dass (Optional)"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                    </div>

                    {/* Row 2: Relation Type | Relative Name | Source of Complaint * | Type of Accused * */}
                    <div className="flex flex-wrap items-end gap-3.5">
                      {/* Relation Type */}
                      <div className="w-[120px] shrink-0">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Relation Type
                          </label>
                        </div>
                        <select
                          value={comp.relationType || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "relationType", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantRelationType");
                          }}
                          className={`w-full h-10 px-2 py-2 text-xs sm:text-sm border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold transition-all ${
                            isAutofilled("complainantRelationType") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border-slate-300 text-slate-800"
                          }`}
                        >
                          <option value="">Select</option>
                          <option value="Father">Father</option>
                          <option value="Guardian">Guardian</option>
                          <option value="Husband">Husband</option>
                          <option value="Mother">Mother</option>
                          <option value="Wife">Wife</option>
                        </select>
                      </div>

                      {/* Relative Name (widened) */}
                      <div className="flex-1 min-w-[240px]">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-slate-700 leading-none truncate">
                            Relative Name {comp.relationType ? `(${comp.relationType})` : ""}
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              handleComplainantChange(idx, "relativeName", val);
                              if (idx === 0) markFieldAsEdited("complainantRelativeName");
                            }}
                            currentValue={comp.relativeName || ""}
                            fieldLabel="Relative Name"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={comp.relativeName || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "relativeName", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantRelativeName");
                          }}
                          placeholder="Relative Name"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            isAutofilled("complainantRelativeName") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                      </div>

                      {/* Gender * */}
                      <div className="w-[130px] shrink-0">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-red-600 leading-none">
                            Gender <span className="text-red-600">*</span>
                          </label>
                        </div>
                        <select
                          value={comp.gender || ""}
                          onChange={(e: any) => {
                            handleComplainantChange(idx, "gender", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantGender");
                          }}
                          className={`w-full h-10 px-2 py-2 text-xs sm:text-sm border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold transition-all ${
                            isAutofilled("complainantGender") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border-slate-300 text-slate-800"
                          }`}
                        >
                          <option value="">Select</option>
                          <option value="UNKNOWN">Unknown</option>
                          <option value="MALE">Male</option>
                          <option value="FEMALE">Female</option>
                          <option value="TRANSGENDER">Transgender</option>
                        </select>
                      </div>

                      {/* Alias */}
                      <div className="flex-1 min-w-[160px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Alias
                          </label>
                        </div>
                        <input
                          type="text"
                          value={comp.alias || ""}
                          onChange={(e) => handleComplainantChange(idx, "alias", e.target.value)}
                          placeholder="Alias"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                    </div>

                    {/* Row 3: Source of Complaint * | Type of Accused * */}
                    <div className="flex flex-wrap items-end gap-3.5">
                      {/* Source of Complaint * */}
                      <div className="flex-1 min-w-[220px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-red-600 leading-none">
                            Source of Complaint <span className="text-red-600">*</span>
                          </label>
                        </div>
                        <select
                          value={comp.sourceOfComplaint || ""}
                          onChange={(e) => handleComplainantChange(idx, "sourceOfComplaint", e.target.value)}
                          className={`w-full h-10 px-2.5 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold text-slate-800 ${
                            validationErrors[`comp_${idx}_sourceOfComplaint`]
                              ? "border-red-500 bg-red-50"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        >
                          <option value="">Select</option>
                          <option value="ACS (H)">ACS (H)</option>
                          <option value="ADGP (HR&Lit)">ADGP (HR&amp;Lit)</option>
                          <option value="ADGP L&O">ADGP L&amp;O</option>
                          <option value="Anonymos/Informer/Tip/Source Report">Anonymos/Informer/Tip/Source Report</option>
                          <option value="AWBI">AWBI</option>
                          <option value="CBI">CBI</option>
                          <option value="Chief Seceretary (H)">Chief Seceretary (H)</option>
                          <option value="CID (H)">CID (H)</option>
                          <option value="Citizen Service Center">Citizen Service Center</option>
                          <option value="Citizen/General Public">Citizen/General Public</option>
                          <option value="CM Office">CM Office</option>
                          <option value="CM WINDOW">CM WINDOW</option>
                          <option value="PM WINDOW">PM WINDOW</option>
                          <option value="Court">Court</option>
                          <option value="CPs">CPs</option>
                          <option value="CVO (P) Haryana">CVO (P) Haryana</option>
                          <option value="DC Office">DC Office</option>
                          <option value="DCPs">DCPs</option>
                          <option value="DGP Office">DGP Office</option>
                          <option value="Haryana Gau Seva Ayog">Haryana Gau Seva Ayog</option>
                          <option value="Haryana Human Right Commission">Haryana Human Right Commission</option>
                          <option value="Haryana Minority Commission">Haryana Minority Commission</option>
                          <option value="Haryana SC/ST Commission">Haryana SC/ST Commission</option>
                          <option value="Haryana SCPCR">Haryana SCPCR</option>
                          <option value="Haryana Women Commission">Haryana Women Commission</option>
                          <option value="HSEnB">HSEnB</option>
                          <option value="HSNCB (H)">HSNCB (H)</option>
                          <option value="IB">IB</option>
                          <option value="IGP L&O">IGP L&amp;O</option>
                          <option value="JAN SAMVAAD">JAN SAMVAAD</option>
                          <option value="LOKAYUKTA (H)">LOKAYUKTA (H)</option>
                          <option value="MEA (GOI)">MEA (GOI)</option>
                          <option value="MHA (GOI)">MHA (GOI)</option>
                          <option value="Ministers-Speaker (Center/State)">Ministers-Speaker (Center/State)</option>
                          <option value="MP/MLA">MP/MLA</option>
                          <option value="National Human Rights Commission">National Human Rights Commission</option>
                          <option value="National Minority Commission">National Minority Commission</option>
                          <option value="National SC / ST Commission">National SC / ST Commission</option>
                          <option value="National Women Commission">National Women Commission</option>
                          <option value="NCPCR">NCPCR</option>
                          <option value="NCSK">NCSK</option>
                          <option value="NIA">NIA</option>
                          <option value="Office of Army and Paramilitary">Office of Army and Paramilitary</option>
                          <option value="Other Govt. Offices">Other Govt. Offices</option>
                          <option value="Other State DGP">Other State DGP</option>
                          <option value="Police Control Room">Police Control Room</option>
                          <option value="President Office">President Office</option>
                          <option value="Prime minister office">Prime minister office</option>
                          <option value="PRISON (H)">PRISON (H)</option>
                          <option value="Range Office - ADGP/IGP">Range Office - ADGP/IGP</option>
                          <option value="Samadhan Parakoshth">Samadhan Parakoshth</option>
                          <option value="SCB (H)">SCB (H)</option>
                          <option value="SMGT">SMGT</option>
                          <option value="SP Office">SP Office</option>
                          <option value="SP/L&O">SP/L&amp;O</option>
                          <option value="SP/WS">SP/WS</option>
                          <option value="SPCA">SPCA</option>
                          <option value="Suo-Moto (Newspaper/Social Media/Internet etc)">Suo-Moto (Newspaper/Social Media/Internet etc)</option>
                          <option value="SV&ACB (H)">SV&amp;ACB (H)</option>
                          <option value="Other Police Stations">Other Police Stations</option>
                          <option value="Others">Others</option>
                        </select>
                      </div>

                      {/* Type of Accused * */}
                      <div className="flex-1 min-w-[220px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-red-600 leading-none">
                            Type of Accused <span className="text-red-600">*</span>
                          </label>
                        </div>
                        <select
                          value={comp.typeOfAccused || ""}
                          onChange={(e) => handleComplainantChange(idx, "typeOfAccused", e.target.value)}
                          className={`w-full h-10 px-2.5 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold text-slate-800 ${
                            validationErrors[`comp_${idx}_typeOfAccused`]
                              ? "border-red-500 bg-red-50"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        >
                          <option value="">Select</option>
                          <option value="Against Army and Paramilitary force">Against Army and Paramilitary force</option>
                          <option value="Against Foreigner's">Against Foreigner&apos;s</option>
                          <option value="Against Organization / Department">Against Organization / Department</option>
                          <option value="Against Police Officer">Against Police Officer</option>
                          <option value="Against Private Person">Against Private Person</option>
                          <option value="Against Public Servant (Civil)">Against Public Servant (Civil)</option>
                          <option value="Against Unknown Persons">Against Unknown Persons</option>
                        </select>
                      </div>

                    </div>

                    {/* Row 4: Mobile No. * | Landline No. | Email ID */}
                    <div className="flex flex-wrap items-end gap-3.5">
                      {/* Mobile No. * */}
                      <div className="w-[180px] shrink-0">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none truncate">
                            Mobile No. {comp.nationalityChoice === "Indian" ? "" : "(Phone)"} <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              const cleanNum = val.replace(/\D/g, "");
                              handleComplainantChange(idx, "mobile", cleanNum || val);
                              if (idx === 0) markFieldAsEdited("complainantMobile");
                            }}
                            currentValue={comp.mobile}
                            fieldLabel="Mobile Number"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <div className="w-full flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={5}
                            value={comp.countryCode || "+91"}
                            onChange={(e) => handleComplainantChange(idx, "countryCode", e.target.value)}
                            placeholder="+91"
                            className="w-12 shrink-0 h-10 px-1.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-center focus:ring-2 focus:ring-[#0b192c]"
                            title="Country Code"
                          />
                          <input
                            type="tel"
                            maxLength={comp.nationalityChoice === "Indian" && (comp.countryCode || "+91") === "+91" ? 10 : 15}
                            value={comp.mobile}
                            onChange={(e) => {
                              handleComplainantChange(idx, "mobile", e.target.value);
                              if (idx === 0) markFieldAsEdited("complainantMobile");
                            }}
                            placeholder={comp.nationalityChoice === "Indian" ? "9812000000" : "Phone Number"}
                            className={`w-full min-w-0 h-10 px-2.5 py-2 text-xs rounded-lg font-mono tracking-wider focus:ring-2 focus:ring-[#0b192c] transition-all ${
                              validationErrors[`comp_${idx}_mobile`]
                                ? "border-red-500 bg-red-50"
                                : isAutofilled("complainantMobile") && idx === 0
                                ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                                : "bg-slate-50 border border-slate-300"
                            }`}
                          />
                        </div>
                        {validationErrors[`comp_${idx}_mobile`] && (
                          <p className="text-[11px] text-red-600 mt-0.5">{validationErrors[`comp_${idx}_mobile`]}</p>
                        )}
                      </div>

                      {/* Landline No. */}
                      <div className="shrink-0">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Landline No.
                          </label>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={5}
                            value={comp.landlineCountryCode ?? "+91"}
                            onChange={(e) => handleComplainantChange(idx, "landlineCountryCode", e.target.value)}
                            placeholder="+91"
                            className="w-12 shrink-0 h-10 px-1.5 py-2 text-xs bg-slate-50 border border-slate-300 rounded-lg font-mono font-bold text-center focus:ring-2 focus:ring-[#0b192c]"
                            title="Country Code"
                          />
                          <input
                            type="tel"
                            maxLength={5}
                            value={comp.landlineStd || ""}
                            onChange={(e) => handleComplainantChange(idx, "landlineStd", e.target.value.replace(/\D/g, ""))}
                            placeholder="STD"
                            className="w-16 h-10 px-2 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono text-center focus:ring-2 focus:ring-[#0b192c] shrink-0"
                          />
                          <input
                            type="tel"
                            maxLength={10}
                            value={comp.landlineNumber || ""}
                            onChange={(e) => handleComplainantChange(idx, "landlineNumber", e.target.value.replace(/\D/g, ""))}
                            placeholder="Number"
                            className="w-32 h-10 px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono focus:ring-2 focus:ring-[#0b192c]"
                          />
                        </div>
                      </div>

                      {/* Email ID */}
                      <div className="flex-1 min-w-[180px]">
                        <div className="flex items-center h-5 mb-1">
                          <label className="block text-xs font-semibold text-slate-700 leading-none">
                            Email ID
                          </label>
                        </div>
                        <input
                          type="email"
                          value={comp.email || ""}
                          onChange={(e) => handleComplainantChange(idx, "email", e.target.value)}
                          placeholder="name@example.com"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>
                    </div>

                    {/* Age Panel (CCTNS-aligned, all optional) */}
                    <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                          Age Panel
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            handleComplainantChange(idx, "dateOfBirth", "");
                            handleComplainantChange(idx, "yearOfBirth", "");
                            handleComplainantChange(idx, "age", "");
                            handleComplainantChange(idx, "ageMonths", "");
                            handleComplainantChange(idx, "ageRangeFrom", "");
                            handleComplainantChange(idx, "ageRangeTo", "");
                          }}
                          className="text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="w-40">
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                            Date of Birth
                          </label>
                          <DatePickerDDMMYYYY
                            placeholder="DD/MM/YYYY" value={comp.dateOfBirth || ""}
                            onChange={(e) => handleComplainantChange(idx, "dateOfBirth", e.target.value)}
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                          />
                        </div>
                        <div className="w-20">
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none whitespace-nowrap">
                            Year of birth
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={comp.yearOfBirth || ""}
                            onChange={(e) => handleComplainantChange(idx, "yearOfBirth", e.target.value.replace(/\D/g, "").slice(0, 4))}
                            placeholder="YYYY"
                            className="w-full h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-center font-mono focus:ring-2 focus:ring-[#0b192c]"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none whitespace-nowrap">
                            Age (Year / Month)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              max="120"
                              value={comp.age || ""}
                              onKeyDown={(e) => {
                                if (["-", "+", "e", "E", "."].includes(e.key)) e.preventDefault();
                              }}
                              onChange={(e) => {
                                const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 3);
                                handleComplainantChange(idx, "age", digitsOnly);
                                if (idx === 0) markFieldAsEdited("complainantAge");
                              }}
                              placeholder="Yr"
                              className={`w-16 h-9 px-2 text-xs border rounded-lg text-center focus:ring-2 focus:ring-[#0b192c] ${
                                validationErrors[`comp_${idx}_age`]
                                  ? "border-red-500 bg-red-50"
                                  : isAutofilled("complainantAge") && idx === 0
                                  ? "!border-emerald-500 !bg-emerald-50/60"
                                  : "bg-white border-slate-300"
                              }`}
                            />
                            <span className="text-slate-400 text-xs">/</span>
                            <input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              max="11"
                              value={comp.ageMonths || ""}
                              onChange={(e) => handleComplainantChange(idx, "ageMonths", e.target.value.replace(/\D/g, "").slice(0, 2))}
                              placeholder="Mo"
                              className="w-16 h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-center focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>
                          {validationErrors[`comp_${idx}_age`] && (
                            <p className="text-[11px] text-red-600 mt-0.5">{validationErrors[`comp_${idx}_age`]}</p>
                          )}
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none whitespace-nowrap">
                            Age Range (From - To)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min="0"
                              max="120"
                              value={comp.ageRangeFrom || ""}
                              onChange={(e) => handleComplainantChange(idx, "ageRangeFrom", e.target.value.replace(/\D/g, "").slice(0, 3))}
                              placeholder="From"
                              className="w-16 h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-center focus:ring-2 focus:ring-[#0b192c]"
                            />
                            <span className="text-slate-400 text-xs">-</span>
                            <input
                              type="number"
                              min="0"
                              max="120"
                              value={comp.ageRangeTo || ""}
                              onChange={(e) => handleComplainantChange(idx, "ageRangeTo", e.target.value.replace(/\D/g, "").slice(0, 3))}
                              placeholder="To"
                              className="w-16 h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg text-center focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* (b) Address (Present & Permanent) + Complainant Identification — same single tab */}
                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <h5 className="text-sm sm:text-[15px] font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-blue-600" />
                      <span>Present Address</span>
                    </h5>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                      {/* House No. */}
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          House No.
                        </label>
                        <input
                          type="text"
                          value={comp.houseNo || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "houseNo", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentAddress");
                          }}
                          placeholder="e.g. H.No. 89"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* Street Name */}
                      <div className="sm:col-span-4">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          Street Name
                        </label>
                        <input
                          type="text"
                          value={comp.streetName || ""}
                          onChange={(e) => {
                            handleComplainantChange(idx, "streetName", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentAddress");
                          }}
                          placeholder="e.g. Gali No. 4"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* Colony/Locality/Area */}
                      <div className="sm:col-span-5">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          Colony/Locality/Area
                        </label>
                        <input
                          type="text"
                          value={comp.colonyLocalityArea ?? (comp.houseNo || comp.streetName ? "" : comp.presentAddress)}
                          onChange={(e) => {
                            handleComplainantChange(idx, "colonyLocalityArea", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentAddress");
                          }}
                          placeholder="e.g. Mohan Nagar"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            isAutofilled("complainantPresentAddress") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                      </div>

                      {/* Village/Town/City * */}
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            Village/Town/City <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              handleComplainantChange(idx, "presentCity", val);
                              if (idx === 0) markFieldAsEdited("complainantPresentCity");
                            }}
                            currentValue={comp.presentCity}
                            fieldLabel="Village/Town/City"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={comp.presentCity}
                          onChange={(e) => {
                            handleComplainantChange(idx, "presentCity", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentCity");
                          }}
                          placeholder="e.g. Panipat"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            validationErrors[`comp_${idx}_presentCity`]
                              ? "border-red-500 bg-red-50"
                              : isAutofilled("complainantPresentCity") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                        {validationErrors[`comp_${idx}_presentCity`] && (
                          <p className="text-[11px] text-red-600 mt-0.5">
                            {validationErrors[`comp_${idx}_presentCity`]}
                          </p>
                        )}
                      </div>

                      {/* Tehsil / Block / Mandal */}
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          Tehsil / Block / Mandal
                        </label>
                        <input
                          type="text"
                          value={comp.tehsilBlockMandal || ""}
                          onChange={(e) => handleComplainantChange(idx, "tehsilBlockMandal", e.target.value)}
                          placeholder="Optional"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* Police Station */}
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          Police Station
                        </label>
                        <input
                          type="text"
                          value={comp.presentPoliceStation || ""}
                          onChange={(e) => handleComplainantChange(idx, "presentPoliceStation", e.target.value)}
                          placeholder="Optional"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* Pincode */}
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                          Pincode
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={comp.presentPincode || ""}
                          onChange={(e) => handleComplainantChange(idx, "presentPincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                          placeholder="132103"
                          className="w-28 h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg font-mono text-center focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>

                      {/* District */}
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            District <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              handleComplainantChange(idx, "presentDistrict", val);
                              if (idx === 0) markFieldAsEdited("complainantPresentDistrict");
                            }}
                            currentValue={comp.presentDistrict}
                            fieldLabel="District"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={comp.presentDistrict}
                          onChange={(e) => {
                            handleComplainantChange(idx, "presentDistrict", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentDistrict");
                          }}
                          placeholder="e.g. Panipat"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            validationErrors[`comp_${idx}_presentDistrict`]
                              ? "border-red-500 bg-red-50"
                              : isAutofilled("complainantPresentDistrict") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                        {validationErrors[`comp_${idx}_presentDistrict`] && (
                          <p className="text-[11px] text-red-600 mt-0.5">
                            {validationErrors[`comp_${idx}_presentDistrict`]}
                          </p>
                        )}
                      </div>

                      {/* State */}
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            State <span className="text-red-600">*</span>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              handleComplainantChange(idx, "presentState", val);
                              if (idx === 0) markFieldAsEdited("complainantPresentState");
                            }}
                            currentValue={comp.presentState}
                            fieldLabel="State"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={comp.presentState}
                          onChange={(e) => {
                            handleComplainantChange(idx, "presentState", e.target.value);
                            if (idx === 0) markFieldAsEdited("complainantPresentState");
                          }}
                          placeholder="e.g. Haryana"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            validationErrors[`comp_${idx}_presentState`]
                              ? "border-red-500 bg-red-50"
                              : isAutofilled("complainantPresentState") && idx === 0
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-slate-50 border border-slate-300"
                          }`}
                        />
                        {validationErrors[`comp_${idx}_presentState`] && (
                          <p className="text-[11px] text-red-600 mt-0.5">
                            {validationErrors[`comp_${idx}_presentState`]}
                          </p>
                        )}
                      </div>

                      {/* Country Dropdown (CCTNS Country list) */}
                      <div className="sm:col-span-3">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="block text-xs font-semibold text-red-600 leading-none">
                            Country <span className="text-red-600">*</span>
                          </label>
                        </div>
                        <select
                          value={(comp.presentCountry || "INDIA").toUpperCase() === "INDIA" ? "INDIA" : comp.presentCountry.toUpperCase()}
                          onChange={(e) => {
                            const selectedCountry = e.target.value;
                            const isIndia = selectedCountry.toUpperCase() === "INDIA";
                            handleComplainantChange(idx, "countryChoice", isIndia ? "India" : "Other");
                            handleComplainantChange(idx, "otherCountry", isIndia ? "" : selectedCountry);
                            handleComplainantChange(idx, "presentCountry", selectedCountry);
                          }}
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold text-slate-800"
                        >
                          <option value="">Select</option>
                          {COUNTRY_OF_ORIGIN_OPTIONS.map((country) => (
                            <option key={country} value={country}>
                              {country}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Complainant Identification (CCTNS-aligned, same single tab) */}
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <h5 className="text-sm sm:text-[15px] font-bold text-slate-900">
                        Complainant Identification
                      </h5>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                        <div className="sm:col-span-3">
                          <label className="block text-xs font-semibold text-red-600 mb-1 leading-none">
                            Country of Nationality <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={
                              comp.nationalityChoice === "Indian" || !comp.nationality || comp.nationality.toUpperCase() === "INDIAN" || comp.nationality.toUpperCase() === "INDIA"
                                ? "INDIA"
                                : comp.nationality.toUpperCase()
                            }
                            onChange={(e) => {
                              const selectedCountry = e.target.value;
                              const isIndia = selectedCountry.toUpperCase() === "INDIA";
                              handleComplainantChange(idx, "nationalityChoice", isIndia ? "Indian" : "Other");
                              handleComplainantChange(idx, "otherNationality", isIndia ? "" : selectedCountry);
                              handleComplainantChange(idx, "nationality", isIndia ? "Indian" : selectedCountry);
                            }}
                            className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold text-slate-800"
                          >
                            <option value="">Select</option>
                            {COUNTRY_OF_ORIGIN_OPTIONS.map((country) => (
                              <option key={country} value={country}>
                                {country}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                            Identification Type
                          </label>
                          <select
                            value={comp.pendingIdType || ""}
                            onChange={(e) => handleComplainantChange(idx, "pendingIdType", e.target.value)}
                            className="w-full h-10 px-2.5 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                          >
                            <option value="">Select</option>
                            <option value="Aadhar Card">Aadhar Card</option>
                            <option value="Any Other">Any Other</option>
                            <option value="Arms License">Arms License</option>
                            <option value="Driving License">Driving License</option>
                            <option value="Income Tax (PAN) Card">Income Tax (PAN) Card</option>
                            <option value="Passport">Passport</option>
                            <option value="Ration Card">Ration Card</option>
                            <option value="Visa">Visa</option>
                            <option value="Voter Card">Voter Card</option>
                          </select>
                        </div>
                        <div className={comp.nationalityChoice === "Other" ? "sm:col-span-2" : "sm:col-span-4"}>
                          <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                            Identification Number
                          </label>
                          <input
                            type="text"
                            value={comp.pendingIdNumber || ""}
                            onChange={(e) => handleComplainantChange(idx, "pendingIdNumber", e.target.value)}
                            placeholder="Enter ID Number"
                            className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                          />
                        </div>
                        <div className="sm:col-span-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const idType = (comp.pendingIdType || "").trim();
                              const idNum = (comp.pendingIdNumber || "").trim();
                              if (!idType || !idNum) return;
                              const nextList = [
                                ...(comp.identifications || []),
                                { id: `cid_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, type: idType, number: idNum },
                              ];
                              handleComplainantChange(idx, "identifications", nextList);
                              handleComplainantChange(idx, "pendingIdType", "");
                              handleComplainantChange(idx, "pendingIdNumber", "");
                            }}
                            className="w-full h-10 text-xs font-bold border-slate-300"
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100 text-slate-700">
                            <tr>
                              <th className="text-left px-3 py-2 font-semibold w-16">S.No.</th>
                              <th className="text-left px-3 py-2 font-semibold">Identification Type</th>
                              <th className="text-left px-3 py-2 font-semibold">Identification Number</th>
                              <th className="text-right px-3 py-2 font-semibold w-16"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {!comp.identifications || comp.identifications.length === 0 ? (
                              <tr>
                                <td colSpan={4} className="px-3 py-2.5 text-center text-slate-400">
                                  No Record Found
                                </td>
                              </tr>
                            ) : (
                              comp.identifications.map((entry, entryIdx) => (
                                <tr key={entry.id} className="border-t border-slate-100">
                                  <td className="px-3 py-2">{entryIdx + 1}</td>
                                  <td className="px-3 py-2 font-medium">{entry.type}</td>
                                  <td className="px-3 py-2 font-mono">{entry.number}</td>
                                  <td className="px-3 py-2 text-right">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextList = (comp.identifications || []).filter((r) => r.id !== entry.id);
                                        handleComplainantChange(idx, "identifications", nextList);
                                      }}
                                      className="text-red-600 hover:text-red-800 cursor-pointer"
                                      title="Remove"
                                    >
                                      <Trash2 className="w-3.5 h-3.5 inline" />
                                    </button>
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Permanent Address Same Checkbox */}
                    <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                      <input
                        type="checkbox"
                        id={`comp_same_addr_${idx}`}
                        checked={comp.isPermanentSameAsPresent}
                        onChange={(e) => handleComplainantChange(idx, "isPermanentSameAsPresent", e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                      />
                      <label htmlFor={`comp_same_addr_${idx}`} className="text-xs font-semibold text-slate-800 cursor-pointer">
                        Permanent Address is same as Present Address
                      </label>
                    </div>

                    {/* If NOT same, display separate Permanent Address columns matching Present Address */}
                    {!comp.isPermanentSameAsPresent && (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 mt-2 animate-in fade-in-50">
                        <h6 className="text-sm sm:text-[15px] font-bold text-slate-900 flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-blue-600" />
                          <span>Permanent Address</span>
                        </h6>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                          {/* House No. */}
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              House No.
                            </label>
                            <input
                              type="text"
                              value={comp.permHouseNo || ""}
                              onChange={(e) => handleComplainantChange(idx, "permHouseNo", e.target.value)}
                              placeholder="e.g. H.No. 89"
                              className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* Street Name */}
                          <div className="sm:col-span-4">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              Street Name
                            </label>
                            <input
                              type="text"
                              value={comp.permStreetName || ""}
                              onChange={(e) => handleComplainantChange(idx, "permStreetName", e.target.value)}
                              placeholder="e.g. Gali No. 4"
                              className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* Colony/Locality/Area */}
                          <div className="sm:col-span-5">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              Colony/Locality/Area
                            </label>
                            <input
                              type="text"
                              value={comp.permColonyLocalityArea ?? (comp.permHouseNo || comp.permStreetName ? "" : comp.permanentAddress)}
                              onChange={(e) => handleComplainantChange(idx, "permColonyLocalityArea", e.target.value)}
                              placeholder="e.g. Mohan Nagar"
                              className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* Village/Town/City * */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between h-5 mb-1">
                              <label className="text-xs font-semibold text-red-600 leading-none">Village/Town/City <span className="text-red-600">*</span></label>
                              <VoiceInputButton
                                onTranscript={(val) => handleComplainantChange(idx, "permanentCity", val)}
                                currentValue={comp.permanentCity}
                                fieldLabel="Permanent Village/Town/City"
                                preferredLang={voiceLang}
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              value={comp.permanentCity}
                              onChange={(e) => handleComplainantChange(idx, "permanentCity", e.target.value)}
                              placeholder="e.g. Panipat"
                              className={`w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] ${
                                validationErrors[`comp_${idx}_permanentCity`]
                                  ? "border-red-500 bg-red-50"
                                  : "border-slate-300"
                              }`}
                            />
                            {validationErrors[`comp_${idx}_permanentCity`] && (
                              <p className="text-[11px] text-red-600 mt-0.5">
                                {validationErrors[`comp_${idx}_permanentCity`]}
                              </p>
                            )}
                          </div>

                          {/* Tehsil / Block / Mandal */}
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              Tehsil / Block / Mandal
                            </label>
                            <input
                              type="text"
                              value={comp.permTehsilBlockMandal || ""}
                              onChange={(e) => handleComplainantChange(idx, "permTehsilBlockMandal", e.target.value)}
                              placeholder="Optional"
                              className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* Police Station */}
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              Police Station
                            </label>
                            <input
                              type="text"
                              value={comp.permPoliceStation || ""}
                              onChange={(e) => handleComplainantChange(idx, "permPoliceStation", e.target.value)}
                              placeholder="Optional"
                              className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* Pincode */}
                          <div className="sm:col-span-3">
                            <label className="block text-xs font-semibold text-slate-700 mb-1 leading-none">
                              Pincode
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={comp.permPincode || ""}
                              onChange={(e) => handleComplainantChange(idx, "permPincode", e.target.value.replace(/\D/g, "").slice(0, 6))}
                              placeholder="132103"
                              className="w-28 h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg font-mono text-center focus:ring-2 focus:ring-[#0b192c]"
                            />
                          </div>

                          {/* District * */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between h-5 mb-1">
                              <label className="text-xs font-semibold text-red-600 leading-none">District <span className="text-red-600">*</span></label>
                              <VoiceInputButton
                                onTranscript={(val) => handleComplainantChange(idx, "permanentDistrict", val)}
                                currentValue={comp.permanentDistrict}
                                fieldLabel="Permanent District"
                                preferredLang={voiceLang}
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              value={comp.permanentDistrict}
                              onChange={(e) => handleComplainantChange(idx, "permanentDistrict", e.target.value)}
                              placeholder="e.g. Panipat"
                              className={`w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] ${
                                validationErrors[`comp_${idx}_permanentDistrict`]
                                  ? "border-red-500 bg-red-50"
                                  : "border-slate-300"
                              }`}
                            />
                            {validationErrors[`comp_${idx}_permanentDistrict`] && (
                              <p className="text-[11px] text-red-600 mt-0.5">
                                {validationErrors[`comp_${idx}_permanentDistrict`]}
                              </p>
                            )}
                          </div>

                          {/* State * */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between h-5 mb-1">
                              <label className="text-xs font-semibold text-red-600 leading-none">State <span className="text-red-600">*</span></label>
                              <VoiceInputButton
                                onTranscript={(val) => handleComplainantChange(idx, "permanentState", val)}
                                currentValue={comp.permanentState}
                                fieldLabel="Permanent State"
                                preferredLang={voiceLang}
                                iconOnly={true}
                              />
                            </div>
                            <input
                              type="text"
                              value={comp.permanentState}
                              onChange={(e) => handleComplainantChange(idx, "permanentState", e.target.value)}
                              placeholder="e.g. Haryana"
                              className={`w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] ${
                                validationErrors[`comp_${idx}_permanentState`]
                                  ? "border-red-500 bg-red-50"
                                  : "border-slate-300"
                              }`}
                            />
                            {validationErrors[`comp_${idx}_permanentState`] && (
                              <p className="text-[11px] text-red-600 mt-0.5">
                                {validationErrors[`comp_${idx}_permanentState`]}
                              </p>
                            )}
                          </div>

                          {/* Country * (CCTNS Country list) */}
                          <div className="sm:col-span-3">
                            <div className="flex items-center justify-between h-5 mb-1">
                              <label className="block text-xs font-semibold text-red-600 leading-none">Country <span className="text-red-600">*</span></label>
                            </div>
                            <select
                              value={(comp.permanentCountry || "INDIA").toUpperCase() === "INDIA" ? "INDIA" : comp.permanentCountry.toUpperCase()}
                              onChange={(e) => handleComplainantChange(idx, "permanentCountry", e.target.value)}
                              className={`w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-semibold text-slate-800 ${
                                validationErrors[`comp_${idx}_permanentCountry`]
                                  ? "border-red-500 bg-red-50"
                                  : "border-slate-300"
                              }`}
                            >
                              <option value="">Select</option>
                              {COUNTRY_OF_ORIGIN_OPTIONS.map((country) => (
                                <option key={country} value={country}>
                                  {country}
                                </option>
                              ))}
                            </select>
                            {validationErrors[`comp_${idx}_permanentCountry`] && (
                              <p className="text-[11px] text-red-600 mt-0.5">
                                {validationErrors[`comp_${idx}_permanentCountry`]}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* =========================================================================
                2. ACCUSED DETAILS (Default: NO)
               ========================================================================= */}
            <div id="sec-accused" className="space-y-3 sm:space-y-4 p-2.5 sm:p-6 bg-amber-50/60 border border-amber-200 rounded-2xl shadow-2xs">
              <div className="sm:border-b sm:border-amber-200/80 sm:pb-3 flex flex-col sm:flex-row sm:items-center justify-start gap-2.5 sm:gap-4">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#0b192c] dark:text-slate-100 max-sm:normal-case uppercase tracking-wide flex items-center gap-2 whitespace-nowrap">
                    <Users className="hidden sm:inline-block w-4 h-4 text-amber-600" />
                    <span>{t("2. आरोपी / संदिग्ध का विवरण", "2. Accused / Suspect Details")}</span>
                  </h2>
                </div>

                {/* Accused Known Toggle — Mobile View Only */}
                <div className="sm:hidden space-y-1.5">
                  <span className="block text-xs font-medium text-slate-800">{t("क्या आरोपी ज्ञात है?", "Accused Known?")}</span>
                  <div className={`grid grid-cols-2 p-0.5 rounded-lg bg-slate-200/80 border w-full transition-all ${
                    isAutofilled("isAccusedKnown") ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80" : "border-slate-300"
                  }`}>
                    <button
                      type="button"
                      onClick={() => setIsAccusedKnown(false)}
                      className={`min-h-[44px] py-2 px-2 rounded-md text-xs font-semibold text-center transition-all cursor-pointer ${
                        !isAccusedKnown
                          ? "bg-[#1d4ed8] text-white shadow-xs"
                          : "text-slate-800 hover:text-slate-950"
                      }`}
                    >
                      {t("नहीं (अज्ञात)", "No (Unidentified)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAccusedKnown(true)}
                      className={`min-h-[44px] py-2 px-2 rounded-md text-xs font-semibold text-center transition-all cursor-pointer ${
                        isAccusedKnown
                          ? "bg-[#1d4ed8] text-white shadow-xs"
                          : "text-slate-800 hover:text-slate-950"
                      }`}
                    >
                      {t("हाँ (ज्ञात)", "Yes (Known)")}
                    </button>
                  </div>
                </div>

                {/* Accused Known Toggle — Desktop / Tablet */}
                <div className="hidden sm:flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 whitespace-nowrap">{t("क्या आरोपी ज्ञात है?", "Accused Known?")}</span>
                  <div className={`flex items-center gap-1 bg-white/90 p-0.5 rounded-lg border shadow-2xs transition-all ${
                    isAutofilled("isAccusedKnown") ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100" : "border-amber-200"
                  }`}>
                    <button
                      type="button"
                      onClick={() => setIsAccusedKnown(false)}
                      className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        !isAccusedKnown
                          ? "bg-[#0b192c] text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t("नहीं (अज्ञात)", "No (Unidentified)")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAccusedKnown(true)}
                      className={`px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                        isAccusedKnown
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t("हाँ (आरोपी ज्ञात)", "Yes (Accused Known)")}
                    </button>
                  </div>
                </div>
              </div>

              {!isAccusedKnown ? (
                /* Default NO View */
                <div className="p-3 sm:p-4 bg-white/80 border border-amber-200 rounded-xl text-center space-y-1.5 shadow-2xs">
                  <p className="text-xs font-bold text-slate-700">
                    {t("इस चरण में संदिग्ध अज्ञात / अपरिचित हैं", "Suspect(s) Unidentified / Unknown at this stage")}
                  </p>
                  <p className="hidden text-[11px] text-slate-500">
                    The complaint will be registered against unknown persons. The designated Enquiry Officer (EO) will
                    determine the identity of the suspects during spot enquiry and evidence examination.
                  </p>
                </div>
              ) : (
                /* YES View: S. No., Name, Address */
                <div className="space-y-3 animate-in fade-in-50">
                  <div className="flex items-center justify-between">
                    <span className="text-sm sm:text-[15px] font-bold text-slate-800">
                      Known Suspect List ({accusedList.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddAccused}
                      className="px-2.5 py-1 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Another Accused</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {accusedList.map((acc, idx) => (
                      <div
                        key={acc.id}
                        className="p-3.5 sm:p-4 bg-white border border-amber-200 rounded-xl space-y-3 shadow-2xs"
                      >
                        <div className="flex items-center justify-between border-b border-amber-100 pb-1.5">
                          <span className="font-bold text-sm sm:text-[15px] text-amber-950 font-mono">
                            S. No. {idx + 1}
                          </span>
                          {accusedList.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveAccused(idx)}
                              className="text-red-600 hover:text-red-800 text-xs font-medium flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>

                        {/* Sub-tabs matching CCTNS ComplaintAccused.aspx */}
                        <div className="flex flex-wrap items-center gap-2 border-b border-amber-100 pb-2">
                          {[
                            { id: "general" as const, label: "General Information" },
                            { id: "address" as const, label: "Address" },
                          ].map((tab) => {
                            const activeTab = accusedSubTabs[acc.id] || "general";
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() =>
                                  setAccusedSubTabs((prev) => ({ ...prev, [acc.id]: tab.id }))
                                }
                                className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                                  activeTab === tab.id
                                    ? "bg-[#203c88] text-white"
                                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                                }`}
                              >
                                {tab.label}
                              </button>
                            );
                          })}
                        </div>

                        {(accusedSubTabs[acc.id] || "general") === "general" ? (
                          <div className="space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                              {/* Row 1: UID, First Name, Middle Name, Last Name */}
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  UID
                                </label>
                                <input
                                  type="text"
                                  value={acc.uid || ""}
                                  onChange={(e) => handleAccusedChange(idx, "uid", e.target.value)}
                                  placeholder="Enter UID / Aadhaar"
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  First Name
                                </label>
                                <input
                                  type="text"
                                  value={acc.firstName ?? acc.name ?? ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleAccusedChange(idx, "firstName", val);
                                    const combined = [val, acc.middleName, acc.lastName]
                                      .filter(Boolean)
                                      .join(" ")
                                      .trim();
                                    handleAccusedChange(idx, "name", combined);
                                    markFieldAsEdited(`accused_${idx}_name`);
                                  }}
                                  placeholder="First name"
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Middle Name
                                </label>
                                <input
                                  type="text"
                                  value={acc.middleName || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleAccusedChange(idx, "middleName", val);
                                    const combined = [acc.firstName || acc.name, val, acc.lastName]
                                      .filter(Boolean)
                                      .join(" ")
                                      .trim();
                                    handleAccusedChange(idx, "name", combined);
                                  }}
                                  placeholder="Middle name"
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Last Name
                                </label>
                                <input
                                  type="text"
                                  value={acc.lastName || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    handleAccusedChange(idx, "lastName", val);
                                    const combined = [acc.firstName || acc.name, acc.middleName, val]
                                      .filter(Boolean)
                                      .join(" ")
                                      .trim();
                                    handleAccusedChange(idx, "name", combined);
                                  }}
                                  placeholder="Last name"
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                />
                              </div>

                              {/* Row 2: NPR, Mobile No., Landline No., Category */}
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  NPR
                                </label>
                                <input
                                  type="text"
                                  value={acc.npr || ""}
                                  onChange={(e) => handleAccusedChange(idx, "npr", e.target.value)}
                                  placeholder="Enter NPR number"
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                />
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Mobile No.
                                </label>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={acc.mobileCountryCode ?? "+91"}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "mobileCountryCode", e.target.value)
                                    }
                                    aria-label="Mobile country code"
                                    className="w-14 h-9 px-2 text-center text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-700 focus:ring-2 focus:ring-[#0b192c] shrink-0"
                                  />
                                  <input
                                    type="tel"
                                    maxLength={10}
                                    value={acc.phone || ""}
                                    onChange={(e) => {
                                      handleAccusedChange(idx, "phone", e.target.value);
                                      markFieldAsEdited(`accused_${idx}_phone`);
                                    }}
                                    placeholder="Mobile no."
                                    className="w-full min-w-0 h-9 px-2.5 text-xs sm:text-sm font-mono rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Landline No.
                                </label>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={acc.landlineCountryCode ?? "+91"}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "landlineCountryCode", e.target.value)
                                    }
                                    aria-label="Landline country code"
                                    className="w-14 h-9 px-2 text-center text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-700 focus:ring-2 focus:ring-[#0b192c] shrink-0"
                                  />
                                  <input
                                    type="text"
                                    value={acc.landlineStd || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "landlineStd", e.target.value)
                                    }
                                    placeholder="STD"
                                    className="w-14 h-9 px-2 text-xs font-mono rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c] shrink-0"
                                  />
                                  <input
                                    type="text"
                                    value={acc.landlineNumber || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "landlineNumber", e.target.value)
                                    }
                                    placeholder="Number"
                                    className="w-full min-w-0 h-9 px-2 text-xs font-mono rounded-lg bg-slate-50 border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                  />
                                </div>
                              </div>
                              <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                  Category
                                </label>
                                <select
                                  value={acc.category || ""}
                                  onChange={(e) =>
                                    handleAccusedChange(idx, "category", e.target.value)
                                  }
                                  className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300 focus:ring-2 focus:ring-[#0b192c]"
                                >
                                  <option value="">Select</option>
                                  {ACCUSED_CATEGORY_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Age Panel (exact match to Image 2) */}
                            <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/60 space-y-2.5">
                              <h5 className="text-xs font-bold text-slate-800 border-b border-slate-200 pb-1">
                                Age Panel
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Date of Birth
                                  </label>
                                  <DatePickerDDMMYYYY
                                    placeholder="DD/MM/YYYY" value={acc.dateOfBirth || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "dateOfBirth", e.target.value)
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Year of birth
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={4}
                                    placeholder="YYYY"
                                    value={acc.yearOfBirth || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "yearOfBirth", e.target.value)
                                    }
                                    className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Age (Year/Month)
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      placeholder="YY"
                                      value={acc.ageYears || ""}
                                      onChange={(e) =>
                                        handleAccusedChange(idx, "ageYears", e.target.value)
                                      }
                                      className="w-16 px-2 py-1.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                    />
                                    <span className="text-slate-500 text-xs">/</span>
                                    <input
                                      type="text"
                                      placeholder="MM"
                                      value={acc.ageMonths || ""}
                                      onChange={(e) =>
                                        handleAccusedChange(idx, "ageMonths", e.target.value)
                                      }
                                      className="w-16 px-2 py-1.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                    />
                                  </div>
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Age Range (From-To)
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      placeholder="From"
                                      value={acc.ageRangeFrom || ""}
                                      onChange={(e) =>
                                        handleAccusedChange(idx, "ageRangeFrom", e.target.value)
                                      }
                                      className="w-16 px-2 py-1.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                    />
                                    <span className="text-slate-500 text-xs">-</span>
                                    <input
                                      type="text"
                                      placeholder="To"
                                      value={acc.ageRangeTo || ""}
                                      onChange={(e) =>
                                        handleAccusedChange(idx, "ageRangeTo", e.target.value)
                                      }
                                      className="w-16 px-2 py-1.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleAccusedChange(idx, "dateOfBirth", "");
                                        handleAccusedChange(idx, "yearOfBirth", "");
                                        handleAccusedChange(idx, "ageYears", "");
                                        handleAccusedChange(idx, "ageMonths", "");
                                        handleAccusedChange(idx, "ageRangeFrom", "");
                                        handleAccusedChange(idx, "ageRangeTo", "");
                                      }}
                                      className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                                    >
                                      Reset
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        ) : (
                          /* Address Tab (exact match to Image 3, NO mandatory *) */
                          <div className="space-y-4">
                            {/* Present Address */}
                            <div className="space-y-2.5">
                              <h5 className="text-sm sm:text-[15px] font-bold text-slate-900">
                                Present Address
                              </h5>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    House No.
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.presentHouseNo || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentHouseNo", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Street Name
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.presentStreet || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentStreet", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Colony/Locality/Area
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.presentColony || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentColony", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Village/Town/City
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.presentCity || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentCity", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Tehsil / Block / Mandal
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.presentTehsil || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentTehsil", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Country
                                  </label>
                                  <select
                                    value={acc.presentCountry || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentCountry", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  >
                                    <option value="">Select</option>
                                    {COUNTRY_OF_ORIGIN_OPTIONS.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    State
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter State"
                                    value={acc.presentState || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentState", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    District
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter District"
                                    value={acc.presentDistrict || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentDistrict", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Police Station
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter Police Station"
                                    value={acc.presentPoliceStation || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(
                                        idx,
                                        "presentPoliceStation",
                                        e.target.value
                                      )
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Pincode
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={6}
                                    value={acc.presentPincode || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "presentPincode", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Permanent Address */}
                            <div className="pt-3 border-t border-slate-200 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h5 className="text-sm sm:text-[15px] font-bold text-slate-900">
                                  Permanent Address
                                </h5>
                                <div className="flex items-center gap-4">
                                  <span className="text-xs font-semibold text-slate-700">
                                    Same as Present Address
                                  </span>
                                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                                    <input
                                      type="radio"
                                      name={`acc_same_addr_${acc.id}`}
                                      checked={!!acc.presentSameAsPermanent}
                                      onChange={() => {
                                        setAccusedList((prev) => {
                                          const next = [...prev];
                                          next[idx] = {
                                            ...next[idx],
                                            presentSameAsPermanent: true,
                                            permanentHouseNo: next[idx].presentHouseNo || "",
                                            permanentStreet: next[idx].presentStreet || "",
                                            permanentColony: next[idx].presentColony || "",
                                            permanentCity: next[idx].presentCity || "",
                                            permanentTehsil: next[idx].presentTehsil || "",
                                            permanentCountry: next[idx].presentCountry || "",
                                            permanentState: next[idx].presentState || "",
                                            permanentDistrict: next[idx].presentDistrict || "",
                                            permanentPoliceStation:
                                              next[idx].presentPoliceStation || "",
                                            permanentPincode: next[idx].presentPincode || "",
                                          };
                                          return next;
                                        });
                                      }}
                                    />
                                    <span>Yes</span>
                                  </label>
                                  <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                                    <input
                                      type="radio"
                                      name={`acc_same_addr_${acc.id}`}
                                      checked={!acc.presentSameAsPermanent}
                                      onChange={() =>
                                        handleAccusedChange(idx, "presentSameAsPermanent", false)
                                      }
                                    />
                                    <span>No</span>
                                  </label>
                                </div>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    House No.
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.permanentHouseNo || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentHouseNo", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Street Name
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.permanentStreet || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentStreet", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Colony/Locality/Area
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.permanentColony || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentColony", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Village/Town/City
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.permanentCity || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentCity", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Tehsil / Block / Mandal
                                  </label>
                                  <input
                                    type="text"
                                    value={acc.permanentTehsil || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentTehsil", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-slate-50 border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Country
                                  </label>
                                  <select
                                    value={acc.permanentCountry || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentCountry", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  >
                                    <option value="">Select</option>
                                    {COUNTRY_OF_ORIGIN_OPTIONS.map((c) => (
                                      <option key={c} value={c}>
                                        {c}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    State
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter State"
                                    value={acc.permanentState || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentState", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    District
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter District"
                                    value={acc.permanentDistrict || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentDistrict", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Police Station
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Select / Enter Police Station"
                                    value={acc.permanentPoliceStation || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(
                                        idx,
                                        "permanentPoliceStation",
                                        e.target.value
                                      )
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                                <div>
                                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    Pincode
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={6}
                                    value={acc.permanentPincode || ""}
                                    onChange={(e) =>
                                      handleAccusedChange(idx, "permanentPincode", e.target.value)
                                    }
                                    className="w-full h-9 px-2.5 text-xs sm:text-sm font-mono rounded-lg bg-white border border-slate-300"
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setAccusedList((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      address: "",
                                      presentHouseNo: "",
                                      presentStreet: "",
                                      presentColony: "",
                                      presentCity: "",
                                      presentTehsil: "",
                                      presentSameAsPermanent: false,
                                      presentCountry: "",
                                      presentState: "",
                                      presentDistrict: "",
                                      presentPoliceStation: "",
                                      presentPincode: "",
                                      permanentHouseNo: "",
                                      permanentStreet: "",
                                      permanentColony: "",
                                      permanentCity: "",
                                      permanentTehsil: "",
                                      permanentCountry: "",
                                      permanentState: "",
                                      permanentDistrict: "",
                                      permanentPoliceStation: "",
                                      permanentPincode: "",
                                    };
                                    return next;
                                  });
                                }}
                                className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                              >
                                Clear
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* =========================================================================
                3. INCIDENT DETAILS (COMBINED INCIDENT & COMPLAINT DETAILS)
               ========================================================================= */}
            <div id="sec-incident" className="space-y-4 sm:space-y-5 p-2.5 sm:p-6 bg-indigo-50/50 border border-indigo-200 rounded-2xl shadow-2xs">
              <div className="border-b border-indigo-200/80 pb-2.5 sm:pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>{t("3. घटना एवं शिकायत का विवरण", "3. Incident & Complaint Details")}</span>
                  </h2>

                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto bg-white px-2.5 py-1 rounded-lg border border-indigo-200 shadow-2xs">
                  <label className="text-xs font-semibold text-red-600 leading-none whitespace-nowrap">
                    <>{t("क्या दिनांक/समय ज्ञात है?", "Is Date / Time of Incident Known?")} <span className="text-red-600">*</span></>
                  </label>
                  <div className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-md border border-slate-200 h-6 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsDateTimeKnown(true)}
                      className={`px-2 h-full rounded text-[10px] font-bold leading-none transition-all cursor-pointer ${
                        isDateTimeKnown ? "bg-[#0b192c] text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t("हाँ", "Yes")}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDateTimeKnown(false)}
                      className={`px-2 h-full rounded text-[10px] font-bold leading-none transition-all cursor-pointer ${
                        !isDateTimeKnown ? "bg-[#0b192c] text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {t("नहीं", "No")}
                    </button>
                  </div>
                </div>
              </div>

              {/* Combined Row: Place of Incident, Crime Category, Type of Incident, and Date / Time of Incident */}
              <div className="p-0 border-0 bg-transparent shadow-none sm:p-3 sm:bg-white/90 sm:border sm:border-indigo-200 sm:rounded-xl sm:shadow-2xs">
                <div className="flex flex-col lg:flex-row lg:items-start gap-4">
                  {/* Left column: Place of Incident + Class of Incident (+ Type of Incident when Date/Time Known = Yes) */}
                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                      {/* Place of Incident * */}
                      <div className="min-w-0">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            <>{t("घटना स्थल", "Place of Incident")} <span className="text-red-600">*</span></>
                          </label>
                          <VoiceInputButton
                            onTranscript={(val) => {
                              setIncidentPlace(val);
                              markFieldAsEdited("incidentPlace");
                              if (validationErrors.incidentPlace) {
                                setValidationErrors((prev) => {
                                  const next = { ...prev };
                                  delete next.incidentPlace;
                                  return next;
                                });
                              }
                            }}
                            currentValue={incidentPlace}
                            fieldLabel="Place of Incident"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                        <input
                          type="text"
                          value={incidentPlace}
                          onChange={(e) => {
                            setIncidentPlace(e.target.value);
                            markFieldAsEdited("incidentPlace");
                            if (validationErrors.incidentPlace) {
                              setValidationErrors((prev) => {
                                const next = { ...prev };
                                delete next.incidentPlace;
                                return next;
                              });
                            }
                          }}
                          placeholder="e.g. Near New Bus Stand Chowk, Thanesar"
                          className={`w-full h-10 px-3 py-2 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                            validationErrors.incidentPlace
                              ? "border-red-500 bg-red-50"
                              : isAutofilled("incidentPlace")
                              ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                              : "bg-white border-slate-300"
                          }`}
                        />
                        {validationErrors.incidentPlace && (
                          <p className="text-[11px] text-red-600 mt-0.5">{validationErrors.incidentPlace}</p>
                        )}
                      </div>

                      {/* Class of Incident * (CCTNS options) */}
                      <div className="min-w-0">
                        <div className="flex items-center justify-between h-5 mb-1">
                          <label className="text-xs font-semibold text-red-600 leading-none">
                            Class of Incident <span className="text-red-600">*</span>
                          </label>
                        </div>
                        <div className="flex gap-2">
                          <select
                            value={incidentCategory}
                            onChange={(e: any) => {
                              setIncidentCategory(e.target.value);
                              markFieldAsEdited("incidentCategory");
                              setValidationErrors((prev) => {
                                const next = { ...prev };
                                delete next["incidentCategory"];
                                return next;
                              });
                            }}
                            className={`h-10 px-3 py-2 text-xs sm:text-sm border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium transition-all flex-1 min-w-0 ${
                              validationErrors["incidentCategory"]
                                ? "border-red-500 bg-red-50"
                                : isAutofilled("incidentCategory")
                                ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                                : "bg-white border-slate-300"
                            }`}
                          >
                            <option value="">Select</option>
                            <option value="Corruption/Demand of Bribe">Corruption/Demand of Bribe</option>
                            <option value="Crime Against Children">Crime Against Children</option>
                            <option value="Crime Against SC/ST">Crime Against SC/ST</option>
                            <option value="Crime Against Women">Crime Against Women</option>
                            <option value="Cyber Crimes (other than financial fraud)">Cyber Crimes (other than financial fraud)</option>
                            <option value="Cyber Financial Fraud">Cyber Financial Fraud</option>
                            <option value="Death during Police Action">Death during Police Action</option>
                            <option value="Death in Judicial Custody">Death in Judicial Custody</option>
                            <option value="Death in Police Custody">Death in Police Custody</option>
                            <option value="Deserter/Absent (Army/Paramilitary)">Deserter/Absent (Army/Paramilitary)</option>
                            <option value="Fights/Quarrels/Verbal Abuses (Ladaai-Jhagda etc)">Fights/Quarrels/Verbal Abuses (Ladaai-Jhagda etc)</option>
                            <option value="Human Rights Violation">Human Rights Violation</option>
                            <option value="Illegal Immigration">Illegal Immigration</option>
                            <option value="Job Related Fraud">Job Related Fraud</option>
                            <option value="Matrimonial Dispute">Matrimonial Dispute</option>
                            <option value="Miscellaneous">Miscellaneous</option>
                            <option value="Noise Pollution">Noise Pollution</option>
                            <option value="Other Economic Offence">Other Economic Offence</option>
                            <option value="Other IPC/BNS Crimes">Other IPC/BNS Crimes</option>
                            <option value="Other LSL Crimes">Other LSL Crimes</option>
                            <option value="Property/Land Dispute">Property/Land Dispute</option>
                            <option value="Runaway Couple">Runaway Couple</option>
                            <option value="Security Threat">Security Threat</option>
                          </select>
                          {incidentCategory === "OTHER_GENERAL" && (
                            <input
                              type="text"
                              value={incidentCategoryOther}
                              onChange={(e: any) => {
                                setIncidentCategoryOther(e.target.value);
                                markFieldAsEdited("incidentCategoryOther");
                              }}
                              placeholder="e.g. Property Marking Dispute"
                              title="Type the specific category (required for Other General Matter)"
                              aria-label="Specify other crime category"
                              maxLength={120}
                              className={`shrink-0 w-[180px] h-10 px-3 py-2 text-xs sm:text-sm rounded-lg border bg-white focus:ring-2 focus:ring-[#0b192c] focus:outline-none transition-all ${
                                validationErrors.incidentCategoryOther ? "border-red-500 bg-red-50" : "border-slate-300"
                              }`}
                            />
                          )}
                        </div>
                        {validationErrors.incidentCategoryOther && (
                          <p className="text-[11px] text-red-600 mt-0.5">{validationErrors.incidentCategoryOther}</p>
                        )}
                      </div>
                    </div>

                    {/* When Date/Time Known = Yes, tuck Type of Incident right below Place & Class */}
                    {isDateTimeKnown && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Type of Incident
                        </label>
                        <AutoResizeTextarea
                          minRows={1}
                          value={typeOfIncident}
                          onChange={(e) => setTypeOfIncident(e.target.value)}
                          placeholder="Optional details about type of incident"
                          className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] resize-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* Right column: Date & Time From/To or Approx Period (toggle moved to header bar) */}
                  <div className="shrink-0 flex flex-col justify-start min-w-[270px]">
                    {isDateTimeKnown ? (
                      <div className="space-y-2.5">
                        <div>
                          <div className="flex items-center h-5 mb-1">
                            <span className="block text-xs font-semibold text-red-600 leading-none">
                              Date &amp; Time of Incident- From <span className="text-red-600">*</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="w-36">
                              <DatePickerDDMMYYYY
                                value={incidentDate}
                                onChange={(e) => {
                                  setIncidentDate(e.target.value);
                                  markFieldAsEdited("incidentDate");
                                }}
                                placeholder="DD/MM/YYYY"
                                size="md"
                                className={isAutofilled("incidentDate") ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100" : (validationErrors.incidentDate ? "!border-red-500 !bg-red-50" : "")}
                              />
                            </div>
                            <div className="w-28">
                              <TimeInput24h
                                value={incidentTime}
                                onChange={(e) => {
                                  setIncidentTime(e.target.value);
                                  markFieldAsEdited("incidentTime");
                                }}
                                className={`w-full min-h-[44px] sm:min-h-0 h-9 px-2 py-1.5 text-xs bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                                  isAutofilled("incidentTime")
                                    ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                                    : "border-slate-300"
                                }`}
                              />
                            </div>
                          </div>
                        </div>
                        <div>
                          <span className="block text-[10px] font-semibold text-red-600 mb-1">
                            Date &amp; Time of Incident- To <span className="text-red-600">*</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <div className="w-36">
                              <DatePickerDDMMYYYY
                                value={incidentDateTo}
                                onChange={(e) => setIncidentDateTo(e.target.value)}
                                placeholder="DD/MM/YYYY"
                                size="md"
                              />
                            </div>
                            <div className="w-28">
                              <TimeInput24h
                                value={incidentTimeTo}
                                onChange={(e) => setIncidentTimeTo(e.target.value)}
                                className="w-full min-h-[44px] sm:min-h-0 h-9 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center h-5 mb-1">
                          <label className="text-xs font-semibold text-slate-700 leading-none">
                            Approx Period
                          </label>
                        </div>
                        <div className="flex items-center gap-1.5 w-full">
                          <input
                            type="text"
                            value={incidentApproxPeriod}
                            onChange={(e) => setIncidentApproxPeriod(e.target.value)}
                            placeholder="e.g. Past 15 days"
                            className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                          />
                          <VoiceInputButton
                            onTranscript={(val) => setIncidentApproxPeriod(val)}
                            currentValue={incidentApproxPeriod}
                            fieldLabel="Approx Period"
                            preferredLang={voiceLang}
                            iconOnly={true}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* When Date/Time Known = No, keep Type of Incident neatly below in full width */}
                {!isDateTimeKnown && (
                  <div className="mt-3 pt-3 border-t border-slate-200/70">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Type of Incident
                    </label>
                    <AutoResizeTextarea
                      minRows={1}
                      value={typeOfIncident}
                      onChange={(e) => setTypeOfIncident(e.target.value)}
                      placeholder="Optional details about type of incident"
                      className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] resize-none"
                    />
                  </div>
                )}
              </div>

              {/* Row 3: Date of Complaint, Mode of Receipt *, Subject, Complaint Age, Is FIR Registered, Type of Complaint *, Type of Complainant *, Complaint Purpose * */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end p-3.5 bg-white/90 border border-indigo-200 rounded-xl shadow-2xs">
                {/* Date of Complaint */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1 truncate">
                    Date of Complaint
                  </label>
                  <DatePickerDDMMYYYY
                    value={dateOfComplaint}
                    onChange={(e) => setDateOfComplaint(e.target.value)}
                    placeholder="DD/MM/YYYY"
                    size="sm"
                  />
                </div>

                {/* Mode of Receipt * (CCTNS options) */}
                <div className="sm:col-span-3">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-red-600 truncate" title="Mode of Receipt">
                      Mode of Receipt <span className="text-red-600">*</span>
                    </label>
                  </div>
                  <select
                    value={intakeMode}
                    onChange={(e) => {
                      setIntakeMode(e.target.value);
                      setSourceChannel(e.target.value as any);
                      markFieldAsEdited("intakeMode");
                      setValidationErrors((prev) => {
                        const next = { ...prev };
                        delete next["intakeMode"];
                        return next;
                      });
                    }}
                    className={`w-full px-2.5 py-2 text-xs border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium transition-all ${
                      validationErrors["intakeMode"]
                        ? "border-red-500 bg-red-50"
                        : isAutofilled("intakeMode")
                        ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                        : "bg-white border-slate-300"
                    }`}
                  >
                    <option value="">Select</option>
                    <option value="By Email">By Email</option>
                    <option value="By official Dak">By official Dak</option>
                    <option value="By Registered Post/Courier">By Registered Post/Courier</option>
                    <option value="By Simple Post">By Simple Post</option>
                    <option value="By SMS">By SMS</option>
                    <option value="By Speed Post">By Speed Post</option>
                    <option value="CM Window">CM Window</option>
                    <option value="In-Person/By Hand">In-Person/By Hand</option>
                    <option value="Suo-Moto (Newspaper/Social Media/Internet etc)">Suo-Moto (Newspaper/Social Media/Internet etc)</option>
                    <option value="Telephone/Mobile call">Telephone/Mobile call</option>
                    <option value="Wireless">Wireless</option>
                  </select>
                </div>

                {/* Type of Complaint * (CCTNS options) */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-red-600 mb-1 truncate">
                    Type of Complaint <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={typeOfComplaint}
                    onChange={(e) => {
                      setTypeOfComplaint(e.target.value);
                      setComplaintClassification(e.target.value);
                      setValidationErrors((prev) => {
                        const next = { ...prev };
                        delete next["typeOfComplaint"];
                        return next;
                      });
                    }}
                    className={`w-full px-2.5 py-2 text-xs border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium ${
                      validationErrors["typeOfComplaint"]
                        ? "border-red-500 bg-red-50"
                        : "bg-white border-slate-300"
                    }`}
                  >
                    <option value="">Select</option>
                    <option value="Fresh complaint">Fresh complaint</option>
                    <option value="Repeat complaint (Same matter)">Repeat complaint (Same matter)</option>
                    <option value="Legal Notice">Legal Notice</option>
                    <option value="Source Report">Source Report</option>
                  </select>
                </div>

                {/* Type of Complainant * (CCTNS options) */}
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-red-600 mb-1 truncate">
                    Type of Complainant <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={typeOfComplainant}
                    onChange={(e) => {
                      setTypeOfComplainant(e.target.value);
                      setValidationErrors((prev) => {
                        const next = { ...prev };
                        delete next["typeOfComplainant"];
                        return next;
                      });
                    }}
                    className={`w-full px-2.5 py-2 text-xs border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium ${
                      validationErrors["typeOfComplainant"]
                        ? "border-red-500 bg-red-50"
                        : "bg-white border-slate-300"
                    }`}
                  >
                    <option value="">Select</option>
                    <option value="Anonymous">Anonymous</option>
                    <option value="Court">Court</option>
                    <option value="Govt Official (other than police department)">Govt Official (other than police department)</option>
                    <option value="Govt Official (Police department)">Govt Official (Police department)</option>
                    <option value="Private person">Private person</option>
                    <option value="Suo-Moto">Suo-Moto</option>
                  </select>
                </div>

              {/* 5-P Office Transfer Details (Only shown if 5-P / Office Transfer or entered) */}
              {(intakeMode === "SP_OFFICE_REFERENCE" || intakeMode === "FIVE_P_BRANCH" || fivePNumber) && (
                <div className="sm:col-span-12 p-3.5 bg-purple-50/70 border border-purple-200 rounded-xl space-y-2 animate-in fade-in-50">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-purple-600"></span>
                      <label className="text-xs font-bold text-purple-950 uppercase tracking-wider">
                        <span className="sm:hidden">
                          {t("एसपी कार्यालय / 5-P शाखा ट्रांसफर", "5-P Office Transfer & Reference Particulars")}
                        </span>
                        <span className="hidden sm:inline">
                          5-P Office Transfer & Reference Particulars (एसपी कार्यालय / 5-P शाखा ट्रांसफर)
                        </span>
                      </label>
                    </div>
                    <span className="hidden sm:inline-block text-[10px] font-semibold text-purple-700 bg-white px-2 py-0.5 rounded border border-purple-200 font-mono">
                      Office Transfer Rule
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        5-P Complaint / Diary Number <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={fivePNumber}
                        onChange={(e) => {
                          setFivePNumber(e.target.value);
                          if (validationErrors["fivePNumber"]) {
                            setValidationErrors((prev) => {
                              const next = { ...prev };
                              delete next.fivePNumber;
                              return next;
                            });
                          }
                        }}
                        placeholder="e.g. 5-P/2026/0894 or SP-PNP/124"
                        className={`w-full px-2.5 py-1.5 text-xs bg-white border rounded-lg focus:ring-2 focus:ring-purple-600 font-mono font-bold text-purple-950 ${validationErrors["fivePNumber"] ? "border-red-500 ring-1 ring-red-400 mandatory-glow-error" : "border-purple-300"}`}
                      />
                      {validationErrors["fivePNumber"] && (
                        <p role="alert" className="text-red-600 text-[11px] font-semibold mt-1">{validationErrors["fivePNumber"]}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Source Office Name
                      </label>
                      <input
                        type="text"
                        value={sourceOffice}
                        onChange={(e) => setSourceOffice(e.target.value)}
                        placeholder="e.g. SP Office Panipat / DSP Office"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-purple-300 rounded-lg focus:ring-2 focus:ring-purple-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Office Reference / Dispatch Number
                      </label>
                      <input
                        type="text"
                        value={officeReferenceNumber}
                        onChange={(e) => setOfficeReferenceNumber(e.target.value)}
                        placeholder="e.g. DISP-SP/2026/410"
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-purple-300 rounded-lg focus:ring-2 focus:ring-purple-600 font-mono"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-purple-800">
                    <span className="sm:hidden">
                      {t(
                        "नोट: 5-P ऑफिस से ट्रांसफर होकर आई इस शिकायत का 5-P नंबर एवं थाना का अलग से ऑटो-जनरेटेड नंबर दोनों रिकॉर्ड में सुरक्षित रहेंगे।",
                        "Note: Both the 5-P number of this transferred complaint and the police station's separate auto-generated number will be saved in the record."
                      )}
                    </span>
                    <span className="hidden sm:inline">
                      नोट: 5-P ऑफिस से ट्रांसफर होकर आई इस शिकायत का 5-P नंबर एवं थाना का अलग से ऑटो-जनरेटेड नंबर दोनों रिकॉर्ड में सुरक्षित रहेंगे।
                    </span>
                  </p>
                </div>
              )}

                {/* Subject Headline */}
                <div className="sm:col-span-5">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-red-600 truncate" title="Subject Headline">
                      Subject (Brief Headline) <span className="text-red-600">*</span>
                    </label>
                    <VoiceInputButton
                      onTranscript={(val) => {
                        setComplaintSubject(val);
                        markFieldAsEdited("complaintSubject");
                        if (validationErrors.complaintSubject) {
                          setValidationErrors((prev) => {
                            const next = { ...prev };
                            delete next.complaintSubject;
                            return next;
                          });
                        }
                      }}
                      currentValue={complaintSubject}
                      fieldLabel="Subject Headline"
                      preferredLang={voiceLang}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={complaintSubject}
                    onChange={(e) => {
                      setComplaintSubject(e.target.value);
                      markFieldAsEdited("complaintSubject");
                      if (validationErrors.complaintSubject) {
                        setValidationErrors((prev) => {
                          const next = { ...prev };
                          delete next.complaintSubject;
                          return next;
                        });
                      }
                    }}
                    placeholder="e.g. Complaint regarding cheating / online fraud"
                    className={`w-full px-2.5 py-2 text-xs bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] transition-all ${
                      validationErrors.complaintSubject
                        ? "border-red-500 bg-red-50"
                        : isAutofilled("complaintSubject")
                        ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                        : "border-slate-300"
                    }`}
                  />
                  {validationErrors.complaintSubject && (
                    <p className="text-[11px] text-red-600 mt-0.5">{validationErrors.complaintSubject}</p>
                  )}
                </div>

                {/* Complaint Purpose * (moved between Subject and Complaint Age) */}
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-red-600 mb-1 truncate">
                    Complaint Purpose <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={complaintPurpose}
                    onChange={(e) => {
                      setComplaintPurpose(e.target.value);
                      setValidationErrors((prev) => {
                        const next = { ...prev };
                        delete next["complaintPurpose"];
                        return next;
                      });
                    }}
                    className={`w-full px-2.5 py-2 text-xs border rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium ${
                      validationErrors["complaintPurpose"]
                        ? "border-red-500 bg-red-50"
                        : "bg-white border-slate-300"
                    }`}
                  >
                    <option value="">Select</option>
                    <option value="Enquiry">Enquiry</option>
                    <option value="FIR registration">FIR registration</option>
                  </select>
                </div>

                {/* Type of Complaint (Fresh / Old) */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-red-600 mb-1 truncate" title="Type of Complaint">
                    Complaint Age <span className="text-red-600">*</span>
                  </label>
                  <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs h-8">
                    <button
                      type="button"
                      onClick={() => setComplaintAgeType("FRESH")}
                      className={`px-3 h-full py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                        complaintAgeType === "FRESH"
                          ? "bg-[#0b192c] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Fresh
                    </button>
                    <button
                      type="button"
                      onClick={() => setComplaintAgeType("OLD")}
                      className={`px-3 h-full py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                        complaintAgeType === "OLD"
                          ? "bg-amber-600 text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Old
                    </button>
                  </div>
                </div>

                {/* Is FIR Registered */}
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-red-600 mb-1 truncate" title="Is FIR Registered?">
                    Is FIR Registered? <span className="text-red-600">*</span>
                  </label>
                  <div className="inline-flex items-center bg-white p-0.5 rounded-lg border border-slate-200 text-xs h-8">
                    <button
                      type="button"
                      onClick={() => setIsFirRegistered(false)}
                      className={`px-3.5 h-full py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                        !isFirRegistered ? "bg-[#0b192c] text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      No
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsFirRegistered(true)}
                      className={`px-3.5 h-full py-0.5 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                        isFirRegistered ? "bg-red-600 text-white shadow-2xs" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Yes
                    </button>
                  </div>
                </div>

                {/* If FIR Registered is Yes, show inputs inline */}
                {isFirRegistered && (
                  <div className="sm:col-span-12 p-3 bg-red-50/60 border border-red-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in fade-in-50">
                    <div>
                      <label className="block text-xs font-semibold text-red-600 mb-1">
                        FIR Number <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={firNumber}
                        onChange={(e) => setFirNumber(e.target.value)}
                        placeholder="e.g. FIR No. 104/2026"
                        className={`w-full px-2.5 py-1.5 text-xs bg-white border rounded-lg focus:ring-2 focus:ring-[#0b192c] ${
                          validationErrors.firNumber ? "border-red-500 bg-red-50" : "border-slate-300"
                        }`}
                      />
                      {validationErrors.firNumber && (
                        <p className="text-[11px] text-red-600 mt-0.5">{validationErrors.firNumber}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        FIR Registration Date
                      </label>
                      <DatePickerDDMMYYYY
                        value={firDate}
                        onChange={(e) => setFirDate(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        size="sm"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Row 4: Description of Incident (Full Complaint / पूरी शिकायत) */}
              <div className="space-y-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-red-600">
                      Complaint Description <span className="text-red-600">*</span>
                    </label>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
                    <span className="hidden sm:inline-flex font-mono font-semibold px-2 py-0.5 bg-white rounded text-slate-700 border border-indigo-200">
                      {incidentDetails.trim() ? incidentDetails.trim().split(/\s+/).length : 0} words
                    </span>
                    <VoiceInputButton
                      preferredLang={voiceLang}
                      fieldLabel="Complaint Description"
                      currentValue={incidentDetails}
                      onTranscript={(val) => {
                        setIncidentDetails((prev) => (prev ? `${prev} ${val}` : val));
                        markFieldAsEdited("incidentDetails");
                      }}
                    />
                  </div>
                </div>
                <AutoSuggestField
                  as="textarea"
                  rows={8}
                  entryType="COMPLAINT_DESCRIPTION"
                  value={incidentDetails}
                  onChange={(val) => {
                    setIncidentDetails(val);
                    markFieldAsEdited("incidentDetails");
                  }}
                  placeholder="Full verbatim text of the complaint / incident as received in document or verbal report..."
                  inputClassName={`w-full min-h-[160px] px-3.5 py-2.5 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] leading-relaxed overflow-hidden ${
                    isAutofilled("incidentDetails")
                      ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                      : "bg-white border-slate-300"
                  }`}
                />
                <p className="hidden sm:flex text-[11px] text-slate-500 items-center justify-end pt-0.5">
                  <span className="font-mono text-[10px] text-slate-400">Character Remaining: {Math.max(0, 10000 - incidentDetails.length)}</span>
                </p>
              </div>

              {/* Row 5: Summary of Complaint (Brief Summary / संक्षिप्त सार - Optional) */}
              <div className="space-y-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-1">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold text-slate-800">
                      Complaint Summary
                    </label>
                  </div>
                  <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
                    <span className="hidden sm:inline-flex font-mono font-semibold px-2 py-0.5 bg-white rounded text-slate-700 border border-indigo-200">
                      {complaintDescription.trim() ? complaintDescription.trim().split(/\s+/).length : 0} words
                    </span>
                    <VoiceInputButton
                      preferredLang={voiceLang}
                      fieldLabel="Complaint Summary"
                      currentValue={complaintDescription}
                      onTranscript={(val) => {
                        setComplaintDescription((prev) => (prev ? `${prev} ${val}` : val));
                        markFieldAsEdited("complaintDescription");
                      }}
                    />
                  </div>
                </div>
                <AutoSuggestField
                  as="textarea"
                  rows={5}
                  entryType="COMPLAINT_SUMMARY"
                  value={complaintDescription}
                  onChange={(val) => {
                    setComplaintDescription(val);
                    markFieldAsEdited("complaintDescription");
                    if (validationErrors.complaintDescription) {
                      setValidationErrors((prev) => {
                        const next = { ...prev };
                        delete next.complaintDescription;
                        return next;
                      });
                    }
                  }}
                  placeholder="Concise structured summary of allegations against respondents, core incident facts, and prayer for police action in minimum words..."
                  inputClassName={`w-full min-h-[120px] px-3.5 py-2.5 text-xs sm:text-sm rounded-lg focus:ring-2 focus:ring-[#0b192c] leading-relaxed overflow-hidden ${
                    validationErrors.complaintDescription
                      ? "border-red-500 bg-red-50"
                      : isAutofilled("complaintDescription")
                      ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100"
                      : "bg-white border-slate-300"
                  }`}
                />
                {validationErrors.complaintDescription && (
                  <p className="text-[11px] text-red-600 mt-0.5">{validationErrors.complaintDescription}</p>
                )}
                <p className="hidden sm:flex text-[11px] text-slate-500 items-center justify-end pt-0.5">
                  <span className="font-mono text-[10px] text-slate-400">{complaintDescription.length} characters</span>
                </p>
              </div>
            </div>

            {/* =========================================================================
                4. EVIDENCE & DIGITAL ATTACHMENTS (ENLARGED PANEL & 20MB LIMIT)
               ========================================================================= */}
            <div id="sec-evidence-upload" className="space-y-2.5 sm:space-y-4 p-2.5 sm:p-6 bg-emerald-50/50 border border-emerald-200 rounded-2xl shadow-2xs">
              <div className="border-b border-emerald-200/80 pb-2 sm:pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2">
                    <Paperclip className="hidden w-4 h-4 text-emerald-700" />
                    <span>{t("4. साक्ष्य एवं डिजिटल संलग्नक", "4. Evidence & Digital Attachments")}</span>
                  </h2>
                  <p className="text-xs text-slate-500">
                    {t("प्रत्येक फ़ाइल 20 MB तक सहायक केस साक्ष्य अपलोड करें (PDF, दस्तावेज़, CCTV वीडियो, ऑडियो, चित्र)", "Upload supporting case evidence up to 20 MB per file (PDF, Docs, CCTV Videos, Audio, Images, Records)")}
                  </p>
                </div>
                {attachments.length > 0 && (
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-white text-emerald-800 border border-emerald-300 self-start sm:self-auto shadow-2xs">
                    {attachments.length} {attachments.length === 1 ? t("फ़ाइल संलग्न", "File Attached") : t("फ़ाइलें संलग्न", "Files Attached")}
                  </span>
                )}
              </div>

              {/* Upload Validation Error Alert */}
              {uploadError && (
                <div className="p-3 bg-red-50 border border-red-300 rounded-xl text-xs text-red-950 flex items-center justify-between gap-2 animate-in fade-in-50">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    <span className="font-semibold">{uploadError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadError(null)}
                    className="text-red-700 hover:text-red-950 p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Upload Progress Bar */}
              {uploadProgress !== null && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-1.5 animate-in fade-in-50">
                  <div className="flex items-center justify-between text-xs font-semibold text-blue-900">
                    <span>Processing &amp; Validating Uploads...</span>
                    <span className="font-mono">{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-blue-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-[#0b192c] h-full transition-all duration-200 rounded-full"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Enlarged Evidence Upload Drag-and-Drop Panel */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingEvidence(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingEvidence(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingEvidence(false);
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    handleFileUpload(e.dataTransfer.files);
                  }
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`relative min-h-[84px] sm:min-h-[190px] border-2 border-dashed rounded-xl sm:rounded-2xl p-3 sm:p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-200 ${
                  isDraggingEvidence
                    ? "border-blue-600 bg-blue-100/70 scale-101 shadow-md"
                    : "border-slate-300 hover:border-blue-500 bg-slate-50/70 hover:bg-blue-50/30"
                }`}
              >
                <div className="hidden sm:flex w-14 h-14 rounded-2xl bg-white border border-slate-200 shadow-xs items-center justify-center mb-3">
                  <Upload className="w-7 h-7 text-blue-600" />
                </div>
                <h3 className="text-sm font-bold text-slate-900 mb-1">
                  Drag and drop evidence files here, or <span className="text-blue-600 underline">browse files</span>
                </h3>


                {/* Formats and Size Limit Badges */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-xl text-[10px]">
                  <span className="hidden px-2 py-0.5 rounded-md font-bold bg-purple-50 text-purple-700 border border-purple-200">
                    PDF, DOC, DOCX
                  </span>
                  <span className="hidden px-2 py-0.5 rounded-md font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    JPG, PNG, WEBP
                  </span>
                  <span className="hidden px-2 py-0.5 rounded-md font-bold bg-amber-50 text-amber-700 border border-amber-200">
                    MP3, WAV, M4A
                  </span>
                  <span className="hidden px-2 py-0.5 rounded-md font-bold bg-blue-50 text-blue-700 border border-blue-200">
                    MP4, AVI, MOV
                  </span>
                  <span className="hidden px-2 py-0.5 rounded-md font-bold bg-slate-100 text-slate-700 border border-slate-200">
                    CSV, TXT
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md font-extrabold bg-red-100 text-red-800 border border-red-300">
                    Max File Size: 20 MB
                  </span>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="*/*"
                onChange={(e) => handleFileUpload(e.target.files)}
                className="hidden"
              />

              {/* Attached Files List */}
              {attachments.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <div className="text-xs font-bold text-slate-700 flex items-center justify-between">
                    <span>Attached Evidence Dossier ({attachments.length} items):</span>
                    <button
                      type="button"
                      onClick={() => setAttachments([])}
                      className="text-red-600 hover:text-red-800 text-xs font-semibold underline cursor-pointer"
                    >
                      Remove All Files
                    </button>
                  </div>

                  <div className="space-y-2">
                    {attachments.map((file) => (
                      <div
                        key={file.id}
                        className="p-3 sm:p-3.5 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2 hover:border-slate-300 transition-colors"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-2">
                          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 shadow-2xs ${
                                file.category === "video"
                                  ? "bg-purple-100 text-purple-700"
                                  : file.category === "audio"
                                  ? "bg-amber-100 text-amber-700"
                                  : file.category === "image"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : file.category === "document"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {file.category === "video" && <Video className="w-4 h-4" />}
                              {file.category === "audio" && <Music className="w-4 h-4" />}
                              {file.category === "image" && <ImageIcon className="w-4 h-4" />}
                              {file.category === "document" && <FileText className="w-4 h-4" />}
                              {file.category === "other" && <File className="w-4 h-4" />}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">{file.name}</p>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 mt-0.5">
                                <span className="uppercase font-bold text-slate-700">{file.category}</span>
                                <span>•</span>
                                <span>{formatFileSize(file.size)}</span>
                                {file.size > 20 * 1024 * 1024 ? (
                                  <span className="text-red-600 font-bold bg-red-50 px-1.5 py-0.5 rounded border border-red-200">
                                    Exceeds 20 MB Limit
                                  </span>
                                ) : (
                                  <span className="text-emerald-700 font-medium bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                                    Within 20 MB Limit
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t border-slate-100 sm:border-t-0">
                            {file.dataUrl && (
                              <button
                                type="button"
                                onClick={() => setPreviewModalFile(file)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
                                title="Instant preview without downloading"
                              >
                                <Eye className="w-3.5 h-3.5 text-blue-600" />
                                <span>Preview</span>
                              </button>
                            )}
                            {file.dataUrl && (
                              <a
                                href={file.dataUrl}
                                download={file.name}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg text-xs font-semibold transition-colors shadow-2xs"
                                title="Download file"
                              >
                                <Download className="w-3.5 h-3.5 text-slate-600" />
                                <span>Download</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveAttachment(file.id)}
                              className="text-slate-400 hover:text-red-600 p-1.5 rounded-lg transition-colors cursor-pointer"
                              title="Remove file"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Audio Preview */}
                        {file.category === "audio" && file.dataUrl && (
                          <div className="pt-1">
                            <audio controls src={file.dataUrl} className="w-full h-8" />
                          </div>
                        )}

                        {/* Video Preview */}
                        {file.category === "video" && file.dataUrl && (
                          <div className="pt-1 max-w-sm">
                            <video controls src={file.dataUrl} className="w-full rounded-lg max-h-48 bg-black" />
                          </div>
                        )}

                        {/* Image Preview */}
                        {file.category === "image" && file.dataUrl && (
                          <div className="pt-1">
                            <img
                              src={file.dataUrl}
                              alt={file.name}
                              className="max-h-36 rounded-lg object-contain border border-slate-200"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* =========================================================================
                5. RUN INTELLIGENCE CHECK (LOCAL ENGINE WITHOUT AI MODEL)
               ========================================================================= */}
            <div id="sec-intel" className="space-y-4 p-2.5 sm:p-6 bg-purple-50/50 border border-purple-200 rounded-2xl shadow-2xs">
              <div className="border-b border-purple-200/80 pb-3 flex flex-row items-center justify-start gap-4">
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2">
                    <Search className="hidden w-4 h-4 text-purple-600" />
                    <span>{t("5. इंटेलिजेंस जांच चलाएं", "5. Run Intelligence Check")}</span>
                  </h2>
                </div>

                {/* Dropdown Format Button */}
                <div className="relative shrink-0" ref={dropdownRef}>
                  <div className="inline-flex rounded-lg shadow-2xs">
                    <button
                      type="button"
                      onClick={() => handleRunIntelCheck("all")}
                      className="min-h-[36px] sm:min-h-0 px-2.5 sm:px-3.5 py-1.5 bg-[#0b192c] hover:bg-slate-900 text-white rounded-l-lg text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors border-r border-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>{intelResult ? t("सभी जांच पुनः चलाएं", "Re-Run All Checks") : t("सभी जांच चलाएं", "Run All Checks")}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIntelDropdownOpen((prev) => !prev)}
                      aria-label={t("जांच प्रकार चुनें", "Select Intelligence Check")}
                      aria-expanded={intelDropdownOpen}
                      className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 px-2 sm:px-2.5 py-1.5 bg-[#0b192c] hover:bg-slate-900 text-white rounded-r-lg text-xs transition-colors flex items-center justify-center cursor-pointer"
                      title="Select Intelligence Check"
                    >
                      <ChevronDown className="w-3.5 h-3.5 text-slate-300" />
                    </button>
                  </div>

                  {intelDropdownOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-30 bg-black/25 backdrop-blur-[1px]"
                        onClick={() => setIntelDropdownOpen(false)}
                        aria-hidden="true"
                      />
                      <div className="absolute right-0 mt-1.5 w-72 sm:w-64 max-h-[60dvh] overflow-y-auto bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 animate-in fade-in-50">
                        <div className="px-3 py-1.5 border-b border-slate-100 text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                          <span>{t("जांच प्रकार चुनें", "Select Check Type")}</span>
                          <span className="text-emerald-700 font-mono text-[9px] bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200">{t("केवल स्थानीय", "Local Only")}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRunIntelCheck("all")}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-left text-xs text-slate-700 hover:bg-blue-50 hover:text-blue-900 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0"></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{t("सभी जांच चलाएं", "Run All Checks")}</div>
                            <div className="text-[10px] text-slate-500 font-normal">{t("भरे गए सभी विवरणों की पूर्ण स्थानीय जांच", "Full local check on all filled fields")}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunIntelCheck("cross")}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-left text-xs text-slate-700 hover:bg-red-50 hover:text-red-900 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-red-600 shrink-0"></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{t("क्रॉस-शिकायत जांच", "Cross-Complaint Check")}</div>
                            <div className="text-[10px] text-slate-500 font-normal">{t("आरोपी / विपक्षी द्वारा दर्ज प्रति-शिकायतें", "Counter complaints by accused / opposite party")}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunIntelCheck("repeat")}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-left text-xs text-slate-700 hover:bg-amber-50 hover:text-amber-900 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0"></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{t("पुनरावृत्ति शिकायतकर्ता जांच", "Repeat Complainant Check")}</div>
                            <div className="text-[10px] text-slate-500 font-normal">{t("मोबाइल और नाम से पिछली शिकायतें जांचें", "Scan past filings by complainant mobile & name")}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunIntelCheck("linked")}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-left text-xs text-slate-700 hover:bg-purple-50 hover:text-purple-900 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-purple-600 shrink-0"></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{t("संबद्ध एवं समान मामले", "Linked & Similar Cases")}</div>
                            <div className="text-[10px] text-slate-500 font-normal">{t("अपराध श्रेणी, घटना स्थल और तथ्य मिलाएं", "Match crime category, incident spot & facts")}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRunIntelCheck("fir")}
                          className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-left text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 font-semibold flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"></span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{t("पूर्व FIR रिकॉर्ड जांच", "Prior FIR Records Check")}</div>
                            <div className="text-[10px] text-slate-500 font-normal">{t("पूर्व ऐतिहासिक FIR रजिस्टर जांचें", "Check prior historical FIR registry")}</div>
                          </div>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Status Display if Check was executed */}
              {intelResult && (
                <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-xs space-y-2.5 animate-in fade-in-50">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIntelTab("cross");
                          setShowIntelModal(true);
                        }}
                        className={`p-2 rounded-lg border text-left transition-all ${
                          intelResult.crossComplaints.length > 0
                            ? "bg-red-50 border-red-200 text-red-900"
                            : "bg-slate-50 border-slate-200 text-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                          <span>Cross-Cases</span>
                          <span className={`px-1.5 py-0.5 rounded-full ${intelResult.crossComplaints.length > 0 ? "bg-red-600 text-white" : "bg-slate-200 text-slate-600"}`}>
                            {intelResult.crossComplaints.length}
                          </span>
                        </div>
                        <p className="text-xs font-bold mt-1">
                          {intelResult.crossComplaints.length > 0 ? "Detected" : "Clean"}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveIntelTab("repeat");
                          setShowIntelModal(true);
                        }}
                        className={`p-2 rounded-lg border text-left transition-all ${
                          intelResult.repeatHistory.totalPreviousComplaints > 0
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : "bg-slate-50 border-slate-200 text-slate-600"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                          <span>Repeat Files</span>
                          <span className={`px-1.5 py-0.5 rounded-full ${intelResult.repeatHistory.totalPreviousComplaints > 0 ? "bg-amber-600 text-white" : "bg-slate-200 text-slate-600"}`}>
                            {intelResult.repeatHistory.totalPreviousComplaints}
                          </span>
                        </div>
                        <p className="text-xs font-bold mt-1">
                          {intelResult.repeatHistory.totalPreviousComplaints > 0 ? `${intelResult.repeatHistory.totalPreviousComplaints} Found` : "First Time"}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveIntelTab("linked");
                          setShowIntelModal(true);
                        }}
                        className="p-2 rounded-lg border bg-slate-50 border-slate-200 text-slate-600 text-left"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                          <span>Linked</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-600">
                            {intelResult.linkedComplaints.length}
                          </span>
                        </div>
                        <p className="text-xs font-bold mt-1">
                          {intelResult.linkedComplaints.length > 0 ? "Links Found" : "No Match"}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveIntelTab("fir");
                          setShowIntelModal(true);
                        }}
                        className="p-2 rounded-lg border bg-slate-50 border-slate-200 text-slate-600 text-left"
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold uppercase">
                          <span>Prior FIRs</span>
                          <span className="px-1.5 py-0.2 rounded-full bg-purple-100 text-purple-700">
                            {intelResult.priorFirs.length}
                          </span>
                        </div>
                        <p className="text-xs font-bold mt-1">
                          {intelResult.priorFirs.length > 0 ? "Records Exist" : "Clean"}
                        </p>
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-[11px] text-slate-500">
                        Checked locally at: {new Date(intelResult.scannedAt).toLocaleTimeString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowIntelModal(true)}
                        className="text-xs text-blue-700 hover:text-blue-900 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <span>View Results Details</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 6. TRANSFER COMPLAINT (CCTNS-aligned; dropdown fields kept as text inputs for now) */}
              <div id="sec-transfer-complaint" className="space-y-3 p-3 sm:p-6 bg-amber-50/40 border border-amber-200 rounded-2xl shadow-2xs">
                <div className="border-b border-amber-200/80 pb-2.5 flex flex-col sm:flex-row sm:items-center justify-start gap-4">
                  <div>
                    <h2 className="text-xs sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2">
                      <span>{t("6. शिकायत स्थानांतरण (Transfer Complaint)", "6. Transfer Complaint")}</span>
                    </h2>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-red-600">*</span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="radio"
                        name="transfer_complaint_flag"
                        checked={isTransferComplaint}
                        onChange={() => setIsTransferComplaint(true)}
                        className="w-4 h-4 text-[#0b192c] focus:ring-[#0b192c]"
                      />
                      <span>Yes</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer">
                      <input
                        type="radio"
                        name="transfer_complaint_flag"
                        checked={!isTransferComplaint}
                        onChange={() => setIsTransferComplaint(false)}
                        className="w-4 h-4 text-[#0b192c] focus:ring-[#0b192c]"
                      />
                      <span>No</span>
                    </label>
                  </div>
                </div>

                {isTransferComplaint && (
                  <div className="p-3.5 sm:p-5 bg-white border border-amber-200 rounded-xl space-y-3 animate-in fade-in-50">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-red-600 mb-1">
                          Office Type <span className="text-red-600">*</span>
                        </label>
                        <select
                          value={transferOfficeType}
                          onChange={(e) => setTransferOfficeType(e.target.value)}
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] font-medium"
                        >
                          <option value="">Select</option>
                          <option value="Police Station">Police Station</option>
                          <option value="Transferred to other state">Transferred to other state</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-red-600 mb-1">
                          Transfer District <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={transferDistrict}
                          onChange={(e) => setTransferDistrict(e.target.value)}
                          placeholder="e.g. Panchkula"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-red-600 mb-1">
                          Transfer to Police Station / Office <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={transferPoliceStation}
                          onChange={(e) => setTransferPoliceStation(e.target.value)}
                          placeholder="Enter Police Station / Office"
                          className="w-full h-10 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-red-600 mb-1">
                        Transfer Reason <span className="text-red-600">*</span>
                      </label>
                      <AutoResizeTextarea
                        minRows={2}
                        value={transferReason}
                        onChange={(e) => setTransferReason(e.target.value)}
                        placeholder="Enter reason for transferring the complaint..."
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#0b192c] resize-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {canAssignEo ? (
                <div id="sec-assign-eo" className="p-3 sm:p-5 bg-teal-50/60 border border-teal-200 rounded-2xl shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-start gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0">
                      <h2 className="text-xs sm:text-base font-bold text-[#0b192c] dark:text-slate-100 uppercase tracking-wide flex items-center gap-2 whitespace-nowrap shrink-0">
                        <UserCheck className="hidden w-4 h-4 text-teal-700" />
                        <span>{t("7. जांच अधिकारी (EO) आवंटित करें", "7. Assign EO")}</span>
                      </h2>

                      {showTargetStationPicker && targetStationOptions.length > 0 && (
                        <div className="w-full sm:w-64 shrink-0">
                          <select
                            value={selectedTargetStation}
                            onChange={(e) => {
                              setSelectedTargetStation(e.target.value);
                              setSelectedEoId("");
                            }}
                            aria-label={t("थाना / कार्यालय चुनें", "Select Station / Office")}
                            title={t("थाना / कार्यालय चुनें (वैकल्पिक)", "Select Station / Office (Optional)")}
                            className="w-full min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 font-semibold text-slate-800 cursor-pointer"
                          >
                            <option value="">{t("चुनें", "Select")}</option>
                            {targetStationOptions.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {/* Enquiry Officer Selection */}
                      {(() => {
                        const sortedEoRoster = sortOfficersByRankAndName(eoRoster);
                        const activeEo = sortedEoRoster.find((eo) => eo.id === selectedEoId);
                        const triggerText = activeEo
                          ? formatOfficerLabel(activeEo.rank, activeEo.name)
                          : eoRosterLoading
                          ? t("थाना अधिकारी लोड हो रहे हैं…", "Loading station officers…")
                          : eoRosterError ||
                            (sortedEoRoster.length
                              ? t("जांच अधिकारी चुनें (वैकल्पिक)", "Select EO (Optional)")
                              : t("इस थाने में कोई सक्रिय EO/IO नहीं", "No active EO/IO at this station"));

                        return (
                          <div className="relative w-full sm:w-80">
                            <button
                              type="button"
                              aria-label={t("जांच अधिकारी चुनें", "Select Enquiry Officer")}
                              aria-haspopup="listbox"
                              aria-expanded={showEoDropdown}
                              onClick={() => setShowEoDropdown((prev) => !prev)}
                              className="w-full min-h-[38px] sm:min-h-[40px] px-2.5 sm:px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 font-semibold text-slate-800 flex items-center justify-between gap-2 text-left cursor-pointer"
                            >
                              <span className={activeEo ? "text-slate-900 truncate" : "text-slate-500 truncate"}>
                                {triggerText}
                              </span>
                              <ChevronDown
                                className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                                  showEoDropdown ? "rotate-180" : ""
                                }`}
                              />
                            </button>

                            {showEoDropdown && (
                              <>
                                <div
                                  className="fixed inset-0 z-30"
                                  onClick={() => setShowEoDropdown(false)}
                                />
                                <div
                                  role="listbox"
                                  aria-label={t("जांच अधिकारी चुनें", "Select Enquiry Officer")}
                                  className="absolute left-0 right-0 bottom-full mb-1.5 z-50 max-h-60 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-xl py-1 divide-y divide-slate-100"
                                >
                                  <button
                                    type="button"
                                    role="option"
                                    aria-selected={!selectedEoId}
                                    onClick={() => {
                                      setSelectedEoId("");
                                      setShouldAssignEoNow(false);
                                      setShowEoDropdown(false);
                                    }}
                                    className={`w-full px-3 py-1.5 text-left text-xs font-medium flex items-center justify-between hover:bg-slate-50 cursor-pointer ${
                                      !selectedEoId ? "bg-teal-50 text-teal-900 font-bold" : "text-slate-500"
                                    }`}
                                  >
                                    <span>{t("जांच अधिकारी चुनें (वैकल्पिक)", "Select EO (Optional)")}</span>
                                  </button>
                                  {sortedEoRoster.map((eo) => {
                                    const label = formatOfficerLabel(eo.rank, eo.name);
                                    const isSelected = selectedEoId === eo.id;
                                    return (
                                      <button
                                        key={eo.id}
                                        type="button"
                                        role="option"
                                        aria-selected={isSelected}
                                        onClick={() => {
                                          setSelectedEoId(eo.id);
                                          setShouldAssignEoNow(true);
                                          setShowEoDropdown(false);
                                        }}
                                        className={`w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-teal-50/70 transition-colors cursor-pointer ${
                                          isSelected ? "bg-teal-50 text-teal-900 font-bold" : "text-slate-800 font-semibold"
                                        }`}
                                      >
                                        <span className="truncate">{label}</span>
                                        {isSelected && <Check className="w-4 h-4 text-teal-700 shrink-0" />}
                                      </button>
                                    );
                                  })}
                                </div>
                              </>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSelectedEoId("");
                        setShouldAssignEoNow(false);
                        setShowEoDropdown(false);
                      }}
                      className="shrink-0 h-9 px-3 text-xs font-semibold border-slate-300 text-slate-700 hover:bg-white cursor-pointer"
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              ) : isMhc ? (
                <div id="sec-assign-eo-notice" className="p-3 sm:p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-600 shadow-2xs">
                  <div className="flex items-center gap-2.5">
                    <UserCheck className="w-4 h-4 text-slate-500 shrink-0" />
                    <div>
                      <span className="font-bold text-slate-800 block text-xs">{t("6. जांच अधिकारी आवंटन (PPR नियम 22.48)", "6. Enquiry Officer Allocation (PPR Rule 22.48)")}</span>
                      <span className="text-[11px] text-slate-500">{t("MHC द्वारा EO/IO आवंटित नहीं किया जा सकता। समीक्षा के बाद SHO द्वारा आवंटन किया जाएगा।", "MHC cannot assign EO/IO. Allocation will be made by SHO upon review.")}</span>
                    </div>
                  </div>
                  <span className="font-bold text-amber-800 bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-full text-[10px] shrink-0 self-start sm:self-auto">
                    {t("SHO आवंटन लंबित", "Pending SHO Allocation")}
                  </span>
                </div>
              ) : null}

            {/* =========================================================================
                7. STATUTORY CERTIFICATION & FORM SUBMISSION
               ========================================================================= */}
            <div id="sec-submission" className="space-y-2 p-2.5 sm:py-3 sm:px-5 bg-slate-100/70 border border-slate-200 rounded-2xl shadow-2xs">

              {/* Validation Errors Alert Banner */}
              {Object.keys(validationErrors).length > 0 && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2.5 animate-in fade-in-50">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">{t("पंजीकरण से पहले कृपया हाइलाइट किए गए अनिवार्य फ़ील्ड ठीक करें:", "Please correct the highlighted mandatory fields before registering:")}</p>
                    <ul className="list-disc pl-4 mt-1 space-y-0.5 text-[11px] text-red-700 font-medium">
                      {Object.entries(validationErrors).map(([key, msg]) => (
                        <li key={key}>{msg}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Bottom Action Buttons — Mobile View Only */}
              <div className="pt-2 flex flex-col gap-2.5 sm:hidden">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={isSubmitting || isFormSubmitted}
                  isLoading={isSubmitting}
                  className="min-h-[44px] w-full justify-center text-sm font-bold bg-[#1d4ed8] hover:bg-[#1e40af] text-white rounded-xl py-3 shadow-sm transition-all active:scale-98 cursor-pointer disabled:pointer-events-none disabled:opacity-50"
                >
                  {canAssignEo && shouldAssignEoNow
                    ? t("पुष्टि करें, दर्ज करें और EO आवंटित करें", "Confirm, Register & Assign EO")
                    : t("पुष्टि करें और शिकायत दर्ज करें", "Confirm & Register Complaint")}
                </Button>

                <div className="grid grid-cols-2 gap-2.5 w-full">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleOpenPreviewOnly}
                    className="min-h-[44px] w-full justify-center text-sm font-semibold bg-white border-slate-400 text-slate-900 hover:bg-slate-50 rounded-xl py-2.5 cursor-pointer"
                  >
                    {t("पूर्वावलोकन", "Preview")}
                  </Button>

                  <Link href="/complaints" className="w-full">
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      className="min-h-[44px] w-full justify-center text-sm font-semibold bg-white border-slate-400 text-slate-900 hover:bg-slate-50 rounded-xl py-2.5 cursor-pointer"
                    >
                      {t("रद्द करें", "Cancel")}
                    </Button>
                  </Link>
                </div>
              </div>

              {/* Bottom Action Buttons — Desktop / Tablet */}
              <div className="hidden sm:flex flex-row items-center justify-between gap-3">
                <Link href="/complaints" className="w-auto">
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    className="text-xs font-semibold gap-1.5 w-auto"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {t("रद्द करें और वापस जाएं", "Cancel & Return")}
                  </Button>
                </Link>

                <div className="flex flex-row items-center gap-2.5 w-auto justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={handleOpenPreviewOnly}
                    className="text-sm font-bold gap-2 border-slate-300 text-slate-800 hover:bg-slate-100 w-auto px-5 py-2.5 shadow-xs transition-all active:scale-98 cursor-pointer"
                  >
                    <Eye className="w-4 h-4 text-blue-600" />
                    {t("पूर्वावलोकन", "Preview")}
                  </Button>

                  <Button
                    type="submit"
                    variant="danger"
                    size="lg"
                    disabled={isSubmitting || isFormSubmitted}
                    isLoading={isSubmitting}
                    className="text-sm font-bold gap-2 bg-[#b8001f] hover:bg-[#990000] w-auto px-6 py-2.5 shadow-md transition-all active:scale-98 cursor-pointer disabled:pointer-events-none disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {canAssignEo && shouldAssignEoNow
                      ? t("पुष्टि करें, दर्ज करें और EO आवंटित करें", "Confirm, Register & Assign EO")
                      : t("पुष्टि करें और शिकायत दर्ज करें", "Confirm & Register Complaint")}
                  </Button>
                </div>
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Central Database Intelligence Check Modal */}
      {showIntelModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs animate-in fade-in-50">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-300 overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 py-3 sm:px-5 sm:py-4 bg-[#0b192c] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-400 text-slate-950 flex items-center justify-center font-bold shrink-0">
                  <Search className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-amber-300">
                      Intelligence Scan
                    </span>
                    {intelResult?.hasAlerts && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold bg-red-600 text-white rounded">
                        ALERTS FOUND
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                    Cross-Complaints &amp; Prior Records
                  </h3>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close intelligence scan"
                onClick={() => setShowIntelModal(false)}
                className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-8 sm:h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scanned Summary Bar */}
            <div className="px-4 py-2 sm:px-5 sm:py-2.5 bg-slate-100 border-b border-slate-200 text-xs flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700">
              <span>
                <strong className="text-slate-900">Complainant:</strong>{" "}
                {complainants[0]?.name || "Not entered"}
                {complainants[0]?.mobile ? ` (${complainants[0].mobile})` : ""}
              </span>
              <span>
                <strong className="text-slate-900">Accused:</strong>{" "}
                {isAccusedKnown ? accusedList[0]?.name || "Not entered" : "Unknown"}
              </span>
              {incidentPlace && (
                <span>
                  <strong className="text-slate-900">Location:</strong> {incidentPlace}
                </span>
              )}
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1 max-h-[60vh]">
              {/* CROSS COMPLAINTS VIEW */}
              {(activeIntelTab === "cross" || activeIntelTab === "all") && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-red-950 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Cross-Complaints</span>
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0">
                      {intelResult?.crossComplaints.length || 0} found
                    </span>
                  </div>

                  {intelResult && intelResult.crossComplaints.length > 0 ? (
                    <div className="space-y-2">
                      {intelResult.crossComplaints.map((match) => (
                        <div
                          key={match.existingComplaint.id}
                          className="p-3 bg-red-50/70 border border-red-200 rounded-xl space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-red-900">
                              {match.existingComplaint.complaintNumber}
                            </span>
                            <span className="text-[10px] bg-red-200 text-red-900 px-2 py-0.5 rounded font-bold">
                              Severity: {match.severity}
                            </span>
                          </div>
                          <p className="text-slate-700 text-[11px] leading-relaxed">
                            <strong>Opposite Complainant:</strong> {match.existingComplaint.complainantName} (Mob:{" "}
                            {match.existingComplaint.complainantMobile})<br />
                            <strong>Allegation:</strong> {match.existingComplaint.incidentDetails}
                          </p>
                          <div className="flex items-center justify-between pt-1 border-t border-red-200/60">
                            <span className="text-[10px] text-slate-500">
                              Status: <strong>{match.existingComplaint.status}</strong> • EO:{" "}
                              {match.existingComplaint.assignedEoName || "Unassigned"}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setLinkedComplaintNo(match.existingComplaint.complaintNumber);
                                setIsCrossCaseTagged(true);
                                setShowIntelModal(false);
                              }}
                              className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-[11px] font-bold transition-colors"
                            >
                              Tag as Cross-Case
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 text-xs text-center">
                      No cross-complaints found.
                    </div>
                  )}
                </div>
              )}

              {/* REPEAT COMPLAINANT HISTORY */}
              {(activeIntelTab === "repeat" || activeIntelTab === "all") && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>Previous Complaints</span>
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0">
                      {intelResult?.repeatHistory.totalPreviousComplaints || 0} found
                    </span>
                  </div>

                  {intelResult && intelResult.repeatHistory.totalPreviousComplaints > 0 ? (
                    <div className="space-y-2">
                      <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs space-y-1">
                        <p className="font-bold text-amber-900">
                          {intelResult.repeatHistory.riskLevel === "FREQUENT_COMPLAINANT"
                            ? "⚠️ Frequent Complainant Alert (3+ complaints on record)"
                            : "Prior Complaints Recorded"}
                        </p>
                        <p className="text-[11px] text-amber-800">
                          Total past complaints registered:{" "}
                          <strong>{intelResult.repeatHistory.totalPreviousComplaints}</strong>
                        </p>
                      </div>

                      {intelResult.repeatHistory.complaints?.map((c: ComplaintItem) => (
                        <div
                          key={c.id}
                          className="p-3 bg-white border border-slate-200 rounded-xl space-y-1 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-slate-900">{c.complaintNumber}</span>
                            <span className="text-[10px] text-slate-500">{c.status}</span>
                          </div>
                          <p className="text-[11px] text-slate-600 line-clamp-2">{c.incidentDetails}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 text-xs text-center">
                      No prior complaints found for this complainant.
                    </div>
                  )}
                </div>
              )}

              {/* LINKED COMPLAINTS VIEW */}
              {(activeIntelTab === "linked" || activeIntelTab === "all") && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                      <Link2 className="w-4 h-4 text-blue-600 shrink-0" />
                      <span>Linked Complaints</span>
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0">
                      {intelResult?.linkedComplaints.length || 0} found
                    </span>
                  </div>

                  {intelResult && intelResult.linkedComplaints.length > 0 ? (
                    <div className="space-y-2">
                      {intelResult.linkedComplaints.map((match) => (
                        <div
                          key={match.existingComplaint.id}
                          className="p-3 bg-blue-50/70 border border-blue-200 rounded-xl space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-blue-900">
                              {match.existingComplaint.complaintNumber}
                            </span>
                            <span className="text-[10px] bg-blue-200 text-blue-900 px-2 py-0.5 rounded font-bold">
                              Similarity: {match.similarityScore}%
                            </span>
                          </div>
                          <p className="text-slate-700 text-[11px] leading-relaxed">
                            <strong>Complainant:</strong> {match.existingComplaint.complainantName} (
                            {formatDate(match.existingComplaint.createdAt)})
                            <br />
                            <strong>Summary:</strong> {match.summary || match.existingComplaint.incidentDetails}
                            {match.matchedOn?.length > 0 && (
                              <>
                                <br />
                                <strong>Matched On:</strong> {match.matchedOn.join(", ")}
                              </>
                            )}
                          </p>
                          <div className="flex items-center justify-between pt-1 border-t border-blue-200/60">
                            <span className="text-[10px] text-slate-500">
                              Status: <strong>{match.existingComplaint.status}</strong> • PS:{" "}
                              {match.existingComplaint.policeStation}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setLinkedComplaintNo(match.existingComplaint.complaintNumber);
                                setShowIntelModal(false);
                              }}
                              className="px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              Link This Case
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 text-xs text-center">
                      No related complaints found.
                    </div>
                  )}
                </div>
              )}

              {/* PRIOR FIRS VIEW */}
              {(activeIntelTab === "fir" || activeIntelTab === "all") && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-purple-950 dark:text-purple-200 flex items-center gap-1.5">
                      <FileCheck2 className="w-4 h-4 text-purple-600 shrink-0" />
                      <span>Prior FIRs</span>
                    </h4>
                    <span className="text-[11px] text-slate-500 font-medium whitespace-nowrap shrink-0">
                      {intelResult?.priorFirs.length || 0} found
                    </span>
                  </div>

                  {intelResult && intelResult.priorFirs.length > 0 ? (
                    <div className="space-y-2">
                      {intelResult.priorFirs.map((match) => (
                        <div
                          key={`${match.fir.id}-${match.partyRole}`}
                          className="p-3 bg-purple-50/70 border border-purple-200 rounded-xl space-y-1.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold text-purple-950">
                              FIR {match.fir.firNumber} ({match.fir.policeStation})
                            </span>
                            <span className="text-[10px] bg-purple-200 text-purple-900 px-2 py-0.5 rounded font-bold">
                              {match.partyRole.replace(/_/g, " ")}
                            </span>
                          </div>
                          <p className="text-slate-700 text-[11px] leading-relaxed">
                            <strong>Sections:</strong> {match.fir.sectionsOfLaw} •{" "}
                            <strong>Date:</strong> {formatDate(match.fir.registrationDate)}
                            <br />
                            <strong>Match Reason:</strong> {match.reason}
                            <br />
                            <strong>Brief:</strong> {match.fir.incidentBrief}
                          </p>
                          <div className="flex items-center justify-between pt-1 border-t border-purple-200/60 text-[10px] text-slate-600">
                            <span>Status: <strong>{match.fir.status}</strong></span>
                            <span>District: {match.fir.district}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 text-xs text-center">
                      No matching prior FIRs found.
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-4 py-2.5 sm:px-5 sm:py-3 bg-slate-100 border-t border-slate-200 flex items-center justify-end sm:justify-between gap-2">
              <span className="hidden sm:inline text-[11px] text-slate-500">
                PPR Rule 22.48
              </span>
              <Button size="sm" variant="outline" onClick={() => setShowIntelModal(false)} className="text-xs whitespace-nowrap min-h-[44px] sm:min-h-0 px-4">
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* INSTANT DOCUMENT & MEDIA PREVIEW MODAL (BINA DOWNLOAD KRE) */}
      {previewModalFile && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in-50"
          onClick={() => setPreviewModalFile(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-3.5 bg-[#0b192c] text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-600/30 text-amber-400 flex items-center justify-center shrink-0">
                  <Eye className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-sm text-white truncate max-w-md">
                    {previewModalFile.name}
                  </h3>
                  <div className="flex items-center gap-2 text-[10px] text-slate-300">
                    <span className="uppercase font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">
                      {previewModalFile.category}
                    </span>
                    <span>• Instant Preview (No Download Required)</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {previewModalFile.dataUrl && (
                  <a
                    href={previewModalFile.dataUrl}
                    download={previewModalFile.name}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModalFile(null)}
                  className="p-1.5 text-white hover:text-white hover:bg-white/10 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Content Body */}
            <div className="p-3 sm:p-5 overflow-y-auto max-h-[80vh] flex flex-col items-center justify-center bg-slate-100 min-h-[420px]">
              {/* 1. Missing or Empty dataUrl Fallback */}
              {!previewModalFile.dataUrl ? (
                <div className="w-full max-w-md p-8 bg-white rounded-2xl shadow-md border border-slate-200 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                    <FileText className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="font-bold text-base text-slate-900">{previewModalFile.name}</h4>
                    <p className="text-xs text-slate-500 mt-1">
                      This document is sealed in the station evidence docket. Direct inline data stream is preserved in complaint attachments.
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg text-[11px] text-slate-600 border border-slate-200">
                    Category: <span className="font-bold uppercase text-slate-800">{previewModalFile.category}</span>
                  </div>
                </div>
              ) : previewModalFile.category === "image" ||
                previewModalFile.name.toLowerCase().match(/\.(jpe?g|png|webp|gif|bmp|svg)$/) ||
                previewModalFile.dataUrl.startsWith("data:image/") ? (
                /* 2. Image Evidence Preview */
                <div className="w-full flex flex-col items-center justify-center gap-3">
                  <img
                    src={previewModalFile.dataUrl}
                    alt={previewModalFile.name}
                    className="max-h-[72vh] w-auto max-w-full rounded-xl object-contain shadow-md bg-white border border-slate-200"
                  />
                  <div className="flex items-center gap-2">
                    <a
                      href={previewModalFile.dataUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-2xs"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Open Full Size</span>
                    </a>
                  </div>
                </div>
              ) : previewModalFile.category === "video" ||
                previewModalFile.name.toLowerCase().match(/\.(mp4|mov|avi|mkv|webm|3gp)$/) ||
                previewModalFile.dataUrl.startsWith("data:video/") ? (
                /* 3. Video Evidence Preview */
                <div className="w-full flex items-center justify-center">
                  <video
                    controls
                    autoPlay
                    src={previewModalFile.dataUrl}
                    className="max-h-[72vh] w-full rounded-xl bg-black shadow-md"
                  />
                </div>
              ) : previewModalFile.category === "audio" ||
                previewModalFile.name.toLowerCase().match(/\.(mp3|wav|m4a|ogg|aac|flac|wma)$/) ||
                previewModalFile.dataUrl.startsWith("data:audio/") ? (
                /* 4. Audio Evidence Preview */
                <div className="w-full max-w-lg p-6 bg-white rounded-2xl shadow-md border border-slate-200 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                    <Music className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-slate-900">{previewModalFile.name}</h4>
                    <p className="text-xs text-slate-500">Audio Statement / Call Recording</p>
                  </div>
                  <audio controls autoPlay src={previewModalFile.dataUrl} className="w-full pt-2" />
                </div>
              ) : previewModalFile.name.toLowerCase().endsWith(".pdf") ||
                previewModalFile.dataUrl.startsWith("data:application/pdf") ? (
                /* 5. PDF Document Preview (Native Blob URL Object + Embed + Direct Tab Action) */
                <div className="w-full h-[76vh] bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col">
                  <div className="px-4 py-2 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs text-slate-700">
                    <span className="font-bold truncate">PDF Document Viewer • {previewModalFile.name}</span>
                    <div className="flex items-center gap-2">
                      <a
                        href={previewBlobUrl || previewModalFile.dataUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold flex items-center gap-1 transition-colors shadow-2xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in New Tab</span>
                      </a>
                    </div>
                  </div>
                  <div className="w-full h-full relative bg-slate-100 flex items-center justify-center">
                    <iframe
                      src={previewBlobUrl || previewModalFile.dataUrl}
                      title={previewModalFile.name}
                      className="w-full h-full border-0 rounded-b-xl"
                    />
                  </div>
                </div>
              ) : previewModalFile.dataUrl.startsWith("data:text/") ? (
                /* 6. Text Document Preview */
                <div className="w-full h-[74vh] bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden flex flex-col">
                  <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 truncate">Text Document Content</span>
                    <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
                      Plain Text
                    </span>
                  </div>
                  <div className="p-4 overflow-y-auto flex-1 font-mono text-xs whitespace-pre-wrap text-slate-800 bg-white">
                    {(() => {
                      try {
                        const base64Index = previewModalFile.dataUrl.indexOf(";base64,");
                        if (base64Index !== -1) {
                          const base64 = previewModalFile.dataUrl.slice(base64Index + 8);
                          return decodeURIComponent(escape(atob(base64)));
                        }
                        return previewModalFile.dataUrl;
                      } catch {
                        return "Unable to decode text stream directly.";
                      }
                    })()}
                  </div>
                </div>
              ) : (
                /* 7. Office / Word / Excel / Generic Document Preview Dossier Card */
                <div className="w-full max-w-lg p-6 sm:p-8 bg-white rounded-2xl shadow-md border border-slate-200 text-center space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-blue-100 text-blue-700 flex items-center justify-center mx-auto shadow-xs">
                    <FileText className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="font-bold text-base text-slate-900">{previewModalFile.name}</h4>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Official document uploaded and sealed into the complaint evidence dossier.
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl text-left text-xs space-y-1.5 border border-slate-200">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">File Type:</span>
                      <span className="font-bold uppercase text-slate-800">
                        {previewModalFile.name.split(".").pop() || "Document"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500">Evidence Status:</span>
                      <span className="font-bold text-emerald-700">Sealed in Station Docket</span>
                    </div>
                  </div>
                  <div className="flex items-center justify-center gap-2.5 pt-2">
                    <a
                      href={previewModalFile.dataUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
                    >
                      <Eye className="w-4 h-4" />
                      <span>Open in Browser</span>
                    </a>
                    <a
                      href={previewModalFile.dataUrl}
                      download={previewModalFile.name}
                      className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download File</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>Instant Docket Evidence Viewer • Haryana Police CMS</span>
              <button
                type="button"
                onClick={() => setPreviewModalFile(null)}
                className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md font-semibold transition-colors"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Complaint Pre-Registration Verification & Auto-Preview Modal */}
      <ComplaintVerificationModal
        isOpen={showVerificationModal}
        previewData={previewVerificationData}
        isSubmitting={isSubmitting}
        onEdit={() => setShowVerificationModal(false)}
        onSubmit={handleFinalSubmit}
        readOnlyPreview={isReadOnlyPreview}
      />
    </div>
  );
}
