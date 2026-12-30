"use client";

import React, { useState, useEffect, useRef } from "react";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Bell,
  FileText,
  CheckCheck,
  ShieldAlert,
  Send,
  X,
  UsersRound,
  Crown,
  Lock,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { ComplaintService } from "@/services/complaintService";
import { OfficerNotification } from "@/types";

type FinalReportNotif = {
  id: string;
  firId: string;
  version: number;
  title: string;
  message: string;
  unread: boolean;
};

type CyberNotif = {
  id: string;
  requestId: string;
  requestNumber: string;
  title: string;
  message: string;
  createdAt: string;
  unread: boolean;
};

type SitNotif = {
  id: string;
  sitId: string;
  sitNumber: string;
  type: string;
  title: string;
  message: string;
  createdAt: string;
  unread: boolean;
};

function finalReportNotificationKey(report: FinalReportNotif) {
  return JSON.stringify([report.id, report.version]);
}

// Shared poller across Desktop & Mobile mounted bells so AppShell never fires duplicate GETs
const finalReportListeners = new Map<string, Set<(rows: FinalReportNotif[], err: boolean) => void>>();
const finalReportCache = new Map<string, { rows: FinalReportNotif[]; err: boolean; lastAt: number }>();
const finalReportInFlight = new Map<string, Promise<void>>();
const finalReportTimers = new Map<string, number>();

function getReadFinalReportIds(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(`cms_read_final_reports_${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function markFinalReportIdsRead(userId: string, ids: string[]) {
  if (typeof window === "undefined" || ids.length === 0) return;
  try {
    const existing = getReadFinalReportIds(userId);
    ids.forEach((id) => existing.add(String(id)));
    window.localStorage.setItem(`cms_read_final_reports_${userId}`, JSON.stringify(Array.from(existing)));
  } catch {
    // ignore storage errors
  }
}

function applyLocalReadFilter(userId: string, rows: FinalReportNotif[]): FinalReportNotif[] {
  const readSet = getReadFinalReportIds(userId);
  return rows.map((r) => (readSet.has(finalReportNotificationKey(r)) ? { ...r, unread: false } : r));
}

async function fetchFinalReportsShared(userId: string, force = false): Promise<void> {
  const cached = finalReportCache.get(userId);
  if (!force && cached && Date.now() - cached.lastAt < 5000) {
    const filtered = applyLocalReadFilter(userId, cached.rows);
    finalReportListeners.get(userId)?.forEach((cb) => cb(filtered, cached.err));
    return;
  }
  const existingReq = finalReportInFlight.get(userId);
  if (existingReq) return existingReq;

  const req = (async () => {
    try {
      const response = await fetch(`/api/fir/final-reports?notificationsFor=${encodeURIComponent(userId)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Notifications unavailable");
      const result = await response.json();
      const rows: FinalReportNotif[] = Array.isArray(result.notifications) ? result.notifications : [];
      finalReportCache.set(userId, { rows, err: false, lastAt: Date.now() });
      const filtered = applyLocalReadFilter(userId, rows);
      finalReportListeners.get(userId)?.forEach((cb) => cb(filtered, false));
    } catch {
      const prevRows = finalReportCache.get(userId)?.rows || [];
      finalReportCache.set(userId, { rows: prevRows, err: true, lastAt: Date.now() });
      finalReportListeners.get(userId)?.forEach((cb) => cb(applyLocalReadFilter(userId, prevRows), true));
    } finally {
      finalReportInFlight.delete(userId);
    }
  })();
  finalReportInFlight.set(userId, req);
  return req;
}

function formatRelativeTime(value?: string): string {
  if (!value) return "Just now";
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return "Just now";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
  });
}

function formatIstTooltip(value?: string): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })} IST`;
}

interface TopBarNotificationsProps {
  isMobile?: boolean;
}

export function TopBarNotifications({ isMobile = false }: TopBarNotificationsProps) {
  const router = useRouter();
  const { currentUser } = useAuth();
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<OfficerNotification[]>([]);
  const [finalReports, setFinalReports] = useState<FinalReportNotif[]>([]);
  const [finalReportsError, setFinalReportsError] = useState(false);
  const [cyberNotifs, setCyberNotifs] = useState<CyberNotif[]>([]);
  const [sitNotifs, setSitNotifs] = useState<SitNotif[]>([]);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEscapeKey(isOpen, () => setIsOpen(false));

  const isSho = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";

  const loadNotifications = async () => {
    try {
      const all = await ComplaintService.getOfficerNotifications();
      // Filter for this officer, or if SHO, show SHO notifications + general
      const filtered = all.filter((n) => {
        if (isSho) {
          return n.recipientPno === "HR-04291882" || n.recipientName.includes("SHO") || !n.recipientPno;
        }
        return n.recipientPno === currentUser.pno || n.recipientName === currentUser.name;
      });
      setNotifications(filtered);
    } catch (e) {
      console.warn("Failed to load notifications:", e);
    }
  };

  useEffect(() => {
    const userId = currentUser.id;
    let set = finalReportListeners.get(userId);
    if (!set) {
      set = new Set();
      finalReportListeners.set(userId, set);
    }
    const listener = (rows: FinalReportNotif[], err: boolean) => {
      setFinalReports(rows);
      setFinalReportsError(err);
    };
    set.add(listener);

    const handleForceUpdate = () => {
      const cached = finalReportCache.get(userId);
      if (cached) {
        setFinalReports(applyLocalReadFilter(userId, cached.rows));
      }
      void fetchFinalReportsShared(userId, true);
    };

    if (!finalReportTimers.has(userId)) {
      const timer = window.setInterval(() => void fetchFinalReportsShared(userId, true), 15000);
      finalReportTimers.set(userId, timer);
    }
    void fetchFinalReportsShared(userId, false);
    window.addEventListener("officer_notifications_updated", handleForceUpdate);

    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        finalReportListeners.delete(userId);
        const tId = finalReportTimers.get(userId);
        if (tId !== undefined) {
          window.clearInterval(tId);
          finalReportTimers.delete(userId);
        }
      }
      window.removeEventListener("officer_notifications_updated", handleForceUpdate);
    };
  }, [currentUser.id]);

  useEffect(() => {
    loadNotifications();

    const handleUpdate = () => {
      loadNotifications();
    };

    window.addEventListener("officer_notifications_updated", handleUpdate);
    window.addEventListener("complaints_updated", handleUpdate);
    window.addEventListener("storage", handleUpdate);

    return () => {
      window.removeEventListener("officer_notifications_updated", handleUpdate);
      window.removeEventListener("complaints_updated", handleUpdate);
      window.removeEventListener("storage", handleUpdate);
    };
  }, [currentUser, isSho]);

  // Cyber Cell Requests: server-side notifications for the cyber unit and the
  // requesting IO (new request, reply, reject, close).
  useEffect(() => {
    let cancelled = false;
    const loadCyber = async () => {
      try {
        const response = await fetch("/api/cyber-notifications", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (!cancelled) setCyberNotifs(Array.isArray(result.notifications) ? result.notifications : []);
      } catch {
        /* the bell keeps the last known rows */
      }
    };
    void loadCyber();
    const timer = window.setInterval(() => void loadCyber(), 15000);
    window.addEventListener("officer_notifications_updated", loadCyber);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("officer_notifications_updated", loadCyber);
    };
  }, [currentUser.id]);

  // SIT notifications: member added, head assigned, report submitted, closed.
  useEffect(() => {
    let cancelled = false;
    const loadSitNotifs = async () => {
      try {
        const response = await fetch("/api/sit/notifications", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (!cancelled) setSitNotifs(Array.isArray(result.notifications) ? result.notifications : []);
      } catch {
        /* keep last known rows */
      }
    };
    void loadSitNotifs();
    const timer = window.setInterval(() => void loadSitNotifs(), 15000);
    window.addEventListener("officer_notifications_updated", loadSitNotifs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("officer_notifications_updated", loadSitNotifs);
    };
  }, [currentUser.id]);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen]);

  const unreadCount =
    notifications.filter((n) => !n.read).length +
    finalReports.filter((n) => n.unread).length +
    cyberNotifs.filter((n) => n.unread).length +
    sitNotifs.filter((n) => n.unread).length;

  const handleSitNotificationClick = (notif: SitNotif) => {
    void fetch("/api/sit/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", ids: [notif.id] }),
    }).catch(() => {});
    setSitNotifs((prev) => prev.map((row) => (row.id === notif.id ? { ...row, unread: false } : row)));
    setIsOpen(false);
    router.push(`/fir/sit?sitId=${encodeURIComponent(notif.sitId)}`);
  };

  const handleCyberNotificationClick = (notif: CyberNotif) => {
    void fetch("/api/cyber-notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", ids: [notif.id] }),
    }).catch(() => {});
    setCyberNotifs((prev) => prev.map((row) => (row.id === notif.id ? { ...row, unread: false } : row)));
    setIsOpen(false);
    router.push("/cyber-requests");
  };

  const handleNotificationClick = (notif: OfficerNotification) => {
    ComplaintService.markNotificationAsRead(notif.id);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
    );
    setIsOpen(false);

    if (notif.complaintId || notif.complaintNumber) {
      const targetId = notif.complaintId || notif.complaintNumber;
      router.push(`/complaints/${targetId}?tab=overview`);
    }
  };

  const handleMarkAllRead = () => {
    ComplaintService.markAllNotificationsAsRead(isSho ? "HR-04291882" : currentUser.pno);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    const reportIds = finalReports.map(finalReportNotificationKey);
    markFinalReportIdsRead(currentUser.id, reportIds);
    setFinalReports((prev) => prev.map((r) => ({ ...r, unread: false })));
    void fetch("/api/cyber-notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }).catch(() => {});
    setCyberNotifs((prev) => prev.map((n) => ({ ...n, unread: false })));
    void fetch("/api/sit/notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }).catch(() => {});
    setSitNotifs((prev) => prev.map((n) => ({ ...n, unread: false })));
    window.dispatchEvent(new Event("officer_notifications_updated"));
  };

  const unifiedItems = [
    ...sitNotifs.map((n) => {
      const type = String(n.type || "").toUpperCase();
      const iconKind =
        type === "HEAD_ASSIGNED"
          ? "head"
          : type === "REPORT_SUBMITTED"
            ? "report"
            : type === "SIT_CLOSED"
              ? "closed"
              : "member";
      return {
        key: `sit:${n.id}`,
        title: n.title,
        message: n.message,
        createdAt: n.createdAt,
        sortTs: n.createdAt ? new Date(n.createdAt).getTime() : 0,
        unread: Boolean(n.unread),
        iconKind,
        onClick: () => handleSitNotificationClick(n),
      };
    }),
    ...finalReports.map((n) => ({
      key: `fr:${n.id}`,
      title: n.title,
      message: n.message,
      createdAt: "",
      sortTs: Number.MAX_SAFE_INTEGER,
      unread: Boolean(n.unread),
      iconKind: "report" as const,
      onClick: () => {
        setIsOpen(false);
        window.location.assign(
          `/fir/${encodeURIComponent(n.firId)}?tab=reports&reportId=${encodeURIComponent(n.id)}&reportVersion=${n.version}`,
        );
      },
    })),
    ...cyberNotifs.map((n) => ({
      key: `cyber:${n.id}`,
      title: n.title,
      message: n.message,
      createdAt: n.createdAt,
      sortTs: n.createdAt ? new Date(n.createdAt).getTime() : 0,
      unread: Boolean(n.unread),
      iconKind: "cyber" as const,
      onClick: () => handleCyberNotificationClick(n),
    })),
    ...notifications.map((n) => ({
      key: `cmp:${n.id}`,
      title: n.title,
      message: n.message,
      createdAt: n.createdAt || "",
      sortTs: n.createdAt ? new Date(n.createdAt).getTime() : 0,
      unread: !n.read,
      iconKind: n.title.toLowerCase().includes("report") ? ("report" as const) : ("complaint" as const),
      onClick: () => handleNotificationClick(n),
    })),
  ].sort((a, b) => b.sortTs - a.sortTs);

  const renderIcon = (kind: string, unread: boolean) => {
    switch (kind) {
      case "head":
        return (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <Crown className="h-3.5 w-3.5" />
          </span>
        );
      case "member":
        return (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-700 ring-1 ring-amber-200/80">
            <UsersRound className="h-3.5 w-3.5" />
          </span>
        );
      case "closed":
        return (
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Lock className="h-3.5 w-3.5" />
          </span>
        );
      case "report":
        return (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${unread ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>
            <FileText className="h-3.5 w-3.5" />
          </span>
        );
      case "cyber":
        return (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${unread ? "bg-amber-100 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
            <Send className="h-3.5 w-3.5" />
          </span>
        );
      default:
        return (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${unread ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-500"}`}>
            <ShieldAlert className="h-3.5 w-3.5" />
          </span>
        );
    }
  };

  return (
    <div className="relative inline-block" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`relative rounded-lg transition-colors cursor-pointer text-slate-600 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center ${
          isMobile ? "min-w-[44px] min-h-[44px] p-2 sm:min-w-9 sm:min-h-9 sm:p-1.5" : "p-2"
        }`}
        title={unreadCount > 0 ? `${unreadCount} ${t("Officer Notifications")}` : t("Officer Notifications")}
        aria-label={t("Officer Notifications")}
        aria-expanded={isOpen}
      >
        <Bell className="w-4 h-4" />

        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-[17px] h-[17px] px-1 text-[10px] font-black text-[#0b192c] bg-amber-400 rounded-full ring-2 ring-white">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Menu Popover — Option 1 Clean Unified Feed (No Filter Chips / Today Divider) */}
      {isOpen && (
        <>
          {isMobile && (
            <div
              className="fixed inset-x-0 top-[56px] bottom-0 z-40 bg-black/15 md:hidden"
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />
          )}
          <div
            className={`z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl animate-in fade-in-0 zoom-in-95 ${
              isMobile
                ? "fixed left-2.5 right-2.5 top-[58px] w-auto"
                : "absolute right-0 mt-2 w-[380px] sm:w-[400px]"
            }`}
          >
            {/* Slim Dark Navy Header */}
            <div className="flex items-center justify-between gap-2 bg-[#0b192c] px-4 py-2.5 text-white">
              <div className="flex min-w-0 items-center gap-2">
                <Bell className="h-4 w-4 shrink-0 text-amber-400" />
                <span className="truncate text-[13px] font-bold tracking-tight">
                  {t("Officer Notifications")}
                </span>
                {unreadCount > 0 && (
                  <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10.5px] font-extrabold text-[#0b192c]">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                    title={t("Mark all read")}
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                    <span>{t("Mark all read")}</span>
                  </button>
                )}
                {isMobile && (
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label={t("Close notifications")}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Unified Clean List */}
            <div className="max-h-[400px] divide-y divide-slate-100 overflow-y-auto">
              {finalReportsError && (
                <p role="alert" className="bg-rose-50 px-3.5 py-2 text-[11px] text-rose-700">
                  Final report notifications unavailable. Retrying automatically.
                </p>
              )}

              {unifiedItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-1.5 px-6 py-10 text-center text-slate-400">
                  <Bell className="h-7 w-7 text-slate-300" />
                  <p className="text-xs font-semibold text-slate-600">{t("No Notifications Yet")}</p>
                </div>
              ) : (
                unifiedItems.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={item.onClick}
                    className={`flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      item.unread
                        ? "bg-indigo-50/45 hover:bg-indigo-50/80"
                        : "bg-white hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        item.unread ? "bg-indigo-600" : "bg-transparent"
                      }`}
                    />
                    {renderIcon(item.iconKind, item.unread)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span
                          className={`truncate text-[12px] leading-snug ${
                            item.unread ? "font-bold text-slate-900" : "font-semibold text-slate-700"
                          }`}
                        >
                          {item.title}
                        </span>
                        <span
                          className="shrink-0 whitespace-nowrap text-[10px] font-medium text-slate-400"
                          title={formatIstTooltip(item.createdAt)}
                        >
                          {formatRelativeTime(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-slate-500">
                        {item.message}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Slim Footer */}
            {unifiedItems.length > 0 && (
              <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-center text-[10.5px] font-medium text-slate-400">
                {unreadCount === 0
                  ? "All caught up"
                  : `${unreadCount} unread notification${unreadCount === 1 ? "" : "s"}`}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
