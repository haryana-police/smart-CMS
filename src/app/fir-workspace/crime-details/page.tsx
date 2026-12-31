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
import { SearchableFirSelect } from "@/components/fir-workspace/SearchableFirSelect";
import { useMyFilesOptions } from "@/hooks/useMyFilesOptions";
import { myFileToFirStub, myFileToSelectOption } from "@/lib/myFilesFirAdapter";
import { CrimeDetailModal } from "@/components/fir/CrimeDetailModal";
import { canFillIifForms } from "@/lib/recordOwnership";

function CrimeDetailsPageContent() {
  const { currentUser } = useAuth();
  const { isHindi } = useLanguage();
  const searchParams = useSearchParams();
  const firIdParam = searchParams.get("firId");

  const [firs, setFirs] = useState<FIRItem[]>([]);
  const myFiles = useMyFilesOptions(currentUser);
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
      if (found) {
        setActiveFir(found);
        return;
      }
      const myItem = myFiles.find((m) => `my-file:${m.id}` === selectedFirId);
      setActiveFir(myItem ? myFileToFirStub(myItem, currentUser) : null);
    } else {
      setActiveFir(null);
    }
  }, [selectedFirId, firs, myFiles, currentUser]);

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
          <SearchableFirSelect
            value={selectedFirId}
            onChange={(val) => setSelectedFirId(val)}
            options={firs.map((f) => ({
              value: f.id,
              label: `${f.firNumber} — ${f.actsAndSections?.slice(0, 40) || ""}`,
              sublabel: f.complainantName || undefined,
              searchText: `${f.firNumber} ${f.actsAndSections || ""} ${f.complainantName || ""}`,
            }))}
            myFileOptions={myFiles.map(myFileToSelectOption)}
            placeholder="-- Select Active FIR Case --"
            ariaLabel="Select Active FIR Case"
            className="w-full sm:w-auto sm:min-w-[340px]"
          />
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
