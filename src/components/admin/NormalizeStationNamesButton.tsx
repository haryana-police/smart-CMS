"use client";

import React, { useState } from "react";
import { RefreshCw, CheckCircle2, AlertTriangle, X, Database } from "lucide-react";

interface ChangeRow {
  table: string;
  from: string;
  to: string;
  count: number;
}

interface UnmatchedRow {
  table: string;
  value: string;
  count: number;
}

interface PreviewResponse {
  dryRun: boolean;
  unitCount: number;
  totalRowsChanged: number;
  changes: ChangeRow[];
  unmatchedValues: UnmatchedRow[];
  error?: string;
}

export function NormalizeStationNamesButton() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [data, setData] = useState<PreviewResponse | null>(null);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const loadPreview = async () => {
    setOpen(true);
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/normalize-stations", { cache: "no-store" });
      const json = (await res.json()) as PreviewResponse;
      if (!res.ok) throw new Error(json?.error || "Failed to load preview.");
      setData(json);
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to inspect station names.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleApply = async () => {
    setApplying(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/normalize-stations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const json = (await res.json()) as PreviewResponse;
      if (!res.ok) throw new Error(json?.error || "Failed to normalize station names.");
      setData(json);
      setMessage({
        type: "ok",
        text: `Normalized ${json.totalRowsChanged} rows strictly to HRMS PoliceUnit names.`,
      });
    } catch (err) {
      setMessage({
        type: "error",
        text: err instanceof Error ? err.message : "Normalization failed.",
      });
    } finally {
      setApplying(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={loadPreview}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-xs font-semibold text-blue-800 hover:bg-blue-900 hover:text-white hover:border-blue-900 transition-colors"
      >
        <Database className="w-3.5 h-3.5" />
        <span>Normalize Stations (HRMS)</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Normalize Station Names from HRMS (`PoliceUnit`)
                </h3>
                <p className="text-xs text-slate-500">
                  Replaces legacy/HRMS slugs strictly with exact names from the synced `PoliceUnit` table. Unmatched values are left untouched.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {message && (
              <div
                className={`rounded-xl border px-3 py-2 text-xs font-medium flex items-center gap-2 ${
                  message.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {message.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span>{message.text}</span>
              </div>
            )}

            {loading ? (
              <div className="py-8 text-center text-xs text-slate-500">
                <RefreshCw className="w-4 h-4 animate-spin inline mr-2" />
                Scanning PostgreSQL records against HRMS units...
              </div>
            ) : data ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                    HRMS Units Loaded: {data.unitCount}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 font-semibold">
                    Rows to Update: {data.totalRowsChanged}
                  </span>
                </div>

                {data.changes.length === 0 ? (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-800 font-medium">
                    All matched records already use canonical HRMS `PoliceUnit` names. No changes needed.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Table</th>
                          <th className="px-3 py-2 font-semibold">Current (Slug)</th>
                          <th className="px-3 py-2 font-semibold">Canonical (HRMS Name)</th>
                          <th className="px-3 py-2 font-semibold text-right">Rows</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.changes.map((c, idx) => (
                          <tr key={`${c.table}-${c.from}-${idx}`}>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-600">{c.table}</td>
                            <td className="px-3 py-2 font-mono text-[11px] text-rose-700">{c.from}</td>
                            <td className="px-3 py-2 font-semibold text-emerald-800">{c.to}</td>
                            <td className="px-3 py-2 text-right font-mono">{c.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {data.unmatchedValues.length > 0 && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3 space-y-1">
                    <p className="text-[11px] font-semibold text-amber-900">
                      Unmatched values (kept untouched — no unique HRMS PoliceUnit match):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {data.unmatchedValues.map((u, idx) => (
                        <span
                          key={`${u.table}-${u.value}-${idx}`}
                          className="text-[10px] font-mono px-2 py-0.5 rounded bg-white border border-amber-200 text-amber-900"
                        >
                          {u.table}: {u.value} ({u.count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={loadPreview}
                disabled={loading || applying}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Re-scan
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              {data && data.totalRowsChanged > 0 && (
                <button
                  type="button"
                  onClick={handleApply}
                  disabled={applying}
                  className="px-4 py-1.5 rounded-xl bg-blue-900 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
                >
                  {applying ? "Normalizing..." : `Apply Fix (${data.totalRowsChanged} rows)`}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
