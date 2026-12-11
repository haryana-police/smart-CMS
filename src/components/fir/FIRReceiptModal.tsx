"use client";

import React, { useEffect, useRef, useState } from "react";
import { Printer, X, FileDown } from "lucide-react";
import { FIRItem } from "@/types";
import { Button } from "@/components/ui/button";
import { printA4Element, downloadA4ElementAsPdf, generateA4ElementPdfUrl } from "@/utils/printElement";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { IIF1FormSheet } from "@/components/fir/IIF1FormSheet";

interface FIRReceiptModalProps {
  fir: FIRItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export function FIRReceiptModal({ fir, isOpen, onClose }: FIRReceiptModalProps) {
  const receiptRef = useRef<HTMLDivElement>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [generatedPdfUrl, setGeneratedPdfUrl] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  // Most FIRs carry the originally uploaded CCTNS scan. That file keeps its own
  // layout, so the preview defaults to the generated form (fixed pagination,
  // letterhead, page numbers) and the original stays one click away.
  const [viewMode, setViewMode] = useState<"generated" | "original">("generated");

  useEffect(() => {
    setViewMode("generated");
  }, [fir?.id, isOpen]);

  useEscapeKey(isOpen && Boolean(fir), onClose);

  const originalFirPdfDoc = fir?.documents?.find((d) => {
    const isPdf =
      typeof d.dataUrl === "string" &&
      (d.dataUrl.startsWith("data:application/pdf") ||
        d.dataUrl.toLowerCase().endsWith(".pdf") ||
        d.fileType === "application/pdf");
    if (!isPdf) return false;
    const label = `${d.title || ""} ${d.category || ""}`.toLowerCase();
    return (
      label.includes("i.i.f.-i") ||
      label.includes("first information report") ||
      label.includes("fir")
    );
  });

  useEffect(() => {
    if (!isOpen || !fir) {
      setGeneratedPdfUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setIsGeneratingPdf(true);

    const timer = setTimeout(async () => {
      try {
        const el = document.getElementById("cms-printable-fir");
        if (!el || cancelled) return;

        // Use the same block-aware A4 pagination as the download button: slicing
        // one tall canvas at fixed heights used to cut tables and address rows
        // across pages, which is exactly what the print preview showed.
        const url = await generateA4ElementPdfUrl(el);
        if (!url) return;
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setGeneratedPdfUrl(url);
      } catch (err) {
        console.error("Failed to generate I.I.F.-I PDF preview:", err);
      } finally {
        if (!cancelled) setIsGeneratingPdf(false);
      }
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, fir, originalFirPdfDoc?.dataUrl]);

  if (!isOpen || !fir) return null;

  // FIR number without the FIR/ prefix and trailing year, as printed in the proforma.
  const firNumberDisplay = fir.firNumber?.replace(/^FIR\//i, "")?.replace(/\/\d{4}$/, "") || fir.firNumber || "";

  const handlePrint = () => {
    printA4Element("cms-printable-fir", `FIR_${firNumberDisplay}`);
  };

  const handleDownload = async () => {
    if (viewMode === "original" && originalFirPdfDoc?.dataUrl) {
      const link = document.createElement("a");
      link.href = originalFirPdfDoc.dataUrl;
      const safeName = (firNumberDisplay || "FIR").replace(/[^a-zA-Z0-9_-]/g, "_");
      link.download = `FIR_${safeName}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const safeName = (firNumberDisplay || "FIR").replace(/[^a-zA-Z0-9_-]/g, "_");
      await downloadA4ElementAsPdf("cms-printable-fir", `FIR_${safeName}`);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-0 bg-black/75 overflow-hidden animate-in fade-in-50">
      <style>{`
        #cms-printable-fir {
          font-family: "Times New Roman", "Nirmala UI", "Noto Sans Devanagari", "Mangal", serif;
          -webkit-font-smoothing: antialiased;
          -moz-osx-font-smoothing: grayscale;
        }
        #cms-printable-fir strong,
        #cms-printable-fir .font-bold {
          font-weight: 600;
        }
        #cms-printable-fir tr,
        #cms-printable-fir p,
        #cms-printable-fir .space-y-1 > div,
        #cms-printable-fir .space-y-2 > div,
        #cms-printable-fir .grid {
          break-inside: avoid;
          page-break-inside: avoid;
        }
        @media print {
          @page {
            size: A4 portrait;
            margin: 18mm 14mm 16mm 14mm;
            @top-right {
              content: "Haryana Police (हरियाणा पुलिस)\\A I.I.F.-I (एकीकृत जाँच फॉर्म-I)";
              white-space: pre-line;
              text-align: right;
              font-family: "Times New Roman", "Nirmala UI", serif;
              font-size: 9pt;
              font-weight: 700;
              border-bottom: 1px solid #000;
              padding-bottom: 3px;
            }
            @bottom-center {
              content: counter(page);
              font-family: "Times New Roman", serif;
              font-size: 9pt;
            }
          }
          #cms-printable-fir {
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }
        }
      `}</style>
      <div className="relative w-full h-full max-w-none max-h-none bg-white rounded-none shadow-2xl border-0 overflow-hidden flex flex-col">
        {/* Top Floating Control Bar - Pure Dark Neutral (No Blue Tint) */}
        <div className="no-print flex items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 bg-neutral-900 text-white border-b border-neutral-700">
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-white flex items-center gap-2 truncate">
              <span className="sm:hidden">Preview</span>
              <span className="hidden sm:inline">Official FIR Preview (I.I.F.-I) • Haryana Police</span>
            </h3>
            <p className="hidden sm:block text-[13px] text-neutral-300">
              Statutory Form under Section 173 B.N.S.S.
            </p>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {originalFirPdfDoc?.dataUrl && (
              <div className="flex items-center rounded-md overflow-hidden border border-white/25">
                <button
                  type="button"
                  onClick={() => setViewMode("generated")}
                  title="Generated I.I.F.-I — fixed pagination, letterhead, page numbers"
                  className={`px-2 py-1 text-[13px] font-semibold cursor-pointer ${
                    viewMode === "generated" ? "bg-white text-neutral-900" : "text-white/80 hover:bg-white/10"
                  }`}
                >
                  Generated
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("original")}
                  title="Original uploaded PDF (keeps its own layout)"
                  className={`px-2 py-1 text-[13px] font-semibold cursor-pointer ${
                    viewMode === "original" ? "bg-white text-neutral-900" : "text-white/80 hover:bg-white/10"
                  }`}
                >
                  Original
                </button>
              </div>
            )}
            <Button
              onClick={handleDownload}
              disabled={isDownloading}
              size="sm"
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/20 font-medium text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
              {isDownloading ? "Downloading..." : "Download"}
            </Button>
            <Button
              onClick={handlePrint}
              size="sm"
              className="bg-red-600 hover:bg-red-700 text-white font-medium text-xs flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Print</span>
              <span className="hidden sm:inline">Print FIR</span>
            </Button>
            <button
              onClick={onClose}
              className="p-1 rounded-md text-white hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Official Form Area - Show PDF in iframe */}
        {(viewMode === "original" ? originalFirPdfDoc?.dataUrl : generatedPdfUrl || originalFirPdfDoc?.dataUrl) ? (
          <div className="flex-1 w-full h-full bg-white overflow-hidden">
            <iframe
              title={viewMode === "original" ? originalFirPdfDoc?.title || "Uploaded I.I.F.-I PDF" : "I.I.F.-I (First Information Report) PDF"}
              src={(viewMode === "original" ? originalFirPdfDoc?.dataUrl : generatedPdfUrl || originalFirPdfDoc?.dataUrl) || ""}
              className="w-full h-full bg-white border-0"
            />
          </div>
        ) : (
        <div className="p-2 sm:p-8 overflow-auto flex-1 bg-neutral-200/90 block relative">
          {isGeneratingPdf && (
            <div className="fixed inset-0 z-20 flex items-center justify-center bg-white/80 text-sm font-semibold text-neutral-700">
              Generating I.I.F.-I PDF...
            </div>
          )}
          <IIF1FormSheet
            ref={receiptRef}
            fir={fir}
            id="cms-printable-fir"
            className="cms-paper-sheet bg-white border border-neutral-300 p-6 sm:p-12 shadow-md w-full min-w-[760px] sm:min-w-0 max-w-[850px] print:min-w-0 mx-auto font-serif text-black leading-normal text-[15px] space-y-6 h-auto min-h-full"
          />
        </div>
        )}
      </div>
    </div>
  );
}