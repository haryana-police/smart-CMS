"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  Link2,
  Unlink,
  Search,
  CheckCircle,
  Calendar,
  User,
  Shield,
  AlertCircle,
  FileText,
  Clock,
  ArrowRight,
  Layers,
  ChevronDown,
} from "lucide-react";
import { ComplaintItem, FIRItem } from "@/types";
import { ComplaintService } from "@/services/complaintService";
import { persistentFirService, firPersistence } from "@/services/persistentFirService";
import { useAuth } from "@/context/AuthContext";
import { formatDate } from "@/lib/utils";

interface LinkDelinkComplaintsModalProps {
  isOpen: boolean;
  onClose: () => void;
  complaints: ComplaintItem[];
  onSuccess: (result: { primary: ComplaintItem; target?: ComplaintItem }) => void;
  preSelectedComplaintId?: string;
}

const LINK_TYPE_OPTIONS = [
  {
    key: "CROSS",
    label: "Cross-Complaint",
    desc: "Complaints filed by both parties against each other over the same incident",
    badgeColor: "bg-red-100 text-red-800 border-red-200",
  },
  {
    key: "RELATED",
    label: "Related Matter",
    desc: "Complaints connected to the same place of occurrence, dispute, or sequence of events",
    badgeColor: "bg-blue-100 text-blue-800 border-blue-200",
  },
  {
    key: "DUPLICATE",
    label: "Duplicate / Repeat",
    desc: "Supplementary or repeat complaint filed by the same person on the same subject",
    badgeColor: "bg-amber-100 text-amber-800 border-amber-200",
  },
  {
    key: "SAME_ACCUSED",
    label: "Same Accused / Gang",
    desc: "Offences committed by the same accused or syndicate against different victims",
    badgeColor: "bg-purple-100 text-purple-800 border-purple-200",
  },
] as const;

const LINK_REASON_PRESETS = [
  "Mutual cross-allegations filed by both parties regarding the same incident",
  "Place of occurrence, time, and core subject of dispute found to be identical",
  "Fraud/offence committed by the same accused using the same Modus Operandi",
  "Additional evidence/statement submitted by the complainant regarding an earlier complaint",
  "Directions from SP / ACP Office to club complaints for joint inquiry",
];

const DELINK_REASON_PRESETS = [
  "Preliminary inquiry found no connection between the two matters; independent inquiry required",
  "Place and time of occurrence of both disputes found to be completely distinct",
  "Linked inadvertently due to clerical / data entry oversight",
  "Separate inquiry reports / final reports to be submitted as per Enquiry Officer findings",
];

export function LinkDelinkComplaintsModal({
  isOpen,
  onClose,
  complaints,
  onSuccess,
  preSelectedComplaintId,
}: LinkDelinkComplaintsModalProps) {
  const { currentUser } = useAuth();
  const [mode, setMode] = useState<"LINK" | "DELINK">("LINK");

  // === LINK MODE STATE ===
  const [primaryComplaintId, setPrimaryComplaintId] = useState<string>(preSelectedComplaintId || "");
  const [targetTab, setTargetTab] = useState<"COMPLAINTS" | "FIRS">("COMPLAINTS");
  const [targetComplaintIds, setTargetComplaintIds] = useState<string[]>([]);
  const [targetFirIds, setTargetFirIds] = useState<string[]>([]);
  const [availableFirs, setAvailableFirs] = useState<FIRItem[]>([]);
  const [crossPsComplaints, setCrossPsComplaints] = useState<ComplaintItem[]>([]);
  const [crossPsFilter, setCrossPsFilter] = useState<"MY_PS" | "OTHER_PS">("MY_PS");
  const [selectedTargetPs, setSelectedTargetPs] = useState<string>("");
  const [targetDateFilter, setTargetDateFilter] = useState<string>("");
  const [isLoadingFirs, setIsLoadingFirs] = useState(false);
  const [primarySearch, setPrimarySearch] = useState("");
  const [primaryDateFilter, setPrimaryDateFilter] = useState("");
  const [targetSearch, setTargetSearch] = useState("");
  const [firSearch, setFirSearch] = useState("");
  const [isPrimaryDropdownOpen, setIsPrimaryDropdownOpen] = useState(false);
  const [isTargetDropdownOpen, setIsTargetDropdownOpen] = useState(false);
  const [linkType, setLinkType] = useState<"RELATED" | "CROSS" | "DUPLICATE" | "SAME_ACCUSED">("CROSS");
  const [linkReason, setLinkReason] = useState(LINK_REASON_PRESETS[0]);
  const [customLinkReason, setCustomLinkReason] = useState("");

  // === DELINK MODE STATE ===
  const [delinkSourceComplaintId, setDelinkSourceComplaintId] = useState<string>(preSelectedComplaintId || "");
  const [delinkSourceSearch, setDelinkSourceSearch] = useState("");
  const [isDelinkSourceDropdownOpen, setIsDelinkSourceDropdownOpen] = useState(false);
  const [targetToDelink, setTargetToDelink] = useState<{
    kind: "COMPLAINT" | "FIR";
    key: string;
    label: string;
    firId?: string;
    firNumber?: string;
  } | null>(null);
  const [delinkReason, setDelinkReason] = useState(DELINK_REASON_PRESETS[0]);
  const [delinkDropdownOpen, setDelinkDropdownOpen] = useState(false);
  const [customDelinkReason, setCustomDelinkReason] = useState("");

  const [officerName, setOfficerName] = useState(currentUser?.name || "Station House Officer");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isPrimaryDropdownOpen) {
        setIsPrimaryDropdownOpen(false);
        return;
      }
      if (isTargetDropdownOpen) {
        setIsTargetDropdownOpen(false);
        return;
      }
      if (isDelinkSourceDropdownOpen) {
        setIsDelinkSourceDropdownOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, isPrimaryDropdownOpen, isTargetDropdownOpen, isDelinkSourceDropdownOpen, onClose]);

  const primaryRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLDivElement>(null);
  const delinkSourceRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (preSelectedComplaintId) {
      setPrimaryComplaintId(preSelectedComplaintId);
      setTargetComplaintIds([]);
      setTargetFirIds([]);
      setDelinkSourceComplaintId(preSelectedComplaintId);
    }
  }, [preSelectedComplaintId]);

  // Load Cross-PS Complaints & FIRs from PostgreSQL when modal opens
  useEffect(() => {
    if (!isOpen || !currentUser) return;
    let active = true;
    const loadCrossPs = async () => {
      setIsLoadingFirs(true);
      try {
        const res = await fetch("/api/linking/cross-ps", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (active) {
            if (Array.isArray(data.complaints)) {
              setCrossPsComplaints(data.complaints);
            }
            if (Array.isArray(data.firs)) {
              setAvailableFirs(data.firs);
              return;
            }
          }
        }
        await firPersistence.hydrate(currentUser, true);
        if (active) setAvailableFirs(persistentFirService.getAllFirs());
      } catch (err) {
        console.error("Failed to load cross-PS records for linking:", err);
        if (active) setAvailableFirs(persistentFirService.getAllFirs());
      } finally {
        if (active) setIsLoadingFirs(false);
      }
    };
    loadCrossPs();
    return () => {
      active = false;
    };
  }, [isOpen, currentUser]);

  // Click outside to close dropdowns
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (primaryRef.current && !primaryRef.current.contains(e.target as Node)) {
        setIsPrimaryDropdownOpen(false);
      }
      if (targetRef.current && !targetRef.current.contains(e.target as Node)) {
        setIsTargetDropdownOpen(false);
      }
      if (delinkSourceRef.current && !delinkSourceRef.current.contains(e.target as Node)) {
        setIsDelinkSourceDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filter complaints for Primary selector (search by name, date, complaint no + date filter)
  const filteredPrimaryComplaints = useMemo(() => {
    const q = primarySearch.trim().toLowerCase();
    const pool = primaryDateFilter
      ? complaints.filter((c) => {
          if (!c.createdAt) return false;
          const dt = new Date(c.createdAt);
          if (Number.isNaN(dt.getTime())) return false;
          const localDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
          return localDate === primaryDateFilter;
        })
      : complaints;
    if (!q) return pool;
    return pool.filter((c) => {
      const dateStr = formatDate(c.createdAt).toLowerCase();
      return (
        c.complaintNumber?.toLowerCase().includes(q) ||
        c.complainantName?.toLowerCase().includes(q) ||
        c.incidentPlace?.toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        c.createdAt?.includes(q)
      );
    });
  }, [complaints, primarySearch, primaryDateFilter]);

  const selectedPrimaryComplaint = useMemo(() => {
    return complaints.find((c) => c.id === primaryComplaintId || c.complaintNumber === primaryComplaintId);
  }, [complaints, primaryComplaintId]);

  const allTargetComplaints = useMemo(() => {
    if (!crossPsComplaints.length) return complaints;
    const byId = new Map<string, ComplaintItem>();
    for (const c of complaints) byId.set(c.id, c);
    for (const c of crossPsComplaints) {
      if (!byId.has(c.id)) byId.set(c.id, c);
    }
    return Array.from(byId.values());
  }, [complaints, crossPsComplaints]);

  const availableTargetStations = useMemo(() => {
    const myPs = (selectedPrimaryComplaint?.policeStation || currentUser?.stationName || "").trim().toLowerCase();
    const sourceList = targetTab === "COMPLAINTS" ? allTargetComplaints : availableFirs;
    const set = new Set<string>();
    for (const item of sourceList) {
      const ps = (item.policeStation || "").trim();
      if (!ps) continue;
      const psLower = ps.toLowerCase();
      if (crossPsFilter === "MY_PS" && myPs && psLower !== myPs) continue;
      if (crossPsFilter === "OTHER_PS" && myPs && psLower === myPs) continue;
      set.add(ps);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [targetTab, allTargetComplaints, availableFirs, crossPsFilter, selectedPrimaryComplaint?.policeStation, currentUser?.stationName]);

  // Filter complaints for Target selector (exclude primary complaint, support Same/Other PS + PS dropdown + Date)
  const filteredTargetComplaints = useMemo(() => {
    const q = targetSearch.trim().toLowerCase();
    const myPs = (selectedPrimaryComplaint?.policeStation || currentUser?.stationName || "").trim().toLowerCase();
    const available = allTargetComplaints.filter((c) => {
      if (c.id === primaryComplaintId || c.complaintNumber === selectedPrimaryComplaint?.complaintNumber) {
        return false;
      }
      const cPs = (c.policeStation || "").trim().toLowerCase();
      if (crossPsFilter === "MY_PS" && myPs && cPs !== myPs) return false;
      if (crossPsFilter === "OTHER_PS" && myPs && cPs === myPs) return false;
      if (selectedTargetPs && cPs !== selectedTargetPs.trim().toLowerCase()) return false;
      if (targetDateFilter) {
        if (!c.createdAt) return false;
        const d = new Date(c.createdAt);
        if (Number.isNaN(d.getTime())) return false;
        const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (localDate !== targetDateFilter) return false;
      }
      return true;
    });
    if (!q) return available;
    return available.filter((c) => {
      const dateStr = formatDate(c.createdAt).toLowerCase();
      return (
        c.complaintNumber?.toLowerCase().includes(q) ||
        c.complainantName?.toLowerCase().includes(q) ||
        c.incidentPlace?.toLowerCase().includes(q) ||
        c.policeStation?.toLowerCase().includes(q) ||
        c.district?.toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        c.createdAt?.includes(q)
      );
    });
  }, [allTargetComplaints, targetSearch, primaryComplaintId, selectedPrimaryComplaint, crossPsFilter, selectedTargetPs, targetDateFilter, currentUser?.stationName]);

  const selectedTargetComplaints = useMemo(() => {
    return allTargetComplaints.filter((c) =>
      (targetComplaintIds.includes(c.id) || targetComplaintIds.includes(c.complaintNumber)) &&
      c.id !== selectedPrimaryComplaint?.id && c.complaintNumber !== selectedPrimaryComplaint?.complaintNumber
    );
  }, [allTargetComplaints, targetComplaintIds, selectedPrimaryComplaint]);

  const toggleTargetComplaint = (id: string) => {
    const target = allTargetComplaints.find((c) => c.id === id || c.complaintNumber === id);
    if (!target || target.id === selectedPrimaryComplaint?.id) return;
    setTargetComplaintIds((selected) =>
      selected.includes(target.id) || selected.includes(target.complaintNumber)
        ? selected.filter((value) => value !== target.id && value !== target.complaintNumber)
        : [...selected, target.id]
    );
  };

  const removeTargetComplaint = (id: string) => {
    const target = allTargetComplaints.find((c) => c.id === id || c.complaintNumber === id);
    if (!target) return;
    setTargetComplaintIds((selected) => selected.filter((value) => value !== target.id && value !== target.complaintNumber));
  };

  // Filter FIRs for Target selector (support Same/Other PS + PS dropdown + Date)
  const filteredTargetFirs = useMemo(() => {
    const q = firSearch.trim().toLowerCase();
    const myPs = (selectedPrimaryComplaint?.policeStation || currentUser?.stationName || "").trim().toLowerCase();
    const pool = availableFirs.filter((f) => {
      const fPs = (f.policeStation || "").trim().toLowerCase();
      if (crossPsFilter === "MY_PS" && myPs && fPs !== myPs) return false;
      if (crossPsFilter === "OTHER_PS" && myPs && fPs === myPs) return false;
      if (selectedTargetPs && fPs !== selectedTargetPs.trim().toLowerCase()) return false;
      if (targetDateFilter) {
        const raw = f.firDate || f.createdAt;
        if (!raw) return false;
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) return false;
        const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        if (localDate !== targetDateFilter) return false;
      }
      return true;
    });
    if (!q) return pool;
    return pool.filter((f) => {
      const dateStr = formatDate(f.firDate || f.createdAt).toLowerCase();
      return (
        f.firNumber?.toLowerCase().includes(q) ||
        f.cmsFirNumber?.toLowerCase().includes(q) ||
        f.complainantName?.toLowerCase().includes(q) ||
        f.policeStation?.toLowerCase().includes(q) ||
        f.district?.toLowerCase().includes(q) ||
        dateStr.includes(q) ||
        (f.firDate || "").includes(q)
      );
    });
  }, [availableFirs, firSearch, crossPsFilter, selectedTargetPs, targetDateFilter, selectedPrimaryComplaint?.policeStation, currentUser?.stationName]);

  const selectedTargetFirs = useMemo(() => {
    return availableFirs.filter((f) => targetFirIds.includes(f.id));
  }, [availableFirs, targetFirIds]);

  const toggleTargetFir = (firId: string) => {
    setTargetFirIds((selected) =>
      selected.includes(firId)
        ? selected.filter((id) => id !== firId)
        : [...selected, firId]
    );
  };

  const removeTargetFir = (firId: string) => {
    setTargetFirIds((selected) => selected.filter((id) => id !== firId));
  };

  // Complaints that have active links (for Delink Mode)
  const complaintsWithLinks = useMemo(() => {
    return complaints.filter(
      (c) =>
        (c.linkedComplaintsList && c.linkedComplaintsList.length > 0) ||
        (c.linkedComplaintNumber && c.linkedComplaintNumber.trim().length > 0) ||
        (c.linkedFirsList && c.linkedFirsList.length > 0)
    );
  }, [complaints]);

  const filteredDelinkSourceComplaints = useMemo(() => {
    const q = delinkSourceSearch.trim().toLowerCase();
    if (!q) return complaintsWithLinks;
    return complaintsWithLinks.filter((c) => {
      const dateStr = formatDate(c.createdAt).toLowerCase();
      return (
        c.complaintNumber?.toLowerCase().includes(q) ||
        c.complainantName?.toLowerCase().includes(q) ||
        dateStr.includes(q)
      );
    });
  }, [complaintsWithLinks, delinkSourceSearch]);

  const selectedDelinkSourceComplaint = useMemo(() => {
    return complaints.find(
      (c) => c.id === delinkSourceComplaintId || c.complaintNumber === delinkSourceComplaintId
    );
  }, [complaints, delinkSourceComplaintId]);

  // Active links inside the selected delink source complaint (Complaints + FIRs)
  const activeLinksForSource = useMemo(() => {
    if (!selectedDelinkSourceComplaint) return [];
    const list: Array<{
      kind: "COMPLAINT" | "FIR";
      key: string;
      displayNumber: string;
      complainantName?: string;
      linkType?: string;
      reason?: string;
      linkedAt?: string;
      firId?: string;
      firNumber?: string;
    }> = [];

    if (
      selectedDelinkSourceComplaint.linkedComplaintsList &&
      selectedDelinkSourceComplaint.linkedComplaintsList.length > 0
    ) {
      selectedDelinkSourceComplaint.linkedComplaintsList.forEach((item) => {
        list.push({
          kind: "COMPLAINT",
          key: `cmp:${item.complaintNumber}`,
          displayNumber: item.complaintNumber,
          complainantName: item.complainantName,
          linkType: item.linkType,
          reason: item.reason,
          linkedAt: item.linkedAt,
        });
      });
    } else if (selectedDelinkSourceComplaint.linkedComplaintNumber) {
      list.push({
        kind: "COMPLAINT",
        key: `cmp:${selectedDelinkSourceComplaint.linkedComplaintNumber}`,
        displayNumber: selectedDelinkSourceComplaint.linkedComplaintNumber,
        complainantName: "Linked Case",
        linkType: selectedDelinkSourceComplaint.isCrossComplaint ? "CROSS" : "RELATED",
        reason: "Cross-referenced",
      });
    }

    if (
      selectedDelinkSourceComplaint.linkedFirsList &&
      selectedDelinkSourceComplaint.linkedFirsList.length > 0
    ) {
      selectedDelinkSourceComplaint.linkedFirsList.forEach((firLink) => {
        list.push({
          kind: "FIR",
          key: `fir:${firLink.firId || firLink.firNumber}`,
          displayNumber: firLink.cmsFirNumber || firLink.firNumber,
          complainantName: firLink.complainantName,
          linkType: firLink.linkType,
          reason: firLink.reason,
          linkedAt: firLink.linkedAt,
          firId: firLink.firId,
          firNumber: firLink.firNumber,
        });
      });
    }

    return list;
  }, [selectedDelinkSourceComplaint]);

  // Map Complaint linkType to FIR LinkedFIREntry linkType
  const mapToFirLinkType = (
    type: "RELATED" | "CROSS" | "DUPLICATE" | "SAME_ACCUSED"
  ): "DUPLICATE" | "CROSS" | "CONNECTED" => {
    if (type === "DUPLICATE") return "DUPLICATE";
    if (type === "CROSS") return "CROSS";
    return "CONNECTED";
  };

  // Submit Link (Multiple Target Complaints and/or FIRs Support)
  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPrimaryComplaint) {
      alert("Please select the primary complaint.");
      return;
    }
    if (selectedTargetComplaints.length === 0 && selectedTargetFirs.length === 0) {
      alert("Please select at least one target complaint or FIR to link.");
      return;
    }

    const finalReason =
      linkReason === "OTHER_CUSTOM" ? customLinkReason.trim() : linkReason.trim();
    if (!finalReason) {
      alert("Please provide a reason for linking.");
      return;
    }

    setIsSubmitting(true);
    try {
      let lastPrimary: ComplaintItem | undefined;
      const linkedComplaints: string[] = [];
      const linkedFirs: string[] = [];

      // 1. Link selected Complaints mutually (supports Cross-PS)
      if (selectedTargetComplaints.length > 0) {
        const res = await fetch("/api/linking/cross-ps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "LINK_COMPLAINT_TO_COMPLAINTS",
            primaryComplaintId: selectedPrimaryComplaint.id,
            targetComplaintIds: selectedTargetComplaints.map((t) => t.id),
            linkType,
            reason: finalReason,
            officerName: officerName.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to link complaints");
        lastPrimary = data.primary;
        selectedTargetComplaints.forEach((t) => linkedComplaints.push(t.complaintNumber));
      }

      // 2. Link selected FIRs mutually (supports Cross-PS)
      if (selectedTargetFirs.length > 0) {
        const res = await fetch("/api/linking/cross-ps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "LINK_COMPLAINT_TO_FIRS",
            primaryComplaintId: selectedPrimaryComplaint.id,
            targetFirIds: selectedTargetFirs.map((f) => f.id),
            linkType,
            reason: finalReason,
            officerName: officerName.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to link FIRs");
        lastPrimary = data.primary || lastPrimary;
        selectedTargetFirs.forEach((f) => linkedFirs.push(f.cmsFirNumber || f.firNumber));
      }

      await firPersistence.refresh().catch(() => {});

      const parts: string[] = [];
      if (linkedComplaints.length > 0) {
        parts.push(`${linkedComplaints.length} complaint(s) (${linkedComplaints.join(", ")})`);
      }
      if (linkedFirs.length > 0) {
        parts.push(`${linkedFirs.length} FIR(s) (${linkedFirs.join(", ")})`);
      }

      setSuccessToast(
        `Complaint ${selectedPrimaryComplaint.complaintNumber} successfully linked with ${parts.join(" and ")}!`
      );
      if (lastPrimary) {
        onSuccess({ primary: lastPrimary });
      }

      setTimeout(() => {
        setSuccessToast(null);
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error(err);
      alert(`Error linking records: ${err.message || "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Delink (Complaint or FIR mutually)
  const handleDelinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDelinkSourceComplaint) {
      alert("Please select a complaint to delink from.");
      return;
    }
    if (!targetToDelink) {
      alert("Please select the linked complaint or FIR to remove.");
      return;
    }

    const finalReason =
      delinkReason === "OTHER_CUSTOM" ? customDelinkReason.trim() : delinkReason.trim();
    if (!finalReason) {
      alert("Please provide a reason for delinking.");
      return;
    }

    setIsSubmitting(true);
    try {
      let result: { primary: ComplaintItem; target?: ComplaintItem };

      if (targetToDelink.kind === "FIR") {
        const res = await fetch("/api/linking/cross-ps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "DELINK_COMPLAINT_FROM_FIR",
            complaintId: selectedDelinkSourceComplaint.id,
            firId: targetToDelink.firId,
            firNumber: targetToDelink.firNumber || targetToDelink.label,
            reason: finalReason,
            officerName: officerName.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delink FIR");
        await firPersistence.refresh().catch(() => {});
        result = { primary: data.complaint || selectedDelinkSourceComplaint };
      } else {
        const res = await fetch("/api/linking/cross-ps", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "DELINK_COMPLAINT_FROM_COMPLAINT",
            primaryComplaintId: selectedDelinkSourceComplaint.id,
            targetComplaintNumber: targetToDelink.label,
            reason: finalReason,
            officerName: officerName.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delink complaint");
        result = { primary: data.primary || selectedDelinkSourceComplaint };
      }

      setSuccessToast(
        `${targetToDelink.kind === "FIR" ? "FIR" : "Complaint"} ${targetToDelink.label} has been delinked from ${selectedDelinkSourceComplaint.complaintNumber} successfully!`
      );
      onSuccess(result);

      setTimeout(() => {
        setSuccessToast(null);
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error(err);
      alert(`Error delinking record: ${err.message || "Unknown error"}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="relative w-full max-w-3xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[85dvh] sm:max-h-[92vh] flex flex-col animate-in fade-in-50 zoom-in-95">
        
        {/* Header */}
        <div className="bg-[#0b192c] text-white p-4 sm:p-5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  Link & Delink Complaints
                </h2>
              </div>

            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="text-white hover:text-white min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Selector (Link vs Delink) */}
        <div className="bg-slate-100 border-b border-slate-200 p-2 sm:p-3 flex items-center justify-center gap-2 shrink-0">
          <div className="bg-white p-1 rounded-xl border border-slate-200 flex items-center gap-1 shadow-2xs w-full max-w-md">
            <button
              type="button"
              onClick={() => setMode("LINK")}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                mode === "LINK"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Link2 className="w-4 h-4" />
              <span>Link Complaints</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("DELINK")}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                mode === "DELINK"
                  ? "bg-rose-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Unlink className="w-4 h-4" />
              <span>Delink Complaints</span>
            </button>
          </div>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="m-4 p-3 bg-emerald-50 border border-emerald-300 rounded-xl flex items-center gap-2.5 text-emerald-900 text-xs sm:text-sm font-bold animate-in fade-in-50">
            <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* ===================== MODE 1: LINK COMPLAINTS ===================== */}
        {mode === "LINK" && (
          <form onSubmit={handleLinkSubmit} className="p-4 pb-6 sm:p-6 overflow-y-auto space-y-5 flex-1">
            
            {/* Step 1: Select Primary Complaint */}
            <div className="relative" ref={primaryRef}>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                1. Select Primary Complaint <span className="text-red-500">*</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <div
                  onClick={() => setIsPrimaryDropdownOpen(true)}
                  className="flex-1 min-w-[180px] min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-600 shadow-2xs"
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    {selectedPrimaryComplaint ? (
                      <div className="flex items-center gap-2 truncate">
                        <span className="font-mono font-bold text-xs text-emerald-900 bg-emerald-100 px-2 py-0.5 rounded">
                          {selectedPrimaryComplaint.complaintNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate">
                          {selectedPrimaryComplaint.complainantName}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono truncate hidden sm:inline">
                          • {formatDate(selectedPrimaryComplaint.createdAt)}
                        </span>
                      </div>
                    ) : (
                      <input
                        type="text"
                        value={primarySearch}
                        onChange={(e) => {
                          setPrimarySearch(e.target.value);
                          setIsPrimaryDropdownOpen(true);
                        }}
                        onFocus={() => setIsPrimaryDropdownOpen(true)}
                        placeholder="Search by complaint no., name..."
                        style={{ border: "none", boxShadow: "none" }}
                        className="w-full text-xs text-slate-900 placeholder:text-slate-400 !bg-transparent !border-0 !shadow-none !p-0 outline-none"
                      />
                    )}
                  </div>

                {selectedPrimaryComplaint && !preSelectedComplaintId ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPrimaryComplaintId("");
                      setTargetComplaintIds([]);
                      setTargetFirIds([]);
                      setPrimarySearch("");
                      setIsPrimaryDropdownOpen(true);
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
                      setIsPrimaryDropdownOpen((prev) => !prev);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1"
                    title={isPrimaryDropdownOpen ? "Close list" : "Open list"}
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform ${isPrimaryDropdownOpen ? "rotate-180" : ""}`} />
                </button>
              )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="date"
                    value={primaryDateFilter}
                    onChange={(e) => {
                      setPrimaryDateFilter(e.target.value);
                      setIsPrimaryDropdownOpen(true);
                    }}
                    aria-label="Filter Primary Complaint by Date"
                    className="h-[40px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 outline-none focus:border-emerald-600 cursor-pointer"
                  />
                  {primaryDateFilter && (
                    <button
                      type="button"
                      onClick={() => setPrimaryDateFilter("")}
                      title="Clear date filter"
                      className="h-[40px] px-2 text-xs font-bold text-slate-500 hover:text-red-600 bg-white border border-slate-300 rounded-xl cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Primary Dropdown Menu */}
              {isPrimaryDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5 animate-in fade-in-50">
                  {filteredPrimaryComplaints.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">No complaints found</div>
                  ) : (
                    filteredPrimaryComplaints.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          setPrimaryComplaintId(c.id);
                          setTargetComplaintIds([]);
                          setTargetFirIds([]);
                          setIsPrimaryDropdownOpen(false);
                          setPrimarySearch("");
                        }}
                        className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                          c.id === primaryComplaintId
                            ? "bg-emerald-50 text-emerald-900 font-bold border border-emerald-200"
                            : "hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="space-y-0.5 truncate pr-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-emerald-700 bg-emerald-100/70 px-1.5 py-0.5 rounded">
                              {c.complaintNumber}
                            </span>
                            <span className="font-bold text-slate-900 truncate">{c.complainantName}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {c.incidentPlace || "N/A"}
                          </div>
                        </div>
                        <div className="text-right text-[10px] text-slate-500 font-mono shrink-0">
                          {formatDate(c.createdAt)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Step 2: Select Multiple Target Complaints and/or FIRs to Link */}
            <div className="relative" ref={targetRef}>
              <div className="flex flex-wrap items-center justify-between gap-1.5 mb-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    2. Select Target Complaints / FIRs to Link <span className="text-red-500">*</span>
                  </label>
                </div>
                {(selectedTargetComplaints.length > 0 || selectedTargetFirs.length > 0) && (
                  <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    {selectedTargetComplaints.length + selectedTargetFirs.length} selected
                  </span>
                )}
              </div>

              {/* Radio Options + Cross-PS Scope Filter inside Point 2 */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-4 px-3 py-1.5 bg-slate-50 rounded-xl border border-slate-200 w-fit">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="complaint-link-target-type"
                      checked={targetTab === "COMPLAINTS"}
                      onChange={() => {
                        setTargetTab("COMPLAINTS");
                        setIsTargetDropdownOpen(true);
                      }}
                      className="accent-blue-700 cursor-pointer"
                    />
                    <span>Complaints</span>
                    {selectedTargetComplaints.length > 0 && (
                      <span className="px-1.5 py-0.2 bg-blue-600 text-white rounded-full text-[10px] font-bold">
                        {selectedTargetComplaints.length}
                      </span>
                    )}
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="radio"
                      name="complaint-link-target-type"
                      checked={targetTab === "FIRS"}
                      onChange={() => {
                        setTargetTab("FIRS");
                        setIsTargetDropdownOpen(true);
                      }}
                      className="accent-blue-700 cursor-pointer"
                    />
                    <span>FIRs</span>
                    {selectedTargetFirs.length > 0 && (
                      <span className="px-1.5 py-0.2 bg-amber-600 text-white rounded-full text-[10px] font-bold">
                        {selectedTargetFirs.length}
                      </span>
                    )}
                  </label>
                </div>

                <div className="flex items-center gap-4 px-3 py-1.5 bg-purple-50/70 rounded-xl border border-purple-200/80">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-purple-900 cursor-pointer">
                    <input
                      type="radio"
                      name="complaint-link-ps-scope"
                      checked={crossPsFilter === "MY_PS"}
                      onChange={() => {
                        setCrossPsFilter("MY_PS");
                        setSelectedTargetPs("");
                      }}
                      className="accent-purple-700 cursor-pointer"
                    />
                    <span>Same PS</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-purple-900 cursor-pointer">
                    <input
                      type="radio"
                      name="complaint-link-ps-scope"
                      checked={crossPsFilter === "OTHER_PS"}
                      onChange={() => {
                        setCrossPsFilter("OTHER_PS");
                        setSelectedTargetPs("");
                      }}
                      className="accent-purple-700 cursor-pointer"
                    />
                    <span>Other PS</span>
                  </label>
                </div>
              </div>

              {/* Selected Pills Container (Both Complaints & FIRs) */}
              {(selectedTargetComplaints.length > 0 || selectedTargetFirs.length > 0) && (
                <div className="flex flex-wrap gap-1.5 p-2 mb-2 bg-slate-50 border border-slate-200 rounded-xl max-h-28 overflow-y-auto">
                  {selectedTargetComplaints.map((sc) => (
                    <span
                      key={`cmp-${sc.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-blue-300 text-blue-900 rounded-lg text-xs font-semibold shadow-2xs"
                    >
                      <span className="text-[10px] font-bold uppercase text-blue-600 bg-blue-50 px-1 rounded">CMP</span>
                      <span className="font-mono font-bold text-blue-700">{sc.complaintNumber}</span>
                      <span className="text-slate-700 max-w-[120px] truncate">({sc.complainantName})</span>
                      <button
                        type="button"
                        onClick={() => removeTargetComplaint(sc.id)}
                        className="text-slate-400 hover:text-red-600 ml-0.5 p-0.5 rounded cursor-pointer"
                        title="Remove"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                  {selectedTargetFirs.map((sf) => (
                    <span
                      key={`fir-${sf.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-amber-300 text-amber-900 rounded-lg text-xs font-semibold shadow-2xs"
                    >
                      <span className="text-[10px] font-bold uppercase text-amber-700 bg-amber-50 px-1 rounded">FIR</span>
                      <span className="font-mono font-bold text-amber-800">{sf.cmsFirNumber || sf.firNumber}</span>
                      {sf.complainantName && (
                        <span className="text-slate-700 max-w-[120px] truncate">({sf.complainantName})</span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeTargetFir(sf.id)}
                        className="text-slate-400 hover:text-red-600 ml-0.5 p-0.5 rounded cursor-pointer"
                        title="Remove"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setTargetComplaintIds([]);
                      setTargetFirIds([]);
                    }}
                    className="text-[11px] text-red-600 hover:underline font-bold px-2 py-1 self-center cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              )}

              {/* Compact Search Box + Police Station Dropdown + Date Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  onClick={() => setIsTargetDropdownOpen(true)}
                  className="flex-1 min-w-[180px] min-h-[40px] px-3 py-1.5 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-600 shadow-2xs"
                >
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <Search className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      value={targetTab === "COMPLAINTS" ? targetSearch : firSearch}
                      onChange={(e) => {
                        if (targetTab === "COMPLAINTS") {
                          setTargetSearch(e.target.value);
                        } else {
                          setFirSearch(e.target.value);
                        }
                        setIsTargetDropdownOpen(true);
                      }}
                      onFocus={() => setIsTargetDropdownOpen(true)}
                      placeholder={
                        targetTab === "COMPLAINTS"
                          ? "Search by complaint no., name..."
                          : "Search by FIR no., name..."
                      }
                      style={{ border: "none", boxShadow: "none" }}
                      className="w-full text-xs text-slate-900 placeholder:text-slate-400 !bg-transparent !border-0 !shadow-none !p-0 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsTargetDropdownOpen((prev) => !prev);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1 shrink-0"
                    title={isTargetDropdownOpen ? "Close list" : "Open list"}
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform ${isTargetDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                </div>

                <select
                  value={selectedTargetPs}
                  onChange={(e) => {
                    setSelectedTargetPs(e.target.value);
                    setIsTargetDropdownOpen(true);
                  }}
                  aria-label="Filter by Police Station"
                  className="h-[40px] w-44 shrink-0 px-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 font-medium outline-none focus:border-emerald-600 cursor-pointer"
                >
                  <option value="">All Police Stations</option>
                  {availableTargetStations.map((ps) => (
                    <option key={ps} value={ps}>
                      {ps}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="date"
                    value={targetDateFilter}
                    onChange={(e) => {
                      setTargetDateFilter(e.target.value);
                      setIsTargetDropdownOpen(true);
                    }}
                    aria-label="Filter by Date"
                    className="h-[40px] px-2.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 outline-none focus:border-emerald-600 cursor-pointer"
                  />
                  {targetDateFilter && (
                    <button
                      type="button"
                      onClick={() => setTargetDateFilter("")}
                      title="Clear date filter"
                      className="h-[40px] px-2 text-xs font-bold text-slate-500 hover:text-red-600 bg-white border border-slate-300 rounded-xl cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>

              {/* Target Dropdown Menu with Multiple Checkboxes (Complaints or FIRs) */}
              {isTargetDropdownOpen && targetTab === "COMPLAINTS" && (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5 animate-in fade-in-50">
                  <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70 rounded-t-lg">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      {filteredTargetComplaints.length} complaint(s) available
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsTargetDropdownOpen(false)}
                      className="text-xs bg-emerald-600 hover:bg-emerald-700 font-bold px-3 py-1 rounded-md text-white shadow-2xs transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                  {filteredTargetComplaints.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">No complaints found</div>
                  ) : (
                    filteredTargetComplaints.map((c) => {
                      const isSelected = targetComplaintIds.includes(c.id) || targetComplaintIds.includes(c.complaintNumber);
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
                              className="w-4 h-4 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5 truncate">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-bold text-blue-700 bg-blue-100/70 px-1.5 py-0.5 rounded">
                                  {c.complaintNumber}
                                </span>
                                <span className="font-bold text-slate-900 truncate">{c.complainantName}</span>
                                {c.policeStation && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200">
                                    {c.policeStation}
                                  </span>
                                )}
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

              {isTargetDropdownOpen && targetTab === "FIRS" && (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-64 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5 animate-in fade-in-50">
                  <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between gap-2 bg-amber-50/70 rounded-t-lg">
                    <span className="text-[11px] font-bold text-amber-800 uppercase tracking-wider">
                      {isLoadingFirs ? "Loading FIRs..." : `${filteredTargetFirs.length} FIR(s) available`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsTargetDropdownOpen(false)}
                      className="text-xs bg-emerald-600 hover:bg-emerald-700 font-bold px-3 py-1 rounded-md text-white shadow-2xs transition-colors cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                  {isLoadingFirs ? (
                    <div className="p-3 text-center text-xs text-slate-500">Loading FIR records...</div>
                  ) : filteredTargetFirs.length === 0 ? (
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
                              ? "bg-amber-50/90 text-amber-900 font-bold border border-amber-300"
                              : "hover:bg-slate-50 text-slate-800"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-2">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="w-4 h-4 text-amber-600 rounded border-slate-300 focus:ring-amber-500 cursor-pointer shrink-0"
                            />
                            <div className="space-y-0.5 truncate">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-amber-800 bg-amber-100/80 px-1.5 py-0.5 rounded">
                                  {f.cmsFirNumber || f.firNumber}
                                </span>
                                <span className="font-bold text-slate-900 truncate">
                                  {f.complainantName || "Unknown Complainant"}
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
            </div>

            {/* Step 3: Link Type Selection */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                3. Select Relationship Type <span className="text-red-500">*</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {LINK_TYPE_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setLinkType(opt.key)}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                      linkType === opt.key
                        ? "border-emerald-600 bg-emerald-50/80 ring-2 ring-emerald-500/20 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">{opt.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-500">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Step 4: Reason for Linking */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                4. Ground / Reason for Linking <span className="text-red-500">*</span>
              </label>
              <select
                value={linkReason}
                onChange={(e) => setLinkReason(e.target.value)}
                className="w-full text-xs px-3 py-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 mb-2"
              >
                {LINK_REASON_PRESETS.map((rs, idx) => (
                  <option key={idx} value={rs}>
                    {rs}
                  </option>
                ))}
                <option value="OTHER_CUSTOM">Other Reason (Type custom reason)...</option>
              </select>

              {linkReason === "OTHER_CUSTOM" && (
                <textarea
                  rows={2}
                  value={customLinkReason}
                  onChange={(e) => setCustomLinkReason(e.target.value)}
                  placeholder="Enter detailed reason for linking..."
                  className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                />
              )}
            </div>

            {/* Step 5: Officer */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Authorized By
              </label>
              <input
                type="text"
                value={officerName}
                onChange={(e) => setOfficerName(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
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
                disabled={isSubmitting || !selectedPrimaryComplaint || (selectedTargetComplaints.length === 0 && selectedTargetFirs.length === 0)}
                className="px-5 py-2.5 text-xs font-bold bg-[#0b192c] hover:bg-slate-800 text-white rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Link2 className="w-4 h-4 text-emerald-400" />
                <span>{isSubmitting ? "Linking..." : "Confirm Linking"}</span>
              </button>
            </div>
          </form>
        )}

        {/* ===================== MODE 2: DELINK COMPLAINTS ===================== */}
        {mode === "DELINK" && (
          <form onSubmit={handleDelinkSubmit} className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
            
            {/* Step 1: Select Complaint that has active links */}
            <div className="relative" ref={delinkSourceRef}>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                1. Select Complaint with Active Links <span className="text-red-500">*</span>
              </label>

              <div
                onClick={() => setIsDelinkSourceDropdownOpen(true)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-white border border-slate-300 rounded-xl flex items-center justify-between cursor-pointer hover:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20 focus-within:border-rose-600 shadow-2xs"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 shrink-0" />
                  {selectedDelinkSourceComplaint ? (
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono font-bold text-xs text-rose-900 bg-rose-100 px-2 py-0.5 rounded">
                        {selectedDelinkSourceComplaint.complaintNumber}
                      </span>
                      <span className="text-xs font-bold text-slate-800 truncate">
                        {selectedDelinkSourceComplaint.complainantName}
                      </span>
                      <span className="text-[11px] text-slate-500 font-mono truncate hidden sm:inline">
                        • {activeLinksForSource.length} Linked Case(s)
                      </span>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={delinkSourceSearch}
                      onChange={(e) => {
                        setDelinkSourceSearch(e.target.value);
                        setIsDelinkSourceDropdownOpen(true);
                      }}
                      onFocus={() => setIsDelinkSourceDropdownOpen(true)}
                      placeholder="Search linked complaint by number, name, or date..."
                      className="w-full text-xs text-slate-900 placeholder:text-slate-400 bg-transparent outline-none"
                    />
                  )}
                </div>

                {selectedDelinkSourceComplaint && !preSelectedComplaintId ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDelinkSourceComplaintId("");
                      setTargetToDelink(null);
                      setDelinkSourceSearch("");
                      setIsDelinkSourceDropdownOpen(true);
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
                      setIsDelinkSourceDropdownOpen((prev) => !prev);
                    }}
                    className="text-slate-400 hover:text-slate-700 cursor-pointer pl-1"
                    title={isDelinkSourceDropdownOpen ? "Close list" : "Open list"}
                  >
                    <ChevronDown className={`w-4 h-4 transition-transform ${isDelinkSourceDropdownOpen ? "rotate-180" : ""}`} />
                  </button>
                )}
              </div>

              {/* Delink Source Dropdown Menu */}
              {isDelinkSourceDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 max-h-56 bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto z-50 p-1.5 animate-in fade-in-50">
                  {filteredDelinkSourceComplaints.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">
                      No linked complaints found
                    </div>
                  ) : (
                    filteredDelinkSourceComplaints.map((c) => (
                      <div
                        key={c.id}
                        onClick={() => {
                          setDelinkSourceComplaintId(c.id);
                          setTargetToDelink(null);
                          setIsDelinkSourceDropdownOpen(false);
                          setDelinkSourceSearch("");
                        }}
                        className={`p-2.5 rounded-lg cursor-pointer flex items-center justify-between text-xs transition-colors ${
                          c.id === delinkSourceComplaintId
                            ? "bg-rose-50 text-rose-900 font-bold border border-rose-200"
                            : "hover:bg-slate-50 text-slate-800"
                        }`}
                      >
                        <div className="space-y-0.5 truncate pr-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-rose-700 bg-rose-100/70 px-1.5 py-0.5 rounded">
                              {c.complaintNumber}
                            </span>
                            <span className="font-bold text-slate-900 truncate">{c.complainantName}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            Linked: {(c.linkedComplaintsList?.length || (c.linkedComplaintNumber ? 1 : 0))} complaint(s)
                            {c.linkedFirsList && c.linkedFirsList.length > 0 ? ` • ${c.linkedFirsList.length} FIR(s)` : ""}
                          </div>
                        </div>
                        <div className="text-right text-[10px] text-slate-500 font-mono shrink-0">
                          {formatDate(c.createdAt)}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Step 2: Choose which linked complaint to remove */}
            {selectedDelinkSourceComplaint && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                  2. Select Linked Case to Delink <span className="text-red-500">*</span>
                </label>

                {activeLinksForSource.length === 0 ? (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800">
                    No other complaints are currently linked with this complaint.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeLinksForSource.map((linkItem) => {
                      const isSelected = targetToDelink?.key === linkItem.key;
                      const isFir = linkItem.kind === "FIR";
                      return (
                        <div
                          key={linkItem.key}
                          onClick={() =>
                            setTargetToDelink({
                              kind: linkItem.kind,
                              key: linkItem.key,
                              label: linkItem.displayNumber,
                              firId: linkItem.firId,
                              firNumber: linkItem.firNumber,
                            })
                          }
                          className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                            isSelected
                              ? "border-rose-600 bg-rose-50/80 ring-2 ring-rose-500/20 shadow-xs"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                  isFir
                                    ? "bg-amber-100 text-amber-800 border border-amber-200"
                                    : "bg-blue-50 text-blue-700 border border-blue-200"
                                }`}
                              >
                                {isFir ? "FIR" : "Complaint"}
                              </span>
                              <span
                                className={`font-mono font-bold text-xs px-2 py-0.5 rounded ${
                                  isFir
                                    ? "text-amber-900 bg-amber-100"
                                    : "text-blue-900 bg-blue-100"
                                }`}
                              >
                                {linkItem.displayNumber}
                              </span>
                              {linkItem.linkType && (
                                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-800">
                                  {linkItem.linkType}
                                </span>
                              )}
                            </div>
                            {linkItem.complainantName && (
                              <p className="text-[11px] font-semibold text-slate-700">
                                {linkItem.complainantName}
                              </p>
                            )}
                            {linkItem.reason && (
                              <p className="text-[11px] text-slate-600">
                                <strong>Reason:</strong> {linkItem.reason}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0 flex items-center gap-2">
                            <span
                              className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                                isSelected
                                  ? "bg-rose-600 text-white"
                                  : "bg-slate-100 text-slate-700 hover:bg-rose-100 hover:text-rose-800"
                              }`}
                            >
                              {isSelected ? "Selected" : "Select"}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Delink Reason */}
            <div className="relative">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                3. Reason for Delinking <span className="text-red-500">*</span>
              </label>
              <div className="relative mb-2">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={delinkDropdownOpen}
                  onClick={() => setDelinkDropdownOpen((prev) => !prev)}
                  className="w-full min-h-[44px] text-xs px-3 py-2.5 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600 flex items-center justify-between gap-2 text-left text-slate-800 cursor-pointer"
                >
                  <span className="whitespace-normal break-words leading-snug flex-1">
                    {delinkReason === "OTHER_CUSTOM" ? "Other Reason (Type custom reason)..." : delinkReason}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      delinkDropdownOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {delinkDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setDelinkDropdownOpen(false)}
                    />
                    <div
                      role="listbox"
                      aria-label="Reason for Delinking"
                      className="absolute left-0 right-0 bottom-full mb-1.5 z-40 max-h-52 overflow-y-auto bg-white border border-slate-300 rounded-xl shadow-xl py-1 divide-y divide-slate-100"
                    >
                      {[...DELINK_REASON_PRESETS, "OTHER_CUSTOM"].map((rs, idx) => {
                        const label = rs === "OTHER_CUSTOM" ? "Other Reason (Type custom reason)..." : rs;
                        const isSelected = delinkReason === rs;
                        return (
                          <button
                            key={idx}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setDelinkReason(rs);
                              setDelinkDropdownOpen(false);
                            }}
                            className={`w-full min-h-[44px] px-3 py-2 text-left text-xs whitespace-normal break-words leading-snug flex items-start justify-between gap-2 hover:bg-rose-50/70 transition-colors cursor-pointer ${
                              isSelected ? "bg-rose-50 text-rose-900 font-bold" : "text-slate-700 font-medium"
                            }`}
                          >
                            <span className="flex-1">{label}</span>
                            {isSelected && <CheckCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {delinkReason === "OTHER_CUSTOM" && (
                <textarea
                  rows={2}
                  value={customDelinkReason}
                  onChange={(e) => setCustomDelinkReason(e.target.value)}
                  placeholder="Enter detailed reason for delinking..."
                  className="w-full text-xs p-2.5 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
                />
              )}
            </div>

            {/* Step 4: Officer */}
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Authorized By
              </label>
              <input
                type="text"
                value={officerName}
                onChange={(e) => setOfficerName(e.target.value)}
                className="w-full text-xs px-3 py-2 bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-rose-500/20 focus:border-rose-600"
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
                disabled={isSubmitting || !selectedDelinkSourceComplaint || !targetToDelink}
                className="px-5 py-2.5 text-xs font-bold bg-[#0b192c] hover:bg-slate-800 text-white rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Unlink className="w-4 h-4 text-rose-400" />
                <span>{isSubmitting ? "Delinking..." : "Confirm Delink"}</span>
              </button>
            </div>
          </form>
        )}

      </div>
    </div>
  );
}
