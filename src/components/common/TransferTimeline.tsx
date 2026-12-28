"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  History,
  ArrowRight,
  UserCheck,
  Building2,
  Loader2,
  X,
} from "lucide-react";
import type { RecordTransfer } from "@/lib/recordCustody";

interface ApiTransferRow {
  kind: "FIR" | "COMPLAINT";
  id: string;
  reference: string;
  unit?: { id: string; name: string; district: string };
  transfers: RecordTransfer[];
}

export interface TransferTimelineProps {
  kind: "FIR" | "COMPLAINT";
  recordId?: string;
  recordReference?: string;
  initialTransfers?: RecordTransfer[];
  refreshKey?: number;
  placeholder?: string;
  onCountChange?: (count: number) => void;
}

function formatIstDateTime24(iso?: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const pick = (t: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === t)?.value || "00";
    const hh = pick("hour") === "24" ? "00" : pick("hour");
    return `${pick("day")}/${pick("month")}/${pick("year")} ${hh}:${pick("minute")}`;
  } catch {
    return d.toLocaleString("en-IN", { hour12: false });
  }
}

function statusBadgeStyle(status?: string): string {
  const s = String(status || "").toUpperCase();
  if (s === "APPROVED" || s === "DIRECT") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (s === "PENDING") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (s === "REJECTED") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-blue-50 text-blue-700 border-blue-200";
}

export function TransferTimeline({
  kind,
  recordId,
  recordReference,
  initialTransfers,
  refreshKey = 0,
  placeholder,
  onCountChange,
}: TransferTimelineProps) {
  const [rows, setRows] = useState<ApiTransferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    fetch("/api/record-transfers", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data?.error || "Could not load transfer history.");
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const apiRows: ApiTransferRow[] = Array.isArray(data?.rows) ? data.rows : [];
        const filtered = apiRows
          .filter((r) => r.kind === kind && Array.isArray(r.transfers) && r.transfers.length > 0)
          .map((r) => ({
            ...r,
            transfers: [...r.transfers].sort(
              (a, b) =>
                new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
            ),
          }))
          .sort((a, b) => {
            const ta = new Date(a.transfers[0]?.requestedAt || 0).getTime();
            const tb = new Date(b.transfers[0]?.requestedAt || 0).getTime();
            return tb - ta;
          });
        setRows(filtered);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load transfer history.");
          setRows([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, refreshKey]);

  // Combine server rows with optional initialTransfers fallback for single-record view
  const scopedRows = useMemo<ApiTransferRow[]>(() => {
    if (recordId || recordReference) {
      const match = rows.filter(
        (r) =>
          (recordId && r.id === recordId) ||
          (recordReference && r.reference.toLowerCase() === recordReference.toLowerCase())
      );
      if (match.length > 0) return match;
      if (initialTransfers && initialTransfers.length > 0) {
        return [
          {
            kind,
            id: recordId || "current",
            reference: recordReference || (kind === "FIR" ? "FIR" : "Complaint"),
            transfers: [...initialTransfers].sort(
              (a, b) =>
                new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime()
            ),
          },
        ];
      }
      return [];
    }
    return rows;
  }, [rows, recordId, recordReference, initialTransfers, kind]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return scopedRows;
    return scopedRows.filter((row) => {
      if (row.reference.toLowerCase().includes(q)) return true;
      if ((row.unit?.name || "").toLowerCase().includes(q)) return true;
      if ((row.unit?.district || "").toLowerCase().includes(q)) return true;
      return row.transfers.some((t) => {
        const hay = [
          t.from?.name,
          t.from?.district,
          t.to?.name,
          t.to?.district,
          t.reason,
          t.decisionNote,
          t.requestedByName,
          t.requestedBy,
          t.decidedBy,
          t.markedTo?.name,
          t.markedTo?.rank,
          t.status,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    });
  }, [scopedRows, search]);

  const totalTransfers = useMemo(
    () => filteredRows.reduce((sum, r) => sum + r.transfers.length, 0),
    [filteredRows]
  );

  useEffect(() => {
    const allCount = scopedRows.reduce((sum, r) => sum + r.transfers.length, 0);
    onCountChange?.(allCount);
  }, [scopedRows, onCountChange]);

  return (
    <div className="space-y-3">
      {/* Live search bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              placeholder ||
              (kind === "FIR"
                ? "Search FIR no., station, district, officer, remarks..."
                : "Search complaint no., station, district, officer, remarks...")
            }
            className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-600 focus:ring-2 focus:ring-blue-500/15 outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap font-mono">
          {filteredRows.length} {kind === "FIR" ? "FIR(s)" : "Complaint(s)"} • {totalTransfers} event(s)
        </span>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
          <span>Loading transfer timeline...</span>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="text-center py-10 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-xs font-bold text-slate-600">
            {search ? "No matching transfer timeline found" : "No transfer history recorded yet"}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {kind === "FIR"
              ? "FIR transfers within your jurisdiction appear here chronologically."
              : "Complaint transfers within your jurisdiction appear here chronologically."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredRows.map((row) => (
            <div
              key={`${row.kind}-${row.id}`}
              className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
            >
              {/* Record Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-slate-50 border-b border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-mono font-bold text-xs px-2 py-0.5 rounded border ${
                      row.kind === "FIR"
                        ? "bg-red-50 text-red-700 border-red-200"
                        : "bg-blue-50 text-blue-800 border-blue-200"
                    }`}
                  >
                    {row.reference}
                  </span>
                  {row.unit?.name && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 truncate">
                      <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">
                        Current: <strong className="text-slate-800">{row.unit.name}</strong>
                      </span>
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 shrink-0">
                  {row.transfers.length} transfer{row.transfers.length === 1 ? "" : "s"}
                </span>
              </div>

              {/* Chronological Vertical Timeline */}
              <div className="px-4 py-3">
                <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                  {row.transfers.map((t, idx) => {
                    const isLatest = idx === 0;
                    return (
                      <div key={t.id} className="relative text-xs">
                        {/* Timeline dot */}
                        <span
                          className={`absolute -left-5 top-1 w-3.5 h-3.5 rounded-full border-2 border-white shadow-xs ${
                            isLatest ? "bg-[#203c88]" : "bg-slate-300"
                          }`}
                        />
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-bold text-slate-900">
                            <span>{t.from?.name || "—"}</span>
                            {t.from?.district && (
                              <span className="text-[10px] font-normal text-slate-400">
                                ({t.from.district})
                              </span>
                            )}
                            <ArrowRight className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                            <span className="text-blue-900">{t.to?.name || "—"}</span>
                            {t.to?.district && (
                              <span className="text-[10px] font-normal text-slate-400">
                                ({t.to.district})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border ${statusBadgeStyle(
                                t.status
                              )}`}
                            >
                              {t.status}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              {formatIstDateTime24(t.requestedAt)}
                            </span>
                          </div>
                        </div>

                        {t.markedTo && (
                          <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-800 bg-indigo-50 border border-indigo-100 rounded px-1.5 py-0.5">
                            <UserCheck className="w-3 h-3 shrink-0" />
                            <span>
                              Marked To: {t.markedTo.name}
                              {t.markedTo.rank ? ` (${t.markedTo.rank})` : ""}
                            </span>
                          </div>
                        )}

                        {t.reason && (
                          <p className="mt-1 text-[11px] text-slate-600 leading-snug">{t.reason}</p>
                        )}
                        {t.decisionNote && (
                          <p className="mt-0.5 text-[11px] italic text-slate-500">
                            Note: {t.decisionNote}
                          </p>
                        )}
                        <div className="mt-1 text-[10px] text-slate-400">
                          By: <strong className="text-slate-600">{t.requestedByName || t.requestedBy}</strong>
                          {t.decidedBy && (
                            <>
                              {" • "}Decided by:{" "}
                              <strong className="text-slate-600">{t.decidedBy}</strong>
                              {t.decidedAt ? ` (${formatIstDateTime24(t.decidedAt)})` : ""}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
