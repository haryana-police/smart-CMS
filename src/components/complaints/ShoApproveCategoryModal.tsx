"use client";

import React, { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ComplaintItem } from "@/types";
import { useEscapeKey } from "@/hooks/useEscapeKey";

export type SHOCategoryOption = "NCR" | "FIR_RECOMMEND" | "CLOSURE";

interface ShoApproveCategoryModalProps {
  complaint: ComplaintItem | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: {
    finalCategory: SHOCategoryOption;
    remarks: string;
  }) => Promise<void> | void;
  isLoading?: boolean;
}

export function ShoApproveCategoryModal({
  complaint,
  isOpen,
  onClose,
  onSubmit,
  isLoading = false,
}: ShoApproveCategoryModalProps) {
  // Preselect based on EO recommendation if available
  const [selectedCategory, setSelectedCategory] = useState<SHOCategoryOption | "">(() => {
    if (!complaint) return "";
    if (complaint.eoRecommendedCategory) {
      const c = complaint.eoRecommendedCategory.toUpperCase();
      if (c === "NCR") return "NCR";
      if (c === "CLOSURE" || c === "CLOSE") return "CLOSURE";
      if (c.includes("FIR")) return "FIR_RECOMMEND";
    }
    if (complaint.eoOutcome === "FIR Recommend" || complaint.isRecommendedForFir) {
      return "FIR_RECOMMEND";
    }
    return "";
  });

  const [remarks, setRemarks] = useState("");

  useEscapeKey(isOpen && Boolean(complaint), onClose);

  if (!isOpen || !complaint) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCategory) return;
    onSubmit({
      finalCategory: selectedCategory,
      remarks: remarks.trim(),
    });
  };

  // Human-readable EO recommendation string
  const eoRecommendationDisplay = (() => {
    const raw = complaint.eoRecommendedCategory || (complaint.eoOutcome === "FIR Recommend" ? "FIR_RECOMMEND" : complaint.eoOutcome);
    if (!raw) return "Not specified";
    const u = raw.toUpperCase();
    if (u === "NCR") return "NCR";
    if (u === "FIR_RECOMMEND" || u.includes("FIR")) return "FIR Recommend";
    if (u === "CLOSURE" || u === "CLOSE") return "Closure";
    return raw;
  })();

  const CATEGORY_OPTIONS: {
    value: SHOCategoryOption;
    label: string;
    description: string;
    statusPill: string;
    statusPillClass: string;
  }[] = [
    {
      value: "FIR_RECOMMEND",
      label: "1. FIR Recommend",
      description: "Cognizable Offence Sanction",
      statusPill: "FIR Recommend",
      statusPillClass: "bg-red-50 text-red-700 border-red-200",
    },
    {
      value: "NCR",
      label: "2. NCR",
      description: "Non-Cognizable Report",
      statusPill: "Complete",
      statusPillClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    {
      value: "CLOSURE",
      label: "3. Closure",
      description: "Closure / Compromise / Civil Dispute",
      statusPill: "Complete",
      statusPillClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in-50"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-4 py-3 bg-emerald-700 text-white flex items-center justify-between shrink-0">
          <h3 className="font-bold text-sm">SHO Review &amp; Approval</h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className="text-white/80 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} className="p-4 space-y-3 text-xs overflow-y-auto">
          {/* Compact EO Recommendation Card */}
          <div className="px-3 py-2.5 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-mono font-bold text-slate-900">
                #{complaint.complaintNumber}
              </div>
              <div className="text-[11px] text-slate-600">
                EO: <strong>{complaint.assignedEoName || complaint.eoRecommendedBy || "Enquiry Officer"}</strong>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] font-semibold text-slate-500 uppercase">EO Recommendation</div>
              <span className="font-extrabold text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-300 inline-block mt-0.5">
                {eoRecommendationDisplay}
              </span>
            </div>
          </div>

          {/* Mandatory SHO Final Category Selection */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-800 text-xs">
              Final Category <span className="text-rose-600">*</span>
            </label>

            <div className="space-y-2">
              {CATEGORY_OPTIONS.map((opt) => {
                const isSelected = selectedCategory === opt.value;
                return (
                  <label
                    key={opt.value}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border-2 transition-all cursor-pointer select-none ${
                      isSelected
                        ? "border-emerald-600 bg-emerald-50/70 shadow-2xs"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="shoFinalCategory"
                        value={opt.value}
                        checked={isSelected}
                        onChange={() => setSelectedCategory(opt.value)}
                        className="mt-0.5 w-4 h-4 text-emerald-600 border-slate-300 focus:ring-emerald-500"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 text-xs">
                          {opt.label}
                        </div>
                        <p className="text-[11px] text-slate-600 leading-normal">
                          {opt.description}
                        </p>
                      </div>
                    </div>
                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${opt.statusPillClass}`}>
                      {opt.statusPill}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Remarks */}
          <div className="space-y-1">
            <label className="block font-semibold text-slate-700">
              SHO Remarks (Optional)
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Findings verified and approved as per enquiry report..."
              className="w-full p-2.5 border border-slate-300 rounded-lg text-xs focus:ring-2 focus:ring-emerald-600 focus:outline-none"
            />
          </div>

          {/* Modal Footer */}
          <div className="pt-2 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isLoading}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!selectedCategory || isLoading}
              className={`text-xs font-bold shadow-xs cursor-pointer ${
                selectedCategory
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                  : "bg-slate-300 text-slate-500 cursor-not-allowed"
              }`}
            >
              {isLoading ? "Approving..." : "Approve & Set Final Category"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
