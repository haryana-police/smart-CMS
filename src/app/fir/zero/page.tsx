"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Plus,
  ChevronDown,
  Check,
  ArrowLeftRight,
  FileCheck2,
  X,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { isFirVisibleToUser } from "@/lib/firIntegrity";
import {
  ZERO_FIR_STATUS_OPTIONS,
  formatZeroFirStatusBadge,
  isZeroFirRecord,
  zeroFirStatusForStation,
  type ZeroFirDisplayStatus,
} from "@/lib/zeroFir";
import type { FIRItem } from "@/types";
import { Button } from "@/components/ui/button";
import { TransferTimeline } from "@/components/common/TransferTimeline";

export default function ZeroFirRegisterPage() {
  const { currentUser } = useAuth();
  const router = useRouter();

  const [firs, setFirs] = useState<FIRItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatuses, setSelectedStatuses] = useState<ZeroFirDisplayStatus[]>([]);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const statusMenuRef = useRef<HTMLDivElement | null>(null);

  // Transfer modal state
  const [transferTarget, setTransferTarget] = useState<FIRItem | null>(null);
  const [transferSearch, setTransferSearch] = useState("");
  const [transferDropdownOpen, setTransferDropdownOpen] = useState(false);
  const [transferModalTab, setTransferModalTab] = useState<"TRANSFER" | "HISTORY">("TRANSFER");
  const [timelineCount, setTimelineCount] = useState(0);
  const [transferType, setTransferType] = useState<"INTRA_STATE" | "OUT_OF_STATE">("INTRA_STATE");
  const [targetState, setTargetState] = useState("Haryana");
  const [targetDistrict, setTargetDistrict] = useState("");
  const [targetPs, setTargetPs] = useState("");
  const [targetAddress, setTargetAddress] = useState("");
  const [transferRemarks, setTransferRemarks] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [stateStations, setStateStations] = useState<{
    districts: string[];
    byDistrict: Record<string, string[]>;
  }>({ districts: [], byDistrict: {} });

  const loadZeroFirs = async () => {
    setLoading(true);
    try {
      let all = firService.getAllFirs();
      const res = await fetch("/api/fir/records?view=summary", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.records)) {
          all = data.records as FIRItem[];
        }
      }
      const zeroOnly = all.filter(
        (f) => isZeroFirRecord(f) && isFirVisibleToUser(currentUser, f)
      );
      setFirs(zeroOnly);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadZeroFirs();
    const onUpdate = () => void loadZeroFirs();
    window.addEventListener("firs_updated", onUpdate);
    return () => window.removeEventListener("firs_updated", onUpdate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, currentUser?.stationName, currentUser?.district, currentUser?.role]);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (statusMenuRef.current && !statusMenuRef.current.contains(e.target as Node)) {
        setStatusMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [statusMenuOpen]);

  useEffect(() => {
    if (!transferTarget) return;
    fetch("/api/fir/zero/stations")
      .then((res) => (res.ok ? res.json() : { districts: [], byDistrict: {} }))
      .then((data) => {
        setStateStations({
          districts: Array.isArray(data?.districts) ? data.districts : [],
          byDistrict: data?.byDistrict && typeof data.byDistrict === "object" ? data.byDistrict : {},
        });
      })
      .catch(() => {});
  }, [transferTarget]);

  const rows = useMemo(() => {
    return firs.map((fir) => ({
      fir,
      status: zeroFirStatusForStation(fir, currentUser?.stationName, currentUser?.district),
    }));
  }, [firs, currentUser?.stationName, currentUser?.district]);

  const statusCounts = useMemo(() => {
    const counts: Record<ZeroFirDisplayStatus, number> = {
      PENDING: 0,
      TRANSFERRED: 0,
      RECEIVED: 0,
      CONVERTED_TO_REGULAR: 0,
    };
    for (const r of rows) counts[r.status] += 1;
    return counts;
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter(({ fir, status }) => {
      if (selectedStatuses.length > 0 && !selectedStatuses.includes(status)) return false;
      if (!q) return true;
      const hay = [
        fir.firNumber,
        fir.complainantName,
        fir.actsAndSections,
        fir.policeStation,
        fir.district,
        fir.zeroFirTargetPs,
        fir.zeroFirTargetDistrict,
        fir.zeroFirTargetState,
        fir.zeroFirSourcePs,
        fir.convertedRegularFirNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, selectedStatuses, searchQuery]);

  const toggleStatus = (val: ZeroFirDisplayStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(val) ? prev.filter((item) => item !== val) : [...prev, val]
    );
  };

  const transferableRows = useMemo(
    () => rows.filter((r) => r.status === "PENDING" || r.status === "RECEIVED"),
    [rows]
  );

  const openTransferModal = (fir?: FIRItem) => {
    const picked = fir || transferableRows[0]?.fir || null;
    if (!picked) {
      setTransferError("No pending or received Zero FIR available to transfer.");
      return;
    }
    setTransferTarget(picked);
    setTransferSearch(`${picked.firNumber}${picked.complainantName ? ` — ${picked.complainantName}` : ""}`);
    setTransferDropdownOpen(false);
    setTransferType("INTRA_STATE");
    setTargetState("Haryana");
    setTargetDistrict("");
    setTargetPs("");
    setTargetAddress("");
    setTransferRemarks("");
    setTransferError("");
  };

  const submitTransfer = async () => {
    if (!transferTarget) return;
    if (!targetPs.trim()) {
      setTransferError("Please select or enter the target Police Station.");
      return;
    }
    setTransferring(true);
    setTransferError("");
    try {
      const res = await fetch("/api/fir/zero/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firId: transferTarget.id,
          transferType,
          targetState: transferType === "OUT_OF_STATE" ? targetState.trim() || "Other State" : "Haryana",
          targetDistrict: targetDistrict.trim() || undefined,
          targetPs: targetPs.trim(),
          targetAddress: targetAddress.trim() || undefined,
          remarks: transferRemarks.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTransferError(data?.error || "Transfer failed.");
        return;
      }
      setTransferTarget(null);
      await loadZeroFirs();
    } catch {
      setTransferError("Network error while transferring Zero FIR.");
    } finally {
      setTransferring(false);
    }
  };

  return (
    <div className="space-y-4 p-2 sm:p-4">
      {/* Header / Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Zero FIR No., Complainant, Section, PS..."
              className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-[#0b192c]/20 focus:border-[#0b192c]"
            />
          </div>

          {/* Multi-select Checkbox Status Filter Dropdown */}
          <div className="relative" ref={statusMenuRef}>
            <button
              type="button"
              onClick={() => setStatusMenuOpen((v) => !v)}
              className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-2 shadow-2xs cursor-pointer"
            >
              <span>
                {selectedStatuses.length === 0
                  ? "All Statuses"
                  : `${selectedStatuses.length} selected`}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {statusMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-50 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => setSelectedStatuses([])}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded border flex items-center justify-center ${
                      selectedStatuses.length === 0
                        ? "bg-[#0b192c] border-[#0b192c] text-white"
                        : "border-slate-300"
                    }`}
                  >
                    {selectedStatuses.length === 0 && <Check className="w-3 h-3" />}
                  </span>
                  <span className="flex-1 text-left">All Statuses</span>
                  <span className="text-[10px] font-mono text-slate-400">{rows.length}</span>
                </button>
                <div className="my-1 h-px bg-slate-100" />
                {ZERO_FIR_STATUS_OPTIONS.map((opt) => {
                  const checked = selectedStatuses.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleStatus(opt.value)}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center ${
                          checked
                            ? "bg-[#0b192c] border-[#0b192c] text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span className="flex-1 text-left">{opt.label}</span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {statusCounts[opt.value]}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadZeroFirs()}
            className="h-9 text-xs gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={transferableRows.length === 0}
            onClick={() => openTransferModal()}
            title={transferableRows.length === 0 ? "No pending or received Zero FIR to transfer" : "Transfer Zero FIR"}
            className="h-9 bg-[#1e3a8a] hover:bg-[#1e40af] text-white text-xs font-bold gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Transfer Zero FIR
          </Button>
          <Link href="/fir/register?zeroFir=true">
            <Button
              type="button"
              size="sm"
              className="h-9 bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Zero FIR
            </Button>
          </Link>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-[#0b192c] text-white uppercase text-[11px] tracking-wider">
              <tr>
                <th className="px-3 py-2.5 text-left">Zero FIR No.</th>
                <th className="px-3 py-2.5 text-left">Source PS</th>
                <th className="px-3 py-2.5 text-left">Date</th>
                <th className="px-3 py-2.5 text-left">Complainant &amp; Sections</th>
                <th className="px-3 py-2.5 text-left">Status / Target PS</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    Loading Zero FIR records...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No Zero FIR records found.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ fir, status }) => {
                  const badge = formatZeroFirStatusBadge(status);
                  const targetText = [
                    fir.zeroFirTargetPs || fir.actionTakenData?.transferredPs,
                    fir.zeroFirTargetDistrict || fir.actionTakenData?.transferredDistrict,
                    fir.zeroFirTransferType === "OUT_OF_STATE" ? fir.zeroFirTargetState : null,
                  ]
                    .filter(Boolean)
                    .join(", ");

                  return (
                    <tr key={fir.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-bold text-purple-900 whitespace-nowrap">
                        <Link
                          href={`/fir/zero/${encodeURIComponent(fir.id)}`}
                          className="hover:underline hover:text-purple-700 cursor-pointer"
                        >
                          {fir.firNumber}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        <div className="font-semibold">{fir.zeroFirSourcePs || fir.policeStation}</div>
                        <div className="text-[10px] text-slate-400">{fir.zeroFirSourceDistrict || fir.district}</div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-700 whitespace-nowrap">
                        {fir.firDate || "—"}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-bold text-slate-900">{fir.complainantName || "—"}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                          {fir.actsAndSections || "—"}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.badgeClass}`}
                        >
                          {badge.label}
                        </span>
                        {status === "TRANSFERRED" && targetText && (
                          <div className="text-[10px] text-slate-500 mt-1">
                            To: <span className="font-semibold text-slate-700">{targetText}</span>
                            {fir.zeroFirTransferType === "OUT_OF_STATE" && (
                              <span className="ml-1 text-amber-700 font-bold">(Out of State)</span>
                            )}
                          </div>
                        )}
                        {status === "CONVERTED_TO_REGULAR" && fir.convertedRegularFirNumber && (
                          <div className="text-[10px] text-emerald-700 font-mono font-bold mt-1">
                            → {fir.convertedRegularFirNumber}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {status === "PENDING" && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openTransferModal(fir)}
                              className="h-7 px-2.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold gap-1 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              Transfer
                            </Button>
                          )}
                          {status === "RECEIVED" && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => router.push(`/fir/register?fromZeroFir=${encodeURIComponent(fir.id)}`)}
                                className="h-7 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold gap-1 cursor-pointer"
                              >
                                <FileCheck2 className="w-3 h-3" />
                                Register
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openTransferModal(fir)}
                                className="h-7 px-2 text-[11px] font-semibold gap-1 cursor-pointer"
                              >
                                <ArrowLeftRight className="w-3 h-3" />
                                Transfer
                              </Button>
                            </>
                          )}
                          {status === "TRANSFERRED" && (
                            <span className="text-[11px] text-slate-400 font-medium">Forwarded</span>
                          )}
                          {status === "CONVERTED_TO_REGULAR" && (
                            <Link
                              href="/fir"
                              className="text-[11px] font-bold text-emerald-700 hover:underline"
                            >
                              View Regular FIR
                            </Link>
                          )}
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

      {/* Transfer Zero FIR Modal */}
      {transferTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[88vh]">
            {/* Tabs: Transfer | Transfer History Timeline */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-2 shrink-0">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={() => setTransferModalTab("TRANSFER")}
                  className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    transferModalTab === "TRANSFER"
                      ? "border-blue-600 text-blue-900 bg-white rounded-t-md"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Transfer Zero FIR
                </button>
                <button
                  type="button"
                  onClick={() => setTransferModalTab("HISTORY")}
                  className={`px-3 py-1.5 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    transferModalTab === "HISTORY"
                      ? "border-blue-600 text-blue-900 bg-white rounded-t-md"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  Transfer History ({timelineCount})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setTransferTarget(null)}
                aria-label="Close modal"
                className="w-8 h-8 mb-1 rounded-md hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center cursor-pointer transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {transferModalTab === "HISTORY" ? (
              <div className="p-4 overflow-y-auto flex-1">
                <TransferTimeline
                  kind="FIR"
                  onCountChange={setTimelineCount}
                  placeholder="Search Zero FIR / FIR no., station, district, officer, remarks..."
                />
              </div>
            ) : (
            <>
            <div className="p-4 space-y-3 text-xs overflow-y-auto flex-1">
              <div className="relative">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  1. Select Zero FIR from Register <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={transferSearch}
                    onFocus={() => setTransferDropdownOpen(true)}
                    onChange={(e) => {
                      setTransferSearch(e.target.value);
                      setTransferDropdownOpen(true);
                    }}
                    placeholder="Search Zero FIR no., complainant, or PS..."
                    className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-300 bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                  />
                  <button
                    type="button"
                    aria-label="Toggle Zero FIR list"
                    onClick={() => setTransferDropdownOpen((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <ChevronDown className={`w-3.5 h-3.5 transition-transform ${transferDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                </div>
                {transferDropdownOpen && (
                  <div className="absolute left-0 right-0 top-full mt-1 z-50 max-h-48 overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                    {transferableRows
                      .filter(({ fir }) => {
                        const q = transferSearch.trim().toLowerCase();
                        if (!q) return true;
                        const currentLabel = `${transferTarget.firNumber}${transferTarget.complainantName ? ` — ${transferTarget.complainantName}` : ""}`.toLowerCase();
                        if (q === currentLabel) return true;
                        return [fir.firNumber, fir.complainantName, fir.policeStation, fir.actsAndSections]
                          .filter(Boolean)
                          .join(" ")
                          .toLowerCase()
                          .includes(q);
                      })
                      .map(({ fir, status }) => {
                        const isSelected = transferTarget.id === fir.id;
                        return (
                          <button
                            key={fir.id}
                            type="button"
                            onClick={() => {
                              setTransferTarget(fir);
                              setTransferSearch(`${fir.firNumber}${fir.complainantName ? ` — ${fir.complainantName}` : ""}`);
                              setTransferDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 text-left hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer ${
                              isSelected ? "bg-blue-50/70" : ""
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-purple-900 text-xs">{fir.firNumber}</div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {fir.complainantName || "—"} · {fir.policeStation}
                              </div>
                            </div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border border-slate-200 bg-slate-50 text-slate-600 shrink-0">
                              {status === "RECEIVED" ? "Received" : "Pending"}
                            </span>
                          </button>
                        );
                      })}
                    {transferableRows.filter(({ fir }) => {
                      const q = transferSearch.trim().toLowerCase();
                      if (!q) return true;
                      const currentLabel = `${transferTarget.firNumber}${transferTarget.complainantName ? ` — ${transferTarget.complainantName}` : ""}`.toLowerCase();
                      if (q === currentLabel) return true;
                      return [fir.firNumber, fir.complainantName, fir.policeStation, fir.actsAndSections]
                        .filter(Boolean)
                        .join(" ")
                        .toLowerCase()
                        .includes(q);
                    }).length === 0 && (
                      <div className="px-3 py-3 text-center text-[11px] text-slate-500">
                        No matching Zero FIR found.
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-4 font-semibold text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={transferType === "INTRA_STATE"}
                    onChange={() => {
                      setTransferType("INTRA_STATE");
                      setTargetState("Haryana");
                      setTargetPs("");
                    }}
                  />
                  Within State (Haryana)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={transferType === "OUT_OF_STATE"}
                    onChange={() => {
                      setTransferType("OUT_OF_STATE");
                      setTargetState("");
                      setTargetDistrict("");
                      setTargetPs("");
                    }}
                  />
                  Out of State
                </label>
              </div>

              {transferType === "INTRA_STATE" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">District *</label>
                    <select
                      value={targetDistrict}
                      onChange={(e) => {
                        setTargetDistrict(e.target.value);
                        setTargetPs("");
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="">Select District</option>
                      {stateStations.districts.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Police Station *</label>
                    <select
                      value={targetPs}
                      onChange={(e) => setTargetPs(e.target.value)}
                      disabled={!targetDistrict}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs disabled:opacity-60"
                    >
                      <option value="">Select Police Station</option>
                      {(stateStations.byDistrict[targetDistrict] || []).map((ps) => (
                        <option key={ps} value={ps}>
                          {ps}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">State *</label>
                      <input
                        type="text"
                        value={targetState}
                        onChange={(e) => setTargetState(e.target.value)}
                        placeholder="e.g. Delhi / Rajasthan"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">District</label>
                      <input
                        type="text"
                        value={targetDistrict}
                        onChange={(e) => setTargetDistrict(e.target.value)}
                        placeholder="Target District"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Police Station *</label>
                    <input
                      type="text"
                      value={targetPs}
                      onChange={(e) => setTargetPs(e.target.value)}
                      placeholder="Target Police Station Name"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">PS Address / Details</label>
                    <textarea
                      rows={2}
                      value={targetAddress}
                      onChange={(e) => setTargetAddress(e.target.value)}
                      placeholder="Full address, memo number, or forwarding details..."
                      className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  value={transferRemarks}
                  onChange={(e) => setTransferRemarks(e.target.value)}
                  placeholder="Optional reason or forwarding note..."
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              {transferError && (
                <p className="text-xs font-semibold text-red-600">{transferError}</p>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTransferTarget(null)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={transferring}
                onClick={() => void submitTransfer()}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
              >
                {transferring ? "Transferring..." : "Confirm Transfer"}
              </Button>
            </div>
            </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
