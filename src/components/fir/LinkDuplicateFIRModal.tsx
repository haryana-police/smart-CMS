"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  Link2,
  Unlink,
  Search,
  CheckCircle,
  ChevronDown,
  FileText,
  Shield,
} from "lucide-react";
import { FIRItem, ComplaintItem } from "@/types";
import { persistentFirService as firService, firPersistence } from "@/services/persistentFirService";
import { ComplaintService } from "@/services/complaintService";
import { useAuth } from "@/context/AuthContext";
import { formatDate } from "@/lib/utils";

interface LinkDuplicateFIRModalProps {
  isOpen: boolean;
  onClose: () => void;
  firs: FIRItem[];
  onSuccess: (result: { primary: FIRItem; targets: FIRItem[] }) => void;
  preSelectedFirId?: string;
}

const LINK_CATEGORIES = [
  { key: "DUPLICATE", label: "Duplicate FIR", desc: "Same occurrence (Babubhai doctrine)" },
  { key: "CROSS", label: "Cross-FIR", desc: "Counter cases / mutual altercation" },
  { key: "CONNECTED", label: "Connected Matter", desc: "Same syndicate / conspiracy" },
] as const;

const REASON_PRESETS = [
  "Identical place, time, and incident reported; clubbed under Babubhai doctrine",
  "Mutual cross-cases registered by rival groups arising out of the same altercation",
  "Common interstate crime syndicate and recovered property linked across these cases",
  "Judicial order / SP direction directing joint trial or simultaneous investigation",
];

export function LinkDuplicateFIRModal({
  isOpen,
  onClose,
  firs,
  onSuccess,
  preSelectedFirId,
}: LinkDuplicateFIRModalProps) {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState<"LINK" | "RECORDS">("LINK");

  // Primary Lead FIR (searchable dropdown)
  const [primaryFirId, setPrimaryFirId] = useState<string>(preSelectedFirId || "");
  const [primarySearch, setPrimarySearch] = useState("");
  const [isPrimaryOpen, setIsPrimaryOpen] = useState(false);

  // Target FIRs & Complaints (tabs + searchable multi-select dropdown)
  const [targetTab, setTargetTab] = useState<"FIRS" | "COMPLAINTS">("FIRS");
  const [targetFirIds, setTargetFirIds] = useState<string[]>([]);
  const [targetFirSearch, setTargetFirSearch] = useState("");
  const [targetComplaintIds, setTargetComplaintIds] = useState<string[]>([]);
  const [targetComplaintSearch, setTargetComplaintSearch] = useState("");
  const [isTargetOpen, setIsTargetOpen] = useState(false);

  const [availableComplaints, setAvailableComplaints] = useState<ComplaintItem[]>([]);
  const [crossFirs, setCrossFirs] = useState<FIRItem[]>([]);
  const [isLoadingComplaints, setIsLoadingComplaints] = useState(false);
  const [targetDistrict, setTargetDistrict] = useState("");
  const [targetStation, setTargetStation] = useState("");
  const [availableDistricts, setAvailableDistricts] = useState<string[]>([]);
  const [stationsByDistrict, setStationsByDistrict] = useState<Record<string, string[]>>({});
  const [allStations, setAllStations] = useState<string[]>([]);

  // Linkage settings
  const [linkType, setLinkType] = useState<"DUPLICATE" | "CROSS" | "CONNECTED">("DUPLICATE");
  const [reason, setReason] = useState(REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState("");
  const [officerName, setOfficerName] = useState(currentUser?.name || "Station House Officer");

  // Linked Records / Delink tab
  const [manageSelectedId, setManageSelectedId] = useState<string>(preSelectedFirId || "");
  const [delinkConfirmKey, setDelinkConfirmKey] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const primaryRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);

  // Sync pre-selection
  useEffect(() => {
    if (preSelectedFirId) {
      setPrimaryFirId(preSelectedFirId);
      setManageSelectedId(preSelectedFirId);
    }
  }, [preSelectedFirId]);

  // Sync active user
  useEffect(() => {
    if (currentUser?.name) {
      setOfficerName(
        `${currentUser.name} (${currentUser.rankDisplay || currentUser.roleDisplay || "Officer"})`
      );
    }
  }, [currentUser, isOpen]);

  // Load Haryana-wide FIRs & Complaints for cross-station linking (minimal summary fields only)
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadCrossTargets = async () => {
      setIsLoadingComplaints(true);
      try {
        const params = new URLSearchParams({ limit: "100" });
        if (targetDistrict) params.set("district", targetDistrict);
        if (targetStation) params.set("policeStation", targetStation);
        const firParams = new URLSearchParams(params);
        firParams.set("type", "FIR");
        if (targetFirSearch.trim()) firParams.set("q", targetFirSearch.trim());
        const cmpParams = new URLSearchParams(params);
        cmpParams.set("type", "COMPLAINT");
        if (targetComplaintSearch.trim()) cmpParams.set("q", targetComplaintSearch.trim());

        const [firRes, cmpRes] = await Promise.all([
          fetch(`/api/links/search?${firParams.toString()}`, { cache: "no-store" }),
          fetch(`/api/links/search?${cmpParams.toString()}`, { cache: "no-store" }),
        ]);
        if (firRes.ok && active) {
          const data = await firRes.json();
          if (Array.isArray(data.districts)) setAvailableDistricts(data.districts);
          if (data.stationsByDistrict) setStationsByDistrict(data.stationsByDistrict);
          if (Array.isArray(data.allStations)) setAllStations(data.allStations);
          const mapped: FIRItem[] = (data.items || []).map((item: any) => ({
            id: item.id,
            firNumber: item.firNumber || item.number,
            cmsFirNumber: item.cmsFirNumber,
            complainantName: item.complainantName || "",
            policeStation: item.policeStation || "",
            district: item.district || "",
            firDate: item.date || "",
            createdAt: item.date || "",
          })) as FIRItem[];
          setCrossFirs(mapped);
        }
        if (cmpRes.ok && active) {
          const data = await cmpRes.json();
          const mapped: ComplaintItem[] = (data.items || []).map((item: any) => ({
            id: item.id,
            complaintNumber: item.number,
            complainantName: item.complainantName || "",
            policeStation: item.policeStation || "",
            district: item.district || "",
            incidentPlace: item.policeStation ? `${item.policeStation}${item.district ? `, ${item.district}` : ""}` : item.district || "",
            createdAt: item.date || "",
          })) as ComplaintItem[];
          setAvailableComplaints(mapped);
        }
      } catch (err) {
        console.error("Failed to load cross-station targets for FIR linking:", err);
      } finally {
        if (active) setIsLoadingComplaints(false);
      }
    };
    const timer = setTimeout(loadCrossTargets, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, targetFirSearch, targetComplaintSearch, targetDistrict, targetStation]);

  // Close dropdowns on outside click
  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (primaryRef.current && !primaryRef.current.contains(e.target as Node)) {
        setIsPrimaryOpen(false);
      }
      if (targetRef.current && !targetRef.current.contains(e.target as Node)) {
        setIsTargetOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Escape key closes open dropdown first, then modal
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isPrimaryOpen) {
        setIsPrimaryOpen(false);
        return;
      }
      if (isTargetOpen) {
        setIsTargetOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, isPrimaryOpen, isTargetOpen, onClose]);

  const primaryFir = useMemo(
    () => firs.find((f) => f.id === primaryFirId || f.firNumber === primaryFirId),
    [firs, primaryFirId]
  );

  // Filter Primary FIRs (live search)
  const filteredPrimaryFirs = useMemo(() => {
    const q = primarySearch.trim().toLowerCase();
    if (!q) return firs;
    return firs.filter((f) => {
      const d = formatDate(f.firDate || f.createdAt).toLowerCase();
      return (
        f.firNumber?.toLowerCase().includes(q) ||
        f.cmsFirNumber?.toLowerCase().includes(q) ||
        f.complainantName?.toLowerCase().includes(q) ||
        f.policeStation?.toLowerCase().includes(q) ||
        f.actsAndSections?.toLowerCase().includes(q) ||
        d.includes(q)
      );
    });
  }, [firs, primarySearch]);

  // Combined FIR pool (local register + Haryana-wide cross-station search results)
  const targetFirsPool = useMemo(() => {
    const byId = new Map<string, FIRItem>();
    for (const f of crossFirs) byId.set(f.id, f);
    for (const f of firs) {
      if (!byId.has(f.id)) byId.set(f.id, f);
    }
    return Array.from(byId.values());
  }, [crossFirs, firs]);

  // Filter Target FIRs (exclude primary FIR & strictly match selected District/PS)
  const filteredTargetFirs = useMemo(() => {
    const q = targetFirSearch.trim().toLowerCase();
    const dFilter = targetDistrict.trim().toLowerCase();
    const sFilter = targetStation.trim().toLowerCase();
    const list = targetFirsPool.filter((f) => {
      if (f.id === primaryFir?.id) return false;
      if (dFilter && (f.district || "").trim().toLowerCase() !== dFilter) return false;
      if (sFilter && (f.policeStation || "").trim().toLowerCase() !== sFilter) return false;
      return true;
    });
    if (!q) return list;
    return list.filter((f) => {
      const d = formatDate(f.firDate || f.createdAt).toLowerCase();
      return (
        f.firNumber?.toLowerCase().includes(q) ||
        f.cmsFirNumber?.toLowerCase().includes(q) ||
        f.complainantName?.toLowerCase().includes(q) ||
        f.policeStation?.toLowerCase().includes(q) ||
        f.district?.toLowerCase().includes(q) ||
        f.actsAndSections?.toLowerCase().includes(q) ||
        d.includes(q)
      );
    });
  }, [targetFirsPool, primaryFir, targetFirSearch, targetDistrict, targetStation]);

  // Filter Target Complaints (live search)
  const filteredTargetComplaints = useMemo(() => {
    const q = targetComplaintSearch.trim().toLowerCase();
    if (!q) return availableComplaints;
    return availableComplaints.filter((c) => {
      const d = formatDate(c.createdAt).toLowerCase();
      return (
        c.complaintNumber?.toLowerCase().includes(q) ||
        c.complainantName?.toLowerCase().includes(q) ||
        c.incidentPlace?.toLowerCase().includes(q) ||
        d.includes(q)
      );
    });
  }, [availableComplaints, targetComplaintSearch]);

  const selectedTargetFirs = useMemo(
    () => targetFirsPool.filter((f) => targetFirIds.includes(f.id) && f.id !== primaryFir?.id),
    [targetFirsPool, targetFirIds, primaryFir]
  );

  const selectedTargetComplaints = useMemo(
    () => availableComplaints.filter((c) => targetComplaintIds.includes(c.id)),
    [availableComplaints, targetComplaintIds]
  );

  const toggleTargetFir = (id: string) => {
    setTargetFirIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleTargetComplaint = (id: string) => {
    setTargetComplaintIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  // FIRs with any active link (FIR or Complaint)
  const firsWithLinks = useMemo(
    () =>
      firs.filter(
        (f) =>
          (f.linkedFirsList && f.linkedFirsList.length > 0) ||
          (f.linkedComplaintsList && f.linkedComplaintsList.length > 0)
      ),
    [firs]
  );

  const manageFir = useMemo(() => {
    if (!manageSelectedId) return firsWithLinks[0] || firs[0];
    return firs.find((f) => f.id === manageSelectedId || f.firNumber === manageSelectedId) || firs[0];
  }, [firs, firsWithLinks, manageSelectedId]);

  const mapToComplaintLinkType = (
    type: "DUPLICATE" | "CROSS" | "CONNECTED"
  ): "DUPLICATE" | "CROSS" | "RELATED" => {
    if (type === "DUPLICATE") return "DUPLICATE";
    if (type === "CROSS") return "CROSS";
    return "RELATED";
  };

  const handleLinkSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!primaryFir) {
      alert("Please select a Primary Lead FIR.");
      return;
    }
    if (selectedTargetFirs.length === 0 && selectedTargetComplaints.length === 0) {
      alert("Please select at least one target FIR or Complaint to link.");
      return;
    }

    const finalReason =
      LINK_CATEGORIES.find((cat) => cat.key === linkType)?.desc ||
      "Linked via Link / Delink FIR & Complaints";

    setSubmitting(true);
    try {
      // 1. Link selected FIRs mutually (Haryana-wide server-side atomic API)
      for (const targetFir of selectedTargetFirs) {
        const resp = await fetch("/api/links/mutual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "LINK",
            primaryKind: "FIR",
            primaryId: primaryFir.id,
            targetKind: "FIR",
            targetId: targetFir.id,
            linkType,
            reason: finalReason,
          }),
        });
        if (!resp.ok) {
          const errBody = await resp.json().catch(() => ({}));
          throw new Error(errBody.error || `Failed to link FIR ${targetFir.cmsFirNumber || targetFir.firNumber}`);
        }
      }

      // 2. Link selected Complaints mutually (Haryana-wide server-side atomic API)
      for (const cmp of selectedTargetComplaints) {
        const resp = await fetch("/api/links/mutual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "LINK",
            primaryKind: "FIR",
            primaryId: primaryFir.id,
            targetKind: "COMPLAINT",
            targetId: cmp.id,
            linkType,
            reason: finalReason,
          }),
        });
        if (!resp.ok) {
          const errBody = await resp.json().catch(() => ({}));
          throw new Error(errBody.error || `Failed to link complaint ${cmp.complaintNumber}`);
        }
      }

      await firPersistence.refresh().catch(() => {});
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("complaints_updated"));
      }

      const parts: string[] = [];
      if (selectedTargetFirs.length > 0) parts.push(`${selectedTargetFirs.length} FIR(s)`);
      if (selectedTargetComplaints.length > 0)
        parts.push(`${selectedTargetComplaints.length} Complaint(s)`);
      setToast(
        `FIR ${primaryFir.cmsFirNumber || primaryFir.firNumber} successfully linked with ${parts.join(" and ")} (${linkType}).`
      );
      onSuccess({ primary: primaryFir, targets: selectedTargetFirs });

      setTimeout(() => {
        setToast(null);
        onClose();
      }, 1500);
    } catch (err: any) {
      alert(`Error: ${err.message || "Failed to link records"}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelinkFir = async (targetFirNumber: string, targetFirId: string) => {
    if (!manageFir) return;
    setSubmitting(true);
    try {
      const resp = await fetch("/api/links/mutual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DELINK",
          primaryKind: "FIR",
          primaryId: manageFir.id,
          targetKind: "FIR",
          targetId: targetFirId || targetFirNumber,
          reason: "Delinked on officer directive",
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to delink FIR");
      }
      await firPersistence.refresh().catch(() => {});
      setToast(`FIR ${manageFir.firNumber} and ${targetFirNumber} have been delinked.`);
      setDelinkConfirmKey(null);
      onSuccess({ primary: manageFir, targets: [] });
      setTimeout(() => setToast(null), 2000);
    } catch (err: any) {
      alert(`Error: ${err.message || "Failed to delink FIR"}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelinkComplaint = async (complaintNumber: string, complaintId?: string) => {
    if (!manageFir) return;
    setSubmitting(true);
    try {
      const resp = await fetch("/api/links/mutual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "DELINK",
          primaryKind: "FIR",
          primaryId: manageFir.id,
          targetKind: "COMPLAINT",
          targetId: complaintId || complaintNumber,
          reason: "Delinked on officer directive",
        }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to delink complaint");
      }
      await firPersistence.refresh().catch(() => {});
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("complaints_updated"));
      }
      setToast(`Complaint ${complaintNumber} has been delinked from FIR ${manageFir.firNumber}.`);
      setDelinkConfirmKey(null);
      onSuccess({ primary: manageFir, targets: [] });
      setTimeout(() => setToast(null), 2000);
    } catch (err: any) {
      alert(`Error: ${err.message || "Failed to delink complaint"}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const totalSelectedTargets = selectedTargetFirs.length + selectedTargetComplaints.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4"
    >
      <div className="relative w-full max-w-3xl max-h-[88dvh] sm:max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in-50 zoom-in-95">
        {/* Mode Tabs + Close Button */}
        <div className="bg-slate-100 border-b border-slate-200 px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 shrink-0">
          <div className="bg-white p-1 rounded-xl border border-slate-200 flex items-center gap-1 shadow-2xs w-full max-w-md">
            <button
              type="button"
              onClick={() => setTab("LINK")}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                tab === "LINK"
                  ? "bg-purple-700 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Link FIR / Complaints</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("RECORDS")}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                tab === "RECORDS"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Unlink className="w-3.5 h-3.5" />
              <span>Linked Records ({firsWithLinks.length})</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-600 hover:text-slate-900 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Toast */}
        {toast && (
          <div className="mx-4 mt-3 p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center gap-2 text-emerald-900 text-xs font-bold shrink-0">
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Scrollable Body (min-h-0 is critical for flex scrolling!) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {tab === "LINK" ? (
            <form id="link-duplicate-fir-form" onSubmit={handleLinkSubmit} className="space-y-4">
              {/* 1. Primary Lead FIR (Label + Searchable Dropdown Inline) */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3" ref={primaryRef}>
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap shrink-0">
                  1. Select Primary Lead FIR <span className="text-red-500">*</span>
                </label>

                <div className="relative flex-1 min-w-0">
                  <div
                    onClick={() => setIsPrimaryOpen(true)}
                    className="w-full min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-purple-500 focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-600 shadow-2xs"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      {primaryFir ? (
                        <div className="flex items-center gap-2 truncate">
                          <span className="font-mono font-bold text-xs text-purple-900 bg-purple-100 px-2 py-0.5 rounded shrink-0">
                            {primaryFir.cmsFirNumber || primaryFir.firNumber}
                          </span>
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {primaryFir.complainantName || "Unknown"}
                          </span>
                          <span className="text-[11px] text-slate-500 font-mono truncate hidden sm:inline">
                            • {formatDate(primaryFir.firDate || primaryFir.createdAt)}
                          </span>
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={primarySearch}
                          onChange={(e) => {
                            setPrimarySearch(e.target.value);
                            setIsPrimaryOpen(true);
                          }}
                          onFocus={() => setIsPrimaryOpen(true)}
                          placeholder="Search by FIR number, complainant, station, or date..."
                          className="w-full text-xs text-slate-900 placeholder:text-slate-400 bg-transparent !border-0 !shadow-none !ring-0 !outline-none focus:!border-0 focus:!ring-0 focus:!outline-none !p-0"
                        />
                      )}
                    </div>

                    {primaryFir && !preSelectedFirId ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPrimaryFirId("");
                          setPrimarySearch("");
                          setIsPrimaryOpen(true);
                        }}
                        className="text-xs text-slate-500 hover:text-red-600 font-bold px-2 py-0.5 rounded cursor-pointer shrink-0"
                      >
                        Change
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsPrimaryOpen((prev) => !prev);
                        }}
                        className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1 shrink-0"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform ${isPrimaryOpen ? "rotate-180" : ""}`}
                        />
                      </button>
                    )}
                  </div>

                  {isPrimaryOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5">
                      {filteredPrimaryFirs.length === 0 ? (
                        <div className="p-3 text-center text-xs text-slate-500">No FIRs found</div>
                      ) : (
                        filteredPrimaryFirs.map((f) => (
                          <div
                            key={f.id}
                            onClick={() => {
                              setPrimaryFirId(f.id);
                              setTargetFirIds((prev) => prev.filter((id) => id !== f.id));
                              setIsPrimaryOpen(false);
                              setPrimarySearch("");
                            }}
                            className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                              f.id === primaryFirId
                                ? "bg-purple-50 text-purple-900 font-bold border border-purple-200"
                                : "hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            <div className="space-y-0.5 truncate pr-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-purple-800 bg-purple-100/70 px-1.5 py-0.5 rounded">
                                  {f.cmsFirNumber || f.firNumber}
                                </span>
                                <span className="font-bold text-slate-900 truncate">
                                  {f.complainantName || "Unknown"}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {f.policeStation || "N/A"}
                              </div>
                            </div>
                            <div className="text-right text-[10px] text-slate-500 font-mono shrink-0">
                              {formatDate(f.firDate || f.createdAt)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Target FIRs & Complaints (Tabs + Searchable Multi-Select Dropdown) */}
              <div className="relative" ref={targetRef}>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      2. Select Target FIRs / Complaints <span className="text-red-500">*</span>
                    </label>
                    <span className="text-[11px] font-normal text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200 whitespace-nowrap">
                      multiple can be selected
                    </span>
                  </div>
                  {totalSelectedTargets > 0 && (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      {totalSelectedTargets} selected
                    </span>
                  )}
                </div>

                {/* District & Police Station Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                  <select
                    value={targetDistrict}
                    onChange={(e) => {
                      setTargetDistrict(e.target.value);
                      setTargetStation("");
                    }}
                    aria-label="Filter by District"
                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 cursor-pointer"
                  >
                    <option value="">All Districts</option>
                    {availableDistricts.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                  <select
                    value={targetStation}
                    onChange={(e) => setTargetStation(e.target.value)}
                    aria-label="Filter by Police Station"
                    className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-600 cursor-pointer"
                  >
                    <option value="">All Police Stations</option>
                    {(targetDistrict ? stationsByDistrict[targetDistrict] || [] : allStations).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Inline Row: Tabs + Search Box / Dropdown Trigger */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-2">
                  {/* Tabs */}
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200 w-fit shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setTargetTab("FIRS");
                        setIsTargetOpen(true);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        targetTab === "FIRS"
                          ? "bg-white text-purple-800 shadow-2xs border border-purple-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Shield className="w-3.5 h-3.5" />
                      <span>FIRs</span>
                      {selectedTargetFirs.length > 0 && (
                        <span className="px-1.5 py-0.2 bg-purple-600 text-white rounded-full text-[10px] font-bold">
                          {selectedTargetFirs.length}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTargetTab("COMPLAINTS");
                        setIsTargetOpen(true);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                        targetTab === "COMPLAINTS"
                          ? "bg-white text-blue-800 shadow-2xs border border-blue-200"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Complaints</span>
                      {selectedTargetComplaints.length > 0 && (
                        <span className="px-1.5 py-0.2 bg-blue-600 text-white rounded-full text-[10px] font-bold">
                          {selectedTargetComplaints.length}
                        </span>
                      )}
                    </button>
                  </div>

                  {/* Search Box / Dropdown Trigger */}
                  <div
                    onClick={() => setIsTargetOpen(true)}
                    className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-purple-500 focus-within:ring-2 focus-within:ring-purple-500/20 focus-within:border-purple-600 shadow-2xs"
                  >
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <input
                        type="text"
                        value={targetTab === "FIRS" ? targetFirSearch : targetComplaintSearch}
                        onChange={(e) => {
                          if (targetTab === "FIRS") setTargetFirSearch(e.target.value);
                          else setTargetComplaintSearch(e.target.value);
                          setIsTargetOpen(true);
                        }}
                        onFocus={() => setIsTargetOpen(true)}
                        placeholder={
                          targetTab === "FIRS"
                            ? "Search target FIRs by FIR number, complainant, station, or date..."
                            : "Search target complaints by number, name, place, or date..."
                        }
                        className="w-full text-xs text-slate-900 placeholder:text-slate-400 bg-transparent !border-0 !shadow-none !ring-0 !outline-none focus:!border-0 focus:!ring-0 focus:!outline-none !p-0"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsTargetOpen((prev) => !prev);
                      }}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1 shrink-0"
                    >
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${isTargetOpen ? "rotate-180" : ""}`}
                      />
                    </button>
                  </div>
                </div>

                {/* Selected Pills */}
                {(selectedTargetFirs.length > 0 || selectedTargetComplaints.length > 0) && (
                  <div className="flex flex-wrap gap-1.5 p-2 mb-2 bg-slate-50 border border-slate-200 rounded-xl max-h-24 overflow-y-auto">
                    {selectedTargetFirs.map((sf) => (
                      <span
                        key={`fir-${sf.id}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-purple-300 text-purple-900 rounded-lg text-xs font-semibold shadow-2xs"
                      >
                        <span className="text-[10px] font-bold uppercase text-purple-700 bg-purple-50 px-1 rounded">
                          FIR
                        </span>
                        <span className="font-mono font-bold text-purple-800">
                          {sf.cmsFirNumber || sf.firNumber}
                        </span>
                        {sf.complainantName && (
                          <span className="text-slate-700 max-w-[110px] truncate">
                            ({sf.complainantName})
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleTargetFir(sf.id)}
                          className="text-slate-400 hover:text-red-600 ml-0.5 p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                    {selectedTargetComplaints.map((sc) => (
                      <span
                        key={`cmp-${sc.id}`}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-blue-300 text-blue-900 rounded-lg text-xs font-semibold shadow-2xs"
                      >
                        <span className="text-[10px] font-bold uppercase text-blue-700 bg-blue-50 px-1 rounded">
                          CMP
                        </span>
                        <span className="font-mono font-bold text-blue-700">
                          {sc.complaintNumber}
                        </span>
                        <span className="text-slate-700 max-w-[110px] truncate">
                          ({sc.complainantName})
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleTargetComplaint(sc.id)}
                          className="text-slate-400 hover:text-red-600 ml-0.5 p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setTargetFirIds([]);
                        setTargetComplaintIds([]);
                      }}
                      className="text-[11px] text-red-600 hover:underline font-bold px-2 py-1 self-center cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                )}

                {/* Target Multi-Select Dropdown */}
                {isTargetOpen && targetTab === "FIRS" && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5">
                    <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-purple-50/70 rounded-t-lg sticky top-0">
                      <span className="text-[11px] font-bold text-purple-800 uppercase tracking-wider">
                        {filteredTargetFirs.length} FIR(s) available
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTargetOpen(false)}
                        className="text-xs bg-purple-700 hover:bg-purple-800 font-bold px-3 py-1 rounded-md text-white cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    {filteredTargetFirs.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">No FIRs found</div>
                    ) : (
                      filteredTargetFirs.map((f) => {
                        const isSelected = targetFirIds.includes(f.id);
                        return (
                          <div
                            key={f.id}
                            onClick={() => toggleTargetFir(f.id)}
                            className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                              isSelected
                                ? "bg-purple-50/90 text-purple-900 font-bold border border-purple-300"
                                : "hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 pr-2">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                className="w-4 h-4 text-purple-600 rounded border-slate-300 cursor-pointer shrink-0"
                              />
                              <div className="space-y-0.5 truncate">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-purple-800 bg-purple-100/80 px-1.5 py-0.5 rounded">
                                    {f.cmsFirNumber || f.firNumber}
                                  </span>
                                  <span className="font-bold text-slate-900 truncate">
                                    {f.complainantName || "Unknown"}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {f.policeStation || "N/A"}
                                </div>
                              </div>
                            </div>
                            <div className="text-right text-[10px] text-slate-500 font-mono shrink-0">
                              {formatDate(f.firDate || f.createdAt)}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {isTargetOpen && targetTab === "COMPLAINTS" && (
                  <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5">
                    <div className="px-3 py-1.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-blue-50/70 rounded-t-lg sticky top-0">
                      <span className="text-[11px] font-bold text-blue-800 uppercase tracking-wider">
                        {isLoadingComplaints
                          ? "Loading complaints..."
                          : `${filteredTargetComplaints.length} complaint(s) available`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsTargetOpen(false)}
                        className="text-xs bg-blue-600 hover:bg-blue-700 font-bold px-3 py-1 rounded-md text-white cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                    {isLoadingComplaints ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        Loading complaints...
                      </div>
                    ) : filteredTargetComplaints.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        No complaints found
                      </div>
                    ) : (
                      filteredTargetComplaints.map((c) => {
                        const isSelected = targetComplaintIds.includes(c.id);
                        return (
                          <div
                            key={c.id}
                            onClick={() => toggleTargetComplaint(c.id)}
                            className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                              isSelected
                                ? "bg-blue-50/90 text-blue-900 font-bold border border-blue-300"
                                : "hover:bg-slate-50 text-slate-800"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 pr-2">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => {}}
                                className="w-4 h-4 text-blue-600 rounded border-slate-300 cursor-pointer shrink-0"
                              />
                              <div className="space-y-0.5 truncate">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-bold text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded">
                                    {c.complaintNumber}
                                  </span>
                                  <span className="font-bold text-slate-900 truncate">
                                    {c.complainantName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 truncate">
                                  {c.incidentPlace || "N/A"}
                                </div>
                              </div>
                            </div>
                            <div className="text-right text-[10px] text-slate-500 font-mono shrink-0">
                              {formatDate(c.createdAt)}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* 3. Link Type (Inline Radio Buttons) */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700 whitespace-nowrap shrink-0">
                  3. Relationship Type <span className="text-red-500">*</span>
                </label>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  {LINK_CATEGORIES.map((cat) => (
                    <label
                      key={cat.key}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer select-none"
                    >
                      <input
                        type="radio"
                        name="fir-link-type"
                        value={cat.key}
                        checked={linkType === cat.key}
                        onChange={() => setLinkType(cat.key)}
                        className="w-4 h-4 accent-purple-700 cursor-pointer"
                      />
                      <span>{cat.label}</span>
                    </label>
                  ))}
                </div>
              </div>

            </form>
          ) : (
            /* Linked Records / Delink Tab */
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Select FIR to manage linked cases:
                </label>
                <select
                  value={manageFir?.id || ""}
                  onChange={(e) => {
                    setManageSelectedId(e.target.value);
                    setDelinkConfirmKey(null);
                  }}
                  className="w-full sm:w-auto px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold"
                >
                  {firs.map((f) => {
                    const total =
                      (f.linkedFirsList?.length || 0) + (f.linkedComplaintsList?.length || 0);
                    return (
                      <option key={f.id} value={f.id}>
                        {f.cmsFirNumber || f.firNumber} ({total} link{total === 1 ? "" : "s"})
                      </option>
                    );
                  })}
                </select>
              </div>

              {manageFir &&
              (!manageFir.linkedFirsList || manageFir.linkedFirsList.length === 0) &&
              (!manageFir.linkedComplaintsList || manageFir.linkedComplaintsList.length === 0) ? (
                <div className="p-6 text-center text-slate-500 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                  No linked FIRs or Complaints found for {manageFir.cmsFirNumber || manageFir.firNumber}.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-white overflow-hidden">
                  {manageFir?.linkedFirsList?.map((item) => {
                    const rowKey = `fir:${item.firId}`;
                    return (
                      <div
                        key={item.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200">
                              FIR
                            </span>
                            <span className="font-mono font-bold text-xs text-purple-900">
                              {item.cmsFirNumber || item.firNumber}
                            </span>
                            <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded text-[10px] font-bold">
                              {item.linkType}
                            </span>
                            {item.complainantName && (
                              <span className="text-slate-600 text-[11px]">
                                ({item.complainantName})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{item.reason}</div>
                        </div>

                        {delinkConfirmKey === rowKey ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleDelinkFir(item.firNumber, item.firId)}
                              disabled={submitting}
                              className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-[11px] font-bold hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setDelinkConfirmKey(null)}
                              className="px-2 py-1 text-slate-600 hover:text-slate-800 text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDelinkConfirmKey(rowKey)}
                            className="px-2.5 py-1 text-red-600 hover:bg-red-50 border border-red-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>Delink</span>
                          </button>
                        )}
                      </div>
                    );
                  })}

                  {manageFir?.linkedComplaintsList?.map((item) => {
                    const rowKey = `cmp:${item.complaintId || item.complaintNumber}`;
                    return (
                      <div
                        key={item.id}
                        className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                              Complaint
                            </span>
                            <span className="font-mono font-bold text-xs text-blue-900">
                              {item.complaintNumber}
                            </span>
                            <span className="px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded text-[10px] font-bold">
                              {item.linkType}
                            </span>
                            {item.complainantName && (
                              <span className="text-slate-600 text-[11px]">
                                ({item.complainantName})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">{item.reason}</div>
                        </div>

                        {delinkConfirmKey === rowKey ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleDelinkComplaint(item.complaintNumber, item.complaintId)
                              }
                              disabled={submitting}
                              className="px-2.5 py-1 bg-red-600 text-white rounded-lg text-[11px] font-bold hover:bg-red-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setDelinkConfirmKey(null)}
                              className="px-2 py-1 text-slate-600 hover:text-slate-800 text-[11px] cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDelinkConfirmKey(rowKey)}
                            className="px-2.5 py-1 text-red-600 hover:bg-red-50 border border-red-200 rounded-lg text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Unlink className="w-3 h-3" />
                            <span>Delink</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky Footer (Always visible) */}
        {tab === "LINK" && (
          <div className="px-4 sm:px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <span className="text-slate-500 text-[11px]">
              {totalSelectedTargets > 0
                ? `Linking ${selectedTargetFirs.length} FIR(s) & ${selectedTargetComplaints.length} Complaint(s) mutually.`
                : "Select at least one FIR or Complaint to link."}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="link-duplicate-fir-form"
                disabled={submitting || !primaryFir || totalSelectedTargets === 0}
                className="px-5 py-2 text-xs rounded-xl bg-[#0b192c] hover:bg-slate-800 text-white font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-2 shadow-md"
              >
                <Link2 className="w-3.5 h-3.5 text-purple-300" />
                <span>
                  {submitting ? "Linking..." : `Confirm Linking (${totalSelectedTargets})`}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
