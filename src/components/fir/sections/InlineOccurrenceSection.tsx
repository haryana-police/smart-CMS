"use client";
import { TimeInput24h } from "@/components/ui/time-input-24h";

import React, { useState, useEffect } from "react";
import {
  MapPin,
  Plus,
  Trash2,
  Edit2,
  Check,
  RotateCcw,
  AlertCircle,
  Compass,
} from "lucide-react";
import { FIROccurrenceItem } from "@/types";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/context/LanguageContext";
import { DIRECTION_FROM_PS_OPTIONS, getDynamicDirectionFromPs } from "@/components/fir/firDropdownConstants";
import { VoiceInputButton } from "@/components/ui/voice-input-button";
import { useAuth } from "@/context/AuthContext";
import { getTodayIsoIST } from "@/lib/utils";
import { getFirTimePeriod } from "@/lib/firOccurrence";

export interface ExtendedFIROccurrenceItem extends FIROccurrenceItem {
  isDateKnown?: boolean;
  isKnownDate?: boolean;
  infoReceivedDate?: string;
  infoReceivedTime?: string;
  isForestPlace?: boolean;
  delayInRegistrationByPolice?: string;
  delayInReportingByComplainant?: string;
  reasonsForDelay?: string;
  isOrganisedCrime?: boolean;
}

export interface InlineOccurrenceSectionProps {
  occurrencesList: ExtendedFIROccurrenceItem[];
  onAddOccurrence: (item: ExtendedFIROccurrenceItem) => void;
  onUpdateOccurrence: (item: ExtendedFIROccurrenceItem) => void;
  onDeleteOccurrence: (id: string) => void;
  autoFilledFields?: Record<string, boolean>;
  hasValidationErrors?: boolean;
  validationErrorMsg?: string | null;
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
    const d = new Date();
    return {
      date,
      time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`,
    };
  }
}

export const InlineOccurrenceSection: React.FC<InlineOccurrenceSectionProps> = ({
  occurrencesList,
  onAddOccurrence,
  onUpdateOccurrence,
  onDeleteOccurrence,
  autoFilledFields = {},
  hasValidationErrors,
  validationErrorMsg,
}) => {
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const defaultDistrict = currentUser?.district || "Panipat";
  const [editingId, setEditingId] = useState<string | null>(null);

  // Dynamic real-time clock state for maximum allowable limits
  const [currentNow, setCurrentNow] = useState(() => getNowLocal());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentNow(getNowLocal());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Occurrence Information
  const [isDateKnown, setIsDateKnown] = useState(true);
  const [dateFrom, setDateFrom] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const getDayFromDate = (dStr: string) => {
    if (!dStr) return "";
    try {
      const d = new Date(dStr);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString("en-US", { weekday: "long" });
      }
    } catch {
      // fallback
    }
    return "";
  };

  const [dateTo, setDateTo] = useState("");
  const [timeTo, setTimeTo] = useState("");
  const [day, setDay] = useState("");
  const [infoReceivedDate, setInfoReceivedDate] = useState("");
  const [infoReceivedTime, setInfoReceivedTime] = useState("");
  const [isForestPlace, setIsForestPlace] = useState(false);

  const maxAllowedDate = currentNow.date;
  const maxAllowedTimeFrom = dateFrom >= maxAllowedDate ? currentNow.time : undefined;
  const maxAllowedTimeTo = dateTo >= maxAllowedDate ? currentNow.time : undefined;
  const maxAllowedInfoReceivedTime = infoReceivedDate >= maxAllowedDate ? currentNow.time : undefined;

  const handleDateFromChange = (newDate: string) => {
    const now = getNowLocal();
    let clampedDate = newDate;
    if (clampedDate && clampedDate > now.date) {
      clampedDate = now.date;
    }
    if (clampedDate && dateTo && clampedDate > dateTo) {
      clampedDate = dateTo;
    }
    setDateFrom(clampedDate);
    if (clampedDate) {
      setDay(getDayFromDate(clampedDate));
    }
    if (clampedDate >= now.date && timeFrom > now.time) {
      setTimeFrom(now.time);
    }
  };

  const handleTimeFromChange = (newTime: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    let clampedTime = newTime;
    if (dateFrom >= now.date && clampedTime > now.time) {
      clampedTime = now.time;
      if (targetEl) targetEl.value = clampedTime;
    }
    setTimeFrom(clampedTime);
  };

  const handleDateToChange = (newDate: string) => {
    const now = getNowLocal();
    let clampedDate = newDate;
    if (clampedDate && clampedDate > now.date) {
      clampedDate = now.date;
    }
    if (clampedDate && dateFrom && clampedDate < dateFrom) {
      clampedDate = dateFrom;
    }
    setDateTo(clampedDate);
    if (clampedDate >= now.date && timeTo > now.time) {
      setTimeTo(now.time);
    }
  };

  const handleTimeToChange = (newTime: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    let clampedTime = newTime;
    if (dateTo >= now.date && clampedTime > now.time) {
      clampedTime = now.time;
      if (targetEl) targetEl.value = clampedTime;
    }
    setTimeTo(clampedTime);
  };

  // Keep restored drafts/auto-filled data valid: Date To cannot precede Date From.
  useEffect(() => {
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setDateTo(dateFrom);
    }
  }, [dateFrom, dateTo]);

  const handleInfoReceivedDateChange = (newDate: string) => {
    const now = getNowLocal();
    let clampedDate = newDate;
    if (clampedDate && clampedDate > now.date) {
      clampedDate = now.date;
    }
    setInfoReceivedDate(clampedDate);
    if (clampedDate >= now.date && infoReceivedTime > now.time) {
      setInfoReceivedTime(now.time);
    }
  };

  const handleInfoReceivedTimeChange = (newTime: string, targetEl?: HTMLInputElement | null) => {
    const now = getNowLocal();
    let clampedTime = newTime;
    if (infoReceivedDate >= now.date && clampedTime > now.time) {
      clampedTime = now.time;
      if (targetEl) targetEl.value = clampedTime;
    }
    setInfoReceivedTime(clampedTime);
  };

  // Reason for Delay
  const [delayInRegistrationByPolice, setDelayInRegistrationByPolice] = useState("");
  const [delayInReportingByComplainant, setDelayInReportingByComplainant] = useState("");

  // Place of Occurrence
  const [houseNo, setHouseNo] = useState("");
  const [streetName, setStreetName] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState(defaultDistrict);
  const [tehsil, setTehsil] = useState(defaultDistrict);
  const [pincode, setPincode] = useState("");

  // Outside-Limit Details
  const [outsidePs, setOutsidePs] = useState(false);
  const [outsideState, setOutsideState] = useState("");
  const [outsideDistrict, setOutsideDistrict] = useState("");
  const [outsidePsName, setOutsidePsName] = useState("");

  // Other fields
  const [isOrganisedCrime, setIsOrganisedCrime] = useState(false);
  const [directionFromPs, setDirectionFromPs] = useState("");
  const [distanceKm, setDistanceKm] = useState("");
  const [beatNo, setBeatNo] = useState("");
  const [landmark, setLandmark] = useState("");

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  const handleClear = () => {
    setEditingId(null);
    setIsDateKnown(true);
    setDateFrom("");
    setTimeFrom("");
    setDateTo("");
    setTimeTo("");
    setDay("");
    setInfoReceivedDate("");
    setInfoReceivedTime("");
    setIsForestPlace(false);
    setDelayInRegistrationByPolice("");
    setDelayInReportingByComplainant("");
    setHouseNo("");
    setStreetName("");
    setArea("");
    setCity(defaultDistrict);
    setTehsil(defaultDistrict);
    setPincode("");
    setOutsidePs(false);
    setOutsideState("");
    setOutsideDistrict("");
    setOutsidePsName("");
    setIsOrganisedCrime(false);
    setDirectionFromPs("");
    setDistanceKm("");
    setBeatNo("");
    setLandmark("");
    setErrorMsg(null);
  };

  const handleEditClick = (occ: ExtendedFIROccurrenceItem) => {
    setEditingId(occ.id);
    setIsDateKnown(occ.isDateKnown ?? occ.isKnownDate ?? true);
    setDateFrom(occ.dateFrom || "");
    setTimeFrom(occ.timeFrom || "");
    setDateTo(occ.dateTo || "");
    setTimeTo(occ.timeTo || "");
    setDay(occ.day || "Monday");
    setInfoReceivedDate(occ.infoReceivedDate || getTodayIsoIST());
    setInfoReceivedTime(occ.infoReceivedTime || getNowLocal().time);
    setIsForestPlace(occ.isForestPlace || false);
    setDelayInRegistrationByPolice(occ.delayInRegistrationByPolice || "");
    setDelayInReportingByComplainant(occ.delayInReportingByComplainant || occ.reasonsForDelay || "");
    setHouseNo(occ.houseNo || "");
    setStreetName(occ.streetName || "");
    setArea(occ.area || "");
    setCity(occ.city || defaultDistrict);
    setTehsil(occ.tehsil || defaultDistrict);
    setPincode(occ.pincode || "");
    setOutsidePs(occ.outsidePs || false);
    setOutsideState(occ.outsideState || "");
    setOutsideDistrict(occ.outsideDistrict || "");
    setOutsidePsName(occ.outsidePsName || "");
    setIsOrganisedCrime(occ.isOrganisedCrime || false);
    setDirectionFromPs(occ.directionFromPs || "");
    setDistanceKm(occ.distanceKm !== undefined && occ.distanceKm !== null ? String(occ.distanceKm) : "");
    setBeatNo(occ.beatNo || "");
    setLandmark(occ.landmark || "");
    setErrorMsg(null);

    // Scroll to the top of the form smoothly
    const formEl = document.getElementById("occurrence-form-card");
    if (formEl) formEl.scrollIntoView({ behavior: "smooth" });
  };

  // Auto-open first occurrence only once when external data pre-populates an empty form
  const hasAutoEditedRef = React.useRef(false);
  useEffect(() => {
    if (occurrencesList && occurrencesList.length > 0 && !hasAutoEditedRef.current && !editingId) {
      hasAutoEditedRef.current = true;
      handleEditClick(occurrencesList[0]);
    }
  }, [occurrencesList]);

  const isFieldMissing = (fieldName: string) => {
    if (!hasValidationErrors && !validationErrorMsg && !errorMsg) return false;
    switch (fieldName) {
      case "dateFrom":
        return !dateFrom?.trim();
      case "timeFrom":
        return !timeFrom?.trim();
      case "dateTo":
        return !dateTo?.trim();
      case "timeTo":
        return !timeTo?.trim();
      case "infoReceivedDate":
        return !infoReceivedDate?.trim();
      case "infoReceivedTime":
        return !infoReceivedTime?.trim();
      case "city":
        return !city?.trim();
      case "directionFromPs":
        return !directionFromPs?.trim();
      case "distanceKm":
        return !distanceKm?.trim();
      default:
        return false;
    }
  };

  const getFieldHighlightClass = (fieldName: string) => {
    if (isFieldMissing(fieldName)) {
      return "mandatory-glow-error";
    }
    const isAutoFilled =
      autoFilledFields[fieldName] ||
      (fieldName === "dateFrom" && (autoFilledFields.occurrenceDate || autoFilledFields.dateFrom || (autoFilledFields.occurrence && Boolean(dateFrom)))) ||
      (fieldName === "timeFrom" && (autoFilledFields.occurrenceTime || autoFilledFields.timeFrom)) ||
      (fieldName === "dateTo" && (autoFilledFields.occurrenceDate || autoFilledFields.dateTo || (autoFilledFields.occurrence && Boolean(dateTo)))) ||
      (fieldName === "timeTo" && (autoFilledFields.occurrenceTime || autoFilledFields.timeTo)) ||
      (fieldName === "area" && (autoFilledFields.occurrencePlace || autoFilledFields.area || (autoFilledFields.occurrence && Boolean(area)))) ||
      (fieldName === "city" && (autoFilledFields.occurrenceCity || autoFilledFields.city || autoFilledFields.permCity)) ||
      (fieldName === "directionFromPs" && autoFilledFields.directionFromPs) ||
      (fieldName === "distanceKm" && autoFilledFields.distanceKm) ||
      (fieldName === "beatNo" && autoFilledFields.beatNo) ||
      (fieldName === "landmark" && autoFilledFields.landmark);

    return isAutoFilled
      ? "!border-emerald-500 !bg-emerald-50/60 ring-1 ring-emerald-400/80 shadow-xs shadow-emerald-100 transition-all"
      : "";
  };

  const handleSaveOccurrence = () => {
    setErrorMsg(null);

    // Mandatory Date/Time From
    if (!dateFrom.trim()) {
      setErrorMsg("Date From (दिनांक से) is mandatory.");
      return;
    }
    if (!timeFrom.trim()) {
      setErrorMsg("Time From (समय से) is mandatory.");
      return;
    }

    // Mandatory Date/Time To
    if (!dateTo.trim()) {
      setErrorMsg("Date To (दिनांक तक) is mandatory.");
      return;
    }
    if (!timeTo.trim()) {
      setErrorMsg("Time To (समय तक) is mandatory.");
      return;
    }

    if (dateFrom > dateTo) {
      setErrorMsg("Occurrence Date (From) cannot be after Date (To).");
      return;
    }

    if (!infoReceivedDate.trim()) {
      setErrorMsg("Info Received Date (सूचना प्राप्त दिनांक) is mandatory.");
      return;
    }
    if (!infoReceivedTime.trim()) {
      setErrorMsg("Info Received Time (समय) is mandatory.");
      return;
    }

    // Ensure Date and Time are not ahead of current time
    const now = getNowLocal();
    if (dateFrom > now.date || (dateFrom === now.date && timeFrom > now.time)) {
      setErrorMsg("Date / Time From cannot be in the future (समय भविष्य का नहीं हो सकता).");
      return;
    }
    if (dateTo && (dateTo > now.date || (dateTo === now.date && timeTo > now.time))) {
      setErrorMsg("Date / Time To cannot be in the future (समय भविष्य का नहीं हो सकता).");
      return;
    }
    if (infoReceivedDate > now.date || (infoReceivedDate === now.date && infoReceivedTime > now.time)) {
      setErrorMsg("Information Received Date / Time cannot be in the future (सूचना प्राप्त समय भविष्य का नहीं हो सकता).");
      return;
    }

    // Mandatory Place of Occurrence: Village/Town/City
    if (!city.trim()) {
      setErrorMsg("Village / Town / City (गाँव / कस्बा / शहर) is mandatory.");
      return;
    }

    // Mandatory Direction from Police Station
    if (!directionFromPs || !directionFromPs.trim()) {
      setErrorMsg("Direction from Police Station (थाने से दिशा) is mandatory.");
      return;
    }

    // Mandatory Distance from Police Station
    if (!distanceKm || !String(distanceKm).trim()) {
      setErrorMsg(t("थाने से दूरी अनिवार्य है।", "Distance from Police Station is mandatory."));
      return;
    }

    const numericDistance = Number(distanceKm);
    if (isNaN(numericDistance) || numericDistance < 0) {
      setErrorMsg("Distance from Police Station cannot be negative (दूरी ऋणात्मक नहीं हो सकती)।");
      return;
    }

    if (pincode && pincode.trim().length > 0 && !/^\d{6}$/.test(pincode.trim())) {
      setErrorMsg(t("पिनकोड केवल 6 अंकों का होना चाहिए।", "Pincode must contain exactly 6 digits."));
      return;
    }

    const payload: ExtendedFIROccurrenceItem = {
      id: editingId || `occ-${Date.now()}`,
      srNo: editingId
        ? occurrencesList.find((it) => it.id === editingId)?.srNo || 1
        : occurrencesList.length + 1,
      isDateKnown,
      isKnownDate: isDateKnown,
      dateFrom,
      timeFrom,
      dateTo: dateTo || undefined,
      timeTo: timeTo || undefined,
      day,
      timePeriod: getFirTimePeriod(timeFrom),
      infoReceivedDate,
      infoReceivedTime,
      isForestPlace,
      delayInRegistrationByPolice,
      delayInReportingByComplainant,
      reasonsForDelay: delayInReportingByComplainant || delayInRegistrationByPolice,
      houseNo,
      streetName,
      area,
      city,
      tehsil,
      pincode,
      outsidePs,
      outsideState: outsidePs ? outsideState : undefined,
      outsideDistrict: outsidePs ? outsideDistrict : undefined,
      outsidePsName: outsidePs ? outsidePsName : undefined,
      isOrganisedCrime,
      directionFromPs,
      distanceKm,
      beatNo,
      landmark,
    };

    if (editingId) {
      onUpdateOccurrence(payload);
      setSuccessNotice("Occurrence entry updated successfully!");
    } else {
      onAddOccurrence(payload);
      setSuccessNotice("Occurrence entry added to list!");
    }

    handleClear();
    setTimeout(() => setSuccessNotice(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* 1. OCCURRENCE ENTRY FORM (DIRECTLY ON TAB) */}
      <div id="occurrence-form-card" className="space-y-4 text-xs">
          {editingId && (
            <div className="flex justify-end">
              <span className="text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded border border-amber-300">
                Editing Occurrence #{occurrencesList.findIndex((it) => it.id === editingId) + 1}
              </span>
            </div>
          )}
          {errorMsg && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successNotice && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2 font-bold animate-in fade-in-30">
              <Check className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{successNotice}</span>
            </div>
          )}

          {/* Section 1: Occurrence Information (Title line + 3 exact vertically-aligned toggle/date+time columns) */}
          <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <div className="pb-2 border-b border-slate-100">
              <span className="font-bold text-slate-900 text-xs uppercase tracking-wide whitespace-nowrap">
                1. Occurrence Information
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-6 gap-y-3 items-start">
              {/* Col 1: Is Date Known? + Date From / Time From */}
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-center gap-3 text-xs whitespace-nowrap h-5">
                  <span className="text-slate-600 font-semibold">{t("दिनांक ज्ञात?", "Is Date Known?")}</span>
                  <label className="flex items-center gap-1 cursor-pointer font-bold">
                    <input
                      type="radio"
                      name="occKnownDate"
                      checked={isDateKnown}
                      onChange={() => setIsDateKnown(true)}
                    />
                    <span>Yes</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer font-bold">
                    <input
                      type="radio"
                      name="occKnownDate"
                      checked={!isDateKnown}
                      onChange={() => setIsDateKnown(false)}
                    />
                    <span>No</span>
                  </label>
                </div>

                <div className="flex items-end gap-x-2.5">
                  <div className="w-[140px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Date From <span className="text-red-500">*</span>
                    </label>
                    <DatePickerDDMMYYYY
                      value={dateFrom}
                      max={dateTo && dateTo < maxAllowedDate ? dateTo : maxAllowedDate}
                      onChange={(e) => handleDateFromChange(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                      required
                      className={getFieldHighlightClass("dateFrom")}
                    />
                  </div>
                  <div className="w-[116px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Time From <span className="text-red-500">*</span>
                    </label>
                    <TimeInput24h
                      value={timeFrom}
                      max={maxAllowedTimeFrom}
                      onChange={(e) => handleTimeFromChange(e.target.value, e.target)}
                      onInput={(e) => {
                        const now = getNowLocal();
                        if (dateFrom >= now.date && e.currentTarget.value > now.time) {
                          e.currentTarget.value = now.time;
                          setTimeFrom(now.time);
                        }
                      }}
                      onBlur={(e) => {
                        const now = getNowLocal();
                        if (dateFrom >= now.date && (e.currentTarget.value > now.time || timeFrom > now.time)) {
                          e.currentTarget.value = now.time;
                          setTimeFrom(now.time);
                        }
                      }}
                      className={`w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs ${getFieldHighlightClass("timeFrom")}`}
                      title={dateFrom >= maxAllowedDate ? `Latest allowed time: ${currentNow.time}` : undefined}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Col 2: Is Forest / Sanctuary Place? + Date To / Time To */}
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-center h-5">
                  <label className="flex items-center gap-1.5 cursor-pointer font-bold text-xs text-slate-800 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={isForestPlace}
                      onChange={(e) => setIsForestPlace(e.target.checked)}
                      className="rounded text-emerald-600"
                    />
                    <span>Is Forest / Sanctuary Place?</span>
                  </label>
                </div>

                <div className="flex items-end gap-x-2.5">
                  <div className="w-[140px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Date To <span className="text-red-500">*</span>
                    </label>
                    <DatePickerDDMMYYYY
                      value={dateTo}
                      min={dateFrom || undefined}
                      max={maxAllowedDate}
                      onChange={(e) => handleDateToChange(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                      required
                      className={getFieldHighlightClass("dateTo")}
                    />
                  </div>
                  <div className="w-[116px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Time To <span className="text-red-500">*</span>
                    </label>
                    <TimeInput24h
                      value={timeTo}
                      max={maxAllowedTimeTo}
                      onChange={(e) => handleTimeToChange(e.target.value, e.target)}
                      onInput={(e) => {
                        const now = getNowLocal();
                        if (dateTo >= now.date && e.currentTarget.value > now.time) {
                          e.currentTarget.value = now.time;
                          setTimeTo(now.time);
                        }
                      }}
                      onBlur={(e) => {
                        const now = getNowLocal();
                        if (dateTo >= now.date && (e.currentTarget.value > now.time || timeTo > now.time)) {
                          e.currentTarget.value = now.time;
                          setTimeTo(now.time);
                        }
                      }}
                      className={`w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs ${getFieldHighlightClass("timeTo")}`}
                      title={dateTo >= maxAllowedDate ? `Latest allowed time: ${currentNow.time}` : undefined}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Col 3: Is Organised Crime involved? + Info Received Date / Time */}
              <div className="space-y-2.5 min-w-0">
                <div className="flex items-center gap-2.5 text-xs whitespace-nowrap h-5">
                  <span className="font-bold text-slate-800">
                    Is Organised Crime involved in Occurrence?
                  </span>
                  <label className="flex items-center gap-1 cursor-pointer font-bold">
                    <input
                      type="radio"
                      name="orgCrime"
                      checked={isOrganisedCrime}
                      onChange={() => setIsOrganisedCrime(true)}
                    />
                    <span>Yes</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer font-bold">
                    <input
                      type="radio"
                      name="orgCrime"
                      checked={!isOrganisedCrime}
                      onChange={() => setIsOrganisedCrime(false)}
                    />
                    <span>No</span>
                  </label>
                </div>

                <div className="flex items-end gap-x-2.5">
                  <div className="w-[140px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Info Received Date <span className="text-red-500">*</span>
                    </label>
                    <DatePickerDDMMYYYY
                      value={infoReceivedDate}
                      max={maxAllowedDate}
                      onChange={(e) => handleInfoReceivedDateChange(e.target.value)}
                      placeholder="DD/MM/YYYY"
                      size="sm"
                      required
                      className={getFieldHighlightClass("infoReceivedDate")}
                    />
                  </div>
                  <div className="w-[132px] shrink-0">
                    <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                      Info Received Time <span className="text-red-500">*</span>
                    </label>
                    <TimeInput24h
                      value={infoReceivedTime}
                      max={maxAllowedInfoReceivedTime}
                      onChange={(e) => handleInfoReceivedTimeChange(e.target.value, e.target)}
                      onInput={(e) => {
                        const now = getNowLocal();
                        if (infoReceivedDate >= now.date && e.currentTarget.value > now.time) {
                          e.currentTarget.value = now.time;
                          setInfoReceivedTime(now.time);
                        }
                      }}
                      onBlur={(e) => {
                        const now = getNowLocal();
                        if (infoReceivedDate >= now.date && (e.currentTarget.value > now.time || infoReceivedTime > now.time)) {
                          e.currentTarget.value = now.time;
                          setInfoReceivedTime(now.time);
                        }
                      }}
                      className={`w-full h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs ${getFieldHighlightClass("infoReceivedTime")}`}
                      title={infoReceivedDate >= maxAllowedDate ? `Latest allowed time: ${currentNow.time}` : undefined}
                      required
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Reason for Delay */}
          <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-2.5">
            <div className="pb-2 border-b border-slate-100">
              <span className="font-bold text-slate-900 text-xs block uppercase">
                2. Reason for Delay (यदि कोई विलंब हो)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 block">
                    Delay in Reporting by Complainant
                  </label>
                  <VoiceInputButton
                    onTranscript={(t) => setDelayInReportingByComplainant((prev) => (prev ? prev + " " + t : t))}
                    currentValue={delayInReportingByComplainant}
                    fieldLabel="Delay by Complainant"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Complainant was hospitalized / Fear of retaliation..."
                  value={delayInReportingByComplainant}
                  onChange={(e) => setDelayInReportingByComplainant(e.target.value)}
                  className="w-full lg:max-w-[499px] p-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700 block">
                    Delay in Registration by Police
                  </label>
                  <VoiceInputButton
                    onTranscript={(t) => setDelayInRegistrationByPolice((prev) => (prev ? prev + " " + t : t))}
                    currentValue={delayInRegistrationByPolice}
                    fieldLabel="Delay by Police"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Preliminary enquiry under Sec 173(3) BNSS / Verification..."
                  value={delayInRegistrationByPolice}
                  onChange={(e) => setDelayInRegistrationByPolice(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Place of Occurrence */}
          <div className="p-3.5 bg-white border border-slate-200 rounded-xl space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-6 items-center gap-3 pb-2.5 border-b border-slate-100">
              <div className="lg:col-span-3 flex flex-wrap items-center gap-4 min-w-0">
                <span className="font-bold text-slate-900 text-xs uppercase whitespace-nowrap shrink-0">
                  3. Place of Occurrence
                </span>

                <div className="flex items-center gap-2 shrink-0">
                  <label className="font-bold text-slate-700 text-xs whitespace-nowrap">
                    {t("थाने से दिशा", "Direction from Police Station")} <span className="text-red-500">*</span>
                  </label>
                  <div className="relative w-[139px] shrink-0">
                    <div
                      className={`w-full h-10 rounded-lg border border-slate-300 bg-white flex items-center justify-center pl-2 pr-6 text-xs font-semibold pointer-events-none ${
                        directionFromPs ? "text-slate-900" : "text-slate-500"
                      } ${getFieldHighlightClass("directionFromPs")}`}
                      aria-hidden="true"
                    >
                      <span className="truncate">{directionFromPs || "Select..."}</span>
                    </div>
                    <svg
                      className="w-3.5 h-3.5 text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        fillRule="evenodd"
                        d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                        clipRule="evenodd"
                      />
                    </svg>
                    <select
                      value={directionFromPs}
                      onChange={(e) => setDirectionFromPs(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      aria-label={t("थाने से दिशा", "Direction from Police Station")}
                      required
                    >
                      <option value="">Select...</option>
                      {getDynamicDirectionFromPs().map((dir) => (
                        <option key={dir} value={dir}>
                          {dir}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-1 flex items-center min-w-0">
                <label className="font-bold text-slate-700 text-xs whitespace-nowrap">
                  {t("थाने से दूरी (किमी)", "Distance from PS (in KM)")} <span className="text-red-500">*</span>
                </label>
              </div>

              <div className="lg:col-span-2 flex items-center justify-between gap-2 min-w-0">
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 1.5"
                  value={distanceKm}
                  onKeyDown={(e) => {
                    if (e.key === "-" || e.key === "e" || e.key === "E" || e.key === "+") {
                      e.preventDefault();
                    }
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === "" || (!isNaN(Number(val)) && Number(val) >= 0)) {
                      setDistanceKm(val);
                    }
                  }}
                  className={`w-[80px] h-9 px-2 rounded-lg border border-slate-300 bg-white font-mono text-xs shrink-0 ${getFieldHighlightClass("distanceKm")}`}
                  required
                />

                <div className="flex items-center gap-2 shrink-0">
                  <label className="font-bold text-slate-700 text-xs whitespace-nowrap">
                    Beat / Sector No.
                  </label>
                  <input
                    type="text"
                    placeholder="Beat No."
                    value={beatNo}
                    onChange={(e) => setBeatNo(e.target.value)}
                    className={`w-[90px] h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs ${getFieldHighlightClass("beatNo")}`}
                  />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">House / Building No.</label>
                  <VoiceInputButton
                    onTranscript={(t) => setHouseNo(t)}
                    currentValue={houseNo}
                    fieldLabel="House No"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. H.No. 452, Tower B"
                  value={houseNo}
                  onChange={(e) => setHouseNo(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">Street Name</label>
                  <VoiceInputButton
                    onTranscript={(t) => setStreetName(t)}
                    currentValue={streetName}
                    fieldLabel="Street Name"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Main Market Road, NH-44"
                  value={streetName}
                  onChange={(e) => setStreetName(e.target.value)}
                  className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">
                    Colony / Locality / Area
                  </label>
                  <VoiceInputButton
                    onTranscript={(t) => setArea(t)}
                    currentValue={area}
                    fieldLabel="Colony / Locality / Area"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Sector 29 Huda Ground (Optional)"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  className={`w-full p-2 rounded-lg border border-slate-300 bg-white text-xs ${getFieldHighlightClass("area")}`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-[1.35] min-w-[200px]">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">
                    {t("गाँव / कस्बा / शहर", "Village / Town / City")} <span className="text-red-500">*</span>
                  </label>
                  <VoiceInputButton
                    onTranscript={(t) => setCity(t)}
                    currentValue={city}
                    fieldLabel="Village / Town / City"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Gurugram"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs ${getFieldHighlightClass("city")}`}
                  required
                />
              </div>
              <div className="flex-1 min-w-[170px]">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">Tehsil / Block / Mandal</label>
                  <VoiceInputButton
                    onTranscript={(t) => setTehsil(t)}
                    currentValue={tehsil}
                    fieldLabel="Tehsil"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  value={tehsil}
                  onChange={(e) => setTehsil(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="w-[78px] shrink-0">
                <label className="font-bold text-slate-700 block mb-1">Pincode</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  placeholder="122001"
                  value={pincode}
                  onChange={(e) => {
                    const onlyDigits = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setPincode(onlyDigits);
                  }}
                  onKeyDown={(e) => {
                    if (
                      ["Backspace", "Delete", "Tab", "Escape", "Enter", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key) ||
                      (e.ctrlKey || e.metaKey)
                    ) {
                      return;
                    }
                    if (!/^\d$/.test(e.key)) {
                      e.preventDefault();
                    }
                  }}
                  className="w-full h-9 px-1 rounded-lg border border-slate-300 bg-white font-mono text-xs text-center tracking-wide"
                />
              </div>
              <div className="flex-[1.35] min-w-[200px]">
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">Landmark / Reference Point</label>
                  <VoiceInputButton
                    onTranscript={(t) => setLandmark(t)}
                    currentValue={landmark}
                    fieldLabel="Landmark"
                    iconOnly={true}
                  />
                </div>
                <input
                  type="text"
                  placeholder="e.g. Near Metro Station Pillar 42"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className={`w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs ${getFieldHighlightClass("landmark")}`}
                />
              </div>
            </div>

            {/* Outside PS Jurisdiction */}
            <div className="pt-2 border-t border-slate-200/60">
              <label className={`flex items-center gap-2 cursor-pointer font-bold text-red-900 ${outsidePs ? "mb-2" : ""}`}>
                <input
                  type="checkbox"
                  checked={outsidePs}
                  onChange={(e) => setOutsidePs(e.target.checked)}
                  className="rounded text-red-600"
                />
                <span>Was offence committed outside Police Station limits?</span>
              </label>

              {outsidePs && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-red-50/60 rounded-lg border border-red-200 animate-in fade-in-20">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Outside State</label>
                      <VoiceInputButton
                        onTranscript={(t) => setOutsideState(t)}
                        currentValue={outsideState}
                        fieldLabel="Outside State"
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. Uttar Pradesh"
                      value={outsideState}
                      onChange={(e) => setOutsideState(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Outside District</label>
                      <VoiceInputButton
                        onTranscript={(t) => setOutsideDistrict(t)}
                        currentValue={outsideDistrict}
                        fieldLabel="Outside District"
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. Panipat"
                      value={outsideDistrict}
                      onChange={(e) => setOutsideDistrict(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-bold text-slate-700 block">Outside Police Station Name</label>
                      <VoiceInputButton
                        onTranscript={(t) => setOutsidePsName(t)}
                        currentValue={outsidePsName}
                        fieldLabel="Outside PS Name"
                        iconOnly={true}
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. PS Sanauli"
                      value={outsidePsName}
                      onChange={(e) => setOutsidePsName(e.target.value)}
                      className="w-full p-2 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Form Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleClear}
              className="text-xs text-slate-600 hover:text-slate-800 flex items-center gap-1.5 h-9"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {editingId ? "Cancel Edit & Reset" : "Clear Form"}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveOccurrence}
              className="text-xs bg-emerald-700 hover:bg-emerald-800 text-white font-bold px-4 h-9 shadow-xs"
            >
              {editingId ? "Update Occurrence" : "Save Occurrence"}
            </Button>
          </div>
      </div>

      {/* 2. RECORDED OCCURRENCES TABLE (DIRECTLY ON TAB) */}
      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="py-2.5 px-4 bg-white !bg-white border-b border-slate-200 flex flex-row items-center justify-between" style={{ backgroundColor: "#ffffff" }}>
          <CardTitle className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center">
            Recorded Occurrences List ({occurrencesList.length})
          </CardTitle>
          <span className="text-[11px] font-semibold text-slate-500">
            Printed Section 5 of FIR IIF-I
          </span>
        </CardHeader>
        <CardContent className="p-4 space-y-4 text-xs">
          {occurrencesList.length > 0 ? (
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5 w-12">S.No.</th>
                    <th className="p-2.5">Date / Time (From - To)</th>
                    <th className="p-2.5">Direction &amp; Distance</th>
                    <th className="p-2.5">Area / Landmark</th>
                    <th className="p-2.5">Limits / Beat</th>
                    <th className="p-2.5 w-24 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {occurrencesList.map((occ, idx) => (
                    <tr
                      key={occ.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        editingId === occ.id ? "bg-amber-50/70 border-l-4 border-amber-500" : ""
                      }`}
                    >
                      <td className="p-2.5 font-bold text-slate-500">{occ.srNo || idx + 1}</td>
                      <td className="p-2.5">
                        <div>
                          <strong>{occ.dateFrom || "Unknown Date"}</strong> {occ.timeFrom || ""}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          to {occ.dateTo || "—"} {occ.timeTo || ""} ({occ.day || "Day"})
                        </div>
                        {occ.isForestPlace && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-bold bg-green-100 text-green-800">
                            Forest Reserve
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        {occ.distanceKm ? (
                          <span className="font-semibold text-slate-900">{occ.distanceKm} KM</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}{" "}
                        {occ.directionFromPs && (
                          <span className="font-bold text-blue-700">({occ.directionFromPs})</span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <span className="font-semibold text-slate-900">{occ.area}</span>
                        {occ.landmark && <span className="text-slate-500"> (Nr: {occ.landmark})</span>}
                        {occ.reasonsForDelay && (
                          <div className="text-[11px] text-amber-700 font-medium">
                            Delay: {occ.reasonsForDelay}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="font-mono text-[11px]">{occ.beatNo || "—"}</div>
                        {occ.outsidePs ? (
                          <span className="text-[10px] text-red-700 font-bold">
                            Outside PS: {occ.outsidePsName || "Yes"}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">Within Limits</span>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditClick(occ)}
                            className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded"
                            title="Edit Occurrence (ऊपर फॉर्म में लोड करें)"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteOccurrence(occ.id)}
                            className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded"
                            title="Delete Occurrence"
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
            <div className="text-center py-6 text-slate-400 bg-slate-50/50 rounded-lg border border-dashed border-slate-200">
              <p className="text-[11px] text-slate-400 mt-0.5">
                Fill the form above and click &quot;Save Occurrence&quot; to record occurrence points.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
