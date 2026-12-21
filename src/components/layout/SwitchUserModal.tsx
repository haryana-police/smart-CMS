"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FlaskConical, Loader2, Search, ShieldAlert, UserCheck, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { authSwitchClient, type SwitchCandidate } from "@/lib/authSwitchClient";

function isTestCandidate(row: SwitchCandidate): boolean {
  return /\btest\b/i.test(`${row.name} ${row.unit} ${row.district} ${row.username}`);
}

export function SwitchUserModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { switchUser } = useAuth();
  const [query, setQuery] = useState("");
  const [selectedUnit, setSelectedUnit] = useState("");
  const [showTestIds, setShowTestIds] = useState(false);
  const [candidates, setCandidates] = useState<SwitchCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [switchingUsername, setSwitchingUsername] = useState<string | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      initializedRef.current = false;
      setQuery("");
      setSelectedUnit("");
      setShowTestIds(false);
      setError("");
      setSwitchingUsername(null);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !switchingUsername) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, switchingUsername]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const delay = initializedRef.current ? 300 : 0;
    initializedRef.current = true;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const list = await authSwitchClient.switchCandidates(query, 500);
        if (active) setCandidates(list);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load users.");
      } finally {
        if (active) setLoading(false);
      }
    }, delay);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const unitScopedPool = useMemo(
    () => candidates.filter((row) => (showTestIds ? isTestCandidate(row) : !isTestCandidate(row))),
    [candidates, showTestIds],
  );

  const units = useMemo(
    () => [...new Set(unitScopedPool.map((row) => row.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b)),
    [unitScopedPool],
  );

  const visibleCandidates = useMemo(
    () => (selectedUnit ? unitScopedPool.filter((row) => row.unit === selectedUnit) : unitScopedPool),
    [unitScopedPool, selectedUnit],
  );

  if (!open || typeof document === "undefined") return null;

  const handleSelect = async (row: SwitchCandidate) => {
    if (switchingUsername) return;
    setSwitchingUsername(row.username);
    setError("");
    try {
      await switchUser(row.username);
      window.location.assign(window.location.pathname + window.location.search);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to switch user.");
      setSwitchingUsername(null);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget && !switchingUsername) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="switch-user-modal-title"
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <h2 id="switch-user-modal-title" className="text-sm font-bold text-slate-900">
            Switch User
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-pressed={showTestIds}
              disabled={Boolean(switchingUsername)}
              onClick={() => {
                setShowTestIds((prev) => !prev);
                setSelectedUnit("");
              }}
              style={
                showTestIds
                  ? { backgroundColor: "#d97706", color: "#ffffff", borderColor: "#b45309" }
                  : { backgroundColor: "#ffffff", color: "#334155", borderColor: "#cbd5e1" }
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold shadow-xs transition-colors disabled:opacity-50 ${
                showTestIds
                  ? "!border-amber-700 !bg-amber-600 !text-white hover:!bg-amber-700"
                  : "!border-slate-300 !bg-white !text-slate-700 hover:!bg-slate-100"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Test ID</span>
            </button>
            <button
              type="button"
              disabled={Boolean(switchingUsername)}
              onClick={onClose}
              aria-label="Close modal"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="border-b border-slate-100 px-5 py-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                ref={inputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                disabled={Boolean(switchingUsername)}
                placeholder="Search by username (PNO), name, role…"
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-8 text-xs text-slate-900 outline-none focus:border-blue-600"
              />
              {query && !switchingUsername && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <select
              aria-label="Filter by added unit"
              value={selectedUnit}
              disabled={Boolean(switchingUsername)}
              onChange={(event) => setSelectedUnit(event.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-blue-600 disabled:opacity-50"
            >
              <option value="">All Added Units ({units.length})</option>
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="max-h-[380px] overflow-y-auto p-3">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              <span>Loading switch candidates…</span>
            </div>
          ) : visibleCandidates.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">No matching users found.</p>
          ) : (
            <div className="space-y-1">
              {visibleCandidates.map((row) => {
                const isBusy = switchingUsername === row.username;
                return (
                  <button
                    key={row.id}
                    type="button"
                    disabled={Boolean(switchingUsername)}
                    onClick={() => void handleSelect(row)}
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors hover:border-slate-200 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{row.name}</p>
                      <p className="truncate text-[11px] text-slate-500">{row.meta || row.role}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        {row.username}
                      </span>
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-700" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
