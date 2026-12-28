"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Info,
  MapPin,
  Scale,
  User,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { persistentFirService as firService } from "@/services/persistentFirService";
import { formatZeroFirStatusBadge, zeroFirStatusForStation } from "@/lib/zeroFir";
import type { FIRItem } from "@/types";
import { Button } from "@/components/ui/button";

type ProfileTab = "overview" | "documents" | "timeline";

export default function ZeroFirProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { currentUser } = useAuth();
  const id = decodeURIComponent(String(params?.id || ""));

  const [fir, setFir] = useState<FIRItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<ProfileTab>("overview");

  // Transfer modal state
  const [showTransfer, setShowTransfer] = useState(false);
  const [transferType, setTransferType] = useState<"INTRA_STATE" | "OUT_OF_STATE">("INTRA_STATE");
  const [targetState, setTargetState] = useState("Haryana");
  const [targetDistrict, setTargetDistrict] = useState("");
  const [targetPs, setTargetPs] = useState("");
  const [targetAddress, setTargetAddress] = useState("");
  const [transferRemarks, setTransferRemarks] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState("");
  const [stateStations, setStateStations] = useState<{
    districts: string[];
    byDistrict: Record<string, string[]>;
  }>({ districts: [], byDistrict: {} });

  const loadRecord = async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/fir/records/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        const record = (data?.record || data?.fir || data) as FIRItem;
        if (record?.id) {
          setFir(record);
          return;
        }
      }
      const fallback = firService.getFirById(id) || null;
      if (fallback) {
        setFir(fallback);
      } else {
        setError("Zero FIR record not found or access denied.");
      }
    } catch {
      const fallback = firService.getFirById(id) || null;
      if (fallback) setFir(fallback);
      else setError("Could not load Zero FIR profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecord();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!showTransfer) return;
    fetch("/api/fir/zero/stations")
      .then((res) => (res.ok ? res.json() : { districts: [], byDistrict: {} }))
      .then((data) => {
        setStateStations({
          districts: Array.isArray(data?.districts) ? data.districts : [],
          byDistrict: data?.byDistrict && typeof data.byDistrict === "object" ? data.byDistrict : {},
        });
      })
      .catch(() => {});
  }, [showTransfer]);

  const status = useMemo(() => {
    if (!fir) return "PENDING" as const;
    return zeroFirStatusForStation(fir, currentUser?.stationName, currentUser?.district);
  }, [fir, currentUser?.stationName, currentUser?.district]);

  const badge = formatZeroFirStatusBadge(status);

  const documents = useMemo(() => {
    if (!fir) return [];
    const docs = Array.isArray(fir.documents) ? fir.documents : [];
    const reps = Array.isArray(fir.reports) ? fir.reports : [];
    return [
      ...docs.map((d) => ({
        id: d.id,
        name: d.fileName || "Document",
        category: d.category || "Document",
        date: d.uploadedAt || "",
        by: d.uploadedBy || "",
        url: d.dataUrl || d.fileUrl || "",
      })),
      ...reps.map((r) => ({
        id: r.id,
        name: r.title || r.fileName || "Report",
        category: r.reportType || "Report",
        date: r.createdAt || "",
        by: r.officerName || "",
        url: r.dataUrl || r.fileUrl || "",
      })),
    ];
  }, [fir]);

  const timelineEvents = useMemo(() => {
    if (!fir) return [];
    const tl = Array.isArray(fir.timeline) ? fir.timeline : [];
    const aud = Array.isArray(fir.auditTrail) ? fir.auditTrail : [];
    const combined = [
      ...tl.map((t) => ({
        id: `tl_${t.id}`,
        title: t.title || t.stage || "Update",
        description: t.description || "",
        by: t.actor || "",
        timestamp: t.date || "",
      })),
      ...aud.map((a) => ({
        id: `aud_${a.id}`,
        title: (a.action || "Audit Event").replace(/_/g, " "),
        description: a.details || "",
        by: a.officerName || "",
        timestamp: a.timestamp || "",
      })),
    ];
    return combined.sort((a, b) => Date.parse(b.timestamp || "") - Date.parse(a.timestamp || ""));
  }, [fir]);

  const submitTransfer = async () => {
    if (!fir || !targetPs.trim()) {
      setTransferError("Please select or enter the target Police Station.");
      return;
    }
    setTransferring(true);
    setTransferError("");
    try {
      const res = await fetch("/api/fir/zero/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          firId: fir.id,
          transferType,
          targetState: transferType === "OUT_OF_STATE" ? targetState.trim() || "Other State" : "Haryana",
          targetDistrict: targetDistrict.trim() || undefined,
          targetPs: targetPs.trim(),
          targetAddress: targetAddress.trim() || undefined,
          remarks: transferRemarks.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTransferError(data?.error || "Transfer failed.");
        return;
      }
      setShowTransfer(false);
      await loadRecord();
    } catch {
      setTransferError("Network error while transferring Zero FIR.");
    } finally {
      setTransferring(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 text-center text-sm text-slate-500">
        Loading Zero FIR profile...
      </div>
    );
  }

  if (error || !fir) {
    return (
      <div className="p-6 space-y-4">
        <Link href="/fir/zero" className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Zero FIR Register
        </Link>
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700">
          {error || "Zero FIR not found."}
        </div>
      </div>
    );
  }

  const targetDestination = [
    fir.zeroFirTargetPs || fir.actionTakenData?.transferredPs,
    fir.zeroFirTargetDistrict || fir.actionTakenData?.transferredDistrict,
    fir.zeroFirTransferType === "OUT_OF_STATE" ? fir.zeroFirTargetState : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="space-y-3 w-full">
      {/* Profile Header */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <Link
            href="/fir/zero"
            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
          <h1 className="text-base sm:text-lg font-black font-mono text-purple-900">
            {fir.firNumber}
          </h1>
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${badge.badgeClass}`}>
            {badge.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {status === "PENDING" && (
            <Button
              type="button"
              size="sm"
              onClick={() => setShowTransfer(true)}
              className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Transfer
            </Button>
          )}
          {status === "RECEIVED" && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => router.push(`/fir/register?fromZeroFir=${encodeURIComponent(fir.id)}`)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold gap-1.5 cursor-pointer"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Register as Regular FIR
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowTransfer(true)}
                className="text-xs font-semibold gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Transfer
              </Button>
            </>
          )}
          {status === "CONVERTED_TO_REGULAR" && fir.convertedRegularFirNumber && (
            <Link href="/fir">
              <Button type="button" size="sm" variant="outline" className="text-xs font-bold text-emerald-700 border-emerald-300 gap-1.5 cursor-pointer">
                <Scale className="w-3.5 h-3.5" />
                {fir.convertedRegularFirNumber}
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Strictly 3 Tabs: Overview & Facts | Documents | Timeline */}
      <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs w-fit">
        {(
          [
            { key: "overview", label: "Overview & Facts", icon: Info },
            { key: "documents", label: `Documents (${documents.length})`, icon: FileText },
            { key: "timeline", label: `Timeline (${timelineEvents.length})`, icon: Clock },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                active
                  ? "bg-[#0b192c] text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Overview & Facts */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <User className="w-3.5 h-3.5 text-blue-600" />
              Case Overview
            </h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Complainant</dt>
                <dd className="font-semibold text-slate-900">{fir.complainantName || "—"}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Mobile</dt>
                <dd className="font-semibold text-slate-900">{fir.complainantMobile || "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[10px] font-bold uppercase text-slate-400">Acts &amp; Sections</dt>
                <dd className="font-semibold text-slate-900">{fir.actsAndSections || "—"}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Registration Date</dt>
                <dd className="font-semibold text-slate-900">{fir.firDate || "—"} {fir.firTime || ""}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Incident Date</dt>
                <dd className="font-semibold text-slate-900">{fir.incidentDateFrom || "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3" /> Place of Occurrence
                </dt>
                <dd className="font-semibold text-slate-900">{fir.incidentPlace || "—"}</dd>
              </div>
              {targetDestination && (
                <div className="col-span-2 bg-blue-50/70 border border-blue-200 rounded-lg p-2.5">
                  <dt className="text-[10px] font-bold uppercase text-blue-700">Transferred To</dt>
                  <dd className="font-bold text-blue-950">
                    {targetDestination}
                    {fir.zeroFirTransferType === "OUT_OF_STATE" ? " (Out of State)" : ""}
                  </dd>
                  {fir.zeroFirTargetAddress && (
                    <dd className="text-[11px] text-slate-600 mt-0.5">{fir.zeroFirTargetAddress}</dd>
                  )}
                  {fir.zeroFirTransferRemarks && (
                    <dd className="text-[11px] text-slate-600 mt-0.5">Remarks: {fir.zeroFirTransferRemarks}</dd>
                  )}
                </div>
              )}
            </dl>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5 border-b border-slate-100 pb-2">
              <FileText className="w-3.5 h-3.5 text-purple-600" />
              Brief Facts &amp; FIR Content
            </h2>
            {fir.briefFacts && (
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">Brief Facts</div>
                <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3">
                  {fir.briefFacts}
                </p>
              </div>
            )}
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400 mb-1">FIR Content / Incident Details</div>
              <p className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3 min-h-[120px]">
                {fir.firContentText || fir.incidentDetails || "No narrative recorded."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Documents */}
      {activeTab === "documents" && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2">
            Attached Documents &amp; Reports
          </h2>
          {documents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No documents attached to this Zero FIR yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {documents.map((doc) => (
                <div key={doc.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{doc.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {doc.category}
                      {doc.by ? ` · ${doc.by}` : ""}
                      {doc.date ? ` · ${doc.date.slice(0, 10)}` : ""}
                    </div>
                  </div>
                  {doc.url ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <ExternalLink className="w-3 h-3" />
                        View
                      </a>
                      <a
                        href={doc.url}
                        download={doc.name}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                      >
                        <Download className="w-3 h-3" />
                        Download
                      </a>
                    </div>
                  ) : (
                    <span className="text-[10px] text-slate-400">No file link</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Timeline */}
      {activeTab === "timeline" && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-800 border-b border-slate-100 pb-2">
            Case Timeline &amp; Audit History
          </h2>
          {timelineEvents.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No timeline events recorded yet.
            </div>
          ) : (
            <ol className="relative border-l border-slate-200 ml-2 space-y-4">
              {timelineEvents.map((ev) => (
                <li key={ev.id} className="ml-4">
                  <span className="absolute -left-1.5 mt-1 w-3 h-3 rounded-full bg-purple-600 ring-4 ring-white" />
                  <div className="text-xs font-bold text-slate-900">{ev.title}</div>
                  {ev.description && (
                    <p className="text-xs text-slate-600 mt-0.5">{ev.description}</p>
                  )}
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {ev.by ? `${ev.by} · ` : ""}
                    {ev.timestamp ? new Date(ev.timestamp).toLocaleString("en-IN") : "—"}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Transfer Modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 bg-[#0b192c] text-white">
              <div>
                <h2 className="text-sm font-bold">Transfer Zero FIR</h2>
                <p className="text-[11px] text-slate-300 font-mono">{fir.firNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="flex items-center gap-4 font-semibold text-slate-700">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={transferType === "INTRA_STATE"}
                    onChange={() => {
                      setTransferType("INTRA_STATE");
                      setTargetState("Haryana");
                      setTargetPs("");
                    }}
                  />
                  Within State (Haryana)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={transferType === "OUT_OF_STATE"}
                    onChange={() => {
                      setTransferType("OUT_OF_STATE");
                      setTargetState("");
                      setTargetDistrict("");
                      setTargetPs("");
                    }}
                  />
                  Out of State
                </label>
              </div>
              {transferType === "INTRA_STATE" ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">District *</label>
                    <select
                      value={targetDistrict}
                      onChange={(e) => {
                        setTargetDistrict(e.target.value);
                        setTargetPs("");
                      }}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="">Select District</option>
                      {stateStations.districts.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Police Station *</label>
                    <select
                      value={targetPs}
                      onChange={(e) => setTargetPs(e.target.value)}
                      disabled={!targetDistrict}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs disabled:opacity-60"
                    >
                      <option value="">Select Police Station</option>
                      {(stateStations.byDistrict[targetDistrict] || []).map((ps) => (
                        <option key={ps} value={ps}>{ps}</option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">State *</label>
                      <input
                        type="text"
                        value={targetState}
                        onChange={(e) => setTargetState(e.target.value)}
                        placeholder="e.g. Delhi / Rajasthan"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">District</label>
                      <input
                        type="text"
                        value={targetDistrict}
                        onChange={(e) => setTargetDistrict(e.target.value)}
                        placeholder="Target District"
                        className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">Police Station *</label>
                    <input
                      type="text"
                      value={targetPs}
                      onChange={(e) => setTargetPs(e.target.value)}
                      placeholder="Target Police Station Name"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">PS Address / Details</label>
                    <textarea
                      rows={2}
                      value={targetAddress}
                      onChange={(e) => setTargetAddress(e.target.value)}
                      placeholder="Full address, memo number, or forwarding details..."
                      className="w-full p-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Remarks (Optional)</label>
                <input
                  type="text"
                  value={transferRemarks}
                  onChange={(e) => setTransferRemarks(e.target.value)}
                  placeholder="Optional reason or forwarding note..."
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              {transferError && <p className="text-xs font-semibold text-red-600">{transferError}</p>}
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setShowTransfer(false)} className="cursor-pointer">
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={transferring}
                onClick={() => void submitTransfer()}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold cursor-pointer"
              >
                {transferring ? "Transferring..." : "Confirm Transfer"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
