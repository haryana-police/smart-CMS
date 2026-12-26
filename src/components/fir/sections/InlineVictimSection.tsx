"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  User,
  MapPin,
  FileText,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  AlertCircle,
  Calendar,
  Layers,
  Edit2,
  UserCheck,
} from "lucide-react";
import { FIRAliasEntry, FIRIdentificationEntry } from "@/types";
import { useAuth } from "@/context/AuthContext";
import { getTodayIsoIST } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { AutoSuggestField } from "@/components/ui/auto-suggest-field";
import {
  GENDER_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  RELATION_TYPE_OPTIONS,
  CASTE_CATEGORY_OPTIONS,
  IDENTIFICATION_TYPE_OPTIONS,
  getDynamicGenderOptions,
  getDynamicMaritalStatusOptions,
  getDynamicRelationTypes,
  getDynamicCasteCategories,
  getDynamicIdentificationTypes,
} from "@/components/fir/firDropdownConstants";

export interface VictimItemData {
  id: string;
  srNo?: number;
  name?: string;
  uid?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  fullName?: string;
  aliases?: FIRAliasEntry[];
  gender?: string;
  maritalStatus?: string;
  relationType?: string;
  relativeName?: string;
  relativeAliasName?: string;
  mobile?: string;
  landline?: string;
  email?: string;
  category?: string;
  victimClassification?: "Adult" | "Child";
  victimType?: string;
  medicalExamRequiredForAge?: boolean;
  age?: number | string;
  // Age panel
  dob?: string;
  yearOfBirth?: string;
  ageYears?: string;
  ageMonths?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  // Address
  address?: string;
  permHouseNo?: string;
  permStreet?: string;
  permColony?: string;
  permCity?: string;
  permTehsil?: string;
  permCountry?: string;
  permState?: string;
  permDistrict?: string;
  permPs?: string;
  permPincode?: string;
  presentSameAsPerm?: boolean;
  presHouseNo?: string;
  presStreet?: string;
  presColony?: string;
  presCity?: string;
  presTehsil?: string;
  presCountry?: string;
  presState?: string;
  presDistrict?: string;
  presPs?: string;
  presPincode?: string;
  fullAddressString?: string;
  // Other Information
  occupation?: string;
  nationality?: string;
  identifications?: FIRIdentificationEntry[];
  // Statements
  statementText?: string;
  statements?: any[];
}

export interface InlineVictimSectionProps {
  victimsList: VictimItemData[];
  onAddVictim: (victim: VictimItemData) => void;
  onUpdateVictim: (victim: VictimItemData) => void;
  onDeleteVictim: (id: string) => void;
  onLinkComplainantAsVictim?: () => void;
  autofillComplainantData?: any;
  autofillTrigger?: number;
}

export const InlineVictimSection: React.FC<InlineVictimSectionProps> = ({
  victimsList,
  onAddVictim,
  onUpdateVictim,
  onDeleteVictim,
  onLinkComplainantAsVictim,
  autofillComplainantData,
  autofillTrigger,
}) => {
  const { currentUser } = useAuth();
  const defaultDistrict = currentUser?.district || "Panipat";
  const defaultCity = currentUser?.district || "Panipat";
  const defaultTehsil = currentUser?.district || "Panipat";
  const defaultPs = currentUser?.stationName || "PS City Panipat";
  const [editingId, setEditingId] = useState<string | null>(null);

  // Personal Info
  const [uid, setUid] = useState("");
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [aliases, setAliases] = useState<FIRAliasEntry[]>([]);
  const [tempAlias, setTempAlias] = useState("");
  const [gender, setGender] = useState<string>("");
  const [maritalStatus, setMaritalStatus] = useState("");
  const [relationType, setRelationType] = useState("Father");
  const [relativeName, setRelativeName] = useState("");
  const [relativeAliasName, setRelativeAliasName] = useState("");
  const [mobile, setMobile] = useState("");
  const [landline, setLandline] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [victimClassification, setVictimClassification] = useState<"Adult" | "Child" | "">("");
  const [medicalExamRequiredForAge, setMedicalExamRequiredForAge] = useState<boolean | null>(null);

  // Age Panel
  const [dob, setDob] = useState("");
  const [yearOfBirth, setYearOfBirth] = useState("");
  const [ageYears, setAgeYears] = useState("");
  const [ageMonths, setAgeMonths] = useState("");
  const [ageRangeFrom, setAgeRangeFrom] = useState("");
  const [ageRangeTo, setAgeRangeTo] = useState("");

  const YEAR_OPTIONS = useMemo(() => {
    const current = new Date().getFullYear();
    return Array.from({ length: 110 }, (_, i) => current - i);
  }, []);

  // Address
  const [permHouseNo, setPermHouseNo] = useState("");
  const [permStreet, setPermStreet] = useState("");
  const [permColony, setPermColony] = useState("");
  const [permCity, setPermCity] = useState(defaultCity);
  const [permTehsil, setPermTehsil] = useState(defaultTehsil);
  const [permCountry, setPermCountry] = useState("India");
  const [permState, setPermState] = useState("Haryana");
  const [permDistrict, setPermDistrict] = useState(defaultDistrict);
  const [permPs, setPermPs] = useState(defaultPs);
  const [permPincode, setPermPincode] = useState("");
  const [presentSameAsPerm, setPresentSameAsPerm] = useState(true);

  const [presHouseNo, setPresHouseNo] = useState("");
  const [presStreet, setPresStreet] = useState("");
  const [presColony, setPresColony] = useState("");
  const [presCity, setPresCity] = useState(defaultCity);
  const [presTehsil, setPresTehsil] = useState(defaultTehsil);
  const [presPs, setPresPs] = useState(defaultPs);
  const [presDistrict, setPresDistrict] = useState(defaultDistrict);
  const [presState, setPresState] = useState("Haryana");
  const [presPincode, setPresPincode] = useState("");

  // Other Information
  const [occupation, setOccupation] = useState("Private Job");
  const [nationality, setNationality] = useState("Indian");
  const [identifications, setIdentifications] = useState<FIRIdentificationEntry[]>([]);
  const [tempIdType, setTempIdType] = useState("Aadhar Card");
  const [tempIdNumber, setTempIdNumber] = useState("");

  // Statements
  const [statementText, setStatementText] = useState("");

  const [errors, setErrors] = useState<Record<string, string>>({});

  // Auto-fill victim form fields from complainant details
  useEffect(() => {
    if (autofillComplainantData && autofillTrigger) {
      const d = autofillComplainantData;
      if (d.firstName !== undefined) setFirstName(d.firstName);
      if (d.middleName !== undefined) setMiddleName(d.middleName);
      if (d.lastName !== undefined) setLastName(d.lastName);
      if (d.aliases && d.aliases.length > 0) setAliases(d.aliases);
      if (d.gender) setGender(d.gender);
      if (d.maritalStatus) setMaritalStatus(d.maritalStatus);
      if (d.relationType) setRelationType(d.relationType);
      if (d.relativeName !== undefined) setRelativeName(d.relativeName);
      if (d.relativeAliasName !== undefined) setRelativeAliasName(d.relativeAliasName);
      if (d.mobile !== undefined) setMobile(d.mobile.replace(/\D/g, "").slice(0, 10));
      if (d.landline !== undefined) setLandline(d.landline);
      if (d.email !== undefined) setEmail(d.email);
      if (d.category) setCategory(d.category);
      if (d.uid !== undefined) setUid(d.uid.replace(/\D/g, "").slice(0, 12));
      if (d.dob !== undefined) setDob(d.dob);
      if (d.yearOfBirth !== undefined) setYearOfBirth(d.yearOfBirth);
      if (d.ageYears !== undefined) {
        setAgeYears(d.ageYears ? String(Math.max(0, parseInt(d.ageYears, 10))) : "");
      }
      if (d.ageMonths !== undefined) {
        setAgeMonths(d.ageMonths ? String(Math.max(0, Math.min(11, parseInt(d.ageMonths, 10)))) : "");
      }
      if (d.ageYears) {
        const ageNum = parseInt(d.ageYears, 10);
        setVictimClassification(ageNum < 18 ? "Child" : "Adult");
      } else if (d.dob) {
        const bYear = new Date(d.dob).getFullYear();
        const cYear = new Date().getFullYear();
        setVictimClassification((cYear - bYear) < 18 ? "Child" : "Adult");
      } else {
        setVictimClassification("Adult");
      }
      // Permanent Address
      if (d.permHouseNo !== undefined) setPermHouseNo(d.permHouseNo);
      if (d.permStreet !== undefined) setPermStreet(d.permStreet);
      if (d.permColony !== undefined) setPermColony(d.permColony);
      if (d.permCity !== undefined) setPermCity(d.permCity);
      if (d.permTehsil !== undefined) setPermTehsil(d.permTehsil);
      if (d.permPs !== undefined) setPermPs(d.permPs);
      if (d.permDistrict !== undefined) setPermDistrict(d.permDistrict);
      if (d.permState !== undefined) setPermState(d.permState);
      if (d.permPincode !== undefined) setPermPincode(d.permPincode.replace(/\D/g, "").slice(0, 6));
      // Present Address
      if (d.presentSameAsPerm !== undefined) setPresentSameAsPerm(d.presentSameAsPerm);
      if (d.presHouseNo !== undefined) setPresHouseNo(d.presHouseNo);
      if (d.presStreet !== undefined) setPresStreet(d.presStreet);
      if (d.presColony !== undefined) setPresColony(d.presColony);
      if (d.presCity !== undefined) setPresCity(d.presCity);
      if (d.presTehsil !== undefined) setPresTehsil(d.presTehsil);
      if (d.presPs !== undefined) setPresPs(d.presPs);
      if (d.presDistrict !== undefined) setPresDistrict(d.presDistrict);
      if (d.presState !== undefined) setPresState(d.presState);
      if (d.presPincode !== undefined) setPresPincode(d.presPincode.replace(/\D/g, "").slice(0, 6));
      // Other
      if (d.occupation !== undefined) setOccupation(d.occupation);
      if (d.nationality !== undefined) setNationality(d.nationality);

      setSuccessNotice("Victim information form pre-filled automatically from Complainant details.");
      setErrorMsg(null);
    }
  }, [autofillTrigger]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const clearFieldError = (fieldName: string) => {
    if (errors[fieldName]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[fieldName];
        return next;
      });
    }
  };

  const handleClear = () => {
    setEditingId(null);
    setUid("");
    setFirstName("");
    setMiddleName("");
    setLastName("");
    setAliases([]);
    setTempAlias("");
    setGender("");
    setMaritalStatus("");
    setRelationType("Father");
    setRelativeName("");
    setRelativeAliasName("");
    setMobile("");
    setLandline("");
    setEmail("");
    setCategory("GENERAL");
    setVictimClassification("");
    setMedicalExamRequiredForAge(null);
    setDob("");
    setYearOfBirth("");
    setAgeYears("");
    setAgeMonths("");
    setAgeRangeFrom("");
    setAgeRangeTo("");
    setPermHouseNo("");
    setPermStreet("");
    setPermColony("");
    setPermCity(defaultCity);
    setPermTehsil(defaultTehsil);
    setPermCountry("India");
    setPermState("Haryana");
    setPermDistrict(defaultDistrict);
    setPermPs(defaultPs);
    setPermPincode("");
    setPresentSameAsPerm(true);
    setPresHouseNo("");
    setPresStreet("");
    setPresColony("");
    setPresCity(defaultCity);
    setPresDistrict(defaultDistrict);
    setPresState("Haryana");
    setPresPincode("");
    setOccupation("Private Job");
    setNationality("Indian");
    setIdentifications([]);
    setTempIdType("Aadhar Card");
    setTempIdNumber("");
    setStatementText("");
    setErrorMsg(null);
    setErrors({});
  };

  const handleEdit = (vic: VictimItemData) => {
    setEditingId(vic.id);
    setUid(vic.uid || "");
    const parts = (vic.name || vic.fullName || "").split(" ");
    setFirstName(vic.firstName || parts[0] || "");
    setMiddleName(vic.middleName || (parts.length > 2 ? parts.slice(1, -1).join(" ") : ""));
    setLastName(vic.lastName || (parts.length > 1 ? parts[parts.length - 1] : ""));
    setAliases(vic.aliases || []);
    setGender(vic.gender || "");
    setMaritalStatus(vic.maritalStatus || "");
    setRelationType(vic.relationType || "Father");
    setRelativeName(vic.relativeName || "");
    setRelativeAliasName(vic.relativeAliasName || "");
    setMobile(vic.mobile || "");
    setLandline(vic.landline || "");
    setEmail(vic.email || "");
    setCategory(vic.category || "GENERAL");
    setVictimClassification(vic.victimClassification || "Adult");
    setMedicalExamRequiredForAge(vic.medicalExamRequiredForAge !== undefined ? vic.medicalExamRequiredForAge : null);
    setDob(vic.dob || "");
    setYearOfBirth(vic.yearOfBirth || "");
    setAgeYears(vic.ageYears || (vic.age ? String(vic.age) : ""));
    setAgeMonths(vic.ageMonths || "");
    setAgeRangeFrom(vic.ageRangeFrom || "");
    setAgeRangeTo(vic.ageRangeTo || "");
    setPermHouseNo(vic.permHouseNo || "");
    setPermStreet(vic.permStreet || "");
    setPermColony(vic.permColony || "");
    setPermCity(vic.permCity || defaultCity);
    setPermTehsil(vic.permTehsil || defaultTehsil);
    setPermCountry(vic.permCountry || "India");
    setPermState(vic.permState || "Haryana");
    setPermDistrict(vic.permDistrict || defaultDistrict);
    setPermPs(vic.permPs || defaultPs);
    setPermPincode(vic.permPincode || "");
    setPresentSameAsPerm(vic.presentSameAsPerm ?? true);
    setPresHouseNo(vic.presHouseNo || "");
    setPresStreet(vic.presStreet || "");
    setPresColony(vic.presColony || "");
    setPresCity(vic.presCity || defaultCity);
    setPresDistrict(vic.presDistrict || defaultDistrict);
    setPresState(vic.presState || "Haryana");
    setPresPincode(vic.presPincode || "");
    setOccupation(vic.occupation || "Private Job");
    setNationality(vic.nationality || "Indian");
    setIdentifications(vic.identifications || []);
    setStatementText(vic.statementText || (vic.statements?.[0]?.text || ""));
    setErrorMsg(null);
    setErrors({});
    window.scrollTo({ top: 300, behavior: "smooth" });
  };

  const handleDobChange = (val: string) => {
    const todayIso = getTodayIsoIST();
    let clamped = val;
    if (clamped && clamped > todayIso) {
      clamped = todayIso;
    }
    setDob(clamped);
    clearFieldError("age");
    if (clamped) {
      const birth = new Date(clamped);
      const now = new Date();
      if (!isNaN(birth.getTime())) {
        let age = now.getFullYear() - birth.getFullYear();
        const m = now.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) {
          age--;
        }
        age = Math.max(0, age);
        setAgeYears(String(age));
        setYearOfBirth(String(birth.getFullYear()));
        setVictimClassification(age < 18 ? "Child" : "Adult");
      }
    }
  };

  const handleYearChange = (yearStr: string) => {
    const cleanYear = yearStr.replace(/\D/g, "").slice(0, 4);
    const currentYear = new Date().getFullYear();
    let validYear = cleanYear;
    if (cleanYear.length === 4) {
      const numY = Number(cleanYear);
      if (numY > currentYear) validYear = String(currentYear);
      else if (numY < 1900) validYear = "1900";
    }
    setYearOfBirth(validYear);
    clearFieldError("age");
    if (validYear.length === 4) {
      const yNum = Number(validYear);
      const calcAge = Math.max(0, currentYear - yNum);
      setAgeYears(String(calcAge));
      setVictimClassification(calcAge < 18 ? "Child" : "Adult");
      if (dob) {
        const parts = dob.split("-");
        if (parts.length === 3) {
          const updatedDob = `${validYear}-${parts[1]}-${parts[2]}`;
          const todayIso = getTodayIsoIST();
          setDob(updatedDob > todayIso ? todayIso : updatedDob);
        }
      } else {
        const defaultDob = `${validYear}-01-01`;
        const todayIso = getTodayIsoIST();
        setDob(defaultDob > todayIso ? todayIso : defaultDob);
      }
    }
  };

  const handleResetAge = () => {
    setDob("");
    setYearOfBirth("");
    setAgeYears("");
    setAgeMonths("");
    setAgeRangeFrom("");
    setAgeRangeTo("");
  };

  const handleAddAlias = () => {
    if (!tempAlias.trim()) return;
    setAliases([...aliases, { id: `alias-${Date.now()}`, aliasName: tempAlias.trim() }]);
    setTempAlias("");
  };

  const handleDeleteAlias = (idx: number) => {
    setAliases(aliases.filter((_, i) => i !== idx));
  };

  const handleAddIdentification = () => {
    if (!tempIdNumber.trim()) return;
    setIdentifications([
      ...identifications,
      { id: `id-${Date.now()}`, idType: tempIdType, idNumber: tempIdNumber.trim() },
    ]);
    setTempIdNumber("");
  };

  const handleDeleteIdentification = (idx: number) => {
    setIdentifications(identifications.filter((_, i) => i !== idx));
  };

  const handleSubmit = () => {
    setErrorMsg(null);
    setSuccessNotice(null);

    const newErrors: Record<string, string> = {};

    if (!firstName.trim()) {
      newErrors.firstName = "Victim First Name is mandatory.";
    }
    if (!gender || !gender.trim()) {
      newErrors.gender = "Victim Gender is mandatory.";
    }
    if (!victimClassification) {
      newErrors.victimClassification = "Victim Classification is mandatory.";
    }
    if (medicalExamRequiredForAge === null || medicalExamRequiredForAge === undefined) {
      newErrors.medicalExamRequiredForAge = "Medical Examination Required to Determine Age is mandatory.";
    }
    if (!permCity.trim()) {
      newErrors.permCity = "Village / Town / City is mandatory in Address Details.";
    }
    if (!permDistrict.trim()) {
      newErrors.permDistrict = "District is mandatory in Address Details.";
    }
    if (!permState.trim()) {
      newErrors.permState = "State is mandatory in Address Details.";
    }
    if (!permCountry.trim()) {
      newErrors.permCountry = "Country is mandatory in Address Details.";
    }
    if (!nationality.trim()) {
      newErrors.nationality = "Country of Nationality is mandatory in Other Information.";
    }
    if (ageRangeFrom && ageRangeTo && Number(ageRangeTo) < Number(ageRangeFrom)) {
      newErrors.ageRange = `Age Range "To" (${ageRangeTo}) must be greater than or equal to "From" (${ageRangeFrom}).`;
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstError = Object.values(newErrors)[0];
      setErrorMsg(firstError || "Please fill all mandatory fields marked with an asterisk (*).");
      return;
    }

    const calculatedName = [firstName.trim(), middleName.trim(), lastName.trim()].filter(Boolean).join(" ");
    const fullAddress = [
      permHouseNo,
      permStreet,
      permColony,
      permCity,
      permDistrict,
      permState,
      permPincode,
    ]
      .filter(Boolean)
      .join(", ");

    const victimData: VictimItemData = {
      id: editingId || `vic-${Date.now()}`,
      srNo: editingId ? undefined : victimsList.length + 1,
      name: calculatedName,
      fullName: calculatedName,
      firstName: firstName.trim(),
      middleName: middleName.trim() || undefined,
      lastName: lastName.trim() || undefined,
      uid: uid.trim() || undefined,
      aliases,
      gender,
      maritalStatus,
      relationType,
      relativeName: relativeName.trim() || undefined,
      relativeAliasName: relativeAliasName.trim() || undefined,
      mobile: mobile.trim() || undefined,
      landline: landline.trim() || undefined,
      email: email.trim() || undefined,
      category,
      victimClassification: (victimClassification as "Adult" | "Child") || "Adult",
      victimType: "Victim",
      medicalExamRequiredForAge: medicalExamRequiredForAge ?? false,
      age: ageYears || undefined,
      dob: dob || undefined,
      yearOfBirth: yearOfBirth || undefined,
      ageYears: ageYears || undefined,
      ageMonths: ageMonths || undefined,
      ageRangeFrom: ageRangeFrom || undefined,
      ageRangeTo: ageRangeTo || undefined,
      address: fullAddress || "Address on Record",
      fullAddressString: fullAddress || "Address on Record",
      permHouseNo: permHouseNo.trim() || undefined,
      permStreet: permStreet.trim() || undefined,
      permColony: permColony.trim() || undefined,
      permCity: permCity.trim() || undefined,
      permTehsil: permTehsil.trim() || undefined,
      permCountry: permCountry.trim() || undefined,
      permState: permState.trim() || undefined,
      permDistrict: permDistrict.trim() || undefined,
      permPs: permPs.trim() || undefined,
      permPincode: permPincode.trim() || undefined,
      presentSameAsPerm,
      presHouseNo: presentSameAsPerm ? permHouseNo : presHouseNo,
      presStreet: presentSameAsPerm ? permStreet : presStreet,
      presColony: presentSameAsPerm ? permColony : presColony,
      presCity: presentSameAsPerm ? permCity : presCity,
      presDistrict: presentSameAsPerm ? permDistrict : presDistrict,
      presState: presentSameAsPerm ? permState : presState,
      presPincode: presentSameAsPerm ? permPincode : presPincode,
      occupation: occupation.trim() || undefined,
      nationality: nationality.trim() || undefined,
      identifications,
      statementText: statementText.trim() || undefined,
      statements: statementText.trim()
        ? [{ id: `stmt-${Date.now()}`, text: statementText.trim(), date: new Date().toISOString() }]
        : [],
    };

    if (editingId) {
      onUpdateVictim(victimData);
      setSuccessNotice(`Victim "${calculatedName}" updated successfully.`);
    } else {
      onAddVictim(victimData);
      setSuccessNotice(`Victim "${calculatedName}" added to the FIR.`);
    }

    handleClear();
  };

  return (
    <div className="space-y-6">
      {/* INLINE ENTRY CARD */}
      <Card className="border-pink-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
        <CardHeader className="py-3 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-pink-100 border border-pink-300 flex items-center justify-center text-pink-700">
              <User className="w-4 h-4" />
            </div>
            <div>
              <CardTitle className="text-sm font-bold text-slate-800 tracking-tight">
                {editingId ? "Edit Victim Record" : "Victim Information Form"}
              </CardTitle>

            </div>
          </div>
          <div className="flex items-center gap-2">
            {onLinkComplainantAsVictim && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onLinkComplainantAsVictim}
                className="text-xs text-pink-800 border-pink-300 hover:bg-pink-100 flex items-center gap-1 h-7"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Link Complainant as Victim
              </Button>
            )}
            {editingId && (
              <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
                Editing Record
              </span>
            )}
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-6 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successNotice && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-700 flex items-center gap-2 font-medium">
              <Check className="w-4 h-4 shrink-0" />
              <span>{successNotice}</span>
            </div>
          )}

          {/* 1. PERSONAL INFORMATION */}
          <div className="space-y-4">
            <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
              <User className="w-3.5 h-3.5 text-blue-600" />
              1. Personal Information
            </h4>
              {/* Row 1: First Name, Middle Name, Last Name (matches Complainant Personal Info) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <VoiceInputButton
                      onTranscript={(t) => {
                        setFirstName(t);
                        clearFieldError("firstName");
                      }}
                      currentValue={firstName}
                      fieldLabel="Victim First Name"
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={firstName}
                    placeholder="e.g. Meena"
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      clearFieldError("firstName");
                    }}
                    className={`w-full p-2 rounded-lg border text-xs focus:ring-1 focus:ring-pink-600 ${
                      errors.firstName ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                    }`}
                    required
                  />
                  {errors.firstName && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.firstName}</p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">Middle Name</label>
                    <VoiceInputButton
                      onTranscript={(t) => setMiddleName(t)}
                      currentValue={middleName}
                      fieldLabel="Victim Middle Name"
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={middleName}
                    onChange={(e) => setMiddleName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs focus:ring-1 focus:ring-pink-600"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700 block">Last Name</label>
                    <VoiceInputButton
                      onTranscript={(t) => setLastName(t)}
                      currentValue={lastName}
                      fieldLabel="Victim Last Name"
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={lastName}
                    placeholder="e.g. Sharma"
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs focus:ring-1 focus:ring-pink-600"
                  />
                </div>

                {/* Row 2: Gender, Marital Status, Category */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Gender <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => {
                      setGender(e.target.value);
                      clearFieldError("gender");
                    }}
                    className={`w-full p-2 rounded-lg border bg-white text-xs ${
                      errors.gender ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                    }`}
                    required
                  >
                    <option value="">-- Select Gender --</option>
                    {getDynamicGenderOptions().map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                  {errors.gender && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.gender}</p>
                  )}
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Marital Status</label>
                  <select
                    value={maritalStatus}
                    onChange={(e) => setMaritalStatus(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    <option value="">Select marital status</option>
                    {getDynamicMaritalStatusOptions().map((ms) => (
                      <option key={ms} value={ms}>
                        {ms}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    {CASTE_CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Row 3: Mobile Number, Relation Type, Relative Name */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Mobile Number</label>
                  <div className="flex">
                    <span className="p-2 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg text-slate-500 font-mono text-xs">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit number"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))}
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
                      className="w-full p-2 rounded-r-lg border border-slate-300 font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Relation Type</label>
                  <select
                    value={relationType}
                    onChange={(e) => setRelationType(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    {getDynamicRelationTypes().map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Relative Name</label>
                    <VoiceInputButton
                      onTranscript={(text) => setRelativeName((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={relativeName}
                    onChange={(e) => setRelativeName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              {/* Additional Victim Personal Details */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Relative Alias Name</label>
                    <VoiceInputButton
                      onTranscript={(text) => setRelativeAliasName((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={relativeAliasName}
                    onChange={(e) => setRelativeAliasName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">UID (Aadhaar Number)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="12 digit UID"
                    maxLength={12}
                    value={uid}
                    onChange={(e) => setUid(e.target.value.replace(/\D/g, "").slice(0, 12))}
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
                    className="w-full p-2 rounded-lg border border-slate-300 font-mono text-xs focus:ring-1 focus:ring-pink-600"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Landline Number</label>
                  <input
                    type="tel"
                    value={landline}
                    onChange={(e) => setLandline(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Email ID</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              {/* Aliases */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-700 block">Aliases</label>
                  <VoiceInputButton
                    onTranscript={(t) => setTempAlias(t)}
                    currentValue={tempAlias}
                    fieldLabel="Alias / Nickname"
                    iconOnly={true}
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter alias name..."
                    value={tempAlias}
                    onChange={(e) => setTempAlias(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <Button
                    type="button"
                    onClick={handleAddAlias}
                    className="bg-slate-800 hover:bg-slate-900 text-white text-xs px-3"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add Alias
                  </Button>
                </div>

                {aliases.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-white mt-2">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2 w-14">S. No.</th>
                          <th className="p-2">Alias Name</th>
                          <th className="p-2 w-16 text-center">Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {aliases.map((a, i) => (
                          <tr key={a.id}>
                            <td className="p-2 font-bold text-slate-500">{i + 1}</td>
                            <td className="p-2 font-medium">{a.aliasName}</td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteAlias(i)}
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

              {/* Victim Classification & Medical Examination */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-pink-50/60 rounded-xl border border-pink-200">
                <div>
                  <label className="font-bold text-slate-800 block mb-1">
                    Victim Classification <span className="text-red-500">*</span>
                  </label>
                  <div className={`flex items-center gap-4 mt-1 p-1.5 rounded-lg ${
                    errors.victimClassification ? "border border-red-500 bg-red-50/50" : ""
                  }`}>
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                      <input
                        type="radio"
                        name="victimClassInline"
                        checked={victimClassification === "Adult"}
                        onChange={() => {
                          setVictimClassification("Adult");
                          clearFieldError("victimClassification");
                        }}
                      />
                      <span>Adult</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-pink-900">
                      <input
                        type="radio"
                        name="victimClassInline"
                        checked={victimClassification === "Child"}
                        onChange={() => {
                          setVictimClassification("Child");
                          clearFieldError("victimClassification");
                        }}
                      />
                      <span>Child (POCSO)</span>
                    </label>
                  </div>
                  {errors.victimClassification && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.victimClassification}</p>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-800 block mb-1">
                    Medical Examination Required to Determine Age? <span className="text-red-500">*</span>
                  </label>
                  <div className={`flex items-center gap-4 mt-1 p-1.5 rounded-lg ${
                    errors.medicalExamRequiredForAge ? "border border-red-500 bg-red-50/50" : ""
                  }`}>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="medExamInline"
                        checked={medicalExamRequiredForAge === true}
                        onChange={() => {
                          setMedicalExamRequiredForAge(true);
                          clearFieldError("medicalExamRequiredForAge");
                        }}
                      />
                      <span>Yes</span>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="medExamInline"
                        checked={medicalExamRequiredForAge === false}
                        onChange={() => {
                          setMedicalExamRequiredForAge(false);
                          clearFieldError("medicalExamRequiredForAge");
                        }}
                      />
                      <span>No</span>
                    </label>
                  </div>
                  {errors.medicalExamRequiredForAge && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.medicalExamRequiredForAge}</p>
                  )}
                </div>
              </div>

              {/* Age Panel */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Age Determination Panel
                  </span>
                  <button
                    type="button"
                    onClick={handleResetAge}
                    className="text-[11px] text-red-600 hover:underline flex items-center gap-1 font-semibold"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset Age
                  </button>
                </div>

                <div className="flex flex-wrap items-end gap-3">
                  {/* Date of Birth */}
                  <div className="w-full sm:w-[190px] shrink-0">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="font-semibold text-slate-700 text-xs whitespace-nowrap">Date of Birth (DOB)</label>
                      <span className="text-[10px] text-slate-400 font-medium whitespace-nowrap">(Max: Today)</span>
                    </div>
                    <DatePickerDDMMYYYY
                      value={dob}
                      max={getTodayIsoIST()}
                      onChange={(e) => handleDobChange(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                    />
                  </div>

                  {/* Year of Birth */}
                  <div className="w-full sm:w-[95px] shrink-0">
                    <label className="font-semibold text-slate-700 text-xs block mb-1 whitespace-nowrap">Year of Birth</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1900}
                      max={new Date().getFullYear()}
                      placeholder="YYYY"
                      value={yearOfBirth}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={(e) => {
                        if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                      }}
                      onChange={(e) => handleYearChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      className="w-full p-2 h-9 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center"
                    />
                  </div>

                  {/* Age in Years */}
                  <div className="w-full sm:w-[76px] shrink-0">
                    <label className="font-semibold text-slate-700 text-xs block mb-1 whitespace-nowrap" title="Age in Years">
                      Age (Yrs)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="125"
                      placeholder="Yrs"
                      value={ageYears}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={(e) => {
                        if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                      }}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "");
                        setAgeYears(val ? String(Math.max(0, parseInt(val, 10))) : "");
                        clearFieldError("age");
                      }}
                      className="w-full p-2 h-9 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center"
                    />
                  </div>

                  {/* Age in Months */}
                  <div className="w-full sm:w-[82px] shrink-0">
                    <label className="font-semibold text-slate-700 text-xs block mb-1 whitespace-nowrap" title="Age in Months">
                      Age (Mths)
                    </label>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      max="11"
                      placeholder="Mos"
                      value={ageMonths}
                      onWheel={(e) => e.currentTarget.blur()}
                      onKeyDown={(e) => {
                        if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                      }}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "");
                        setAgeMonths(val ? String(Math.max(0, Math.min(11, parseInt(val, 10)))) : "");
                      }}
                      className="w-full p-2 h-9 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center"
                    />
                  </div>

                  {/* Age Range (From - To) */}
                  <div className="w-full sm:w-[270px] shrink-0">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700 text-xs">
                        Age Range (From - To)
                      </label>
                      {ageRangeFrom && ageRangeTo && Number(ageRangeTo) < Number(ageRangeFrom) && (
                        <span className="text-[10px] text-red-600 font-bold animate-pulse">
                          "To" must be ≥ {ageRangeFrom}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="125"
                          placeholder="From (e.g. 12)"
                          value={ageRangeFrom}
                          onWheel={(e) => e.currentTarget.blur()}
                          onKeyDown={(e) => {
                            if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                          }}
                          onChange={(e) => {
                            const clean = e.target.value.replace(/\D/g, "");
                            setAgeRangeFrom(clean);
                            clearFieldError("age");
                          }}
                          onBlur={() => {
                            if (ageRangeFrom && ageRangeTo && Number(ageRangeTo) < Number(ageRangeFrom)) {
                              setAgeRangeTo(ageRangeFrom);
                            }
                          }}
                          className="w-full p-2 h-9 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                        />
                      </div>
                      <span className="text-slate-400 font-bold text-xs shrink-0">to</span>
                      <div className="relative flex-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={ageRangeFrom ? Number(ageRangeFrom) : 0}
                          max="125"
                          placeholder="To (e.g. 21)"
                          value={ageRangeTo}
                          onWheel={(e) => e.currentTarget.blur()}
                          onKeyDown={(e) => {
                            if (e.key === "-" || e.key === "+" || e.key === "e" || e.key === "E") e.preventDefault();
                          }}
                          onChange={(e) => {
                            const clean = e.target.value.replace(/\D/g, "");
                            setAgeRangeTo(clean);
                            clearFieldError("age");
                          }}
                          onBlur={() => {
                            if (ageRangeFrom && ageRangeTo) {
                              const numFrom = Number(ageRangeFrom);
                              const numTo = Number(ageRangeTo);
                              if (numTo < numFrom) {
                                setAgeRangeTo(ageRangeFrom);
                              }
                            }
                          }}
                          className={`w-full p-2 h-9 rounded-lg border font-mono text-xs bg-white ${
                            ageRangeFrom && ageRangeTo && Number(ageRangeTo) < Number(ageRangeFrom)
                              ? "border-red-500 ring-1 ring-red-400 text-red-600"
                              : "border-slate-300"
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          {/* 2. ADDRESS DETAILS */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
              <MapPin className="w-3.5 h-3.5 text-emerald-600" />
              2. Address Details
            </h4>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <span className="font-bold text-slate-800 text-xs block">Permanent Address</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">House / Flat No.</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPermHouseNo((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permHouseNo}
                      onChange={(e) => setPermHouseNo(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Street Name</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPermStreet((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permStreet}
                      onChange={(e) => setPermStreet(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Colony / Locality / Area</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPermColony((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permColony}
                      onChange={(e) => setPermColony(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Village / Town / City <span className="text-red-500">*</span>
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setPermCity((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("permCity");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permCity}
                      onChange={(e) => {
                        setPermCity(e.target.value);
                        clearFieldError("permCity");
                      }}
                      className={`w-full p-2 rounded-lg border bg-white text-xs ${
                        errors.permCity ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                      }`}
                      required
                    />
                    {errors.permCity && (
                      <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.permCity}</p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Tehsil / Mandal</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPermTehsil((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permTehsil}
                      onChange={(e) => setPermTehsil(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Country <span className="text-red-500">*</span>
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setPermCountry((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("permCountry");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permCountry}
                      onChange={(e) => {
                        setPermCountry(e.target.value);
                        clearFieldError("permCountry");
                      }}
                      className={`w-full p-2 rounded-lg border bg-white text-xs ${
                        errors.permCountry ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                      }`}
                      required
                    />
                    {errors.permCountry && (
                      <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.permCountry}</p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        State <span className="text-red-500">*</span>
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setPermState((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("permState");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permState}
                      onChange={(e) => {
                        setPermState(e.target.value);
                        clearFieldError("permState");
                      }}
                      className={`w-full p-2 rounded-lg border bg-white text-xs ${
                        errors.permState ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                      }`}
                      required
                    />
                    {errors.permState && (
                      <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.permState}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        District <span className="text-red-500">*</span>
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setPermDistrict((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("permDistrict");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permDistrict}
                      onChange={(e) => {
                        setPermDistrict(e.target.value);
                        clearFieldError("permDistrict");
                      }}
                      className={`w-full p-2 rounded-lg border bg-white text-xs ${
                        errors.permDistrict ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                      }`}
                      required
                    />
                    {errors.permDistrict && (
                      <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.permDistrict}</p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Police Station</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPermPs((prev: string) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={permPs}
                      onChange={(e) => setPermPs(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Pincode</label>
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
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Present Address Same As Permanent */}
              <div className="flex items-center justify-between p-3 bg-slate-100 rounded-xl">
                <span className="font-bold text-slate-800 text-xs">
                  Is Present Address Same as Permanent Address?
                </span>
                <label className="flex items-center gap-2 cursor-pointer font-bold text-blue-900">
                  <input
                    type="checkbox"
                    checked={presentSameAsPerm}
                    onChange={(e) => setPresentSameAsPerm(e.target.checked)}
                    className="rounded text-blue-600"
                  />
                  <span>Same as Permanent</span>
                </label>
              </div>

              {!presentSameAsPerm && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                  <span className="font-bold text-slate-800 text-xs block">Present Address</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">House / Flat No.</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresHouseNo((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presHouseNo}
                        onChange={(e) => setPresHouseNo(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">Street Name</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresStreet((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presStreet}
                        onChange={(e) => setPresStreet(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">Colony / Locality</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresColony((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presColony}
                        onChange={(e) => setPresColony(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">City / Village</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresCity((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presCity}
                        onChange={(e) => setPresCity(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">Tehsil</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresTehsil((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presTehsil}
                        onChange={(e) => setPresTehsil(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">Police Station</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresPs((prev: string) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presPs}
                        onChange={(e) => setPresPs(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">District</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresDistrict((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presDistrict}
                        onChange={(e) => setPresDistrict(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-700">State</label>
                        <VoiceInputButton
                          onTranscript={(text) => setPresState((prev) => (prev ? `${prev} ${text}` : text))}
                          iconOnly={true}
                        />
                      </div>
                      <input
                        type="text"
                        value={presState}
                        onChange={(e) => setPresState(e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Pincode</label>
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
                        className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

          {/* 3. OTHER INFORMATION & IDENTIFICATION */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
              <Layers className="w-3.5 h-3.5 text-purple-600" />
              3. Other Information &amp; Identification
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Occupation</label>
                  <input
                    type="text"
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Country of Nationality <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={nationality}
                    onChange={(e) => {
                      setNationality(e.target.value);
                      clearFieldError("nationality");
                    }}
                    className={`w-full p-2 rounded-lg border text-xs ${
                      errors.nationality ? "border-red-500 bg-red-50/50 ring-1 ring-red-400" : "border-slate-300"
                    }`}
                    required
                  />
                  {errors.nationality && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.nationality}</p>
                  )}
                </div>
              </div>

              {/* Identification Table */}
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
                <label className="font-bold text-slate-800 block">Official Identity Documents</label>
                <div className="flex gap-2">
                  <select
                    value={tempIdType}
                    onChange={(e) => setTempIdType(e.target.value)}
                    className="w-1/3 p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  >
                    {getDynamicIdentificationTypes().map((idType) => (
                      <option key={idType} value={idType}>
                        {idType}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Enter ID number..."
                    value={tempIdNumber}
                    onChange={(e) => setTempIdNumber(e.target.value)}
                    className="w-2/3 p-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  />
                  <Button
                    type="button"
                    onClick={handleAddIdentification}
                    className="bg-slate-800 hover:bg-slate-900 text-white text-xs shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add ID
                  </Button>
                </div>

                {identifications.length > 0 && (
                  <div className="border border-slate-200 rounded-lg overflow-hidden bg-white mt-2">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                        <tr>
                          <th className="p-2 w-14">S. No.</th>
                          <th className="p-2 w-44">ID Type</th>
                          <th className="p-2">ID Number</th>
                          <th className="p-2 w-16 text-center">Delete</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {identifications.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="p-2 font-bold text-slate-500">{idx + 1}</td>
                            <td className="p-2 font-semibold">{item.idType}</td>
                            <td className="p-2 font-mono text-blue-900 font-bold">{item.idNumber}</td>
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteIdentification(idx)}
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

          {/* 4. STATEMENTS */}
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <h4 className="font-bold text-slate-800 uppercase text-xs mb-3 flex items-center gap-2 border-b border-slate-200 pb-1.5">
              <FileText className="w-3.5 h-3.5 text-amber-600" />
              4. Victim Statement
            </h4>
            <div className="flex items-center justify-between">
                <label className="font-bold text-slate-800 text-xs">
                  Victim Statement
                </label>
                <div className="flex items-center gap-3">
                  <VoiceInputButton
                    onTranscript={(text) => setStatementText((prev) => (prev ? `${prev} ${text}` : text))}
                    iconOnly={false}
                    className="text-xs py-1 px-2.5 h-auto"
                  />
                  <span className="text-[11px] font-mono text-slate-500">
                    {statementText.length} characters
                  </span>
                  {statementText.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setStatementText("")}
                      className="text-[11px] text-red-600 hover:underline font-semibold"
                    >
                      Clear Statement
                    </button>
                  )}
                </div>
              </div>
              <AutoSuggestField
                as="textarea"
                rows={6}
                entryType="STATEMENT"
                placeholder="Record statement verbatim as narrated by victim in presence of enquiry officer/woman officer..."
                value={statementText}
                onChange={(val) => setStatementText(val)}
                inputClassName="p-3 rounded-xl border-slate-300 bg-white text-xs leading-relaxed focus:ring-2 focus:ring-pink-500"
              />
            </div>

          {/* ACTIONS: ADD / UPDATE / CLEAR */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClear}
              className="text-xs text-slate-600 hover:bg-slate-100 flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {editingId ? "Cancel Edit" : "Clear Form"}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSubmit}
              className="text-xs bg-pink-700 hover:bg-pink-800 text-white font-bold flex items-center gap-1.5 px-4"
            >
              {editingId ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  Update Victim
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  Add to Victims List
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* RECORDED VICTIMS LIST TABLE */}
      <Card className="border-slate-200">
        <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
          <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <User className="w-4 h-4 text-pink-600" />
            Recorded Victims in Case ({victimsList.length})
          </CardTitle>
          <span className="text-[11px] text-slate-500 font-medium">
            Edit directly populates the form above
          </span>
        </CardHeader>
        <CardContent className="p-4 text-xs">
          {victimsList.length > 0 ? (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 font-bold border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="p-2.5 w-12">S.No.</th>
                    <th className="p-2.5">Victim Name</th>
                    <th className="p-2.5">Gender / Age</th>
                    <th className="p-2.5">Address</th>
                    <th className="p-2.5">Type / Class</th>
                    <th className="p-2.5">Statements</th>
                    <th className="p-2.5 w-24 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {victimsList.map((vic, idx) => (
                    <tr
                      key={vic.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        editingId === vic.id ? "bg-pink-50/50 font-medium" : ""
                      }`}
                    >
                      <td className="p-2.5 font-bold text-slate-500">{vic.srNo || idx + 1}</td>
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-900">{vic.name || vic.fullName}</div>
                        {vic.aliases && vic.aliases.length > 0 && (
                          <div className="text-[10px] text-slate-500">
                            Alias: {vic.aliases.map((a) => a.aliasName).join(", ")}
                          </div>
                        )}
                        {vic.uid && (
                          <div className="text-[10px] text-slate-400 font-mono">UID: {vic.uid}</div>
                        )}
                      </td>
                      <td className="p-2.5">
                        {vic.gender} / {vic.age || vic.ageYears || "Adult"}
                      </td>
                      <td className="p-2.5 text-slate-600 max-w-xs truncate" title={vic.address || vic.fullAddressString}>
                        {vic.address || vic.fullAddressString || "—"}
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            vic.victimClassification === "Child"
                              ? "bg-pink-100 text-pink-800"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {vic.victimClassification || vic.victimType || "Victim"}
                        </span>
                      </td>
                      <td className="p-2.5 font-mono text-[11px]">
                        {vic.statementText || (vic.statements && vic.statements.length > 0)
                          ? "Recorded"
                          : "None"}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEdit(vic)}
                            className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                            title="Edit Victim in Form Above"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteVictim(vic.id)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                            title="Delete Victim"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center py-6 text-slate-400 bg-slate-50/50 rounded border border-dashed border-slate-200">
              <User className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-medium text-slate-600">No victims added yet.</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Fill the form above and click &quot;Add to Victims List&quot;, or click &quot;Link Complainant as Victim&quot;.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
