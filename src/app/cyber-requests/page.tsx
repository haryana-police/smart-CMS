"use client";

import React, { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import CyberRequestsPanel from "@/components/cyber/CyberRequestsPanel";

function CyberRequestsContent() {
  const { currentUser } = useAuth();
  const isDeveloperAdmin = currentUser?.id === "cms_developer_admin";
  const params = useSearchParams();
  const isLegacyTelecom = params.get("tab") === "analysis";
  const firId = params.get("firId") || "";

  useEffect(() => {
    if (!isLegacyTelecom || !isDeveloperAdmin) return;
    const qs = new URLSearchParams();
    if (firId) qs.set("firId", firId);
    qs.set("view", "telecom");
    window.location.replace(`/ai-investigation?${qs.toString()}`);
  }, [isLegacyTelecom, isDeveloperAdmin, firId]);

  if (isLegacyTelecom) {
    if (!isDeveloperAdmin) {
      return (
        <div className="mx-auto max-w-[1500px] px-4 py-8 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg mt-4">
          AI Investigation (InvestiQ) sirf Developer Admin ke liye uplabdh hai.
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-[1500px] px-4 py-8 text-sm text-slate-600">
        Telecom Evidence Analysis ab AI Investigation (InvestiQ) me shift ho chuka hai — redirect ho raha hai…
      </div>
    );
  }

  return (
    <div className="w-full px-1 py-1">
      <CyberRequestsPanel
        initialView={params.get("view") === "forms" ? "forms" : "requests"}
        initialFirId={firId || undefined}
        autoOpenNew={params.get("new") === "1"}
      />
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
