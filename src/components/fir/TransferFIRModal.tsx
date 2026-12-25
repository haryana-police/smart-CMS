"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  X,
  ArrowRightLeft,
  Building2,
  MapPin,
  Search,
  CheckCircle,
  Calendar,
  Clock,
  Send,
  History,
  CheckSquare,
  Square,
  ChevronRight,
} from "lucide-react";
import { FIRItem, FIRTransferRecord } from "@/types";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { useAuth } from "@/context/AuthContext";
import { isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import {
  classifyUnitCategory,
  getUnitCategoryOptions,
  formatRoleBadge,
  type HrmsUnitCategoryKey,
  type HierarchyUnit,
} from "@/lib/unitHierarchy";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { formatDate, getTodayIsoIST } from "@/lib/utils";

interface TransferFIRModalProps {
  isOpen: boolean;
  onClose: () => void;
  firs: FIRItem[];
  onSuccess: (updatedFirs: FIRItem[]) => void;
  preSelectedFirId?: string;
}

const INTER_STATE_LIST = [
  "Delhi (NCT)",
  "Punjab",
  "Rajasthan",
  "Uttar Pradesh",
  "Chandigarh (UT)",
  "Himachal Pradesh",
  "Uttarakhand",
  "Madhya Pradesh",
  "Bihar",
  "Maharashtra",
  "Gujarat",
  "Jammu and Kashmir",
  "Ladakh",
  "West Bengal",
  "Karnataka",
  "Telangana",
  "Andhra Pradesh",
  "Tamil Nadu",
  "Kerala",
  "Odisha",
  "Jharkhand",
  "Chhattisgarh",
  "Assam",
  "Goa",
  "Other State / UT",
];

const STATUTORY_GROUNDS = [
  "Zero FIR Transfer u/s 173(1) BNSS, 2023",
  "Jurisdiction Transfer u/s 197–209 BNSS, 2023",
  "Order of Hon'ble Supreme Court / High Court",
  "Takeover by CBI / NIA / Interstate Special Cell",
  "Administrative Transfer under DGP Coordination",
];

interface FirDestItem {
  targetState: string;
  targetDistrict: string;
  targetPoliceStation: string;
}

export function TransferFIRModal({
  isOpen,
  onClose,
  firs,
  onSuccess,
  preSelectedFirId,
}: TransferFIRModalProps) {
  const { currentUser } = useAuth();
  const [tab, setTab] = useState<"TRANSFER" | "HISTORY">("TRANSFER");

  // Multi-selection of FIRs
  const [selectedFirIds, setSelectedFirIds] = useState<string[]>(() =>
    preSelectedFirId ? [preSelectedFirId] : []
  );
  const [searchFirNo, setSearchFirNo] = useState("");
  const [searchYear, setSearchYear] = useState(() => String(new Date().getFullYear()));
  const [searchedFirs, setSearchedFirs] = useState<FIRItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Destination Mode: "SAME" or "DIFFERENT"
  const [destMode, setDestMode] = useState<"SAME" | "DIFFERENT">("SAME");

  // Common destination (if same)
  const [commonState, setCommonState] = useState(INTER_STATE_LIST[0]);
  const [commonDistrict, setCommonDistrict] = useState("");
  const [commonStation, setCommonStation] = useState("");

  // Individual destinations per FIR: { [firId]: FirDestItem }
  const [perFirDest, setPerFirDest] = useState<Record<string, FirDestItem>>({});

  // Transfer metadata
  const [ground, setGround] = useState(STATUTORY_GROUNDS[0]);
  const [orderNumber, setOrderNumber] = useState("");
  const [dispatchDate, setDispatchDate] = useState(() => getTodayIsoIST());
  const [transferredBy, setTransferredBy] = useState(currentUser?.name || "Station House Officer (SHO)");

  // SP / ASP / Unallotted DSP: Same District 3-step cascading direct transfer
  const canDirectTransfer = isSpOrUnallottedDsp(currentUser);
  const [transferScope, setTransferScope] = useState<"SAME_DISTRICT" | "INTER_STATE">(() =>
    isSpOrUnallottedDsp(currentUser) ? "SAME_DISTRICT" : "INTER_STATE"
  );
  const [recordTransferUnits, setRecordTransferUnits] = useState<HierarchyUnit[]>([]);
  const [selectedUnitCategory, setSelectedUnitCategory] = useState<HrmsUnitCategoryKey | "">("");
  const [destOfficers, setDestOfficers] = useState<Array<{ id: string; name: string; rank?: string; pno?: string; role?: string }>>([]);
  const [destOfficersLoading, setDestOfficersLoading] = useState(false);
  const [selectedMarkedOfficerId, setSelectedMarkedOfficerId] = useState("");

  useEffect(() => {
    if (isOpen && canDirectTransfer) {
      setTransferScope("SAME_DISTRICT");
    } else if (isOpen && !canDirectTransfer) {
      setTransferScope("INTER_STATE");
    }
  }, [isOpen, canDirectTransfer]);

  useEffect(() => {
    if (!isOpen || !canDirectTransfer) return;
    fetch("/api/record-transfers?unitsOnly=1", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && Array.isArray(data.units)) {
          setRecordTransferUnits(data.units);
        }
      })
      .catch(() => {});
  }, [isOpen, canDirectTransfer]);

  const activeDistrict = (currentUser?.district || "Panipat").trim();

  const districtUnitsForHierarchy = useMemo(() => {
    const dist = activeDistrict.toLowerCase();
    return recordTransferUnits.filter(
      (u) => !dist || u.district.trim().toLowerCase() === dist
    );
  }, [recordTransferUnits, activeDistrict]);

  const unitCategoryOptions = useMemo(
    () => getUnitCategoryOptions(activeDistrict),
    [activeDistrict]
  );

  const liveDistrictStationOptions = useMemo(() => {
    if (canDirectTransfer && selectedUnitCategory) {
      return districtUnitsForHierarchy
        .filter((u) => classifyUnitCategory(u) === selectedUnitCategory)
        .map((u) => u.name);
    }
    return Array.from(new Set(districtUnitsForHierarchy.map((u) => u.name)));
  }, [canDirectTransfer, selectedUnitCategory, districtUnitsForHierarchy]);

  useEffect(() => {
    if (!isOpen || !canDirectTransfer || transferScope !== "SAME_DISTRICT" || !commonStation) {
      setDestOfficers([]);
      setSelectedMarkedOfficerId("");
      return;
    }
    let cancelled = false;
    setDestOfficersLoading(true);
    setSelectedMarkedOfficerId("");
    const params = new URLSearchParams({
      purpose: "transfer",
      station: commonStation,
      district: activeDistrict,
    });
    fetch(`/api/fir/io-roster?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { officers: [] }))
      .then((data) => {
        if (!cancelled) {
          setDestOfficers(sortOfficersByRankAndName(Array.isArray(data?.officers) ? data.officers : []));
        }
      })
      .catch(() => {
        if (!cancelled) setDestOfficers([]);
      })
      .finally(() => {
        if (!cancelled) setDestOfficersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, canDirectTransfer, transferScope, commonStation, activeDistrict]);

  // History & toast
  const [historyList, setHistoryList] = useState<FIRTransferRecord[]>([]);
  const [historySearch, setHistorySearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Sync pre-selection
  useEffect(() => {
    if (preSelectedFirId) {
      setSelectedFirIds((prev) => (prev.includes(preSelectedFirId) ? prev : [preSelectedFirId, ...prev]));
    }
  }, [preSelectedFirId]);

  // Sync active user
  useEffect(() => {
    if (currentUser?.name) {
      setTransferredBy(
        `${currentUser.name} (${currentUser.rankDisplay || currentUser.roleDisplay || "Officer"})`
      );
    }
  }, [currentUser, isOpen]);

  // Default order number
  useEffect(() => {
    if (!orderNumber) {
      const rnd = Math.floor(100 + Math.random() * 900);
      const distCode = (currentUser?.district || "HYP")
        .replace(/[^A-Za-z]/g, "")
        .slice(0, 3)
        .toUpperCase() || "HYP";
      setOrderNumber(`SP/${distCode}/TRF/2026/${rnd}`);
    }
  }, [orderNumber, currentUser?.district]);

  useEscapeKey(isOpen, onClose);

  // Load history
  const loadHistory = () => {
    try {
      const list = firService.getTransferHistory();
      setHistoryList(list);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadHistory();
    }
  }, [isOpen, tab]);

  // Search FIRs by FIR No. and Year
  const handleSearch = () => {
    const sNum = searchFirNo.trim();
    const sYear = searchYear.trim();

    if (!sNum && !sYear) {
      alert("कृपया FIR No. या Year दर्ज करें (Please enter FIR No. or Year to search).");
      return;
    }

    const results = firs.filter((f) => {
      const fNum = (f.firNumber || "").trim().toLowerCase();
      // Year check if specified
      if (sYear) {
        const matchesYear =
          (f.firYear && String(f.firYear) === sYear) ||
          fNum.includes(sYear) ||
          (f.firDate && f.firDate.includes(sYear));
        if (!matchesYear) return false;
      }

      // FIR number check if specified
      if (sNum) {
        const cleanSNum = sNum.replace(/^fir[/-]?/i, "").trim().toLowerCase();
        if (fNum.includes(sNum.toLowerCase()) || fNum.includes(cleanSNum)) return true;

        const sNumInt = parseInt(cleanSNum, 10);
        if (!isNaN(sNumInt)) {
          const parts = fNum.split(/[/ -]/);
          for (const p of parts) {
            const pInt = parseInt(p, 10);
            if (!isNaN(pInt) && pInt === sNumInt) {
              return true;
            }
          }
        }

        if (f.complainantName && f.complainantName.toLowerCase().includes(cleanSNum)) return true;
        return false;
      }

      return true;
    });

    setSearchedFirs(results);
    setHasSearched(true);
  };

  const selectedFirs = useMemo(() => {
    return firs.filter((f) => selectedFirIds.includes(f.id) || selectedFirIds.includes(f.firNumber));
  }, [firs, selectedFirIds]);

  // Selection toggle
  const toggleFir = (id: string) => {
    setSelectedFirIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Sync perFirDest
  useEffect(() => {
    setPerFirDest((prev) => {
      const next = { ...prev };
      for (const id of selectedFirIds) {
        if (!next[id]) {
          next[id] = {
            targetState: commonState,
            targetDistrict: commonDistrict,
            targetPoliceStation: commonStation,
          };
        }
      }
      return next;
    });
  }, [selectedFirIds, commonState, commonDistrict, commonStation]);

  const updateIndividualDest = (firId: string, field: keyof FirDestItem, val: string) => {
    setPerFirDest((prev) => {
      const current = prev[firId] || {
        targetState: commonState,
        targetDistrict: commonDistrict,
        targetPoliceStation: commonStation,
      };
      return {
        ...prev,
        [firId]: {
          ...current,
          [field]: val,
        },
      };
    });
  };

  // Filtered history
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return historyList;
    return historyList.filter((item) => {
      return (
        item.firNumber.toLowerCase().includes(q) ||
        item.targetState.toLowerCase().includes(q) ||
        item.targetDistrict.toLowerCase().includes(q) ||
        item.targetPoliceStation.toLowerCase().includes(q) ||
        (item.complainantName?.toLowerCase().includes(q) ?? false) ||
        (item.orderNumber?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [historyList, historySearch]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFirIds.length === 0) {
      alert("कृपया कम से कम एक FIR चुनें (Please select at least one FIR).");
      return;
    }

    if (canDirectTransfer && transferScope === "SAME_DISTRICT") {
      if (!selectedUnitCategory) {
        alert("Please select Unit Type / Category.");
        return;
      }
      if (!commonStation.trim()) {
        alert("Please select Destination Station / Unit.");
        return;
      }
      const destUnit = recordTransferUnits.find(
        (u) =>
          u.name.trim().toLowerCase() === commonStation.trim().toLowerCase() &&
          (!activeDistrict || u.district.trim().toLowerCase() === activeDistrict.toLowerCase())
      );
      if (!destUnit) {
        alert("Selected destination station/unit could not be resolved. Please re-select.");
        return;
      }
      if (!selectedMarkedOfficerId) {
        alert("Please select an Officer / SHO / Incharge / IO to mark the FIR to.");
        return;
      }
      const markedOfficer = destOfficers.find((o) => o.id === selectedMarkedOfficerId);
      setSubmitting(true);
      try {
        const updatedList: FIRItem[] = [];
        for (const firId of selectedFirIds) {
          const rtRes = await fetch("/api/record-transfers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "direct",
              kind: "FIR",
              recordId: firId,
              destinationId: destUnit.id,
              reason: ground.trim(),
              markedTo: markedOfficer
                ? {
                    id: markedOfficer.id,
                    name: markedOfficer.name,
                    role: markedOfficer.role,
                    rank: markedOfficer.rank,
                    pno: markedOfficer.pno,
                  }
                : undefined,
            }),
          });
          const rtData = await rtRes.json().catch(() => ({}));
          if (!rtRes.ok) {
            throw new Error(rtData?.error || "Direct transfer failed.");
          }
          const orig = firs.find((f) => f.id === firId);
          if (orig) {
            updatedList.push({
              ...orig,
              policeStation: destUnit.name,
              district: destUnit.district || orig.district,
            });
          }
        }
        setToast(
          `${selectedFirIds.length} FIR(s) transferred to ${destUnit.name}${markedOfficer ? ` & marked to ${markedOfficer.name}` : ""}.`
        );
        loadHistory();
        onSuccess(updatedList);
        setTimeout(() => {
          setToast(null);
          onClose();
        }, 1200);
      } catch (err: any) {
        alert(`Error: ${err.message || "Failed to transfer FIR"}`);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (destMode === "SAME") {
      if (!commonDistrict.trim() || !commonStation.trim()) {
        alert("कृपया गंतव्य ज़िला एवं पुलिस स्टेशन दर्ज करें (Please enter District & Police Station).");
        return;
      }
    } else {
      for (const id of selectedFirIds) {
        const d = perFirDest[id];
        const f = firs.find((item) => item.id === id);
        if (!d?.targetDistrict?.trim() || !d?.targetPoliceStation?.trim()) {
          alert(`FIR ${f?.firNumber || id} के लिए ज़िला व पुलिस स्टेशन भरें।`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const updated = await firService.transferMultipleFirsInterState({
        firIds: selectedFirIds,
        firDestinations: destMode === "DIFFERENT" ? perFirDest : undefined,
        targetState: commonState,
        targetDistrict: commonDistrict.trim(),
        targetPoliceStation: commonStation.trim(),
        statutoryGround: ground,
        transferReason: ground,
        orderNumber: orderNumber.trim(),
        dispatchDate,
        transferredBy,
      });

      setToast(`${updated.length} FIR(s) सफलतापूर्वक स्थानांतरित की गईं।`);
      loadHistory();
      onSuccess(updated);

      setTimeout(() => {
        setToast(null);
        onClose();
      }, 1500);
    } catch (err: any) {
      alert(`Error: ${err.message || "Failed to transfer FIR"}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in-50">
      <div role="dialog" aria-modal="true" className="relative w-full max-w-[calc(100vw-1rem)] sm:max-w-3xl max-h-[92dvh] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-xs">
        {/* Minimalist Header */}
        <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-slate-900 text-white flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-amber-400 shrink-0" />
            <h2 className="text-sm font-bold tracking-tight text-white truncate">
              Transfer FIR (Inter-State Only)
            </h2>
          </div>

          <button
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 rounded-md hover:bg-white/10 text-white hover:text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Minimalist Tabs */}
        <div className="px-3.5 sm:px-5 pt-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTab("TRANSFER")}
              className={`px-3 py-1.5 text-xs font-bold rounded-t-md transition-all cursor-pointer ${
                tab === "TRANSFER"
                  ? "bg-white text-slate-900 border-t border-x border-slate-200 shadow-2xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Transfer FIR ({selectedFirIds.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("HISTORY")}
              className={`px-3 py-1.5 text-xs font-bold rounded-t-md transition-all cursor-pointer ${
                tab === "HISTORY"
                  ? "bg-white text-slate-900 border-t border-x border-slate-200 shadow-2xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Transfer History ({historyList.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">Haryana Police CMS</span>
        </div>

        {/* Toast */}
        {toast && (
          <div className="mx-5 mt-3 p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg text-xs flex items-center gap-2">
            <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="font-semibold">{toast}</span>
          </div>
        )}

        {/* Modal Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
          {tab === "TRANSFER" ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* 1. FIR Selection */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-800">
                    1. Select FIR(s) to Transfer:
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500 font-semibold">
                      {selectedFirIds.length} selected
                    </span>
                    {selectedFirIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedFirIds([])}
                        className="text-[11px] text-red-600 hover:underline cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Selected Chips */}
                {selectedFirs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border border-slate-200 rounded-lg">
                    {selectedFirs.map((fir) => (
                      <span
                        key={fir.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-slate-300 rounded text-[11px] text-slate-800"
                      >
                        <strong className="text-red-700">{fir.firNumber}</strong>
                        <span className="text-slate-400">({fir.complainantName})</span>
                        <button
                          type="button"
                          onClick={() => toggleFir(fir.id)}
                          className="text-slate-400 hover:text-red-600 ml-0.5 cursor-pointer font-bold"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                {/* Side-by-side: FIR No. box, Year box, and Search button */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      FIR No. <span className="text-slate-400 font-normal">(e.g. 0001 or 1)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter FIR No."
                      value={searchFirNo}
                      onChange={(e) => setSearchFirNo(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSearch();
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>

                  <div className="sm:col-span-4">
                    <label className="text-[11px] font-bold text-slate-700 block mb-1">
                      Year
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 2026"
                      value={searchYear}
                      onChange={(e) => setSearchYear(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSearch();
                        }
                      }}
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono focus:ring-1 focus:ring-blue-500 focus:outline-hidden"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      onClick={handleSearch}
                      className="w-full min-h-[44px] sm:min-h-0 sm:h-[32px] px-3 bg-[#0b192c] hover:bg-slate-800 text-white rounded-md text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>Search</span>
                    </button>
                  </div>
                </div>

                {/* Matched Search Results List */}
                {hasSearched && (
                  <div className="space-y-1.5 animate-in fade-in-50">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700">
                        Matched Results ({searchedFirs.length} FIR{searchedFirs.length === 1 ? "" : "s"} found):
                      </label>
                      {searchedFirs.length > 0 && (
                        <span className="text-[10px] text-slate-500">
                          Click to select and add FIR
                        </span>
                      )}
                    </div>

                    {searchedFirs.length === 0 ? (
                      <div className="p-3 text-center text-slate-500 bg-white border border-dashed border-slate-300 rounded-lg text-xs">
                        No matching FIR found for FIR No: <strong>&quot;{searchFirNo || "—"}&quot;</strong> and Year: <strong>&quot;{searchYear || "—"}&quot;</strong>.
                      </div>
                    ) : (
                      <div className="max-h-40 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white shadow-2xs">
                        {searchedFirs.map((fir) => {
                          const isSel = selectedFirIds.includes(fir.id);
                          return (
                            <div
                              key={fir.id}
                              onClick={() => {
                                if (!selectedFirIds.includes(fir.id)) {
                                  setSelectedFirIds((prev) => [...prev, fir.id]);
                                }
                                setHasSearched(false);
                                setSearchedFirs([]);
                                setSearchFirNo("");
                              }}
                              className={`px-3 py-2 flex items-center justify-between cursor-pointer hover:bg-blue-50/70 transition-colors ${
                                isSel ? "bg-blue-50/70" : ""
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {isSel ? (
                                  <CheckSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                ) : (
                                  <Square className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                                )}
                                <span className="font-mono font-bold text-red-700 text-xs shrink-0">
                                  {fir.firNumber}
                                </span>
                                <span className="text-slate-800 font-semibold text-xs truncate">
                                  {fir.complainantName}
                                </span>
                                <span className="text-slate-400 text-[11px] truncate hidden sm:inline">
                                  • {fir.actsAndSections}
                                </span>
                              </div>
                              <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">
                                {formatDate(fir.firDate)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Destination (Same District 3-step for SP/ASP/DSP or Inter-State) */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-800">
                    2. Destination Station &amp; District:
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {canDirectTransfer && (
                      <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                        <button
                          type="button"
                          onClick={() => {
                            setTransferScope("SAME_DISTRICT");
                            setCommonStation("");
                            setSelectedMarkedOfficerId("");
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            transferScope === "SAME_DISTRICT" ? "bg-white text-blue-900 shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          Same District ({activeDistrict})
                        </button>
                        <button
                          type="button"
                          onClick={() => setTransferScope("INTER_STATE")}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            transferScope === "INTER_STATE" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          Inter-State / Other
                        </button>
                      </div>
                    )}
                    {transferScope === "INTER_STATE" && selectedFirIds.length > 1 && (
                      <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                        <button
                          type="button"
                          onClick={() => setDestMode("SAME")}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            destMode === "SAME" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          Same for All
                        </button>
                        <button
                          type="button"
                          onClick={() => setDestMode("DIFFERENT")}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                            destMode === "DIFFERENT" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                          }`}
                        >
                          Different per FIR
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {canDirectTransfer && transferScope === "SAME_DISTRICT" ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">Target State *</span>
                        <input
                          type="text"
                          value="Haryana"
                          readOnly
                          className="w-full p-2 bg-slate-100 border border-slate-300 rounded-md text-xs text-slate-700 font-semibold"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">Target District *</span>
                        <input
                          type="text"
                          value={activeDistrict}
                          readOnly
                          className="w-full p-2 bg-slate-100 border border-slate-300 rounded-md text-xs text-slate-700 font-semibold"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">
                          Unit Type / Category <span className="text-red-500">*</span>
                        </span>
                        <select
                          value={selectedUnitCategory}
                          onChange={(e) => {
                            setSelectedUnitCategory(e.target.value as HrmsUnitCategoryKey | "");
                            setCommonStation("");
                            setSelectedMarkedOfficerId("");
                          }}
                          className="w-full p-2 bg-white border border-slate-300 rounded-md text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                        >
                          <option value="">-- Select Unit Type --</option>
                          {unitCategoryOptions.map((cat) => (
                            <option key={cat.key} value={cat.key}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">
                          Destination Station / Unit <span className="text-red-500">*</span>
                        </span>
                        <select
                          value={commonStation}
                          onChange={(e) => setCommonStation(e.target.value)}
                          disabled={!selectedUnitCategory}
                          className="w-full p-2 bg-white border border-slate-300 rounded-md text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                        >
                          <option value="">
                            {!selectedUnitCategory
                              ? "-- Select Unit Type first --"
                              : "-- Select Station / Unit --"}
                          </option>
                          {liveDistrictStationOptions.map((ps) => (
                            <option key={ps} value={ps}>
                              {ps}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span className="text-[10px] text-slate-600 block mb-0.5 font-bold">
                          Mark To (Officer / SHO / Incharge / IO) <span className="text-red-500">*</span>
                        </span>
                        <select
                          value={selectedMarkedOfficerId}
                          onChange={(e) => setSelectedMarkedOfficerId(e.target.value)}
                          disabled={!commonStation || destOfficersLoading}
                          className="w-full p-2 bg-white border border-slate-300 rounded-md text-xs focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                        >
                          <option value="">
                            {!commonStation
                              ? "-- Select Destination Station / Unit first --"
                              : destOfficersLoading
                              ? "Loading officers..."
                              : destOfficers.length === 0
                              ? "No active officers found"
                              : "-- Select Officer / SHO / Incharge / IO --"}
                          </option>
                          {destOfficers.map((officer) => {
                            const roleBadge = formatRoleBadge(officer.role, selectedUnitCategory);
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
                    </div>
                  </div>
                ) : destMode === "SAME" || selectedFirIds.length <= 1 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">State / UT:</span>
                      <select
                        value={commonState}
                        onChange={(e) => setCommonState(e.target.value)}
                        className="w-full p-1.5 bg-white border border-slate-300 rounded-md text-xs font-semibold"
                      >
                        {INTER_STATE_LIST.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">District:</span>
                      <input
                        type="text"
                        placeholder="e.g. New Delhi, Patiala, Jaipur"
                        value={commonDistrict}
                        onChange={(e) => setCommonDistrict(e.target.value)}
                        className="w-full p-1.5 bg-white border border-slate-300 rounded-md text-xs"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">Police Station:</span>
                      <input
                        type="text"
                        placeholder="e.g. PS Connaught Place"
                        value={commonStation}
                        onChange={(e) => setCommonStation(e.target.value)}
                        className="w-full p-1.5 bg-white border border-slate-300 rounded-md text-xs"
                      />
                    </div>
                  </div>
                ) : (
                  /* Different Destinations per FIR */
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {selectedFirs.map((fir) => {
                      const dest = perFirDest[fir.id] || {
                        targetState: commonState,
                        targetDistrict: commonDistrict,
                        targetPoliceStation: commonStation,
                      };
                      return (
                        <div
                          key={fir.id}
                          className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-red-700">{fir.firNumber}</span>
                            <span className="text-slate-500">{fir.complainantName}</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <select
                              value={dest.targetState}
                              onChange={(e) =>
                                updateIndividualDest(fir.id, "targetState", e.target.value)
                              }
                              className="p-1 bg-white border border-slate-300 rounded text-xs"
                            >
                              {INTER_STATE_LIST.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              placeholder="District"
                              value={dest.targetDistrict}
                              onChange={(e) =>
                                updateIndividualDest(fir.id, "targetDistrict", e.target.value)
                              }
                              className="p-1 bg-white border border-slate-300 rounded text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Police Station"
                              value={dest.targetPoliceStation}
                              onChange={(e) =>
                                updateIndividualDest(fir.id, "targetPoliceStation", e.target.value)
                              }
                              className="p-1 bg-white border border-slate-300 rounded text-xs"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Reason & Authority */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
                <div>
                  <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">Statutory Reason:</span>
                  <select
                    value={ground}
                    onChange={(e) => setGround(e.target.value)}
                    className="w-full p-1.5 bg-white border border-slate-300 rounded-md text-xs"
                  >
                    {STATUTORY_GROUNDS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">SP / Court Order No.:</span>
                  <input
                    type="text"
                    value={orderNumber}
                    onChange={(e) => setOrderNumber(e.target.value)}
                    className="w-full p-1.5 bg-white border border-slate-300 rounded-md text-xs font-mono"
                  />
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block mb-0.5 font-semibold">Dispatch Date:</span>
                  <DatePickerDDMMYYYY
                    value={dispatchDate}
                    max={getTodayIsoIST()}
                    onValueChange={setDispatchDate}
                    size="sm"
                    placeholder="DD/MM/YYYY"
                    className="w-full"
                  />
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <span className="text-slate-500 text-[11px]">
                  {selectedFirIds.length} FIR(s) will be transferred and logged in history.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || selectedFirIds.length === 0}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold disabled:opacity-50 cursor-pointer flex items-center gap-1.5 shadow-xs"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5" />
                    <span>Transfer ({selectedFirIds.length})</span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            /* History Register Tab (कब, कहाँ, कौनसी FIR) */
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search history by FIR No., Complainant, District, Station..."
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    className="w-full pl-8 pr-3 py-1 bg-white border border-slate-200 rounded-lg text-xs"
                  />
                </div>
                <span className="text-[11px] text-slate-500 font-semibold whitespace-nowrap">
                  Total Transfers: {filteredHistory.length}
                </span>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="p-6 text-center text-slate-400 bg-slate-50 border border-slate-200 rounded-lg">
                  No transfer records found.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                        <th className="py-2 px-3">कौनसी FIR</th>
                        <th className="py-2 px-3">Date &amp; Time</th>
                        <th className="py-2 px-3">Destination</th>
                        <th className="py-2 px-3">आदेश व अधिकृत अधिकारी</th>
                        <th className="py-2 px-3">कारण / Ground</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredHistory.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/80">
                          <td className="py-2.5 px-3 align-top">
                            <span className="font-mono font-bold text-red-700 block">{item.firNumber}</span>
                            {item.complainantName && (
                              <span className="text-[11px] text-slate-600 block">{item.complainantName}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{item.dispatchDate}</div>
                            <div className="text-[10px] text-slate-400">{item.dispatchTime || "10:00"} hrs</div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-bold text-blue-700">{item.targetPoliceStation}</div>
                            <div className="text-[11px] text-slate-600">
                              {item.targetDistrict}, {item.targetState}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="font-mono text-[11px] text-slate-800">{item.orderNumber || "—"}</div>
                            <div className="text-[10px] text-slate-500">{item.transferredBy}</div>
                          </td>
                          <td className="py-2.5 px-3 align-top max-w-xs text-slate-600 text-[11px]">
                            {item.statutoryGround}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
