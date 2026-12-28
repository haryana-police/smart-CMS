"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import React, { useCallback, useEffect, useState } from "react";
import {
  ShieldAlert,
  Globe,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  LogOut,
  Eye,
  Zap,
  Copy,
  Check,
  Download,
  ChevronLeft,
  ChevronRight,
  MonitorSmartphone,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { DEVELOPER_ADMIN_ID } from "@/lib/developerAdmin";
import { cn } from "@/lib/utils";

interface LoginAuditItem {
  id: string;
  timestamp: string;
  accountId: string;
  userId: string | null;
  userPno: string | null;
  userName: string | null;
  rank: string | null;
  userRole: string | null;
  stationName: string | null;
  action: string;
  ipAddress: string;
  userAgent: string | null;
  details: Record<string, unknown>;
}

interface LoginAuditResponse {
  items: LoginAuditItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  summary: {
    total: number;
    successCount: number;
    failedCount: number;
    uniqueIps: number;
  };
}

const ACTION_OPTIONS = [
  { value: "ALL", label: "All Events" },
  { value: "LOGIN_SUCCESS", label: "Login Success" },
  { value: "LOGIN_FAILED", label: "Login Failed" },
  { value: "LOGOUT", label: "Logout" },
  { value: "VIEW_AS_START", label: "View-As Start" },
  { value: "VIEW_AS_END", label: "View-As End" },
  { value: "QUICK_LOGIN", label: "Quick Login" },
];

function summarizeUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let os = "";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iOS/i.test(ua)) os = "iOS";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";

  return os ? `${browser} · ${os}` : browser;
}

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}

function ActionBadge({ action }: { action: string }) {
  switch (action) {
    case "LOGIN_SUCCESS":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          LOGIN
        </span>
      );
    case "LOGIN_FAILED":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          <XCircle className="w-3 h-3" />
          FAILED
        </span>
      );
    case "LOGOUT":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
          <LogOut className="w-3 h-3" />
          LOGOUT
        </span>
      );
    case "VIEW_AS_START":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
          <Eye className="w-3 h-3" />
          VIEW-AS START
        </span>
      );
    case "VIEW_AS_END":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
          <Eye className="w-3 h-3" />
          VIEW-AS END
        </span>
      );
    case "QUICK_LOGIN":
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
          <Zap className="w-3 h-3" />
          QUICK LOGIN
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
          {action}
        </span>
      );
  }
}

function getDetailText(item: LoginAuditItem): string {
  const d = item.details || {};
  if (item.action === "LOGIN_FAILED") {
    return String(d.reason || "Invalid credentials");
  }
  if (item.action === "VIEW_AS_START") {
    const target = [d.targetName, d.targetPno ? `(${d.targetPno})` : ""].filter(Boolean).join(" ");
    return target ? `Viewed: ${target}` : `Target ID: ${d.targetUserId || item.accountId}`;
  }
  if (item.action === "VIEW_AS_END") {
    return d.previousViewAsId ? `Exited view of ${String(d.previousViewAsId)}` : "Exited view-as mode";
  }
  const parts: string[] = [];
  if (item.stationName) parts.push(item.stationName);
  if (d.rememberDevice) parts.push("Remembered device");
  if (d.wasViewAs) parts.push("From View-As");
  return parts.join(" · ") || "—";
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const s = String(val ?? "");
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export default function LoginIpAuditPage() {
  const { sessionUser, isViewAs } = useAuth();
  const isStrictDeveloperAdmin =
    sessionUser?.id === DEVELOPER_ADMIN_ID && !isViewAs;

  const [data, setData] = useState<LoginAuditResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [ip, setIp] = useState("");
  const [action, setAction] = useState("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Active applied filters (so typing doesn't hammer API on every keystroke)
  const [applied, setApplied] = useState({ q: "", ip: "", action: "ALL", from: "", to: "" });

  const loadLogs = useCallback(async () => {
    if (!isStrictDeveloperAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (applied.q.trim()) params.set("q", applied.q.trim());
      if (applied.ip.trim()) params.set("ip", applied.ip.trim());
      if (applied.action && applied.action !== "ALL") params.set("action", applied.action);
      if (applied.from) params.set("from", applied.from);
      if (applied.to) params.set("to", applied.to);
      params.set("page", String(page));
      params.set("pageSize", "50");

      const res = await fetch(`/api/admin/login-audit?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Failed to load login IP audit logs.");
        setData(null);
        return;
      }
      setData(json as LoginAuditResponse);
    } catch {
      setError("Network error while loading login IP audit logs.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [isStrictDeveloperAdmin, applied, page]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  if (!isStrictDeveloperAdmin) {
    return (
      <div className="max-w-lg mx-auto my-12 p-6 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-2">
        <ShieldAlert className="w-8 h-8 text-rose-600 mx-auto" />
        <h1 className="text-base font-bold text-rose-900">Access Restricted</h1>
        <p className="text-xs text-rose-700">
          Login IP Audit is strictly visible only to the Developer Admin ID.
        </p>
      </div>
    );
  }

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied({ q, ip, action, from, to });
  };

  const handleReset = () => {
    setQ("");
    setIp("");
    setAction("ALL");
    setFrom("");
    setTo("");
    setPage(1);
    setApplied({ q: "", ip: "", action: "ALL", from: "", to: "" });
  };

  const handleCopyIp = async (id: string, ipAddress: string) => {
    try {
      await navigator.clipboard.writeText(ipAddress);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // ignore clipboard failures
    }
  };

  const handleExportCsv = () => {
    if (!data?.items.length) return;
    const header = [
      "Date/Time (IST)",
      "Account ID",
      "PNO",
      "Name",
      "Rank",
      "Role",
      "Action",
      "IP Address",
      "Device / Browser",
      "Details",
      "Raw User-Agent",
    ];
    const rows = data.items.map((item) => [
      formatDateTime(item.timestamp),
      item.accountId,
      item.userPno || "",
      item.userName || "",
      item.rank || "",
      item.userRole || "",
      item.action,
      item.ipAddress,
      summarizeUserAgent(item.userAgent),
      getDetailText(item),
      item.userAgent || "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(escapeCsvCell).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `login-ip-audit-page-${data.pagination.page}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const items = data?.items || [];
  const summary = data?.summary || { total: 0, successCount: 0, failedCount: 0, uniqueIps: 0 };
  const pagination = data?.pagination || { page: 1, pageSize: 50, total: 0, totalPages: 1 };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-900">
              Audit — Login IP for Any User ID
            </h1>
            <p className="text-[11px] text-slate-500">
              Tracks login, failed login, logout & view-as IP addresses from PostgreSQL AuditLog (Developer Admin ID only).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!items.length}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={loadLogs}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
            Refresh
          </button>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
            Total Events
          </div>
          <div className="text-xl font-extrabold text-slate-900 mt-1">{summary.total}</div>
        </div>
        <div className="bg-white rounded-xl border border-emerald-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-emerald-700 uppercase tracking-wider">
            Successful Logins
          </div>
          <div className="text-xl font-extrabold text-emerald-700 mt-1">{summary.successCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-rose-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-rose-700 uppercase tracking-wider">
            Failed Attempts
          </div>
          <div className="text-xl font-extrabold text-rose-700 mt-1">{summary.failedCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">
            Unique IPs
          </div>
          <div className="text-xl font-extrabold text-amber-700 mt-1">{summary.uniqueIps}</div>
        </div>
      </div>

      {/* Filters */}
      <form
        onSubmit={handleApply}
        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end"
      >
        <div className="md:col-span-2">
          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
            User ID / PNO / Name
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="e.g. 1234/PPT, DEV-ADMIN, user id..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
            IP Address
          </label>
          <input
            type="text"
            value={ip}
            onChange={(e) => setIp(e.target.value)}
            placeholder="e.g. 112.196..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
            Action
          </label>
          <select
            value={action}
            onChange={(e) => setAction(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          >
            {ACTION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
            From Date
          </label>
          <DatePickerDDMMYYYY
            allowFutureDates placeholder="DD/MM/YYYY" value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
          />
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
              To Date
            </label>
            <DatePickerDDMMYYYY
              allowFutureDates placeholder="DD/MM/YYYY" value={to}
              onChange={(e) => setTo(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
            />
          </div>
        </div>

        <div className="md:col-span-6 flex items-center justify-between pt-1">
          <p className="text-[11px] text-slate-500">
            Reverse-proxy tip: On VM deployment, ensure <code className="bg-slate-100 px-1 rounded">X-Forwarded-For</code> / <code className="bg-slate-100 px-1 rounded">X-Real-IP</code> headers are forwarded to Next.js so real client IPs appear.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Reset
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 cursor-pointer"
            >
              Apply Filter
            </button>
          </div>
        </div>
      </form>

      {/* Error */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                <th className="py-2.5 px-3 whitespace-nowrap">Date & Time (IST)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">User ID / PNO</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Name / Role</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Action</th>
                <th className="py-2.5 px-3 whitespace-nowrap">IP Address</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Device / Browser</th>
                <th className="py-2.5 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && !items.length && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    Loading login IP audit logs...
                  </td>
                </tr>
              )}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No login audit records found for the current filters.
                  </td>
                </tr>
              )}
              {items.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-2.5 px-3 whitespace-nowrap text-slate-700 font-medium">
                    {formatDateTime(item.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-mono text-[11px] font-semibold text-slate-900">
                      {item.userPno || "—"}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">{item.accountId}</div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-semibold text-slate-800">{item.userName || "—"}</div>
                    <div className="text-[10px] text-slate-500">
                      {[item.rank, item.userRole].filter(Boolean).join(" · ") || "—"}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <ActionBadge action={item.action} />
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                      <span>{item.ipAddress}</span>
                      {item.ipAddress && item.ipAddress !== "unknown" && (
                        <button
                          type="button"
                          onClick={() => handleCopyIp(item.id, item.ipAddress)}
                          title="Copy IP"
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                  <td
                    className="py-2.5 px-3 whitespace-nowrap text-slate-600"
                    title={item.userAgent || "Unknown"}
                  >
                    <span className="inline-flex items-center gap-1">
                      <MonitorSmartphone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {summarizeUserAgent(item.userAgent)}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate" title={getDetailText(item)}>
                    {getDetailText(item)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
          <div>
            Showing page <span className="font-semibold text-slate-900">{pagination.page}</span> of{" "}
            <span className="font-semibold text-slate-900">{pagination.totalPages}</span> (
            {pagination.total} records)
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pagination.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
