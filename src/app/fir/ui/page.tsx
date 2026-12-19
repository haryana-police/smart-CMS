"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  ArrowUpDown,
  Clock,
  GripVertical,
  MapPin,
  Phone,
  Search,
  UserCheck,
} from "lucide-react";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { getAuthoritativeTrackingState, isFirVisibleToUser } from "@/lib/firIntegrity";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatDate } from "@/lib/utils";
import type { FIRItem } from "@/types";
import PartBWorkspace from "@/components/fir/PartBWorkspace";

type UiTab = "part-a" | "part-b";
type SortKey = "firNumber" | "firDate" | "policeStation" | "status";

const DEFAULT_PAGE_SIZE = 200;
const PAGE_SIZE_OPTIONS = [25, 50, 100, 200, 300, 500];

const PART_B_STATES = new Set(["PART_B_PARTIAL", "PART_B_UNDER_CHECKING", "PART_B_REOPEN"]);

// FIR numbers are written as FIR/<serial>/<year>. Sorting the raw string mixes
// years and zero-padded serials, so sort by the record's year and numeric serial.
function firSerialNumber(value: unknown): number {
  const groups = String(value ?? "").match(/\d+/g) || [];
  return groups.length ? Number(groups[0]) : 0;
}

// Date alone ignores the registration time, leaving same-day FIRs in insertion
// order. Combine date + fixed-width time so the workflow matches the register.
function firDateTimeKey(fir: Pick<FIRItem, "firDate" | "firTime">): string {
  return `${fir.firDate || ""} ${(fir.firTime || "00:00").padStart(5, "0")}`;
}

/**
 * Part A = every case still in the Part A workflow: under investigation and not
 * yet moved to Partial / Under checking / Re-open, and not completed. Older rows
 * carry no trackingState at all (or an importer value such as "ACTIVE"), so the
 * authoritative state is derived exactly like the rest of the app does.
 */
function partAFirs(records: FIRItem[]): FIRItem[] {
  return records.filter((fir) => {
    const state = getAuthoritativeTrackingState(fir);
    return state !== "COMPLETED" && !PART_B_STATES.has(state);
  });
}

const COLUMNS: { key: string; label: string; sortKey?: SortKey; width: string; align?: string }[] = [
  { key: "firNumber", label: "FIR No.", sortKey: "firNumber", width: "w-[11%]" },
  { key: "policeStation", label: "Police Station", sortKey: "policeStation", width: "w-[13%]" },
  { key: "dateTime", label: "Date & Time", sortKey: "firDate", width: "w-[11%]" },
  { key: "complainant", label: "Complainant / Informant", width: "w-[15%]" },
  { key: "actsPlace", label: "Acts, Sections & Place", width: "w-[17%]" },
  { key: "status", label: "Status", sortKey: "status", width: "w-[12%]" },
  { key: "io", label: "Investigating Officer (IO)", width: "w-[13%]" },
  { key: "action", label: "Action", width: "w-[8%]", align: "text-right" },
];

function PartATable({ query, onQueryChange }: { query: string; onQueryChange: (value: string) => void }) {
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const [records, setRecords] = useState<FIRItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setPageSize(25);
    }
  }, []);
  const [sortKey, setSortKey] = useState<SortKey>("firDate");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    setLoading(true);
    try {
      const visible = firService
        .getAllFirs()
        .filter((fir) => isFirVisibleToUser(currentUser, fir));
      setRecords(partAFirs(visible));
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const rows = !needle
      ? records
      : records.filter((fir) =>
          [
            fir.firNumber,
            fir.policeStation,
            fir.district,
            fir.complainantName,
            fir.complainantMobile,
            fir.incidentPlace,
            fir.actsAndSections,
            fir.assignedIoName,
            fir.status,
          ]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(needle))
        );
    return [...rows].sort((left, right) => {
      let result: number;
      if (sortKey === "firNumber") {
        result =
          (Number(left.firYear) || 0) - (Number(right.firYear) || 0) ||
          firSerialNumber(left.firNumber) - firSerialNumber(right.firNumber);
      } else if (sortKey === "firDate") {
        result =
          firDateTimeKey(left).localeCompare(firDateTimeKey(right)) ||
          firSerialNumber(left.firNumber) - firSerialNumber(right.firNumber);
      } else {
        const value = (record: FIRItem) =>
          String(sortKey === "policeStation" ? record.policeStation || "" : record.status || "");
        result = value(left).localeCompare(value(right), undefined, { numeric: true });
      }
      return sortDirection === "asc" ? result : -result;
    });
  }, [records, query, sortKey, sortDirection]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pageCount);
  const rows = filtered.slice((current - 1) * pageSize, current * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDirection((direction) => (direction === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "firDate" || key === "firNumber" ? "desc" : "asc");
    }
    setPage(1);
  };

  return (
    <div className="space-y-3">
      {loading ? (
        <p role="status" className="p-6 text-center text-xs text-slate-500">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="p-6 text-center text-xs text-slate-500">
          {query ? "No Part A cases match this search." : "No Part A cases in your scope."}
        </p>
      ) : (
        <>
          {/* Mobile Cards (< md) */}
          <div className="hidden space-y-2.5">
            {rows.map((fir) => (
              <div key={fir.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-2xs space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/fir/${encodeURIComponent(fir.id)}`}
                    className="font-mono text-xs font-extrabold text-red-700 hover:underline"
                  >
                    {fir.firNumber}
                  </Link>
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      fir.status === "UNDER_INVESTIGATION"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : fir.status === "CHARGESHEET_FILED"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                        : fir.status === "CLOSURE_REPORT_FILED"
                        ? "border-blue-200 bg-blue-50 text-blue-800"
                        : "border-slate-200 bg-slate-100 text-slate-800"
                    }`}
                  >
                    {fir.mainStatus || String(fir.status || "").replaceAll("_", " ")}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{fir.policeStation || "—"}</div>
                    <div className="text-[11px] text-slate-600 truncate">Complainant: {fir.complainantName || "—"}</div>
                  </div>
                  <div className="text-right text-[11px] font-semibold text-slate-600 shrink-0 whitespace-nowrap">
                    <div>{formatDate(fir.firDate)}</div>
                    <div className="text-[10px] text-slate-400">{fir.firTime || "10:00"} hrs</div>
                  </div>
                </div>
                {fir.actsAndSections && (
                  <div className="text-[11px] text-slate-700 line-clamp-2">
                    <span className="font-bold text-slate-900">Sections: </span>
                    {fir.actsAndSections}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <span className="text-[11px] font-bold text-blue-800 truncate">
                    IO: {fir.assignedIoName || "Unassigned"}
                  </span>
                  <Link
                    href={`/fir/${encodeURIComponent(fir.id)}`}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 shrink-0"
                  >
                    Open <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>

          <div className="block cms-fir-table overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
            <div className="overflow-x-auto">
          <table className="w-full min-w-[1240px] table-fixed border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-700">
                {COLUMNS.map((column) => (
                  <th key={column.key} className={`${column.width} px-4 py-3 ${column.align || ""}`}>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1">
                        <GripVertical className="h-3 w-3 shrink-0 text-slate-400" />
                        {column.sortKey ? (
                          <button
                            type="button"
                            onClick={() => toggleSort(column.sortKey as SortKey)}
                            className="inline-flex items-center gap-1 text-left uppercase"
                            title={`Sort by ${column.label}`}
                          >
                            {t(column.label)}
                            <ArrowUpDown className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="uppercase">{t(column.label)}</span>
                        )}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((fir) => (
                <tr key={fir.id} className="align-top hover:bg-slate-50/70">
                  <td className="px-4 py-3 align-top">
                    <Link
                      href={`/fir/${encodeURIComponent(fir.id)}`}
                      className="font-mono text-xs font-bold text-red-700 hover:text-red-900 hover:underline"
                    >
                      {fir.firNumber}
                    </Link>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="text-xs font-semibold leading-tight text-slate-800">
                      {fir.policeStation || "—"}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <div className="font-semibold text-slate-800">{formatDate(fir.firDate)}</div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                      <Clock className="h-3 w-3 text-slate-400" />
                      <span>{fir.firTime || "10:00"} hrs</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="font-bold text-slate-900">{fir.complainantName || "—"}</div>
                    {fir.complainantMobile && (
                      <div className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                        <Phone className="h-3 w-3" />
                        {fir.complainantMobile}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 align-top">
                    <div className="line-clamp-2 text-xs font-bold text-slate-800">
                      {fir.actsAndSections || "—"}
                    </div>
                    {fir.incidentPlace && (
                      <div className="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-500">
                        <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                        <span className="truncate">{fir.incidentPlace}</span>
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                        fir.status === "UNDER_INVESTIGATION"
                          ? "border-amber-200 bg-amber-50 text-amber-800"
                          : fir.status === "CHARGESHEET_FILED"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : fir.status === "CLOSURE_REPORT_FILED"
                          ? "border-blue-200 bg-blue-50 text-blue-800"
                          : "border-slate-200 bg-slate-100 text-slate-800"
                      }`}
                    >
                      {fir.mainStatus || String(fir.status || "").replaceAll("_", " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3 align-top">
                    {fir.assignedIoName ? (
                      <div>
                        <div className="flex items-center gap-1 font-bold text-slate-800">
                          <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                          <span>{fir.assignedIoName}</span>
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {formatPoliceRank(fir.assignedIoRank) || "IO"}{" "}
                          {fir.assignedIoBeltNumber ? `(${fir.assignedIoBeltNumber})` : ""}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-500">Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right align-top">
                    <Link
                      href={`/fir/${encodeURIComponent(fir.id)}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Open <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
        </>
      )}

      {filtered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
              aria-label="Rows per page"
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#003366]"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
            <span className="ml-2">
              Showing {(current - 1) * pageSize + 1}–{Math.min(current * pageSize, filtered.length)} of {filtered.length}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={current <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous
            </button>
            <span className="font-medium text-slate-700">
              Page {current} of {pageCount}
            </span>
            <button
              type="button"
              disabled={current >= pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function UiContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState("");
  // `section` picks the UI sub-page (chosen from the sidebar: UI → Part A / Part B);
  // the inner Part B tabs keep their own `tab` parameter (PARTIAL / UNDER_CHECKING /
  // REOPEN) so both can coexist in the URL.
  const requested = searchParams?.get("section");
  const tab: UiTab = requested === "part-b" ? "part-b" : "part-a";

  return (
    <div className="min-[441px]:max-[765px]:relative mx-auto max-w-7xl space-y-3 min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900">
              {t("FIR वर्कफ़्लो", "FIR Workflow")}
            </h1>
            <span className="hidden lg:inline-block rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold text-slate-700 shadow-2xs">
              {tab === "part-a" ? "Part A" : "Part B"}
            </span>
          </div>
          {/* Sub-tabs switcher for < 1024px (when sidebar is hidden) */}
          <div className="flex lg:hidden items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <Link
              href="/fir/ui?section=part-a"
              className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                tab === "part-a"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Part A
            </Link>
            <Link
              href="/fir/ui?section=part-b"
              className={`rounded-md px-2.5 py-1 text-xs font-bold transition-colors ${
                tab === "part-b"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Part B
            </Link>
          </div>
          {/* Part B renders its sub-tabs into this slot (see PartBWorkspace). */}
          <div id="partb-chips-slot" className="flex flex-wrap items-center gap-2" />
        </div>
        <div className="max-[440px]:relative flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto">
          {tab === "part-a" && (
            <label className="relative block w-full sm:w-80">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("Search FIR number, station, complainant, IO")}
                aria-label="Search Part A cases"
                className="h-10 sm:h-9 w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
              />
            </label>
          )}
          {/* Part B renders its search + date range into this slot. */}
          <div id="partb-tools-slot" className="flex flex-1 flex-wrap items-center justify-end gap-2" />
        </div>
      </div>

      {tab === "part-a" ? <PartATable query={search} onQueryChange={setSearch} /> : <PartBWorkspace />}
    </div>
  );
}

export default function FirUiPage() {
  return (
    <React.Suspense
      fallback={<div className="p-8 text-center text-xs text-slate-500">Loading UI…</div>}
    >
      <UiContent />
    </React.Suspense>
  );
}
