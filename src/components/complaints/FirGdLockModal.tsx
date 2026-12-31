"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X, Lock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ActsSectionsPicker, formatActsSectionsSummary } from "@/components/complaints/ActsSectionsPicker";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { useFirIoRoster } from "@/hooks/useFirIoRoster";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import type { ComplaintItem, FIRActSectionEntry } from "@/types";
import type { GDEntryTypeConfig, GDOfficerParticulars } from "@/types/generalDiary";

export interface FirGdLockSubmitPayload {
  entryForOfficer: GDOfficerParticulars;
  typeCode: string;
  typeDisplay: string;
  typeDisplayHi?: string;
  activityDate: string;
  activityTime: string;
  subject: string;
  caseType: string;
  actsAndSections: string;
  actsAndSectionsList: FIRActSectionEntry[];
  majorAct: string;
  narrative: string;
}

interface FirGdLockModalProps {
  isOpen: boolean;
  complaint: ComplaintItem | null;
  currentUser: {
    name?: string;
    pno?: string;
    rank?: string;
    beltNumber?: string;
  };
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: FirGdLockSubmitPayload) => void | Promise<void>;
}

function getNowLocalDateTime(): { date: string; time: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

function buildDefaultNarrative(
  complaint: ComplaintItem,
  officer: GDOfficerParticulars,
  caseType: string,
  actsAndSections: string
): string {
  return `[रोजनामचा आमद / आपराधिक मामला प्रविष्टि (RUKKA / CRIMINAL CASE ENTRY)]
शिकायत संख्या (Complaint No.): ${complaint.complaintNumber}
वादी / शिकायतकर्ता (Complainant): ${complaint.complainantName} (पिता/पति: ${complaint.complainantFatherSpouse || "N/A"}, संपर्क: ${complaint.complainantMobile || "N/A"}, पता: ${complaint.complainantAddress || "N/A"}, जिला: ${complaint.complainantDistrict || complaint.district || "N/A"}).
घटना का विवरण व स्थान (Occurrence Details): दिनांक ${complaint.incidentDate || "N/A"}, समय ${complaint.incidentTime || "N/A"}, स्थान: ${complaint.incidentPlace || "थाना क्षेत्र"}.
केस प्रकार (Case Type): ${caseType || "N/A"}
लागू अधिनियम व धाराएं (Acts & Sections): ${actsAndSections || "N/A"}
जांच अधिकारी / अनुसंधान अधिकारी (EO/IO): ${officer.name} (${officer.rank || "Officer"}, UPC: ${officer.pno || "N/A"}, बेल्ट नं.: ${officer.beltNumber || "N/A"}).
शिकायत का संक्षिप्त विवरण:
"${complaint.incidentDetails || "संज्ञेय अपराध बाबत शिकायत प्राप्त हुई।"}"
वैधानिक आदेश: धारा 173(3) BNSS, 2023 के तहत प्रथम सूचना रिपोर्ट (FIR) दर्ज करने हेतु रोजनामचा में प्रविष्टि दर्ज व लॉक की गई।`;
}

export function FirGdLockModal({
  isOpen,
  complaint,
  currentUser,
  isSubmitting = false,
  onClose,
  onSubmit,
}: FirGdLockModalProps) {
  const { officers: stationOfficers } = useFirIoRoster(
    complaint?.policeStation,
    complaint?.district
  );

  const [gdTypes, setGdTypes] = useState<GDEntryTypeConfig[]>([]);
  const [selectedOfficerKey, setSelectedOfficerKey] = useState("");
  const [selectedTypeCode, setSelectedTypeCode] = useState("CRIMINAL_CASE");
  const [activityDate, setActivityDate] = useState("");
  const [activityTime, setActivityTime] = useState("");
  const [subject, setSubject] = useState("");
  const [caseType, setCaseType] = useState("");
  const [actsList, setActsList] = useState<FIRActSectionEntry[]>([]);
  const [narrative, setNarrative] = useState("");
  const [narrativeEdited, setNarrativeEdited] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const list = GeneralDiaryService.getTypes ? GeneralDiaryService.getTypes() : [];
      setGdTypes(list);
    } catch {
      setGdTypes([]);
    }
  }, [isOpen]);

  const officerOptions = useMemo<GDOfficerParticulars[]>(() => {
    const map = new Map<string, GDOfficerParticulars>();
    if (complaint?.assignedEoName) {
      const key = complaint.assignedEoPno || complaint.assignedEoName;
      map.set(key, {
        name: complaint.assignedEoName,
        rank: formatPoliceRank(complaint.assignedEoRank || "Officer"),
        pno: complaint.assignedEoPno || "",
        beltNumber: complaint.assignedEoBeltNumber || "",
      });
    }
    if (currentUser?.name) {
      const key = currentUser.pno || currentUser.name;
      if (!map.has(key)) {
        map.set(key, {
          name: currentUser.name,
          rank: formatPoliceRank(currentUser.rank || "SHO"),
          pno: currentUser.pno || "",
          beltNumber: currentUser.beltNumber || "",
        });
      }
    }
    for (const o of stationOfficers || []) {
      const key = o.pno || o.name;
      if (!map.has(key)) {
        map.set(key, {
          name: o.name,
          rank: formatPoliceRank(o.rank || "Officer"),
          pno: o.pno || "",
          beltNumber: o.beltNumber || "",
        });
      }
    }
    return Array.from(map.values());
  }, [complaint, currentUser, stationOfficers]);

  useEffect(() => {
    if (!isOpen || !complaint) return;
    const { date, time } = getNowLocalDateTime();
    const defaultOfficer: GDOfficerParticulars = {
      name: complaint.assignedEoName || currentUser.name || "Officer",
      rank: formatPoliceRank(complaint.assignedEoRank || currentUser.rank || "Officer"),
      pno: complaint.assignedEoPno || currentUser.pno || "",
      beltNumber: complaint.assignedEoBeltNumber || currentUser.beltNumber || "",
    };
    const defaultOfficerKey = defaultOfficer.pno || defaultOfficer.name;
    setSelectedOfficerKey(defaultOfficerKey);
    setSelectedTypeCode("CRIMINAL_CASE");
    setActivityDate(date);
    setActivityTime(time);
    setSubject(`आपराधिक मामला: FIR दर्ज करने बाबत (शिकायत: ${complaint.complaintNumber})`);
    setCaseType("");
    setActsList([]);
    setNarrativeEdited(false);
    setNarrative(buildDefaultNarrative(complaint, defaultOfficer, "", ""));
  }, [isOpen, complaint?.id]);

  const activeOfficer = useMemo<GDOfficerParticulars>(() => {
    return (
      officerOptions.find((o) => (o.pno || o.name) === selectedOfficerKey) ||
      officerOptions[0] || {
        name: complaint?.assignedEoName || currentUser.name || "Officer",
        rank: formatPoliceRank(complaint?.assignedEoRank || currentUser.rank || "Officer"),
        pno: complaint?.assignedEoPno || currentUser.pno || "",
        beltNumber: complaint?.assignedEoBeltNumber || currentUser.beltNumber || "",
      }
    );
  }, [officerOptions, selectedOfficerKey, complaint, currentUser]);

  // Keep auto-filled narrative synced with Case Type / Acts / Officer until user edits it manually.
  useEffect(() => {
    if (!isOpen || !complaint || narrativeEdited) return;
    const actsText = formatActsSectionsSummary(actsList);
    setNarrative(buildDefaultNarrative(complaint, activeOfficer, caseType, actsText));
  }, [isOpen, complaint, activeOfficer, caseType, actsList, narrativeEdited]);

  if (!isOpen || !complaint) return null;

  const selectedTypeObj = gdTypes.find((t) => t.code === selectedTypeCode);
  const typeDisplay = selectedTypeObj?.nameEn || "Criminal case";
  const typeDisplayHi = selectedTypeObj?.nameHi || "आपराधिक मामला";

  const canSubmit =
    !isSubmitting &&
    Boolean(selectedOfficerKey || activeOfficer.name) &&
    Boolean(selectedTypeCode) &&
    Boolean(activityDate && activityTime) &&
    Boolean(subject.trim()) &&
    Boolean(caseType) &&
    actsList.length > 0 &&
    Boolean(narrative.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!caseType) {
      alert("Please select Case Type.");
      return;
    }
    const actsSummary = formatActsSectionsSummary(actsList);
    if (!actsSummary) {
      alert("Please select and add at least one Act and Section.");
      return;
    }
    if (!subject.trim()) {
      alert("Please enter Subject.");
      return;
    }
    if (!narrative.trim()) {
      alert("Please enter GD Brief (Description).");
      return;
    }
    await onSubmit({
      entryForOfficer: activeOfficer,
      typeCode: selectedTypeCode,
      typeDisplay,
      typeDisplayHi,
      activityDate,
      activityTime,
      subject: subject.trim(),
      caseType,
      actsAndSections: actsSummary,
      actsAndSectionsList: actsList,
      majorAct: actsList[0]?.act || "",
      narrative: narrative.trim(),
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in-50"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-2.5 bg-red-600 text-white flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm">Roznamcha GD &amp; Register FIR</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-white hover:opacity-80 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-4 space-y-3 text-xs flex-1 overflow-y-auto">
          {/* Compact complaint summary */}
          <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-0.5 text-[11px]">
            <p>
              <strong>Complaint No:</strong>{" "}
              <span className="font-mono text-red-950 font-bold">{complaint.complaintNumber}</span>
            </p>
            <p>
              <strong>Complainant:</strong> {complaint.complainantName} ({complaint.complainantMobile || "N/A"})
            </p>
            <p>
              <strong>Police Station:</strong> {complaint.policeStation}
            </p>
            <p>
              <strong>District:</strong> {complaint.district || "—"}
            </p>
          </div>

          {/* Row 1: Entry for - Officer | GD Type | Date & Time of Activity */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Entry for – Officer <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedOfficerKey}
                onChange={(e) => setSelectedOfficerKey(e.target.value)}
                className="w-full h-9 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white outline-none focus:border-red-500"
              >
                {officerOptions.map((o) => {
                  const key = o.pno || o.name;
                  return (
                    <option key={key} value={key}>
                      {o.name} ({o.rank}{o.pno ? ` - ${o.pno}` : ""})
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                GD Type <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedTypeCode}
                onChange={(e) => setSelectedTypeCode(e.target.value)}
                className="w-full h-9 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white outline-none focus:border-red-500"
              >
                {gdTypes.length === 0 ? (
                  <option value="CRIMINAL_CASE">Criminal case</option>
                ) : (
                  gdTypes.map((gt) => (
                    <option key={gt.code} value={gt.code}>
                      {gt.nameEn}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Date &amp; Time of Activity <span className="text-red-500">*</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={activityDate}
                  onChange={(e) => setActivityDate(e.target.value)}
                  className="flex-1 min-w-0 h-9 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white outline-none focus:border-red-500"
                />
                <input
                  type="time"
                  value={activityTime}
                  onChange={(e) => setActivityTime(e.target.value)}
                  className="w-[92px] h-9 px-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 bg-white outline-none focus:border-red-500"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Subject */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Subject <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Enter GD subject..."
              className="w-full h-9 px-2.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            />
          </div>

          {/* Row 3: Case Type */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Case Type <span className="text-red-500">*</span>
            </label>
            <select
              value={caseType}
              onChange={(e) => setCaseType(e.target.value)}
              className="w-full sm:w-64 h-9 px-2.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 bg-white outline-none focus:border-red-500"
            >
              <option value="">Select</option>
              <option value="ADULT">ADULT</option>
              <option value="JUVENILE & ADULT">JUVENILE &amp; ADULT</option>
              <option value="ONLY JUVENILE">ONLY JUVENILE</option>
            </select>
          </div>

          {/* Row 4: Acts & Sections Applicable */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Acts &amp; Sections Applicable <span className="text-red-500">*</span>
            </label>
            <ActsSectionsPicker value={actsList} onChange={setActsList} />
          </div>

          {/* Row 5: GD Brief (Description) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              GD Brief (Description) <span className="text-red-500">*</span>
            </label>
            <textarea
              rows={5}
              value={narrative}
              onChange={(e) => {
                setNarrativeEdited(true);
                setNarrative(e.target.value);
              }}
              placeholder="Enter GD brief description..."
              className="w-full p-2.5 border border-slate-300 rounded-lg text-xs text-slate-900 leading-relaxed outline-none focus:border-red-500 resize-y"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={!canSubmit}
            className="bg-red-600 hover:bg-red-700 text-white font-bold text-xs gap-1.5"
          >
            {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
            <span>{isSubmitting ? "Saving & Locking..." : "Save & Lock GD"}</span>
          </Button>
        </div>
      </form>
    </div>
  );
}
