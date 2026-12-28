"use client";

import React, { useState, useEffect, useRef } from "react";
import { useGuardedRouter as useRouter } from "@/hooks/useGuardedRouter";
import {
  Bell,
  FileText,
  CheckCheck,
  Clock,
  ArrowRight,
  ShieldAlert,
  Check,
  Send,
  ArrowRightLeft,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { ComplaintService } from "@/services/complaintService";
import { OfficerNotification } from "@/types";

type TransferNotif = {
  id: string;
  kind: "FIR" | "ZERO_FIR" | "COMPLAINT";
  recordId: string;
  reference: string;
  title: string;
  message: string;
  createdAt: string;
  unread: boolean;
  href: string;
};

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
  const [transferNotifs, setTransferNotifs] = useState<TransferNotif[]>([]);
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

  // Transfer notifications: FIR, Zero FIR, and Complaint transfers (server-side, jurisdiction-scoped).
  useEffect(() => {
    let cancelled = false;
    const loadTransfers = async () => {
      try {
        const response = await fetch("/api/transfer-notifications", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (!cancelled) {
          setTransferNotifs(Array.isArray(result.notifications) ? result.notifications : []);
        }
      } catch {
        /* keep last known rows */
      }
    };
    void loadTransfers();
    const timer = window.setInterval(() => void loadTransfers(), 15000);
    window.addEventListener("officer_notifications_updated", loadTransfers);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("officer_notifications_updated", loadTransfers);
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
    transferNotifs.filter((n) => n.unread).length;

  const handleTransferNotificationClick = (notif: TransferNotif) => {
    void fetch("/api/transfer-notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read", ids: [notif.id] }),
    }).catch(() => {});
    setTransferNotifs((prev) =>
      prev.map((row) => (row.id === notif.id ? { ...row, unread: false } : row))
    );
    setIsOpen(false);
    router.push(notif.href);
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
      router.push(`/complaints/${targetId}?tab=reports`);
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
    void fetch("/api/transfer-notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }).catch(() => {});
    setTransferNotifs((prev) => prev.map((n) => ({ ...n, unread: false })));
    window.dispatchEvent(new Event("officer_notifications_updated"));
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
        <Bell className={isMobile ? "w-4 h-4" : "w-4 h-4"} />

        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 flex items-center justify-center min-w-[17px] h-[17px] px-1 text-[10px] font-black text-white bg-rose-600 rounded-full ring-2 ring-white animate-pulse">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Menu Popover */}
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
            className={`z-50 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden animate-in fade-in-0 zoom-in-95 ${
              isMobile
                ? "fixed left-2.5 right-2.5 top-[58px] w-auto"
                : "absolute right-0 mt-2 w-88 sm:w-96"
            }`}
          >
            {/* Header (desktop only — hidden on mobile) */}
            {!isMobile && (
            <div className="px-3.5 py-2 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-bold text-xs tracking-wide truncate">
                  {t("Officer Notifications")} {unreadCount > 0 && `(${unreadCount})`}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="min-h-[44px] sm:min-h-0 px-2 text-[11px] text-slate-300 hover:text-white flex items-center gap-1 font-semibold cursor-pointer transition-colors"
                    title={t("Mark all read")}
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{t("Mark all read")}</span>
                  </button>
                )}
                {isMobile && (
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label={t("Close notifications")}
                    className="min-w-[44px] min-h-[44px] sm:min-w-8 sm:min-h-8 flex items-center justify-center rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
            )}

          {/* List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {finalReportsError && <p role="alert" className="p-3 text-xs text-red-700">Final report notifications unavailable. Retrying automatically.</p>}
            {finalReports.map(notif => <button key={notif.id} className="block w-full text-left p-3 bg-blue-50 hover:bg-blue-100" onClick={() => { setIsOpen(false); window.location.assign(`/fir/${encodeURIComponent(notif.firId)}?tab=reports&reportId=${encodeURIComponent(notif.id)}&reportVersion=${notif.version}`); }}><span className="block text-xs font-bold">{notif.title}</span><span className="block text-xs mt-1">{notif.message}</span><span className="block text-xs underline mt-1">Open FIR report</span></button>)}
            {cyberNotifs.map((notif) => (
              <button
                key={notif.id}
                type="button"
                onClick={() => handleCyberNotificationClick(notif)}
                className={`block w-full text-left p-3 transition-colors ${notif.unread ? "bg-amber-50 hover:bg-amber-100" : "bg-white hover:bg-slate-50"}`}
              >
                <span className="flex items-start gap-2">
                  <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${notif.unread ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-500"}`}>
                    <Send className="h-3 w-3" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1">
                      <span className={`truncate text-xs ${notif.unread ? "font-black text-slate-950" : "font-semibold text-slate-700"}`}>{notif.title}</span>
                      {notif.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
                    </span>
                    <span className="mt-0.5 block text-[11px] text-slate-600 line-clamp-2">{notif.message}</span>
                    <span className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3" />
                        {notif.createdAt ? new Date(notif.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Recently"}
                      </span>
                      <span className="font-bold text-blue-700">Open requests</span>
                    </span>
                  </span>
                </span>
              </button>
            ))}
            {transferNotifs.map((notif) => {
              const badgeClass =
                notif.kind === "ZERO_FIR"
                  ? "bg-purple-100 text-purple-800 border-purple-200"
                  : notif.kind === "FIR"
                    ? "bg-red-100 text-red-700 border-red-200"
                    : "bg-blue-100 text-blue-800 border-blue-200";
              const badgeLabel =
                notif.kind === "ZERO_FIR" ? "ZERO FIR" : notif.kind === "FIR" ? "FIR" : "COMPLAINT";
              return (
                <button
                  key={`trf-${notif.id}`}
                  type="button"
                  onClick={() => handleTransferNotificationClick(notif)}
                  className={`block w-full text-left p-3 transition-colors cursor-pointer ${
                    notif.unread ? "bg-indigo-50 hover:bg-indigo-100" : "bg-white hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                        notif.unread ? "bg-[#203c88] text-white" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      <ArrowRightLeft className="h-3 w-3" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1.5">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span className={`shrink-0 text-[9px] font-bold px-1.5 py-0.5 rounded border ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                          <span
                            className={`truncate text-xs ${
                              notif.unread ? "font-black text-slate-950" : "font-semibold text-slate-700"
                            }`}
                          >
                            {notif.title}
                          </span>
                        </span>
                        {notif.unread && <span className="h-2 w-2 shrink-0 rounded-full bg-[#203c88]" />}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-slate-600 line-clamp-2">
                        {notif.message}
                      </span>
                      <span className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                        <span className="flex items-center gap-1 font-mono">
                          <Clock className="h-3 w-3" />
                          {notif.createdAt
                            ? new Date(notif.createdAt).toLocaleTimeString("en-GB", {
                                timeZone: "Asia/Kolkata",
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: false,
                              })
                            : "Recently"}
                        </span>
                        <span className="font-bold text-blue-700">Open record</span>
                      </span>
                    </span>
                  </span>
                </button>
              );
            })}
            {notifications.length === 0 && finalReports.length === 0 && cyberNotifs.length === 0 && transferNotifs.length === 0 ? (
              <div className="p-8 text-center text-slate-400 space-y-2">
                <Bell className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-600">{t("No Notifications Yet")}</p>
              </div>
            ) : (
              notifications.map((notif) => {
                const isViewReport = notif.title.toLowerCase().includes("report");
                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`p-3 text-left transition-colors cursor-pointer hover:bg-slate-50 flex items-start gap-2.5 ${
                      !notif.read ? "bg-blue-50/60" : "bg-white"
                    }`}
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        !notif.read
                          ? "bg-blue-600 text-white shadow-2xs"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {isViewReport ? (
                        <FileText className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <h4
                          className={`text-xs truncate ${
                            !notif.read
                              ? "font-black text-slate-950"
                              : "font-semibold text-slate-700"
                          }`}
                        >
                          {notif.title}
                        </h4>
                        {!notif.read && (
                          <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                        )}
                      </div>

                      <p className="text-[11px] text-slate-600 leading-snug line-clamp-2 mt-0.5">
                        {notif.message}
                      </p>

                      <div className="flex items-center justify-between pt-1.5 text-[10px] text-slate-400">
                        <span className="font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {notif.createdAt ? new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : "Recently"}
                        </span>
                        <span className="font-bold text-blue-700 flex items-center gap-0.5">
                          View Report <ArrowRight className="w-2.5 h-2.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

        </div>
        </>
      )}
    </div>
  );
}
