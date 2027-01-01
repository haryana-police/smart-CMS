"use client";

import React, { useEffect, useMemo, useState } from "react";
import { X, Search, FileText, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { ComplaintService } from "@/services/complaintService";
import { getMainComplaintStatus, type ComplaintItem } from "@/types";
import { formatDate } from "@/lib/utils";

interface ComplaintLookupDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectComplaint: (complaint: ComplaintItem) => void;
  currentPoliceStation?: string;
}

export function ComplaintLookupDialog({
  isOpen,
  onClose,
  onSelectComplaint,
  currentPoliceStation,
}: ComplaintLookupDialogProps) {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    setSelectedId(null);
    ComplaintService.getComplaints()
      .then((list) => {
        if (cancelled) return;
        const rows = Array.isArray(list) ? list : [];
        // Exclude complaints that already have a registered FIR.
        const available = rows.filter((c) => {
          if (c.isFirRegistered || c.status === "FIR_REGISTERED" || c.workflowState === "FIR_REGISTERED") {
            return false;
          }
          if (currentPoliceStation && c.policeStation) {
            return c.policeStation.trim().toLowerCase() === currentPoliceStation.trim().toLowerCase();
          }
          return true;
        });
        setComplaints(available);
      })
      .catch((err) => {
        console.error("Failed to load complaints for lookup:", err);
        if (!cancelled) setComplaints([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, currentPoliceStation]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((c) => {
      if (fromDate || toDate) {
        if (!c.createdAt) return false;
        const d = new Date(c.createdAt);
        if (Number.isNaN(d.getTime())) return false;
        const localDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
          d.getDate()
        ).padStart(2, "0")}`;
        if (fromDate && localDate < fromDate) return false;
        if (toDate && localDate > toDate) return false;
      }
      if (!q) return true;
      const statusText = String(getMainComplaintStatus(c) || "").toLowerCase();
      return (
        (c.complaintNumber || "").toLowerCase().includes(q) ||
        (c.complainantName || "").toLowerCase().includes(q) ||
        (c.complainantMobile || "").toLowerCase().includes(q) ||
        (c.subject || c.complaintSubject || "").toLowerCase().includes(q) ||
        (c.incidentDetails || "").toLowerCase().includes(q) ||
        statusText.includes(q)
      );
    });
  }, [complaints, searchQuery, fromDate, toDate]);

  if (!isOpen) return null;

  const selectedComplaint = complaints.find((c) => c.id === selectedId) || null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in-50"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-[#203c88] text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-200" />
            <h3 className="font-bold text-sm">Complaint Register Lookup</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Date Filter Bar */}
        <div className="p-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Complaint No., name, mobile, subject, status..."
                className="w-full h-9 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 outline-none focus:border-[#203c88]"
                autoFocus
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600">From</span>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  aria-label="From date"
                  className="h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 outline-none focus:border-[#203c88] cursor-pointer"
                />
              </label>

              <label className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600">To</span>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  aria-label="To date"
                  className="h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 outline-none focus:border-[#203c88] cursor-pointer"
                />
              </label>

              {(fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                  }}
                  className="h-9 px-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors"
                  title="Clear date filter"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Results Table */}
        <div className="flex-1 overflow-auto p-3">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#203c88]" />
              <span>Loading complaints...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">
              No matching complaints found without a registered FIR.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#203c88] text-white sticky top-0">
                  <tr>
                    <th className="py-2 px-2.5 text-center w-12">SELECT</th>
                    <th className="py-2 px-2.5">COMPLAINT NO.</th>
                    <th className="py-2 px-2.5 w-24">DATE</th>
                    <th className="py-2 px-2.5">COMPLAINANT</th>
                    <th className="py-2 px-2.5">STATUS</th>
                    <th className="py-2 px-2.5">SOURCE</th>
                    <th className="py-2 px-2.5">SUBJECT / BRIEF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filtered.map((c) => {
                    const isSelected = c.id === selectedId;
                    const sourceText = (c as { sourceOfComplaint?: string }).sourceOfComplaint || c.intakeMode || c.sourceOffice || "—";
                    const brief = c.subject || c.complaintSubject || c.incidentDetails || "—";
                    return (
                      <tr
                        key={c.id}
                        onClick={() => setSelectedId(c.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <td className="py-2 px-2.5 text-center align-middle">
                          <input
                            type="radio"
                            name="complaint-lookup-select"
                            checked={isSelected}
                            onChange={() => setSelectedId(c.id)}
                            className="accent-[#203c88] cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-2.5 font-mono font-bold text-[#0b192c] whitespace-nowrap">
                          {c.complaintNumber}
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                          {c.createdAt ? formatDate(c.createdAt) : "—"}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-semibold text-slate-900">{c.complainantName}</div>
                          {c.complainantMobile && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              {c.complainantMobile}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <StatusBadge status={getMainComplaintStatus(c)} />
                        </td>
                        <td className="py-2 px-2.5 text-[11px] text-slate-700 whitespace-nowrap">
                          {sourceText}
                        </td>
                        <td className="py-2 px-2.5 text-[11px] text-slate-700 max-w-[220px] truncate" title={brief}>
                          {brief}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!selectedComplaint}
            onClick={() => {
              if (!selectedComplaint) return;
              onSelectComplaint(selectedComplaint);
              onClose();
            }}
            className="bg-[#203c88] hover:bg-[#172e70] text-white font-bold text-xs gap-1.5"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Select Complaint &amp; Autofill</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
