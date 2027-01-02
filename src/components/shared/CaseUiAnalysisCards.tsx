"use client";

import React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { HelpCircle, FileCheck2 } from "lucide-react";
import type { InvestigationSummaryReport } from "@/types";
import { useLanguage } from "@/context/LanguageContext";

export function CaseUiAnalysisCards({ summary }: { summary: InvestigationSummaryReport }) {
  const { isHindi } = useLanguage();
  const qComp = summary.interrogationQuestionsComplainant || [];
  const qAcc = summary.interrogationQuestionsAccused || [];
  const pComp = summary.proofsFromComplainant || [];
  const pAcc = summary.proofsFromAccused || [];

  if (!qComp.length && !qAcc.length && !pComp.length && !pAcc.length) {
    return null;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {(qComp.length > 0 || qAcc.length > 0) && (
        <Card className="border-slate-200 shadow-xs bg-white">
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <HelpCircle className="w-4 h-4 text-blue-600" />
              <h4 className="font-bold text-slate-900">
                {isHindi ? "4. पूछताछ के प्रश्न" : "4. Interrogation Questions"}
              </h4>
            </div>

            {qComp.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wide">
                  {isHindi ? "शिकायतकर्ता से" : "Complainant"}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                  {qComp.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}

            {qAcc.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wide">
                  {isHindi ? "आरोपी से" : "Accused"}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                  {qAcc.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {(pComp.length > 0 || pAcc.length > 0) && (
        <Card className="border-slate-200 shadow-xs bg-white">
          <CardContent className="p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
              <FileCheck2 className="w-4 h-4 text-emerald-600" />
              <h4 className="font-bold text-slate-900">
                {isHindi ? "5. लिए जाने वाले साक्ष्य / प्रमाण" : "5. Proofs to be Taken"}
              </h4>
            </div>

            {pComp.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wide">
                  {isHindi ? "शिकायतकर्ता से" : "From Complainant"}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                  {pComp.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}

            {pAcc.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="text-[11px] font-bold text-rose-800 uppercase tracking-wide">
                  {isHindi ? "आरोपी से" : "From Accused"}
                </div>
                <ul className="list-disc pl-4 space-y-1 text-slate-700 leading-relaxed">
                  {pAcc.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
