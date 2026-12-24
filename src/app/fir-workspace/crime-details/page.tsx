"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Sparkles, ArrowRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { FIRItem } from "@/types";
import { FIRWorkspaceNav } from "@/components/fir-workspace/FIRWorkspaceNav";
import { CrimeDetailModal } from "@/components/fir/CrimeDetailModal";
import { canFillIifForms } from "@/lib/recordOwnership";

function CrimeDetailsPageContent() {
  const { currentUser } = useAuth();
  const { isHindi } = useLanguage();
  const searchParams = useSearchParams();
  const firIdParam = searchParams.get("firId");

  const [firs, setFirs] = useState<FIRItem[]>([]);
  const [selectedFirId, setSelectedFirId] = useState<string>("");
  const [activeFir, setActiveFir] = useState<FIRItem | null>(null);

  useEffect(() => {
    const refresh = () => setFirs(firService.getAllFirs());
    refresh();
    return firService.subscribe(refresh);
  }, [currentUser]);

  const linkedFirs = firIdParam ? firs.filter(fir => fir.id === firIdParam || fir.firNumber === firIdParam) : [];
  const linkedFirId = linkedFirs.length === 1 ? linkedFirs[0].id : "";

  useEffect(() => {
    setSelectedFirId(linkedFirId);
  }, [firIdParam, linkedFirId]);

  useEffect(() => {
    if (selectedFirId) {
      const found = firs.find((f) => f.id === selectedFirId || f.firNumber === selectedFirId);
      setActiveFir(found || null);
    } else {
      setActiveFir(null);
    }
  }, [selectedFirId, firs]);

  const handleFirUpdated = (updated: FIRItem) => {
    setActiveFir(updated);
    setFirs((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  };

  return (
    <div className="space-y-4 animate-in fade-in-50">
      {/* FIR Module Workspace Navigation */}
      <FIRWorkspaceNav firId={selectedFirId} />

      {/* Active FIR Selector Header */}
      <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 shrink-0">
            Select Active FIR Case *
          </label>
          <select
            value={selectedFirId}
            onChange={(e) => setSelectedFirId(e.target.value)}
            className="w-full sm:w-auto sm:min-w-[340px] text-xs p-2 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
          >
            <option value="">
              -- Select Active FIR Case --
            </option>
            {firs.map((f) => (
              <option key={f.id} value={f.id}>
                {f.firNumber} — {f.actsAndSections?.slice(0, 40)} ({f.complainantName})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Embedded Crime Details Form & Preview */}
      {activeFir ? (
        <CrimeDetailModal
          key={activeFir.id}
          fir={activeFir}
          isOpen={true}
          mode="page"
          onClose={() => {}}
          onSubmitted={handleFirUpdated}
          currentUserName={currentUser?.name || "Investigating Officer"}
          canFillIif={canFillIifForms(currentUser, activeFir)}
        />
      ) : (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 shadow-2xs space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
            <Sparkles className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">
            {isHindi ? "कृपया सक्रिय अभियोग (FIR) चुनें" : "Please Select an Active FIR"}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isHindi
              ? "Crime Details Form (IIF-II) भरने और प्रीव्यू देखने के लिए ऊपर दिए गए ड्रॉपडाउन से सक्रिय FIR केस का चयन करें।"
              : "Select an active FIR case from the dropdown above to fill and preview the Crime Details Form (IIF-II)."}
          </p>
        </div>
      )}
    </div>
  );
}

export default function CrimeDetailsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading Crime Details Form (IIF-II)...</div>}>
      <CrimeDetailsPageContent />
    </Suspense>
  );
}
