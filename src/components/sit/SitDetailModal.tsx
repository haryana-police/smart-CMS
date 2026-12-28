"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { formatSitDisplayNumber } from "@/lib/sitRoles";
import { SitLinkedFirsPicker } from "./SitLinkedFirsPicker";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import type { SitReportInfo, SitSummary, SitTimelineEntryInfo } from "@/types/sit";
import {
  ArrowUpRight,
  CircleAlert,
  Crown,
  FileText,
  History,
  Loader2,
  Lock,
  LockOpen,
  MessageSquarePlus,
  Pencil,
  Send,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from "lucide-react";

interface SitDetailModalProps {
  sitId: string;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (sit: SitSummary) => void;
}

type TabKey = "overview" | "timeline" | "reports";

function memberInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");
}

function eventBadgeColor(eventType: string): string {
  switch (eventType) {
    case "CREATED":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "REPORT_SUBMITTED":
      return "border-indigo-200 bg-indigo-50 text-indigo-700";
    case "HEAD_ASSIGNED":
      return "border-amber-200 bg-amber-50 text-amber-800";
    case "CLOSED":
      return "border-slate-300 bg-slate-100 text-slate-600";
    case "REOPENED":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "FIR_REMOVED":
    case "MEMBER_REMOVED":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-blue-200 bg-blue-50 text-blue-700";
  }
}

export function SitDetailModal({ sitId, onClose, onChanged, onEdit }: SitDetailModalProps) {
  const { language } = useLanguage();
  const isHi = language === "hi";

  const [sit, setSit] = useState<SitSummary | null>(null);
  const [tab, setTab] = useState<TabKey>("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Timeline note form
  const [noteTitle, setNoteTitle] = useState("");
  const [noteDetails, setNoteDetails] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);

  // Report submission form (strictly SIT Head only)
  const [reportSubject, setReportSubject] = useState("");
  const [reportSummary, setReportSummary] = useState("");
  const [reportFindings, setReportFindings] = useState("");
  const [reportRecommendations, setReportRecommendations] = useState("");
  const [reportTargetFirIds, setReportTargetFirIds] = useState<string[]>([]);
  const [reportSaving, setReportSaving] = useState(false);

  useEscapeKey(!busy && !confirmDelete && !noteSaving && !reportSaving, onClose);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(`/api/sit/${encodeURIComponent(sitId)}`, {
        cache: "no-store",
        signal,
      });
      const body = (await response.json().catch(() => ({}))) as { sit?: SitSummary; error?: string };
      if (!response.ok || !body.sit) throw new Error(body.error || "Could not load this SIT.");
      setSit(body.sit);
    } catch (loadError) {
      if (!signal?.aborted) {
        setError(loadError instanceof Error ? loadError.message : "Could not load this SIT.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [sitId]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    fetch(`/api/sit/${encodeURIComponent(sitId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as { sit?: SitSummary; error?: string };
        if (!response.ok || !body.sit) throw new Error(body.error || "Could not load this SIT.");
        return body.sit;
      })
      .then((loaded) => {
        if (active) setSit(loaded);
      })
      .catch((loadError: unknown) => {
        if (active && !controller.signal.aborted) {
          setError(loadError instanceof Error ? loadError.message : "Could not load this SIT.");
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [sitId]);

  const runAction = async (action: "close" | "reopen") => {
    setBusy(true);
    setActionError("");
    try {
      const response = await fetch(`/api/sit/${encodeURIComponent(sitId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const body = (await response.json().catch(() => ({}))) as { sit?: SitSummary; error?: string };
      if (!response.ok || !body.sit) throw new Error(body.error || "Could not update this SIT.");
      setSit(body.sit);
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not update this SIT.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setActionError("");
    try {
      const response = await fetch(`/api/sit/${encodeURIComponent(sitId)}`, { method: "DELETE" });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error || "Could not delete this SIT.");
      onChanged();
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not delete this SIT.");
      setConfirmDelete(false);
    } finally {
      setBusy(false);
    }
  };

  const addTimelineNote = async () => {
    if (!noteTitle.trim()) {
      setActionError(isHi ? "अपडेट का शीर्षक दर्ज करें।" : "Enter a title for the timeline update.");
      return;
    }
    setNoteSaving(true);
    setActionError("");
    try {
      const response = await fetch(`/api/sit/${encodeURIComponent(sitId)}/timeline`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: noteTitle.trim(), details: noteDetails.trim() || null }),
      });
      const body = (await response.json().catch(() => ({}))) as { entry?: SitTimelineEntryInfo; error?: string };
      if (!response.ok || !body.entry) throw new Error(body.error || "Could not save update.");
      setSit((current) =>
        current
          ? { ...current, timeline: [body.entry as SitTimelineEntryInfo, ...(current.timeline || [])] }
          : current,
      );
      setNoteTitle("");
      setNoteDetails("");
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not save update.");
    } finally {
      setNoteSaving(false);
    }
  };

  const submitReport = async () => {
    if (!reportSubject.trim() || !reportSummary.trim()) {
      setActionError(isHi ? "रिपोर्ट विषय और सारांश अनिवार्य हैं।" : "Report subject and summary are required.");
      return;
    }
    setReportSaving(true);
    setActionError("");
    try {
      const response = await fetch(`/api/sit/${encodeURIComponent(sitId)}/reports`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: reportSubject.trim(),
          summary: reportSummary.trim(),
          findings: reportFindings.trim() || null,
          recommendations: reportRecommendations.trim() || null,
          targetFirIds: reportTargetFirIds,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { report?: SitReportInfo; error?: string };
      if (!response.ok || !body.report) throw new Error(body.error || "Could not submit report.");
      setReportSubject("");
      setReportSummary("");
      setReportFindings("");
      setReportRecommendations("");
      setReportTargetFirIds([]);
      await load();
      onChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not submit report.");
    } finally {
      setReportSaving(false);
    }
  };

  const active = sit?.status === "ACTIVE";
  const timeline = sit?.timeline || [];
  const reports = sit?.reports || [];

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/65 p-2 backdrop-blur-sm sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy && !confirmDelete) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sit-detail-title"
        className="my-auto flex max-h-[90dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700/70 bg-white shadow-2xl"
      >
        {/* Option 1: Single Slim Dark Navy Header with Integrated Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#0b192c] px-4 py-2.5 text-white">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-400/15 text-amber-300">
              <UsersRound className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="sit-detail-title"
                  className="font-mono text-sm font-bold tracking-tight"
                  style={{ color: "#ffffff" }}
                >
                  {sit ? formatSitDisplayNumber(sit.sitNumber) : "SIT"}
                </h2>
                {sit && (
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                      active
                        ? "border-emerald-300/40 bg-emerald-400/20 text-emerald-200"
                        : "border-slate-400/40 bg-slate-400/20 text-slate-200",
                    )}
                  >
                    {active ? (isHi ? "सक्रिय" : "Active") : (isHi ? "बंद" : "Closed")}
                  </span>
                )}
              </div>
              <p className="truncate text-[10.5px] text-slate-300">
                {sit
                  ? `${isHi ? "गठन:" : "Created by"} ${sit.createdByName}${sit.createdByRole ? ` (${sit.createdByRole})` : ""} · ${formatDate(sit.createdAt)}`
                  : isHi ? "विशेष जांच दल (SIT)" : "Special Investigation Team"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {sit && (
              <nav className="flex items-center gap-1" aria-label="SIT sections">
                {(
                  [
                    { key: "overview", label: isHi ? "ओवरव्यू" : "Overview", count: null },
                    { key: "timeline", label: isHi ? "टाइमलाइन" : "Timeline", count: timeline.length },
                    { key: "reports", label: isHi ? "रिपोर्ट" : "Reports", count: reports.length },
                  ] as const
                ).map((item) => {
                  const selected = tab === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setTab(item.key)}
                      className={cn(
                        "relative inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors",
                        selected
                          ? "bg-white/10 text-white"
                          : "text-slate-300 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      <span>{item.label}</span>
                      {item.count !== null && (
                        <span
                          className={cn(
                            "rounded px-1 text-[9.5px] font-bold",
                            selected ? "bg-amber-400/25 text-amber-200" : "bg-white/10 text-slate-300",
                          )}
                        >
                          {item.count}
                        </span>
                      )}
                      {selected && (
                        <span className="absolute inset-x-2 -bottom-[10px] h-[2px] rounded-full bg-amber-400" />
                      )}
                    </button>
                  );
                })}
              </nav>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Close SIT details"
              className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {(error || actionError) && (
            <div className="px-4 pt-3">
              {error && (
                <div role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              {actionError && (
                <div role="alert" className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}
            </div>
          )}

          {loading && !sit ? (
            <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {isHi ? "लोड हो रहा है..." : "Loading SIT..."}
            </div>
          ) : sit && tab === "overview" ? (
            /* Option 1: Split-Pane Two-Column Command Layout */
            <div className="grid min-h-[260px] lg:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
              {/* LEFT PANE: Clubbed FIRs Table */}
              <div className="flex min-w-0 flex-col p-4">
                {(sit.title || sit.purpose) && (
                  <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
                    {sit.title && (
                      <div className="text-xs font-bold text-slate-900">{sit.title}</div>
                    )}
                    {sit.purpose && (
                      <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{sit.purpose}</p>
                    )}
                  </div>
                )}

                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                    <FileText className="h-3.5 w-3.5 text-slate-400" />
                    {isHi ? `क्लब FIR (${sit.firs.length})` : `CLUBBED FIRS (${sit.firs.length})`}
                  </h3>
                  {sit.closedAt && (
                    <span className="text-[10px] text-slate-500">
                      {isHi ? "बंद:" : "Closed"} {formatDate(sit.closedAt)}
                      {sit.closedByName ? ` · ${sit.closedByName}` : ""}
                    </span>
                  )}
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[460px] border-collapse text-left text-[11px]">
                      <thead className="border-b border-slate-200 bg-slate-50 text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-2.5 py-2">{isHi ? "FIR नंबर" : "FIR No."}</th>
                          <th className="px-2.5 py-2">{isHi ? "थाना" : "Police Station"}</th>
                          <th className="px-2.5 py-2">{isHi ? "धाराएं" : "Sections"}</th>
                          <th className="px-2.5 py-2">{isHi ? "दिनांक" : "Date"}</th>
                          <th className="w-8 px-2 py-2" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sit.firs.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-3 py-6 text-center text-xs text-slate-400">
                              {isHi ? "कोई FIR लिंक नहीं है।" : "No FIRs linked."}
                            </td>
                          </tr>
                        ) : (
                          sit.firs.map((fir) => (
                            <tr
                              key={fir.id}
                              className="group transition-colors odd:bg-white even:bg-slate-50/40 hover:bg-indigo-50/50"
                            >
                              <td className="whitespace-nowrap px-2.5 py-2 align-middle">
                                <div className="flex items-center gap-1">
                                  <span className="font-mono text-[11px] font-bold text-[#0b192c]">
                                    {fir.firNumber || fir.id}
                                  </span>
                                  {fir.important && (
                                    <span className="rounded bg-amber-100 px-1 py-0.5 text-[8.5px] font-bold uppercase text-amber-800">
                                      {isHi ? "गंभीर" : "Heinous"}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="max-w-[160px] truncate px-2.5 py-2 align-middle text-slate-700" title={fir.policeStation || ""}>
                                {fir.missing ? (
                                  <span className="italic text-slate-400">
                                    {isHi ? "रजिस्टर में उपलब्ध नहीं" : "Missing"}
                                  </span>
                                ) : (
                                  fir.policeStation || "—"
                                )}
                              </td>
                              <td className="max-w-[170px] truncate px-2.5 py-2 align-middle text-slate-600" title={fir.actsAndSections || ""}>
                                {fir.actsAndSections || "—"}
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 align-middle font-mono text-[10.5px] text-slate-500">
                                {fir.firDate ? formatDate(fir.firDate) : "—"}
                              </td>
                              <td className="px-2 py-2 text-right align-middle">
                                {!fir.missing && (
                                  <Link
                                    href={`/fir/${fir.id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Open ${fir.firNumber || fir.id}`}
                                    className="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition-colors hover:bg-white hover:text-[#203c88]"
                                  >
                                    <ArrowUpRight className="h-3.5 w-3.5" />
                                  </Link>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* RIGHT PANE: Team Roster Sidebar */}
              <aside className="flex flex-col border-t border-slate-200 bg-slate-50/75 p-4 lg:border-l lg:border-t-0">
                <h3 className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
                  <UserRound className="h-3.5 w-3.5 text-slate-400" />
                  {isHi ? `टीम रोस्टर (${sit.members.length})` : `TEAM ROSTER (${sit.members.length})`}
                </h3>

                {sit.members.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-5 text-center text-[11px] text-slate-400">
                    {isHi ? "कोई सदस्य नहीं जोड़ा गया।" : "No members added."}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {sit.members.map((member) => {
                      const rank = member.rank ? formatPoliceRank(member.rank) : "";
                      return (
                        <li
                          key={member.id}
                          className={cn(
                            "flex items-start gap-2.5 rounded-lg border p-2.5 shadow-2xs",
                            member.isHead
                              ? "border-amber-300 bg-amber-50/75"
                              : "border-slate-200 bg-white",
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-[10.5px] font-bold",
                              member.isHead
                                ? "border-amber-300 bg-amber-200/80 text-amber-900"
                                : "border-slate-200 bg-slate-100 text-[#0b192c]",
                            )}
                          >
                            {memberInitials(member.name) || "?"}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <span className="truncate text-xs font-bold text-slate-900">
                                {rank ? `${rank} ` : ""}{member.name}
                              </span>
                              {member.isHead ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-400/90 px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wide text-[#0b192c]">
                                  <Crown className="h-2.5 w-2.5" />
                                  {isHi ? "हेड" : "HEAD"}
                                </span>
                              ) : member.isCustom ? (
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold uppercase text-slate-500">
                                  {isHi ? "अन्य" : "OTHER"}
                                </span>
                              ) : (
                                <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[8.5px] font-bold uppercase text-slate-500">
                                  {isHi ? "सदस्य" : "MEMBER"}
                                </span>
                              )}
                            </div>
                            {(member.policeStation || member.pno) && (
                              <p className="mt-0.5 truncate text-[10px] text-slate-500">
                                {[member.policeStation, member.pno ? `PNO ${member.pno}` : null]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </aside>
            </div>
          ) : sit && tab === "timeline" ? (
            <div className="space-y-3 p-4">
              {sit.canAddNote && (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                    <MessageSquarePlus className="h-3.5 w-3.5 text-[#203c88]" />
                    {isHi ? "जांच अपडेट जोड़ें" : "Add Investigation Update"}
                  </div>
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    maxLength={200}
                    placeholder={isHi ? "उदा. आरोपी के बैंक खाते की जांच की गई" : "e.g. Verified suspect bank trail"}
                    className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#203c88]"
                  />
                  <textarea
                    value={noteDetails}
                    onChange={(e) => setNoteDetails(e.target.value)}
                    maxLength={4000}
                    rows={2}
                    placeholder={isHi ? "विस्तृत विवरण (वैकल्पिक)..." : "Details (optional)..."}
                    className="w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#203c88]"
                  />
                  <div className="flex justify-end">
                    <Button type="button" size="sm" onClick={() => void addTimelineNote()} isLoading={noteSaving}>
                      {isHi ? "टाइमलाइन में जोड़ें" : "Add to Timeline"}
                    </Button>
                  </div>
                </div>
              )}

              {timeline.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-xs text-slate-400">
                  <History className="h-6 w-6 text-slate-300" />
                  <span>{isHi ? "अभी कोई टाइमलाइन एंट्री नहीं है।" : "No timeline events recorded yet."}</span>
                </div>
              ) : (
                <ol className="relative space-y-2 border-l-2 border-slate-200 pl-4">
                  {timeline.map((entry) => (
                    <li key={entry.id} className="relative rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <span className="absolute -left-[22px] top-3 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#0b192c]" />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={cn("rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase", eventBadgeColor(entry.eventType))}>
                            {entry.eventType.replace(/_/g, " ")}
                          </span>
                          <span className="text-xs font-semibold text-slate-900">{entry.title}</span>
                        </div>
                        <span className="text-[10px] text-slate-400">{formatDateTime(entry.createdAt)}</span>
                      </div>
                      {entry.details && (
                        <p className="mt-1 whitespace-pre-line text-[11px] leading-relaxed text-slate-600">
                          {entry.details}
                        </p>
                      )}
                      <p className="mt-1 text-[10px] text-slate-400">
                        {entry.actorName}{entry.actorRole ? ` (${entry.actorRole})` : ""}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          ) : sit && tab === "reports" ? (
            <div className="space-y-3 p-4">
              {sit.isHead && active ? (
                <div className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50/40 p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Crown className="h-3.5 w-3.5 text-amber-600" />
                    {isHi
                      ? `वरिष्ठ अधिकारी (${sit.createdByName}) को रिपोर्ट भेजें`
                      : `Submit Report to Senior (${sit.createdByName})`}
                  </div>
                  <input
                    type="text"
                    value={reportSubject}
                    onChange={(e) => setReportSubject(e.target.value)}
                    maxLength={200}
                    placeholder={isHi ? "रिपोर्ट विषय *" : "Report subject *"}
                    className="h-8 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#203c88]"
                  />
                  <textarea
                    value={reportSummary}
                    onChange={(e) => setReportSummary(e.target.value)}
                    maxLength={4000}
                    rows={3}
                    placeholder={isHi ? "जांच प्रगति / सारांश *" : "Investigation progress summary *"}
                    className="w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#203c88]"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <textarea
                      value={reportFindings}
                      onChange={(e) => setReportFindings(e.target.value)}
                      maxLength={4000}
                      rows={2}
                      placeholder={isHi ? "मुख्य निष्कर्ष (वैकल्पिक)" : "Key findings (optional)"}
                      className="w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#203c88]"
                    />
                    <textarea
                      value={reportRecommendations}
                      onChange={(e) => setReportRecommendations(e.target.value)}
                      maxLength={4000}
                      rows={2}
                      placeholder={isHi ? "सुझाव / आगामी कार्रवाई (वैकल्पिक)" : "Recommendations / next action (optional)"}
                      className="w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-[#203c88]"
                    />
                  </div>
                  {sit.firs.filter((f) => !f.missing).length > 0 && (
                    <SitLinkedFirsPicker
                      compact
                      label={isHi ? "क्लब FIR प्रोफ़ाइल में भी यह रिपोर्ट दिखाएं" : "Also show this report in clubbed FIR profiles"}
                      candidates={sit.firs
                        .filter((f) => !f.missing)
                        .map((f) => ({
                          id: f.id,
                          firNumber: f.firNumber || f.id,
                          policeStation: f.policeStation,
                          sitId: sit.id,
                          sitNumber: sit.sitNumber,
                        }))}
                      selectedIds={reportTargetFirIds}
                      onChange={setReportTargetFirIds}
                      textToScan={`${reportSubject} ${reportSummary} ${reportFindings}`}
                    />
                  )}
                  <div className="flex justify-end">
                    <Button type="button" size="sm" onClick={() => void submitReport()} isLoading={reportSaving}>
                      <Send className="h-3.5 w-3.5" />
                      {isHi ? "वरिष्ठ को रिपोर्ट भेजें" : "Send Report to Senior"}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
                  <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {active
                    ? isHi
                      ? "केवल नामित SIT हेड ही वरिष्ठ अधिकारी को रिपोर्ट भेज सकते हैं।"
                      : "Only the designated SIT Head can submit reports to the senior officer."
                    : isHi
                      ? "बंद SIT पर नई रिपोर्ट नहीं भेजी जा सकती।"
                      : "Reports cannot be submitted for a closed SIT."}
                </div>
              )}

              {reports.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 py-10 text-center text-xs text-slate-400">
                  <Send className="h-6 w-6 text-slate-300" />
                  <span>{isHi ? "अभी तक कोई रिपोर्ट नहीं भेजी गई है।" : "No reports submitted yet."}</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {reports.map((report) => (
                    <article key={report.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#0b192c] px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                            {report.reportNumber}
                          </span>
                          <h4 className="text-xs font-bold text-slate-900">{report.subject}</h4>
                        </div>
                        <span className="text-[10px] text-slate-400">{formatDateTime(report.createdAt)}</span>
                      </div>
                      <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-700">
                        {report.summary}
                      </p>
                      {(report.findings || report.recommendations) && (
                        <div className="mt-2 grid gap-2 border-t border-slate-100 pt-2 text-[11px] sm:grid-cols-2">
                          {report.findings && (
                            <div>
                              <span className="font-bold text-slate-600">{isHi ? "निष्कर्ष:" : "Findings:"}</span>{" "}
                              <span className="text-slate-600">{report.findings}</span>
                            </div>
                          )}
                          {report.recommendations && (
                            <div>
                              <span className="font-bold text-slate-600">{isHi ? "सुझाव:" : "Recommendations:"}</span>{" "}
                              <span className="text-slate-600">{report.recommendations}</span>
                            </div>
                          )}
                        </div>
                      )}
                      <div className="mt-2 flex flex-wrap gap-x-4 text-[10.5px] text-slate-500">
                        <span>
                          {isHi ? "द्वारा:" : "From:"}{" "}
                          <strong>{report.submittedByRank ? `${formatPoliceRank(report.submittedByRank)} ` : ""}{report.submittedByName}</strong> (Head)
                        </span>
                        <span>
                          {isHi ? "प्रति:" : "To:"} <strong>{report.submittedToName}</strong>
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Slim Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2">
          <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={busy} className="h-8">
            {isHi ? "बंद करें" : "Done"}
          </Button>
          {sit?.canManage && !confirmDelete && (
            <div className="flex flex-wrap items-center gap-2">
              {active ? (
                <Button type="button" size="sm" variant="secondary" onClick={() => onEdit(sit)} disabled={busy} className="h-8">
                  <Pencil className="h-3 w-3" />
                  {isHi ? "संपादित करें" : "Edit SIT"}
                </Button>
              ) : (
                <span className="text-[10.5px] text-slate-500">
                  {isHi ? "संपादन के लिए पहले पुनः खोलें" : "Reopen SIT to edit"}
                </span>
              )}
              {active ? (
                <Button type="button" size="sm" variant="outline" onClick={() => void runAction("close")} disabled={busy} className="h-8">
                  <Lock className="h-3 w-3" />
                  {isHi ? "SIT बंद करें" : "Close SIT"}
                </Button>
              ) : (
                <Button type="button" size="sm" variant="outline" onClick={() => void runAction("reopen")} disabled={busy} className="h-8">
                  <LockOpen className="h-3 w-3" />
                  {isHi ? "पुनः खोलें" : "Reopen SIT"}
                </Button>
              )}
              <Button type="button" size="sm" variant="danger" onClick={() => setConfirmDelete(true)} disabled={busy} className="h-8">
                <Trash2 className="h-3 w-3" />
                {isHi ? "हटाएं" : "Delete"}
              </Button>
            </div>
          )}
          {sit?.canManage && confirmDelete && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1">
              <span className="text-[11px] font-semibold text-rose-700">
                {isHi ? `${sit.sitNumber} हटाएं?` : `Delete ${sit.sitNumber}?`}
              </span>
              <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => setConfirmDelete(false)} disabled={busy}>
                {isHi ? "रद्द" : "Cancel"}
              </Button>
              <Button type="button" size="sm" variant="danger" className="h-7" onClick={() => void remove()} isLoading={busy}>
                {isHi ? "हटाएं" : "Delete"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
