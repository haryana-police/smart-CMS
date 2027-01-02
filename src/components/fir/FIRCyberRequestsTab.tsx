"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Radio,
  Plus,
  FileText,
  Eye,
  Send,
  CheckCircle2,
  X,
  Paperclip,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { cyberRequestService } from "@/services/cyberRequestService";
import {
  canHandleCyberRequests,
  canShoForwardCyberRequest,
  cyberStatusLabel,
  cyberStatusTone,
  itItemLabel,
  requestCellLabel,
  requestCellTypeOf,
} from "@/lib/cyberRequests";
import type { CyberAttachment, CyberRequest } from "@/types/cyberRequest";
import type { FIRItem } from "@/types";

interface FIRCyberRequestsTabProps {
  fir: FIRItem;
}

export function FIRCyberRequestsTab({ fir }: FIRCyberRequestsTabProps) {
  const { currentUser } = useAuth();
  const [requests, setRequests] = useState<CyberRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<CyberRequest | null>(null);
  const [replyTarget, setReplyTarget] = useState<CyberRequest | null>(null);
  const [replyFiles, setReplyFiles] = useState<CyberAttachment[]>([]);

  const handleReplyFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setError("");
    const next: CyberAttachment[] = [];
    for (const file of Array.from(fileList)) {
      if (file.size > 50 * 1024 * 1024) {
        setError(`${file.name} is larger than 50 MB.`);
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
        reader.readAsDataURL(file);
      });
      next.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        dataUrl,
        uploadedBy: currentUser?.name || "SP",
        uploadedAt: new Date().toISOString(),
      });
    }
    setReplyFiles((prev) => [...prev, ...next].slice(0, 5));
  };

  const load = useCallback(async () => {
    setError("");
    try {
      const list = await cyberRequestService.list({ firId: fir.id });
      const filtered = (list || []).filter(
        (r) =>
          r.firId === fir.id ||
          (fir.firNumber &&
            r.firNumber?.trim().toLowerCase() === fir.firNumber.trim().toLowerCase())
      );
      setRequests(filtered);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load IT/Cyber Cell requests.");
    } finally {
      setLoading(false);
    }
  }, [fir.id, fir.firNumber]);

  useEffect(() => {
    void load();
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [load]);

  const runAction = async (id: string, payload: Record<string, unknown>) => {
    setBusyId(id);
    setError("");
    try {
      const updated = await cyberRequestService.update(id, payload);
      setRequests((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setSelected((prev) => (prev?.id === updated.id ? updated : prev));
      setReplyTarget(null);
      setReplyFiles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden space-y-0">
      {/* Header Bar */}
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
            <Radio className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              IT / Cyber Cell Requests ({requests.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Flow: IO → SHO → SP · Reply: SP → direct IO
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/cyber-requests?firId=${encodeURIComponent(fir.id)}&new=1`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#203c88] hover:bg-[#172e70] text-white text-xs font-bold transition-colors shadow-2xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Request</span>
          </Link>
          <Link
            href={`/cyber-requests?view=forms&firId=${encodeURIComponent(fir.id)}`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Forms</span>
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="mx-4 mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {error}
        </div>
      )}

      {/* Requests Table */}
      <div className="p-4">
        {loading ? (
          <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <RefreshCw className="w-5 h-5 animate-spin text-indigo-600" />
            <span>Loading IT/Cyber Cell requests...</span>
          </div>
        ) : requests.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-300 rounded-xl bg-slate-50/50 space-y-2">
            <Radio className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              Is FIR ke liye abhi koi IT/Cyber Cell request nahi gayi hai.
            </p>
            <Link
              href={`/cyber-requests?firId=${encodeURIComponent(fir.id)}&new=1`}
              className="inline-flex items-center gap-1.5 mt-1 h-8 px-3 rounded-lg bg-[#203c88] hover:bg-[#172e70] text-white text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Raise New Request</span>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  <th className="py-2.5 px-3">Request No.</th>
                  <th className="py-2.5 px-3">Cell / Item</th>
                  <th className="py-2.5 px-3">Subject / Details</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => {
                  const cellType = requestCellTypeOf(req);
                  const isPendingSho = req.status === "PENDING_SHO";
                  const canForward = isPendingSho && canShoForwardCyberRequest(currentUser, req);
                  const pending = ["SENT", "ACKNOWLEDGED", "FORWARDED_TO_SUPERVISOR"].includes(req.status);
                  const hasReply = req.status === "REPLIED" || req.status === "CLOSED" || Boolean(req.replyDocuments?.length);
                  const roleUpper = String(currentUser?.role || "").toUpperCase();
                  const isShoViewer = roleUpper === "SHO";
                  const isIoViewer = ["IO", "ENQUIRY_OFFICER"].includes(roleUpper);
                  const isSpOrCell = canHandleCyberRequests(currentUser) && !isShoViewer && !isIoViewer;

                  return (
                    <tr
                      key={req.id}
                      onClick={() => setSelected(req)}
                      className="hover:bg-slate-50/70 cursor-pointer"
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-indigo-900 whitespace-nowrap">
                        {req.requestNumber}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                          {requestCellLabel(cellType)}
                        </span>
                        {req.itemType && (
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            {itItemLabel(req.itemType, true)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 max-w-[260px]">
                        <div className="font-semibold text-slate-800 truncate">
                          {req.subject || req.proformaType || "Requisition Request"}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          By: {req.requestedBy || "—"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full border text-[10px] font-bold ${cyberStatusTone(
                            req.status
                          )}`}
                        >
                          {cyberStatusLabel(req.status, cellType)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 font-mono whitespace-nowrap">
                        {req.requestedAt ? String(req.requestedAt).slice(0, 10) : "—"}
                      </td>
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          {/* SP / Cyber Cell / Super Admin */}
                          {isSpOrCell && (
                            <>
                              {pending && (
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => {
                                    setReplyTarget(req);
                                    setReplyFiles([]);
                                  }}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Reply</span>
                                </button>
                              )}
                              {pending && (
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => {
                                    const reason = window.prompt("Reject reason:");
                                    if (reason?.trim()) {
                                      void runAction(req.id, { action: "reject", rejectionReason: reason.trim() });
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" />
                                  <span>Reject</span>
                                </button>
                              )}
                            </>
                          )}

                          {/* SHO */}
                          {isShoViewer && (
                            <>
                              {canForward && (
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => void runAction(req.id, { action: "forward_to_supervisor" })}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Send to SP</span>
                                </button>
                              )}
                              {canForward && (
                                <button
                                  type="button"
                                  disabled={busyId === req.id}
                                  onClick={() => {
                                    const reason = window.prompt("Reject reason:");
                                    if (reason?.trim()) {
                                      void runAction(req.id, { action: "reject", rejectionReason: reason.trim() });
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3 h-3" />
                                  <span>Reject</span>
                                </button>
                              )}
                              {hasReply && (
                                <button
                                  type="button"
                                  onClick={() => setSelected(req)}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View reply</span>
                                </button>
                              )}
                            </>
                          )}

                          {/* IO / Enquiry Officer */}
                          {isIoViewer && (
                            <>
                              {isPendingSho && (
                                <button
                                  type="button"
                                  onClick={() => setError(`${req.requestNumber} already sent to SHO for forwarding to SP.`)}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <Send className="w-3 h-3" />
                                  <span>Send to SHO</span>
                                </button>
                              )}
                              {hasReply && (
                                <button
                                  type="button"
                                  onClick={() => setSelected(req)}
                                  className="inline-flex items-center gap-1 h-7 px-2 rounded border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold cursor-pointer"
                                >
                                  <Eye className="w-3 h-3" />
                                  <span>View reply</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Details & Timeline Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-[#0b192c] text-white flex items-center justify-between">
              <div>
                <div className="font-mono font-bold text-sm">{selected.requestNumber}</div>
                <div className="text-[11px] text-slate-300">
                  {requestCellLabel(requestCellTypeOf(selected))} · {cyberStatusLabel(selected.status, requestCellTypeOf(selected))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs max-h-[70vh] overflow-y-auto">
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500">Subject</div>
                <div className="font-semibold text-slate-800 mt-0.5">
                  {selected.subject || selected.proformaType || "—"}
                </div>
              </div>
              {selected.replyNote && (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-emerald-800">
                    Reply ({selected.repliedBy || "SP / Cell"})
                  </div>
                  <p className="text-emerald-950 whitespace-pre-wrap">{selected.replyNote}</p>
                </div>
              )}
              {(selected.replyDocuments?.length || 0) > 0 && (
                <div className="space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Reply Files</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selected.replyDocuments?.map((f) => (
                      <a
                        key={f.id}
                        href={f.dataUrl}
                        download={f.fileName}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] text-blue-700"
                      >
                        <Paperclip className="w-3 h-3" />
                        {f.fileName}
                      </a>
                    ))}
                  </div>
                </div>
              )}
              {(selected.timeline?.length || 0) > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <div className="text-[10px] font-bold uppercase text-slate-500">Timeline</div>
                  {selected.timeline?.map((entry, idx) => (
                    <div key={entry.id || idx} className="text-[11px] flex justify-between gap-2 text-slate-700">
                      <span>
                        <strong>{entry.title}</strong> — {entry.description}
                      </span>
                      <span className="text-slate-400 font-mono shrink-0">
                        {entry.date ? String(entry.date).slice(0, 10) : ""}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 flex justify-end">
                <Link
                  href={`/cyber-requests?firId=${encodeURIComponent(fir.id)}`}
                  className="text-[11px] font-bold text-[#203c88] hover:underline"
                >
                  Open in IT/Cyber Cell Requests →
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Quick Reply Modal (SP / Cyber Cell -> Direct IO) */}
      {replyTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReplyTarget(null)}
        >
          <div
            className="bg-white rounded-xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 bg-[#0b192c] text-white flex items-center justify-between">
              <div className="font-bold text-sm">Reply to {replyTarget.requestNumber}</div>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-600">
                Reply seedha requesting IO (<strong>{replyTarget.requestedBy || "IO"}</strong>) ko jaayegi.
              </p>
              <div>
                <span className="mb-1 block font-bold text-slate-700">
                  Files upload karein <span className="text-red-600">*</span>
                  <span className="ml-1.5 font-normal text-[11px] text-slate-500">(Min 1 file · Max 50 MB · Any format)</span>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
                  <Paperclip className="h-3.5 w-3.5" /> Upload
                  <input
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => void handleReplyFiles(e.target.files)}
                  />
                </label>
                {replyFiles.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {replyFiles.map((f) => (
                      <span
                        key={f.id}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                      >
                        <Paperclip className="h-3 w-3" /> {f.fileName}
                        <button
                          type="button"
                          onClick={() => setReplyFiles((prev) => prev.filter((x) => x.id !== f.id))}
                          className="text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="h-8 px-3 rounded-lg border border-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!replyFiles.length || busyId === replyTarget.id}
                  onClick={() =>
                    void runAction(replyTarget.id, {
                      action: "reply",
                      replyDocuments: replyFiles,
                    })
                  }
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  Send Reply to IO
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
