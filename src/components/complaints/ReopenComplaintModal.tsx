"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  FileUp,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import type { ComplaintDocumentItem, ComplaintItem, UserSession } from "@/types";
import { Button } from "@/components/ui/button";

export function isComplaintClosedStatus(status?: string): boolean {
  const s = String(status || "").trim().toUpperCase().replace(/\s+/g, "_");
  return (
    s === "COMPLETE" ||
    s === "DISPOSED_MUTUAL_ACCORD" ||
    s === "DISPOSED_CIVIL_NATURE" ||
    s === "DISPOSED_UNSUBSTANTIATED"
  );
}

interface ReopenComplaintModalProps {
  complaint: ComplaintItem;
  currentUser: UserSession;
  isOpen: boolean;
  onClose: () => void;
  onReopened: (updated: ComplaintItem) => void;
}

export function ReopenComplaintModal({
  complaint,
  currentUser,
  isOpen,
  onClose,
  onReopened,
}: ReopenComplaintModalProps) {
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<{ name: string; size: string; dataUrl: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [slipData, setSlipData] = useState<{
    acknowledgementNo: string;
    reopenedAt: string;
    previousStatus: string;
    reason: string;
    supplementaryDocName?: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.size > 15 * 1024 * 1024) {
      setError("File size must be under 15 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFile({
        name: selected.name,
        size: `${Math.max(1, Math.round(selected.size / 1024))} KB`,
        dataUrl: String(reader.result || ""),
      });
      setError("");
    };
    reader.onerror = () => setError("Could not read the selected file.");
    reader.readAsDataURL(selected);
  };

  const handleReopen = async () => {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      setError("Please enter the reason / order for re-opening this complaint.");
      return;
    }
    if (!file) {
      setError("Please upload the supplementary complaint (PDF or Image) to re-open this complaint.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const nowIso = new Date().toISOString();
      const ackNo = `RO-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;
      const reopenId = `reopen_${Date.now()}`;
      const previousStatus = String(complaint.status || "COMPLETE");

      const newDocs: ComplaintDocumentItem[] = Array.isArray(complaint.documents)
        ? [...complaint.documents]
        : [];
      let docId: string | undefined;
      if (file) {
        docId = `doc_reopen_${Date.now()}`;
        newDocs.unshift({
          id: docId,
          complaintId: complaint.id,
          fileName: file.name,
          originalName: file.name,
          fileCategory: "SUPPLEMENTARY_REOPEN_COMPLAINT",
          uploadedBy: currentUser.name,
          createdByUserId: currentUser.id,
          uploadedAt: nowIso,
          fileSize: file.size,
          fileUrl: file.dataUrl,
          dataUrl: file.dataUrl,
          description: `Supplementary complaint attached while re-opening (${ackNo}): ${trimmedReason}`,
        });
      }

      const historyEntry = {
        id: reopenId,
        reopenedAt: nowIso,
        reopenedBy: currentUser.name,
        reopenedById: currentUser.id,
        reopenedByPno: currentUser.pno,
        reopenedByRole: currentUser.role,
        previousStatus,
        reason: trimmedReason,
        supplementaryDocId: docId,
        supplementaryDocName: file?.name,
        acknowledgementNo: ackNo,
      };

      const nextComplaint: ComplaintItem = {
        ...complaint,
        status: "PENDING",
        workflowState: "PENDING",
        documents: newDocs,
        reopenCount: (complaint.reopenCount || 0) + 1,
        reopenHistory: [...(complaint.reopenHistory || []), historyEntry],
        updatedAt: nowIso,
        timeline: [
          ...(complaint.timeline || []),
          {
            id: `tl_reopen_${Date.now()}`,
            complaintId: complaint.id,
            timestamp: nowIso,
            category: "STATUS_CHANGE",
            title: `Complaint Re-opened (${ackNo})`,
            description: `Previous status: ${previousStatus}. Reason: ${trimmedReason}${file ? ` · Supplementary complaint attached: ${file.name}` : ""}`,
            officerName: currentUser.name,
            officerRank: currentUser.rankDisplay || currentUser.role,
            documentName: file?.name,
          },
        ],
        auditTrail: [
          ...(complaint.auditTrail || []),
          {
            id: `aud_reopen_${Date.now()}`,
            complaintId: complaint.id,
            timestamp: nowIso,
            action: "COMPLAINT_REOPENED",
            actionLabel: "Complaint Re-opened",
            performedBy: currentUser.name,
            userPno: currentUser.pno,
            userRole: currentUser.role,
            details: `Re-opened from ${previousStatus} (${ackNo}). Reason: ${trimmedReason}${file ? `. Supplementary doc: ${file.name}` : ""}`,
          },
        ],
      };

      const res = await fetch("/api/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "reopen",
          changes: [
            {
              complaint: nextComplaint,
              expectedVersion: complaint.persistenceVersion || 0,
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Failed to re-open complaint.");
        return;
      }

      const saved = (Array.isArray(data?.complaints) && data.complaints[0]) || nextComplaint;
      setSlipData({
        acknowledgementNo: ackNo,
        reopenedAt: nowIso,
        previousStatus,
        reason: trimmedReason,
        supplementaryDocName: file?.name,
      });
      onReopened(saved as ComplaintItem);
    } catch {
      setError("Network error while re-opening complaint.");
    } finally {
      setSubmitting(false);
    }
  };

  const printSlip = () => {
    const slipEl = document.getElementById("reopen-ack-slip");
    if (!slipEl) return;
    const win = window.open("", "_blank", "width=780,height=640");
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!doctype html>
<html>
<head>
  <title>Re-open Acknowledgement Slip - ${complaint.complaintNumber}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #111827; padding: 28px; }
    .box { border: 2px solid #0b192c; border-radius: 8px; padding: 22px; }
    .head { text-align: center; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 16px; }
    .head h1 { margin: 0; font-size: 18px; color: #0b192c; }
    .head p { margin: 4px 0 0; font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    td { padding: 8px 10px; border: 1px solid #cbd5e1; vertical-align: top; }
    td.lbl { width: 36%; font-weight: bold; background: #f8fafc; color: #334155; }
    .sig { margin-top: 38px; display: flex; justify-content: space-between; font-size: 12px; }
  </style>
</head>
<body>${slipEl.innerHTML}</body>
</html>`);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-4 h-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              {slipData ? "Re-open Acknowledgement Slip" : "Re-open Closed Complaint"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-lg hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!slipData ? (
          <>
            <div className="p-4 space-y-4 overflow-y-auto text-xs">
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 space-y-1">
                <div className="font-mono font-bold text-xs">{complaint.complaintNumber}</div>
                <div className="text-[11px]">
                  Complainant: <span className="font-semibold">{complaint.complainantName}</span> · Previous Status:{" "}
                  <span className="font-bold">{complaint.status}</span>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Reason / Order for Re-opening <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Enter reason, new facts, or senior officer order for re-opening..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/30 focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Upload Supplementary Complaint <span className="text-red-500">*</span>
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                {!file ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-4 border-2 border-dashed border-slate-300 hover:border-blue-400 rounded-lg bg-slate-50 hover:bg-blue-50/40 text-slate-600 flex flex-col items-center gap-1 transition-colors cursor-pointer"
                  >
                    <FileUp className="w-5 h-5 text-blue-600" />
                    <span className="font-semibold">Click to attach PDF or Image</span>
                    <span className="text-[10px] text-slate-400">Max 15 MB — saved inside this complaint file</span>
                  </button>
                ) : (
                  <div className="p-2.5 rounded-lg border border-emerald-300 bg-emerald-50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-emerald-900 truncate">{file.name}</div>
                      <div className="text-[10px] text-emerald-700">{file.size} · Supplementary Re-open Complaint</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = "";
                      }}
                      className="p-1.5 rounded text-red-600 hover:bg-red-100 cursor-pointer"
                      aria-label="Remove file"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {error && <p className="text-xs font-semibold text-red-600">{error}</p>}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={submitting}
                onClick={() => void handleReopen()}
                className="bg-amber-600 hover:bg-amber-700 text-white font-bold gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {submitting ? "Re-opening..." : "Confirm Re-open"}
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Complaint re-opened successfully and status reset to PENDING.
              </div>

              <div id="reopen-ack-slip" className="border border-slate-300 rounded-lg p-4 bg-white space-y-3">
                <div className="text-center border-b border-slate-200 pb-2">
                  <h3 className="text-sm font-black text-[#0b192c] uppercase tracking-wide">
                    Haryana Police — Complaint Re-open Acknowledgement Slip
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {complaint.policeStation} · District {complaint.district}
                  </p>
                </div>
                <table className="w-full text-xs border-collapse">
                  <tbody>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50 w-2/5">Acknowledgement No.</td>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-mono font-bold text-blue-900">{slipData.acknowledgementNo}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Original Complaint No.</td>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-mono font-bold">{complaint.complaintNumber}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Complainant</td>
                      <td className="border border-slate-200 px-2.5 py-1.5">{complaint.complainantName} ({complaint.complainantMobile || "—"})</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Previous Status → New Status</td>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-semibold">{slipData.previousStatus} → PENDING</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Re-open Date &amp; Time</td>
                      <td className="border border-slate-200 px-2.5 py-1.5">{new Date(slipData.reopenedAt).toLocaleString("en-IN")}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Reason / Order</td>
                      <td className="border border-slate-200 px-2.5 py-1.5 whitespace-pre-wrap">{slipData.reason}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Supplementary Complaint</td>
                      <td className="border border-slate-200 px-2.5 py-1.5">{slipData.supplementaryDocName || "None attached"}</td>
                    </tr>
                    <tr>
                      <td className="border border-slate-200 px-2.5 py-1.5 font-bold bg-slate-50">Re-opened By</td>
                      <td className="border border-slate-200 px-2.5 py-1.5">{currentUser.name} ({currentUser.rankDisplay || currentUser.role} · UPC: {currentUser.pno})</td>
                    </tr>
                  </tbody>
                </table>
                <div className="pt-6 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Receiver&apos;s Signature</span>
                  <span>Authorized Officer Signature</span>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={printSlip}
                className="gap-1.5 font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={onClose}
                className="bg-[#0b192c] hover:bg-slate-800 text-white font-bold cursor-pointer"
              >
                Done
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
