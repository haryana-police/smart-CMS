"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, ArrowRightLeft, Check, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

type TransferredItem = {
  id: string;
  label: string;
  sublabel: string;
  status: string;
  transferredOfficer: { id: string; name: string; rank: string; pno: string } | null;
};

type ActiveOfficer = {
  id: string;
  name: string;
  roleDisplay: string;
};

export function TransferredIoBanner({
  mode = "complaints",
  currentUserId,
  onReassigned,
  policeStation,
}: {
  mode?: "complaints" | "fir";
  currentUserId?: string;
  onReassigned?: () => void;
  /**
   * Restrict the sweep to the station(s) currently in view. A district-level
   * selector can pass several; the API intersects them with what the viewer is
   * allowed to see, so a station officer only ever gets their own station.
   */
  policeStation?: string | string[];
}) {
  const { currentUser } = useAuth();
  // Replacing a transferred EO/IO is an assignment decision (PPR 22.48/22.49): SHO only.
  const canReassign = currentUser?.role === "SHO" || currentUser?.id === "usr_sho_1";
  const [pending, setPending] = useState<TransferredItem[]>([]);
  const [activeOfficers, setActiveOfficers] = useState<ActiveOfficer[]>([]);
  const [openModal, setOpenModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newEoId, setNewEoId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const endpoint = mode === "fir" ? "/api/fir/transferred-io" : "/api/complaints/transferred-io";
  const selectedStations = (Array.isArray(policeStation) ? policeStation : [policeStation])
    .map((station) => String(station || "").trim())
    .filter((station) => station && !station.toLowerCase().startsWith("all stations"));
  const stationFilter = selectedStations.length
    ? `?${selectedStations
        .map((station) => `policeStation=${encodeURIComponent(station)}`)
        .join("&")}`
    : "";

  const loadPending = async () => {
    try {
      const res = await fetch(`${endpoint}${stationFilter}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const raw = mode === "fir" ? (data.pendingFirs || []) : (data.pendingComplaints || []);
      const list: TransferredItem[] = raw.map((item: any) => ({
        id: item.id,
        label: mode === "fir" ? `FIR ${item.firNumber}` : item.complaintNumber,
        sublabel: mode === "fir" ? item.policeStation : item.subject,
        status: item.status,
        transferredOfficer: item.transferredOfficer || null,
      }));
      setPending(list);
      setSelectedIds(list.map((c) => c.id));
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadPending();
  }, [stationFilter]);

  useEffect(() => {
    if (!openModal || activeOfficers.length > 0) return;
    fetch("/api/admin/accounts?view=officer-switcher")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.officers) {
          setActiveOfficers(
            data.officers.filter((o: ActiveOfficer) =>
              o.roleDisplay.toUpperCase().includes("IO") ||
              o.roleDisplay.toUpperCase().includes("SHO")
            )
          );
        }
      })
      .catch(() => {});
  }, [openModal, activeOfficers.length]);

  if (pending.length === 0) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleReassign = async () => {
    if (selectedIds.length === 0 || !newEoId) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const payload =
        mode === "fir"
          ? { firIds: selectedIds, newEoId }
          : { complaintIds: selectedIds, newEoId, reassignedById: currentUserId };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Reassignment failed.");
      } else {
        setMessage(`Reassigned ${data.reassignedCount} file(s) to ${data.newEoName}.`);
        await loadPending();
        onReassigned?.();
        if (pending.length <= selectedIds.length) {
          setOpenModal(false);
        }
      }
    } catch {
      setMessage("Network error while reassigning.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        title={`${pending.length} file(s) whose IO has been transferred or retired. Only the SHO can reassign them to an active IO.`}
        className="mb-1 inline-flex w-fit max-w-full flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] leading-tight text-amber-950"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        <span className="font-semibold whitespace-nowrap">
          IO transferred / retired — {pending.length} file{pending.length === 1 ? "" : "s"}
        </span>
        {canReassign ? (
          <button
            type="button"
            onClick={() => setOpenModal(true)}
            className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-amber-700 transition"
          >
            <ArrowRightLeft className="h-3 w-3" />
            Reassign
          </button>
        ) : (
          <span className="text-[10px] font-medium text-amber-800 whitespace-nowrap">SHO only</span>
        )}
      </div>

      {openModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white shadow-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-slate-50">
              <h3 className="text-sm font-bold text-slate-900">
                Bulk Reassign Transferred IO Files ({pending.length})
              </h3>
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assign Selected Files To (Active IO)
                </label>
                <select
                  value={newEoId}
                  onChange={(e) => setNewEoId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                >
                  <option value="">-- Select Active IO --</option>
                  {activeOfficers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.roleDisplay})
                    </option>
                  ))}
                </select>
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100">
                {pending.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-start gap-3 p-3 hover:bg-slate-50 cursor-pointer text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() => toggleId(c.id)}
                      className="mt-1"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-900">
                        {c.label} · <span className="text-xs font-normal text-slate-500">{c.status}</span>
                      </div>
                      <div className="text-xs text-slate-600 truncate">{c.sublabel}</div>
                      {c.transferredOfficer && (
                        <div className="text-xs text-amber-700 mt-0.5">
                          Transferred IO: {c.transferredOfficer.rank} {c.transferredOfficer.name} ({c.transferredOfficer.pno})
                        </div>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              {message && (
                <div className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {message}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="button"
                disabled={submitting || selectedIds.length === 0 || !newEoId}
                onClick={handleReassign}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#203c88] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#182e6a] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {submitting ? "Reassigning..." : `Reassign Selected (${selectedIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
