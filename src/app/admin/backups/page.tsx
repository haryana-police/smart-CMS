"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Database,
  Download,
  CloudDownload,
  Clock,
  RefreshCw,
  Trash2,
  RotateCcw,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  HardDrive,
  Loader2,
  Info,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface BackupFileInfo {
  name: string;
  size: number;
  createdAt: string;
}

interface BackupSchedule {
  enabled: boolean;
  time: string;
  timezone: string;
}

interface ToastState {
  type: "success" | "error";
  message: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

function getIstClock(): string {
  return new Date().toLocaleTimeString("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function DatabaseBackupsPage() {
  const { currentUser } = useAuth();
  const isDeveloperAdmin =
    currentUser?.id === "cms_developer_admin" ||
    currentUser?.role === "SUPER_ADMIN" ||
    currentUser?.role === "ADMIN";

  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [schedule, setSchedule] = useState<BackupSchedule>({
    enabled: false,
    time: "01:00",
    timezone: "Asia/Kolkata",
  });
  const [scheduleTime, setScheduleTime] = useState("01:00");
  const [serverClock, setServerClock] = useState(getIstClock());

  const [loadingList, setLoadingList] = useState(true);
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [pullingGdrive, setPullingGdrive] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [activeFileAction, setActiveFileAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: "success" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 5000);
  }, []);

  const fetchBackups = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/backups");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load backups");
      setBackups(data.backups || []);
      if (data.schedule) {
        setSchedule(data.schedule);
        setScheduleTime(data.schedule.time || "01:00");
      }
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to load backups");
    } finally {
      setLoadingList(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (isDeveloperAdmin) {
      fetchBackups();
    }
  }, [isDeveloperAdmin, fetchBackups]);

  useEffect(() => {
    const timer = setInterval(() => {
      setServerClock(getIstClock());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleCreateBackup = async () => {
    setCreatingBackup(true);
    try {
      const res = await fetch("/api/backups/manual", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Backup creation failed");
      showToast(
        "success",
        `Backup created: ${data.file?.name}. ${data.gdriveMessage || ""}`
      );
      await fetchBackups();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Backup creation failed");
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDownloadLatest = () => {
    window.location.href = "/api/backups/latest/download";
  };

  const handlePullGdrive = async () => {
    setPullingGdrive(true);
    try {
      const res = await fetch("/api/backups/pull-gdrive", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Google Drive pull failed");
      showToast("success", data.message || "Pulled latest backup from Google Drive.");
      await fetchBackups();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Google Drive pull failed");
    } finally {
      setPullingGdrive(false);
    }
  };

  const handleSetSchedule = async (enabled: boolean) => {
    setSavingSchedule(true);
    try {
      const res = await fetch("/api/backups/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, time: scheduleTime }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update schedule");
      setSchedule(data.schedule);
      showToast(
        "success",
        enabled
          ? `Daily backup scheduled at ${data.schedule.time} IST.`
          : "Scheduled daily backup turned off."
      );
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to update schedule");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleRestore = async (filename: string) => {
    const confirmed = window.confirm(
      `WARNING: Restoring "${filename}" will OVERWRITE the current PostgreSQL database.\n\nThis action runs inside a transaction, but all current data since this backup will be replaced.\n\nAre you sure you want to proceed?`
    );
    if (!confirmed) return;

    setActiveFileAction(`restore:${filename}`);
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(filename)}/restore`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Database restore failed");
      showToast("success", data.message || `Database restored from ${filename}`);
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Database restore failed");
    } finally {
      setActiveFileAction(null);
    }
  };

  const handleDelete = async (filename: string) => {
    const confirmed = window.confirm(
      `Delete backup archive "${filename}" from the server? This cannot be undone.`
    );
    if (!confirmed) return;

    setActiveFileAction(`delete:${filename}`);
    try {
      const res = await fetch(`/api/backups/${encodeURIComponent(filename)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete backup");
      showToast("success", data.message || `Deleted ${filename}`);
      await fetchBackups();
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to delete backup");
    } finally {
      setActiveFileAction(null);
    }
  };

  if (!isDeveloperAdmin) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 flex items-start gap-3 text-red-900">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
          <div>
            <h2 className="font-bold text-sm">Access Restricted</h2>
            <p className="text-xs mt-1 text-red-700">
              Database Backup & Restore is restricted to Developer Admin / Super Admin accounts only.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-indigo-700" />
            <span>Database Backup &amp; Archive Restore</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compressed PostgreSQL dumps (.sql.gz), Google Drive sync, daily IST scheduling, and transactional restore.
          </p>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-xs font-medium shadow-sm ${
            toast.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-700 font-bold px-1 cursor-pointer"
          >
            &times;
          </button>
        </div>
      )}

      {/* 2-Column Top Grid: Manual Backup + Schedule Daily Backup */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Manual Data Backup */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-indigo-700" />
              <h2 className="text-sm font-bold text-slate-900">Manual Data Backup</h2>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={handleCreateBackup}
                disabled={creatingBackup || pullingGdrive}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {creatingBackup ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Database className="w-4 h-4" />
                )}
                <span>{creatingBackup ? "Creating Backup..." : "Create Manual Data Backup"}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadLatest}
                disabled={backups.length === 0 || creatingBackup}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download the latest backup to your computer</span>
              </button>

              <button
                type="button"
                onClick={handlePullGdrive}
                disabled={pullingGdrive || creatingBackup}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 disabled:opacity-60 transition-colors cursor-pointer"
              >
                {pullingGdrive ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudDownload className="w-4 h-4" />
                )}
                <span>{pullingGdrive ? "Pulling from Google Drive..." : "Pull latest backup from GDrive"}</span>
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] text-slate-600">
            <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
            <span>Backups are stored on the server and designated Google Drive folder.</span>
          </div>
        </div>

        {/* Card 2: Schedule Daily Backup */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-700" />
                <h2 className="text-sm font-bold text-slate-900">Schedule Daily Backup</h2>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                  Server clock (IST) {serverClock}
                </span>
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${
                    schedule.enabled
                      ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                      : "bg-slate-100 text-slate-500 border-slate-200"
                  }`}
                >
                  {schedule.enabled ? `Scheduled Job (IST) ${schedule.time}` : "Disabled"}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Daily Backup Time (24-hour IST)
                </label>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="w-full sm:w-48 px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleSetSchedule(true)}
                  disabled={savingSchedule}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {savingSchedule && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Set Schedule</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetSchedule(false)}
                  disabled={savingSchedule || !schedule.enabled}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-black bg-blue-100 hover:bg-blue-200 border border-blue-300 disabled:opacity-80 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <span>Turn Off Scheduled Backup</span>
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            The daily cron job runs in <span className="font-mono">Asia/Kolkata</span> (IST) and persists across server restarts.
          </p>
        </div>
      </div>

      {/* Card 3: Restore from Archive */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <RotateCcw className="w-4 h-4 text-indigo-700" />
            <h2 className="text-sm font-bold text-slate-900">Restore from Archive</h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
              {backups.length} {backups.length === 1 ? "archive" : "archives"}
            </span>
          </div>
          <button
            type="button"
            onClick={fetchBackups}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100">
          {loadingList ? (
            <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              <span>Loading backup archives...</span>
            </div>
          ) : backups.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No <span className="font-mono">.sql.gz</span> backup archives found on the server.
            </div>
          ) : (
            backups.map((file) => {
              const isRestoring = activeFileAction === `restore:${file.name}`;
              const isDeleting = activeFileAction === `delete:${file.name}`;
              const isBusy = activeFileAction !== null;

              return (
                <div
                  key={file.name}
                  className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                      {file.name}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-3">
                      <span>{formatBytes(file.size)}</span>
                      <span>&bull;</span>
                      <span>{formatTimestamp(file.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={`/api/backups/${encodeURIComponent(file.name)}/download`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleRestore(file.name)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isRestoring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="w-3.5 h-3.5" />
                      )}
                      <span>{isRestoring ? "Restoring..." : "Load Backup"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDelete(file.name)}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isDeleting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
