"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { formatPoliceRank } from "@/lib/complaintFormatters";
import { canCreateSit, formatSitDisplayNumber } from "@/lib/sitRoles";
import { cn, formatDate } from "@/lib/utils";
import type { SitListResponse, SitSummary } from "@/types/sit";
import { SitDetailModal } from "./SitDetailModal";
import { SitFormModal } from "./SitFormModal";
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Eye,
  FileText,
  Loader2,
  Lock,
  Search,
  UsersRound,
} from "lucide-react";

const PAGE_SIZE = 10;

const STATUS_TABS = [
  { key: "ALL", en: "All", hi: "सभी" },
  { key: "ACTIVE", en: "Open", hi: "खुली" },
  { key: "CLOSED", en: "Closed", hi: "बंद" },
] as const;

export function SitWorkspace() {
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const isHi = language === "hi";
  const creator = canCreateSit(currentUser);
  const searchParams = useSearchParams();

  const [data, setData] = useState<SitListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]["key"]>("ALL");
  const [page, setPage] = useState(1);
  const [reloadTick, setReloadTick] = useState(0);
  const [detailId, setDetailId] = useState<string | null>(() => searchParams.get("sitId"));
  const [formState, setFormState] = useState<
    { mode: "create" } | { mode: "edit"; sit: SitSummary } | null
  >(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query);
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_SIZE),
      status: statusFilter,
    });
    if (debouncedQuery.trim()) params.set("search", debouncedQuery.trim());
    fetch(`/api/sit?${params.toString()}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as Partial<SitListResponse> & {
          error?: string;
        };
        if (!response.ok) throw new Error(body.error || "Could not load SITs.");
        return body;
      })
      .then((body) => {
        if (!active) return;
        setData({
          sits: body.sits || [],
          total: body.total || 0,
          activeCount: body.activeCount || 0,
          closedCount: body.closedCount || 0,
          page: body.page || 1,
          limit: body.limit || PAGE_SIZE,
          totalPages: body.totalPages || 1,
        });
      })
      .catch((loadError: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : "Could not load SITs.");
        setData((current) =>
          current ?? {
            sits: [],
            total: 0,
            activeCount: 0,
            closedCount: 0,
            page: 1,
            limit: PAGE_SIZE,
            totalPages: 1,
          },
        );
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [debouncedQuery, statusFilter, page, reloadTick]);

  const sits = data?.sits || [];
  const activeCount = data?.activeCount || 0;
  const closedCount = data?.closedCount || 0;
  const allCount = activeCount + closedCount;
  const total = data?.total || 0;
  const totalPages = data?.totalPages || 1;
  const startIndex = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endIndex = Math.min(page * PAGE_SIZE, total);

  const refresh = () => {
    setLoading(true);
    setError("");
    setReloadTick((v) => v + 1);
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Search (left) + Status Dropdown + Create SIT (right) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setLoading(true);
                setError("");
              }}
              placeholder={isHi ? "SIT नंबर, FIR, हेड या सदस्य खोजें..." : "Search SIT no., FIR, Head or member..."}
              aria-label="Search SITs"
              className="h-8 w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 text-xs text-slate-800 outline-none transition-colors focus:border-[#0b192c] focus:ring-2 focus:ring-[#0b192c]/15"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as (typeof STATUS_TABS)[number]["key"]);
              setPage(1);
              setLoading(true);
            }}
            aria-label="Filter SIT status"
            className="h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none transition-colors focus:border-[#0b192c] focus:ring-2 focus:ring-[#0b192c]/15"
          >
            {STATUS_TABS.map((tab) => {
              const count = tab.key === "ALL" ? allCount : tab.key === "ACTIVE" ? activeCount : closedCount;
              return (
                <option key={tab.key} value={tab.key}>
                  {isHi ? tab.hi : tab.en} ({count})
                </option>
              );
            })}
          </select>
        </div>

        {creator && (
          <Button
            type="button"
            size="sm"
            onClick={() => setFormState({ mode: "create" })}
            className="h-8 shrink-0 border-amber-400 bg-amber-400 px-3.5 font-bold text-[#0b192c] shadow-xs hover:bg-amber-300"
          >
            {isHi ? "नई SIT" : "Create SIT"}
          </Button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
        >
          <span className="flex items-center gap-2">
            <CircleAlert className="h-3.5 w-3.5 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={refresh} className="font-semibold underline underline-offset-2">
            {isHi ? "पुनः प्रयास" : "Retry"}
          </button>
        </div>
      )}

      {/* Option 2: Refined Official Police Navy Register Table */}
      <div className="overflow-hidden rounded-xl border border-slate-300/90 bg-white shadow-xs">
        {loading && data === null ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {isHi ? "SIT सूची लोड हो रही है..." : "Loading SITs..."}
          </div>
        ) : sits.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-400">
              {allCount === 0 ? <UsersRound className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </span>
            <h3 className="mt-2.5 text-xs font-bold text-slate-800">
              {allCount === 0
                ? isHi ? "आपके क्षेत्र में कोई SIT नहीं मिली" : "No SIT found in your scope"
                : isHi ? "इस फ़िल्टर से कोई SIT नहीं मिली" : "No SIT matches this filter"}
            </h3>
            <p className="mx-auto mt-1 max-w-md text-[11px] text-slate-500">
              {allCount === 0
                ? creator
                  ? isHi
                    ? "ऊपर दिए 'नई SIT' बटन से FIR व जांच अधिकारी जोड़ें।"
                    : "Use the Create SIT button above to club FIRs and add officers."
                  : isHi
                    ? "जब आपको किसी SIT का सदस्य बनाया जाएगा या आपके क्षेत्र की FIR जुड़ेगी, वह यहां दिखेगी।"
                    : "A SIT appears here when it includes a FIR in your scope or you are added as a member."
                : isHi
                  ? "अन्य स्टेटस टैब चुनें या खोज साफ करें।"
                  : "Try another status tab or clear the search."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-xs">
              <thead>
                <tr className="divide-x divide-white/10 bg-[#0b192c] text-center text-[10px] font-bold uppercase tracking-wider text-white">
                  <th className="px-3 py-2.5 text-center">{isHi ? "SIT नंबर" : "SIT No."}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "शीर्षक व जिला" : "Title & District"}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "स्थिति" : "Status"}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "SIT हेड" : "SIT Head"}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "क्लब FIR" : "Clubbed FIRs"}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "गठन विवरण" : "Constituted"}</th>
                  <th className="px-3 py-2.5 text-center">{isHi ? "कार्रवाई" : "Action"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sits.map((sit) => {
                  const active = sit.status === "ACTIVE";
                  const head = sit.members.find((m) => m.isHead);
                  const headRank = head?.rank ? formatPoliceRank(head.rank) : "";
                  return (
                    <tr
                      key={sit.id}
                      onClick={() => setDetailId(sit.id)}
                      className="cursor-pointer divide-x divide-slate-100 transition-colors odd:bg-white even:bg-slate-50/55 hover:bg-indigo-50/45"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        <div className="font-mono text-[11.5px] font-bold text-[#0b192c]">
                          {formatSitDisplayNumber(sit.sitNumber)}
                        </div>
                      </td>

                      <td className="max-w-[230px] px-3 py-2.5 align-middle">
                        <div className="truncate font-semibold text-slate-900">
                          {sit.title || (isHi ? "बिना शीर्षक SIT" : "Untitled SIT")}
                        </div>
                        {sit.district && (
                          <div className="truncate text-[10.5px] text-slate-500">{sit.district}</div>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        <div
                          className={cn(
                            "text-[11.5px] font-semibold",
                            active ? "text-emerald-700" : "text-slate-600",
                          )}
                        >
                          {active ? (isHi ? "खुली" : "Open") : (isHi ? "बंद" : "Closed")}
                        </div>
                        {!active && sit.closedAt && (
                          <div className="text-[10px] text-slate-500">
                            {formatDate(sit.closedAt)}
                          </div>
                        )}
                      </td>

                      <td className="max-w-[190px] px-3 py-2.5 align-middle">
                        {head ? (
                          <div className="min-w-0">
                            <div className="truncate text-[11px] font-semibold text-slate-800">
                              {headRank ? `${headRank} ` : ""}{head.name}
                            </div>
                            {sit.isHead && (
                              <span className="text-[9.5px] font-bold text-amber-700">
                                {isHi ? "आप हेड हैं" : "You are Head"}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10.5px] italic text-slate-400">
                            {isHi ? "तय नहीं" : "Not assigned"}
                          </span>
                        )}
                      </td>

                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex max-w-[340px] flex-col gap-1">
                          {sit.firs.slice(0, 2).map((fir) => (
                            <div
                              key={fir.id}
                              className="flex min-w-0 items-center gap-1.5"
                              title={fir.policeStation || ""}
                            >
                              <span
                                className={cn(
                                  "inline-flex shrink-0 items-center gap-0.5 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                                  fir.important
                                    ? "border-amber-300 bg-amber-50 text-amber-800"
                                    : "border-slate-200 bg-slate-50 text-slate-700",
                                )}
                              >
                                <FileText className="h-2.5 w-2.5 text-slate-400" />
                                {fir.firNumber || fir.id}
                              </span>
                              {fir.policeStation && (
                                <span className="truncate text-[10.5px] font-medium text-slate-600">
                                  {fir.policeStation}
                                </span>
                              )}
                            </div>
                          ))}
                          {sit.firs.length > 2 && (
                            <span className="w-fit rounded bg-slate-200/70 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-700">
                              +{sit.firs.length - 2} {isHi ? "अन्य" : "more"}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-3 py-2.5 align-middle">
                        <div className="max-w-[175px] truncate text-[11px] font-semibold text-slate-800">
                          {sit.createdByRole ? `${formatPoliceRank(sit.createdByRole)} ` : ""}
                          {sit.createdByName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {formatDate(sit.createdAt)}
                        </div>
                      </td>

                      <td
                        className="whitespace-nowrap px-3 py-2.5 text-right align-middle"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setDetailId(sit.id)}
                          className="h-7 border-slate-300 px-2.5 text-[11px] font-semibold hover:border-[#0b192c] hover:text-[#0b192c]"
                        >
                          <Eye className="h-3 w-3" />
                          {isHi ? "देखें" : "View"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px] text-slate-500">
            <span>
              {isHi
                ? `${total} में से ${startIndex}–${endIndex} दिख रहे हैं`
                : `Showing ${startIndex}–${endIndex} of ${total}`}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.max(1, p - 1));
                }}
                className="h-7 px-2 text-[11px]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {isHi ? "पिछला" : "Prev"}
              </Button>
              <span className="px-1.5 font-semibold text-slate-700">
                {page} / {totalPages}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={page >= totalPages || loading}
                onClick={() => {
                  setLoading(true);
                  setPage((p) => Math.min(totalPages, p + 1));
                }}
                className="h-7 px-2 text-[11px]"
              >
                {isHi ? "अगला" : "Next"}
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {!creator && (
        <p className="flex items-center gap-1.5 text-[10.5px] text-slate-400">
          <Lock className="h-3 w-3" />
          {isHi
            ? "केवल वरिष्ठ अधिकारी ही SIT बना या प्रबंधित कर सकते हैं।"
            : "Only senior officers can create or manage SITs."}
        </p>
      )}

      {detailId && (
        <SitDetailModal
          key={detailId}
          sitId={detailId}
          onClose={() => setDetailId(null)}
          onChanged={refresh}
          onEdit={(sit) => {
            setDetailId(null);
            setFormState({ mode: "edit", sit });
          }}
        />
      )}

      {formState && (
        <SitFormModal
          key={formState.mode === "edit" ? formState.sit.id : "create"}
          mode={formState.mode}
          initialSit={formState.mode === "edit" ? formState.sit : undefined}
          onClose={() => setFormState(null)}
          onSaved={(sit) => {
            setFormState(null);
            refresh();
            setDetailId(sit.id);
          }}
        />
      )}
    </div>
  );
}
