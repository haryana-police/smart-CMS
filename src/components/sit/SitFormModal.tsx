"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { formatSitDisplayNumber } from "@/lib/sitRoles";
import { cn, formatDate } from "@/lib/utils";
import type {
  SitFirOption,
  SitFirOptionResponse,
  SitFirSummary,
  SitMemberInfo,
  SitOfficerOption,
  SitOptionsResponse,
  SitStationOption,
  SitSummary,
} from "@/types/sit";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Crown,
  Loader2,
  MapPin,
  Search,
  X,
} from "lucide-react";

const FIR_STATUS_FILTERS = [
  { key: "ALL", en: "All Status", hi: "सभी स्थिति" },
  { key: "UNDER_INVESTIGATION", en: "Under Investigation", hi: "विवेचनाधीन" },
  { key: "COMPLETED", en: "Completed", hi: "पूर्ण" },
  { key: "PENDING_SUPERVISORY_REVIEW", en: "Pending Review", hi: "समीक्षाधीन" },
  { key: "CHARGESHEET_FILED", en: "Chargesheet Filed", hi: "चार्जशीट दाखिल" },
  { key: "CLOSURE_REPORT_FILED", en: "Closure Filed", hi: "क्लोज़र रिपोर्ट" },
  { key: "UNTRACED", en: "Untraced", hi: "अनट्रेस्ड" },
];

interface MemberDraft {
  key: string;
  userId?: string;
  name: string;
  rank?: string;
  pno?: string;
  stationName?: string;
  isCustom: boolean;
  isHead: boolean;
}

interface SitFormModalProps {
  mode: "create" | "edit";
  initialSit?: SitSummary;
  onClose: () => void;
  onSaved: (sit: SitSummary) => void;
}

function draftFromMember(member: SitMemberInfo): MemberDraft {
  return {
    key: member.userId ? `user:${member.userId}` : `custom:${member.id}`,
    userId: member.userId || undefined,
    name: member.name,
    rank: member.rank || undefined,
    pno: member.pno || undefined,
    stationName: member.policeStation || undefined,
    isCustom: member.isCustom || !member.userId,
    isHead: Boolean(member.isHead),
  };
}

function memberInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

export function SitFormModal({ mode, initialSit, onClose, onSaved }: SitFormModalProps) {
  const { language } = useLanguage();
  const isHi = language === "hi";

  const [title, setTitle] = useState(initialSit?.title || "");
  const [purpose, setPurpose] = useState(initialSit?.purpose || "");
  const [selectedFirs, setSelectedFirs] = useState<Record<string, SitFirSummary>>(() =>
    Object.fromEntries((initialSit?.firs || []).map((fir) => [fir.id, fir])),
  );
  const [members, setMembers] = useState<MemberDraft[]>(() =>
    (initialSit?.members || []).map(draftFromMember),
  );

  // D5: Duplicate FIR confirmation state
  const [duplicateConfirmFir, setDuplicateConfirmFir] = useState<SitFirOption | null>(null);
  const [firTab, setFirTab] = useState<"all" | "selected">("all");

  const [stations, setStations] = useState<SitStationOption[]>([]);
  const [optionsLoading, setOptionsLoading] = useState(true);
  const [optionsError, setOptionsError] = useState("");
  const [optionsTick, setOptionsTick] = useState(0);

  // FIR Register-inspired search & filters
  const [firSearch, setFirSearch] = useState("");
  const [debouncedFirSearch, setDebouncedFirSearch] = useState("");
  const [firStation, setFirStation] = useState("");
  const [firYear, setFirYear] = useState("");
  const [firStatus, setFirStatus] = useState("ALL");
  const [firDateFrom, setFirDateFrom] = useState("");
  const [firDateTo, setFirDateTo] = useState("");
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [firRows, setFirRows] = useState<SitFirOption[]>([]);
  const [firTotal, setFirTotal] = useState(0);
  const [firPage, setFirPage] = useState(1);
  const [firTotalPages, setFirTotalPages] = useState(1);
  const [firLoading, setFirLoading] = useState(true);
  const [firError, setFirError] = useState("");
  const [firTick, setFirTick] = useState(0);
  const firRequestRef = useRef(0);

  const [memberStationId, setMemberStationId] = useState("");
  const [officers, setOfficers] = useState<SitOfficerOption[]>([]);
  const [officersLoading, setOfficersLoading] = useState(false);
  const [officersError, setOfficersError] = useState("");
  const [memberMode, setMemberMode] = useState<"io" | "other">("io");
  const [memberOfficerId, setMemberOfficerId] = useState("");
  const [customName, setCustomName] = useState("");
  const [memberError, setMemberError] = useState("");

  const [submitError, setSubmitError] = useState("");
  const [saving, setSaving] = useState(false);

  useEscapeKey(!saving, onClose);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    fetch("/api/sit/options", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<SitOptionsResponse> & { error?: string };
        if (!response.ok) throw new Error(body.error || "Could not load your station scope.");
        return body as SitOptionsResponse;
      })
      .then((body) => {
        if (cancelled) return;
        const list = body.stations || [];
        setStations(list);
        if (list.length === 1) {
          setMemberStationId(list[0].id);
          setOfficersLoading(true);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setOptionsError(error instanceof Error ? error.message : "Could not load your station scope.");
      })
      .finally(() => {
        if (!cancelled) setOptionsLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [optionsTick]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedFirSearch(firSearch);
      setFirPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [firSearch]);

  useEffect(() => {
    const controller = new AbortController();
    const requestId = ++firRequestRef.current;
    const params = new URLSearchParams({ page: String(firPage), limit: "30" });
    if (debouncedFirSearch.trim()) params.set("search", debouncedFirSearch.trim());
    if (firStation) params.set("stationId", firStation);
    if (firYear) params.set("year", firYear);
    if (firStatus && firStatus !== "ALL") params.set("status", firStatus);
    if (firDateFrom) params.set("dateFrom", firDateFrom);
    if (firDateTo) params.set("dateTo", firDateTo);
    fetch(`/api/sit/fir-options?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<SitFirOptionResponse> & { error?: string };
        if (!response.ok) throw new Error(body.error || "Could not load FIRs.");
        return body as SitFirOptionResponse;
      })
      .then((body) => {
        if (requestId !== firRequestRef.current) return;
        setFirRows(body.records || []);
        setFirTotal(body.total || 0);
        setFirPage(body.page || 1);
        setFirTotalPages(body.totalPages || 1);
        if (Array.isArray(body.availableYears)) setAvailableYears(body.availableYears);
      })
      .catch((error: unknown) => {
        if (requestId === firRequestRef.current) {
          setFirError(error instanceof Error ? error.message : "Could not load FIRs.");
        }
      })
      .finally(() => {
        if (requestId === firRequestRef.current) setFirLoading(false);
      });
    return () => controller.abort();
  }, [debouncedFirSearch, firStation, firYear, firStatus, firDateFrom, firDateTo, firPage, firTick]);

  useEffect(() => {
    if (!memberStationId) return;
    const controller = new AbortController();
    fetch(`/api/sit/options?stationId=${encodeURIComponent(memberStationId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<SitOptionsResponse> & { error?: string };
        if (!response.ok) throw new Error(body.error || "Could not load the IO roster.");
        return body as SitOptionsResponse;
      })
      .then((body) => {
        if (!controller.signal.aborted) setOfficers(body.officers || []);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setOfficersError(error instanceof Error ? error.message : "Could not load the IO roster.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setOfficersLoading(false);
      });
    return () => controller.abort();
  }, [memberStationId]);

  const availableOfficers = useMemo(
    () => officers.filter((officer) => !members.some((member) => member.userId === officer.id)),
    [officers, members],
  );

  const applyFirToggle = (fir: SitFirSummary) => {
    setSelectedFirs((current) => {
      const next = { ...current };
      if (next[fir.id]) delete next[fir.id];
      else next[fir.id] = fir;
      return next;
    });
    setSubmitError("");
  };

  const handleFirCheckboxClick = (fir: SitFirOption) => {
    const alreadySelected = Boolean(selectedFirs[fir.id]);
    if (alreadySelected) {
      applyFirToggle(fir);
      return;
    }
    const otherActiveSits = fir.activeSits.filter((s) => s.id !== initialSit?.id);
    if (otherActiveSits.length > 0) {
      // D5: ask confirmation before adding a FIR already inside another active SIT
      setDuplicateConfirmFir(fir);
      return;
    }
    applyFirToggle(fir);
  };

  const addRosterMember = () => {
    const officer = officers.find((item) => item.id === memberOfficerId);
    if (!officer) {
      setMemberError(isHi ? "कृपया पहले सूची से IO चुनें।" : "Select an IO from the list before adding.");
      return;
    }
    if (members.some((member) => member.userId === officer.id)) {
      setMemberError(isHi ? "यह IO पहले से सदस्य है।" : "This IO is already a member.");
      return;
    }
    const shouldDefaultHead = !members.some((m) => m.isHead);
    setMembers((current) => [
      ...current,
      {
        key: `user:${officer.id}`,
        userId: officer.id,
        name: officer.name,
        rank: officer.rank,
        pno: officer.pno,
        stationName: officer.stationName,
        isCustom: false,
        isHead: shouldDefaultHead,
      },
    ]);
    setMemberOfficerId("");
    setMemberError("");
  };

  const designateHead = (targetKey: string) => {
    setMembers((current) =>
      current.map((member) => ({
        ...member,
        isHead: !member.isCustom && Boolean(member.userId) && member.key === targetKey,
      })),
    );
  };

  const addCustomMember = () => {
    const name = customName.trim();
    if (!name) {
      setMemberError(isHi ? "सदस्य का नाम दर्ज करें।" : "Enter the member's name.");
      return;
    }
    setMembers((current) => [
      ...current,
      {
        key: `custom:${Date.now()}:${name}`,
        name,
        isCustom: true,
        isHead: false,
      },
    ]);
    setCustomName("");
    setMemberError("");
  };

  const submit = async () => {
    const firIds = Object.keys(selectedFirs);
    if (!firIds.length) {
      setSubmitError(isHi ? "कम से कम एक FIR चुनें।" : "Select at least one FIR to club into this SIT.");
      return;
    }
    if (!members.length) {
      setSubmitError(isHi ? "कम से कम एक SIT सदस्य जोड़ें।" : "Add at least one SIT member.");
      return;
    }
    setSubmitError("");
    setSaving(true);
    const memberPayload = members.map((member) =>
      member.userId
        ? { userId: member.userId, isHead: member.isHead }
        : { name: member.name, rank: member.rank, pno: member.pno, isHead: false },
    );
    const basePayload = { firIds, members: memberPayload };
    const payload =
      mode === "edit"
        ? { ...basePayload, title: title.trim() || null, purpose: purpose.trim() || null }
        : { ...basePayload, title: title.trim() || undefined, purpose: purpose.trim() || undefined };
    try {
      const response = await fetch(
        mode === "edit" && initialSit ? `/api/sit/${encodeURIComponent(initialSit.id)}` : "/api/sit",
        {
          method: mode === "edit" ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = (await response.json().catch(() => ({}))) as { sit?: SitSummary; error?: string };
      if (!response.ok || !body.sit) throw new Error(body.error || "Could not save the SIT.");
      onSaved(body.sit);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not save the SIT.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-950/65 p-2 backdrop-blur-sm sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sit-form-title"
        className="my-auto flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-800 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 bg-[#0b192c] px-4 py-2.5 text-white">
          <div className="min-w-0">
            <h2 id="sit-form-title" className="text-sm font-bold tracking-tight" style={{ color: "#ffffff" }}>
              {mode === "edit"
                ? isHi ? "SIT संपादित करें" : "Edit SIT"
                : isHi ? "नई SIT बनाएं" : "Create SIT"}
            </h2>
            {mode === "edit" && initialSit && (
              <p className="truncate font-mono text-[10.5px] text-slate-300">
                {formatSitDisplayNumber(initialSit.sitNumber)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close SIT form"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5 pb-5">
          {submitError && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] text-rose-700">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}

          {/* Details */}
          <section className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700">
                {isHi ? "शीर्षक (वैकल्पिक)" : "Title (optional)"}
              </span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={200}
                placeholder={isHi ? "उदा. साइबर फ्रॉड जांच दल" : "e.g. Cyber fraud task force"}
                className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-[#203c88] focus:ring-2 focus:ring-[#203c88]/15"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-semibold text-slate-700">
                {isHi ? "उद्देश्य / टिप्पणी (वैकल्पिक)" : "Purpose / remarks (optional)"}
              </span>
              <input
                type="text"
                value={purpose}
                onChange={(event) => setPurpose(event.target.value)}
                maxLength={4000}
                placeholder={isHi ? "टीम गठन का कारण..." : "Why this team is being constituted..."}
                className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-[#203c88] focus:ring-2 focus:ring-[#203c88]/15"
              />
            </label>
          </section>

          {/* FIR Selection — Option 3: Tabbed View (All FIRs | Selected FIRs) */}
          <section className="space-y-2 border-t border-slate-100 pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  {isHi ? "क्लब करने हेतु FIR" : "FIRs to club"} <span className="text-rose-600">*</span>
                </h3>
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5">
                  <button
                    type="button"
                    aria-pressed={firTab === "all"}
                    onClick={() => setFirTab("all")}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      firTab === "all"
                        ? "bg-[#0b192c] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    {isHi ? "सभी FIR" : "All FIRs"}
                  </button>
                  <button
                    type="button"
                    aria-pressed={firTab === "selected"}
                    onClick={() => setFirTab("selected")}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                      firTab === "selected"
                        ? "bg-[#0b192c] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    )}
                  >
                    <span>{isHi ? "चयनित FIR" : "Selected FIRs"}</span>
                    <span
                      className={cn(
                        "inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.2 text-[9.5px] font-extrabold",
                        firTab === "selected"
                          ? "bg-amber-400 text-[#0b192c]"
                          : Object.keys(selectedFirs).length > 0
                            ? "bg-amber-200 text-amber-900"
                            : "bg-slate-200 text-slate-600",
                      )}
                    >
                      {Object.keys(selectedFirs).length}
                    </span>
                  </button>
                </div>
              </div>

              {Object.keys(selectedFirs).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFirs({});
                    setFirTab("all");
                  }}
                  className="text-[11px] font-semibold text-rose-600 hover:text-rose-800 hover:underline"
                >
                  {isHi ? "सभी हटाएं" : "Clear all"}
                </button>
              )}
            </div>

            {firTab === "selected" ? (
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                {Object.keys(selectedFirs).length === 0 ? (
                  <div className="px-3 py-8 text-center text-xs text-slate-500">
                    <p>{isHi ? "अभी कोई FIR चयनित नहीं है।" : "No FIRs selected yet."}</p>
                    <button
                      type="button"
                      onClick={() => setFirTab("all")}
                      className="mt-2 font-semibold text-[#203c88] underline underline-offset-2"
                    >
                      {isHi ? "FIR चुनने के लिए 'सभी FIR' पर जाएं" : "Switch to 'All FIRs' to select FIRs"}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="max-h-[260px] overflow-x-auto overflow-y-auto">
                      <table className="w-full min-w-[640px] border-collapse text-left text-[11px]">
                        <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="w-9 px-2.5 py-2 text-center">
                              <input
                                type="checkbox"
                                checked
                                aria-label="Clear all selected FIRs"
                                onChange={() => setSelectedFirs({})}
                                className="h-3.5 w-3.5 cursor-pointer accent-[#0b192c]"
                              />
                            </th>
                            <th className="px-2.5 py-2">{isHi ? "FIR नंबर" : "FIR No."}</th>
                            <th className="px-2.5 py-2">{isHi ? "दिनांक" : "Date"}</th>
                            <th className="px-2.5 py-2">{isHi ? "धारा" : "Section"}</th>
                            <th className="px-2.5 py-2">{isHi ? "शिकायतकर्ता" : "Complainant"}</th>
                            <th className="px-2.5 py-2">{isHi ? "थाना" : "Police Station"}</th>
                            <th className="w-16 px-2.5 py-2 text-center">{isHi ? "हटाएं" : "Remove"}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Object.values(selectedFirs).map((fir) => (
                            <tr
                              key={fir.id}
                              className="transition-colors odd:bg-white even:bg-slate-50/40 hover:bg-rose-50/30"
                            >
                              <td className="px-2.5 py-2 text-center align-middle">
                                <input
                                  type="checkbox"
                                  checked
                                  onChange={() => applyFirToggle(fir)}
                                  className="h-3.5 w-3.5 cursor-pointer accent-[#0b192c]"
                                />
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 align-middle font-mono text-[11px] font-bold text-[#0b192c]">
                                {fir.firNumber || fir.id}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 align-middle font-mono text-[10.5px] text-slate-600">
                                {fir.firDate ? formatDate(fir.firDate) : "—"}
                              </td>
                              <td className="max-w-[210px] truncate px-2.5 py-2 align-middle text-slate-700" title={fir.actsAndSections || ""}>
                                {fir.actsAndSections || "—"}
                              </td>
                              <td className="max-w-[150px] truncate px-2.5 py-2 align-middle font-medium text-slate-800" title={fir.complainantName || ""}>
                                {fir.complainantName || "—"}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 align-middle text-slate-600">
                                {fir.policeStation || "—"}
                              </td>
                              <td className="px-2.5 py-2 text-center align-middle">
                                <button
                                  type="button"
                                  onClick={() => applyFirToggle(fir)}
                                  aria-label={`Remove ${fir.firNumber || fir.id}`}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-100 hover:text-rose-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="border-t border-slate-200 bg-slate-50/90 px-3 py-1.5 text-[10.5px] text-slate-500">
                      {isHi
                        ? "और FIR जोड़ने के लिए 'सभी FIR' टैब पर जाएं।"
                        : "Switch to 'All FIRs' tab to add more FIRs."}
                    </div>
                  </>
                )}
              </div>
            ) : (
            <>

            {/* D5: Duplicate FIR inline confirmation */}
            {duplicateConfirmFir && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                <span className="flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                  <span>
                    <strong>{duplicateConfirmFir.firNumber || duplicateConfirmFir.id}</strong>{" "}
                    {isHi ? "पहले से सक्रिय SIT में है" : "is already in active SIT"}{" "}
                    ({duplicateConfirmFir.activeSits.filter((s) => s.id !== initialSit?.id).map((s) => s.sitNumber).join(", ")}).{" "}
                    {isHi ? "क्या फिर भी जोड़ना चाहते हैं?" : "Add it anyway?"}
                  </span>
                </span>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[10.5px]"
                    onClick={() => setDuplicateConfirmFir(null)}
                  >
                    {isHi ? "रद्द करें" : "Cancel"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-6 px-2 text-[10.5px]"
                    onClick={() => {
                      applyFirToggle(duplicateConfirmFir);
                      setDuplicateConfirmFir(null);
                    }}
                  >
                    {isHi ? "फिर भी जोड़ें" : "Add anyway"}
                  </Button>
                </div>
              </div>
            )}

            {/* FIR Register-style filter bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={firSearch}
                  onChange={(event) => {
                    setFirSearch(event.target.value);
                    setFirLoading(true);
                    setFirError("");
                  }}
                  placeholder={isHi ? "FIR नंबर, धारा, IO..." : "FIR no., section, IO..."}
                  className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-800 outline-none focus:border-[#203c88]"
                />
              </div>
              <select
                value={firYear}
                onChange={(e) => {
                  setFirYear(e.target.value);
                  setFirPage(1);
                  setFirLoading(true);
                }}
                aria-label="Filter by year"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-[#203c88]"
              >
                <option value="">{isHi ? "सभी वर्ष" : "All Years"}</option>
                {availableYears.map((y) => (
                  <option key={y} value={String(y)}>{y}</option>
                ))}
              </select>
              <select
                value={firStatus}
                onChange={(e) => {
                  setFirStatus(e.target.value);
                  setFirPage(1);
                  setFirLoading(true);
                }}
                aria-label="Filter by status"
                className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-[#203c88]"
              >
                {FIR_STATUS_FILTERS.map((opt) => (
                  <option key={opt.key} value={opt.key}>{isHi ? opt.hi : opt.en}</option>
                ))}
              </select>
              {stations.length > 1 && (
                <select
                  value={firStation}
                  onChange={(e) => {
                    setFirStation(e.target.value);
                    setFirPage(1);
                    setFirLoading(true);
                  }}
                  aria-label="Filter by station"
                  className="h-8 max-w-[160px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-[#203c88]"
                >
                  <option value="">{isHi ? "सभी थाने" : "All Stations"}</option>
                  {stations.map((station) => (
                    <option key={station.id} value={station.id}>{station.name}</option>
                  ))}
                </select>
              )}

              <div className="flex h-8 items-center gap-1">
                <input
                  type="date"
                  value={firDateFrom}
                  max={firDateTo || undefined}
                  onChange={(e) => {
                    setFirDateFrom(e.target.value);
                    setFirPage(1);
                    setFirLoading(true);
                  }}
                  aria-label="From date"
                  title={isHi ? "शुरुआती तारीख" : "From date"}
                  className="h-8 w-[132px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-[#203c88]"
                />
                <span className="text-[10px] text-slate-400">–</span>
                <input
                  type="date"
                  value={firDateTo}
                  min={firDateFrom || undefined}
                  onChange={(e) => {
                    setFirDateTo(e.target.value);
                    setFirPage(1);
                    setFirLoading(true);
                  }}
                  aria-label="To date"
                  title={isHi ? "अंतिम तारीख" : "To date"}
                  className="h-8 w-[132px] rounded-lg border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-[#203c88]"
                />
                {(firDateFrom || firDateTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFirDateFrom("");
                      setFirDateTo("");
                      setFirPage(1);
                      setFirLoading(true);
                    }}
                    aria-label="Clear date range"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {firError && (
              <div className="flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700">
                <span>{firError}</span>
                <button type="button" onClick={() => setFirTick((v) => v + 1)} className="font-semibold underline">
                  {isHi ? "पुनः प्रयास" : "Retry"}
                </button>
              </div>
            )}

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              {firLoading && firRows.length === 0 ? (
                <div className="flex items-center justify-center gap-2 px-3 py-8 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {isHi ? "FIR लोड हो रही हैं..." : "Loading FIRs..."}
                </div>
              ) : firRows.length === 0 ? (
                <div className="px-3 py-8 text-center text-xs text-slate-500">
                  {isHi ? "इस खोज से कोई FIR नहीं मिली।" : "No FIRs match these filters."}
                </div>
              ) : (
                <div className="max-h-[260px] overflow-x-auto overflow-y-auto">
                  <table className="w-full min-w-[680px] border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 text-[9.5px] font-bold uppercase tracking-wider text-slate-500 backdrop-blur-xs">
                      <tr>
                        <th className="w-9 px-2.5 py-2 text-center">
                          <input
                            type="checkbox"
                            aria-label="Select all visible FIRs"
                            checked={
                              firRows.length > 0 &&
                              firRows.every((r) => Boolean(selectedFirs[r.id]))
                            }
                            onChange={(e) => {
                              const shouldSelect = e.target.checked;
                              setSelectedFirs((current) => {
                                const next = { ...current };
                                for (const row of firRows) {
                                  if (shouldSelect) {
                                    const otherActive = row.activeSits.filter((s) => s.id !== initialSit?.id);
                                    if (otherActive.length === 0) next[row.id] = row;
                                  } else {
                                    delete next[row.id];
                                  }
                                }
                                return next;
                              });
                            }}
                            className="h-3.5 w-3.5 cursor-pointer accent-[#0b192c]"
                          />
                        </th>
                        <th className="px-2.5 py-2">{isHi ? "FIR नंबर" : "FIR No."}</th>
                        <th className="px-2.5 py-2">{isHi ? "दिनांक" : "Date"}</th>
                        <th className="px-2.5 py-2">{isHi ? "धारा" : "Section"}</th>
                        <th className="px-2.5 py-2">{isHi ? "शिकायतकर्ता" : "Complainant"}</th>
                        <th className="px-2.5 py-2">{isHi ? "थाना" : "Police Station"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {firRows.map((fir) => {
                        const checked = Boolean(selectedFirs[fir.id]);
                        const warnings = fir.activeSits.filter((active) => active.id !== initialSit?.id);
                        return (
                          <tr
                            key={fir.id}
                            onClick={() => handleFirCheckboxClick(fir)}
                            className={cn(
                              "cursor-pointer transition-colors",
                              checked
                                ? "bg-indigo-50/70 hover:bg-indigo-50"
                                : "odd:bg-white even:bg-slate-50/40 hover:bg-slate-100/70",
                            )}
                          >
                            <td
                              className="px-2.5 py-2 text-center align-middle"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleFirCheckboxClick(fir)}
                                className="h-3.5 w-3.5 cursor-pointer accent-[#0b192c]"
                              />
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2 align-middle">
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-mono text-[11px] font-bold text-[#0b192c]">
                                  {fir.firNumber || fir.id}
                                </span>
                                {fir.important && (
                                  <span className="rounded bg-amber-100 px-1 py-0.5 text-[8.5px] font-bold uppercase text-amber-800">
                                    {isHi ? "गंभीर" : "Heinous"}
                                  </span>
                                )}
                              </div>
                              {warnings.map((active) => (
                                <div key={active.id} className="mt-0.5">
                                  <span className="inline-block rounded border border-amber-300 bg-amber-50 px-1 py-0.2 text-[8.5px] font-semibold text-amber-800">
                                    {isHi ? `${active.sitNumber} में` : `In ${active.sitNumber}`}
                                  </span>
                                </div>
                              ))}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2 align-middle font-mono text-[10.5px] text-slate-600">
                              {fir.firDate ? formatDate(fir.firDate) : "—"}
                            </td>
                            <td className="max-w-[220px] truncate px-2.5 py-2 align-middle text-slate-700" title={fir.actsAndSections || ""}>
                              {fir.actsAndSections || "—"}
                            </td>
                            <td className="max-w-[160px] truncate px-2.5 py-2 align-middle font-medium text-slate-800" title={fir.complainantName || ""}>
                              {fir.complainantName || "—"}
                            </td>
                            <td className="whitespace-nowrap px-2.5 py-2 align-middle text-slate-600">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-2.5 w-2.5 shrink-0 text-slate-400" />
                                {fir.policeStation || "—"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/90 px-3 py-1.5 text-[10.5px] text-slate-600">
                <span className="font-medium">
                  {firTotal === 0
                    ? isHi ? "0 FIR" : "Showing 0 FIRs"
                    : isHi
                      ? `${firTotal} में से ${(firPage - 1) * 30 + 1}–${Math.min(firPage * 30, firTotal)} FIR दिख रही हैं`
                      : `Showing ${(firPage - 1) * 30 + 1}–${Math.min(firPage * 30, firTotal)} of ${firTotal} FIRs`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={firPage <= 1 || firLoading}
                    onClick={() => {
                      setFirLoading(true);
                      setFirPage((p) => Math.max(1, p - 1));
                    }}
                    className="inline-flex h-6 items-center gap-0.5 rounded-md border border-slate-300 bg-white px-2 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <ChevronLeft className="h-3 w-3" />
                    {isHi ? "पिछला" : "Prev"}
                  </button>
                  <span className="px-1 font-semibold text-slate-700">
                    {firPage} / {firTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={firPage >= firTotalPages || firLoading}
                    onClick={() => {
                      setFirLoading(true);
                      setFirPage((p) => Math.min(firTotalPages, p + 1));
                    }}
                    className="inline-flex h-6 items-center gap-0.5 rounded-md border border-slate-300 bg-white px-2 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isHi ? "अगला" : "Next"}
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>
            </>
            )}
          </section>

          {/* Option 2: Split Two-Column Builder (Left = Controls, Right = Selected Team) */}
          <section className="border-t border-slate-100 pt-3">
            {optionsError && (
              <div className="mb-2 flex items-center justify-between rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-700">
                <span>{optionsError}</span>
                <button type="button" onClick={() => setOptionsTick((v) => v + 1)} className="font-semibold underline">
                  {isHi ? "पुनः प्रयास" : "Retry"}
                </button>
              </div>
            )}

            <div className="grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
              {/* LEFT COLUMN: Controls with IO / Other Toggle & Single Merged Add Button */}
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <h3 className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                    {isHi ? "SIT सदस्य जोड़ें" : "Add SIT Member"} <span className="text-rose-600">*</span>
                  </h3>
                  <div className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      aria-pressed={memberMode === "io"}
                      onClick={() => {
                        setMemberMode("io");
                        setMemberError("");
                      }}
                      className={cn(
                        "rounded px-2.5 py-0.5 text-[10px] font-bold transition-colors",
                        memberMode === "io"
                          ? "bg-[#0b192c] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      IO
                    </button>
                    <button
                      type="button"
                      aria-pressed={memberMode === "other"}
                      onClick={() => {
                        setMemberMode("other");
                        setMemberError("");
                      }}
                      className={cn(
                        "rounded px-2.5 py-0.5 text-[10px] font-bold transition-colors",
                        memberMode === "other"
                          ? "bg-[#0b192c] text-white shadow-2xs"
                          : "text-slate-600 hover:text-slate-900",
                      )}
                    >
                      {isHi ? "अन्य" : "Other"}
                    </button>
                  </div>
                </div>

                {/* Single Unified Control Row */}
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                  {memberMode === "io" ? (
                    <>
                      <select
                        value={memberStationId}
                        onChange={(event) => {
                          const next = event.target.value;
                          setMemberStationId(next);
                          setMemberOfficerId("");
                          setMemberError("");
                          setOfficersError("");
                          setOfficers([]);
                          setOfficersLoading(Boolean(next));
                        }}
                        disabled={optionsLoading || stations.length === 0}
                        className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-[#203c88] disabled:bg-slate-50"
                      >
                        <option value="">
                          {optionsLoading ? "Loading..." : isHi ? "थाना चुनें" : "Select station"}
                        </option>
                        {stations.map((station) => {
                          const label =
                            station.district &&
                            !station.name.toLowerCase().includes(station.district.toLowerCase())
                              ? `${station.name} (${station.district})`
                              : station.name;
                          return (
                            <option key={station.id} value={station.id}>
                              {label}
                            </option>
                          );
                        })}
                      </select>

                      <select
                        value={memberOfficerId}
                        onChange={(event) => {
                          setMemberOfficerId(event.target.value);
                          setMemberError("");
                        }}
                        disabled={!memberStationId || officersLoading || availableOfficers.length === 0}
                        className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-800 outline-none focus:border-[#203c88] disabled:bg-slate-50"
                      >
                        <option value="">
                          {!memberStationId
                            ? isHi ? "पहले थाना चुनें" : "Select station first"
                            : officersLoading
                              ? "Loading IOs..."
                              : availableOfficers.length
                                ? isHi ? "IO चुनें" : "Select IO"
                                : isHi ? "कोई IO नहीं" : "No IO available"}
                        </option>
                        {availableOfficers.map((officer) => (
                          <option key={officer.id} value={officer.id}>
                            {formatPoliceRank(officer.rank)} {officer.name} ({officer.pno})
                          </option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => {
                        setCustomName(e.target.value);
                        setMemberError("");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomMember();
                        }
                      }}
                      maxLength={150}
                      placeholder={
                        isHi
                          ? "नाम, पद / PNO (वैकल्पिक)..."
                          : "Member name, rank / PNO (optional)..."
                      }
                      className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#203c88]"
                    />
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={memberMode === "io" ? addRosterMember : addCustomMember}
                    disabled={
                      memberMode === "io"
                        ? !memberOfficerId || officersLoading || !memberStationId
                        : !customName.trim()
                    }
                    className="h-8 shrink-0 px-3.5 text-[11px]"
                  >
                    {isHi ? "जोड़ें" : "Add"}
                  </Button>
                </div>

                {memberMode === "io" && officersError && (
                  <p className="text-[11px] text-rose-600">{officersError}</p>
                )}
                {memberError && <p className="text-[11px] text-rose-600">{memberError}</p>}
              </div>

              {/* RIGHT COLUMN: Selected Team Panel */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/75 p-2.5">
                <h3 className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                  {isHi ? `चयनित टीम (${members.length})` : `Selected Team (${members.length})`}
                </h3>

                {members.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-400">
                    {isHi ? "अभी कोई सदस्य नहीं जोड़ा गया।" : "No members added yet."}
                  </p>
                ) : (
                  <ul className="max-h-[120px] space-y-1.5 overflow-y-auto pr-0.5">
                    {members.map((member) => {
                      const formattedRank = member.rank ? formatPoliceRank(member.rank) : "";
                      const canBeHead = !member.isCustom && Boolean(member.userId);
                      return (
                        <li
                          key={member.key}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-md border px-2 py-1.5",
                            member.isHead
                              ? "border-amber-300 bg-amber-50/90"
                              : "border-slate-200 bg-white",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold",
                                member.isHead
                                  ? "border-amber-300 bg-amber-200/80 text-amber-900"
                                  : "border-slate-200 bg-slate-100 text-[#0b192c]",
                              )}
                            >
                              {memberInitials(member.name) || "?"}
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[11px] font-semibold text-slate-800">
                                  {formattedRank ? `${formattedRank} ` : ""}{member.name}
                                </span>
                                {member.isHead && (
                                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-200/90 px-1 py-0.2 text-[8.5px] font-bold uppercase text-amber-900">
                                    <Crown className="h-2.5 w-2.5" />
                                    {isHi ? "हेड" : "Head"}
                                  </span>
                                )}
                                {member.isCustom && (
                                  <span className="shrink-0 rounded bg-slate-100 px-1 py-0.2 text-[8.5px] font-bold uppercase text-slate-500">
                                    {isHi ? "अन्य" : "Other"}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            {canBeHead && !member.isHead && (
                              <button
                                type="button"
                                onClick={() => designateHead(member.key)}
                                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-600 hover:border-amber-300 hover:text-amber-800"
                              >
                                {isHi ? "हेड बनाएं" : "Set Head"}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setMembers((current) => current.filter((item) => item.key !== member.key))}
                              aria-label={`Remove ${member.name}`}
                              className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={saving}>
              {isHi ? "रद्द करें" : "Cancel"}
            </Button>
            <Button type="button" size="sm" onClick={() => void submit()} isLoading={saving}>
              {mode === "edit"
                ? isHi ? "परिवर्तन सहेजें" : "Save changes"
                : isHi ? "SIT बनाएं" : "Create SIT"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
