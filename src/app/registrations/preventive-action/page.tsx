"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Search,
  Edit2,
  Printer,
  Trash2,
  Clock,
  FileEdit,
  Download,
  CheckCircle2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { getTodayIsoIST } from "@/lib/utils";
import { useAuth } from "@/context/AuthContext";
import { PreventiveActionService } from "@/services/preventiveActionService";
import { PreventiveActionFormModal } from "@/components/registrations/preventive-action/PreventiveActionFormModal";
import { PreventiveActionPrintModal } from "@/components/registrations/preventive-action/PreventiveActionPrintModal";
import {
  formatPersonFullName,
  type PreventiveActionRecord,
} from "@/types/preventiveAction";

function formatDateDDMMYYYY(iso?: string): string {
  if (!iso) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function getTotalSurety(rec: PreventiveActionRecord): number {
  if (!rec.suretyAvailable) return 0;
  return rec.suretyList.reduce(
    (sum, s) => sum + (Number(s.suretyAmount || 0) || 0),
    0
  );
}

export default function PreventiveActionPage() {
  const { currentUser } = useAuth();
  const canWrite =
    currentUser?.role === "SHO" || currentUser?.role === "SUPER_ADMIN";

  const [records, setRecords] = useState<PreventiveActionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [successNotice, setSuccessNotice] = useState<string | null>(null);

  // Filters (single-row bar matching user's preference)
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Compact Drafts drawer toggle above table
  const [showDrafts, setShowDrafts] = useState(false);

  // Modals
  const [formModal, setFormModal] = useState<{
    record: PreventiveActionRecord | null;
    readOnly: boolean;
  } | null>(null);
  const [printRecord, setPrintRecord] = useState<PreventiveActionRecord | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<PreventiveActionRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const list = await PreventiveActionService.list();
      setRecords(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not load records."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const drafts = useMemo(
    () => records.filter((r) => r.status === "DRAFT"),
    [records]
  );

  const submitted = useMemo(
    () => records.filter((r) => r.status === "SUBMITTED"),
    [records]
  );

  const filteredSubmitted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return submitted.filter((rec) => {
      if (dateFrom && rec.reportingDate && rec.reportingDate < dateFrom) {
        return false;
      }
      if (dateTo && rec.reportingDate && rec.reportingDate > dateTo) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        rec.regNumber,
        rec.policeStation,
        rec.gdNumber,
        ...rec.accusedList.map(
          (a) => `${formatPersonFullName(a)} ${a.relativeName || ""}`
        ),
        ...rec.actsAndSections.map((a) => `${a.actName} ${a.section}`),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [submitted, searchQuery, dateFrom, dateTo]);

  const handleDeleteDraft = async (draft: PreventiveActionRecord) => {
    if (!confirm("Delete this saved draft? This cannot be undone.")) return;
    try {
      await PreventiveActionService.remove(draft.id);
      setRecords((prev) => prev.filter((r) => r.id !== draft.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete draft.");
    }
  };

  const handleSaved = (saved: PreventiveActionRecord) => {
    setFormModal(null);
    setRecords((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
    if (saved.status === "SUBMITTED") {
      setSuccessNotice(
        `Preventive Details are saved successfully. Registration No. is ${saved.regNumber}`
      );
    } else {
      setSuccessNotice("Draft saved successfully.");
      setShowDrafts(true);
    }
  };

  const handleDeleteRecord = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await PreventiveActionService.remove(deleteTarget.id);
      setRecords((prev) => prev.filter((r) => r.id !== deleteTarget.id));
      setSuccessNotice(
        deleteTarget.regNumber
          ? `Preventive Action ${deleteTarget.regNumber} deleted successfully.`
          : "Preventive Action entry deleted successfully."
      );
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not delete record.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCsv = () => {
    const header = [
      "S.No.",
      "Reg No. / Year",
      "Date",
      "Time",
      "Police Station",
      "Act & Section",
      "Accused Details",
      "Surety",
    ];
    const rows = filteredSubmitted.map((r, i) => [
      String(i + 1),
      r.regNumber,
      formatDateDDMMYYYY(r.reportingDate),
      r.reportingTime ? `${r.reportingTime} hrs` : "",
      r.policeStation,
      r.actsAndSections.map((a) => `Sec ${a.section} ${a.actName}`).join("; "),
      r.accusedList.map((a) => formatPersonFullName(a)).join("; "),
      r.suretyAvailable
        ? `Available (Rs ${getTotalSurety(r)})`
        : "Not Available",
    ]);
    const csv = [header, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "preventive_action_register.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (formModal) {
    return (
      <PreventiveActionFormModal
        initialRecord={formModal.record}
        readOnly={formModal.readOnly}
        onClose={() => setFormModal(null)}
        onSaved={handleSaved}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f4f6f9] p-4 sm:p-6 space-y-4">
      {/* Page Title Row (NO KPI Stat Cards) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            Preventive Action / Istagasa / Kalandara
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {canWrite && (
            <Button
              onClick={() => setFormModal({ record: null, readOnly: false })}
              className="bg-[#203c88] hover:bg-[#1a3273] text-white h-9 px-4"
            >
              Add New
            </Button>
          )}
          <Button
            variant="outline"
            onClick={handleExportCsv}
            disabled={filteredSubmitted.length === 0}
            className="h-9 bg-white gap-1.5"
          >
            <Download className="w-4 h-4" /> Export
          </Button>
        </div>
      </div>

      {/* Success Banner */}
      {successNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{successNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessNotice(null)}
            className="text-emerald-600 hover:text-emerald-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Single-Row Horizontal Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative w-full lg:w-1/2 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Reg No., GD No., Accused/Relative Name, Police Station, Act or Section No..."
              className="w-full h-9 rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 lg:ml-auto">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600">From</span>
              <div className="w-[140px]">
                <DatePickerDDMMYYYY
                  value={dateFrom}
                  onValueChange={(v) => setDateFrom(v)}
                  placeholder="DD/MM/YYYY"
                  min="1900-01-01"
                  max={dateTo || getTodayIsoIST()}
                />
              </div>
              <span className="text-slate-400 text-xs">–</span>
              <span className="text-xs font-medium text-slate-600">To</span>
              <div className="w-[140px]">
                <DatePickerDDMMYYYY
                  value={dateTo}
                  onValueChange={(v) => setDateTo(v)}
                  placeholder="DD/MM/YYYY"
                  min={dateFrom || "1900-01-01"}
                  max={getTodayIsoIST()}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact Drafts Bar Right Above the Table (Editable & Deletable) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            {drafts.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDrafts((v) => !v)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                Drafts ({drafts.length})
                <span className="text-[10px] text-amber-700/80">
                  {showDrafts ? "▲ Hide" : "▼ Show"}
                </span>
              </button>
            )}
          </div>
          <span className="text-xs text-slate-500">
            Total Registered: <b className="text-slate-800">{filteredSubmitted.length}</b>
          </span>
        </div>

        {showDrafts && drafts.length > 0 && (
          <div className="bg-white rounded-xl border border-amber-200 overflow-hidden shadow-2xs">
            {drafts.length === 0 ? (
              <div className="px-4 py-3 text-xs text-slate-500">
                No saved drafts right now.
              </div>
            ) : (
              <div className="divide-y divide-amber-100">
                {drafts.map((d, idx) => {
                  const firstAccused = d.accusedList[0]
                    ? formatPersonFullName(d.accusedList[0])
                    : "No accused yet";
                  const secLabel = d.actsAndSections[0]
                    ? `Sec ${d.actsAndSections[0].section}`
                    : "No section";
                  return (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs hover:bg-amber-50/40"
                    >
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                          Draft #{idx + 1}
                        </span>
                        <span className="font-semibold text-slate-900">{firstAccused}</span>
                        <span className="text-slate-500">• {secLabel}</span>
                        <span className="text-slate-400">
                          • {formatDateDDMMYYYY(d.reportingDate)}{" "}
                          {d.reportingTime ? `${d.reportingTime} hrs` : ""}
                        </span>
                      </div>
                      {canWrite && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs gap-1"
                            onClick={() =>
                              setFormModal({ record: d, readOnly: false })
                            }
                          >
                            <Edit2 className="w-3 h-3" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs text-red-600 hover:bg-red-50 border-red-200 gap-1"
                            onClick={() => handleDeleteDraft(d)}
                          >
                            <Trash2 className="w-3 h-3" /> Delete
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Data Table — Exact Final Columns */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#1e3a8a] text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left font-semibold w-16">S.No.</th>
                <th className="px-4 py-3 text-left font-semibold">Reg No. / Year</th>
                <th className="px-4 py-3 text-left font-semibold">Date & Time</th>
                <th className="px-4 py-3 text-left font-semibold">Police Station</th>
                <th className="px-4 py-3 text-left font-semibold">Act & Section</th>
                <th className="px-4 py-3 text-left font-semibold">Accused Details</th>
                <th className="px-4 py-3 text-left font-semibold">Surety</th>
                <th className="px-4 py-3 text-right font-semibold w-28">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                    Loading Preventive Action records...
                  </td>
                </tr>
              ) : filteredSubmitted.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">
                    No Preventive Action records found.
                  </td>
                </tr>
              ) : (
                filteredSubmitted.map((rec, idx) => {
                  const firstAcc = rec.accusedList[0];
                  const accExtra = rec.accusedList.length - 1;
                  const totalSurety = getTotalSurety(rec);
                  return (
                    <tr
                      key={rec.id}
                      className="hover:bg-slate-50/80 transition-colors text-[13px]"
                    >
                      <td className="px-4 py-3 text-slate-600 font-medium">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900 whitespace-nowrap">
                        {rec.regNumber || "-"}
                      </td>
                      {/* Date & Time — exact 2-line format matching user reference */}
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {formatDateDDMMYYYY(rec.reportingDate)}
                        </div>
                        <div className="flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                          <Clock className="w-3 h-3 text-slate-400" />
                          <span>
                            {rec.reportingTime ? `${rec.reportingTime} hrs` : "-"}
                          </span>
                        </div>
                      </td>
                      {/* Police Station right next to Date & Time */}
                      <td className="px-4 py-3 font-medium text-slate-800 max-w-[190px]">
                        {rec.policeStation || "-"}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {rec.actsAndSections.slice(0, 2).map((a) => (
                            <span
                              key={a.id}
                              className="inline-block px-2 py-0.5 rounded-full bg-blue-50 text-[#203c88] text-xs font-semibold border border-blue-100 whitespace-nowrap"
                              title={a.actName}
                            >
                              Sec {a.section}{" "}
                              {a.actName.includes("BNSS")
                                ? "BNSS"
                                : a.actName.includes("BNS")
                                ? "BNS"
                                : a.actName.includes("CrPC")
                                ? "CrPC"
                                : ""}
                            </span>
                          ))}
                          {rec.actsAndSections.length > 2 && (
                            <span className="text-[11px] text-slate-500 self-center">
                              +{rec.actsAndSections.length - 2}
                            </span>
                          )}
                        </div>
                      </td>
                      {/* Accused Details ONLY */}
                      <td className="px-4 py-3 text-slate-800">
                        {firstAcc ? (
                          <div>
                            <span className="font-medium">
                              {formatPersonFullName(firstAcc)}
                            </span>
                            {firstAcc.relativeName && (
                              <span className="text-slate-500">
                                {" "}
                                {firstAcc.relationType === "Father"
                                  ? "S/o"
                                  : firstAcc.relationType === "Husband"
                                  ? "W/o"
                                  : ""}{" "}
                                {firstAcc.relativeName}
                              </span>
                            )}
                            {accExtra > 0 && (
                              <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                +{accExtra}
                              </span>
                            )}
                          </div>
                        ) : (
                          "-"
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {rec.suretyAvailable ? (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold border border-emerald-200">
                            Available (₹{totalSurety.toLocaleString("en-IN")})
                          </span>
                        ) : (
                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                            Not Available
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setFormModal({ record: rec, readOnly: false })
                                }
                                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#203c88] cursor-pointer"
                                title="Edit"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(rec)}
                                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                                title="Delete"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setPrintRecord(rec)}
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-[#203c88] cursor-pointer"
                            title="Print Kalandara"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Print Preview Modal */}
      <PreventiveActionPrintModal
        record={printRecord}
        onClose={() => setPrintRecord(null)}
      />

      {deleteTarget && (
        <div className="fixed inset-0 z-[80] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Delete Preventive Action
              </h3>
              <p className="text-sm text-slate-600 mt-1">
                Do you want to delete this entry?
              </p>
              {deleteTarget.regNumber && (
                <p className="text-xs text-slate-500 mt-1">
                  Reg No: {deleteTarget.regNumber}
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                No
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={deleting}
                className="bg-red-600 hover:bg-red-700 text-white"
                onClick={handleDeleteRecord}
              >
                {deleting ? "Deleting..." : "Yes"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
