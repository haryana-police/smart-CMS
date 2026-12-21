"use client";

import React, { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import CyberRequestsPanel from "@/components/cyber/CyberRequestsPanel";

function CyberRequestsContent() {
  const params = useSearchParams();
  const isLegacyTelecom = params.get("tab") === "analysis";
  const firId = params.get("firId") || "";

  useEffect(() => {
    if (!isLegacyTelecom) return;
    const qs = new URLSearchParams();
    if (firId) qs.set("firId", firId);
    qs.set("view", "telecom");
    window.location.replace(`/ai-investigation?${qs.toString()}`);
  }, [isLegacyTelecom, firId]);

  if (isLegacyTelecom) {
    return (
      <div className="mx-auto max-w-[1500px] px-4 py-8 text-sm text-slate-600">
        Telecom Evidence Analysis ab AI Investigation (InvestiQ) me shift ho chuka hai — redirect ho raha hai…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-5">
      <CyberRequestsPanel initialView={params.get("view") === "forms" ? "forms" : "requests"} />
    </div>
  );
}

export default function CyberRequestsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">IT/Cyber Cell Requests load ho raha hai…</div>}>
      <CyberRequestsContent />
    </Suspense>
  );
}
