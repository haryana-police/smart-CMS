"use client";

import React, { useEffect, useState, useMemo } from "react";
import {
  Printer,
  Download,
  X,
  Lock,
  Calendar,
  BookOpen,
  Filter,
  RotateCcw,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { escapeHtml, getTodayIsoIST, getDateDaysAgoIsoIST } from "@/lib/utils";
import { GeneralDiaryService, cleanGdNarrative } from "@/services/generalDiaryService";
import { GeneralDiaryRecord } from "@/types/generalDiary";
import { toDDMMYYYY, parseGDActivityDateTime } from "@/lib/gdDateTime";
import { printHtmlContent, downloadHtmlAsPdf } from "@/utils/printElement";

interface GDPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional initial date filter (yyyy-mm-dd); defaults to empty so all days show */
  initialDate?: string;
}

function formatHeaderDate(iso: string): string {
  try {
    const parts = iso.split("-");
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      const dt = new Date(y, m, d);
      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const dayIdx = dt.getDay();
      return `${toDDMMYYYY(iso)} (${dayNames[dayIdx]})`;
    }
    return toDDMMYYYY(iso);
  } catch {
    return toDDMMYYYY(iso);
  }
}

// Print & Download friendly General Diary Register (All Days, Latest to Oldest, Date Wise Filter)
export function GDPrintModal({ isOpen, onClose, initialDate }: GDPrintModalProps) {
  // Date range filter: empty by default so ALL days are displayed
  const [startDate, setStartDate] = useState<string>(() => getTodayIsoIST());
  const [endDate, setEndDate] = useState<string>(() => getTodayIsoIST());
  const [searchFilter, setSearchFilter] = useState<string>("");
  const [records, setRecords] = useState<GeneralDiaryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [downloading, setDownloading] = useState(false);

  useEscapeKey(isOpen, onClose);

  // Sync initial date only when modal opens and if initialDate is explicitly provided
  useEffect(() => {
    if (isOpen) {
      if (initialDate && initialDate.trim() !== "") {
        setStartDate(initialDate);
        setEndDate(initialDate);
      } else {
        const todayStr = getTodayIsoIST();
        setStartDate(todayStr);
        setEndDate(todayStr);
      }
      setSearchFilter("");
    }
  }, [isOpen, initialDate]);

  // Fetch entries whenever date range changes
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setLoading(true);
    setLoadError(null);

    GeneralDiaryService.getPaginatedEntries(
      {
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        isLocked: true,
      },
      1,
      2000
    )
      .then((res) => {
        if (!alive) return;
        setRecords(res.records || []);
      })
      .catch((err) => {
        if (alive) {
          setRecords([]);
          setLoadError(err?.message || "Failed to load General Diary register entries.");
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [isOpen, startDate, endDate, reloadTick]);

  // Filter records by keyword search if user typed anything
  const filteredRecords = useMemo(() => {
    if (!searchFilter.trim()) return records;
    const q = searchFilter.toLowerCase().trim();
    return records.filter(
      (r) =>
        r.subject.toLowerCase().includes(q) ||
        r.narrative.toLowerCase().includes(q) ||
        r.gdNumber.toLowerCase().includes(q) ||
        r.typeDisplay.toLowerCase().includes(q) ||
        r.entryForOfficer.name.toLowerCase().includes(q)
    );
  }, [records, searchFilter]);

  // Group records by date (YYYY-MM-DD), sorted DESCENDING (latest date at top down to oldest)
  const groupedData = useMemo(() => {
    const groups: Record<string, GeneralDiaryRecord[]> = {};

    filteredRecords.forEach((rec) => {
      const dateISO =
        (rec as any)._sortGdDate ||
        parseGDActivityDateTime(rec.activityDateTime || "").dateISO ||
        "Unknown";

      if (!groups[dateISO]) {
        groups[dateISO] = [];
      }
      groups[dateISO].push(rec);
    });

    // Sort date keys in descending order (latest day at the top)
    const sortedDateKeys = Object.keys(groups).sort((a, b) => b.localeCompare(a));

    // Inside each day, sort entries chronologically by sequencePerDay ascending (1, 2, 3...)
    sortedDateKeys.forEach((key) => {
      groups[key].sort((a, b) => (a.sequencePerDay || 0) - (b.sequencePerDay || 0));
    });

    return { sortedDateKeys, groups };
  }, [filteredRecords]);

  if (!isOpen) return null;

  const generateRegisterHtml = () => {
    const policeStation = records[0]?.policeStation || "PS City Panipat";
    const district = records[0]?.district || "Panipat";
    const dateRangeLabel =
      startDate && endDate
        ? `${toDDMMYYYY(startDate)} to ${toDDMMYYYY(endDate)}`
        : startDate
        ? `From ${toDDMMYYYY(startDate)}`
        : endDate
        ? `Until ${toDDMMYYYY(endDate)}`
        : "Complete Register (All Days)";

    let sectionsHtml = "";

    groupedData.sortedDateKeys.forEach((dateKey) => {
      const dayRecords = groupedData.groups[dateKey];
      const headerDateStr = formatHeaderDate(dateKey);

      let rowsHtml = "";
      dayRecords.forEach((rec) => {
        const timePart = rec.activityDateTime.includes(" ")
          ? rec.activityDateTime.split(" ").slice(1).join(" ")
          : "—";

        rowsHtml += `
          <tr>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: bold; font-family: monospace; text-align: center;">
              ${escapeHtml(rec.sequencePerDay || 1)}
              <div style="font-size: 9px; color: #64748b; font-weight: normal; white-space: nowrap;">${escapeHtml(rec.gdNumber)}</div>
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-family: monospace; white-space: nowrap;">
              ${escapeHtml(timePart)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: 600;">
              ${escapeHtml(rec.typeDisplay)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px;">
              <strong>${escapeHtml(rec.entryForOfficer?.name || "Station Staff")}</strong>
              <div style="font-size: 10px; color: #475569;">${escapeHtml(rec.entryForOfficer?.rank || "Officer")} • ${escapeHtml(rec.entryForOfficer?.beltNumber || "Station Staff")}</div>
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: bold; word-break: break-word; overflow-wrap: anywhere; word-wrap: break-word;">
              ${escapeHtml(rec.subject)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; line-height: 1.45; word-break: break-word; overflow-wrap: anywhere; word-wrap: break-word;">
              ${escapeHtml(cleanGdNarrative(rec.narrative))}
            </td>
          </tr>
        `;
      });

      sectionsHtml += `
        <div class="gd-day-section" style="margin-top: 24px; page-break-inside: avoid;">
          <div style="background-color: #f1f5f9; color: #0f172a; border: 1.5px solid #475569; border-bottom: 2px solid #0f172a; padding: 7px 12px; font-weight: bold; font-size: 13px; display: flex; justify-content: space-between; align-items: center;">
            <span>Date: <strong style="color: #1e3a8a; font-family: monospace; font-size: 13px; margin-left: 4px;">${escapeHtml(headerDateStr)}</strong></span>
            <span style="color: #334155; font-size: 11.5px; font-weight: 600;">Entries: ${dayRecords.length}</span>
          </div>
          <table style="width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 11px; margin-top: 0px;">
            <colgroup>
              <col style="width: 12%;" />
              <col style="width: 9%;" />
              <col style="width: 14%;" />
              <col style="width: 16%;" />
              <col style="width: 17%;" />
              <col style="width: 32%;" />
            </colgroup>
            <thead>
              <tr style="background-color: #f1f5f9; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px;">
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: center;">GD No.</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Time</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Type</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Officer</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Subject</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Brief Description</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      `;
    });

    const fullHtml = `<!DOCTYPE html>
<html lang="hi">
<head>
  <meta charset="UTF-8">
  <title></title>
  <style>
    @page { size: A4 portrait; margin: 8mm 10mm; }
    html { margin: 0; padding: 0; width: 100%; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; width: 100%; background: #fff; }
    .header { text-align: center; border-bottom: 2px solid #0b192c; padding-bottom: 10px; margin-bottom: 15px; width: 100%; }
    .header h1 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: bold; color: #0b192c; }
    .header h2 { margin: 4px 0; font-size: 14px; font-weight: 600; color: #0f172a; }
    .header p { margin: 2px 0; font-size: 11px; color: #475569; font-family: monospace; }
    .footer-signatures { margin-top: 35px; padding-top: 15px; border-top: 1px solid #94a3b8; display: flex; justify-content: space-between; font-size: 11px; font-weight: bold; width: 100%; }
    @media print {
      .noprint { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>GENERAL DIARY REGISTER NO. II</h1>
    <h2>${escapeHtml(policeStation)}, District ${escapeHtml(district)}</h2>
    <p>Range: ${escapeHtml(dateRangeLabel)} • Total Entries: ${filteredRecords.length} • Generated on: ${escapeHtml(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p>
  </div>
  ${sectionsHtml}
  <div class="footer-signatures gd-day-section">
    <div>Prepared by (MHC / DO): ____________________</div>
    <div style="text-align: center;">Checked by (SI / Reader): ____________________</div>
    <div style="text-align: right;">SHO / In-Charge: ____________________</div>
  </div>
</body>
</html>`;

    return { fullHtml, policeStation, dateRangeLabel };
  };

  const handlePrint = () => {
    const { fullHtml } = generateRegisterHtml();
    printHtmlContent(fullHtml, "");
  };

  const handleDownload = async () => {
    if (downloading) return;
    try {
      setDownloading(true);
      const { fullHtml } = generateRegisterHtml();
      const safeStart = startDate ? startDate.replace(/[^0-9-]/g, "") : "all";
      const safeEnd = endDate ? endDate.replace(/[^0-9-]/g, "") : "latest";
      await downloadHtmlAsPdf(
        fullHtml,
        `GD_Register_${safeStart}_to_${safeEnd}.pdf`
      );
    } catch (err) {
      console.error("GD Register PDF download failed:", err);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/65 backdrop-blur-xs print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label="General Diary Register Print Preview"
      onClick={onClose}
    >
      <div
        className="gd-print-area bg-[#0b192c] rounded-2xl shadow-2xl border border-[#0b192c] max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden print:max-h-none print:overflow-visible print:border-0 print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Header (Shows in Print as Official Header) */}
        <div className="bg-[#0b192c] text-white px-3 py-2 sm:px-5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3 shrink-0 print:bg-white print:text-black print:rounded-none print:border-b-2 print:border-black print:p-0 print:pb-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-300 shrink-0 print:hidden" />
              <h3 className="font-bold text-sm sm:text-base tracking-tight truncate">
                General Diary Register
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] text-blue-200/90 print:text-slate-700 mt-0.5">
              <span className="truncate">{records[0]?.policeStation || "PS City Panipat"}, {records[0]?.district || "Panipat"}</span>
              <span className="text-blue-300/60 print:text-slate-400">•</span>
              <span className="font-semibold text-white print:text-black">Total: {filteredRecords.length}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="gd-print-noprint p-1 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors cursor-pointer shrink-0"
            aria-label="Close register modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top Date-Wise Search & Action Bar (Never Printed) */}
        <div className="gd-print-noprint bg-slate-50 border-b border-slate-200 p-2.5 sm:p-4 space-y-2 sm:space-y-3 shrink-0">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 sm:gap-3">
            {/* From - To Date Pickers & Quick Presets */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center sm:gap-3 w-full sm:w-auto">
                <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-1.5 sm:px-2 py-1 shadow-2xs min-w-0">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1 shrink-0">
                    <Calendar className="hidden sm:inline w-3.5 h-3.5 text-blue-600" />
                    <span>From:</span>
                  </span>
                  <div className="flex-1 min-w-0 sm:flex-none sm:w-32">
                    <DatePickerDDMMYYYY
                      value={startDate}
                      size="sm"
                      className="border-0 bg-transparent px-1 py-0 h-6 text-xs shadow-none focus:ring-0"
                      onChange={(e) => setStartDate(e.target.value)}
                      title="Filter entries from this date (DD/MM/YYYY)"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1 bg-white border border-slate-300 rounded-lg px-1.5 sm:px-2 py-1 shadow-2xs min-w-0">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1 shrink-0">
                    <Calendar className="hidden sm:inline w-3.5 h-3.5 text-blue-600" />
                    <span>To:</span>
                  </span>
                  <div className="flex-1 min-w-0 sm:flex-none sm:w-32">
                    <DatePickerDDMMYYYY
                      value={endDate}
                      size="sm"
                      className="border-0 bg-transparent px-1 py-0 h-6 text-xs shadow-none focus:ring-0"
                      onChange={(e) => setEndDate(e.target.value)}
                      title="Filter entries up to this date (DD/MM/YYYY)"
                    />
                  </div>
                </div>
              </div>

              {/* Quick Date Presets */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const todayStr = getTodayIsoIST();
                    setStartDate(todayStr);
                    setEndDate(todayStr);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer shadow-2xs ${
                    startDate && startDate === endDate && startDate === getTodayIsoIST()
                      ? "bg-blue-600 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                  }`}
                  title="Show entries of today only (आज)"
                >
                  Today
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStartDate(getDateDaysAgoIsoIST(7));
                    setEndDate(getTodayIsoIST());
                  }}
                  className="px-2.5 py-1 rounded-md text-[11px] font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shadow-2xs"
                  title="Show entries from past 7 days (पिछले 7 दिन)"
                >
                  Last 7 Days
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer shadow-2xs ${
                    !startDate && !endDate
                      ? "bg-blue-600 text-white"
                      : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                  }`}
                  title="Show entries from all days (सभी दिन)"
                >
                  All Days
                </button>

                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                    }}
                    className="p-1 text-slate-500 hover:text-red-600 transition-colors cursor-pointer"
                    title="Clear date filter"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Keyword Search & Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
              <div className="relative flex-1 min-w-0 sm:flex-none">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Filter officer, subject..."
                  className="pl-8 pr-2.5 py-1.5 sm:py-1 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 w-full sm:w-52 focus:ring-2 focus:ring-[#0b192c]"
                />
              </div>

              {/* Download Register Button */}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownload}
                disabled={loading || downloading || filteredRecords.length === 0}
                className="bg-white hover:bg-slate-50 border-slate-300 text-slate-800 font-bold gap-1.5 text-xs px-2.5 sm:px-3 shrink-0 cursor-pointer shadow-2xs"
                title="Download full register as PDF"
                aria-label="Download full register as PDF"
              >
                <Download className={`w-3.5 h-3.5 text-emerald-600 ${downloading ? "animate-pulse" : ""}`} />
                <span className="hidden sm:inline">{downloading ? "Downloading..." : "Download"}</span>
              </Button>

              {/* Print Register Button */}
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                disabled={loading || filteredRecords.length === 0}
                className="bg-[#0b192c] hover:bg-slate-900 text-white font-bold gap-1.5 text-xs px-2.5 sm:px-3 shrink-0 cursor-pointer shadow-xs"
                title="Print General Diary Register or Save as PDF"
                aria-label="Print General Diary Register"
              >
                <Printer className="w-3.5 h-3.5 text-blue-200" />
                <span className="hidden sm:inline">Print</span>
              </Button>
            </div>
          </div>
        </div>

        {/* Register Entries Scrollable Body (Retains clean white paper aesthetic in Dark Mode) */}
        <div className="cms-paper-sheet bg-white p-3 sm:p-6 overflow-y-auto flex-1 space-y-4 sm:space-y-6 print:overflow-visible print:p-0 print:space-y-4">
          {loading ? (
            <div className="py-16 text-center space-y-2">
              <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-xs font-semibold text-slate-600">Loading General Diary register entries…</p>
            </div>
          ) : loadError ? (
            <div role="alert" className="py-12 text-center space-y-3 bg-red-50 border border-red-200 rounded-xl p-6">
              <p className="text-sm font-bold text-red-800">{loadError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReloadTick((t) => t + 1)}
                className="text-xs font-bold gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Loading</span>
              </Button>
            </div>
          ) : groupedData.sortedDateKeys.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <Filter className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                कोई रिकॉर्ड नहीं मिला (No General Diary entries found)
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {startDate || endDate
                  ? "चयनित तारीख सीमा में कोई लॉक की गई GD प्रविष्टि मौजूद नहीं है। कृपया तारीख बदलें या 'All Days' पर क्लिक करें।"
                  : "No locked entries recorded yet in the register."}
              </p>
              {(startDate || endDate || searchFilter) && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setStartDate("");
                    setEndDate("");
                    setSearchFilter("");
                  }}
                  className="text-xs font-bold gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear Filters / Show All Days</span>
                </Button>
              )}
            </div>
          ) : (
            // Render Day Sections: Latest day at top down to oldest day
            groupedData.sortedDateKeys.map((dateKey) => {
              const dayRecords = groupedData.groups[dateKey];
              const headerDateStr = formatHeaderDate(dateKey);

              return (
                <div
                  key={dateKey}
                  className="bg-white rounded-xl border border-slate-300 overflow-hidden shadow-2xs print:border-black print:rounded-none print:shadow-none print:break-inside-avoid"
                >
                  {/* Day Header Banner */}
                  <div className="bg-slate-100 text-slate-900 border-b-2 border-slate-900 px-4 py-2.5 flex items-center justify-between text-xs font-bold">
                    <div className="flex items-center gap-2">
                      <span className="text-slate-700">Date:</span>
                      <span className="font-mono text-sm tracking-wide text-blue-900 font-bold">
                        {headerDateStr}
                      </span>
                    </div>
                    <div className="text-[11px] font-semibold text-slate-600">
                      Entries: {dayRecords.length}
                    </div>
                  </div>

                  {/* Day Register Table */}
                  <style>{`
                    .gd-register-table {
                      width: 100%;
                      table-layout: fixed;
                      border-collapse: collapse;
                      font-size: 11px;
                    }
                    .gd-register-table thead tr {
                      background-color: #f1f5f9 !important;
                    }
                    .gd-register-table th {
                      background-color: #f1f5f9 !important;
                      color: #1e293b !important;
                      padding: 6px 8px !important;
                      font-size: 10px !important;
                      font-weight: 700 !important;
                      text-transform: uppercase !important;
                      letter-spacing: 0.5px !important;
                      border: 1px solid #cbd5e1 !important;
                      white-space: nowrap !important;
                    }
                    .gd-register-table td {
                      padding: 6px 8px !important;
                      border: 1px solid #e2e8f0 !important;
                      font-size: 11px !important;
                      color: #0f172a !important;
                      word-break: break-word !important;
                      overflow-wrap: anywhere !important;
                    }
                  `}</style>
                  <div className="overflow-x-auto">
                    <table className="gd-register-table w-full min-w-[720px] print:min-w-0 text-left text-xs border-collapse print:text-[10px]">
                      <colgroup>
                        <col style={{ width: "10%" }} />
                        <col style={{ width: "9%" }} />
                        <col style={{ width: "14%" }} />
                        <col style={{ width: "16%" }} />
                        <col style={{ width: "17%" }} />
                        <col style={{ width: "34%" }} />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-100 text-slate-800 uppercase text-[10px] tracking-wider font-semibold border-b border-slate-300 print:bg-slate-100 print:border-black">
                          <th className="py-1.5 px-1.5 sm:px-2.5 border-r border-slate-300 text-center print:border-black">
                            GD No.
                          </th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 print:border-black">
                            Time
                          </th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 print:border-black">
                            GD Type
                          </th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 print:border-black">
                            Entry for Officer
                          </th>
                          <th className="py-1.5 px-2.5 border-r border-slate-300 print:border-black">
                            Subject
                          </th>
                          <th className="py-1.5 px-2.5 print:border-black">
                            Brief Description
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 print:divide-black">
                        {dayRecords.map((rec) => {
                          const timePart = rec.activityDateTime.includes(" ")
                            ? rec.activityDateTime.split(" ").slice(1).join(" ")
                            : "—";

                          return (
                            <tr
                              key={rec.id}
                              className="hover:bg-slate-50/70 transition-colors align-top print:border-b print:border-slate-400"
                            >
                              {/* 1. GD No */}
                              <td className="py-2 px-1.5 sm:px-2.5 border-r border-slate-200 text-center font-mono font-black text-sm text-blue-950 print:border-black print:text-black">
                                {rec.sequencePerDay || 1}
                                {(() => {
                                  const match = /^(GD-\d{4})(-\d{2}-\d{2})(-\d+.*)$/.exec(rec.gdNumber || "");
                                  if (!match) {
                                    return (
                                      <span className="block text-[9px] text-slate-500 font-normal break-all">
                                        {rec.gdNumber}
                                      </span>
                                    );
                                  }
                                  return (
                                    <>
                                      <span className="block sm:hidden print:hidden text-[9px] leading-tight text-slate-500 font-normal">
                                        <span className="block">{match[1]}</span>
                                        <span className="block">{match[2]}</span>
                                        <span className="block">{match[3]}</span>
                                      </span>
                                      <span className="hidden sm:block print:block text-[9px] text-slate-500 font-normal whitespace-nowrap">
                                        {rec.gdNumber}
                                      </span>
                                    </>
                                  );
                                })()}
                              </td>

                              {/* 2. Time */}
                              <td className="py-2 px-2.5 border-r border-slate-200 font-mono text-xs font-bold text-slate-800 whitespace-nowrap print:border-black">
                                {timePart}
                              </td>

                              {/* 3. GD Type */}
                              <td className="py-2 px-2.5 border-r border-slate-200 print:border-black">
                                <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200 print:border-0 print:p-0">
                                  {rec.typeDisplay}
                                </span>
                              </td>

                              {/* 4. Entry for Officer */}
                              <td className="py-2 px-2.5 border-r border-slate-200 print:border-black">
                                <p className="font-bold text-slate-900 text-xs">
                                  {rec.entryForOfficer.name}
                                </p>
                                <p className="text-[10px] text-slate-500">
                                  {rec.entryForOfficer.rank}
                                  {rec.entryForOfficer.beltNumber &&
                                  rec.entryForOfficer.beltNumber !== "Station Staff"
                                    ? ` • ${rec.entryForOfficer.beltNumber}`
                                    : ""}
                                </p>
                              </td>

                              {/* 5. Subject */}
                              <td className="py-2 px-2.5 border-r border-slate-200 font-bold text-slate-950 text-xs leading-snug break-words [overflow-wrap:anywhere] print:border-black">
                                {rec.subject}
                              </td>

                              {/* 6. Brief Description */}
                              <td className="py-2 px-2.5 text-slate-700 text-xs leading-relaxed break-words [overflow-wrap:anywhere] print:border-black">
                                {cleanGdNarrative(rec.narrative)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}

          {/* Official Footer signature strip (prints at bottom) */}
          <div className="mt-4 sm:mt-8 pt-3 sm:pt-5 border-t border-slate-300 grid grid-cols-3 gap-2 sm:gap-4 text-[10px] sm:text-xs text-slate-700 font-bold print:border-black print:text-[10px] print:pt-4">
            <div className="min-w-0">
              <p className="leading-tight">Prepared by (MHC/DO):</p>
              <div className="mt-4 sm:mt-6 border-b border-dotted border-slate-400 w-full max-w-40" />
            </div>
            <div className="text-center min-w-0">
              <p className="leading-tight">Checked by (SI/Reader):</p>
              <div className="mt-4 sm:mt-6 border-b border-dotted border-slate-400 w-full max-w-40 mx-auto" />
            </div>
            <div className="text-right min-w-0">
              <p className="leading-tight">SHO / In-Charge PS:</p>
              <div className="mt-4 sm:mt-6 border-b border-dotted border-slate-400 w-full max-w-40 ml-auto" />
            </div>
          </div>
        </div>

        {/* Bottom Actions Bar (Never Printed) */}
        <div className="gd-print-noprint px-3 sm:px-6 py-2 sm:py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="text-xs text-slate-600 font-semibold">
            Showing <strong>{filteredRecords.length}</strong> records across{" "}
            <strong>{groupedData.sortedDateKeys.length}</strong> day(s)
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="gap-1 text-xs cursor-pointer"
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
