"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  Search,
  Upload,
  Trash2,
  Calendar,
  Clock,
  User,
  MapPin,
  ClipboardList,
  CheckCircle2,
  AlertCircle,
  FileText,
  Eye,
  Camera,
  Plus,
  RefreshCw,
  Printer,
  Save,
  ArrowLeft,
} from "lucide-react";
import {
  UidbFormData,
  DEFAULT_UIDB_FORM,
  UidbUploadedPhoto,
  InformantIdEntry,
  DECEASED_RELATION_TYPES,
  DECEASED_ID_TYPES,
  DECEASED_RELIGIONS,
  DECEASED_CATEGORIES,
  DECEASED_OCCUPATIONS,
} from "@/types/uidb";
import { COUNTRY_OF_ORIGIN_OPTIONS } from "@/components/fir/firDropdownConstants";
import { RegistrationService } from "@/services/registrationService";
import { compressImage } from "@/utils/imageCompressor";
import { useLanguage } from "@/context/LanguageContext";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import type { GeneralDiaryRecord } from "@/types/generalDiary";
import { useAuth } from "@/context/AuthContext";

interface UidbRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialData?: Partial<UidbFormData> | null;
  onSave: (data: UidbFormData) => void;
  /** Open the printable I.I.F.-X preview without saving the record. */
  onPrint?: (data: UidbFormData) => void;
}

const UIDB_DRAFT_KEY = "cms_uidb_registration_draft_v1";

function readUidbDraft(): { savedAt?: string; values?: Partial<UidbFormData> } | null {
  try {
    const raw = typeof window !== "undefined" ? localStorage.getItem(UIDB_DRAFT_KEY) : null;
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const FIRST_NAME_SUGGESTIONS = [
  "RAJNISH",
  "ram",
  "RAHUL",
  "ranvijay",
  "rajender",
  "RAVI",
  "Rajbir",
  "rakesh",
  "Ravinder",
  "Ranjor",
  "Suresh",
  "Amit",
  "Manoj",
  "Vikas",
];

const CASE_TYPE_OPTIONS = [
  "Death due to Accident",
  "Death due to Acid Throwing",
  "Death due to Aeroplane Crash/ Accident",
  "Death due to Animal Bite",
  "Death due to Avalanche",
  "Death due to Bomb Blast",
  "Death due to Building Collapse",
  "Death due to Burning",
  "Death due to Consumption of illicit liquor",
  "Death due to Drowning",
  "Death due to Electric Shock",
  "Death due to Gas Cylinder Blast",
  "Death due to Hanging",
  "Dacoity Operations or other raids",
  "Other Unnatural Death",
];

const SOURCE_OF_INFO_OPTIONS = [
  "ACS (H)",
  "ADGP (HR&Lit)",
  "ADGP L&O",
  "Anonymos/Informer/Tip/Source Report",
  "AWBI",
  "CBI",
  "Chief Secrectary (H)",
  "CID (H)",
  "Citizen Service Center",
  "Citizen/General Public",
  "CM Office",
  "Court",
  "CPs",
  "CVO (P) Haryana",
  "DC Office",
  "DCPs",
  "DGP Office",
  "Haryana Gau Seva Ayog",
  "Haryana Human Right Commission",
  "Haryana Minority Commission",
  "Haryana SC/ST Commission",
  "Haryana SCPCR",
  "Haryana Women Commission",
  "HSEnB",
  "HSNCB (H)",
  "IB",
  "IGP L&O",
  "LOKAYUKTA (H)",
  "MEA (GOI)",
  "MHA (GOI)",
  "Ministers-Speaker (Center/State)",
  "MP/MLA",
  "National Human Rights Commission",
  "National Minority Commission",
  "National SC / ST Commission",
  "National Women Commission",
  "NCPCR",
  "NCSK",
  "NIA",
  "Office of Army and Paramilitary",
  "Other Govt. Offices",
  "Other Police Stations",
  "Other State DGP",
  "Others",
  "Police Control Room",
  "President Office",
  "Prime minister office",
  "PRISON (H)",
  "Range Office - ADGP/IGP",
  "Samadhan Parakoshth",
  "SCB (H)",
  "SP Office",
  "SP/L&O",
  "SP/WS",
  "SPCA",
  "Suo-Moto (Newspaper/Social Media/Internet etc)",
  "SV&ACB (H)",
];

const DIRECTION_OPTIONS = [
  "NORTH",
  "EAST",
  "WEST",
  "SOUTH",
  "NORTH-EAST",
  "NORTH-WEST",
  "SOUTH-EAST",
  "SOUTH-WEST",
];

const OFFICER_OPTIONS = [
  "Lalit Kumar (I (Inspector))-53175",
  "Ravinder Singh (SI)",
  "Balwant Singh (SI)",
  "Balwinder Kaur (W/SI)",
  "Jaswinder Singh (ASI)",
  "Dharampal (ASI)",
  "Ishwar Singh (ASI)",
  "Joginder Singh (SI)",
  "Jagdish Chander (HC)",
  "Gurmeet Singh (HC)",
  "Sandeep Singh (ASI)",
  "Rajesh Kumar (SI)",
];

const SAMPLE_GD_RECORDS = [
  {
    gdNo: "007",
    gdType: "UIDB/Identified Dead Body",
    dateTime: "22/04/2019 15:16",
    officer: "Lalit Kumar (Inspector)",
    subject: "Information regarding dead body lying near NH-22 bridge",
    brief: "Received telephonic information from citizen Rajnish about unknown male body lying in ditch.",
  },
  {
    gdNo: "012",
    gdType: "UIDB/Identified Dead Body",
    dateTime: "20/04/2019 09:40",
    officer: "Ravinder Singh (SI)",
    subject: "Dead body found near canal syphon",
    brief: "Patrol party reported unknown body in water canal.",
  },
  {
    gdNo: "018",
    gdType: "General Information",
    dateTime: "18/04/2019 18:30",
    officer: "Balwant Singh (SI)",
    subject: "Accidental casualty at Railway track",
    brief: "Information from Station Master regarding rail run-over.",
  },
];

export function UidbRegistrationModal({
  isOpen,
  onClose,
  initialData,
  onSave,
  onPrint,
}: UidbRegistrationModalProps) {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const [formData, setFormData] = useState<UidbFormData>(() => {
    return {
      ...DEFAULT_UIDB_FORM,
      district: currentUser?.district || DEFAULT_UIDB_FORM.district,
      stationName: currentUser?.stationName || DEFAULT_UIDB_FORM.stationName,
      ...initialData,
      id: initialData?.id || `uidb_${Date.now()}`,
    };
  });

  useEffect(() => {
    if (!isOpen || initialData) return;
    if (currentUser?.district || currentUser?.stationName) {
      setFormData((prev) => ({
        ...prev,
        district: currentUser.district || prev.district,
        stationName: currentUser.stationName || prev.stationName,
      }));
    }
  }, [isOpen, initialData, currentUser?.district, currentUser?.stationName]);

  // Active main tab
  const [activeTab, setActiveTab] = useState<
    | "general"
    | "informant"
    | "deceased"
    | "deadBody"
    | "identifier"
    | "unnatural"
  >("general");

  // Informant Subtab
  const [informantSubTab, setInformantSubTab] = useState<"personal" | "address" | "other">("personal");

  // Deceased Person Subtab (CCTNS 4-tab layout)
  const [deceasedSubTab, setDeceasedSubTab] = useState<"personal" | "address" | "other" | "physical">("personal");
  const [physicalInnerTab, setPhysicalInnerTab] = useState<"base" | "general" | "clothes" | "marks">("base");
  const [newDeceasedIdType, setNewDeceasedIdType] = useState("");
  const [newDeceasedIdNo, setNewDeceasedIdNo] = useState("");

  // Dead Body Subtab
  const [deadBodySubTab, setDeadBodySubTab] = useState<"condition" | "age" | "photos">("condition");

  // Autocomplete state for informant first name
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);

  // New ID entry inputs for informant
  const [newIdType, setNewIdType] = useState("");
  const [newIdNo, setNewIdNo] = useState("");

  // GD Search Popup state
  const [gdSearchModalOpen, setGdSearchModalOpen] = useState(false);
  const [selectedGdRow, setSelectedGdRow] = useState<string>("");
  const [gdEntries, setGdEntries] = useState<GeneralDiaryRecord[]>([]);
  const [gdLoading, setGdLoading] = useState(false);
  const [gdSearchNo, setGdSearchNo] = useState("");
  const [gdSearchType, setGdSearchType] = useState("");
  const [gdSearchFrom, setGdSearchFrom] = useState("");
  const [gdSearchTo, setGdSearchTo] = useState("");
  const [gdSearchOfficer, setGdSearchOfficer] = useState("");

  useEffect(() => {
    if (!gdSearchModalOpen) return;
    let cancelled = false;
    const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    setGdSearchNo(formData.gdNumber || "");
    setGdSearchFrom(todayIst);
    setGdSearchTo(todayIst);
    setGdLoading(true);
    GeneralDiaryService.getEntries({
      policeStation: currentUser?.stationName || undefined,
    })
      .then((rows) => {
        if (cancelled) return;
        setGdEntries(rows);
        if (rows.length > 0) setSelectedGdRow(rows[0].id);
      })
      .catch(() => {
        if (!cancelled) setGdEntries([]);
      })
      .finally(() => {
        if (!cancelled) setGdLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [gdSearchModalOpen, currentUser?.stationName]);

  const filteredGdEntries = gdEntries.filter((row) => {
    const q = gdSearchNo.trim().toLowerCase();
    if (q) {
      const gdNum = String(row.gdNumber || "").toLowerCase();
      const seq = String(row.sequencePerDay ?? "");
      const normalizedNum = gdNum.replace(/^0+/, "");
      const normalizedQ = q.replace(/^0+/, "");
      if (
        !gdNum.includes(q) &&
        !(normalizedQ && normalizedNum.includes(normalizedQ)) &&
        seq !== normalizedQ
      ) {
        return false;
      }
    }
    if (gdSearchType && row.typeDisplay !== gdSearchType) return false;
    if (gdSearchOfficer && row.entryForOfficer?.name !== gdSearchOfficer) return false;
    const rawDate = (row.activityDateTime || row.officialCreationTimestamp || "").slice(0, 10);
    const dmy = rawDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    const rowDate = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : rawDate;
    if (gdSearchFrom && rowDate && rowDate < gdSearchFrom) return false;
    if (gdSearchTo && rowDate && rowDate > gdSearchTo) return false;
    return true;
  });

  // Photo Upload Popup state
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [newPhotoSubType, setNewPhotoSubType] = useState<"Front View" | "Lateral View" | "Top View" | "Close-up of Marks">("Front View");
  const [newPhotoDesc, setNewPhotoDesc] = useState("");
  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [newPhotoName, setNewPhotoName] = useState("");


  // Validation state
  interface ValidationError {
    field: string;
    tab: "general" | "informant" | "deceased" | "deadBody" | "identifier" | "unnatural";
    subTab?: string;
    message: string;
    label: string;
  }

  const [errors, setErrors] = useState<ValidationError[]>([]);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialData) {
        setFormData({
          ...DEFAULT_UIDB_FORM,
          ...initialData,
        });
        setDraftNotice(null);
      } else {
        const draft = readUidbDraft();
        if (draft?.values) {
          setFormData({ ...DEFAULT_UIDB_FORM, ...draft.values });
          setDraftNotice(
            `Draft restored${draft.savedAt ? ` (${new Date(draft.savedAt).toLocaleString("en-IN")})` : ""}`,
          );
        } else {
          const today = new Date().toISOString().split("T")[0];
          const nowTime = new Date().toTimeString().slice(0, 5);
          const nextReg = RegistrationService.generateNextRegNumber("UIDB");
          setFormData({
            ...DEFAULT_UIDB_FORM,
            id: `uidb_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            regNumber: nextReg,
            date: today,
            time: nowTime,
            year: today.split("-")[0],
            gdDateTime: `${today} ${nowTime}`,
            createdAt: new Date().toISOString(),
          });
          setDraftNotice(null);
        }
      }
      setActiveTab("general");
      setErrors([]);
      setHasSubmitted(false);
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleSaveDraft = () => {
    try {
      localStorage.setItem(
        UIDB_DRAFT_KEY,
        JSON.stringify({ savedAt: new Date().toISOString(), values: formData }),
      );
      setDraftNotice(
        `Draft saved (${new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })})`,
      );
    } catch {
      setDraftNotice("Draft could not be saved — browser storage is full.");
    }
  };

  // Handlers
  const updateField = <K extends keyof UidbFormData>(key: K, value: UidbFormData[K]) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
    if (hasSubmitted) {
      setErrors((prevErrs) => prevErrs.filter((err) => err.field !== key));
    }
  };

  const getFieldError = (field: string) => {
    return errors.find((e) => e.field === field)?.message;
  };

  const inputErrorClass = (field: string) => {
    const isErr = errors.some((e) => e.field === field);
    return isErr
      ? "border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20"
      : "border-slate-300";
  };

  // Informant address copy
  const handleSameAddressToggle = (checked: boolean) => {
    updateField("sameAsPresentAddress", checked);
    if (checked) {
      setFormData((prev) => ({
        ...prev,
        sameAsPresentAddress: true,
        permanentHouseNo: prev.presentHouseNo,
        permanentStreet: prev.presentStreet,
        permanentColony: prev.presentColony,
        permanentCity: prev.presentCity,
        permanentTehsil: prev.presentTehsil,
        permanentCountry: prev.presentCountry,
        permanentState: prev.presentState,
        permanentPincode: prev.presentPincode,
        permanentDistrict: prev.presentDistrict,
        permanentPoliceStation: prev.presentPoliceStation,
      }));
    }
  };

  // Add Informant ID
  const handleAddId = () => {
    if (!newIdNo.trim()) return;
    const entry: InformantIdEntry = {
      id: Date.now().toString(),
      idType: newIdType,
      idNo: newIdNo.trim(),
    };
    updateField("informantIds", [...(formData.informantIds || []), entry]);
    setNewIdNo("");
  };

  const handleRemoveId = (id: string) => {
    updateField(
      "informantIds",
      formData.informantIds.filter((item) => item.id !== id)
    );
  };

  // Deceased ID Proof add/remove
  const handleAddDeceasedId = () => {
    if (!newDeceasedIdType.trim() || !newDeceasedIdNo.trim()) return;
    const entry: InformantIdEntry = {
      id: Date.now().toString(),
      idType: newDeceasedIdType,
      idNo: newDeceasedIdNo.trim(),
    };
    updateField("deceasedIds", [...(formData.deceasedIds || []), entry]);
    setNewDeceasedIdNo("");
  };

  const handleRemoveDeceasedId = (id: string) => {
    updateField(
      "deceasedIds",
      (formData.deceasedIds || []).filter((item) => item.id !== id)
    );
  };

  const handleDeceasedSameAddress = (same: boolean) => {
    if (same) {
      setFormData((prev) => ({
        ...prev,
        deceasedPresentSameAsPermanent: true,
        deceasedPermanentHouseNo: prev.deceasedPresentHouseNo || "",
        deceasedPermanentStreet: prev.deceasedPresentStreet || "",
        deceasedPermanentColony: prev.deceasedPresentColony || "",
        deceasedPermanentCity: prev.deceasedPresentCity || "",
        deceasedPermanentTehsil: prev.deceasedPresentTehsil || "",
        deceasedPermanentCountry: prev.deceasedPresentCountry || "INDIA",
        deceasedPermanentState: prev.deceasedPresentState || "HARYANA",
        deceasedPermanentDistrict: prev.deceasedPresentDistrict || "",
        deceasedPermanentPoliceStation: prev.deceasedPresentPoliceStation || "",
        deceasedPermanentPincode: prev.deceasedPresentPincode || "",
      }));
    } else {
      updateField("deceasedPresentSameAsPermanent", false);
    }
  };

  // Age calculation helper
  const handleDobChange = (dob: string) => {
    updateField("dateOfBirth", dob);
    if (!dob) return;
    const birthYear = new Date(dob).getFullYear();
    const currentYear = new Date().getFullYear();
    const age = currentYear - birthYear;
    updateField("yearOfBirth", birthYear.toString());
    updateField("ageYears", Math.max(0, age).toString());
    updateField("ageMonths", "0");
    updateField("ageRangeFrom", Math.max(0, age - 2).toString());
    updateField("ageRangeTo", (age + 3).toString());
  };

  const handleResetAge = () => {
    updateField("dateOfBirth", "");
    updateField("yearOfBirth", "");
    updateField("ageYears", "");
    updateField("ageMonths", "");
    updateField("ageRangeFrom", "");
    updateField("ageRangeTo", "");
  };

  // Photo Upload Handler
  const handleAddPhoto = () => {
    if (!newPhotoUrl && !newPhotoName) return;
    const newPhoto: UidbUploadedPhoto = {
      id: `photo_${Date.now()}`,
      fileName: newPhotoName || `Photo_${formData.photos.length + 1}.jpg`,
      fileType: "Photograph",
      fileSubType: newPhotoSubType,
      fileDescription: newPhotoDesc.slice(0, 100),
      dataUrl: newPhotoUrl,
      uploadedAt: new Date().toLocaleString(),
    };
    const updatedPhotos = [...(formData.photos || []), newPhoto];
    updateField("photos", updatedPhotos);
    if (hasSubmitted) {
      setErrors((prevErrs) => prevErrs.filter((err) => err.field !== "photos"));
    }
    setNewPhotoDesc("");
    setNewPhotoUrl("");
    setNewPhotoName("");
    setPhotoModalOpen(false);
  };

  const handleDeletePhoto = (id: string) => {
    const updatedPhotos = formData.photos.filter((p) => p.id !== id);
    updateField("photos", updatedPhotos);
  };

  // GD Select submit
  const handleSelectGdSubmit = () => {
    const gd = gdEntries.find((g) => g.id === selectedGdRow);
    if (gd) {
      const shortGdNo = gd.sequencePerDay
        ? String(gd.sequencePerDay).padStart(3, "0")
        : gd.gdNumber.split("-").pop() || gd.gdNumber;
      setFormData((prev) => ({
        ...prev,
        gdNumber: shortGdNo,
        gdDateTime: gd.activityDateTime || gd.officialCreationTimestamp || prev.gdDateTime,
        briefOfIncident: gd.narrative || gd.subject || prev.briefOfIncident,
      }));
      if (hasSubmitted) {
        setErrors((prev) => prev.filter((err) => err.field !== "gdNumber"));
      }
    }
    setGdSearchModalOpen(false);
  };

  // Comprehensive Mandatory Fields Validation
  const validateForm = (): ValidationError[] => {
    const errs: ValidationError[] = [];

    // 1. General Information
    if (!formData.gdNumber?.trim()) {
      errs.push({
        field: "gdNumber",
        tab: "general",
        label: "GD/SD/DD Number",
        message: t("GD/SD/DD Number अनिवार्य है", "GD Number is required"),
      });
    }
    if (!formData.bodyType) {
      errs.push({
        field: "bodyType",
        tab: "general",
        label: "Body Type",
        message: t("Body Type अनिवार्य है (Identified/Unidentified)", "Body Type (Identified/Unidentified) is required"),
      });
    }
    if (!formData.deathType) {
      errs.push({
        field: "deathType",
        tab: "general",
        label: "Death Type",
        message: t("Death Type अनिवार्य है (Natural/Unnatural)", "Death Type (Natural/Unnatural) is required"),
      });
    }
    if (!formData.inquestReportPreparedBy?.trim()) {
      errs.push({
        field: "inquestReportPreparedBy",
        tab: "general",
        label: "Inquest report prepared by",
        message: t("Inquest report prepared by अनिवार्य है", "Officer name is required for Inquest report prepared by"),
      });
    }
    if (!formData.caseType?.trim()) {
      errs.push({
        field: "caseType",
        tab: "general",
        label: "Case Type",
        message: t("Case Type चुनना अनिवार्य है", "Case Type is required"),
      });
    }
    if (!formData.officerName?.trim()) {
      errs.push({
        field: "officerName",
        tab: "general",
        label: "Investigation Officer",
        message: t("Investigation / Enquiry Officer अनिवार्य है", "Investigation / Enquiry Officer is required"),
      });
    }
    if (!formData.sourceOfInformation?.trim()) {
      errs.push({
        field: "sourceOfInformation",
        tab: "general",
        label: "Source of Information",
        message: t("Source of Information अनिवार्य है", "Source of Information is required"),
      });
    }
    if (!formData.modeOfInformation?.trim()) {
      errs.push({
        field: "modeOfInformation",
        tab: "general",
        label: "Mode of Information",
        message: t("Mode of Information अनिवार्य है", "Mode of Information is required"),
      });
    }
    if (!formData.placeWhereFound?.trim()) {
      errs.push({
        field: "placeWhereFound",
        tab: "general",
        label: "Place where Death Occurred / Body was Found",
        message: t("शव मिलने का स्थान अनिवार्य है", "Place where Body was Found is required"),
      });
    }
    if (!formData.distanceFromPsKm?.toString().trim()) {
      errs.push({
        field: "distanceFromPsKm",
        tab: "general",
        label: "Distance from P.S (Km)",
        message: t("थाने से दूरी अनिवार्य है", "Distance from P.S is required"),
      });
    }
    if (!formData.directionFromPs?.trim()) {
      errs.push({
        field: "directionFromPs",
        tab: "general",
        label: "Direction from P.S",
        message: t("थाने से दिशा अनिवार्य है", "Direction from P.S is required"),
      });
    }

    // 2. Informant Information
    if (!formData.informantFirstName?.trim()) {
      errs.push({
        field: "informantFirstName",
        tab: "informant",
        subTab: "personal",
        label: "Informant First Name",
        message: t("सूचनाकर्ता का नाम अनिवार्य है", "Informant First Name is required"),
      });
    }

    // 3. Deceased Person Information
    if (!formData.gender?.trim()) {
      errs.push({
        field: "gender",
        tab: "deceased",
        subTab: "physical",
        label: "Gender",
        message: t("मृतक का लिंग अनिवार्य है", "Gender of Deceased is required"),
      });
    }

    // 4. Dead Body Details
    if (!formData.conditionOfDeadBody?.trim()) {
      errs.push({
        field: "conditionOfDeadBody",
        tab: "deadBody",
        subTab: "condition",
        label: "Condition of the Dead Body",
        message: t("शव की स्थिति अनिवार्य है", "Condition of the Dead Body is required"),
      });
    }
    if (!formData.detailOfInjuries?.trim()) {
      errs.push({
        field: "detailOfInjuries",
        tab: "deadBody",
        subTab: "condition",
        label: "Detail of Injuries",
        message: t("चोटों का विवरण अनिवार्य है", "Detail of Injuries on body is required"),
      });
    }
    if (!formData.photos || formData.photos.length === 0) {
      errs.push({
        field: "photos",
        tab: "deadBody",
        subTab: "photos",
        label: "Upload Photo(s)",
        message: t("कम से कम 1 फोटोग्राफ अपलोड करना अनिवार्य है", "Upload at least 1 Photo"),
      });
    }

    // 5. Identifier Details (if Identified)
    if (formData.bodyType === "Identified" && !formData.identifierName?.trim()) {
      errs.push({
        field: "identifierName",
        tab: "identifier",
        label: "Identifier Name",
        message: t("पहचानकर्ता का नाम अनिवार्य है", "Identifier Name is required"),
      });
    }

    // 6. Unnatural Death Details
    if (!formData.samplesCollectedDnaFsl) {
      errs.push({
        field: "samplesCollectedDnaFsl",
        tab: "unnatural",
        label: "DNA / FSL Samples Collected",
        message: t("DNA/FSL सैंपल एकत्र किए गए या नहीं, यह बताना अनिवार्य है", "Whether samples collected for DNA/FSL is required"),
      });
    }
    if (!formData.isCustodialDowryDeath) {
      errs.push({
        field: "isCustodialDowryDeath",
        tab: "unnatural",
        label: "Custodial / Dowry Death",
        message: t("हिरासत / दहेज मृत्यु का विवरण अनिवार्य है", "Is It Custodial / Dowry Death is required"),
      });
    }

    return errs;
  };

  // Final Form Submit trigger
  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setHasSubmitted(true);
    const validationErrors = validateForm();
    setErrors(validationErrors);

    if (validationErrors.length > 0) {
      const firstError = validationErrors[0];
      setActiveTab(firstError.tab);
      if (firstError.subTab) {
        if (firstError.tab === "informant") setInformantSubTab(firstError.subTab as any);
        if (firstError.tab === "deceased") {
          if (["general", "clothes", "marks"].includes(firstError.subTab)) {
            setDeceasedSubTab("physical");
            setPhysicalInnerTab(firstError.subTab as "general" | "clothes" | "marks");
          } else if (firstError.subTab === "physical") {
            setDeceasedSubTab("physical");
            setPhysicalInnerTab("base");
          } else {
            setDeceasedSubTab(firstError.subTab as any);
          }
        }
        if (firstError.tab === "deadBody") setDeadBodySubTab(firstError.subTab as any);
      }
      return;
    }

    // The record is going to be saved, so the local draft is no longer needed.
    try {
      localStorage.removeItem(UIDB_DRAFT_KEY);
    } catch {
      // Draft cleanup is best-effort; the submitted record is authoritative.
    }
    setDraftNotice(null);
    onSave(formData);
  };

  const renderSplitDateTime = (
    field: "gdDateTime" | "dateTimeOfDeath" | "dateTimeOfInformation" | "dateTimeWhenFound",
    pickerId: string,
    dateTitle: string,
    timeLabel: string
  ) => {
    const raw = (formData[field] || "").trim();
    const isoMatch = raw.match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/);
    const dmyMatch = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})\s*(.*)$/);
    const datePart = isoMatch ? isoMatch[1] : dmyMatch ? `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}` : "";
    let timePart = isoMatch ? isoMatch[2] : dmyMatch ? dmyMatch[4] : raw;
    const ampm = timePart.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (ampm) {
      let hh = Number(ampm[1]);
      const mm = ampm[2];
      const mer = ampm[3].toUpperCase();
      if (mer === "PM" && hh < 12) hh += 12;
      if (mer === "AM" && hh === 12) hh = 0;
      timePart = `${String(hh).padStart(2, "0")}:${mm}`;
    }

    const setParts = (nextDate: string, nextTime: string) => {
      const combined = [nextDate.trim(), nextTime.trim()].filter(Boolean).join(" ");
      updateField(field, combined);
    };

    const handleTimeType = (val: string) => {
      const digits = val.replace(/\D/g, "").slice(0, 4);
      let formatted = digits;
      if (digits.length >= 3) {
        const hh = Math.min(23, Number(digits.slice(0, 2))).toString().padStart(2, "0");
        const mm =
          digits.length === 4
            ? Math.min(59, Number(digits.slice(2, 4))).toString().padStart(2, "0")
            : digits.slice(2);
        formatted = `${hh}:${mm}`;
      }
      setParts(datePart, formatted);
    };

    return (
      <div className="grid grid-cols-[1.35fr_0.85fr] items-start gap-1.5">
        <DatePickerDDMMYYYY
          size="sm"
          value={datePart}
          onValueChange={(val) => setParts(val, timePart)}
          title={dateTitle}
          className="bg-white border-slate-300"
        />
        <div className="relative flex items-center">
          <input
            type="text"
            inputMode="numeric"
            maxLength={5}
            value={timePart}
            onChange={(e) => handleTimeType(e.target.value)}
            placeholder="HH:mm"
            aria-label={timeLabel}
            className="w-full px-2 py-1.5 pr-6 border border-slate-300 rounded-md text-xs font-mono bg-white"
          />
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById(pickerId) as HTMLInputElement | null;
              if (el?.showPicker) el.showPicker();
              else el?.click();
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer flex items-center"
            title={t("घड़ी से समय चुनें (24 घंटे)", "Pick time from clock (24h)")}
            aria-label={t("घड़ी से समय चुनें (24 घंटे)", "Pick time from clock (24h)")}
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
          <input
            id={pickerId}
            type="time"
            tabIndex={-1}
            value={/^\d{2}:\d{2}$/.test(timePart) ? timePart : ""}
            onChange={(e) => setParts(datePart, e.target.value)}
            className="sr-only"
          />
        </div>
      </div>
    );
  };

  return (
    <div className="fixed z-50 bg-white inset-0 cms-form-overlay lg:top-14 flex flex-col overflow-hidden animate-in fade-in-50 text-xs">
      <div className="w-full h-full flex flex-col overflow-hidden bg-white">
        {/* Main 6 Tabs Bar */}
        <div className="flex items-center gap-1.5 bg-slate-100 px-4 sm:px-6 py-2 border-b border-slate-200 overflow-x-auto shrink-0 select-none">
          <button
            type="button"
            onClick={onClose}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 hover:text-slate-900 shrink-0 cursor-pointer transition-colors"
            title={t("वापस जाएं", "Back to Registrations")}
            aria-label={t("वापस जाएं", "Back to Registrations")}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t("वापस", "Back")}</span>
          </button>
          {[
            { id: "general", label: "1. General Information" },
            { id: "informant", label: "2. Informant Information" },
            { id: "deceased", label: "3. Deceased Person Information" },
            { id: "deadBody", label: "4. Dead Body Details" },
            ...(formData.bodyType === "Identified"
              ? [{ id: "identifier", label: "5. Identifier Details" }]
              : []),
            { id: "unnatural", label: `${formData.bodyType === "Identified" ? "6" : "5"}. Unnatural Death Details` },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            const tabErrorCount = errors.filter((e) => e.tab === tab.id).length;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? "bg-slate-900 text-white shadow-xs"
                    : tabErrorCount > 0
                    ? "bg-rose-50 text-rose-800 hover:bg-rose-100 border border-rose-200"
                    : "text-slate-700 hover:bg-white hover:text-slate-900"
                }`}
              >
                <span>{tab.label}</span>
                {tabErrorCount > 0 && (
                  <span className="w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] flex items-center justify-center font-bold shrink-0">
                    {tabErrorCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Content Area */}
        <form noValidate onSubmit={handleFormSubmit} className="flex-1 flex flex-col min-h-0 w-full">
          {/* Only this panel scrolls: the action bar below stays fully visible
              instead of letting the last rows run under a sticky footer. */}
          <div className="flex-1 overflow-y-auto min-h-0 px-4 sm:px-6 lg:px-8 py-5 space-y-5">
          {/* Error Summary Banner if mandatory fields are missing */}
          {errors.length > 0 && (
            <div className="bg-rose-50 border-2 border-rose-300 rounded-xl p-3.5 space-y-2 animate-in fade-in slide-in-from-top-2">
              <div className="flex items-center gap-2 text-rose-900 font-bold text-xs sm:text-sm">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {t(
                    `कृपया अनिवार्य फ़ील्ड्स भरें — ${errors.length} अनिवार्य फ़ील्ड्स खाली हैं`,
                    `Please fill mandatory fields — ${errors.length} mandatory field(s) blank`
                  )}
                </span>
              </div>
              <p className="text-[11px] text-rose-700">
                {t(
                  "नीचे दी गई सूची में से किसी भी फ़ील्ड पर क्लिक करें, आप सीधे उसी फ़ॉर्म और टैब पर पहुँच जाएँगे:",
                  "Click any field in the list below to jump directly to that form tab:"
                )}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {errors.map((err, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setActiveTab(err.tab);
                      if (err.subTab) {
                        if (err.tab === "informant") setInformantSubTab(err.subTab as any);
                        if (err.tab === "deceased") setDeceasedSubTab(err.subTab as any);
                        if (err.tab === "deadBody") setDeadBodySubTab(err.subTab as any);
                      }
                    }}
                    className="px-2 py-0.5 rounded-md bg-white border border-rose-300 hover:bg-rose-100 text-rose-900 text-[10px] font-semibold flex items-center gap-1 shadow-2xs cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
                    <span>{err.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 1: GENERAL INFORMATION                                               */}
          {/* ========================================================================= */}
          {activeTab === "general" && (
            <div className="space-y-4">
              {/* GD Details & Body Type */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* GD Number with search icon */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    GD/SD/DD Number *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={formData.gdNumber}
                      onChange={(e) => updateField("gdNumber", e.target.value)}
                      placeholder="e.g. 007"
                      className={`flex-1 px-2.5 py-1.5 border rounded-md font-mono text-xs focus:ring-1 focus:ring-slate-900 ${inputErrorClass(
                        "gdNumber"
                      )}`}
                    />
                    <button
                      type="button"
                      onClick={() => setGdSearchModalOpen(true)}
                      className="px-2 py-1.5 bg-slate-800 text-white hover:bg-slate-700 rounded-md shadow-2xs flex items-center justify-center cursor-pointer shrink-0"
                      title="Search & View General Diary"
                    >
                      <Search className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {getFieldError("gdNumber") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("gdNumber")}</span>
                    </p>
                  )}
                </div>

                {/* GD Date & Time */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    GD/SD/DD Date &amp; Time
                  </label>
                  {renderSplitDateTime(
                    "gdDateTime",
                    "uidb-gd-time-picker",
                    t("GD/SD/DD तिथि (DD/MM/YYYY)", "GD/SD/DD Date (DD/MM/YYYY)"),
                    t("GD/SD/DD समय (24 घंटे)", "GD/SD/DD Time (24h)")
                  )}
                </div>

                {/* Body Type Radio */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Body Type *
                  </label>
                  <div className={`flex items-center gap-3 pt-1 px-2 py-1 rounded-md border ${formData.bodyType ? "border-transparent" : inputErrorClass("bodyType")}`}>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="bodyType"
                        value="Identified"
                        checked={formData.bodyType === "Identified"}
                        onChange={() => updateField("bodyType", "Identified")}
                        className="text-slate-900"
                      />
                      <span>Identified</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="bodyType"
                        value="Unidentified"
                        checked={formData.bodyType === "Unidentified"}
                        onChange={() => updateField("bodyType", "Unidentified")}
                        className="text-slate-900"
                      />
                      <span>Unidentified</span>
                    </label>
                  </div>
                  {getFieldError("bodyType") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("bodyType")}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Death Type, Inquest Prepared By, Case Type */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Death Type Radio */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Death Type *
                  </label>
                  <div className={`flex items-center gap-3 pt-1 px-2 py-1 rounded-md border ${formData.deathType ? "border-transparent" : inputErrorClass("deathType")}`}>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="deathType"
                        value="Natural"
                        checked={formData.deathType === "Natural"}
                        onChange={() => updateField("deathType", "Natural")}
                      />
                      <span>Natural</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="deathType"
                        value="Unnatural"
                        checked={formData.deathType === "Unnatural"}
                        onChange={() => updateField("deathType", "Unnatural")}
                      />
                      <span>Unnatural</span>
                    </label>
                  </div>
                  {getFieldError("deathType") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("deathType")}</span>
                    </p>
                  )}
                </div>

                {/* Inquest report prepared by */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Inquest report prepared by *
                  </label>
                  <input
                    type="text"
                    value={formData.inquestReportPreparedBy}
                    onChange={(e) => updateField("inquestReportPreparedBy", e.target.value)}
                    placeholder="e.g. Lalit Kumar"
                    className={`w-full px-2.5 py-1.5 border rounded-md text-xs ${inputErrorClass(
                      "inquestReportPreparedBy"
                    )}`}
                  />
                  {getFieldError("inquestReportPreparedBy") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("inquestReportPreparedBy")}</span>
                    </p>
                  )}
                </div>

                {/* Case Type Dropdown */}
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Case Type *
                  </label>
                  <select
                    value={formData.caseType}
                    onChange={(e) => updateField("caseType", e.target.value)}
                    className={`w-full px-2.5 py-1.5 border rounded-md text-xs bg-white ${inputErrorClass(
                      "caseType"
                    )}`}
                  >
                    <option value="">-- Select Case Type --</option>
                    {CASE_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                  {getFieldError("caseType") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("caseType")}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* FIR No / Year & Import UIDB */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Import Unidentified dead body
                  </label>
                  <button
                    type="button"
                    onClick={() => alert("Connecting to CMS State UIDB Repository...")}
                    className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 rounded-md text-xs font-semibold text-slate-700 shadow-2xs cursor-pointer"
                  >
                    Import UIDB
                  </button>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    FIR No. / Year (Optional Link)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="FIR No."
                      value={formData.firNumber || ""}
                      onChange={(e) => updateField("firNumber", e.target.value)}
                      className="w-24 px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Year"
                      value={formData.firYear || "2026"}
                      onChange={(e) => updateField("firYear", e.target.value)}
                      className="w-20 px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => alert("FIR Search & Link Triggered")}
                      className="px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 rounded-md text-xs font-medium"
                    >
                      Search
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateField("firNumber", "");
                        updateField("firYear", "");
                      }}
                      className="px-2 py-1.5 text-slate-500 hover:text-rose-600 text-xs"
                    >
                      Delink
                    </button>
                  </div>
                </div>
              </div>

              {/* Officer, Date/Times, Source & Mode */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Name of Investigation / Enquiry Officer *
                  </label>
                  <select
                    value={formData.officerName}
                    onChange={(e) => updateField("officerName", e.target.value)}
                    className={`w-full px-2 py-1.5 border rounded-md text-xs bg-white ${inputErrorClass(
                      "officerName"
                    )}`}
                  >
                    <option value="">-- Select Investigation Officer --</option>
                    {OFFICER_OPTIONS.map((off) => (
                      <option key={off} value={off}>
                        {off}
                      </option>
                    ))}
                  </select>
                  {getFieldError("officerName") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("officerName")}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t("मृत्यु की तिथि एवं समय", "Date & Time of Death")}
                  </label>
                  {renderSplitDateTime(
                    "dateTimeOfDeath",
                    "uidb-death-time-picker",
                    t("मृत्यु की तिथि (DD/MM/YYYY)", "Date of Death (DD/MM/YYYY)"),
                    t("मृत्यु का समय (24 घंटे)", "Time of Death (24h)")
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t("सूचना की तिथि एवं समय", "Date & Time of Information")}
                  </label>
                  {renderSplitDateTime(
                    "dateTimeOfInformation",
                    "uidb-info-time-picker",
                    t("सूचना की तिथि (DD/MM/YYYY)", "Date of Information (DD/MM/YYYY)"),
                    t("सूचना का समय (24 घंटे)", "Time of Information (24h)")
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Source of Information *
                  </label>
                  <select
                    value={formData.sourceOfInformation}
                    onChange={(e) => updateField("sourceOfInformation", e.target.value)}
                    className={`w-full px-2.5 py-1.5 border rounded-md text-xs bg-white ${inputErrorClass(
                      "sourceOfInformation"
                    )}`}
                  >
                    <option value="">-- Select Source --</option>
                    {SOURCE_OF_INFO_OPTIONS.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                  {getFieldError("sourceOfInformation") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("sourceOfInformation")}</span>
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mode of Information *
                  </label>
                  <select
                    value={formData.modeOfInformation}
                    onChange={(e) => updateField("modeOfInformation", e.target.value)}
                    className={`w-full px-2.5 py-1.5 border rounded-md text-xs bg-white ${inputErrorClass(
                      "modeOfInformation"
                    )}`}
                  >
                    <option value="">-- Select Mode --</option>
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
                  {getFieldError("modeOfInformation") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("modeOfInformation")}</span>
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Brief of incident
                </label>
                <textarea
                  rows={2}
                  value={formData.briefOfIncident || ""}
                  onChange={(e) => updateField("briefOfIncident", e.target.value)}
                  placeholder="Enter summary of how information was received and circumstances..."
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                />
              </div>

              {/* Sub-Panel: Place Where Body was Found Details */}
              <div className="border border-rose-200 rounded-lg p-3 bg-rose-50/70 space-y-3">
                <h4 className="font-bold text-xs text-slate-900 border-b border-rose-200 pb-1">
                  {t("शव मिलने का स्थान विवरण", "Place Where Body was Found Details")}
                </h4>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Place where Death Occurred / Body was Found *
                  </label>
                  <textarea
                    rows={2}
                    value={formData.placeWhereFound}
                    onChange={(e) => updateField("placeWhereFound", e.target.value)}
                    placeholder="e.g. Near Bridge Culvert, NH-22, Panchkula"
                    className={`w-full px-2.5 py-1.5 border rounded-md text-xs bg-white ${inputErrorClass(
                      "placeWhereFound"
                    )}`}
                  />
                  {getFieldError("placeWhereFound") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("placeWhereFound")}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-[1.55fr_0.95fr_1.15fr_0.85fr] gap-2.5">
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t("शव मिलने की तिथि एवं समय", "Date & Time when Found")}
                    </label>
                    {renderSplitDateTime(
                      "dateTimeWhenFound",
                      "uidb-found-time-picker",
                      t("शव मिलने की तिथि (DD/MM/YYYY)", "Date when Found (DD/MM/YYYY)"),
                      t("शव मिलने का समय (24 घंटे)", "Time when Found (24h)")
                    )}
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1 whitespace-nowrap">
                      Distance from P.S. (Km) *
                    </label>
                    <input
                      type="number"
                      value={formData.distanceFromPsKm}
                      onChange={(e) => updateField("distanceFromPsKm", e.target.value)}
                      placeholder="e.g. 4"
                      className={`w-full h-8 px-2 py-1 border rounded-md text-xs bg-white font-mono ${inputErrorClass(
                        "distanceFromPsKm"
                      )}`}
                    />
                    {getFieldError("distanceFromPsKm") && (
                      <p className="text-[10px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{getFieldError("distanceFromPsKm")}</span>
                      </p>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1 whitespace-nowrap">
                      Direction from P.S. *
                    </label>
                    <select
                      value={formData.directionFromPs}
                      onChange={(e) => updateField("directionFromPs", e.target.value)}
                      className={`w-full h-8 px-2 py-1 border rounded-md text-xs bg-white ${inputErrorClass(
                        "directionFromPs"
                      )}`}
                    >
                      <option value="">-- Select Direction --</option>
                      {DIRECTION_OPTIONS.map((dir) => (
                        <option key={dir} value={dir}>
                          {dir}
                        </option>
                      ))}
                    </select>
                    {getFieldError("directionFromPs") && (
                      <p className="text-[10px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{getFieldError("directionFromPs")}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t("जिला (पहले से भरा)", "District (Pre-filled)")}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formData.district}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-100 text-slate-600 font-semibold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t("राज्य (पहले से भरा)", "State (Pre-filled)")}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formData.state}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-100 text-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      {t("थाना (पहले से भरा)", "Police Station (Pre-filled)")}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={formData.stationName}
                      className="w-full px-2 py-1.5 border border-slate-200 rounded-md text-xs bg-slate-100 text-slate-600 font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Sub-Panel: Post Mortem Waiver Details */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-2.5">
                <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  {t("पोस्टमॉर्टम छूट सम्बन्धी विवरण", "Post Mortem Waiver Details")}
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Request to Waive Post-Mortem from Relatives/Doctor
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="waivePm"
                          value="Yes"
                          checked={formData.requestToWaivePostMortem === "Yes"}
                          onChange={() => updateField("requestToWaivePostMortem", "Yes")}
                        />
                        <span>Yes</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="waivePm"
                          value="No"
                          checked={formData.requestToWaivePostMortem === "No"}
                          onChange={() => updateField("requestToWaivePostMortem", "No")}
                        />
                        <span>No</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Approving Officer
                    </label>
                    <select
                      value={formData.approvingOfficer || ""}
                      onChange={(e) => updateField("approvingOfficer", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md text-xs bg-white"
                    >
                      <option value="">-- Select Officer --</option>
                      {OFFICER_OPTIONS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: INFORMANT INFORMATION                                             */}
          {/* ========================================================================= */}
          {activeTab === "informant" && (
            <div className="space-y-4">
              {/* Section 1: Personal Details */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
                <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  {t("व्यक्तिगत विवरण", "Personal Details")}
                </h4>
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">UID</label>
                      <input
                        type="text"
                        placeholder="Citizen UID"
                        value={formData.informantUid || ""}
                        onChange={(e) => updateField("informantUid", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>

                    {/* First Name with Autocomplete */}
                    <div className="relative">
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {t("पहला नाम *", "First Name *")}
                      </label>
                      <input
                        type="text"
                        value={formData.informantFirstName || ""}
                        onFocus={() => setShowNameSuggestions(true)}
                        onChange={(e) => updateField("informantFirstName", e.target.value)}
                        placeholder="Type or select below"
                        className={`w-full px-2 py-1.5 border rounded-md font-semibold text-slate-900 ${inputErrorClass(
                          "informantFirstName"
                        )}`}
                      />
                      {getFieldError("informantFirstName") && (
                        <p className="text-[10px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{getFieldError("informantFirstName")}</span>
                        </p>
                      )}
                      {showNameSuggestions && (
                        <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-40 overflow-y-auto">
                          <div className="p-1 text-[10px] text-slate-400 bg-slate-50 border-b border-slate-100 flex justify-between">
                            <span>Suggestions</span>
                            <button
                              type="button"
                              onClick={() => setShowNameSuggestions(false)}
                              className="text-slate-500 hover:text-slate-800"
                            >
                              &times;
                            </button>
                          </div>
                          {FIRST_NAME_SUGGESTIONS.map((name) => (
                            <button
                              key={name}
                              type="button"
                              onClick={() => {
                                updateField("informantFirstName", name);
                                setShowNameSuggestions(false);
                              }}
                              className="w-full text-left px-2 py-1 text-xs hover:bg-slate-100 text-slate-800"
                            >
                              {name}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Middle Name</label>
                      <input
                        type="text"
                        value={formData.informantMiddleName || ""}
                        onChange={(e) => updateField("informantMiddleName", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Last Name</label>
                      <input
                        type="text"
                        value={formData.informantLastName || ""}
                        onChange={(e) => updateField("informantLastName", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Email ID</label>
                      <input
                        type="email"
                        placeholder="email@example.com"
                        value={formData.informantEmail || ""}
                        onChange={(e) => updateField("informantEmail", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Relation Type</label>
                      <select
                        value={formData.informantRelationType || ""}
                        onChange={(e) => updateField("informantRelationType", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="">Select</option>
                        <option value="Father">Father</option>
                        <option value="Mother">Mother</option>
                        <option value="Guardian">Guardian</option>
                        <option value="Husband">Husband</option>
                        <option value="Wife">Wife</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Relative Name</label>
                      <input
                        type="text"
                        placeholder="Father / Guardian name"
                        value={formData.informantRelativeName || ""}
                        onChange={(e) => updateField("informantRelativeName", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Mobile No.</label>
                      <div className="flex items-center gap-1">
                        <span className="px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-md font-mono text-slate-600">
                          +91
                        </span>
                        <input
                          type="text"
                          maxLength={10}
                          placeholder="10 digit mobile"
                          value={formData.informantMobile || ""}
                          onChange={(e) => updateField("informantMobile", e.target.value)}
                          className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Landline No.</label>
                      <div className="flex items-center gap-1">
                        <span className="px-2 py-1.5 bg-slate-100 border border-slate-300 rounded-md font-mono text-slate-600">
                          +91
                        </span>
                        <input
                          type="text"
                          placeholder="STD Code & No."
                          value={formData.informantLandline || ""}
                          onChange={(e) => updateField("informantLandline", e.target.value)}
                          className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Address Details */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
                <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  {t("पता विवरण", "Address Details")}
                </h4>
                <div className="space-y-4">
                  {/* Present Address */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                      <span className="font-bold text-xs text-slate-900">Present Address</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">House No.</label>
                        <input
                          type="text"
                          value={formData.presentHouseNo || ""}
                          onChange={(e) => updateField("presentHouseNo", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Street Name</label>
                        <input
                          type="text"
                          value={formData.presentStreet || ""}
                          onChange={(e) => updateField("presentStreet", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Colony/Locality/Area</label>
                        <input
                          type="text"
                          value={formData.presentColony || ""}
                          onChange={(e) => updateField("presentColony", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Village/Town/City</label>
                        <input
                          type="text"
                          value={formData.presentCity || ""}
                          onChange={(e) => updateField("presentCity", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Tehsil / Block</label>
                        <input
                          type="text"
                          value={formData.presentTehsil || ""}
                          onChange={(e) => updateField("presentTehsil", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Country</label>
                        <select
                          value={formData.presentCountry || "INDIA"}
                          onChange={(e) => updateField("presentCountry", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="INDIA">INDIA</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">State</label>
                        <select
                          value={formData.presentState || "HARYANA"}
                          onChange={(e) => updateField("presentState", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="HARYANA">HARYANA</option>
                          <option value="PUNJAB">PUNJAB</option>
                          <option value="DELHI">DELHI</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Pincode</label>
                        <input
                          type="text"
                          value={formData.presentPincode || ""}
                          onChange={(e) => updateField("presentPincode", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Permanent Address with Same-as Checkbox */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                      <span className="font-bold text-xs text-slate-900">Permanent Address</span>
                      <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.sameAsPresentAddress || false}
                          onChange={(e) => handleSameAddressToggle(e.target.checked)}
                        />
                        <span>Same as Present Address</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">House No.</label>
                        <input
                          type="text"
                          value={formData.permanentHouseNo || ""}
                          onChange={(e) => updateField("permanentHouseNo", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Street Name</label>
                        <input
                          type="text"
                          value={formData.permanentStreet || ""}
                          onChange={(e) => updateField("permanentStreet", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Colony/Locality/Area</label>
                        <input
                          type="text"
                          value={formData.permanentColony || ""}
                          onChange={(e) => updateField("permanentColony", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Village/Town/City</label>
                        <input
                          type="text"
                          value={formData.permanentCity || ""}
                          onChange={(e) => updateField("permanentCity", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Tehsil / Block</label>
                        <input
                          type="text"
                          value={formData.permanentTehsil || ""}
                          onChange={(e) => updateField("permanentTehsil", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Country</label>
                        <select
                          value={formData.permanentCountry || "INDIA"}
                          onChange={(e) => updateField("permanentCountry", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="INDIA">INDIA</option>
                          <option value="NEPAL">NEPAL</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">State</label>
                        <select
                          value={formData.permanentState || "HARYANA"}
                          onChange={(e) => updateField("permanentState", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="HARYANA">HARYANA</option>
                          <option value="PUNJAB">PUNJAB</option>
                          <option value="DELHI">DELHI</option>
                          <option value="UTTAR PRADESH">UTTAR PRADESH</option>
                          <option value="RAJASTHAN">RAJASTHAN</option>
                          <option value="HIMACHAL PRADESH">HIMACHAL PRADESH</option>
                          <option value="OTHER">OTHER</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 mb-0.5">Pincode</label>
                        <input
                          type="text"
                          value={formData.permanentPincode || ""}
                          onChange={(e) => updateField("permanentPincode", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded font-mono"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: Other Information & ID Proofs */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
                <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  {t("अन्य विवरण एवं पहचान पत्र", "Other Information & ID Proofs")}
                </h4>
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Country of Nationality
                      </label>
                      <select
                        value={formData.informantNationality || "INDIA"}
                        onChange={(e) => updateField("informantNationality", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="INDIA">INDIA</option>
                        <option value="NEPAL">NEPAL</option>
                        <option value="OTHER">OTHER</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">ID Type</label>
                      <select
                        value={newIdType}
                        onChange={(e) => setNewIdType(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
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

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">ID No.</label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          placeholder="e.g. XXXXXXXX4819"
                          value={newIdNo}
                          onChange={(e) => setNewIdNo(e.target.value)}
                          className="flex-1 px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                        />
                        <button
                          type="button"
                          onClick={handleAddId}
                          className="px-2.5 py-1.5 bg-slate-900 text-white rounded-md text-xs font-semibold cursor-pointer"
                        >
                          Add
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* ID Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100 text-slate-600 font-semibold text-[11px]">
                        <tr>
                          <th className="py-1.5 px-3 w-12 text-center">S.No.</th>
                          <th className="py-1.5 px-3">ID Type</th>
                          <th className="py-1.5 px-3">ID No.</th>
                          <th className="py-1.5 px-3 text-right w-16">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {formData.informantIds && formData.informantIds.length > 0 ? (
                          formData.informantIds.map((item, idx) => (
                            <tr key={item.id} className="hover:bg-slate-50">
                              <td className="py-1.5 px-3 text-center text-slate-400 font-mono">
                                {idx + 1}
                              </td>
                              <td className="py-1.5 px-3 font-medium text-slate-800">{item.idType}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-700">{item.idNo}</td>
                              <td className="py-1.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveId(item.id)}
                                  className="text-rose-500 hover:text-rose-700 p-0.5"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-3 text-center text-slate-400">
                              No ID proofs added.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: DECEASED PERSON INFORMATION                                       */}
          {/* ========================================================================= */}
          {activeTab === "deceased" && (
            <div className="space-y-3.5">
              {/* Deceased Subtabs (CCTNS 4 tabs) */}
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-2">
                {[
                  { id: "personal", label: "Personal Information" },
                  { id: "address", label: "Address" },
                  { id: "other", label: "Other Information" },
                  { id: "physical", label: "Physical Description" },
                ].map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setDeceasedSubTab(st.id as "personal" | "address" | "other" | "physical")}
                    className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                      deceasedSubTab === st.id
                        ? "bg-slate-800 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* Deceased Subtab 1: Personal Information */}
              {deceasedSubTab === "personal" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {/* Left Column */}
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">UID</label>
                        <input
                          type="text"
                          value={formData.deceasedUid || ""}
                          onChange={(e) => updateField("deceasedUid", e.target.value)}
                          placeholder="Enter UID / Aadhaar"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          First Name <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={formData.deceasedFirstName || ""}
                          onChange={(e) => updateField("deceasedFirstName", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Middle Name</label>
                        <input
                          type="text"
                          value={formData.deceasedMiddleName || ""}
                          onChange={(e) => updateField("deceasedMiddleName", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Last Name</label>
                        <input
                          type="text"
                          value={formData.deceasedLastName || ""}
                          onChange={(e) => updateField("deceasedLastName", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Alias</label>
                        <input
                          type="text"
                          value={formData.deceasedAlias || ""}
                          onChange={(e) => updateField("deceasedAlias", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                    </div>

                    {/* Right Column */}
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Relation Type <span className="text-red-600">*</span>
                        </label>
                        <select
                          value={formData.deceasedRelationType || ""}
                          onChange={(e) => updateField("deceasedRelationType", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">Select</option>
                          {DECEASED_RELATION_TYPES.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Relative Name <span className="text-red-600">*</span>
                        </label>
                        <input
                          type="text"
                          value={formData.deceasedRelativeName || ""}
                          onChange={(e) => updateField("deceasedRelativeName", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Mobile No.</label>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-1.5 border border-slate-300 rounded-md bg-slate-50 text-xs text-slate-600 font-mono">
                            +91
                          </span>
                          <input
                            type="text"
                            maxLength={10}
                            value={formData.deceasedMobile || ""}
                            onChange={(e) => updateField("deceasedMobile", e.target.value)}
                            className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-mono"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Landline No.</label>
                        <div className="flex items-center gap-1.5">
                          <span className="px-2 py-1.5 border border-slate-300 rounded-md bg-slate-50 text-xs text-slate-600 font-mono">
                            +91
                          </span>
                          <input
                            type="text"
                            placeholder="STD"
                            value={formData.deceasedLandlineCode || ""}
                            onChange={(e) => updateField("deceasedLandlineCode", e.target.value)}
                            className="w-20 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Number"
                            value={formData.deceasedLandline || ""}
                            onChange={(e) => updateField("deceasedLandline", e.target.value)}
                            className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-mono"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Email ID</label>
                        <input
                          type="email"
                          value={formData.deceasedEmail || ""}
                          onChange={(e) => updateField("deceasedEmail", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Age Panel */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-2.5">
                    <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                      Age Panel
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Date of Birth</label>
                        <DatePickerDDMMYYYY
                          value={formData.deceasedDateOfBirth || ""}
                          onChange={(e) => updateField("deceasedDateOfBirth", e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Year of birth</label>
                        <input
                          type="text"
                          maxLength={4}
                          placeholder="YYYY"
                          value={formData.deceasedYearOfBirth || ""}
                          onChange={(e) => updateField("deceasedYearOfBirth", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-mono bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Age (Year/Month)</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="YY"
                            value={formData.deceasedAgeYears || ""}
                            onChange={(e) => updateField("deceasedAgeYears", e.target.value)}
                            className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono bg-white"
                          />
                          <span className="text-slate-500 text-xs">/</span>
                          <input
                            type="text"
                            placeholder="MM"
                            value={formData.deceasedAgeMonths || ""}
                            onChange={(e) => updateField("deceasedAgeMonths", e.target.value)}
                            className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono bg-white"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Age Range (From-To)</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="From"
                            value={formData.deceasedAgeRangeFrom || ""}
                            onChange={(e) => updateField("deceasedAgeRangeFrom", e.target.value)}
                            className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono bg-white"
                          />
                          <span className="text-slate-500 text-xs">-</span>
                          <input
                            type="text"
                            placeholder="To"
                            value={formData.deceasedAgeRangeTo || ""}
                            onChange={(e) => updateField("deceasedAgeRangeTo", e.target.value)}
                            className="w-16 px-2 py-1.5 border border-slate-300 rounded-md text-xs font-mono bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({
                                ...prev,
                                deceasedDateOfBirth: "",
                                deceasedYearOfBirth: "",
                                deceasedAgeYears: "",
                                deceasedAgeMonths: "",
                                deceasedAgeRangeFrom: "",
                                deceasedAgeRangeTo: "",
                              }));
                            }}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Deceased Subtab 2: Address */}
              {deceasedSubTab === "address" && (
                <div className="space-y-4">
                  {/* Present Address */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
                    <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                      Present Address
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">House No.</label>
                          <input
                            type="text"
                            value={formData.deceasedPresentHouseNo || ""}
                            onChange={(e) => updateField("deceasedPresentHouseNo", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Street Name</label>
                          <input
                            type="text"
                            value={formData.deceasedPresentStreet || ""}
                            onChange={(e) => updateField("deceasedPresentStreet", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Colony/Locality/Area</label>
                          <input
                            type="text"
                            value={formData.deceasedPresentColony || ""}
                            onChange={(e) => updateField("deceasedPresentColony", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            Village/Town/City <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.deceasedPresentCity || ""}
                            onChange={(e) => updateField("deceasedPresentCity", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Tehsil / Block / Mandal</label>
                          <input
                            type="text"
                            value={formData.deceasedPresentTehsil || ""}
                            onChange={(e) => updateField("deceasedPresentTehsil", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div className="pt-1 flex items-center gap-4">
                          <span className="text-[11px] font-medium text-slate-700">Present address (Same as Permanent)</span>
                          <label className="flex items-center gap-1 text-xs cursor-pointer">
                            <input
                              type="radio"
                              name="deceasedSameAddr"
                              checked={!!formData.deceasedPresentSameAsPermanent}
                              onChange={() => handleDeceasedSameAddress(true)}
                            />
                            <span>Yes</span>
                          </label>
                          <label className="flex items-center gap-1 text-xs cursor-pointer">
                            <input
                              type="radio"
                              name="deceasedSameAddr"
                              checked={!formData.deceasedPresentSameAsPermanent}
                              onChange={() => handleDeceasedSameAddress(false)}
                            />
                            <span>No</span>
                          </label>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            Country <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={formData.deceasedPresentCountry || "INDIA"}
                            onChange={(e) => updateField("deceasedPresentCountry", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          >
                            {COUNTRY_OF_ORIGIN_OPTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            State <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.deceasedPresentState || "HARYANA"}
                            onChange={(e) => updateField("deceasedPresentState", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            District <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="Enter / Select District"
                            value={formData.deceasedPresentDistrict || ""}
                            onChange={(e) => updateField("deceasedPresentDistrict", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Police Station</label>
                          <input
                            type="text"
                            placeholder="Enter Police Station"
                            value={formData.deceasedPresentPoliceStation || ""}
                            onChange={(e) => updateField("deceasedPresentPoliceStation", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Pincode</label>
                          <input
                            type="text"
                            maxLength={6}
                            value={formData.deceasedPresentPincode || ""}
                            onChange={(e) => updateField("deceasedPresentPincode", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Permanent Address */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/50 space-y-3">
                    <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                      Permanent Address
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5">
                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">House No.</label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentHouseNo || ""}
                            onChange={(e) => updateField("deceasedPermanentHouseNo", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Street Name</label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentStreet || ""}
                            onChange={(e) => updateField("deceasedPermanentStreet", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Colony/Locality/Area</label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentColony || ""}
                            onChange={(e) => updateField("deceasedPermanentColony", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            Village/Town/City <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentCity || ""}
                            onChange={(e) => updateField("deceasedPermanentCity", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Tehsil / Block / Mandal</label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentTehsil || ""}
                            onChange={(e) => updateField("deceasedPermanentTehsil", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            Country <span className="text-red-600">*</span>
                          </label>
                          <select
                            value={formData.deceasedPermanentCountry || "INDIA"}
                            onChange={(e) => updateField("deceasedPermanentCountry", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          >
                            {COUNTRY_OF_ORIGIN_OPTIONS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            State <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            value={formData.deceasedPermanentState || "HARYANA"}
                            onChange={(e) => updateField("deceasedPermanentState", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">
                            District <span className="text-red-600">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="Enter / Select District"
                            value={formData.deceasedPermanentDistrict || ""}
                            onChange={(e) => updateField("deceasedPermanentDistrict", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Police Station</label>
                          <input
                            type="text"
                            placeholder="Enter Police Station"
                            value={formData.deceasedPermanentPoliceStation || ""}
                            onChange={(e) => updateField("deceasedPermanentPoliceStation", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-0.5">Pincode</label>
                          <input
                            type="text"
                            maxLength={6}
                            value={formData.deceasedPermanentPincode || ""}
                            onChange={(e) => updateField("deceasedPermanentPincode", e.target.value)}
                            className="w-full px-2 py-1 border border-slate-300 rounded bg-white text-xs font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Deceased Subtab 3: Other Information */}
              {deceasedSubTab === "other" && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3">
                    {/* Left: Nationality & ID Proofs */}
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Country of Nationality
                        </label>
                        <select
                          value={formData.deceasedNationality || "INDIA"}
                          onChange={(e) => updateField("deceasedNationality", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          {COUNTRY_OF_ORIGIN_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">ID Type</label>
                        <select
                          value={newDeceasedIdType}
                          onChange={(e) => setNewDeceasedIdType(e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">Select</option>
                          {DECEASED_ID_TYPES.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">ID No.</label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            placeholder="Enter ID number"
                            value={newDeceasedIdNo}
                            onChange={(e) => setNewDeceasedIdNo(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={handleAddDeceasedId}
                            className="px-3 py-1.5 bg-slate-900 text-white rounded-md text-xs font-semibold cursor-pointer hover:bg-slate-800"
                          >
                            Add
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Right: Religion, Category, Occupation */}
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Religion <span className="text-red-600">*</span>
                        </label>
                        <select
                          value={formData.deceasedReligion || ""}
                          onChange={(e) => updateField("deceasedReligion", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">Select</option>
                          {DECEASED_RELIGIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          Category <span className="text-red-600">*</span>
                        </label>
                        <select
                          value={formData.deceasedCategory || ""}
                          onChange={(e) => updateField("deceasedCategory", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">Select</option>
                          {DECEASED_CATEGORIES.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">Occupation</label>
                        <select
                          value={formData.deceasedOccupation || ""}
                          onChange={(e) => updateField("deceasedOccupation", e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white text-xs"
                        >
                          <option value="">Select</option>
                          {DECEASED_OCCUPATIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* Added IDs Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100 text-slate-600 font-semibold text-[11px]">
                        <tr>
                          <th className="py-1.5 px-3 w-14 text-center">S.No.</th>
                          <th className="py-1.5 px-3">ID Type</th>
                          <th className="py-1.5 px-3">ID No.</th>
                          <th className="py-1.5 px-3 text-right w-16">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {formData.deceasedIds && formData.deceasedIds.length > 0 ? (
                          formData.deceasedIds.map((item, idx) => (
                            <tr key={item.id} className="hover:bg-slate-50">
                              <td className="py-1.5 px-3 text-center text-slate-400 font-mono">
                                {idx + 1}
                              </td>
                              <td className="py-1.5 px-3 font-medium text-slate-800">{item.idType}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-700">{item.idNo}</td>
                              <td className="py-1.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDeceasedId(item.id)}
                                  className="text-rose-500 hover:text-rose-700 p-0.5 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-3 text-center text-slate-400">
                              No Record Found
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Deceased Subtab 4: Physical Description */}
              {deceasedSubTab === "physical" && (
                <div className="space-y-3">
                  {/* Inner sub-tabs inside Physical Description */}
                  <div className="flex flex-wrap items-center gap-2 pb-1">
                    {[
                      { id: "base", label: "Physical Description" },
                      { id: "general", label: "General (Face, Eyes, Deformities, Hair)" },
                      { id: "clothes", label: "Clothes Worn" },
                      { id: "marks", label: "Identification Marks" },
                    ].map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setPhysicalInnerTab(it.id as "base" | "general" | "clothes" | "marks")}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                          physicalInnerTab === it.id
                            ? "bg-blue-700 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {it.label}
                      </button>
                    ))}
                  </div>

                  {/* Physical Description Base */}
                  {physicalInnerTab === "base" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Body Build Type
                      </label>
                      <select
                        value={formData.bodyBuildType || "Medium"}
                        onChange={(e) => updateField("bodyBuildType", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="Thin">{t("पतला", "Thin")}</option>
                        <option value="Medium">{t("मध्यम", "Medium")}</option>
                        <option value="Muscular">{t("गठीला", "Muscular")}</option>
                        <option value="Heavy">{t("भारी", "Heavy / Fat")}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Body Complexion Type
                      </label>
                      <select
                        value={formData.bodyComplexionType || "Wheatish"}
                        onChange={(e) => updateField("bodyComplexionType", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="Fair">{t("गोरा", "Fair")}</option>
                        <option value="Wheatish">{t("गेहुंआ", "Wheatish")}</option>
                        <option value="Shallow">{t("सांवला", "Shallow")}</option>
                        <option value="Dark">{t("काला", "Dark")}</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Gender *</label>
                      <select
                        value={formData.gender}
                        onChange={(e) => updateField("gender", e.target.value)}
                        className={`w-full px-2 py-1.5 border rounded-md bg-white font-bold ${inputErrorClass(
                          "gender"
                        )}`}
                      >
                        <option value="">-- Select Gender --</option>
                        <option value="Male">{t("पुरुष", "Male")}</option>
                        <option value="Female">{t("महिला", "Female")}</option>
                        <option value="Other">{t("अन्य", "Other")}</option>
                        <option value="Unknown">{t("अज्ञात", "Unknown")}</option>
                      </select>
                      {getFieldError("gender") && (
                        <p className="text-[10px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{getFieldError("gender")}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Height Range From - To */}
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-2">
                    <span className="font-bold text-xs text-slate-900 block">{t("कद सीमा", "Height Range")}</span>
                    <div className="grid grid-cols-2 gap-4">
                      {/* From */}
                      <div>
                        <span className="text-[10px] text-slate-500 font-medium block mb-1">Height Range From</span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            placeholder="Feet"
                            value={formData.heightFeetFrom || ""}
                            onChange={(e) => updateField("heightFeetFrom", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                          <input
                            type="text"
                            placeholder="Inches"
                            value={formData.heightInchesFrom || ""}
                            onChange={(e) => updateField("heightInchesFrom", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                          <input
                            type="text"
                            placeholder="Cms"
                            value={formData.heightCmsFrom || ""}
                            onChange={(e) => updateField("heightCmsFrom", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                        </div>
                      </div>

                      {/* To */}
                      <div>
                        <span className="text-[10px] text-slate-500 font-medium block mb-1">Height Range To</span>
                        <div className="grid grid-cols-3 gap-1.5">
                          <input
                            type="text"
                            placeholder="Feet"
                            value={formData.heightFeetTo || ""}
                            onChange={(e) => updateField("heightFeetTo", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                          <input
                            type="text"
                            placeholder="Inches"
                            value={formData.heightInchesTo || ""}
                            onChange={(e) => updateField("heightInchesTo", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                          <input
                            type="text"
                            placeholder="Cms"
                            value={formData.heightCmsTo || ""}
                            onChange={(e) => updateField("heightCmsTo", e.target.value)}
                            className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-center"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* General (Face, Eyes, Deformities, Hair) */}
              {physicalInnerTab === "general" && (
                <div className="space-y-4">
                  {/* Face group */}
                  <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60">
                    <span className="font-bold text-xs text-slate-800 block mb-2">{t("चेहरा", "Face")}</span>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                      <div>
                        <label className="text-[10px] text-slate-500 block">Face Type</label>
                        <input
                          type="text"
                          value={formData.faceType || "Oval"}
                          onChange={(e) => updateField("faceType", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Forehead</label>
                        <input
                          type="text"
                          value={formData.forehead || "Broad"}
                          onChange={(e) => updateField("forehead", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Cheek</label>
                        <input
                          type="text"
                          value={formData.cheek || "Normal"}
                          onChange={(e) => updateField("cheek", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Beard</label>
                        <input
                          type="text"
                          value={formData.beard || "Clean Shaven"}
                          onChange={(e) => updateField("beard", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Moustaches</label>
                        <input
                          type="text"
                          value={formData.moustaches || "Small Trimmed"}
                          onChange={(e) => updateField("moustaches", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Eyes group */}
                  <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60">
                    <span className="font-bold text-xs text-slate-800 block mb-2">{t("आँखें", "Eyes")}</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div>
                        <label className="text-[10px] text-slate-500 block">Eyes Color</label>
                        <input
                          type="text"
                          value={formData.eyesColor || "Black"}
                          onChange={(e) => updateField("eyesColor", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Using Specs</label>
                        <select
                          value={formData.usingSpecs || "No"}
                          onChange={(e) => updateField("usingSpecs", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        >
                          <option value="No">No</option>
                          <option value="Yes">Yes</option>
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Eye Brow</label>
                        <input
                          type="text"
                          value={formData.eyeBrowShape || "Arched"}
                          onChange={(e) => updateField("eyeBrowShape", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Squint / Blinking</label>
                        <input
                          type="text"
                          value={formData.squint || "No"}
                          onChange={(e) => updateField("squint", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Hair group */}
                  <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60">
                    <span className="font-bold text-xs text-slate-800 block mb-2">{t("बाल", "Hair")}</span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div>
                        <label className="text-[10px] text-slate-500 block">Hair Color</label>
                        <input
                          type="text"
                          value={formData.hairColor || "Black"}
                          onChange={(e) => updateField("hairColor", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Hair Type &amp; Length</label>
                        <input
                          type="text"
                          value={formData.hairType || "Straight, Short"}
                          onChange={(e) => updateField("hairType", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Hair Cut &amp; Style</label>
                        <input
                          type="text"
                          value={formData.hairCut || "Normal cut"}
                          onChange={(e) => updateField("hairCut", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] text-slate-500 block">Using Wig / Dye</label>
                        <input
                          type="text"
                          value={formData.usingWig || "No"}
                          onChange={(e) => updateField("usingWig", e.target.value)}
                          className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Clothes Worn */}
              {physicalInnerTab === "clothes" && (
                <div className="space-y-3">
                  <div className="flex items-center gap-3 pb-2 border-b border-slate-200">
                    <span className="text-[11px] font-semibold text-slate-700">In Person Gender:</span>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        name="clothesGender"
                        value="Male"
                        checked={formData.clothesInPersonGender === "Male"}
                        onChange={() => updateField("clothesInPersonGender", "Male")}
                      />
                      <span>Male</span>
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        name="clothesGender"
                        value="Female"
                        checked={formData.clothesInPersonGender === "Female"}
                        onChange={() => updateField("clothesInPersonGender", "Female")}
                      />
                      <span>Female</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Outer Top</label>
                      <input
                        type="text"
                        placeholder="e.g. Dark Blue Full Sleeve Shirt"
                        value={formData.clothesOuterTop || ""}
                        onChange={(e) => updateField("clothesOuterTop", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Outer Bottom</label>
                      <input
                        type="text"
                        placeholder="e.g. Black Denim Jeans"
                        value={formData.clothesOuterBottom || ""}
                        onChange={(e) => updateField("clothesOuterBottom", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Inner Top</label>
                      <input
                        type="text"
                        placeholder="e.g. White Cotton Vest"
                        value={formData.clothesInnerTop || ""}
                        onChange={(e) => updateField("clothesInnerTop", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Footwear</label>
                      <input
                        type="text"
                        placeholder="e.g. Brown Leather Shoes"
                        value={formData.clothesFootwear || ""}
                        onChange={(e) => updateField("clothesFootwear", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Identification Marks */}
              {physicalInnerTab === "marks" && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Tattoo Marks</label>
                      <input
                        type="text"
                        placeholder="e.g. OM tattoo on right forearm"
                        value={formData.marksTattooMarks || ""}
                        onChange={(e) => updateField("marksTattooMarks", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Scar Marks</label>
                      <input
                        type="text"
                        placeholder="e.g. Old surgical scar on left knee"
                        value={formData.marksScarMarks || ""}
                        onChange={(e) => updateField("marksScarMarks", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Moles (Small)</label>
                      <input
                        type="text"
                        placeholder="e.g. Small mole on right neck"
                        value={formData.marksMoles || ""}
                        onChange={(e) => updateField("marksMoles", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Blood Group</label>
                      <input
                        type="text"
                        placeholder="e.g. B+ or Unknown"
                        value={formData.marksBloodGroup || ""}
                        onChange={(e) => updateField("marksBloodGroup", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Burn Marks</label>
                      <input
                        type="text"
                        value={formData.marksBurnMarks || ""}
                        onChange={(e) => updateField("marksBurnMarks", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">Leucoderma (White)</label>
                      <input
                        type="text"
                        value={formData.marksLeucoderma || ""}
                        onChange={(e) => updateField("marksLeucoderma", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {t("अन्य (यदि कोई हो) — गहने, छल्ला या अन्य पहचान", "Others (if any) — jewellery, ring or other marks")}
                    </label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Silver ring worn on middle finger of right hand..."
                      value={formData.marksOthers || ""}
                      onChange={(e) => updateField("marksOthers", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 4: DEAD BODY DETAILS                                                 */}
          {/* ========================================================================= */}
          {activeTab === "deadBody" && (
            <div className="space-y-4">
              {/* Section 1: Physical Condition & Injuries */}
              <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Condition of the Dead Body *
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Normal Condition / Decomposed / Bloated"
                      value={formData.conditionOfDeadBody}
                      onChange={(e) => updateField("conditionOfDeadBody", e.target.value)}
                      className={`w-full px-2.5 py-1.5 border rounded-md font-semibold text-xs ${inputErrorClass(
                        "conditionOfDeadBody"
                      )}`}
                    />
                    {getFieldError("conditionOfDeadBody") && (
                      <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{getFieldError("conditionOfDeadBody")}</span>
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Detail of Blood on the Body
                      </label>
                      <textarea
                        rows={2}
                        value={formData.detailOfBloodOnBody || ""}
                        onChange={(e) => updateField("detailOfBloodOnBody", e.target.value)}
                        placeholder="e.g. Dried blood near nasal cavity and head..."
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Detail of Injuries / marks of violence on body *
                      </label>
                      <textarea
                        rows={2}
                        value={formData.detailOfInjuries}
                        onChange={(e) => updateField("detailOfInjuries", e.target.value)}
                        placeholder="e.g. Crush injury on frontal skull, abrasions on shoulder..."
                        className={`w-full px-2 py-1.5 border rounded-md font-medium ${inputErrorClass(
                          "detailOfInjuries"
                        )}`}
                      />
                      {getFieldError("detailOfInjuries") && (
                        <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{getFieldError("detailOfInjuries")}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Type of Stain & Detail of Stain */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {t("दाग का प्रकार", "Type of Stain")}
                      </label>
                      <select
                        value={formData.typeOfStain || ""}
                        onChange={(e) => updateField("typeOfStain", e.target.value)}
                        className="w-full h-8 px-2 py-1 border border-slate-300 rounded-md text-xs bg-white"
                      >
                        <option value="">Select</option>
                        <option value="Blood(Clotted)">Blood(Clotted)</option>
                        <option value="Blood(Liquid)">Blood(Liquid)</option>
                        <option value="Excreta">Excreta</option>
                        <option value="No Stain Found">No Stain Found</option>
                        <option value="Other">Other</option>
                        <option value="Saliva">Saliva</option>
                        <option value="Seminal">Seminal</option>
                        <option value="Vomit">Vomit</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        {t("दाग का विवरण", "Detail of stain")}
                      </label>
                      <textarea
                        rows={1}
                        value={formData.detailOfStain || ""}
                        onChange={(e) => updateField("detailOfStain", e.target.value)}
                        onInput={(e) => {
                          const el = e.currentTarget;
                          el.style.height = "auto";
                          el.style.height = `${el.scrollHeight}px`;
                        }}
                        placeholder={t("दाग का विवरण लिखें...", "Enter detail of stain...")}
                        className="w-full min-h-[32px] px-2.5 py-1.5 border border-slate-300 rounded-md text-xs bg-white overflow-hidden resize-none"
                      />
                    </div>
                  </div>

                  {/* Yes/No Check Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Apparel / article found? *</label>
                      <select
                        value={formData.whetherApparelFound}
                        onChange={(e) => updateField("whetherApparelFound", e.target.value as any)}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                      >
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Religious Attire found *</label>
                      <select
                        value={formData.religiousAttireFound}
                        onChange={(e) => updateField("religiousAttireFound", e.target.value as any)}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Evidence of Suicide *</label>
                      <select
                        value={formData.conditionsEvidencingSuicide}
                        onChange={(e) => updateField("conditionsEvidencingSuicide", e.target.value as any)}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white"
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Finger Tips Preserved? *</label>
                      <select
                        value={formData.fingerTipsPreserved}
                        onChange={(e) => updateField("fingerTipsPreserved", e.target.value as any)}
                        className="w-full px-2 py-1 border border-slate-300 rounded bg-white font-bold"
                      >
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Probable weapon of offence used
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Blunt force vehicular impact"
                        value={formData.probableWeapon || ""}
                        onChange={(e) => updateField("probableWeapon", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        Probable Cause of the Death
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Accidental trauma / asphyxia / drowning"
                        value={formData.probableCauseOfDeath || ""}
                        onChange={(e) => updateField("probableCauseOfDeath", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                      />
                    </div>
                  </div>
                </div>

              {/* Section 2: Age Panel */}
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-3">
                  <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                    <span className="font-bold text-xs text-slate-900">Age Panel</span>
                    <button
                      type="button"
                      onClick={handleResetAge}
                      className="px-2 py-1 bg-white hover:bg-slate-200 border border-slate-300 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Date of Birth</label>
                      <input
                        type="date"
                        max={new Date().toISOString().split("T")[0]}
                        value={formData.dateOfBirth || ""}
                        onChange={(e) => handleDobChange(e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Year of birth</label>
                      <input
                        type="text"
                        value={formData.yearOfBirth || ""}
                        onChange={(e) => updateField("yearOfBirth", e.target.value)}
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Age (Year/Month)</label>
                      <div className="grid grid-cols-2 gap-1">
                        <input
                          type="text"
                          placeholder="Yrs"
                          value={formData.ageYears || ""}
                          onChange={(e) => updateField("ageYears", e.target.value)}
                          className="px-1.5 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono text-center"
                        />
                        <input
                          type="text"
                          placeholder="Mos"
                          value={formData.ageMonths || ""}
                          onChange={(e) => updateField("ageMonths", e.target.value)}
                          className="px-1.5 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono text-center"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 mb-1">Age Range (From - To)</label>
                      <div className="grid grid-cols-2 gap-1">
                        <input
                          type="text"
                          placeholder="From"
                          value={formData.ageRangeFrom || ""}
                          onChange={(e) => updateField("ageRangeFrom", e.target.value)}
                          className="px-1.5 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono text-center"
                        />
                        <input
                          type="text"
                          placeholder="To"
                          value={formData.ageRangeTo || ""}
                          onChange={(e) => updateField("ageRangeTo", e.target.value)}
                          className="px-1.5 py-1.5 border border-slate-300 rounded bg-white text-xs font-mono text-center"
                        />
                      </div>
                    </div>
                  </div>
                </div>

              {/* Section 3: Upload Photo(s) */}
              <div className="space-y-3">
                  <div className={`flex items-center justify-between p-2.5 bg-slate-50 border rounded-lg ${formData.photos && formData.photos.length > 0 ? "border-slate-200" : inputErrorClass("photos")}`}>
                    <div>
                      <span className="font-bold text-xs text-slate-800 block">
                        Upload Photo(s) * (Front View, Lateral View, Top View)
                      </span>
                      <span className="text-[10px] text-slate-500">
                        Allowed: jpg, jpeg, gif • Individual Max: 2 MB • Total: 10 MB
                      </span>
                      {getFieldError("photos") && (
                        <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>{getFieldError("photos")}</span>
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setPhotoModalOpen(true)}
                      className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer hover:bg-slate-800 shrink-0"
                    >
                      <span>Upload Photo</span>
                    </button>
                  </div>

                  {/* Photo List Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100 text-slate-600 text-[11px] font-semibold">
                        <tr>
                          <th className="py-2 px-3">File Name</th>
                          <th className="py-2 px-3">File Type</th>
                          <th className="py-2 px-3">File Sub Type</th>
                          <th className="py-2 px-3">Description</th>
                          <th className="py-2 px-3 text-right">Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {formData.photos && formData.photos.length > 0 ? (
                          formData.photos.map((p) => (
                            <tr key={p.id} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono font-medium text-slate-800">{p.fileName}</td>
                              <td className="py-2 px-3 text-slate-600">{p.fileType}</td>
                              <td className="py-2 px-3 font-semibold text-slate-900">{p.fileSubType}</td>
                              <td className="py-2 px-3 text-slate-500">{p.fileDescription || "—"}</td>
                              <td className="py-2 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleDeletePhoto(p.id)}
                                  className="text-rose-500 hover:text-rose-700 p-1"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-4 text-center text-slate-400">
                              No photographs uploaded. Click &ldquo;+ Upload Photo&rdquo; to add.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: IDENTIFIER DETAILS (Only if Identified)                           */}
          {/* ========================================================================= */}
          {activeTab === "identifier" && formData.bodyType === "Identified" && (
            <div className="space-y-3">
              <div className="bg-emerald-50 border border-emerald-200 p-2.5 rounded-lg text-emerald-900 text-[11px]">
                <strong>{t("शव की पहचान विवरण:", "Body Identification Details:")}</strong>{" "}
                {t(
                  "शव की पहचान करने वाले व्यक्ति का विवरण एवं पहचान सम्बन्धी बयान।",
                  "Details of the person identifying the body and identification statement."
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t("पहचानकर्ता का नाम *", "Identifier Name *")}
                  </label>
                  <input
                    type="text"
                    value={formData.identifierName || ""}
                    onChange={(e) => updateField("identifierName", e.target.value)}
                    placeholder="e.g. Rameshwar Dayal"
                    className={`w-full px-2 py-1.5 border rounded-md ${inputErrorClass(
                      "identifierName"
                    )}`}
                  />
                  {getFieldError("identifierName") && (
                    <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      <span>{getFieldError("identifierName")}</span>
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Father&apos;s / Husband Name
                  </label>
                  <input
                    type="text"
                    value={formData.identifierFatherName || ""}
                    onChange={(e) => updateField("identifierFatherName", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Relation to Deceased
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Brother / Father / Relative"
                    value={formData.identifierRelation || ""}
                    onChange={(e) => updateField("identifierRelation", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t("पहचानकर्ता का पता", "Identifier Address")}
                  </label>
                  <input
                    type="text"
                    value={formData.identifierAddress || ""}
                    onChange={(e) => updateField("identifierAddress", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {t("फ़ोन नंबर", "Contact Phone")}
                  </label>
                  <input
                    type="text"
                    value={formData.identifierPhone || ""}
                    onChange={(e) => updateField("identifierPhone", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {t("पहचान का आधार व बयान", "Basis of Identification / Statement")}
                </label>
                <textarea
                  rows={2}
                  value={formData.identifierStatement || ""}
                  onChange={(e) => updateField("identifierStatement", e.target.value)}
                  placeholder="e.g. Identified through clothes, facial structure and Om tattoo on right arm..."
                  className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                />
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 6: UNNATURAL DEATH DETAILS                                           */}
          {/* ========================================================================= */}
          {activeTab === "unnatural" && (
            <div className="space-y-3.5">
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 space-y-3">
                <h4 className="font-bold text-xs text-slate-900 border-b border-slate-200 pb-1">
                  {t("मौका मुलाहिजा एवं शरीर की स्थिति", "Inquest Observations")}
                </h4>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Details of Mark of either having being forcibly removed or of being stained with blood or other matter
                  </label>
                  <textarea
                    rows={2}
                    value={formData.unnaturalMarkDetails || ""}
                    onChange={(e) => updateField("unnaturalMarkDetails", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {t("हाथ-पैरों की स्थिति", "Position of limb")}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Straight / flexed"
                      value={formData.positionOfLimb || ""}
                      onChange={(e) => updateField("positionOfLimb", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {t("आँखों की स्थिति", "Position of eyes")}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Open / semi-open"
                      value={formData.positionOfEyes || ""}
                      onChange={(e) => updateField("positionOfEyes", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      {t("मुँह की स्थिति", "Position of mouth")}
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Partially open"
                      value={formData.positionOfMouth || ""}
                      onChange={(e) => updateField("positionOfMouth", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Expression of Countenance (Face expression)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Calm / distorted"
                      value={formData.expressionOfCountenance || ""}
                      onChange={(e) => updateField("expressionOfCountenance", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      Article found in hand or body (hair, cloth etc)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. None / hair strand in fingers"
                      value={formData.articleFoundInHandOrBody || ""}
                      onChange={(e) => updateField("articleFoundInHandOrBody", e.target.value)}
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Are there any circumstances or rumours to show that deceased killed himself
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. No rumours, hit and run accident suspected"
                    value={formData.circumstancesSuicideRumours || ""}
                    onChange={(e) => updateField("circumstancesSuicideRumours", e.target.value)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Whether body samples have been collected for DNA fingerprinting or FSL examination *
                    </label>
                    <select
                      value={formData.samplesCollectedDnaFsl}
                      onChange={(e) => updateField("samplesCollectedDnaFsl", e.target.value as any)}
                      className={`w-full px-2 py-1.5 border rounded-md bg-white font-bold ${inputErrorClass(
                        "samplesCollectedDnaFsl"
                      )}`}
                    >
                      <option value="">-- Select Yes / No --</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                    {getFieldError("samplesCollectedDnaFsl") && (
                      <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{getFieldError("samplesCollectedDnaFsl")}</span>
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Is It Custodial Death / dowry Death? *
                    </label>
                    <select
                      value={formData.isCustodialDowryDeath}
                      onChange={(e) => updateField("isCustodialDowryDeath", e.target.value as any)}
                      className={`w-full px-2 py-1.5 border rounded-md bg-white ${inputErrorClass(
                        "isCustodialDowryDeath"
                      )}`}
                    >
                      <option value="">-- Select Yes / No --</option>
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </select>
                    {getFieldError("isCustodialDowryDeath") && (
                      <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3 shrink-0" />
                        <span>{getFieldError("isCustodialDowryDeath")}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          </div>

          {/* Form Actions Footer */}
          <div className="px-4 sm:px-6 lg:px-8 py-3 border-t border-slate-200 flex items-center justify-end shrink-0 bg-white shadow-[0_-2px_10px_rgba(0,0,0,0.03)]">
            {draftNotice && (
              <span className="ml-auto mr-3 text-[11px] font-semibold text-emerald-700">
                {draftNotice}
              </span>
            )}

            <div className="flex items-center gap-2">
              {(() => {
                const tabOrder: Array<typeof activeTab> = [
                  "general",
                  "informant",
                  "deceased",
                  "deadBody",
                  ...(formData.bodyType === "Identified" ? (["identifier"] as const) : []),
                  "unnatural",
                ];
                const currentIdx = tabOrder.indexOf(activeTab);
                const prevTab = currentIdx > 0 ? tabOrder[currentIdx - 1] : null;
                const nextTab = currentIdx >= 0 && currentIdx < tabOrder.length - 1 ? tabOrder[currentIdx + 1] : null;

                return activeTab === "unnatural" ? (
                  <>
                    {prevTab && (
                      <button
                        type="button"
                        onClick={() => setActiveTab(prevTab)}
                        className="px-4 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                      >
                        {t("पिछला", "Previous")}
                      </button>
                    )}
                    {onPrint && (
                      <button
                        type="button"
                        onClick={() => onPrint(formData)}
                        className="px-4 py-1.5 rounded-lg border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print
                      </button>
                    )}
                    <button
                      type="submit"
                      className="px-5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold shadow-xs cursor-pointer"
                    >
                      Submit
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveDraft}
                      className="px-4 py-1.5 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 font-bold cursor-pointer"
                    >
                      Save Draft
                    </button>
                    <button
                      type="button"
                      disabled={!prevTab}
                      onClick={() => prevTab && setActiveTab(prevTab)}
                      className="px-4 py-1.5 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {t("पिछला", "Previous")}
                    </button>
                    <button
                      type="button"
                      disabled={!nextTab}
                      onClick={() => nextTab && setActiveTab(nextTab)}
                      className="px-4 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {t("अगला", "Next")}
                    </button>
                  </>
                );
              })()}
            </div>
          </div>
        </form>

        {/* ========================================================================= */}
        {/* GD SEARCH POPUP MODAL                                                     */}
        {/* ========================================================================= */}
        {gdSearchModalOpen && (
          <div className="fixed inset-0 z-60 bg-white flex flex-col overflow-hidden animate-in fade-in-50 text-xs">
            <div className="w-full h-full flex flex-col overflow-hidden bg-white">
              <div className="px-4 sm:px-6 py-3 bg-slate-900 text-white flex items-center justify-between shrink-0">
                <span className="font-bold text-xs">Search &amp; View General Diary</span>
                <button
                  type="button"
                  onClick={() => setGdSearchModalOpen(false)}
                  className="text-white hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 space-y-3 flex-1 overflow-y-auto">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">GD/SD/DD Number</label>
                    <input
                      type="text"
                      value={gdSearchNo}
                      onChange={(e) => setGdSearchNo(e.target.value)}
                      placeholder="e.g. 2 or 007"
                      className="w-full px-2 py-1 border rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">General Diary Type</label>
                    <select
                      value={gdSearchType}
                      onChange={(e) => setGdSearchType(e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white"
                    >
                      <option value="">All Types</option>
                      {[...new Set(gdEntries.map((r) => r.typeDisplay).filter(Boolean))].map((type) => (
                        <option key={type} value={type}>{type}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">Date Range From</label>
                    <input
                      type="date"
                      max={new Date().toISOString().split("T")[0]}
                      value={gdSearchFrom}
                      onChange={(e) => setGdSearchFrom(e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">Date Range To</label>
                    <input
                      type="date"
                      max={new Date().toISOString().split("T")[0]}
                      value={gdSearchTo}
                      onChange={(e) => setGdSearchTo(e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-600 mb-0.5">Entry for (Officer)</label>
                    <select
                      value={gdSearchOfficer}
                      onChange={(e) => setGdSearchOfficer(e.target.value)}
                      className="w-full px-2 py-1 border rounded bg-white"
                    >
                      <option value="">All Officers</option>
                      {[...new Set(gdEntries.map((r) => r.entryForOfficer?.name).filter(Boolean))].map((off) => (
                        <option key={off} value={off}>{off}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setGdSearchNo("");
                        setGdSearchType("");
                        setGdSearchFrom("");
                        setGdSearchTo("");
                        setGdSearchOfficer("");
                      }}
                      className="px-3 py-1 bg-slate-200 text-slate-700 rounded text-xs cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Table */}
                <div className="border border-slate-200 rounded-lg overflow-hidden flex-1 overflow-y-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-slate-100 text-slate-600 text-[10px] font-semibold sticky top-0">
                      <tr>
                        <th className="py-1.5 px-2 text-center w-10">Select</th>
                        <th className="py-1.5 px-2">GD No</th>
                        <th className="py-1.5 px-2">Type</th>
                        <th className="py-1.5 px-2">Entry for Officer</th>
                        <th className="py-1.5 px-2">Date Time</th>
                        <th className="py-1.5 px-2">Subject / Brief</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {gdLoading ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-slate-500">
                            Loading General Diary entries...
                          </td>
                        </tr>
                      ) : filteredGdEntries.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-slate-500">
                            No General Diary entries found.
                          </td>
                        </tr>
                      ) : (
                        filteredGdEntries.map((row) => (
                          <tr
                            key={row.id}
                            onClick={() => setSelectedGdRow(row.id)}
                            className={`hover:bg-slate-50 cursor-pointer ${
                              selectedGdRow === row.id ? "bg-amber-50" : ""
                            }`}
                          >
                            <td className="py-1.5 px-2 text-center">
                              <input
                                type="radio"
                                name="gdSelect"
                                checked={selectedGdRow === row.id}
                                onChange={() => setSelectedGdRow(row.id)}
                              />
                            </td>
                            <td className="py-1.5 px-2 font-mono font-bold text-slate-900">{row.gdNumber}</td>
                            <td className="py-1.5 px-2 text-slate-600">{row.typeDisplay}</td>
                            <td className="py-1.5 px-2 text-slate-700">{row.entryForOfficer?.name || "—"}</td>
                            <td className="py-1.5 px-2 font-mono text-slate-500 text-[11px]">
                              {row.activityDateTime || row.officialCreationTimestamp?.slice(0, 16).replace("T", " ")}
                            </td>
                            <td className="py-1.5 px-2 text-slate-800 line-clamp-1">{row.subject || row.narrative}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-2.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setGdSearchModalOpen(false)}
                  className="px-3 py-1 border rounded text-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleSelectGdSubmit}
                  className="px-4 py-1 bg-slate-900 text-white rounded font-medium"
                >
                  Submit
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* PHOTO UPLOAD POPUP MODAL                                                  */}
        {/* ========================================================================= */}
        {photoModalOpen && (
          <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-2xs">
            <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-md flex flex-col overflow-hidden animate-in fade-in-50 text-xs">
              <div className="p-3 bg-slate-900 text-white flex items-center justify-between">
                <span className="font-bold text-xs">Upload Photo (Photograph)</span>
                <button
                  type="button"
                  onClick={() => setPhotoModalOpen(false)}
                  className="text-white hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    File Type *
                  </label>
                  <input
                    type="text"
                    readOnly
                    value="Photograph"
                    className="w-full px-2 py-1.5 border border-slate-200 rounded bg-slate-100 text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    File Sub Type *
                  </label>
                  <select
                    value={newPhotoSubType}
                    onChange={(e) => setNewPhotoSubType(e.target.value as any)}
                    className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white font-semibold"
                  >
                    <option value="Front View">Front View</option>
                    <option value="Lateral View">Lateral View</option>
                    <option value="Top View">Top View</option>
                    <option value="Close-up of Marks">Close-up of Marks</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    File Upload (Browse / Choose file) *
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setNewPhotoName(file.name);
                        const reader = new FileReader();
                        reader.onload = async (re) => {
                          const raw = (re.target?.result as string) || "";
                          try {
                            const compressed = await compressImage(raw, 400, 500, 0.75);
                            setNewPhotoUrl(compressed);
                          } catch {
                            setNewPhotoUrl(raw);
                          }
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-slate-900 file:text-white hover:file:bg-slate-800"
                  />
                  <span className="text-[10px] text-slate-400 block mt-1">
                    Allowed: jpg, jpeg, gif • Max 2 MB
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    File Description (Max 100 characters)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={100}
                    value={newPhotoDesc}
                    onChange={(e) => setNewPhotoDesc(e.target.value)}
                    placeholder="Enter description (e.g. Frontal face view showing eyebrow scar)..."
                    className="w-full px-2 py-1.5 border border-slate-300 rounded text-xs"
                  />
                  <span className="text-[10px] text-slate-400 block text-right">
                    {newPhotoDesc.length}/100 chars
                  </span>
                </div>
              </div>

              <div className="p-3 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
                <button
                  type="button"
                  onClick={() => setPhotoModalOpen(false)}
                  className="px-3 py-1.5 border rounded text-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleAddPhoto}
                  className="px-4 py-1.5 bg-slate-900 text-white rounded font-medium cursor-pointer hover:bg-slate-800"
                >
                  Upload
                </button>
              </div>
            </div>
          </div>
        )}


      </div>
    </div>
  );
}
