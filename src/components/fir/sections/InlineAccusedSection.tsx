"use client";

import { getTodayIsoIST } from "@/lib/utils";
import React, { useState, useEffect, useRef } from "react";
import {
  Crosshair,
  User,
  MapPin,
  FileText,
  RotateCcw,
  Check,
  Plus,
  Trash2,
  AlertCircle,
  Eye,
  Calendar,
  Layers,
  Edit2,
  Shield,
  Upload,
  X,
} from "lucide-react";
import { AccusedPerson, FIRAliasEntry, FIRIdentificationEntry } from "@/types";
import { Button } from "@/components/ui/button";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useAuth } from "@/context/AuthContext";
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

export interface ExtendedAccusedPerson extends AccusedPerson {
  firstName?: string;
  middleName?: string;
  lastName?: string;
  accusedType?: "Known" | "Unknown-Seen";
  isKnown?: boolean;
  isCaseAgainstPolice?: boolean;
  hasCaseAgainstPolice?: boolean;
  policePersonnelName?: string;
  photoUrl?: string;
  uid?: string;
  nprNumber?: string;
  gender?: string;
  maritalStatus?: string;
  relationType?: string;
  relativeName?: string;
  mobile?: string;
  landline?: string;
  email?: string;
  category?: string;
  age?: number | string;
  isJuvenile?: boolean;
  medicalExamRequiredForAge?: boolean;
  // Age panel
  dob?: string;
  yearOfBirth?: string;
  ageYears?: string;
  ageMonths?: string;
  ageRangeFrom?: string;
  ageRangeTo?: string;
  // Aliases
  aliases?: FIRAliasEntry[];
  // Address
  city?: string;
  district?: string;
  state?: string;
  country?: string;
  addressesList?: Array<{
    id: string;
    houseNo?: string;
    streetName?: string;
    colony?: string;
    city?: string;
    district?: string;
    state?: string;
    country?: string;
  }>;
  // Other Information
  occupation?: string;
  nationality?: string;
  passportNumber?: string;
  passportIssuePlace?: string;
  passportIssueDate?: string;
  identifications?: FIRIdentificationEntry[];
  // Physical Description
  specialTraits?: string;
  bodyBuild?: string;
  bodyComplexion?: string;
  heightUnit?: "cm" | "feet_inch";
  heightFrom?: string;
  heightTo?: string;
  faceType?: string;
  forehead?: string;
  cheek?: string;
  chin?: string;
  isPockmarked?: boolean;
  lips?: string;
  nose?: string;
  teeth?: string;
  beard?: string;
  moustaches?: string;
  clothingDescription?: string;
  distinguishingMarks?: string;
}

export interface InlineAccusedSectionProps {
  accusedList: ExtendedAccusedPerson[];
  isAccusedKnown: boolean;
  setIsAccusedKnown: (val: boolean) => void;
  accusedMoreThan: string;
  setAccusedMoreThan: (val: string) => void;
  onAddAccused: (accused: ExtendedAccusedPerson) => void;
  onUpdateAccused: (accused: ExtendedAccusedPerson) => void;
  onDeleteAccused: (id: string) => void;
  hasValidationErrors?: boolean;
  validationErrorMsg?: string | null;
  disableAutoEdit?: boolean;
}

export const InlineAccusedSection: React.FC<InlineAccusedSectionProps> = ({
  accusedList,
  isAccusedKnown,
  setIsAccusedKnown,
  accusedMoreThan,
  setAccusedMoreThan,
  onAddAccused,
  onUpdateAccused,
  onDeleteAccused,
  hasValidationErrors,
  validationErrorMsg,
  disableAutoEdit = false,
}) => {
  const { currentUser } = useAuth();
  const defaultDistrict = currentUser?.district || "Panipat";
  const [editingId, setEditingId] = useState<string | null>(null);
  const hasUserResetRef = useRef(false);
  const [accusedType, setAccusedType] = useState<"Known" | "Unknown-Seen">(
    isAccusedKnown ? "Known" : "Unknown-Seen"
  );

  // Personal Info
  const [isCaseAgainstPolice, setIsCaseAgainstPolice] = useState(false);
  const [policePersonnelName, setPolicePersonnelName] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [uid, setUid] = useState("");
  const [nprNumber, setNprNumber] = useState("");
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [aliases, setAliases] = useState<FIRAliasEntry[]>([]);
  const [tempAlias, setTempAlias] = useState("");
  const [gender, setGender] = useState<string>("Male");
  const [maritalStatus, setMaritalStatus] = useState("");
  const [relationType, setRelationType] = useState("Father");
  const [relativeName, setRelativeName] = useState("");
  const [mobile, setMobile] = useState("");
  const [landline, setLandline] = useState("");
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState("GENERAL");
  const [isJuvenile, setIsJuvenile] = useState(false);
  const [medicalExamRequiredForAge, setMedicalExamRequiredForAge] = useState(false);

  // Age Panel
  const [dob, setDob] = useState("");
  const [yearOfBirth, setYearOfBirth] = useState("");
  const [ageYears, setAgeYears] = useState("");
  const [ageMonths, setAgeMonths] = useState("");
  const [ageRangeFrom, setAgeRangeFrom] = useState("");
  const [ageRangeTo, setAgeRangeTo] = useState("");

  // Address
  const [houseNo, setHouseNo] = useState("");
  const [streetName, setStreetName] = useState("");
  const [colony, setColony] = useState("");
  const [city, setCity] = useState(defaultDistrict);
  const [district, setDistrict] = useState(defaultDistrict);
  const [state, setState] = useState("Haryana");
  const [country, setCountry] = useState("India");
  const [addressesList, setAddressesList] = useState<
    Array<{
      id: string;
      houseNo?: string;
      streetName?: string;
      colony?: string;
      city?: string;
      district?: string;
      state?: string;
      country?: string;
    }>
  >([]);

  // Other Information
  const [occupation, setOccupation] = useState("");
  const [nationality, setNationality] = useState("Indian");
  const [passportNumber, setPassportNumber] = useState("");
  const [passportIssuePlace, setPassportIssuePlace] = useState("");
  const [passportIssueDate, setPassportIssueDate] = useState("");
  const [identifications, setIdentifications] = useState<FIRIdentificationEntry[]>([]);
  const [tempIdType, setTempIdType] = useState("Aadhar Card");
  const [tempIdNumber, setTempIdNumber] = useState("");

  // Physical Description
  const [bodyBuild, setBodyBuild] = useState("");
  const [bodyComplexion, setBodyComplexion] = useState("");
  const [heightUnit, setHeightUnit] = useState<"cm" | "feet_inch">("feet_inch");
  const [heightFrom, setHeightFrom] = useState("");
  const [heightTo, setHeightTo] = useState("");
  const [faceType, setFaceType] = useState("");
  const [forehead, setForehead] = useState("");
  const [cheek, setCheek] = useState("");
  const [chin, setChin] = useState("");
  const [isPockmarked, setIsPockmarked] = useState(false);
  const [lips, setLips] = useState("");
  const [nose, setNose] = useState("");
  const [teeth, setTeeth] = useState("");
  const [beard, setBeard] = useState("");
  const [moustaches, setMoustaches] = useState("");
  const [clothingDescription, setClothingDescription] = useState("");
  const [distinguishingMarks, setDistinguishingMarks] = useState("");

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const clearFieldError = (field: string) => {
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const isFieldMissing = (field: string) => {
    if (errors[field]) return true;
    if (!hasValidationErrors && !validationErrorMsg && !errorMsg) return false;
    if (accusedType !== "Known") return false;

    switch (field) {
      case "firstName":
        return !firstName?.trim();
      case "gender":
        return !gender?.trim();
      case "age":
        return !dob?.trim() && !yearOfBirth?.trim() && !ageYears?.trim() && !ageRangeFrom?.trim();
      case "city":
        return !city?.trim();
      case "district":
        return !district?.trim();
      case "state":
        return !state?.trim();
      case "country":
        return !country?.trim();
      case "nationality":
        return !nationality?.trim();
      default:
        return false;
    }
  };

  const handleClear = () => {
    hasUserResetRef.current = true;
    setEditingId(null);
    setAccusedType(isAccusedKnown ? "Known" : "Unknown-Seen");
    setIsCaseAgainstPolice(false);
    setPolicePersonnelName("");
    setPhotoUrl("");
    setUid("");
    setNprNumber("");
    setFirstName("");
    setMiddleName("");
    setLastName("");
    setAliases([]);
    setTempAlias("");
    setGender("Male");
    setMaritalStatus("");
    setRelationType("Father");
    setRelativeName("");
    setMobile("");
    setLandline("");
    setEmail("");
    setCategory("GENERAL");
    setIsJuvenile(false);
    setMedicalExamRequiredForAge(false);
    setDob("");
    setYearOfBirth("");
    setAgeYears("");
    setAgeMonths("");
    setAgeRangeFrom("");
    setAgeRangeTo("");
    setHouseNo("");
    setStreetName("");
    setColony("");
    setCity(defaultDistrict);
    setDistrict(defaultDistrict);
    setState("Haryana");
    setCountry("India");
    setAddressesList([]);
    setOccupation("");
    setNationality("Indian");
    setPassportNumber("");
    setPassportIssuePlace("");
    setPassportIssueDate("");
    setIdentifications([]);
    setTempIdType("Aadhar Card");
    setTempIdNumber("");
    setBodyBuild("");
    setBodyComplexion("");
    setHeightUnit("feet_inch");
    setHeightFrom("");
    setHeightTo("");
    setFaceType("");
    setForehead("");
    setCheek("");
    setChin("");
    setIsPockmarked(false);
    setLips("");
    setNose("");
    setTeeth("");
    setBeard("");
    setMoustaches("");
    setClothingDescription("");
    setDistinguishingMarks("");
    setErrorMsg(null);
    setErrors({});
  };

  const handleEdit = (acc: ExtendedAccusedPerson) => {
    hasUserResetRef.current = false;
    setEditingId(acc.id || null);
    const isKnown =
      acc.isKnown !== false &&
      acc.name !== "Accused is not known" &&
      acc.name !== "Unknown Accused" &&
      acc.accusedType !== "Unknown-Seen";
    const type: "Known" | "Unknown-Seen" = isKnown ? "Known" : "Unknown-Seen";
    setAccusedType(type);
    setIsAccusedKnown(isKnown);
    setIsCaseAgainstPolice(acc.isCaseAgainstPolice || acc.hasCaseAgainstPolice || false);
    setPolicePersonnelName(acc.policePersonnelName || "");
    setPhotoUrl(acc.photoUrl || "");
    setUid(acc.uid || "");
    setNprNumber(acc.nprNumber || "");
    const hasNameParts = Boolean(acc.firstName || acc.lastName);
    const parts = (acc.name === "Unknown Accused" || acc.name === "Accused is not known" ? "" : acc.name || "").trim().split(/\s+/);
    setFirstName(acc.firstName || parts[0] || "");
    setMiddleName(acc.middleName || (hasNameParts ? "" : (parts.length > 2 ? parts.slice(1, -1).join(" ") : "")));
    setLastName(acc.lastName || (hasNameParts ? "" : (parts.length > 1 ? parts[parts.length - 1] : "")));
    if (acc.alias && (!acc.aliases || acc.aliases.length === 0)) {
      setAliases([{ id: "alias-0", aliasName: acc.alias }]);
    } else {
      setAliases(acc.aliases || []);
    }
    setGender(acc.gender || "Male");
    setMaritalStatus(acc.maritalStatus || "");
    setRelationType(acc.relationType || (acc as any).relationWithComplainant || "Father");
    setRelativeName(acc.fatherName || acc.relativeName || (acc.alias && (acc.alias.includes("पुत्र") || acc.alias.includes("पत्नी") || acc.alias.includes("पुत्री")) ? acc.alias : ""));
    setMobile(acc.mobile || (acc as any).phone || "");
    setLandline(acc.landline || "");
    setEmail(acc.email || "");
    setCategory(acc.category || "GENERAL");
    setIsJuvenile(acc.isJuvenile || false);
    setMedicalExamRequiredForAge(acc.medicalExamRequiredForAge || false);
    setDob(acc.dob || "");
    setYearOfBirth(acc.yearOfBirth || "");
    setAgeYears(acc.ageYears || (acc.age ? String(acc.age) : ""));
    setAgeMonths(acc.ageMonths || "");
    setAgeRangeFrom(acc.ageRangeFrom || "");
    setAgeRangeTo(acc.ageRangeTo || "");
    setAddressesList(acc.addressesList || []);

    const firstAddr = acc.addressesList?.[0];
    if (firstAddr) {
      setHouseNo(firstAddr.houseNo || "");
      setStreetName(firstAddr.streetName || "");
      setColony(firstAddr.colony || "");
      setCity(firstAddr.city || acc.city || defaultDistrict);
      setDistrict(firstAddr.district || acc.district || defaultDistrict);
      setState(firstAddr.state || acc.state || "Haryana");
      setCountry(firstAddr.country || acc.country || "India");
    } else {
      if (acc.address) {
        setColony(acc.address);
      }
      setCity(acc.city || defaultDistrict);
      setDistrict(acc.district || defaultDistrict);
      setState(acc.state || "Haryana");
      setCountry(acc.country || "India");
    }

    setOccupation(acc.occupation || "");
    setNationality(acc.nationality || "Indian");
    setPassportNumber(acc.passportNumber || "");
    setPassportIssuePlace(acc.passportIssuePlace || "");
    setPassportIssueDate(acc.passportIssueDate || "");
    setIdentifications(acc.identifications || []);
    setBodyBuild(acc.bodyBuild || "");
    setBodyComplexion(acc.bodyComplexion || "");
    setHeightUnit(acc.heightUnit || "feet_inch");
    setHeightFrom(acc.heightFrom || "");
    setHeightTo(acc.heightTo || "");
    setFaceType(acc.faceType || "");
    setForehead(acc.forehead || "");
    setCheek(acc.cheek || "");
    setChin(acc.chin || "");
    setIsPockmarked(acc.isPockmarked || false);
    setLips(acc.lips || "");
    setNose(acc.nose || "");
    setTeeth(acc.teeth || "");
    setBeard(acc.beard || "");
    setMoustaches(acc.moustaches || "");
    setClothingDescription(acc.clothingDescription || "");
    setDistinguishingMarks(acc.distinguishingMarks || acc.physicalDescription || "");
    setErrorMsg(null);
    setErrors({});
    window.scrollTo({ top: 300, behavior: "smooth" });
  };

  // Auto-open first accused only once when external data pre-populates an empty form
  const hasAutoEditedRef = React.useRef(false);
  useEffect(() => {
    if (disableAutoEdit) return;
    if (accusedList.length > 0 && !hasAutoEditedRef.current && !editingId && !firstName && !lastName && !hasUserResetRef.current) {
      hasAutoEditedRef.current = true;
      handleEdit(accusedList[0]);
    }
  }, [accusedList, disableAutoEdit]);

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
      setIsJuvenile(calcAge < 18);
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

  const handleDobChange = (val: string) => {
    setDob(val);
    clearFieldError("age");
    if (val) {
      const birth = new Date(val);
      const now = new Date();
      if (!isNaN(birth.getTime())) {
        let age = now.getFullYear() - birth.getFullYear();
        const m = now.getMonth() - birth.getMonth();
        if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age--;
        if (age >= 0) {
          setAgeYears(String(age));
          setYearOfBirth(String(birth.getFullYear()));
          setIsJuvenile(age < 18);
        }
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

  const handleAddAddress = () => {
    if (!city.trim() && !colony.trim()) return;
    const newAddr = {
      id: `addr-${Date.now()}`,
      houseNo: houseNo.trim() || undefined,
      streetName: streetName.trim() || undefined,
      colony: colony.trim() || undefined,
      city: city.trim() || defaultDistrict,
      district: district.trim() || defaultDistrict,
      state: state.trim() || "Haryana",
      country: country.trim() || "India",
    };
    setAddressesList([...addressesList, newAddr]);
    setHouseNo("");
    setStreetName("");
    setColony("");
  };

  const handleDeleteAddress = (idx: number) => {
    setAddressesList(addressesList.filter((_, i) => i !== idx));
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

    const isKnown = accusedType === "Known";
    const newErrors: Record<string, string> = {};

    if (isKnown) {
      if (!firstName.trim()) {
        newErrors.firstName = "First Name is mandatory.";
      }
      if (!gender || !gender.trim()) {
        newErrors.gender = "Gender is mandatory.";
      }
      if (!dob?.trim() && !yearOfBirth?.trim() && !ageYears?.trim() && !ageRangeFrom?.trim()) {
        newErrors.age = "Age Determination (DOB, Year of Birth, Age in Years, or Age Range) is mandatory.";
      }
      if (ageRangeFrom && ageRangeTo && Number(ageRangeTo) < Number(ageRangeFrom)) {
        newErrors.age = `Age Range "To" (${ageRangeTo}) must be greater than or equal to "From" (${ageRangeFrom}).`;
      }
      if (!city?.trim()) {
        newErrors.city = "Village / Town / City is mandatory in Address Details.";
      }
      if (!district?.trim()) {
        newErrors.district = "District is mandatory in Address Details.";
      }
      if (!state?.trim()) {
        newErrors.state = "State is mandatory in Address Details.";
      }
      if (!country?.trim()) {
        newErrors.country = "Country is mandatory in Address Details.";
      }
      if (!nationality?.trim()) {
        newErrors.nationality = "Country of Nationality is mandatory in Other Information.";
      }
    }

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      const firstError = Object.values(newErrors)[0];
      setErrorMsg(firstError || "Please fill all mandatory fields marked with an asterisk (*).");
      return;
    }

    setErrors({});

    const calculatedName = isKnown
      ? [firstName.trim(), middleName.trim(), lastName.trim()].filter(Boolean).join(" ")
      : "Accused is not known";

    const physicalSummary = [
      bodyBuild ? `Build: ${bodyBuild}` : null,
      bodyComplexion ? `Complexion: ${bodyComplexion}` : null,
      heightFrom ? `Ht: ${heightFrom}-${heightTo || heightFrom} ${heightUnit}` : null,
      distinguishingMarks ? `Marks: ${distinguishingMarks}` : null,
      clothingDescription ? `Clothes: ${clothingDescription}` : null,
    ]
      .filter(Boolean)
      .join(", ");

    const finalAddresses = [...addressesList];
    if (isKnown && finalAddresses.length === 0 && (city.trim() || district.trim() || state.trim() || country.trim())) {
      finalAddresses.push({
        id: `addr-${Date.now()}`,
        houseNo: houseNo.trim() || undefined,
        streetName: streetName.trim() || undefined,
        colony: colony.trim() || undefined,
        city: city.trim(),
        district: district.trim(),
        state: state.trim(),
        country: country.trim(),
      });
    }

    const formattedAddress = isKnown && finalAddresses[0]
      ? [finalAddresses[0].houseNo, finalAddresses[0].colony, finalAddresses[0].city, finalAddresses[0].district, finalAddresses[0].state, finalAddresses[0].country]
          .filter(Boolean)
          .join(", ")
      : undefined;

    const savedAccused: ExtendedAccusedPerson = {
      id: editingId || `acc-${Date.now()}`,
      accusedType,
      isIdentified: isKnown,
      isKnown,
      name: calculatedName,
      alias: isKnown ? (aliases[0]?.aliasName || undefined) : undefined,
      fatherName: isKnown ? (relativeName.trim() || undefined) : undefined,
      relativeName: isKnown ? (relativeName.trim() || undefined) : undefined,
      relationType: isKnown ? relationType : undefined,
      address: formattedAddress,
      physicalDescription: physicalSummary || undefined,
      gender: isKnown ? gender : undefined,
      isCaseAgainstPolice: isKnown ? isCaseAgainstPolice : false,
      hasCaseAgainstPolice: isKnown ? isCaseAgainstPolice : false,
      policePersonnelName: isKnown && isCaseAgainstPolice ? policePersonnelName.trim() : undefined,
      photoUrl: isKnown && photoUrl ? photoUrl : undefined,
      uid: isKnown ? (uid.trim() || undefined) : undefined,
      nprNumber: isKnown ? (nprNumber.trim() || undefined) : undefined,
      aliases: isKnown ? aliases : [],
      mobile: isKnown ? (mobile.trim() || undefined) : undefined,
      landline: isKnown ? (landline.trim() || undefined) : undefined,
      email: isKnown ? (email.trim() || undefined) : undefined,
      category: isKnown ? category : undefined,
      isJuvenile: isKnown ? isJuvenile : false,
      medicalExamRequiredForAge: isKnown ? medicalExamRequiredForAge : false,
      dob: isKnown ? (dob || undefined) : undefined,
      yearOfBirth: isKnown ? (yearOfBirth || undefined) : undefined,
      ageYears: isKnown ? (ageYears || undefined) : undefined,
      ageMonths: isKnown ? (ageMonths || undefined) : undefined,
      ageRangeFrom: isKnown ? (ageRangeFrom || undefined) : undefined,
      addressesList: isKnown ? finalAddresses : [],
      city: isKnown ? city.trim() : undefined,
      district: isKnown ? district.trim() : undefined,
      state: isKnown ? state.trim() : undefined,
      country: isKnown ? country.trim() : undefined,
      occupation: isKnown ? (occupation.trim() || undefined) : undefined,
      nationality: isKnown ? (nationality.trim() || undefined) : undefined,
      passportNumber: isKnown ? (passportNumber.trim() || undefined) : undefined,
      passportIssuePlace: isKnown ? (passportIssuePlace.trim() || undefined) : undefined,
      passportIssueDate: isKnown ? (passportIssueDate || undefined) : undefined,
      identifications: isKnown ? identifications : [],
      bodyBuild,
      bodyComplexion,
      heightUnit,
      heightFrom,
      heightTo,
      faceType,
      forehead,
      cheek,
      chin,
      isPockmarked,
      lips,
      nose,
      teeth,
      beard,
      moustaches,
      clothingDescription: clothingDescription.trim() || undefined,
      distinguishingMarks: distinguishingMarks.trim() || undefined,
    };

    if (editingId) {
      onUpdateAccused(savedAccused);
      setSuccessNotice(`Accused "${calculatedName}" updated successfully.`);
    } else {
      onAddAccused(savedAccused);
      setSuccessNotice(`Accused "${calculatedName}" added to the FIR.`);
    }

    handleClear();
  };

  const renderPhysicalTraitsForm = () => (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Body Build</label>
          <select
            value={bodyBuild}
            onChange={(e) => setBodyBuild(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Body Build --</option>
            {["Slim", "Medium", "Athletic", "Heavy", "Muscular", "Short & Stout"].map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Complexion</label>
          <select
            value={bodyComplexion}
            onChange={(e) => setBodyComplexion(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Complexion --</option>
            {["Fair", "Wheatish", "Dark", "Sallow", "Very Fair"].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Height Unit</label>
          <select
            value={heightUnit}
            onChange={(e) => setHeightUnit(e.target.value as any)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="feet_inch">Feet / Inches</option>
            <option value="cm">Centimeters (CM)</option>
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Height (From - To)</label>
          <div className="flex gap-1.5">
            <input
              type="text"
              placeholder="5.6"
              value={heightFrom}
              onChange={(e) => setHeightFrom(e.target.value)}
              className="w-1/2 p-2 rounded-lg border border-slate-300 bg-white text-xs font-mono placeholder:text-slate-400"
            />
            <input
              type="text"
              placeholder="5.8"
              value={heightTo}
              onChange={(e) => setHeightTo(e.target.value)}
              className="w-1/2 p-2 rounded-lg border border-slate-300 bg-white text-xs font-mono placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Face Type</label>
          <select
            value={faceType}
            onChange={(e) => setFaceType(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Face Type --</option>
            {["Round", "Oval", "Long", "Square", "Flat"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Forehead</label>
          <select
            value={forehead}
            onChange={(e) => setForehead(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Forehead --</option>
            {["Broad", "Narrow", "Receding", "High", "Normal / Regular"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Nose</label>
          <select
            value={nose}
            onChange={(e) => setNose(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Nose --</option>
            {["Sharp / Straight", "Broad / Flat", "Hooked / Aquiline", "Long", "Small / Snub"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Teeth</label>
          <select
            value={teeth}
            onChange={(e) => setTeeth(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Teeth --</option>
            {["Normal / Regular", "Protruding / Out", "Missing / Broken", "Irregular / Overlapping", "Discolored / Stained"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="font-bold text-slate-700 block mb-1">Beard</label>
          <select
            value={beard}
            onChange={(e) => setBeard(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Beard --</option>
            {["Clean Shaven", "Full Beard", "French / Goatee", "Stubble / Trimmed", "Flowing / Long Beard"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Moustaches</label>
          <select
            value={moustaches}
            onChange={(e) => setMoustaches(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          >
            <option value="">-- Select Moustaches --</option>
            {["Clean Shaven", "Thick / Heavy", "Thin / Pencil", "Curled / Handlebar", "Normal / Regular Trimmed"].map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center pt-5">
          <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-800">
            <input
              type="checkbox"
              checked={isPockmarked}
              onChange={(e) => setIsPockmarked(e.target.checked)}
              className="rounded text-red-600"
            />
            <span>Is Pockmarked / Chechak Marks</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-700">
              Distinguishing Marks / Scars / Tattoos
            </label>
            <VoiceInputButton
              onTranscript={(text) => setDistinguishingMarks((prev) => (prev ? `${prev} ${text}` : text))}
              iconOnly={true}
            />
          </div>
          <input
            type="text"
            placeholder="e.g. Scar on left cheek, tattoo on right forearm..."
            value={distinguishingMarks}
            onChange={(e) => setDistinguishingMarks(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="font-bold text-slate-700">
              Clothing Description
            </label>
            <VoiceInputButton
              onTranscript={(text) => setClothingDescription((prev) => (prev ? `${prev} ${text}` : text))}
              iconOnly={true}
            />
          </div>
          <input
            type="text"
            placeholder="e.g. Blue jeans, black jacket, white sneakers..."
            value={clothingDescription}
            onChange={(e) => setClothingDescription(e.target.value)}
            className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
          />
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* GLOBAL ACCUSED SCOPE */}
      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="font-bold text-slate-800">Case Accused Scope:</span>
          <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
            <input
              type="radio"
              name="accScopeRadio"
              checked={isAccusedKnown}
              onChange={() => {
                setIsAccusedKnown(true);
                setAccusedType("Known");
              }}
              className="text-red-600"
            />
            <span>Known Accused Identified</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-900">
            <input
              type="radio"
              name="accScopeRadio"
              checked={!isAccusedKnown}
              onChange={() => {
                setIsAccusedKnown(false);
                setAccusedType("Unknown-Seen");
              }}
              className="text-red-600"
            />
            <span>Unknown Accused (Accused is not known)</span>
          </label>
        </div>
      </div>

      {/* INLINE ENTRY CARD */}
      <Card className="border-slate-200 shadow-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
        <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between gap-2" style={{ backgroundColor: "#ffffff" }}>
          <div className="flex items-center gap-2">
            <CardTitle className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <User className="w-4 h-4 text-blue-600" />
              {editingId ? "Edit Accused Details" : "Accused Details Form"}
            </CardTitle>
            {editingId && (
              <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                Editing Record
              </span>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            onClick={handleSubmit}
            className="text-xs bg-red-700 hover:bg-red-800 text-white font-bold flex items-center gap-1.5 px-3.5 h-8 shrink-0"
          >
            {editingId ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Update Accused Record
              </>
            ) : accusedType === "Unknown-Seen" ? (
              <>
                <Plus className="w-3.5 h-3.5" />
                Add &ldquo;Accused not known&rdquo; to List
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                Add to Accused List
              </>
            )}
          </Button>
        </CardHeader>

        {editingId && (
          <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs font-bold flex items-center justify-between">
            <span>Editing Accused Details</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleClear}
              className="h-6 text-xs text-amber-900 border-amber-300 hover:bg-amber-100"
            >
              Cancel Edit
            </Button>
          </div>
        )}

        {accusedType === "Unknown-Seen" && (
          <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-700 border border-red-800 text-white font-bold text-xs shadow-2xs">
                <Crosshair className="w-3.5 h-3.5 text-white" />
                Accused not known
              </span>
            </div>
          </div>
        )}

        <CardContent className="p-4 space-y-4 text-xs bg-slate-50 !bg-[#f7f9fc]" style={{ backgroundColor: "#f7f9fc" }}>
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

          {/* ALL SUB-PANELS IN ONE (KNOWN ACCUSED) */}
          {accusedType === "Known" && (
            <div className="space-y-6">
              {/* 1. PERSONAL INFORMATION */}
              <div className="space-y-3">
                <h4 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                  <User className="w-3.5 h-3.5 text-blue-600" />
                  1. Personal Information
                </h4>

                {/* Police Personnel + Name Row (left) & Accused Photo Box (right) */}
                <div className="flex flex-col sm:flex-row items-start justify-between gap-4">
                  <div className="flex-1 min-w-0 w-full space-y-2.5">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 flex-wrap">
                      <div>
                        <span className="font-bold text-slate-800 block leading-tight">Case Against Police Personnel?</span>
                        <span className="text-[11px] text-slate-600 leading-tight">
                          Check if the accused is an officer or personnel of the Police Department
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <label className="flex items-center gap-1.5 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={isCaseAgainstPolice}
                            onChange={(e) => setIsCaseAgainstPolice(e.target.checked)}
                            className="rounded text-blue-600"
                          />
                          <span>Yes, Police Personnel</span>
                        </label>
                        {isCaseAgainstPolice && (
                          <div className="flex items-center gap-1.5 w-56">
                            <input
                              type="text"
                              placeholder="Name / Rank / Belt No..."
                              value={policePersonnelName}
                              onChange={(e) => setPolicePersonnelName(e.target.value)}
                              className="p-1.5 rounded-lg border border-slate-300 bg-white text-xs w-full"
                            />
                            <VoiceInputButton
                              onTranscript={(text) => setPolicePersonnelName((prev) => (prev ? `${prev} ${text}` : text))}
                              iconOnly={true}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Row 1: First Name, Middle Name, Last Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">
                      First Name {accusedType === "Known" && <span className="text-red-500">*</span>}
                    </label>
                    <VoiceInputButton
                      onTranscript={(text) => {
                        setFirstName((prev) => (prev ? `${prev} ${text}` : text));
                        clearFieldError("firstName");
                      }}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder={accusedType === "Known" ? "e.g. Ramesh" : "Unknown"}
                    value={firstName}
                    onChange={(e) => {
                      setFirstName(e.target.value);
                      clearFieldError("firstName");
                    }}
                    className={`w-full p-2 rounded-lg border text-xs focus:ring-1 focus:ring-red-600 ${
                      isFieldMissing("firstName") ? "mandatory-glow-error" : "border-slate-300"
                    }`}
                  />
                  {errors.firstName && (
                    <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.firstName}</p>
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Middle Name</label>
                    <VoiceInputButton
                      onTranscript={(text) => setMiddleName((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={middleName}
                    onChange={(e) => setMiddleName(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-red-600"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Last Name</label>
                    <VoiceInputButton
                      onTranscript={(text) => setLastName((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                    <input
                      type="text"
                      placeholder="e.g. Yadav"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-red-600"
                    />
                  </div>
                </div>
                  </div>

                  {/* Accused Photo Upload Rectangle */}
                  <div className="relative shrink-0 self-end sm:self-start flex flex-col items-center gap-1">
                    {photoUrl ? (
                      <div
                        className="relative w-28 h-32 rounded-lg bg-white overflow-hidden shadow-xs"
                        style={{ border: "2px solid #203c88", backgroundColor: "#ffffff" }}
                      >
                        <img
                          src={photoUrl}
                          alt="Accused Photo"
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotoUrl("")}
                          title="Remove photo"
                          aria-label="Remove accused photo"
                          className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 hover:bg-red-600 text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => photoInputRef.current?.click()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            photoInputRef.current?.click();
                          }
                        }}
                        className="w-28 h-32 rounded-lg bg-white hover:bg-blue-50/40 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors text-[#203c88] shadow-xs p-2"
                        style={{
                          border: "2px solid #203c88",
                          backgroundColor: "#ffffff",
                          boxShadow: "0 1px 3px rgba(32, 60, 136, 0.12)",
                        }}
                        title="Upload Accused Photo (Max 2 MB)"
                      >
                        <Upload className="w-5 h-5 text-[#203c88]" />
                        <span className="text-[11px] font-bold text-center leading-tight text-slate-800">
                          Upload Photo
                        </span>
                        <span className="text-[9px] text-slate-500 text-center leading-tight">
                          JPG/PNG • Max 2 MB
                        </span>
                        <input
                          ref={photoInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            if (file.size > 2 * 1024 * 1024) {
                              setErrorMsg("Accused photo size must be 2 MB or less.");
                              e.target.value = "";
                              return;
                            }
                            setErrorMsg(null);
                            const reader = new FileReader();
                            reader.onload = () => {
                              if (typeof reader.result === "string") {
                                setPhotoUrl(reader.result);
                              }
                            };
                            reader.readAsDataURL(file);
                            e.target.value = "";
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>

              {/* Row 2: Aliases, UID, NPR Number */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Aliases */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Aliases</label>
                    <VoiceInputButton
                      onTranscript={(text) => setTempAlias((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Enter alias name..."
                      value={tempAlias}
                      onChange={(e) => setTempAlias(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddAlias();
                        }
                      }}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-1 focus:ring-red-600"
                    />
                    <Button
                      type="button"
                      onClick={handleAddAlias}
                      className="bg-slate-800 hover:bg-slate-900 text-white text-xs px-2.5 shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      Add Alias
                    </Button>
                  </div>
                  {aliases.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {aliases.map((a, i) => (
                        <span
                          key={a.id}
                          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                        >
                          <span>{a.aliasName}</span>
                          <button
                            type="button"
                            onClick={() => handleDeleteAlias(i)}
                            className="text-slate-400 hover:text-red-600"
                            title="Delete alias"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* UID (Aadhaar Number) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">UID (Aadhaar Number)</label>
                    <VoiceInputButton
                      onTranscript={(text) => setUid((prev) => (prev ? `${prev} ${text}` : text.replace(/\s+/g, "")))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={12}
                    placeholder="12 digit UID"
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 font-mono text-xs focus:ring-1 focus:ring-red-600"
                  />
                </div>

                {/* NPR Number */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">NPR Number</label>
                    <VoiceInputButton
                      onTranscript={(text) => setNprNumber((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="National Pop. Reg."
                    value={nprNumber}
                    onChange={(e) => setNprNumber(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 font-mono text-xs focus:ring-1 focus:ring-red-600"
                  />
                </div>
              </div>

              {/* Gender, Marital Status, Relative, Contacts, Category */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Gender {accusedType === "Known" && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => {
                      setGender(e.target.value);
                      clearFieldError("gender");
                    }}
                    className={`w-full p-2 rounded-lg border bg-white text-xs ${
                      isFieldMissing("gender") ? "mandatory-glow-error" : "border-slate-300"
                    }`}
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
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Mobile Number</label>
                  <div className="flex">
                    <span className="p-2 bg-slate-100 border border-r-0 border-slate-300 rounded-l-lg text-slate-500 font-mono text-xs">
                      +91
                    </span>
                    <input
                      type="tel"
                      maxLength={10}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      className="w-full p-2 rounded-r-lg border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Landline Number</label>
                  <input
                    type="tel"
                    value={landline}
                    onChange={(e) => setLandline(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Email ID</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                  />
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
              </div>

              {/* Juvenile & Medical Exam Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Is Juvenile?</span>
                    <span className="text-[11px] text-slate-500">Age below 18 years at date of occurrence</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={isJuvenile}
                      onChange={(e) => setIsJuvenile(e.target.checked)}
                      className="rounded text-red-600"
                    />
                    <span>Yes, Juvenile</span>
                  </label>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Medical Exam for Age?</span>
                    <span className="text-[11px] text-slate-500">Ossification / medical test required</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer font-bold">
                    <input
                      type="checkbox"
                      checked={medicalExamRequiredForAge}
                      onChange={(e) => setMedicalExamRequiredForAge(e.target.checked)}
                      className="rounded text-red-600"
                    />
                    <span>Yes, Required</span>
                  </label>
                </div>
              </div>

              {/* Age Panel */}
              <div
                className={`p-3.5 bg-slate-50 border rounded-xl space-y-3 ${
                  isFieldMissing("age") ? "mandatory-glow-error" : "border-slate-200"
                }`}
              >
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-1.5">
                  <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    Age Determination Panel {accusedType === "Known" && <span className="text-red-500">*</span>}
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

                {errors.age && (
                  <p className="text-[11px] text-red-600 font-semibold">{errors.age}</p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  {/* Date of Birth */}
                  <div className="sm:col-span-3">
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700 text-xs">Date of Birth (DOB)</label>
                      <span className="text-[10px] text-slate-400 font-medium">(Max: Today)</span>
                    </div>
                    <DatePickerDDMMYYYY
                      value={dob}
                      max={getTodayIsoIST()}
                      onChange={(e) => handleDobChange(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                      className={isFieldMissing("age") ? "mandatory-glow-error" : ""}
                    />
                  </div>

                  {/* Year of Birth */}
                  <div className="sm:col-span-2">
                    <label className="font-semibold text-slate-700 text-xs block mb-1">Year of Birth</label>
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
                      className={`w-full p-2 h-9 rounded-lg border bg-white font-mono text-xs ${
                        isFieldMissing("age") ? "mandatory-glow-error" : "border-slate-300"
                      }`}
                    />
                  </div>

                  {/* Age in Years - 1/3 size */}
                  <div className="sm:col-span-1">
                    <label className="font-semibold text-slate-700 text-xs block mb-1 truncate" title="Age in Years">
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
                      className={`w-full p-2 h-9 rounded-lg border bg-white font-mono text-xs text-center ${
                        isFieldMissing("age") ? "mandatory-glow-error" : "border-slate-300"
                      }`}
                    />
                  </div>

                  {/* Age in Months - 1/3 size */}
                  <div className="sm:col-span-1">
                    <label className="font-semibold text-slate-700 text-xs block mb-1 truncate" title="Age in Months">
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
                  <div className="sm:col-span-5">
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
                          className={`w-full p-2 h-9 rounded-lg border bg-white font-mono text-xs ${
                            isFieldMissing("age") ? "mandatory-glow-error" : "border-slate-300"
                          }`}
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
                <span className="font-bold text-slate-800 text-xs block">Add Known Address for Accused</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">House / Flat No.</label>
                      <VoiceInputButton
                        onTranscript={(text) => setHouseNo((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={houseNo}
                      onChange={(e) => setHouseNo(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Street Name</label>
                      <VoiceInputButton
                        onTranscript={(text) => setStreetName((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={streetName}
                      onChange={(e) => setStreetName(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Colony / Locality</label>
                      <VoiceInputButton
                        onTranscript={(text) => setColony((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={colony}
                      onChange={(e) => setColony(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Village / Town / City {accusedType === "Known" && <span className="text-red-500">*</span>}
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setCity((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("city");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => {
                        setCity(e.target.value);
                        clearFieldError("city");
                      }}
                      className={`w-full p-2 rounded-lg border text-xs ${
                        isFieldMissing("city") ? "mandatory-glow-error" : "border-slate-300 bg-white"
                      }`}
                    />
                    {errors.city && <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.city}</p>}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        District {accusedType === "Known" && <span className="text-red-500">*</span>}
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setDistrict((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("district");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={district}
                      onChange={(e) => {
                        setDistrict(e.target.value);
                        clearFieldError("district");
                      }}
                      className={`w-full p-2 rounded-lg border text-xs ${
                        isFieldMissing("district") ? "mandatory-glow-error" : "border-slate-300 bg-white"
                      }`}
                    />
                    {errors.district && <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.district}</p>}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        State {accusedType === "Known" && <span className="text-red-500">*</span>}
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setState((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("state");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={state}
                      onChange={(e) => {
                        setState(e.target.value);
                        clearFieldError("state");
                      }}
                      className={`w-full p-2 rounded-lg border text-xs ${
                        isFieldMissing("state") ? "mandatory-glow-error" : "border-slate-300 bg-white"
                      }`}
                    />
                    {errors.state && <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.state}</p>}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">
                        Country {accusedType === "Known" && <span className="text-red-500">*</span>}
                      </label>
                      <VoiceInputButton
                        onTranscript={(text) => {
                          setCountry((prev) => (prev ? `${prev} ${text}` : text));
                          clearFieldError("country");
                        }}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => {
                        setCountry(e.target.value);
                        clearFieldError("country");
                      }}
                      className={`w-full p-2 rounded-lg border text-xs ${
                        isFieldMissing("country") ? "mandatory-glow-error" : "border-slate-300 bg-white"
                      }`}
                    />
                    {errors.country && <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.country}</p>}
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleAddAddress}
                    className="bg-slate-800 hover:bg-slate-900 text-white text-xs px-3"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add Address to Accused Record
                  </Button>
                </div>
              </div>

              {addressesList.length > 0 && (
                <div className="border border-slate-200 rounded-lg overflow-hidden bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                      <tr>
                        <th className="p-2 w-14">S. No.</th>
                        <th className="p-2">Address</th>
                        <th className="p-2">City / District / State</th>
                        <th className="p-2 w-16 text-center">Delete</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {addressesList.map((addr, idx) => (
                        <tr key={addr.id}>
                          <td className="p-2 font-bold text-slate-500">{idx + 1}</td>
                          <td className="p-2 font-medium">
                            {[addr.houseNo, addr.streetName, addr.colony].filter(Boolean).join(", ") || "—"}
                          </td>
                          <td className="p-2 text-slate-600">
                            {[addr.city, addr.district, addr.state].filter(Boolean).join(", ")}
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => handleDeleteAddress(idx)}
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

            {/* 3. OTHER INFORMATION & OFFICIAL IDS */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                <Layers className="w-3.5 h-3.5 text-purple-600" />
                3. Other Information &amp; Official IDs
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">Occupation</label>
                    <VoiceInputButton
                      onTranscript={(text) => setOccupation((prev) => (prev ? `${prev} ${text}` : text))}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    placeholder="e.g. Business / Service / Self Employed"
                    className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs placeholder:text-slate-400"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">
                      Country of Nationality {accusedType === "Known" && <span className="text-red-500">*</span>}
                    </label>
                    <VoiceInputButton
                      onTranscript={(text) => {
                        setNationality((prev) => (prev ? `${prev} ${text}` : text));
                        clearFieldError("nationality");
                      }}
                      iconOnly={true}
                    />
                  </div>
                  <input
                    type="text"
                    value={nationality}
                    onChange={(e) => {
                      setNationality(e.target.value);
                      clearFieldError("nationality");
                    }}
                    className={`w-full p-2 rounded-lg border bg-white text-xs ${
                      isFieldMissing("nationality") ? "mandatory-glow-error" : "border-slate-300"
                    }`}
                  />
                  {errors.nationality && <p className="text-[11px] text-red-600 mt-1 font-semibold">{errors.nationality}</p>}
                </div>
              </div>

              {/* Passport Details */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <span className="font-bold text-slate-800 text-xs block">Passport Information (if known)</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Passport Number</label>
                    <input
                      type="text"
                      value={passportNumber}
                      onChange={(e) => setPassportNumber(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-700">Place of Issue</label>
                      <VoiceInputButton
                        onTranscript={(text) => setPassportIssuePlace((prev) => (prev ? `${prev} ${text}` : text))}
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      value={passportIssuePlace}
                      onChange={(e) => setPassportIssuePlace(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Date of Issue</label>
                    <DatePickerDDMMYYYY
                      value={passportIssueDate}
                      max={getTodayIsoIST()}
                      onChange={(e) => setPassportIssueDate(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                    />
                  </div>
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

            {/* 4. PHYSICAL TRAITS & DESCRIPTION */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <h4 className="font-bold text-slate-900 uppercase text-xs mb-3 flex items-center gap-2 bg-white !bg-white border border-slate-200 rounded-lg p-2.5 px-3.5 shadow-2xs" style={{ backgroundColor: "#ffffff" }}>
                <Eye className="w-3.5 h-3.5 text-red-600" />
                4. Physical Traits &amp; Description
              </h4>
              {renderPhysicalTraitsForm()}
            </div>
          </div>
        )}

        </CardContent>
      </Card>

      {/* RECORDED ACCUSED LIST TABLE */}
      <Card className="border-slate-200">
        <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
          <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Crosshair className="w-4 h-4 text-red-600" />
            Particulars of Accused Persons ({accusedList.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-4 text-xs">
          {accusedList.length > 0 ? (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 font-bold border-b border-slate-200 text-slate-700">
                  <tr>
                    <th className="p-2.5 w-12">S.No.</th>
                    <th className="p-2.5 w-16">Photo</th>
                    <th className="p-2.5">Name &amp; Alias</th>
                    <th className="p-2.5">Relative / Father Name</th>
                    <th className="p-2.5">Address</th>
                    <th className="p-2.5">Physical Traits</th>
                    <th className="p-2.5 w-24 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {accusedList.map((acc, idx) => (
                    <tr
                      key={acc.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        editingId === acc.id ? "bg-red-50/50 font-medium" : ""
                      }`}
                    >
                      <td className="p-2.5 font-bold text-slate-500">{idx + 1}</td>
                      <td className="p-2.5">
                        {acc.photoUrl ? (
                          <img
                            src={acc.photoUrl}
                            alt={acc.name || "Accused"}
                            className="w-10 h-11 rounded object-cover border border-slate-200 bg-white"
                          />
                        ) : (
                          <div className="w-10 h-11 rounded border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400">
                            <User className="w-4 h-4" />
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 font-semibold text-red-900">
                        {acc.isKnown === false || acc.name === "Accused is not known" || acc.name === "Unknown Accused"
                          ? "Accused is not known"
                          : acc.name}{" "}
                        {acc.alias && acc.isKnown !== false ? `(${acc.alias})` : ""}
                        {(acc.isKnown === false || acc.name === "Accused is not known" || acc.name === "Unknown Accused") && (
                          <span className="ml-1.5 text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">
                            Unknown-Seen
                          </span>
                        )}
                        {acc.hasCaseAgainstPolice && (
                          <span className="ml-1 text-[10px] font-bold bg-red-100 text-red-800 px-1 py-0.2 rounded">
                            Police Case
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        {acc.isKnown === false || acc.name === "Accused is not known" || acc.name === "Unknown Accused"
                          ? "Not Known"
                          : (acc.fatherName || acc.relativeName || "—")}
                      </td>
                      <td className="p-2.5 text-slate-600 max-w-xs truncate" title={acc.address}>
                        {acc.isKnown === false || acc.name === "Accused is not known" || acc.name === "Unknown Accused"
                          ? "Not Known"
                          : (acc.address || "—")}
                      </td>
                      <td className="p-2.5 text-slate-600 max-w-xs truncate" title={acc.physicalDescription || acc.specialTraits}>
                        {acc.physicalDescription || acc.specialTraits || "—"}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEdit(acc)}
                            className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                            title="Edit Accused in Form Above"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => acc.id && onDeleteAccused(acc.id)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                            title="Delete Accused"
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
              <Crosshair className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-medium text-slate-600">
                {isAccusedKnown
                  ? "No accused entered yet. Fill the form above and click 'Add to Accused List'."
                  : "FIR will be registered with 'Accused is not known'. You may add physical description using the form above."}
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ACTIONS: CLEAR */}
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
      </div>
    </div>
  );
};
