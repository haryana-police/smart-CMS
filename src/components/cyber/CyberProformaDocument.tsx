"use client";
import { DatePickerDDMMYYYY } from "@/components/ui/date-picker-ddmmyyyy";

import React from "react";

// Editable proforma document shown inside the Cyber Cell Requests -> Forms tab.
// It follows the layout of the investigation workspace's CDR & Digital Evidence
// and NATGRID templates so the officer fills the same paper form the station
// uses, and the filled paper is what gets saved to the case documents.

export interface CyberProformaFields {
  proformaType: string;
  policeStation: string;
  district: string;
  dispatchNo: string;
  issueDate: string;
  firNumber: string;
  complaintNumber: string;
  sections: string;
  complainantName: string;
  incidentDate: string;
  toAuthority: string;
  allegations: string;
  documentsRequired: string;
  targetNumbers: string;
  targetPeriod: string;
  noticeeName: string;
  noticeeFather: string;
  noticeeAddress: string;
  ioName: string;
  ioRank: string;
  ioPno: string;
  ioPhone?: string;
  shoName: string;
  shoRank?: string;
  shoPhone?: string;
  natgridReason: string;
  natgridDepartments: string;
  natgridInfoRequired: string;
}

type Setter = <K extends keyof CyberProformaFields>(key: K, value: string) => void;

const box = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-[12px] text-slate-900 outline-none focus:border-blue-500";
const label = "text-[11px] font-semibold text-slate-700";

function Field({ name, value, onChange, placeholder, multiline = false, className = "" }: {
  name: string; value: string; onChange: (value: string) => void; placeholder?: string; multiline?: boolean; className?: string;
}) {
  return multiline ? (
    <textarea name={name} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} rows={3} className={`${box} ${className}`} />
  ) : (
    <input name={name} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={`${box} ${className}`} />
  );
}

export function CyberProformaDocument({ fields, set, readOnly = false }: {
  fields: CyberProformaFields;
  set: Setter;
  readOnly?: boolean;
}) {
  const change = (key: keyof CyberProformaFields) => (value: string) => { if (!readOnly) set(key, value); };
  const isNatgrid = fields.proformaType === "NATGRID";

  return (
    <div className="mx-auto w-full max-w-[900px] bg-white p-4 text-slate-900 shadow-sm sm:p-6" style={{ fontFamily: "Georgia, 'Noto Serif Devanagari', serif" }}>
      <div className="grid grid-cols-3 items-start gap-3 border-b-2 border-slate-700 pb-3">
        <div className="rounded border border-slate-700 px-2 py-2 text-center text-[12px] font-bold uppercase">
          <Field name="policeStation" value={fields.policeStation} onChange={change("policeStation")} placeholder="Police Station" className="text-center font-bold" />
        </div>
        <div className="rounded border border-slate-700 px-2 py-2 text-center text-[13px] font-black uppercase leading-tight">
          {isNatgrid ? "NATGRID INTELLIGENCE REQUISITION PROFORMA" : "PROFORMA FOR CALL DETAIL RECORDS (CDR & IMEI)"}
        </div>
        <div className="rounded border border-slate-700 px-2 py-2 text-center text-[12px] font-bold uppercase">
          <Field name="district" value={fields.district} onChange={change("district")} placeholder="District" className="text-center font-bold" />
        </div>
      </div>

      <div className="mt-4 grid gap-3 text-[12px] sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <span className={label}>Memo No. -</span>
          <Field name="dispatchNo" value={fields.dispatchNo} onChange={change("dispatchNo")} placeholder="Memo / Dispatch No." />
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <span className={label}>Date -</span>
          <DatePickerDDMMYYYY allowFutureDates placeholder="DD/MM/YYYY" value={fields.issueDate} onChange={(event) => change("issueDate")(event.target.value)} className={`${box} w-40`} />
        </div>
      </div>

      <div className="mt-3 grid gap-3 text-[12px] sm:grid-cols-2">
        {fields.firNumber ? (
          <div className="flex items-center gap-2"><span className={label}>FIR No.</span><span className="font-semibold">{fields.firNumber}</span></div>
        ) : (
          <div className="flex items-center gap-2"><span className={label}>Complaint No.</span><span className="font-semibold">{fields.complaintNumber}</span></div>
        )}
        <div className="flex items-center gap-2"><span className={label}>Incident Date</span>
          <DatePickerDDMMYYYY allowFutureDates placeholder="DD/MM/YYYY" value={fields.incidentDate} onChange={(event) => change("incidentDate")(event.target.value)} className={box} />
        </div>
        <div className="flex items-center gap-2"><span className={label}>Section(s)</span>
          <Field name="sections" value={fields.sections} onChange={change("sections")} placeholder="e.g. 318(4), 316(2) BNS" />
        </div>
        <div className="flex items-center gap-2"><span className={label}>Complainant</span>
          <Field name="complainantName" value={fields.complainantName} onChange={change("complainantName")} placeholder="Complainant name" />
        </div>
      </div>

      <div className="mt-4 border border-slate-700 p-3">
        <h4 className="mb-2 text-center text-[13px] font-bold uppercase">{isNatgrid ? "Requisition Particulars" : "Call Detail Records / Digital Evidence"}</h4>
        <table className="w-full border-collapse text-[12px]">
          <tbody>
            <tr>
              <td className="w-44 border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Addressed to</td>
              <td className="border border-slate-700 px-2 py-1.5">
                <Field name="toAuthority" value={fields.toAuthority} onChange={change("toAuthority")} placeholder={isNatgrid ? "Agency / Addressed to" : "Nodal Officer, Telecom Service Provider"} />
              </td>
            </tr>
            <tr>
              <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Accused / Noticee</td>
              <td className="border border-slate-700 px-2 py-1.5 grid gap-1 sm:grid-cols-3">
                <Field name="noticeeName" value={fields.noticeeName} onChange={change("noticeeName")} placeholder="Name" />
                <Field name="noticeeFather" value={fields.noticeeFather} onChange={change("noticeeFather")} placeholder="Father's name" />
                <Field name="noticeeAddress" value={fields.noticeeAddress} onChange={change("noticeeAddress")} placeholder="Address" />
              </td>
            </tr>
            {isNatgrid ? (
              <>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Reason for requisition</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="natgridReason" value={fields.natgridReason} onChange={change("natgridReason")} placeholder="Reason" /></td>
                </tr>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Departments</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="natgridDepartments" value={fields.natgridDepartments} onChange={change("natgridDepartments")} placeholder="FIU-IND, BOI, Telecom, PAN..." /></td>
                </tr>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Information required</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="natgridInfoRequired" value={fields.natgridInfoRequired} onChange={change("natgridInfoRequired")} multiline /></td>
                </tr>
              </>
            ) : (
              <>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Mobile / IMEI numbers</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="targetNumbers" value={fields.targetNumbers} onChange={change("targetNumbers")} placeholder="Numbers separated by comma" /></td>
                </tr>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">CDR / IPDR period</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="targetPeriod" value={fields.targetPeriod} onChange={change("targetPeriod")} placeholder="e.g. 01/08/2026 to 05/12/2026" /></td>
                </tr>
                <tr>
                  <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Records required</td>
                  <td className="border border-slate-700 px-2 py-1.5"><Field name="documentsRequired" value={fields.documentsRequired} onChange={change("documentsRequired")} multiline /></td>
                </tr>
              </>
            )}
            <tr>
              <td className="border border-slate-700 bg-slate-50 px-2 py-1.5 font-semibold">Brief facts</td>
              <td className="border border-slate-700 px-2 py-1.5"><Field name="allegations" value={fields.allegations} onChange={change("allegations")} multiline /></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-6 text-[12px]">
        <div>
          <div className={label}>Investigating Officer</div>
          <div className="mt-1 grid gap-1 sm:grid-cols-[1fr_1fr]">
            <Field name="ioName" value={fields.ioName} onChange={change("ioName")} placeholder="Name" />
            <Field name="ioRank" value={fields.ioRank} onChange={change("ioRank")} placeholder="Rank" />
          </div>
          <div className="mt-1 grid gap-1 sm:grid-cols-[1fr_1fr]">
            <Field name="ioPno" value={fields.ioPno} onChange={change("ioPno")} placeholder="P.I.S. / Belt No." />
            <Field name="ioPhone" value={fields.ioPhone || ""} onChange={change("ioPhone")} placeholder="Mobile No." />
          </div>
        </div>
        <div className="rounded-md border border-slate-300 bg-slate-50/70 p-2">
          <div className={label}>SHO / Forwarded Stamp</div>
          <div className="mt-1 grid gap-1 sm:grid-cols-[1fr_1fr]">
            <Field name="shoName" value={fields.shoName} onChange={change("shoName")} placeholder="SHO Name" />
            <Field name="shoRank" value={fields.shoRank || ""} onChange={change("shoRank")} placeholder="Rank" />
          </div>
          <div className="mt-1">
            <Field name="shoPhone" value={fields.shoPhone || ""} onChange={change("shoPhone")} placeholder="SHO Mobile No." />
          </div>
          <div className="mt-1.5 border-t border-slate-300 pt-1 text-[10px] font-semibold text-slate-600 text-center">
            Station House Officer · {fields.policeStation || "Police Station"}{fields.district ? `, ${fields.district}` : ""}
          </div>
        </div>
      </div>
      <div className="mt-4 border-t border-slate-400 pt-2 text-center text-[10px] text-slate-500">
        Haryana Police · Cyber Cell Requisition · filled form saved to FIR / Complaint Documents
      </div>
    </div>
  );
}
