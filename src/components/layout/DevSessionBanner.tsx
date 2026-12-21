"use client";

import React, { useState } from "react";
import { ArrowLeftCircle, ShieldAlert } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

/**
 * Persistent top banner shown whenever a Developer account is impersonating
 * another user via the dual-cookie Switch User flow.
 */
export function DevSessionBanner() {
  const { currentUser, switchedFrom, switchBack } = useAuth();
  const [busy, setBusy] = useState(false);

  if (!switchedFrom) return null;

  const targetDisplay = currentUser.name
    ? `${currentUser.name} (${currentUser.pno || currentUser.id})`
    : currentUser.pno || currentUser.id;

  return (
    <div className="print:hidden px-3 pt-2 sm:px-6" role="status" data-cms-dev-impersonation="active">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs text-indigo-950 shadow-xs">
        <span className="flex min-w-0 items-center gap-2 font-semibold">
          <ShieldAlert className="h-4 w-4 shrink-0 text-indigo-700" />
          <span className="min-w-0 truncate">
            Developer mode — Viewing as <span className="font-bold">{targetDisplay}</span>
          </span>
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await switchBack();
              window.location.reload();
            } finally {
              setBusy(false);
            }
          }}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-indigo-700 px-3 py-1 text-[11px] font-bold text-white hover:bg-indigo-800 disabled:opacity-60"
        >
          <ArrowLeftCircle className="h-3.5 w-3.5" />
          {busy ? "Returning…" : "Return to Developer"}
        </button>
      </div>
    </div>
  );
}
