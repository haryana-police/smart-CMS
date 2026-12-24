"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X, ArrowRightLeft, UserCheck, History, Building2, CheckCircle2, Loader2 } from "lucide-react";
import type { RecordTransfer } from "@/lib/recordCustody";
import { sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import {
  classifyUnitCategory,
  getUnitCategoryOptions,
  formatRoleBadge,
  type HrmsUnitCategoryKey,
  type HierarchyUnit,
} from "@/lib/unitHierarchy";

export interface SupervisoryTransferTarget {
  kind: "FIR" | "COMPLAINT";
  id: string;
  reference: string;
  policeStation?: string;
  district?: string;
  currentOfficerName?: string;
  recordTransfers?: RecordTransfer[];
}

interface SupervisoryTransferModalProps {
  isOpen: boolean;
  mode: "TRANSFER" | "ASSIGN_IO";
  target: SupervisoryTransferTarget | null;
  units: HierarchyUnit[];
  defaultDistrict?: string;
  onClose: () => void;
  onSuccess: () => void;
}

const isSpOfficeName = (name?: string) => /\bsp\s*office\b/i.test(name || "");

export function SupervisoryTransferModal({
  isOpen,
  mode,
  target,
  units,
  defaultDistrict,
  onClose,
  onSuccess,
}: SupervisoryTransferModalProps) {
  const [tab, setTab] = useState<"ACTION" | "HISTORY">("ACTION");
  const [selectedCategory, setSelectedCategory] = useState<HrmsUnitCategoryKey | "">("");
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [officers, setOfficers] = useState<Array<{ id: string; name: string; rank?: string; pno?: string; role?: string }>>([]);
  const [officersLoading, setOfficersLoading] = useState(false);
  const [selectedOfficerId, setSelectedOfficerId] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const districtUnits = useMemo(() => {
    const dist = (target?.district || defaultDistrict || "").trim().toLowerCase();
    const list = dist ? units.filter((u) => u.district.trim().toLowerCase() === dist) : units;
    return list.length > 0 ? list : units;
  }, [units, target?.district, defaultDistrict]);

  const categoryOptions = useMemo(
    () => getUnitCategoryOptions(target?.district || defaultDistrict || ""),
    [target?.district, defaultDistrict]
  );

  const filteredUnits = useMemo(() => {
    if (!selectedCategory) return [];
    return districtUnits.filter((u) => classifyUnitCategory(u) === selectedCategory);
  }, [districtUnits, selectedCategory]);

  useEffect(() => {
    if (!isOpen || !target) return;
    setTab("ACTION");
    setError("");
    setSelectedOfficerId("");
    setReason(
      mode === "ASSIGN_IO"
        ? "IO assigned / changed by supervisory authority."
        : "Administrative transfer ordered by SP / supervisory authority."
    );

    if (mode === "ASSIGN_IO" && !isSpOfficeName(target.policeStation)) {
      const current = districtUnits.find(
        (u) => u.name.trim().toLowerCase() === (target.policeStation || "").trim().toLowerCase()
      );
      setSelectedCategory(current ? classifyUnitCategory(current) : "");
      setSelectedUnitId(current?.id || "");
    } else {
      // Transfer mode OR file currently at SP Office: force explicit unit type + unit selection.
      setSelectedCategory("");
      setSelectedUnitId("");
    }
  }, [isOpen, mode, target, districtUnits]);

  const selectedUnit = useMemo(
    () => districtUnits.find((u) => u.id === selectedUnitId) || null,
    [districtUnits, selectedUnitId]
  );

  useEffect(() => {
    if (!isOpen || !selectedUnit) {
      setOfficers([]);
      setSelectedOfficerId("");
      return;
    }
    let cancelled = false;
    setOfficersLoading(true);
    setSelectedOfficerId("");
    const params = new URLSearchParams({
      purpose: "transfer",
      station: selectedUnit.name,
      district: selectedUnit.district,
    });
    fetch(`/api/fir/io-roster?${params.toString()}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.officers) ? (data.officers as Array<{ id: string; name: string; rank?: string; pno?: string; role?: string }>) : [];
        setOfficers(sortOfficersByRankAndName(list));
      })
      .catch(() => {
        if (!cancelled) setOfficers([]);
      })
      .finally(() => {
        if (!cancelled) setOfficersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedUnit, mode]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnit) {
      setError("Please select a Station / Office.");
      return;
    }
    if (!selectedOfficerId) {
      setError(
        mode === "ASSIGN_IO"
          ? "Please select an IO to assign."
          : "Please select an IO / SHO / Incharge to mark this file to."
      );
      return;
    }
    if (!reason.trim()) {
      setError("Please enter a transfer / assignment reason.");
      return;
    }
    const officer = officers.find((o) => o.id === selectedOfficerId);
    if (!officer) {
      setError("Selected officer is no longer available.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/record-transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "direct",
          kind: target.kind,
          recordId: target.id,
          destinationId: selectedUnit.id,
          reason: reason.trim(),
          markedTo: {
            id: officer.id,
            name: officer.name,
            role: officer.role,
            rank: officer.rank,
            pno: officer.pno,
          },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Could not save transfer. Please try again.");
        setSaving(false);
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setError("Network error while saving transfer.");
    } finally {
      setSaving(false);
    }
  };

  const history = [...(target.recordTransfers || [])].reverse();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b192c] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === "TRANSFER" ? (
              <ArrowRightLeft className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h3 className="text-sm font-bold leading-tight truncate">
                {mode === "TRANSFER" ? "Transfer File" : "Assign / Change IO"} — {target.reference}
              </h3>
              <p className="text-[11px] text-slate-300 truncate">
                Current: {target.policeStation || "SP Office"}
                {target.currentOfficerName ? ` • ${target.currentOfficerName}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-5 pt-3 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setTab("ACTION")}
            className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              tab === "ACTION"
                ? "border-[#203c88] text-[#203c88]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            {mode === "TRANSFER" ? "Transfer & Mark" : "Assign IO"}
          </button>
          <button
            type="button"
            onClick={() => setTab("HISTORY")}
            className={`px-3 py-1.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1 cursor-pointer ${
              tab === "HISTORY"
                ? "border-[#203c88] text-[#203c88]"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History ({history.length})</span>
          </button>
        </div>

        {tab === "ACTION" ? (
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {error && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                <span>Unit Type / Category *</span>
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => {
                  setSelectedCategory(e.target.value as HrmsUnitCategoryKey | "");
                  setSelectedUnitId("");
                  setSelectedOfficerId("");
                }}
                className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white focus:ring-2 focus:ring-[#203c88]"
              >
                <option value="">Select Unit Type</option>
                {categoryOptions.map((cat) => (
                  <option key={cat.key} value={cat.key}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Station / Unit *</span>
              </label>
              <select
                value={selectedUnitId}
                onChange={(e) => setSelectedUnitId(e.target.value)}
                disabled={!selectedCategory}
                className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 focus:ring-2 focus:ring-[#203c88]"
              >
                <option value="">
                  {!selectedCategory ? "Select Unit Type first" : "Select Station / Unit"}
                </option>
                {filteredUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name} ({unit.district})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {mode === "ASSIGN_IO" ? "Select IO *" : "Mark To (IO / SHO / Incharge) *"}
                </span>
              </label>
              <select
                value={selectedOfficerId}
                onChange={(e) => setSelectedOfficerId(e.target.value)}
                disabled={!selectedUnit || officersLoading}
                className="w-full h-10 px-3 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white disabled:bg-slate-100 focus:ring-2 focus:ring-[#203c88]"
              >
                <option value="">
                  {!selectedUnit
                    ? "Select Station / Office first"
                    : officersLoading
                    ? "Loading officers..."
                    : officers.length === 0
                    ? "No officers found"
                    : "Select officer"}
                </option>
                {officers.map((officer) => {
                  const roleBadge = formatRoleBadge(officer.role, selectedCategory);
                  return (
                    <option key={officer.id} value={officer.id}>
                      {officer.name}
                      {officer.rank ? ` (${officer.rank})` : ""}
                      {roleBadge ? ` — ${roleBadge}` : ""}
                      {officer.pno ? ` [${officer.pno}]` : ""}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Order Note *
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white focus:ring-2 focus:ring-[#203c88]"
                placeholder="Enter transfer / assignment reason..."
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-bold rounded-lg bg-[#203c88] text-white hover:bg-[#1a3170] disabled:opacity-60 flex items-center gap-1.5 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>{mode === "TRANSFER" ? "Confirm Transfer" : "Assign IO"}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="p-5 max-h-80 overflow-y-auto space-y-2.5">
            {history.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No transfer history recorded yet.
              </p>
            ) : (
              history.map((h) => (
                <div
                  key={h.id}
                  className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {h.from.name} → {h.to.name}
                    </span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                      {h.status}
                    </span>
                  </div>
                  {h.markedTo && (
                    <p className="text-slate-700">
                      <strong>Marked To:</strong> {h.markedTo.name}
                      {h.markedTo.rank ? ` (${h.markedTo.rank})` : ""}
                    </p>
                  )}
                  <p className="text-slate-600">{h.reason}</p>
                  <p className="text-[10px] text-slate-400">
                    {h.requestedByName || h.requestedBy} •{" "}
                    {new Date(h.requestedAt).toLocaleString("en-IN")}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
