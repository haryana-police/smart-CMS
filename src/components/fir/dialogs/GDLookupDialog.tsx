"use client";

import React, { useState, useEffect } from "react";
import { X, Search, Check, FileText } from "lucide-react";
import { MOCK_GD_ENTRIES } from "@/lib/mockData";
import { GeneralDiaryService } from "@/services/generalDiaryService";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { getTodayIsoIST, toIsoDateString, formatDate, parseTimeTo24Hour, parseGdActivityDateTime } from "@/lib/utils";

export interface GDLookupResult {
  diaryNumber: string;
  gdNumber: string;
  shortDiaryNumber?: string;
  entryDate: string;
  gdDate: string;
  entryTime: string;
  gdTime: string;
  subject?: string;
  brief?: string;
  entryType?: string;
  officer?: string;
  caseType?: string;
  actsAndSections?: string;
  actsAndSectionsList?: any[];
  majorAct?: string;
  complaintNumber?: string;
}

export interface GDLookupDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectRecord?: (record: GDLookupResult) => void;
  onSelectEntry?: (entry: GDLookupResult) => void;
  initialQuery?: string;
  filterMode?: "criminal" | "arrest" | "preventive";
  /** Show the daily sequence (e.g. 002) instead of the full GD number (GD-2026-12-22-002). */
  useShortDiaryNumber?: boolean;
}

export const getShortDiaryNumber = (rec: any): string => {
  const sequence = Number(rec?.sequencePerDay);
  if (Number.isFinite(sequence) && sequence > 0) {
    return String(sequence).padStart(3, "0");
  }
  const num = String(rec?.gdNumber ?? rec?.diaryNumber ?? "").trim();
  const match = num.match(/-(\d+)$/);
  if (match) return match[1].padStart(3, "0");
  return num;
};

export const isFinalizedSavedGd = (rec: any): boolean => {
  if (!rec) return false;
  if (typeof rec === "string") {
    const num = rec.trim().toUpperCase();
    if (
      num.startsWith("GD-DRAFT") ||
      num.startsWith("GD-SUGG") ||
      num.includes("DRAFT") ||
      num.includes("SUGG") ||
      num === "-" ||
      num === ""
    ) {
      return false;
    }
    return true;
  }
  if (rec.isDraft) return false;
  const status = String(rec.status || "").trim().toUpperCase();
  if (status === "DRAFT" || status === "SUGGESTED") return false;
  const num = String(rec.gdNumber || rec.diaryNumber || "").trim().toUpperCase();
  if (
    num.startsWith("GD-DRAFT") ||
    num.startsWith("GD-SUGG") ||
    num.includes("DRAFT") ||
    num.includes("SUGG") ||
    num === "-" ||
    num === ""
  ) {
    return false;
  }
  return true;
};

export const isCriminalCaseGd = (rec: any): boolean => {
  if (!rec) return false;
  const typeCode = String(rec.typeCode || rec.entryType || "").trim().toUpperCase();
  if (typeCode === "CRIMINAL_CASE" || typeCode === "CRIME_INCIDENT") return true;

  const typeDisplay = String(rec.typeDisplay || rec.entryTypeDisplay || "").trim().toLowerCase();
  if (
    typeDisplay.includes("criminal") ||
    typeDisplay.includes("आपराधिक") ||
    typeDisplay.includes("rukka") ||
    typeDisplay.includes("crime")
  ) {
    return true;
  }

  const subject = String(rec.subject || "").trim().toLowerCase();
  if (
    subject.includes("criminal case") ||
    subject.includes("आपराधिक मामला") ||
    subject.includes("rukka") ||
    subject.includes("fir दर्ज")
  ) {
    return true;
  }

  if (Boolean(rec.actsAndSections) || Boolean(rec.caseType)) {
    return true;
  }

  return false;
};

export const isArrestSurrenderGd = (rec: any): boolean => {
  if (!rec) return false;
  const typeCode = String(rec.typeCode || rec.entryType || "").trim().toUpperCase();
  if (
    typeCode === "ARREST_RE_ARREST_SURRENDER" ||
    typeCode === "ARREST_ACCUSED" ||
    typeCode === "ARREST/RE-ARREST/SURRENDER" ||
    typeCode.includes("ARREST/RE-ARREST/SURRENDER") ||
    typeCode.includes("ARREST/REARREST")
  ) return true;

  const typeDisplay = String(rec.typeDisplay || rec.entryTypeDisplay || "").trim().toLowerCase();
  if (
    typeDisplay === "arrest/re-arrest/surrender" ||
    typeDisplay.includes("arrest/re-arrest/surrender") ||
    typeDisplay.includes("arrest / re-arrest / surrender")
  ) {
    return true;
  }

  return false;
};

export const isPreventiveActionGd = (rec: any): boolean => {
  if (!rec) return false;
  const typeCode = String(rec.typeCode || rec.entryType || "").trim().toUpperCase();
  const typeDisplay = String(rec.typeDisplay || rec.entryTypeDisplay || "").trim().toLowerCase();
  return (
    typeCode === "PREVENTIVE_ACTION" ||
    typeCode === "ARREST_IN_PREVENTIVE_ACTION" ||
    typeDisplay === "preventive action" ||
    typeDisplay === "arrest in preventive action"
  );
};

export const GDLookupDialog: React.FC<GDLookupDialogProps> = ({
  isOpen,
  onClose,
  onSelectRecord,
  onSelectEntry,
  initialQuery = "",
  filterMode = "criminal",
  useShortDiaryNumber = false,
}) => {
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [selectedGdId, setSelectedGdId] = useState<string | null>(null);
  const [allEntries, setAllEntries] = useState<any[]>([]);
  const [prevOpen, setPrevOpen] = useState(isOpen);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

  if (isOpen !== prevOpen || initialQuery !== prevInitialQuery) {
    setPrevOpen(isOpen);
    setPrevInitialQuery(initialQuery);
    if (isOpen) {
      setSearchQuery(initialQuery || "");
      setSelectedGdId(null);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    const typeFilter =
      filterMode === "arrest"
        ? isArrestSurrenderGd
        : filterMode === "preventive"
        ? isPreventiveActionGd
        : isCriminalCaseGd;
    GeneralDiaryService.getEntries()
      .then((liveGd) => {
        if (!alive) return;
        const mappedLive = liveGd
          .filter(isFinalizedSavedGd)
          .filter(typeFilter)
          .map((e) => {
            const parsed = parseGdActivityDateTime(e.activityDateTime);
            return {
              id: e.id,
              gdNumber: e.gdNumber,
              sequencePerDay: (e as any).sequencePerDay,
              entryDate: parsed.dateIso,
              entryTime: parsed.time24,
              subject: e.subject,
              narrative: e.narrative,
              entryType: e.typeCode,
              entryTypeDisplay: e.typeDisplay || e.typeCode,
              loggedByOfficer: e.entryForOfficer?.name || e.actualAuthor?.name || "",
              caseType: e.caseType || e.relatedRecords?.caseType,
              actsAndSections: e.actsAndSections || e.relatedRecords?.actsAndSections,
              actsAndSectionsList: e.actsAndSectionsList || e.relatedRecords?.actsAndSectionsList,
              majorAct: e.majorAct || e.relatedRecords?.majorAct,
              complaintNumber: e.relatedRecords?.complaintNumber,
              status: (e as any).status,
              isDraft: (e as any).isDraft,
            };
          });

        // Merge live entries and mock entries, ensuring unique gdNumbers (only finalized saved matching records)
        const seen = new Set<string>();
        const combined: any[] = [];
        const finalizedMocks = MOCK_GD_ENTRIES.filter(isFinalizedSavedGd).filter(typeFilter);
        for (const item of [...mappedLive, ...finalizedMocks]) {
          if (!seen.has(item.gdNumber)) {
            seen.add(item.gdNumber);
            combined.push(item);
          }
        }
        setAllEntries(combined);
      })
      .catch(() => {
        if (alive) setAllEntries(MOCK_GD_ENTRIES.filter(isFinalizedSavedGd).filter(typeFilter));
      });

    return () => {
      alive = false;
    };
  }, [isOpen, initialQuery, filterMode]);

  useEscapeKey(isOpen, onClose);

  // Lock background page scrolling while the lookup dialog is open.
  useEffect(() => {
    if (!isOpen) return;
    const body = document.body;
    const html = document.documentElement;
    const prevBodyOverflow = body.style.overflow;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyPaddingRight = body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - html.clientWidth;
    body.style.overflow = "hidden";
    html.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${scrollbarWidth}px`;
    }
    return () => {
      body.style.overflow = prevBodyOverflow;
      html.style.overflow = prevHtmlOverflow;
      body.style.paddingRight = prevBodyPaddingRight;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Filter records based on normalized IST dates & search criteria
  const fromIsoFilter = dateFrom ? toIsoDateString(dateFrom) : "";
  const toIsoFilter = dateTo ? toIsoDateString(dateTo) : "";

  const normalizedSearchQuery = searchQuery.trim().toLowerCase();

  const filteredRecords = allEntries.filter((gd) => {
    if (!isFinalizedSavedGd(gd)) return false;
    if (!(filterMode === "arrest" ? isArrestSurrenderGd(gd) : filterMode === "preventive" ? isPreventiveActionGd(gd) : isCriminalCaseGd(gd))) return false;
    if (normalizedSearchQuery) {
      const gdNum = String(gd.gdNumber || "").toLowerCase();
      const shortNum = getShortDiaryNumber(gd).toLowerCase();
      const officerName = String(gd.loggedByOfficer || "").toLowerCase();
      const subject = String(gd.subject || "").toLowerCase();
      const narrative = String(gd.narrative || "").toLowerCase();
      const matchesSearch =
        gdNum.includes(normalizedSearchQuery) ||
        shortNum.includes(normalizedSearchQuery) ||
        officerName.includes(normalizedSearchQuery) ||
        subject.includes(normalizedSearchQuery) ||
        narrative.includes(normalizedSearchQuery);
      if (!matchesSearch) {
        return false;
      }
    }
    if (fromIsoFilter || toIsoFilter) {
      const entryIso = gd.entryDate ? toIsoDateString(gd.entryDate) : "";
      if (!entryIso) return false;
      if (fromIsoFilter && entryIso < fromIsoFilter) return false;
      if (toIsoFilter && entryIso > toIsoFilter) return false;
    }
    return true;
  });

  const hasDateFilter = Boolean(dateFrom || dateTo);
  const handleClearDates = () => {
    setDateFrom("");
    setDateTo("");
  };

  const handleApplySelection = () => {
    if (!selectedGdId) {
      alert("Please select a General Diary record from the table.");
      return;
    }
    const found = allEntries.find((g) => g.id === selectedGdId);
    if (found) {
      const normalizedDate = toIsoDateString(found.entryDate) || found.entryDate || "";
      const normalizedTime = parseTimeTo24Hour(found.entryTime) || found.entryTime || "";
      const result: GDLookupResult = {
        diaryNumber: found.gdNumber,
        gdNumber: found.gdNumber,
        shortDiaryNumber: getShortDiaryNumber(found),
        entryDate: normalizedDate,
        gdDate: normalizedDate,
        entryTime: normalizedTime,
        gdTime: normalizedTime,
        subject: found.subject,
        brief: found.narrative,
        entryType: found.entryTypeDisplay || found.entryType,
        officer: found.loggedByOfficer,
        caseType: found.caseType,
        actsAndSections: found.actsAndSections,
        actsAndSectionsList: found.actsAndSectionsList,
        majorAct: found.majorAct,
        complaintNumber: found.complaintNumber,
      };
      if (onSelectRecord) onSelectRecord(result);
      if (onSelectEntry) onSelectEntry(result);
      onClose();
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto overscroll-contain animate-in fade-in-50">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden text-slate-800">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#0b192c] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-200">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-tight">
                {filterMode === "arrest"
                  ? "General Diary Lookup — Arrest/Re-Arrest/Surrender"
                  : filterMode === "preventive"
                  ? "General Diary Lookup — Preventive Action"
                  : "General Diary (GD / SD / DD) Lookup"}
              </h2>

            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Filter Form — compact single row */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 text-xs">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="w-full sm:w-[300px] shrink-0">
              <label htmlFor="gd-lookup-search" className="font-bold text-slate-700 block mb-1">
                Search
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="gd-lookup-search"
                  type="text"
                  placeholder="GD No. / Officer / Keyword..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-8 pl-8 pr-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[#0b192c]"
                />
              </div>
            </div>

            <div className="shrink-0">
              <label className="font-bold text-slate-700 block mb-1 whitespace-nowrap">
                Date Range (From - To)
              </label>
              <div className="flex items-center gap-1.5">
                <div className="w-[128px]">
                  <DatePickerDDMMYYYY
                    value={dateFrom}
                    max={getTodayIsoIST()}
                    onChange={(e) => setDateFrom(e.target.value)}
                    placeholder="From"
                    size="sm"
                    title="From date (DD/MM/YYYY)"
                  />
                </div>
                <div className="w-[128px]">
                  <DatePickerDDMMYYYY
                    value={dateTo}
                    max={getTodayIsoIST()}
                    onChange={(e) => setDateTo(e.target.value)}
                    placeholder="To"
                    size="sm"
                    title="To date (DD/MM/YYYY)"
                  />
                </div>
                {hasDateFilter && (
                  <button
                    type="button"
                    onClick={handleClearDates}
                    title="Clear selected dates"
                    aria-label="Clear date range"
                    className="h-8 shrink-0 inline-flex items-center gap-1 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Results Table */}
        <div className="p-4 flex-1 overflow-y-auto overscroll-contain">
          {filteredRecords.length > 0 ? (
            <div className="border border-slate-200 rounded-lg overflow-x-auto shadow-2xs">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-2.5 w-12 text-center">Select</th>
                    <th className="p-2.5 w-32">Diary Number</th>
                    <th className="p-2.5 w-28">Type</th>
                    <th className="p-2.5 w-32">Date &amp; Time</th>
                    <th className="p-2.5 w-32">Officer</th>
                    <th className="p-2.5 w-44">Subject</th>
                    <th className="p-2.5">Diary Brief</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((rec) => {
                    const isSelected = selectedGdId === rec.id;
                    return (
                      <tr
                        key={rec.id}
                        onClick={() => setSelectedGdId(rec.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-50/80 font-medium" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="p-2.5 text-center">
                          <input
                            type="radio"
                            name="selectedGdRecord"
                            checked={isSelected}
                            onChange={() => setSelectedGdId(rec.id)}
                            className="text-blue-600 focus:ring-blue-500"
                          />
                        </td>
                        <td className="p-2.5 font-mono font-bold text-blue-900">
                          {useShortDiaryNumber ? getShortDiaryNumber(rec) : rec.gdNumber}
                        </td>
                        <td className="p-2.5">
                          <span className="bg-slate-100 px-2 py-0.5 rounded text-[10px] font-semibold text-slate-700">
                            {rec.entryTypeDisplay || rec.entryType}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono text-slate-600">
                          {formatDate(rec.entryDate)} {rec.entryTime}
                        </td>
                        <td className="p-2.5 text-slate-800">{rec.loggedByOfficer}</td>
                        <td className="p-2.5 font-semibold text-slate-900 max-w-[180px] truncate">
                          {rec.subject}
                        </td>
                        <td className="p-2.5 text-slate-500 max-w-[240px] truncate text-[11px]">
                          {rec.narrative}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-8 text-center border border-dashed border-slate-300 rounded-lg text-slate-500">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-semibold text-xs">No General Diary records match your search criteria.</p>
              <p className="text-[11px] text-slate-400 mt-1">Try clearing filters or searching another date range.</p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <Button type="button" variant="outline" size="sm" onClick={onClose} className="text-xs">
            Close
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              disabled={!selectedGdId}
              onClick={handleApplySelection}
              className="bg-[#0b192c] hover:bg-slate-800 text-white text-xs flex items-center gap-1.5 px-4"
            >
              <Check className="w-3.5 h-3.5" />
              Select Record &amp; Fill GD Fields
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
