"use client";

import React, { useMemo } from "react";
import { X, Printer, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { CATEGORY_MAP, KIND_LABEL } from "@/lib/templates/registry";
import { buildTemplateDocumentHtml } from "@/lib/templates/renderPreviewHtml";
import type { ResolvedTemplate } from "@/lib/templates/types";
import { downloadHtmlAsPdf, printHtmlContent } from "@/utils/printElement";

interface TemplatePreviewModalProps {
  template: ResolvedTemplate | null;
  onClose: () => void;
}

export default function TemplatePreviewModal({ template, onClose }: TemplatePreviewModalProps) {
  useEscapeKey(Boolean(template), onClose);

  const html = useMemo(() => {
    if (!template) return "";
    return buildTemplateDocumentHtml(template);
  }, [template]);

  if (!template) return null;

  const cat = CATEGORY_MAP[template.category];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${template.name}`}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl border border-slate-300 shadow-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0b192c] text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm sm:text-base truncate">{template.name}</h3>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white/15 text-blue-100 shrink-0">
                {cat?.shortLabel || template.category} • {KIND_LABEL[template.kind]}
              </span>
            </div>
            <p className="text-xs text-blue-200/90 truncate mt-0.5">{template.short}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void downloadHtmlAsPdf(html, `${template.id}.pdf`)}
              className="bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Test PDF</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => printHtmlContent(html, template.name)}
              className="bg-white/10 hover:bg-white/20 text-white border-white/25 text-xs gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 p-4 overflow-hidden">
          <iframe
            title={`Preview of ${template.name}`}
            srcDoc={html}
            className="w-full h-full bg-white rounded-lg border border-slate-300 shadow-sm"
          />
        </div>
      </div>
    </div>
  );
}
