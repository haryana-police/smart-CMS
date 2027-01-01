"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  X,
  Scale,
  Plus,
  Trash2,
  Search,
  Check,
  ChevronDown,
  AlertCircle,
  Clock,
  FileText,
  Send,
  Sparkles,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Lock,
} from "lucide-react";
import { FIRItem, FIRActSectionEntry, FIRTimelineEvent } from "@/types";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { getUnifiedActsCatalog, UnifiedActOption } from "@/lib/cmsActsData";
import { ActsService } from "@/services/actsService";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { getTodayIsoIST, getTime24IST } from "@/lib/utils";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { firActListTokens, normalizeFirActList } from "@/lib/firActs";

interface ModifyActsModalProps {
  isOpen: boolean;
  onClose: () => void;
  fir: FIRItem;
  currentUser: {
    id?: string;
    name: string;
    role?: string;
    rankDisplay?: string;
    beltNumber?: string;
    pno?: string;
  };
  onSuccess?: (updatedFir: FIRItem) => void;
}

export function ModifyActsModal({
  isOpen,
  onClose,
  fir,
  currentUser,
  onSuccess,
}: ModifyActsModalProps) {
  // Unified Acts Catalog
  const [unifiedActs] = useState<UnifiedActOption[]>(() => {
    try {
      return getUnifiedActsCatalog(ActsService.getAllActs());
    } catch (error) {
      // A corrupt custom-act entry in localStorage/IndexedDB must not take down
      // the whole FIR page when the modal opens; fall back to the built-in catalog.
      console.warn("Acts catalog failed to load; using built-in acts catalog.", error);
      return getUnifiedActsCatalog([]);
    }
  });

  // Working list of Acts & Sections
  const [actsAndSectionsList, setActsAndSectionsList] = useState<FIRActSectionEntry[]>([]);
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

  // Mandatory Reason & 2-Step Editable GD Flow (matches /general-diary/new format)
  const [reason, setReason] = useState("");
  const [step, setStep] = useState<"ACTS" | "GD">("ACTS");
  const { officers: stationOfficers, loading: officersLoading } = useFirIoRoster(fir.policeStation, fir.district);
  const [gdOfficerId, setGdOfficerId] = useState<string>(currentUser.id || "");
  const [gdTypeCode, setGdTypeCode] = useState<string>("INVESTIGATION_REPORTS");
  const gdTypes = useMemo(() => {
    try {
      return GeneralDiaryService.getTypes ? GeneralDiaryService.getTypes() : [];
    } catch {
      return [];
    }
  }, []);
  const [gdDate, setGdDate] = useState(() => getTodayIsoIST());
  const [gdHour, setGdHour] = useState<number>(() => {
    const [h] = getTime24IST().split(":");
    return Number.parseInt(h || "0", 10) || 0;
  });
  const [gdMinute, setGdMinute] = useState<number>(() => {
    const [, m] = getTime24IST().split(":");
    return Number.parseInt(m || "0", 10) || 0;
  });
  const [gdSubject, setGdSubject] = useState("");
  const [gdNarrative, setGdNarrative] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Initialize data on modal open
  useEffect(() => {
    if (!isOpen || !fir) return;

    const initialEntries = normalizeFirActList(fir.actsAndSectionsList);
    if (initialEntries.length > 0) {
      setActsAndSectionsList(initialEntries);
    } else if (fir.actsAndSections) {
      setActsAndSectionsList([
        {
          id: `act-init-${Date.now()}`,
          srNo: 1,
          act: fir.majorAct || "Bharatiya Nyaya Sanhita, 2023 (BNS)",
          sections: fir.actsAndSections,
        },
      ]);
    } else {
      setActsAndSectionsList([]);
    }

    setReason("");
    setValidationError(null);
    setSelectedSections([]);
    setSectionSearchQuery("");
    setCurrentSection("");
    setIsActDropdownOpen(false);
    setIsSectionDropdownOpen(false);
  }, [isOpen, fir]);

  // Click outside listener for dropdowns
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (actDropdownRef.current && !actDropdownRef.current.contains(e.target as Node)) {
        setIsActDropdownOpen(false);
      }
      if (sectionDropdownRef.current && !sectionDropdownRef.current.contains(e.target as Node)) {
        setIsSectionDropdownOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      return () => document.removeEventListener("mousedown", handleClickOutside);
    }
  }, [isOpen]);

  // Act selection
  const handleSelectAct = (actId: string) => {
    setSelectedActId(actId);
    const found = unifiedActs.find((a) => a.id === actId);
    if (found) setCurrentAct(found.name);
    setSelectedSections([]);
    setSectionSearchQuery("");
  };

  // Toggle section
  const handleToggleSection = (secNum: string) => {
    setSelectedSections((prev) =>
      prev.includes(secNum) ? prev.filter((s) => s !== secNum) : [...prev, secNum]
    );
  };

  // Add custom section
  const handleAddCustomSection = (rawInput: string) => {
    const trimmed = rawInput.trim().replace(/^Sec(tion)?\.?\s*/i, "");
    if (!trimmed) return;
    if (!selectedSections.includes(trimmed)) {
      setSelectedSections((prev) => [...prev, trimmed]);
    }
    setSectionSearchQuery("");
  };

  // Add Act & Section Inline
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
      setValidationError("कृपया इस अधिनियम के तहत कम से कम एक धारा या उपधारा चुनें अथवा दर्ज करें।");
      return;
    }

    const currentActObj = unifiedActs.find((a) => a.id === selectedActId);
    if (!currentActObj) {
      setValidationError("कृपया पहले अधिनियम (Act) चुनें।");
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
    setCurrentSection("");
    setIsSectionDropdownOpen(false);
    setValidationError(null);
  };

  // Delete Act & Section row
  const handleDeleteRow = (idx: number) => {
    setActsAndSectionsList((prev) =>
      prev.filter((_, i) => i !== idx).map((it, i) => ({ ...it, srNo: i + 1 }))
    );
  };

  // Compute original and modified flat lists for diff
  const originalTokens = useMemo(() => {
    if (!fir) return [];
    const entries = normalizeFirActList(fir.actsAndSectionsList);
    if (entries.length > 0) {
      return firActListTokens(entries);
    }
    if (fir.actsAndSections) {
      return [fir.actsAndSections];
    }
    return [];
  }, [fir]);

  const currentTokens = useMemo(() => firActListTokens(actsAndSectionsList), [actsAndSectionsList]);

  const addedDiff = useMemo(() => {
    return currentTokens.filter((t) => !originalTokens.includes(t));
  }, [currentTokens, originalTokens]);

  const deletedDiff = useMemo(() => {
    return originalTokens.filter((t) => !currentTokens.includes(t));
  }, [currentTokens, originalTokens]);

  // Formatted modified string
  const newActsStr = useMemo(() => {
    if (actsAndSectionsList.length === 0) return "";
    return actsAndSectionsList.map((a) => `${a.act}: Sec ${a.sections}`).join("; ");
  }, [actsAndSectionsList]);

  // Extract BNS section numbers
  const extractBnsSections = (list: FIRActSectionEntry[]): string[] => {
    const bnsItems = list.filter(
      (a) =>
        a.act.toLowerCase().includes("bns") ||
        a.act.toLowerCase().includes("nyaya sanhita")
    );
    const sections: string[] = [];
    bnsItems.forEach((item) => {
      (typeof item.sections === "string" ? item.sections : "")
        .split(",")
        .map((s) => s.trim().replace(/^Sec(tion)?\.?\s*/i, ""))
        .filter(Boolean)
        .forEach((sec) => {
          if (!sections.includes(sec)) sections.push(sec);
        });
    });
    return sections;
  };

  // Step 1 -> Step 2: Open Editable Roznamcha GD Entry Dialog (does NOT lock yet)
  const handleProceedToGd = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (actsAndSectionsList.length === 0) {
      setValidationError("कम से कम एक अधिनियम व धारा लागू रहना अनिवार्य है (At least one Act & Section required).");
      return;
    }

    const previousActsStr = fir.actsAndSections || "N/A";
    const rawFirNo = String(fir.cmsFirNumber || fir.firNumber || "").trim();
    const firDisplay = /^FIR/i.test(rawFirNo) ? rawFirNo : `FIR ${rawFirNo}`;
    const diffParts: string[] = [];
    if (addedDiff.length > 0) diffParts.push(`इजाफा (Added): ${addedDiff.join(", ")}`);
    if (deletedDiff.length > 0) diffParts.push(`खारिज/हजफ (Removed): ${deletedDiff.join(", ")}`);
    const reasonLine = reason.trim() ? `संशोधन का कारण: ${reason.trim()}\n` : "संशोधन का कारण: \n";
    const [hh, mm] = getTime24IST().split(":");

    setGdOfficerId((prev) => prev || currentUser.id || stationOfficers[0]?.id || "");
    setGdDate(getTodayIsoIST());
    setGdHour(Number.parseInt(hh || "0", 10) || 0);
    setGdMinute(Number.parseInt(mm || "0", 10) || 0);
    setGdSubject(`धाराओं में वैधानिक तरमीम (Acts & Sections Modified) - ${firDisplay}`);
    setGdNarrative(
      `प्रकरण ${firDisplay}, थाना ${fir.policeStation || ""}, जिला ${fir.district || ""} में जांच के दौरान अधिनियम व धाराओं में वैधानिक संशोधन (तरमीम) किया गया।\n` +
        `पूर्व धाराएं: ${previousActsStr}\n` +
        `संशोधित धाराएं: ${newActsStr}\n` +
        (diffParts.length > 0 ? `${diffParts.join(" | ")}\n` : "") +
        reasonLine +
        `इंद्राजकर्ता अधिकारी: ${currentUser.name || "Investigating Officer"} (${currentUser.rankDisplay || currentUser.role || "IO"})`
    );
    setStep("GD");
  };

  // Step 2: Save & Lock GD Entry atomically, then update FIR + timeline + audit
  const handleSaveAndLockGd = async () => {
    setValidationError(null);
    if (!gdSubject.trim()) {
      setValidationError("GD Subject is required.");
      return;
    }
    if (!gdNarrative.trim()) {
      setValidationError("GD Narrative is required.");
      return;
    }

    setIsSubmitting(true);

    try {
      const nowStr = new Date().toISOString().replace("T", " ").slice(0, 16);
      const officerLabel = currentUser.name
        ? `${currentUser.name} (${currentUser.rankDisplay || currentUser.role || "Investigating Officer"})`
        : "Investigating Officer";

      const previousActsStr = fir.actsAndSections || "N/A";
      const bnsSections = extractBnsSections(actsAndSectionsList);
      const majorAct = actsAndSectionsList[0]?.act || fir.majorAct || "Bharatiya Nyaya Sanhita, 2023";

      const selectedOfficer = stationOfficers.find((o) => o.id === gdOfficerId);
      const entryForOfficer = selectedOfficer
        ? {
            name: selectedOfficer.name,
            rank: selectedOfficer.rank || selectedOfficer.role || "IO",
            beltNumber: selectedOfficer.beltNumber || "",
            pno: selectedOfficer.pno || "",
          }
        : {
            name: currentUser.name || "Investigating Officer",
            rank: currentUser.rankDisplay || currentUser.role || "IO",
            beltNumber: currentUser.beltNumber || "",
            pno: currentUser.pno || "",
          };
      const authorParticulars = {
        name: currentUser.name || "Investigating Officer",
        rank: currentUser.rankDisplay || currentUser.role || "IO",
        beltNumber: currentUser.beltNumber || "",
        pno: currentUser.pno || "",
      };
      const selectedTypeObj = gdTypes.find((t) => t.code === gdTypeCode);
      const formattedTime = `${String(gdHour).padStart(2, "0")}:${String(gdMinute).padStart(2, "0")}`;

      // 1. Save & Lock Roznamcha GD Entry (returns locked record with real GD number)
      const lockedGd = await GeneralDiaryService.verifyAndLockEntry(
        {
          typeCode: gdTypeCode || "INVESTIGATION_REPORTS",
          category: selectedTypeObj?.category || "INVESTIGATION_PROCESS",
          typeDisplay: selectedTypeObj?.nameEn || "Acts & Sections Modified",
          typeDisplayHi: selectedTypeObj?.nameHi || "धाराओं में तरमीम",
          subject: gdSubject.trim(),
          narrative: gdNarrative.trim(),
          activityDateTime: `${gdDate || getTodayIsoIST()}T${formattedTime}:00+05:30`,
          entryForOfficer,
          policeStation: fir.policeStation,
          district: fir.district,
          relatedRecords: {
            firNumber: fir.firNumber || fir.cmsFirNumber || "",
            actsAndSections: newActsStr,
            actsAndSectionsList,
            majorAct,
          },
        },
        authorParticulars,
        `Locked during statutory Acts & Sections modification for FIR ${fir.cmsFirNumber || fir.firNumber || ""}`
      );

      // 2. Create Timeline Event linked to the locked GD number
      const timelineEvent: FIRTimelineEvent = {
        id: `tl-mod-acts-${Date.now()}`,
        firId: fir.id,
        date: nowStr,
        title: `Acts & Sections Modified (GD: ${lockedGd.gdNumber || "LOCKED"})`,
        description: `धाराएं संशोधित की गईं: [पूर्व: ${previousActsStr}] → [संशोधित: ${newActsStr}]. ${
          addedDiff.length > 0 ? `इजाफा: ${addedDiff.join(", ")}. ` : ""
        }${deletedDiff.length > 0 ? `खारिज/हजफ: ${deletedDiff.join(", ")}. ` : ""}वैधानिक कारण: ${reason.trim()} | GD No.: ${lockedGd.gdNumber || "—"}`,
        actor: officerLabel,
        stage: "INVESTIGATION_PROCESS",
      };

      // 3. Update FIR in firService
      const updatedFir = await firService.updateFir(fir.id, {
        actsAndSectionsList,
        actsAndSections: newActsStr,
        majorAct,
        bnsSections,
        timeline: [timelineEvent, ...(fir.timeline || [])],
      });

      // 4. Add Audit Trail
      await firService.addAuditRecord(
        fir.id,
        "ACTS_SECTIONS_MODIFIED",
        `Statutory acts and sections modified and locked in GD (${lockedGd.gdNumber || "LOCKED"}). Previous: [${previousActsStr}] | Updated: [${newActsStr}]. Reason: ${reason.trim()}`,
        currentUser.name,
        currentUser.role
      );

      setToastMsg(`GD (${lockedGd.gdNumber || "LOCKED"}) save & lock ho gayi aur FIR ki धाराएं update ho gayin।`);

      setTimeout(() => {
        setIsSubmitting(false);
        setToastMsg(null);
        setStep("ACTS");
        if (updatedFir && onSuccess) {
          onSuccess(updatedFir);
        }
        onClose();
      }, 1200);
    } catch (err: any) {
      console.error("Error saving & locking GD for modified acts:", err);
      setValidationError(`त्रुटि: ${err.message || "GD save & lock करने में समस्या आई।"}`);
      setIsSubmitting(false);
    }
  };

  useEscapeKey(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/70 backdrop-blur-xs animate-in fade-in-50"
    >
      <div className="relative w-full max-w-4xl max-h-[88dvh] sm:max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-xs">
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-[#203c88] text-white flex items-center justify-between border-b border-[#203c88] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="hidden sm:flex w-8 h-8 rounded-lg bg-red-600/30 border border-red-500/40 items-center justify-center text-red-400">
              <Scale className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight text-white">
                  Modify Statutory Acts &amp; Sections (धाराओं में वैधानिक तरमीम)
                </h2>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5 font-medium">
                FIR No: <strong className="text-white font-mono">{fir.firNumber || fir.cmsFirNumber}</strong> • {fir.policeStation}, {fir.district}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Success Toast */}
        {toastMsg && (
          <div className="mx-5 mt-3 p-3 bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-xl text-xs flex items-center gap-2.5 shadow-sm animate-in fade-in">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-bold">{toastMsg}</span>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
          {step === "GD" ? (
            <div className="space-y-4">
              {/* Row 1: Exact /general-diary/new 3-column layout */}
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-3.5 items-start">
                {/* 1. Entry for – Officer * */}
                <div className="min-w-0">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Entry for – Officer <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={gdOfficerId}
                    onChange={(e) => setGdOfficerId(e.target.value)}
                    className="w-full h-10 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-[#0b192c] cursor-pointer"
                  >
                    {stationOfficers.length > 0 ? (
                      stationOfficers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} ({formatPoliceRank(o.rank || o.role || "IO")}{o.beltNumber ? ` - ${o.beltNumber}` : ""})
                        </option>
                      ))
                    ) : (
                      <option value={currentUser.id || ""}>
                        {officersLoading
                          ? "Loading station officers…"
                          : `${currentUser.name} (${formatPoliceRank(currentUser.rankDisplay || currentUser.role || "IO")})`}
                      </option>
                    )}
                  </select>
                </div>

                {/* 2. GD Type * */}
                <div className="min-w-0">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    GD Type <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={gdTypeCode}
                    onChange={(e) => setGdTypeCode(e.target.value)}
                    className="w-full h-10 px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-[#0b192c] cursor-pointer"
                  >
                    {gdTypes.length > 0 ? (
                      gdTypes.map((t) => {
                        const en = (t.nameEn || "").trim();
                        const hi = (t.nameHi || "").trim();
                        const showHi = hi && hi.toLowerCase() !== en.toLowerCase();
                        return (
                          <option key={t.code} value={t.code}>
                            {showHi ? `${en} (${hi})` : en}
                          </option>
                        );
                      })
                    ) : (
                      <option value="INVESTIGATION_REPORTS">Investigation Reports (जांच रिपोर्ट)</option>
                    )}
                  </select>
                </div>

                {/* 3. Date & Time of Activity * */}
                <div className="min-w-0">
                  <label className="mb-1 block text-[11px] font-bold text-slate-700">
                    Date &amp; Time of Activity <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                    <div className="w-[140px] shrink-0">
                      <DatePickerDDMMYYYY
                        value={gdDate}
                        placeholder="DD/MM/YYYY"
                        onChange={(e) => {
                          if (e.target.value) setGdDate(e.target.value);
                        }}
                        title="Activity Date (DD/MM/YYYY)"
                        className="!h-10 !min-h-0"
                      />
                    </div>
                    <select
                      value={gdHour}
                      onChange={(e) => setGdHour(Number(e.target.value))}
                      aria-label="Hour (24-hour)"
                      className="w-[56px] h-10 shrink-0 px-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold text-slate-900 cursor-pointer"
                    >
                      {Array.from({ length: 24 }, (_, i) => i).map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                    <span className="text-sm font-bold text-slate-500" aria-hidden="true">:</span>
                    <select
                      value={gdMinute}
                      onChange={(e) => setGdMinute(Number(e.target.value))}
                      aria-label="Minute"
                      className="w-[56px] h-10 shrink-0 px-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono font-semibold text-slate-900 cursor-pointer"
                    >
                      {Array.from({ length: 60 }, (_, i) => i).map((m) => (
                        <option key={m} value={m}>
                          {String(m).padStart(2, "0")}
                        </option>
                      ))}
                    </select>
                    <span className="text-[10px] font-semibold text-slate-400 whitespace-nowrap">24 H</span>
                  </div>
                </div>
              </div>

              {/* 4. Subject * */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Subject <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={gdSubject}
                  onChange={(e) => setGdSubject(e.target.value)}
                  placeholder="Enter GD entry subject..."
                  className="w-full h-10 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs sm:text-sm font-bold text-slate-950 focus:ring-2 focus:ring-[#0b192c]"
                />
              </div>

              {/* 5. Statutory Reason for Modification (synced with Step 1 & GD Narrative) */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Statutory Reason for Modification
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => {
                    const nextReason = e.target.value;
                    setReason(nextReason);
                    setGdNarrative((prev) =>
                      prev.includes("संशोधन का कारण:")
                        ? prev.replace(/संशोधन का कारण:.*$/m, `संशोधन का कारण: ${nextReason}`)
                        : `${prev}\nसंशोधन का कारण: ${nextReason}`
                    );
                  }}
                  placeholder="धाराएं जोड़ने / हटाने / तरमीम करने का वैधानिक कारण दर्ज करें..."
                  className="w-full h-10 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900 focus:ring-2 focus:ring-[#0b192c]"
                />
              </div>

              {/* 6. Detailed GD Narrative * */}
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  GD Entry Narrative (editable) <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={7}
                  value={gdNarrative}
                  onChange={(e) => setGdNarrative(e.target.value)}
                  className="w-full p-3 text-xs leading-relaxed border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0b192c]"
                />
              </div>
            </div>
          ) : (
            <>
          {/* Acts and Sections Repeatable Panel */}
          <Card className="border-slate-200 overflow-visible relative z-20">
            <CardContent className="p-4 space-y-4 text-xs overflow-visible">
              {/* Inline Acts and Sections Selection */}
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end relative overflow-visible z-20">
                {/* 1. Act Selector */}
                <div className="md:col-span-5 relative z-50" ref={actDropdownRef}>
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
                          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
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

                {/* 2. Section & Sub Section Selector */}
                <div className="md:col-span-5 relative z-40" ref={sectionDropdownRef}>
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
                      onClick={(e) => e.stopPropagation()}
                      className="absolute left-0 w-full sm:min-w-[420px] md:min-w-[480px] max-w-[calc(100vw-2.5rem)] top-full mt-1.5 bg-white border border-slate-300 rounded-xl shadow-2xl z-50 p-2.5 space-y-2.5"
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
                          <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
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
                          className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold shadow-xs cursor-pointer"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Add Act Button */}
                <div className="md:col-span-2">
                  <Button
                    type="button"
                    onClick={handleAddActSectionInline}
                    className="w-full bg-[#0b192c] hover:bg-slate-800 text-white text-xs flex items-center justify-center gap-1 h-[38px] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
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
                              onClick={() => handleDeleteRow(idx)}
                              title="Delete this Act"
                              className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer transition-colors"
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
                <div className="text-center py-4 rounded-lg border border-dashed border-red-300 text-red-700 bg-red-50/50 font-semibold">
                  No acts &amp; sections configured. Please select an Act and Section(s) above and click &quot;Add Act&quot;.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Diff Changes Summary */}
          {(addedDiff.length > 0 || deletedDiff.length > 0) && (
            <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-xl space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-amber-900">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>Summary of Alterations (परिवर्तनों का वैधानिक विवरण):</span>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {addedDiff.map((item, i) => (
                  <span
                    key={`added-${i}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 text-emerald-900 border border-emerald-300 rounded-md font-mono font-bold text-[11px]"
                  >
                    <span>+ इजाफा:</span>
                    <span>{item}</span>
                  </span>
                ))}
                {deletedDiff.map((item, i) => (
                  <span
                    key={`deleted-${i}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-100 text-rose-900 border border-rose-300 rounded-md font-mono font-bold text-[11px] line-through"
                  >
                    <span>- खारिज/हजफ:</span>
                    <span>{item}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Reason for Modification (auto-fills into GD Entry Narrative) */}
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800">
                Statutory Reason for Modification (धाराएं जोड़ने / हटाने / बदलने का वैधानिक कारण)
              </label>
              <span className="text-[10px] text-slate-500 font-medium whitespace-nowrap">
                Auto-fills in GD Entry
              </span>
            </div>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="धाराएं जोड़ने / हटाने / तरमीम करने का वैधानिक कारण दर्ज करें..."
              className="w-full p-2.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[#0b192c] focus:outline-hidden"
            />
          </div>

            </>
          )}
        </div>

        {/* Modal Footer (with always-visible error banner) */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 space-y-2.5 shrink-0">
          {validationError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-lg text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
              <span className="font-semibold">{validationError}</span>
            </div>
          )}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>
            {step === "GD" && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setValidationError(null);
                  setStep("ACTS");
                }}
                disabled={isSubmitting}
                className="min-h-[44px] sm:min-h-0 text-xs cursor-pointer border-slate-300 gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Acts</span>
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setStep("ACTS");
                onClose();
              }}
              disabled={isSubmitting}
              className="min-h-[44px] sm:min-h-0 text-xs cursor-pointer border-slate-300"
            >
              Cancel (रद्द करें)
            </Button>
            {step === "ACTS" ? (
              <Button
                type="button"
                size="sm"
                onClick={handleProceedToGd}
                disabled={isSubmitting}
                className="min-h-[44px] sm:min-h-0 bg-red-700 hover:bg-red-800 text-white font-bold text-xs gap-1.5 cursor-pointer shadow-sm"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Submit &amp; Log to Roznamcha GD</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={handleSaveAndLockGd}
                disabled={isSubmitting}
                className="min-h-[44px] sm:min-h-0 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs gap-1.5 cursor-pointer shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saving &amp; Locking GD...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Save &amp; Lock GD Entry</span>
                  </>
                )}
              </Button>
            )}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
