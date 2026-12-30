"use client";

import React from "react";
import { Button } from "@/components/ui/button";

type Preview = {
  module: "FIR" | "COMPLAINT";
  id: string;
  before: string;
  after: string;
  conflicts: { id: string; number: string; station: string }[];
  warnings: string[];
};

export function RenumberRecordModal({
  module,
  id,
  currentNumber,
  actorLabel = "Developer Admin",
  onClose,
  onRenumbered,
}: {
  module: "FIR" | "COMPLAINT";
  id: string;
  currentNumber: string;
  actorLabel?: string;
  onClose: () => void;
  onRenumbered?: (next: string) => void;
}) {
  const [proposed, setProposed] = React.useState(currentNumber);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);

  React.useEffect(() => {
    setPreview(null);
    setError("");
    setConfirmed(false);
    if (!proposed.trim() || proposed.trim() === currentNumber.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ module, id, proposed: proposed.trim() });
        const response = await fetch(`/api/dev-admin/renumber?${params}`, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Preview failed.");
        setPreview(data as Preview);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Preview failed.");
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [module, id, proposed, currentNumber]);

  const apply = async () => {
    if (!preview || busy || !confirmed) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/dev-admin/renumber", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module,
          id,
          proposed: preview.after,
          expectedOld: currentNumber,
          confirm: true,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Re-numbering failed.");
      onRenumbered?.(data.after);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Re-numbering failed.");
    } finally {
      setBusy(false);
    }
  };

  const blocked = !preview || preview.conflicts.length > 0 || !confirmed || busy;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Re-number record"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/70"
    >
      <div className="bg-white rounded-xl p-5 space-y-3 w-full max-w-lg shadow-xl">
        <h2 className="text-sm font-bold text-slate-900">
          Re-number {module === "FIR" ? "FIR" : "complaint"} — {actorLabel}
        </h2>
        <p className="text-xs text-slate-500">
          Current number: <span className="font-mono font-semibold">{currentNumber}</span>
        </p>
        <label className="block text-xs font-semibold text-slate-600">
          New number
          <input
            aria-label="New record number"
            value={proposed}
            onChange={event => setProposed(event.target.value)}
            className="mt-1 w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
          />
        </label>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
          <p>
            Before: <span className="font-mono">{currentNumber}</span>
          </p>
          <p>
            After:{" "}
            <span className="font-mono font-semibold text-emerald-700">
              {preview?.after || "—"}
            </span>
          </p>
          {preview?.warnings.map(warning => (
            <p key={warning} className="text-amber-800">
              {warning}
            </p>
          ))}
          {preview?.conflicts.map(conflict => (
            <p key={conflict.id} className="text-red-700">
              Used already: {conflict.number} ({conflict.station})
            </p>
          ))}
        </div>

        {error && <p className="text-xs text-red-700">{error}</p>}

        <label className="flex items-start gap-2 text-xs text-slate-700">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={event => setConfirmed(event.target.checked)}
            className="mt-0.5"
          />
          <span>
            I checked the before/after number. The old row is backed up for 24 hours, the change is
            logged, and any linked register reference is updated.
          </span>
        </label>

        <div className="flex gap-2">
          <Button size="sm" onClick={apply} disabled={blocked} className="text-xs">
            {busy ? "Applying…" : "Confirm re-number"}
          </Button>
          <Button variant="outline" size="sm" onClick={onClose} className="text-xs">
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}
