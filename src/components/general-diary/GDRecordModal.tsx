"use client";

import React, { useRef } from "react";
import {
  Printer,
  X,
  Shield,
  FileCheck2,
  User,
  Layers,
  Paperclip,
  FileDown,
  Scale,
  Lock,
  History,
  Loader2,
  Trash2,
} from "lucide-react";
import { GeneralDiaryRecord } from "@/types/generalDiary";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { useLanguage } from "@/context/LanguageContext";
import { formatDate, formatDateTime } from "@/lib/utils";
import { cleanGdNarrative } from "@/services/generalDiaryService";
import { printA4Element, downloadA4ElementAsPdf } from "@/utils/printElement";
import { canEditGdRecord } from "@/lib/recordOwnership";

function toLocalDateTimeInput(value?: string, epoch?: number) {
  const date = epoch ? new Date(epoch) : value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface GDRecordModalProps {
  record: GeneralDiaryRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onVerifyAndLock?: (record: GeneralDiaryRecord) => void;
  canVerify?: boolean;
  autoPrint?: boolean;
}

export function GDRecordModal({
  record,
  isOpen,
  onClose,
  onVerifyAndLock,
  canVerify = false,
  autoPrint = false,
}: GDRecordModalProps) {
  const printRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [form, setForm] = React.useState({
    subject: "",
    narrative: "",
    typeDisplay: "",
    typeDisplayHi: "",
    category: "",
    officerName: "",
    entryDateTime: "",
    caseType: "",
    actsAndSections: "",
    majorAct: "",
  });
  const { isHindi } = useLanguage();
  const { currentUser } = useAuth();
  const isDevAdmin =
    currentUser?.id === "cms_developer_admin" || currentUser?.role === "SUPER_ADMIN";
  const canEditThisEntry = canEditGdRecord(currentUser, record);

  useEscapeKey(isOpen, onClose);

  const handlePrint = React.useCallback(() => {
    if (!record) return;
    printA4Element("printable-gd-record", `GD_${record.gdNumber || "Record"}`);
  }, [record]);

  const handleDownload = React.useCallback(async () => {
    if (!record || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadA4ElementAsPdf(
        "printable-gd-record",
        `GD_${record.gdNumber || "Record"}`
      );
    } catch (e) {
      console.error("PDF download failed:", e);
    } finally {
      setIsDownloading(false);
    }
  }, [record, isDownloading]);

  const startEdit = React.useCallback(() => {
    if (!record) return;
    setForm({
      subject: record.subject || "",
      narrative: record.narrative || "",
      typeDisplay: record.typeDisplay || "",
      typeDisplayHi: record.typeDisplayHi || "",
      category: String(record.category || ""),
      officerName: record.actualAuthor?.name || "",
      entryDateTime: toLocalDateTimeInput(record.activityDateTime, record._sortEntryMs),
      caseType: record.caseType || record.relatedRecords?.caseType || "",
      actsAndSections: record.actsAndSections || record.relatedRecords?.actsAndSections || "",
      majorAct: record.majorAct || record.relatedRecords?.majorAct || "",
    });
    setEditing(true);
  }, [record]);

  const handleSaveEdit = React.useCallback(async () => {
    if (!record || saving) return;
    setSaving(true);
    try {
      const hasCriminalData = Boolean(
        record.typeCode === "CRIMINAL_CASE" ||
        record.typeDisplay?.toLowerCase().includes("criminal case") ||
        form.typeDisplay.toLowerCase().includes("criminal case") ||
        record.caseType ||
        record.actsAndSections ||
        record.majorAct ||
        record.relatedRecords?.caseType ||
        record.relatedRecords?.actsAndSections ||
        record.relatedRecords?.majorAct ||
        form.caseType.trim() ||
        form.actsAndSections.trim() ||
        form.majorAct.trim()
      );
      const payload: Record<string, unknown> = {
        id: record.id,
        subject: form.subject,
        narrative: form.narrative,
        typeDisplay: form.typeDisplay,
        typeDisplayHi: form.typeDisplayHi,
        category: form.category,
        officerName: form.officerName,
        entryDateTime: form.entryDateTime,
      };
      if (hasCriminalData) {
        payload.caseType = form.caseType;
        payload.actsAndSections = form.actsAndSections;
        payload.majorAct = form.majorAct;
      }
      const response = await fetch("/api/general-diary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Save failed.");
      setEditing(false);
      onClose();
      window.location.reload();
    } catch (error) {
      alert(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }, [record, saving, form, onClose]);

  React.useEffect(() => {
    if (isOpen && autoPrint && record) {
      const timer = setTimeout(() => {
        handlePrint();
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [isOpen, autoPrint, record, handlePrint]);

  if (!isOpen || !record) return null;

  const isLocked = record.isLocked;
  const isSuggested = record.status === "SUGGESTED";
  const isDraft = record.status === "DRAFT";

  // Format short GD Rapat number (e.g. "01", "02", "03") from sequencePerDay or gdNumber suffix
  const displayGdNumber = React.useMemo(() => {
    if (record.sequencePerDay) {
      return String(record.sequencePerDay).padStart(2, "0");
    }
    const match = (record.gdNumber || "").match(/-(\d+)$/);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      return !isNaN(num) ? String(num).padStart(2, "0") : match[1];
    }
    return record.gdNumber || "";
  }, [record.sequencePerDay, record.gdNumber]);

  // Extract separate date and time for activity
  const activityDateDisplay = React.useMemo(() => {
    return formatDate(record.activityDateTime);
  }, [record.activityDateTime]);

  const activityTimeDisplay = React.useMemo(() => {
    const full = formatDateTime(record.activityDateTime);
    // formatDateTime returns "DD/MM/YYYY HH:mm AM/PM"
    const parts = full.split(" ");
    if (parts.length >= 2) {
      return parts.slice(1).join(" ");
    }
    return full;
  }, [record.activityDateTime]);

  return (
    <>
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto animate-in fade-in-50"
      role="dialog"
      aria-modal="true"
      aria-label={record.gdNumber || "Roznamcha Record"}
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl bg-white rounded-lg shadow-xl border border-slate-300 overflow-hidden flex flex-col my-auto max-h-[94vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Control Bar */}
        <div className="no-print flex items-center justify-between gap-2 px-5 py-3 max-[399px]:flex-col max-[399px]:items-stretch max-[399px]:gap-2 max-[399px]:px-3 bg-[#0b192c] text-white border-b border-slate-700">
          <div className="flex items-center gap-2.5">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm leading-tight text-white">
                  {isLocked ? `GD No. ${displayGdNumber || "Record"}` : (record.gdNumber || "Record")}
                </h3>
                {isSuggested && (
                  <span className="hidden sm:inline-block text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded font-mono font-bold">
                    SUGGESTION
                  </span>
                )}
                {isDraft && (
                  <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-mono font-bold">
                    DRAFT
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-300">
                {record.policeStation}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-amber-300" />
              <span>Print</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={isDownloading}
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              title="Download PDF document"
            >
              {isDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-300" />
              ) : (
                <FileDown className="w-3.5 h-3.5 text-emerald-300" />
              )}
              <span>{isDownloading ? "Downloading..." : "Download"}</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-white hover:text-white hover:bg-white/10 rounded-md transition-colors cursor-pointer"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Document Area */}
        <div className="overflow-y-auto p-4 sm:p-6 max-[399px]:p-2 bg-slate-100">
          <div
            id="printable-gd-record"
            ref={printRef}
            className="cms-paper-sheet w-full max-w-[800px] mx-auto bg-white border border-slate-400 p-8 sm:p-10 max-[399px]:p-3 max-[399px]:space-y-3 max-[399px]:min-h-0 text-slate-950 space-y-5 font-serif shadow-sm relative my-3 min-h-[750px] h-auto"
            style={{ lineHeight: "1.6" }}
          >
            {/* Haryana Police Official Header */}
            <div className="text-center pb-2 border-b-2 border-slate-900">
              <h1 className="text-sm sm:text-base font-bold uppercase tracking-wide text-slate-950">
                {isHindi ? "रोजनामचा रजिस्टर नंबर II" : "General Diary Register No. II"}
              </h1>
              <p className="text-xs sm:text-sm font-semibold uppercase text-slate-800 tracking-wider mt-0.5">
                {record.policeStation}, {isHindi ? `जिला ${record.district}` : `District ${record.district}`}
              </p>
            </div>

            {/* GD Number & Timestamp Bar - 2x2 on Mobile, 3 Columns on Desktop */}
            <div className="border border-slate-400 p-3 bg-white grid grid-cols-2 sm:grid-cols-3 max-[399px]:grid-cols-1 max-[399px]:gap-2 text-xs sm:text-sm font-sans">
              {/* Column 1: GD Number */}
              <div className="flex flex-col items-start justify-start">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <span className="font-bold text-slate-900 shrink-0">
                    {isHindi ? "रपट नंबर:" : "GD Number:"}
                  </span>
                  <span className="font-mono font-bold text-slate-950 border border-slate-400 px-2 sm:px-2.5 py-0.5 bg-slate-50 text-xs sm:text-sm">
                    {displayGdNumber}
                  </span>
                </div>
              </div>

              {/* Column 2: Date */}
              <div className="flex flex-col items-start sm:items-center justify-start">
                <div className="flex flex-wrap items-center justify-start sm:justify-center gap-1.5 sm:gap-2">
                  <span className="font-bold text-slate-800 shrink-0">
                    {isHindi ? "दिनांक:" : "Date:"}
                  </span>
                  <span className="font-mono text-slate-950 font-semibold bg-slate-50 border border-slate-300 px-2 sm:px-2.5 py-0.5 text-xs sm:text-sm">
                    {activityDateDisplay}
                  </span>
                  {(() => {
                    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(activityDateDisplay || "");
                    if (!m) return null;
                    const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
                    if (Number.isNaN(d.getTime())) return null;
                    const dayName = d.toLocaleDateString("en-US", { weekday: "long" });
                    return (
                      <span className="hidden sm:inline text-xs sm:text-sm font-semibold text-blue-900">
                        ({dayName})
                      </span>
                    );
                  })()}
                </div>
              </div>

              {/* Column 3: Time */}
              <div className="flex flex-col items-start sm:items-end justify-start">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-slate-800">
                    {isHindi ? "समय:" : "Time:"}
                  </span>
                  <span className="font-mono text-slate-950 font-semibold bg-slate-50 border border-slate-300 px-2 sm:px-2.5 py-0.5 text-xs sm:text-sm">
                    {activityTimeDisplay}
                  </span>
                </div>
                <div className="text-slate-500 text-[10px] mt-0.5">
                  <span>{isHindi ? "सर्वर: " : "Server: "}</span>
                  <span className="font-mono">
                    {formatDateTime(record.officialCreationTimestamp)}
                  </span>
                </div>
              </div>

              {/* Mobile-only 4th cell (Row 2 Right, below Date & right of Time): Day */}
              {(() => {
                const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(activityDateDisplay || "");
                if (!m) return null;
                const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
                if (Number.isNaN(d.getTime())) return null;
                const dayName = d.toLocaleDateString("en-US", { weekday: "long" });
                return (
                  <div className="flex sm:hidden flex-col items-start justify-start">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-800">
                        {isHindi ? "दिन:" : "Day:"}
                      </span>
                      <span className="font-semibold text-blue-900 bg-slate-50 border border-slate-300 px-2 py-0.5 text-xs">
                        {dayName}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Officer Details - Single Row Bar */}
            <div className="border border-slate-400 p-3 bg-white text-xs sm:text-sm font-sans">
              <div className="flex flex-row items-center gap-6 max-[399px]:flex-col max-[399px]:items-start max-[399px]:gap-2">
                <div className="flex items-center gap-1.5 shrink-0 min-w-[150px] max-[399px]:min-w-0">
                  <User className="w-3.5 h-3.5 text-slate-700" />
                  <span className="font-bold text-slate-800 uppercase tracking-wide text-xs">
                    {isHindi ? "इंद्राज अधिकारी:" : "Entry For Officer:"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-900">
                  <div>
                    <span className="font-semibold text-slate-700">{isHindi ? "पद: " : "Rank: "}</span>
                    <span className="text-slate-950 font-medium">{record.entryForOfficer.rank}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">{isHindi ? "नाम: " : "Name: "}</span>
                    <span className="font-bold text-slate-950">{record.entryForOfficer.name}</span>
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">{isHindi ? "बेल्ट/UPC: " : "Belt/UPC: "}</span>
                    <span className="font-mono text-slate-950 font-semibold">
                      {record.entryForOfficer.beltNumber || record.entryForOfficer.pno}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Classification & Subject */}
            <div className="border border-slate-400 p-3 bg-white space-y-2 text-xs sm:text-sm font-sans">
              <div className="flex flex-row items-center gap-2 max-[399px]:flex-col max-[399px]:items-start max-[399px]:gap-0.5">
                <span className="font-bold text-slate-800 min-w-[150px] shrink-0 max-[399px]:min-w-0">
                  {isHindi ? "इंद्राज का प्रकार:" : "Entry Type:"}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-950">
                    {isHindi ? record.typeDisplayHi : record.typeDisplay}
                  </span>
                </div>
              </div>

              <div className="flex flex-row items-start gap-2 max-[399px]:flex-col max-[399px]:gap-0.5 pt-2 border-t border-slate-300">
                <span className="font-bold text-slate-800 min-w-[150px] shrink-0 max-[399px]:min-w-0 uppercase tracking-wide">
                  {isHindi ? "विषय:" : "Subject:"}
                </span>
                <span className="font-bold text-slate-950 flex-1 min-w-0 leading-snug break-words [overflow-wrap:anywhere]">
                  {record.subject}
                </span>
              </div>
            </div>

            {/* Criminal Case Details Strip (Case Type & Acts & Sections) */}
            {(record.caseType || record.actsAndSections || record.relatedRecords?.caseType || record.relatedRecords?.actsAndSections) && (
              <div className="border-2 border-red-300 p-3 bg-red-50/50 space-y-2 text-xs font-sans rounded-md">
                <div className="flex items-center justify-between border-b border-red-200 pb-1.5">
                  <h5 className="font-bold text-red-950 uppercase text-[11px] flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-red-600" />
                    <span>
                      {isHindi ? "आपराधिक मामला विवरण:" : "Criminal Case & FIR Specification:"}
                    </span>
                  </h5>
                  <span className="text-[10px] bg-red-700 text-white font-bold px-2 py-0.5 rounded border border-red-800">
                    BNSS Sec 173 / BNS
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 pt-0.5">
                  <div className="p-2 bg-white rounded border border-red-200">
                    <span className="text-[#1e293b] block text-[10px] font-bold uppercase">
                      {isHindi ? "1. केस प्रकार:" : "1. Case Type:"}
                    </span>
                    <strong className="text-[#450a0a] text-xs tracking-wide">
                      {record.caseType || record.relatedRecords?.caseType || "ADULT"}
                    </strong>
                  </div>
                  <div className="p-2 bg-white rounded border border-red-200">
                    <span className="text-[#1e293b] block text-[10px] font-bold uppercase">
                      {isHindi ? "2. अधिनियम व धाराएं:" : "2. Acts & Sections:"}
                    </span>
                    <strong className="text-slate-900 font-mono text-xs">
                      {record.actsAndSections || record.relatedRecords?.actsAndSections || "Not Specified"}
                    </strong>
                    {record.majorAct && (
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        {isHindi ? `मुख्य अधिनियम: ${record.majorAct}` : `Major Act: ${record.majorAct}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Related Records Cross-Reference Strip */}
            {record.relatedRecords && Object.values(record.relatedRecords).some(Boolean) && (
              <div className="border border-slate-400 p-3 bg-white space-y-1.5 text-xs font-sans">
                <h5 className="font-bold text-slate-800 uppercase text-[11px] flex items-center gap-1.5 border-b border-slate-300 pb-1">
                  <Layers className="w-3.5 h-3.5 text-slate-700" />
                  <span>
                    {isHindi ? "संबंधित रिकॉर्ड्स व क्रॉस संदर्भ:" : "Linked Records & Cross References:"}
                  </span>
                </h5>
                <div className="grid grid-cols-4 max-[399px]:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                  {record.relatedRecords.complaintNumber && (
                    <div className="p-1.5 border border-slate-300">
                      <span className="text-slate-600 block text-[9px] font-sans">
                        {isHindi ? "शिकायत सं:" : "Complaint No:"}
                      </span>
                      <strong className="text-slate-950">{record.relatedRecords.complaintNumber}</strong>
                    </div>
                  )}
                  {record.relatedRecords.firNumber && (
                    <div className="p-1.5 border border-slate-300">
                      <span className="text-slate-600 block text-[9px] font-sans">
                        {isHindi ? "FIR सं:" : "FIR No:"}
                      </span>
                      <strong className="text-slate-950">{record.relatedRecords.firNumber}</strong>
                    </div>
                  )}
                  {record.relatedRecords.vehicleNumber && (
                    <div className="p-1.5 border border-slate-300">
                      <span className="text-slate-600 block text-[9px] font-sans">
                        {isHindi ? "वाहन सं:" : "Vehicle No:"}
                      </span>
                      <strong className="text-slate-950">{record.relatedRecords.vehicleNumber}</strong>
                    </div>
                  )}
                  {record.relatedRecords.personName && (
                    <div className="p-1.5 border border-slate-300">
                      <span className="text-slate-600 block text-[9px] font-sans">
                        {isHindi ? "व्यक्ति / अभियुक्त:" : "Person / Accused:"}
                      </span>
                      <strong className="text-slate-950">{record.relatedRecords.personName}</strong>
                    </div>
                  )}
                  {record.relatedRecords.destinationLocation && (
                    <div className="p-1.5 border border-slate-300 col-span-2">
                      <span className="text-slate-600 block text-[9px] font-sans">
                        {isHindi ? "गंतव्य / स्थान:" : "Destination / Location:"}
                      </span>
                      <strong className="text-slate-950">{record.relatedRecords.destinationLocation}</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Official Narrative / विवरण */}
            <div className="space-y-1.5 font-sans">
              <h4 className="font-bold text-slate-900 text-xs sm:text-sm uppercase tracking-wide border-b border-slate-400 pb-1">
                {isHindi ? "विवरण:" : "Brief:"}
              </h4>
              <div className="border border-slate-400 p-4 bg-white text-xs sm:text-sm text-slate-950 leading-relaxed font-sans whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
                {cleanGdNarrative(record.narrative)}
              </div>
            </div>

            {/* Attached Documents */}
            {(() => {
              const docs =
                (record.attachments && record.attachments.length > 0)
                  ? record.attachments
                  : record.relatedRecords?.attachments || [];
              if (docs.length === 0) return null;

              return (
                <div className="space-y-1.5 font-sans">
                  <h4 className="font-bold text-slate-900 text-xs uppercase tracking-wide border-b border-slate-400 pb-1 flex items-center gap-1.5">
                    <Paperclip className="w-3.5 h-3.5 text-slate-700" />
                    <span>
                      {isHindi ? `संलग्न दस्तावेज (${docs.length}):` : `Uploaded Documents (${docs.length}):`}
                    </span>
                  </h4>
                  <div className="grid grid-cols-2 gap-2">
                    {docs.map((doc, idx) => (
                      <div
                        key={doc.id || idx}
                        className="border border-slate-300 p-2.5 flex items-center justify-between text-xs"
                      >
                        <div className="truncate mr-2">
                          <p className="font-semibold text-slate-900 truncate" title={doc.name}>
                            {doc.name}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {(doc.size / 1024).toFixed(1)} KB
                          </p>
                        </div>
                        {doc.dataUrl && (
                          <a
                            href={doc.dataUrl}
                            download={doc.name}
                            className="no-print text-[11px] font-bold text-blue-700 hover:underline shrink-0"
                          >
                            {isHindi ? "डाउनलोड" : "Download"}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Signatures & Seal Footer */}
            <div className="pt-4 flex flex-row items-end justify-between text-xs font-sans max-[399px]:flex-col max-[399px]:items-start max-[399px]:gap-2">
              <div className="text-center w-36 max-[399px]:w-28">
                <div className="h-12 border border-dashed border-slate-400 flex items-center justify-center text-[10px] text-slate-500">
                  {isHindi ? "थाना मोहर" : "Station Seal"}
                </div>
              </div>

              <div className="text-right space-y-0.5">
                <p className="text-slate-400 max-[399px]:hidden">______________________________________</p>
                <p className="font-bold text-slate-950">
                  {record.policeStation}
                </p>
                <p className="text-slate-700 font-mono text-[11px]">
                  {isHindi ? "दिनांक:" : "Date:"} {activityDateDisplay}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="no-print p-3 bg-slate-100 border-t border-slate-300 flex flex-wrap items-center justify-end sm:justify-between gap-2">
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-600">
            <History className="w-3.5 h-3.5 text-slate-500" />
            <span>Audit Trail: {record.auditTrail.length} step(s)</span>
          </div>
          <div className="flex items-center gap-2">
            {!isLocked && onVerifyAndLock && canVerify && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => onVerifyAndLock(record)}
                className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold gap-1.5 cursor-pointer shadow-xs"
              >
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>Verify &amp; Lock GD Now</span>
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs cursor-pointer"
            >
              Close
            </Button>
            {canEditThisEntry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={startEdit}
                className="text-xs font-bold text-amber-800 border-amber-300 bg-white hover:bg-amber-50 cursor-pointer"
              >
                Edit fields
              </Button>
            )}
            {isDevAdmin && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  if (!window.confirm(`Delete GD ${record.gdNumber}? A 24-hour backup will be kept.`)) return;
                  const response = await fetch(
                    `/api/dev-admin/row?table=GDRecord&id=${encodeURIComponent(record.id)}`,
                    { method: "DELETE" }
                  );
                  if (!response.ok) {
                    const data = await response.json().catch(() => ({}));
                    alert(data?.error || "Delete failed.");
                    return;
                  }
                  onClose();
                  window.location.reload();
                }}
                className="text-xs font-bold text-rose-700 border-rose-300 bg-white hover:bg-rose-50 cursor-pointer gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete (Developer)
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
    {editing && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit General Diary entry"
        className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-900/80 backdrop-blur-xs overflow-y-auto"
      >
        <div className="bg-white rounded-lg shadow-xl border border-slate-300 w-full max-w-2xl p-4 sm:p-5 space-y-3 max-h-[92vh] overflow-y-auto">
          <h2 className="text-sm font-bold text-slate-900">
            Edit GD {record.gdNumber}
          </h2>
          <label className="block text-xs font-semibold text-slate-600">
            Subject
            <input
              aria-label="GD subject"
              value={form.subject}
              onChange={(e) => setForm((prev) => ({ ...prev, subject: e.target.value }))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Narrative / details
            <textarea
              aria-label="GD narrative"
              rows={5}
              value={form.narrative}
              onChange={(e) => setForm((prev) => ({ ...prev, narrative: e.target.value }))}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold text-slate-600">
              Type (English)
              <input
                aria-label="GD type"
                value={form.typeDisplay}
                onChange={(e) => setForm((prev) => ({ ...prev, typeDisplay: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Type (Hindi)
              <input
                aria-label="GD type Hindi"
                value={form.typeDisplayHi}
                onChange={(e) => setForm((prev) => ({ ...prev, typeDisplayHi: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Category
              <input
                aria-label="GD category"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600">
              Officer
              <input
                aria-label="GD officer"
                value={form.officerName}
                onChange={(e) => setForm((prev) => ({ ...prev, officerName: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-600 sm:col-span-2">
              Activity date &amp; time
              <input
                aria-label="GD activity date and time"
                type="datetime-local"
                value={form.entryDateTime}
                onChange={(e) => setForm((prev) => ({ ...prev, entryDateTime: e.target.value }))}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </label>
          </div>
          {(record.typeCode === "CRIMINAL_CASE" ||
            record.typeDisplay?.toLowerCase().includes("criminal case") ||
            form.typeDisplay.toLowerCase().includes("criminal case") ||
            record.caseType ||
            record.actsAndSections ||
            record.majorAct ||
            record.relatedRecords?.caseType ||
            record.relatedRecords?.actsAndSections ||
            record.relatedRecords?.majorAct) && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50/40 space-y-2.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-800">
                Criminal Case &amp; FIR Specification
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-slate-700">
                  1. Case Type
                  <select
                    aria-label="GD case type"
                    value={form.caseType}
                    onChange={(e) => setForm((prev) => ({ ...prev, caseType: e.target.value }))}
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Select Case Type --</option>
                    <option value="ADULT">ADULT</option>
                    <option value="JUVENILE & ADULT">JUVENILE &amp; ADULT</option>
                    <option value="ONLY JUVENILE">ONLY JUVENILE</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-slate-700">
                  Major Act
                  <input
                    aria-label="GD major act"
                    value={form.majorAct}
                    onChange={(e) => setForm((prev) => ({ ...prev, majorAct: e.target.value }))}
                    placeholder="e.g. Bharatiya Nyaya Sanhita, 2023 (BNS)"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 sm:col-span-2">
                  2. Acts &amp; Sections
                  <input
                    aria-label="GD acts and sections"
                    value={form.actsAndSections}
                    onChange={(e) => setForm((prev) => ({ ...prev, actsAndSections: e.target.value }))}
                    placeholder="e.g. Bharatiya Nyaya Sanhita, 2023 (BNS): 305(a)"
                    className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  />
                </label>
              </div>
            </div>
          )}
          <p className="text-[11px] text-slate-500">
            GD number is re-sequenced automatically if the activity date/time changes. The edit is
            recorded in the audit trail{isDevAdmin ? "; a 24-hour backup is also kept" : ""}.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={handleSaveEdit} disabled={saving} className="text-xs">
              {saving ? "Saving…" : "Save changes"}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)} className="text-xs">
              Cancel
            </Button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
