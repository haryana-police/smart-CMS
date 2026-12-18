"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Code2,
  ChevronDown,
  ChevronUp,
  Table2,
  FileJson,
  RefreshCw,
  Download,
  Copy,
  Check,
  ArrowUpDown,
  ExternalLink,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CrimeGptUiMessage } from "./types";

interface CrimeGptEvidencePanelProps {
  message: CrimeGptUiMessage;
  isExpanded: boolean;
  rerunning: boolean;
  onToggleExpand: () => void;
  onRerun: () => void;
}

type SortDir = "asc" | "desc" | null;

const FIR_COL_PATTERN = /^(id|firid|fir_id|firnumber|fir_number)$/i;
const FORMULA_PREFIX = /^[=+\-@\t\r]/;
const NEGATIVE_NUMBER = /^-\d+(\.\d+)?$/;

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = FORMULA_PREFIX.test(raw) && !NEGATIVE_NUMBER.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function extractColumns(rows: Record<string, unknown>[]): string[] {
  const seen = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      seen.add(key);
    }
  }
  return Array.from(seen);
}

function sortRows(
  rows: Record<string, unknown>[],
  sortKey: string | null,
  sortDir: SortDir
): Record<string, unknown>[] {
  if (!sortKey || !sortDir) return rows;
  const factor = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = a[sortKey];
    const vb = b[sortKey];
    if (va === vb) return 0;
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;
    const na = Number(va);
    const nb = Number(vb);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && va !== "" && vb !== "") {
      return (na - nb) * factor;
    }
    return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: "base" }) * factor;
  });
}

function resolveFirHref(row: Record<string, unknown>, col: string, value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!FIR_COL_PATTERN.test(col) && !/^FIR-/i.test(value)) return null;
  if (/^FIR-/i.test(value)) {
    return `/fir/${encodeURIComponent(value)}`;
  }
  if (typeof row.id === "string" && /^FIR-/i.test(row.id)) {
    return `/fir/${encodeURIComponent(row.id)}`;
  }
  if (/^FIR\//i.test(value)) {
    return `/fir/${encodeURIComponent(value)}`;
  }
  return null;
}

export function CrimeGptEvidencePanel({
  message,
  isExpanded,
  rerunning,
  onToggleExpand,
  onRerun,
}: CrimeGptEvidencePanelProps) {
  const rows = useMemo(() => (Array.isArray(message.rows) ? message.rows : []), [message.rows]);
  const [viewMode, setViewMode] = useState<"table" | "json">(rows.length > 0 ? "table" : "json");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const columns = useMemo(() => extractColumns(rows), [rows]);
  const sortedRows = useMemo(() => sortRows(rows, sortKey, sortDir), [rows, sortKey, sortDir]);

  if (!message.sql) return null;

  const toggleSort = (col: string) => {
    if (sortKey !== col) {
      setSortKey(col);
      setSortDir("asc");
      return;
    }
    if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
      setSortDir(null);
    }
  };

  const handleCopySql = async () => {
    if (!message.sql) return;
    await navigator.clipboard?.writeText(message.sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1600);
  };

  const handleDownloadCsv = () => {
    if (!rows.length || !columns.length) return;
    const header = columns.map(escapeCsvCell).join(",");
    const body = sortedRows.map((row) => columns.map((c) => escapeCsvCell(row[c])).join(","));
    const csv = [header, ...body].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `crimegpt-evidence-${message.id.slice(-6)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full sm:max-w-[92%] mt-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleExpand}
          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-0 text-[11px] font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 sm:py-1 rounded-md hover:bg-slate-100 cursor-pointer"
        >
          <Code2 className="w-3.5 h-3.5 text-indigo-600" />
          <span>
            SQL &amp; DB Evidence ({message.rowCount ?? 0} rows
            {message.truncated ? ", truncated at 100" : ""})
          </span>
          {message.updatedAt && (
            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
              Refreshed
            </span>
          )}
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          disabled={rerunning}
          onClick={onRerun}
          className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 text-[11px] font-medium text-indigo-700 hover:text-indigo-900 px-2.5 py-1.5 sm:py-1 rounded-md hover:bg-indigo-50 cursor-pointer disabled:opacity-50"
          title="Re-run SQL live against PostgreSQL without AI delay"
        >
          <RefreshCw className={cn("w-3 h-3", rerunning && "animate-spin")} />
          {rerunning ? "Running..." : "Re-run SQL"}
        </button>

        {rows.length > 0 && (
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1 min-h-[40px] sm:min-h-0 text-[11px] font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 sm:py-1 rounded-md hover:bg-slate-100 cursor-pointer"
            title="Download query rows as CSV"
          >
            <Download className="w-3 h-3" />
            CSV
          </button>
        )}
      </div>

      {isExpanded && (
        <div className="mt-1.5 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors",
                  viewMode === "table"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <Table2 className="w-3 h-3" />
                Table View
              </button>
              <button
                type="button"
                onClick={() => setViewMode("json")}
                className={cn(
                  "inline-flex items-center gap-1 px-2.5 py-1 rounded-md cursor-pointer transition-colors",
                  viewMode === "json"
                    ? "bg-white text-indigo-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <FileJson className="w-3 h-3" />
                Raw JSON
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySql()}
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 text-[11px] text-slate-600 hover:text-slate-900 px-2.5 py-1.5 sm:py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
              >
                {copiedSql ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                {copiedSql ? "SQL Copied" : "Copy SQL"}
              </button>
              {rows.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-0 text-[11px] text-slate-600 hover:text-slate-900 px-2.5 py-1.5 sm:py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  Download CSV
                </button>
              )}
            </div>
          </div>

          {viewMode === "table" ? (
            rows.length === 0 ? (
              <div className="p-4 text-xs text-slate-500">
                0 rows returned by read-only SQL query. Switch to Raw JSON to inspect the executed SQL.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-72">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
                    <tr>
                      {columns.map((col) => (
                        <th key={col} className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => toggleSort(col)}
                            className="inline-flex items-center gap-1 hover:text-indigo-700 cursor-pointer"
                          >
                            <span>{col}</span>
                            <ArrowUpDown
                              className={cn(
                                "w-3 h-3",
                                sortKey === col ? "text-indigo-600" : "text-slate-400"
                              )}
                            />
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/80">
                        {columns.map((col) => {
                          const rawVal = row[col];
                          const firHref = resolveFirHref(row, col, rawVal);
                          return (
                            <td
                              key={col}
                              className="px-3 py-2 text-slate-700 whitespace-nowrap max-w-[260px] truncate"
                              title={formatCellValue(rawVal)}
                            >
                              {firHref ? (
                                <Link
                                  href={firHref}
                                  className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-medium"
                                >
                                  <span>{formatCellValue(rawVal)}</span>
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                </Link>
                              ) : (
                                formatCellValue(rawVal)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : (
            <div className="bg-slate-950 text-slate-100 p-3 text-xs font-mono space-y-2 overflow-x-auto max-h-72">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-indigo-300 mb-1">
                  Executed PostgreSQL (Read-Only)
                </div>
                <pre className="whitespace-pre-wrap break-words text-emerald-300">{message.sql}</pre>
              </div>
              {rows.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-indigo-300 mb-1">
                    Returned Rows Preview
                  </div>
                  <pre className="whitespace-pre-wrap break-words text-slate-300">
                    {JSON.stringify(rows, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
