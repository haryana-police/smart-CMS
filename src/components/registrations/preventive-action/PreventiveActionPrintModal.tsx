"use client";

import React, { useRef } from "react";
import { X, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { printA4Element } from "@/utils/printElement";
import {
  formatAddressCompact,
  formatPersonFullName,
  type PreventiveActionRecord,
} from "@/types/preventiveAction";

interface PreventiveActionPrintModalProps {
  record: PreventiveActionRecord | null;
  onClose: () => void;
}

function formatDDMMYYYY(iso?: string): string {
  if (!iso) return "-";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function PreventiveActionPrintModal({
  record,
  onClose,
}: PreventiveActionPrintModalProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useEscapeKey(Boolean(record), onClose);

  if (!record) return null;

  const handlePrint = () => {
    if (sheetRef.current) {
      printA4Element(
        sheetRef.current,
        `Kalandara_${(record.regNumber || "Draft").replace("/", "_")}`
      );
    }
  };

  const actsText =
    record.actsAndSections.length > 0
      ? record.actsAndSections.map((a) => `${a.actName} — Sec ${a.section}`).join("; ")
      : "-";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-[1px] p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Toolbar */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-[#0b1f3a] text-white shrink-0">
          <div>
            <h2 className="text-sm font-semibold">
              Kalandara / Preventive Action — Print Preview
            </h2>
            <p className="text-xs text-slate-300">
              Reg. No.: {record.regNumber || "DRAFT"} • {record.policeStation}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={handlePrint}
              className="bg-blue-600 hover:bg-blue-700 text-white h-8 gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" /> Print A4
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
              aria-label="Close print preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable A4 Preview */}
        <div className="flex-1 overflow-y-auto bg-slate-100 p-6">
          <div
            ref={sheetRef}
            className="bg-white mx-auto w-full max-w-[210mm] p-8 shadow-sm border border-slate-200 text-slate-900 text-[13px] leading-relaxed"
          >
            {/* Header */}
            <div className="text-center border-b-2 border-slate-900 pb-3 mb-5">
              <div className="text-xs font-bold tracking-[0.18em] uppercase text-slate-600">
                Haryana Police • {record.state || "Haryana"}
              </div>
              <h1 className="text-lg font-bold uppercase tracking-wide mt-1">
                Preventive Action / Istagasa / Kalandara
              </h1>
              <div className="text-xs font-semibold text-slate-700 mt-1">
                Police Station: {record.policeStation} &nbsp;|&nbsp; District: {record.district}
              </div>
            </div>

            {/* Key Reference Table */}
            <table className="w-full border border-slate-800 border-collapse mb-5 text-xs">
              <tbody>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5 w-1/4">
                    Registration No. / Year
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5 font-bold w-1/4">
                    {record.regNumber || "DRAFT"}
                  </td>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5 w-1/4">
                    Date & Time of Reporting
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5 w-1/4">
                    {formatDDMMYYYY(record.reportingDate)}{" "}
                    {record.reportingTime ? `at ${record.reportingTime} hrs` : ""}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    GD / SD / DD No.
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5">
                    {record.gdNumber || "-"}
                  </td>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    GD Date & Time
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5">
                    {formatDDMMYYYY(record.gdDate)}{" "}
                    {record.gdTime ? `at ${record.gdTime} hrs` : ""}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    Date & Time of Incident
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5">
                    {formatDDMMYYYY(record.incidentDate)}{" "}
                    {record.incidentTime ? `at ${record.incidentTime} hrs` : ""}
                  </td>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    Source of Information
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5">
                    {record.sourceOfInformation || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    Place of Incident
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5" colSpan={3}>
                    {record.placeOfIncident || "-"}
                  </td>
                </tr>
                <tr>
                  <td className="border border-slate-400 bg-slate-50 font-semibold px-3 py-1.5">
                    Acts & Sections
                  </td>
                  <td className="border border-slate-400 px-3 py-1.5 font-semibold" colSpan={3}>
                    {actsText}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Court / Magistrate line */}
            {(record.courtName || record.executiveMagistrateName || record.orderNo) && (
              <div className="mb-4 text-xs">
                <p className="font-bold">To,</p>
                <p>
                  {record.executiveMagistrateName
                    ? `${record.executiveMagistrateName}, `
                    : ""}
                  {record.courtName || "The Learned Executive Magistrate / SDM"},{" "}
                  {record.district}.
                </p>
                {(record.orderNo || record.orderDate) && (
                  <p className="mt-0.5 text-slate-700">
                    Order No.: <b>{record.orderNo || "-"}</b> &nbsp;|&nbsp; Order Date:{" "}
                    <b>{formatDDMMYYYY(record.orderDate)}</b> &nbsp;|&nbsp; Judicial Custody:{" "}
                    <b>{record.sendForJudicialCustody || "No / Not Specified"}</b>
                  </p>
                )}
              </div>
            )}

            {/* Petitioner (if Yes) */}
            {record.hasPetitioner && record.petitioner && (
              <div className="mb-4">
                <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                  Petitioner Details
                </h3>
                <p className="text-xs">
                  <b>{formatPersonFullName(record.petitioner) || "-"}</b>
                  {record.petitioner.mobileNo ? ` • Mobile: ${record.petitioner.mobileNo}` : ""}
                  {formatAddressCompact(record.petitioner.presentAddress)
                    ? ` • Address: ${formatAddressCompact(record.petitioner.presentAddress)}`
                    : ""}
                </p>
              </div>
            )}

            {/* Accused Details */}
            <div className="mb-4">
              <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                Accused / Respondent Details ({record.accusedList.length})
              </h3>
              <table className="w-full border border-slate-400 border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="border border-slate-400 px-2 py-1 text-left w-10">S.No.</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Name & Parentage</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Address</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Mobile / Arrest Note</th>
                  </tr>
                </thead>
                <tbody>
                  {record.accusedList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="border border-slate-400 px-2 py-2 text-center text-slate-500">
                        No accused added.
                      </td>
                    </tr>
                  ) : (
                    record.accusedList.map((a, i) => (
                      <tr key={a.id}>
                        <td className="border border-slate-400 px-2 py-1">{i + 1}</td>
                        <td className="border border-slate-400 px-2 py-1">
                          <b>{formatPersonFullName(a)}</b>
                          {a.relativeName
                            ? ` (${a.relationType || "Rel"}: ${a.relativeName})`
                            : ""}
                          {a.ageYears || a.ageMonths
                            ? ` • Age: ${a.ageYears || "0"} yrs${a.ageMonths ? ` ${a.ageMonths} mo` : ""}`
                            : ""}
                        </td>
                        <td className="border border-slate-400 px-2 py-1">
                          {formatAddressCompact(a.presentAddress) || "-"}
                        </td>
                        <td className="border border-slate-400 px-2 py-1">
                          {a.mobileNo || "-"}
                          {a.arrestDetail ? ` / ${a.arrestDetail}` : ""}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Incident Narrative */}
            <div className="mb-4">
              <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                Details of Incident (Kalandara Facts)
              </h3>
              <p className="text-xs whitespace-pre-wrap min-h-[70px] border border-slate-200 rounded p-2.5">
                {record.detailsOfIncident || "-"}
              </p>
            </div>

            {/* Action Taken & Follow-up */}
            <div className="grid grid-cols-1 gap-3 mb-4 text-xs">
              {record.actionTaken && (
                <div>
                  <h4 className="font-bold uppercase text-slate-700 mb-0.5">Action Taken</h4>
                  <p className="whitespace-pre-wrap">{record.actionTaken}</p>
                </div>
              )}
              {record.followUpDevelopments && (
                <div>
                  <h4 className="font-bold uppercase text-slate-700 mb-0.5">
                    Follow-up Developments (u/s 137–143 BNSS / u/s 118–124 CrPC)
                  </h4>
                  <p className="whitespace-pre-wrap">{record.followUpDevelopments}</p>
                </div>
              )}
              {record.remarks && (
                <div>
                  <h4 className="font-bold uppercase text-slate-700 mb-0.5">Remarks</h4>
                  <p className="whitespace-pre-wrap">{record.remarks}</p>
                </div>
              )}
            </div>

            {/* Witnesses */}
            {record.witnessList.length > 0 && (
              <div className="mb-4">
                <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                  Witness Details ({record.witnessList.length})
                </h3>
                <ul className="list-decimal pl-5 text-xs space-y-0.5">
                  {record.witnessList.map((w) => (
                    <li key={w.id}>
                      <b>{formatPersonFullName(w)}</b>
                      {w.relativeName ? ` (${w.relationType || "Rel"}: ${w.relativeName})` : ""}
                      {w.mobileNo1 ? ` • Mob: ${w.mobileNo1}` : ""}
                      {formatAddressCompact(w.presentAddress)
                        ? ` • ${formatAddressCompact(w.presentAddress)}`
                        : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Surety Details */}
            <div className="mb-4">
              <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                Surety Details — {record.suretyAvailable ? "Available" : "Not Available"}
              </h3>
              {record.suretyAvailable && record.suretyList.length > 0 ? (
                <table className="w-full border border-slate-400 border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50">
                      <th className="border border-slate-400 px-2 py-1 text-left w-10">S.No.</th>
                      <th className="border border-slate-400 px-2 py-1 text-left">Surety Name</th>
                      <th className="border border-slate-400 px-2 py-1 text-left">Address</th>
                      <th className="border border-slate-400 px-2 py-1 text-left">ID Details</th>
                      <th className="border border-slate-400 px-2 py-1 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {record.suretyList.map((s, i) => (
                      <tr key={s.id}>
                        <td className="border border-slate-400 px-2 py-1">{i + 1}</td>
                        <td className="border border-slate-400 px-2 py-1">
                          <b>{formatPersonFullName(s)}</b>
                          <div className="text-slate-600">
                            {s.relationType}: {s.relativeName}
                          </div>
                        </td>
                        <td className="border border-slate-400 px-2 py-1">
                          {formatAddressCompact(s.presentAddress) || "-"}
                        </td>
                        <td className="border border-slate-400 px-2 py-1">
                          {s.idDocuments.length > 0
                            ? s.idDocuments.map((d) => `${d.idType}: ${d.idNumber}`).join(", ")
                            : "-"}
                        </td>
                        <td className="border border-slate-400 px-2 py-1 text-right font-semibold">
                          ₹{Number(s.suretyAmount || 0).toLocaleString("en-IN")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-xs text-slate-600">No surety furnished / Not Available.</p>
              )}
            </div>

            {/* Attached Documents List */}
            {record.attachments.length > 0 && (
              <div className="mb-6">
                <h3 className="text-xs font-bold uppercase tracking-wider bg-slate-100 px-2.5 py-1 border-l-4 border-slate-800 mb-1.5">
                  Attached Documents ({record.attachments.length})
                </h3>
                <ul className="list-disc pl-5 text-xs space-y-0.5">
                  {record.attachments.map((att) => (
                    <li key={att.id}>
                      <b>{att.fileName}</b> ({att.fileType} — {att.fileSubType})
                      {att.fileDescription ? ` — ${att.fileDescription}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Signature Block */}
            <div className="grid grid-cols-2 gap-8 mt-12 pt-4 text-xs">
              <div>
                <div className="font-semibold">Date: {formatDDMMYYYY(record.reportingDate)}</div>
                <div className="text-slate-600 mt-0.5">Place: {record.policeStation}</div>
              </div>
              <div className="text-right">
                <div className="h-10" />
                <div className="font-bold border-t border-slate-700 inline-block pt-1 px-6">
                  {record.createdByOfficerName || "Investigating Officer / SHO"}
                </div>
                <div className="text-slate-600">
                  {record.createdByRank || "SHO"} • {record.policeStation}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
