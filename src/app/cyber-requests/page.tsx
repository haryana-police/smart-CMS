"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import CyberRequestsPanel from "@/components/cyber/CyberRequestsPanel";
import TelecomEvidencePage from "@/app/telecom/page";

// Requests & Forms and Telecom Evidence Analysis are separate entries in the
// sidebar, so this page only renders the selected workspace - no extra header
// or tab bar of its own.
function CyberRequestsContent() {
  const params = useSearchParams();
  const tab = params.get("tab") === "analysis" ? "analysis" : "requests";
  return (
    <div className="mx-auto max-w-[1500px] px-4 py-5">
      {tab === "analysis" ? <TelecomEvidencePage /> : <CyberRequestsPanel />}
    </div>
  );
}

export default function CyberRequestsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Cyber Cell Requests load ho raha hai…</div>}>
      <CyberRequestsContent />
    </Suspense>
  );
}
