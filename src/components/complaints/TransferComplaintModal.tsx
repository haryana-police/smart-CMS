"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  ArrowRightLeft,
  Building2,
  MapPin,
  Globe2,
  Search,
  CheckCircle,
  Clock,
  Calendar,
  User,
  FileText,
  AlertTriangle,
  History,
  Send,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  ExternalLink,
} from "lucide-react";
import { ComplaintItem, ComplaintTransferRecord } from "@/types";
import { ComplaintService } from "@/services/complaintService";
import { useAuth } from "@/context/AuthContext";
import { TransferTimeline } from "@/components/common/TransferTimeline";
import { isSpOrUnallottedDsp } from "@/lib/officerRoles";
import { sortOfficersByRankAndName } from "@/lib/complaintFormatters";
import {
  classifyUnitCategory,
  getUnitCategoryOptions,
  formatRoleBadge,
  type HrmsUnitCategoryKey,
  type HierarchyUnit,
} from "@/lib/unitHierarchy";
import { formatDate, getTodayIsoIST } from "@/lib/utils";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";
import { MOCK_POLICE_STATIONS } from "@/lib/mockData";

interface TransferComplaintModalProps {
  isOpen: boolean;
  onClose: () => void;
  complaints: ComplaintItem[];
  onTransferSuccess: (updatedComplaint: ComplaintItem) => void;
  preSelectedComplaintId?: string;
}

const HARYANA_DISTRICTS = [
  "Gurugram",
  "Faridabad",
  "Karnal",
  "Panipat",
  "Rohtak",
  "Sonipat",
  "Ambala",
  "Panchkula",
  "Hisar",
  "Sirsa",
  "Jhajjar",
  "Rewari",
  "Palwal",
  "Kurukshetra",
  "Bhiwani",
  "Yamunanagar",
  "Fatehabad",
  "Kaithal",
  "Jind",
  "Mahendragarh",
  "Charkhi Dadri",
  "Nuh",
];

function getStationsForDistrict(district: string): string[] {
  const normalized = district.trim().toLowerCase();
  if (!normalized) return MOCK_POLICE_STATIONS;
  const matched = MOCK_POLICE_STATIONS.filter((ps) => ps.toLowerCase().includes(normalized));
  if (matched.length > 0) return matched;
  return MOCK_POLICE_STATIONS;
}

const STATES_LIST = [
  "Haryana",
  "Delhi",
  "Uttar Pradesh",
  "Rajasthan",
  "Punjab",
  "Chandigarh",
  "Himachal Pradesh",
  "Uttarakhand",
  "Madhya Pradesh",
  "Bihar",
  "Maharashtra",
  "Gujarat",
  "Other State",
];

const TRANSFER_REASON_PRESETS = [
  "Place of occurrence falls under the jurisdiction of the destination police station",
  "Transfer requested to the complainant's permanent residence / nearest police station",
  "Investigation of a connected matter / same accused is already underway in the destination district",
  "Inter-state cyber or financial fraud requiring transfer to specialized cell / state",
  "Administrative transfer order issued by Office of the Commissioner / Superintendent of Police",
  "Jurisdiction transfer pursuant to directions of the Competent Court",
];

export function TransferComplaintModal({
  isOpen,
  onClose,
  complaints,
  onTransferSuccess,
  preSelectedComplaintId,
}: TransferComplaintModalProps) {
  const { currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState<"TRANSFER" | "HISTORY">("TRANSFER");

  // Transfer Form State
  const [transferType, setTransferType] = useState<"OTHER_STATION" | "OTHER_DISTRICT" | "OTHER_STATE">("OTHER_STATION");
  const [selectedComplaintId, setSelectedComplaintId] = useState<string>(preSelectedComplaintId || "");
  const [complaintSearchQuery, setComplaintSearchQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Destination State
  const defaultDistrict = currentUser?.district || "Panipat";
  const [targetState, setTargetState] = useState("Haryana");
  const [targetDistrict, setTargetDistrict] = useState(defaultDistrict);
  const [targetPoliceStation, setTargetPoliceStation] = useState("");
  const [customStationInput, setCustomStationInput] = useState("");

  // Metadata
  const [orderNumber, setOrderNumber] = useState("");
  const [dispatchDate, setDispatchDate] = useState(() => getTodayIsoIST());
  const [dispatchTime, setDispatchTime] = useState(
    new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false })
  );
  const [transferredBy, setTransferredBy] = useState(currentUser?.name || "Station House Officer");
  const [transferredByRank, setTransferredByRank] = useState("SHO / Inspector");
  const [transferReason, setTransferReason] = useState(TRANSFER_REASON_PRESETS[0]);
  const [remarks, setRemarks] = useState("");

  // History State & Record Custody Units
  const [transferHistoryList, setTransferHistoryList] = useState<ComplaintTransferRecord[]>([]);
  const [timelineCount, setTimelineCount] = useState(0);
  const [timelineRefreshKey, setTimelineRefreshKey] = useState(0);
  const [recordTransferUnits, setRecordTransferUnits] = useState<HierarchyUnit[]>([]);
  const [historySearchQuery, setHistorySearchQuery] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // SP / ASP / Unallotted DSP: 3-step hierarchy transfer inside "Other Station (Same District)" tab
  const canDirectTransfer = isSpOrUnallottedDsp(currentUser);
  const [selectedUnitCategory, setSelectedUnitCategory] = useState<HrmsUnitCategoryKey | "">("");
  const [destOfficers, setDestOfficers] = useState<Array<{ id: string; name: string; rank?: string; pno?: string; role?: string }>>([]);
  const [destOfficersLoading, setDestOfficersLoading] = useState(false);
  const [selectedMarkedOfficerId, setSelectedMarkedOfficerId] = useState("");

  const districtUnitsForHierarchy = useMemo(() => {
    const dist = (targetDistrict || currentUser?.district || "").trim().toLowerCase();
    return recordTransferUnits.filter(
      (u) => !dist || u.district.trim().toLowerCase() === dist
    );
  }, [recordTransferUnits, targetDistrict, currentUser?.district]);

  const unitCategoryOptions = useMemo(
    () => getUnitCategoryOptions(targetDistrict || currentUser?.district || ""),
    [targetDistrict, currentUser?.district]
  );

  const liveDistrictStationOptions = useMemo(() => {
    if (canDirectTransfer && selectedUnitCategory) {
      return districtUnitsForHierarchy
        .filter((u) => classifyUnitCategory(u) === selectedUnitCategory)
        .map((u) => u.name);
    }
    const list = districtUnitsForHierarchy.length > 0
      ? districtUnitsForHierarchy.map((u) => u.name)
      : getStationsForDistrict(targetDistrict);
    return Array.from(new Set(list));
  }, [canDirectTransfer, selectedUnitCategory, districtUnitsForHierarchy, targetDistrict]);

  useEffect(() => {
    if (!isOpen || !canDirectTransfer || transferType !== "OTHER_STATION" || !targetPoliceStation || targetPoliceStation === "OTHER_CUSTOM") {
      setDestOfficers([]);
      setSelectedMarkedOfficerId("");
      return;
    }
    let cancelled = false;
    setDestOfficersLoading(true);
    setSelectedMarkedOfficerId("");
    const params = new URLSearchParams({
      purpose: "transfer",
      station: targetPoliceStation,
      district: targetDistrict || currentUser?.district || "",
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
  }, [isOpen, canDirectTransfer, transferType, targetPoliceStation, targetDistrict, currentUser?.district]);

  // Sync pre-selected complaint & active user district defaults
  useEffect(() => {
    if (preSelectedComplaintId) {
      setSelectedComplaintId(preSelectedComplaintId);
    }
  }, [preSelectedComplaintId]);

  useEffect(() => {
    if (!isOpen) return;
    if (currentUser?.name) setTransferredBy(currentUser.name);
    const activeDistrict = currentUser?.district || "Panipat";
    setTargetState((prev) => prev || "Haryana");
    setTargetDistrict((prev) => prev || activeDistrict);
  }, [isOpen, currentUser]);

  // Set default order number on mount using user's district code
  useEffect(() => {
    if (!orderNumber) {
      const rnd = Math.floor(100 + Math.random() * 900);
      const distCode = (currentUser?.district || "HRY").slice(0, 3).toUpperCase();
      setOrderNumber(`TRF/PS/${distCode}/2026/${rnd}`);
    }
  }, [orderNumber, currentUser?.district]);

  // Load transfer history & custody units when modal opens
  const loadHistory = () => {
    try {
      const history = ComplaintService.getTransferHistory();
      setTransferHistoryList(history);
    } catch (e) {
      console.warn("Could not load transfer history", e);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadHistory();
      fetch("/api/record-transfers?unitsOnly=1", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && Array.isArray(data.units)) {
            setRecordTransferUnits(data.units);
          }
        })
        .catch(() => {});
    }
  }, [isOpen, activeTab]);

  // Close combobox when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filter complaints for combobox
  const filteredComplaints = useMemo(() => {
    const q = complaintSearchQuery.trim().toLowerCase();
    if (!q) return complaints;
    return complaints.filter((c) => {
      return (
        c.complaintNumber?.toLowerCase().includes(q) ||
        c.complainantName?.toLowerCase().includes(q) ||
        c.complainantMobile?.includes(q) ||
        c.incidentPlace?.toLowerCase().includes(q) ||
        c.categoryDisplay?.toLowerCase().includes(q)
      );
    });
  }, [complaints, complaintSearchQuery]);

  const selectedComplaint = useMemo(() => {
    return complaints.find((c) => c.id === selectedComplaintId || c.complaintNumber === selectedComplaintId);
  }, [complaints, selectedComplaintId]);

  // Filter history
  const filteredHistory = useMemo(() => {
    const q = historySearchQuery.trim().toLowerCase();
    if (!q) return transferHistoryList;
    return transferHistoryList.filter((item) => {
      return (
        item.complaintNumber.toLowerCase().includes(q) ||
        (item.complainantName && item.complainantName.toLowerCase().includes(q)) ||
        item.targetPoliceStation.toLowerCase().includes(q) ||
        item.targetDistrict.toLowerCase().includes(q) ||
        item.targetState.toLowerCase().includes(q) ||
        (item.orderNumber && item.orderNumber.toLowerCase().includes(q)) ||
        item.transferredBy.toLowerCase().includes(q) ||
        item.transferReason.toLowerCase().includes(q)
      );
    });
  }, [transferHistoryList, historySearchQuery]);

  // Build dynamic Haryana district options (always includes current officer's district & live units' districts)
  const homeDistrict = (selectedComplaint?.district || currentUser?.district || "Panipat").trim();
  const haryanaDistrictOptions = useMemo(() => {
    const set = new Set<string>(HARYANA_DISTRICTS);
    if (homeDistrict) set.add(homeDistrict);
    for (const u of recordTransferUnits) {
      const d = (u.district || "").trim();
      if (d) set.add(d);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [homeDistrict, recordTransferUnits]);

  // Automatically derive transferType from selected Target State & Target District
  const handleTargetStateChange = (nextState: string) => {
    setTargetState(nextState);
    setSelectedUnitCategory("");
    setTargetPoliceStation("");
    setSelectedMarkedOfficerId("");
    if (nextState === "Haryana") {
      setTargetDistrict(homeDistrict);
      setTransferType("OTHER_STATION");
    } else {
      setTargetDistrict("");
      setTransferType("OTHER_STATE");
    }
  };

  const handleTargetDistrictChange = (nextDist: string) => {
    setTargetDistrict(nextDist);
    setSelectedUnitCategory("");
    setTargetPoliceStation("");
    setSelectedMarkedOfficerId("");
    if (targetState === "Haryana") {
      setTransferType(
        nextDist.trim().toLowerCase() === homeDistrict.toLowerCase()
          ? "OTHER_STATION"
          : "OTHER_DISTRICT"
      );
    } else {
      setTransferType("OTHER_STATE");
    }
  };

  const handleSubmitTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComplaint) {
      alert("Please select a complaint to transfer.");
      return;
    }

    const finalStation =
      targetPoliceStation === "OTHER_CUSTOM" || !targetPoliceStation
        ? customStationInput.trim()
        : targetPoliceStation.trim();

    if (!finalStation) {
      alert("Please enter the Destination Police Station.");
      return;
    }

    if (!targetDistrict.trim()) {
      alert("Please enter the Target District.");
      return;
    }

    if (!targetState.trim()) {
      alert("Please enter the Target State.");
      return;
    }

    if (!transferReason.trim()) {
      alert("Please enter the Transfer Reason.");
      return;
    }

    setIsSubmitting(true);
    try {
      // SP / ASP / Unallotted DSP: direct transfer inside Same District (with optional/selected IO/SHO/Incharge mark + PostgreSQL history)
      if (canDirectTransfer && transferType === "OTHER_STATION" && recordTransferUnits.length > 0) {
        const destUnit = recordTransferUnits.find(
          (u) =>
            u.name.trim().toLowerCase() === finalStation.toLowerCase() &&
            (!targetDistrict.trim() || u.district.trim().toLowerCase() === targetDistrict.trim().toLowerCase())
        );
        if (destUnit) {
          const markedOfficer = selectedMarkedOfficerId
            ? destOfficers.find((o) => o.id === selectedMarkedOfficerId)
            : undefined;
          const rtRes = await fetch("/api/record-transfers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "direct",
              kind: "COMPLAINT",
              recordId: selectedComplaint.id,
              destinationId: destUnit.id,
              reason: transferReason.trim(),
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
          setSuccessToast(
            `Complaint transferred to ${destUnit.name}${markedOfficer ? ` & marked to ${markedOfficer.name}` : ""}.`
          );
          setTimelineRefreshKey((k) => k + 1);
          onTransferSuccess(selectedComplaint);
          setIsSubmitting(false);
          setTimeout(() => {
            setSuccessToast(null);
            onClose();
          }, 1200);
          return;
        }
      }

      const updated = await ComplaintService.transferComplaintFull({
        complaintId: selectedComplaint.id,
        transferType,
        targetState: targetState.trim(),
        targetDistrict: targetDistrict.trim(),
        targetPoliceStation: finalStation,
        transferReason: transferReason.trim(),
        orderNumber: orderNumber.trim(),
        dispatchDate,
        dispatchTime,
        transferredBy: transferredBy.trim(),
        transferredByRank: transferredByRank.trim(),
        remarks: remarks.trim() || undefined,
      });

      // Sync custody transfer queue when destination matches a known Haryana Police Unit
      let custodyRequested = false;
      if (transferType !== "OTHER_STATE" && recordTransferUnits.length > 0) {
        const destUnit = recordTransferUnits.find(
          (u) =>
            u.name.trim().toLowerCase() === finalStation.toLowerCase() &&
            (!targetDistrict.trim() || u.district.trim().toLowerCase() === targetDistrict.trim().toLowerCase())
        );
        if (destUnit) {
          const rtRes = await fetch("/api/record-transfers", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "request",
              kind: "COMPLAINT",
              recordId: selectedComplaint.id,
              destinationId: destUnit.id,
              reason: transferReason.trim(),
            }),
          }).catch(() => null);
          custodyRequested = Boolean(rtRes?.ok);
        }
      }

      setSuccessToast(
        custodyRequested
          ? `Complaint ${selectedComplaint.complaintNumber} transferred & queued in Record Custody Transfers!`
          : `Complaint ${selectedComplaint.complaintNumber} has been transferred successfully!`
      );
      loadHistory();
      onTransferSuccess(updated);

      setTimeout(() => {
        setSuccessToast(null);
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error(err);
      alert(`Transfer failed: ${err.message || "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEscapeKey(isOpen, () => {
    if (isDropdownOpen) {
      setIsDropdownOpen(false);
      return;
    }
    onClose();
  });

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-4xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[92vh] flex flex-col animate-in fade-in-50 zoom-in-95">
        
        {/* Header */}
        {/* Navigation Tabs */}
        <div className="bg-slate-100 border-b border-slate-200 px-2 sm:px-6 pt-1 sm:pt-2 flex items-center justify-between gap-1 sm:gap-2 shrink-0">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 sm:flex-none">
            <button
              type="button"
              onClick={() => setActiveTab("TRANSFER")}
              className={`px-2.5 sm:px-4 py-1.5 sm:py-2.5 text-[11.5px] sm:text-sm font-bold border-b-2 flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === "TRANSFER"
                  ? "border-blue-700 text-blue-900 bg-white rounded-t-lg shadow-2xs"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
              <span className="sm:hidden">Transfer</span>
              <span className="hidden sm:inline">Transfer Complaint</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("HISTORY")}
              className={`px-2.5 sm:px-4 py-1.5 sm:py-2.5 text-[11.5px] sm:text-sm font-bold border-b-2 flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer transition-colors ${
                activeTab === "HISTORY"
                  ? "border-blue-700 text-blue-900 bg-white rounded-t-lg shadow-2xs"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-purple-600 shrink-0" />
              <span className="sm:hidden">History</span>
              <span className="hidden sm:inline">Transfer History</span>
              <span className="ml-0.5 sm:ml-1 text-[9.5px] sm:text-[10px] font-extrabold px-1.5 sm:px-2 py-0 sm:py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 leading-tight">
                {timelineCount}
              </span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-slate-600 hover:text-slate-900 w-7 h-7 sm:w-auto sm:h-auto sm:min-w-[36px] sm:min-h-[36px] mb-1 sm:mb-1.5 flex items-center justify-center rounded-lg hover:bg-slate-200/80 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="m-4 p-3 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center gap-2.5 text-emerald-900 text-xs sm:text-sm font-bold animate-in fade-in-50">
            <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Tab 1: Transfer Form */}
        {activeTab === "TRANSFER" && (
          <form onSubmit={handleSubmitTransfer} className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
            
            {/* Step 1: Select Complaint (Searchable Dropdown) */}
            <div className="relative" ref={dropdownRef}>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                1. Select Complaint from Register <span className="text-red-500">*</span>
              </label>

              {/* Input trigger */}
              <div
                onClick={() => setIsDropdownOpen(true)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 focus-within:border-blue-600 shadow-2xs"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  {selectedComplaint ? (
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono font-bold text-xs text-blue-900 bg-blue-100 px-2 py-0.5 rounded">
                        {selectedComplaint.complaintNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {selectedComplaint.complainantName}
                      </span>
                      <span className="text-[11px] text-slate-500 truncate hidden sm:inline">
                        • {selectedComplaint.categoryDisplay}
                      </span>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={complaintSearchQuery}
                      onChange={(e) => {
                        setComplaintSearchQuery(e.target.value);
                        setIsDropdownOpen(true);
                      }}
                      onFocus={() => setIsDropdownOpen(true)}
                      placeholder="Search complaint no., name, or phone"
                      className="w-full min-h-[36px] text-xs text-slate-900 placeholder:text-slate-400 bg-transparent outline-none"
                    />
                  )}
                </div>

                {selectedComplaint ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedComplaintId("");
                      setComplaintSearchQuery("");
                      setIsDropdownOpen(true);
                    }}
                    className="text-xs text-slate-400 hover:text-red-600 font-bold px-1.5 py-0.5 rounded cursor-pointer"
                  >
                    Change
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDropdownOpen((prev) => !prev);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1"
                    title={isDropdownOpen ? "Close list" : "Open list"}
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform ${isDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                )}
              </div>

              {/* Dropdown Menu */}
              {isDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5 animate-in fade-in-50">
                  {filteredComplaints.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      No matching complaints found
                    </div>
                  ) : (
                    filteredComplaints.map((c) => {
                      const isSelected = c.id === selectedComplaintId;
                      return (
                        <div
                          key={c.id}
                          onClick={() => {
                            setSelectedComplaintId(c.id);
                            setIsDropdownOpen(false);
                            setComplaintSearchQuery("");
                          }}
                          className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                            isSelected
                              ? "bg-blue-50 border border-blue-200 text-blue-900 font-bold"
                              : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div className="space-y-0.5 min-w-0 pr-2">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded">
                                {c.complaintNumber}
                              </span>
                              <span className="font-bold text-slate-900 truncate">
                                {c.complainantName}
                              </span>
                              {c.isTransferred && (
                                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded border border-amber-300">
                                  Already Transferred
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {c.incidentPlace || "Place N/A"} • Mob: {c.complainantMobile}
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

              {/* Selected Complaint Summary Card */}
              {selectedComplaint && (
                <div className="mt-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900">
                        {selectedComplaint.complainantName}
                      </span>
                      <span className="text-slate-500 font-mono">
                        (+91 {selectedComplaint.complainantMobile})
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-800">
                        {selectedComplaint.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 line-clamp-1">
                      <strong>Subject / Matter:</strong> {selectedComplaint.categoryDisplay} — {selectedComplaint.incidentPlace}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      <strong>Current Station:</strong> {selectedComplaint.policeStation}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[11px] font-mono text-slate-500 block">
                      Registered: {formatDate(selectedComplaint.createdAt)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Step 2: Destination Details */}
            <div className="bg-slate-50/70 border border-slate-200 p-4 rounded-xl space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-600" />
                <span>2. Destination Police Jurisdiction</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {/* State (always editable dropdown, defaults to Haryana) */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Target State <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={targetState}
                    onChange={(e) => handleTargetStateChange(e.target.value)}
                    className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  >
                    {STATES_LIST.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                {/* District (always editable dropdown for Haryana, defaults to officer's district) */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Target District <span className="text-red-500">*</span>
                  </label>
                  {targetState === "Haryana" ? (
                    <select
                      value={targetDistrict}
                      onChange={(e) => handleTargetDistrictChange(e.target.value)}
                      className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    >
                      {haryanaDistrictOptions.map((dist) => (
                        <option key={dist} value={dist}>
                          {dist}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={targetDistrict}
                      onChange={(e) => handleTargetDistrictChange(e.target.value)}
                      placeholder="e.g. New Delhi / South West"
                      className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    />
                  )}
                </div>

                {/* Step 3a (SP/ASP/DSP): Unit Type / Category */}
                {canDirectTransfer && transferType === "OTHER_STATION" && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Unit Type / Category <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={selectedUnitCategory}
                      onChange={(e) => {
                        setSelectedUnitCategory(e.target.value as HrmsUnitCategoryKey | "");
                        setTargetPoliceStation("");
                        setSelectedMarkedOfficerId("");
                      }}
                      className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                    >
                      <option value="">-- Select Unit Type --</option>
                      {unitCategoryOptions.map((cat) => (
                        <option key={cat.key} value={cat.key}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Police Station / Unit */}
                {!(canDirectTransfer && transferType === "OTHER_STATION") && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Destination Police Station <span className="text-red-500">*</span>
                    </label>
                    {transferType === "OTHER_STATION" ? (
                      <select
                        value={targetPoliceStation}
                        onChange={(e) => setTargetPoliceStation(e.target.value)}
                        className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      >
                        <option value="">-- Select Station --</option>
                        {getStationsForDistrict(targetDistrict)
                          .filter((ps) => ps.toLowerCase() !== (selectedComplaint?.policeStation || "").toLowerCase())
                          .map((ps) => (
                            <option key={ps} value={ps}>
                              {ps}
                            </option>
                          ))}
                        <option value="OTHER_CUSTOM">Other Station (Enter custom name)...</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={targetPoliceStation}
                        onChange={(e) => setTargetPoliceStation(e.target.value)}
                        placeholder="e.g. PS Cyber Crime / PS Sector 12"
                        className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                      />
                    )}
                  </div>
                )}
              </div>

              {/* SP / ASP / Unallotted DSP: Destination Station/Unit + Mark To side-by-side */}
              {canDirectTransfer && transferType === "OTHER_STATION" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Destination Station / Unit <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={targetPoliceStation}
                      onChange={(e) => setTargetPoliceStation(e.target.value)}
                      disabled={!selectedUnitCategory}
                      className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                    >
                      <option value="">
                        {!selectedUnitCategory
                          ? "-- Select Unit Type first --"
                          : "-- Select Station / Unit --"}
                      </option>
                      {liveDistrictStationOptions
                        .filter((ps) => ps.toLowerCase() !== (selectedComplaint?.policeStation || "").toLowerCase())
                        .map((ps) => (
                          <option key={ps} value={ps}>
                            {ps}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Mark To (Officer / SHO / Incharge / IO) <span className="text-slate-400 font-normal">(Optional)</span>
                    </label>
                    <select
                      value={selectedMarkedOfficerId}
                      onChange={(e) => setSelectedMarkedOfficerId(e.target.value)}
                      disabled={!targetPoliceStation || targetPoliceStation === "OTHER_CUSTOM" || destOfficersLoading}
                      className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 disabled:bg-slate-100"
                    >
                      <option value="">
                        {!targetPoliceStation || targetPoliceStation === "OTHER_CUSTOM"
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
              )}

              {/* If Custom Station selected */}
              {targetPoliceStation === "OTHER_CUSTOM" && (
                <div className="pt-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Enter Custom Police Station Name
                  </label>
                  <input
                    type="text"
                    value={customStationInput}
                    onChange={(e) => setCustomStationInput(e.target.value)}
                    placeholder="e.g. PS DLF Phase 4 / Special Unit"
                    className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
                  />
                </div>
              )}
            </div>

            {/* Step 3: Remarks */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                3. Remarks / Instructions for Receiving PS
              </label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Original documents and CD of the complainant are enclosed. Please initiate inquiry on priority."
                className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600"
              />
            </div>

            {/* Footer Buttons */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || !selectedComplaint}
                className="px-5 py-2.5 text-xs font-bold bg-[#0b192c] hover:bg-slate-800 text-white rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ArrowRightLeft className="w-4 h-4 text-amber-400" />
                <span>{isSubmitting ? "Transferring..." : "Confirm Transfer"}</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Transfer History — Unified Transfer Timeline */}
        {activeTab === "HISTORY" && (
          <div className="p-4 sm:p-6 overflow-y-auto flex-1">
            <TransferTimeline
              kind="COMPLAINT"
              refreshKey={timelineRefreshKey}
              onCountChange={setTimelineCount}
              placeholder="Search by complaint no., station, district, officer, remarks..."
            />
          </div>
        )}

      </div>
    </div>
  );
}
