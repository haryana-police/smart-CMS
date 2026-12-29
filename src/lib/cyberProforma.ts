// Cyber Cell requisition proformas. Two of them used to live in the FIR templates
// page (CDR & Digital Evidence, NATGRID); they are issued from the Cyber Cell
// Requests module now, so the form and the printed document live here.
import { escapeHtml } from "@/lib/utils";

export interface CyberProformaOption {
  id: "CDR" | "NATGRID" | "OTHER";
  label: string;
  short: string;
  description: string;
}

export const CYBER_PROFORMA_OPTIONS: CyberProformaOption[] = [
  {
    id: "CDR",
    label: "CDR & Digital Evidence Requisition (Panipat Format)",
    short: "CDR & Digital Evidence",
    description: "Call Detail Records, CAF, IMEI and digital evidence from the telecom service provider.",
  },
  {
    id: "NATGRID",
    label: "NATGRID Intelligence Requisition Proforma (Multi-Agency)",
    short: "NATGRID Requisition",
    description: "Multi-agency intelligence (banks, telecom, immigration, VAHAN) through NATGRID.",
  },
];

export const cyberProformaLabel = (type: string) =>
  CYBER_PROFORMA_OPTIONS.find((option) => option.id === type)?.label || "Requisition";

export interface CyberProformaInput {
  requestNumber: string;
  proformaType: string;
  subject: string;
  purpose?: string;
  requiredBy?: string;
  firNumber?: string;
  complaintNumber?: string;
  policeStation: string;
  district: string;
  sections?: string;
  complainantName?: string;
  ioName?: string;
  stationName?: string;
  issuedAt: string;
  documents: string[];
  dispatchNo?: string;
  toAuthority?: string;
  noticeeName?: string;
  noticeeFather?: string;
  noticeeAge?: string;
  noticeeAddress?: string;
  incidentDate?: string;
  allegations?: string;
  documentsRequired?: string;
  officerName?: string;
  officerRank?: string;
  officerPno?: string;
  officerPhone?: string;
  shoName?: string;
  shoRank?: string;
  shoPhone?: string;
  natgridReason?: string;
  natgridDepartments?: string;
  natgridInfoRequired?: string;
  natgridOtherInfo?: string;
  targetNumbers?: string;
  targetPeriod?: string;
}

const CDR_DOCUMENTS = [
  "Certified copy of FIR / complaint and endorsement of the Investigating Officer",
  "CDR (Call Detail Records) with cell ID / tower location for the requested numbers",
  "IPDR (IP Detail Record) for the requested IP addresses / sessions",
  "CAF (Customer Application Form) and subscriber details",
  "IMEI / IMSI mapping and device details",
  "Non-VIP / TSP certificate as applicable",
];

const NATGRID_DOCUMENTS = [
  "Certified copy of FIR and Investigating Officer's requisition",
  "Subscriber identity, address and KYC details from the service provider",
  "Bank account / transaction and financial intelligence input",
  "Immigration / travel history input (if any)",
  "VAHAN / vehicle registration and ownership details",
  "Multi-agency intelligence report compiled by the cyber cell",
];

export function buildCyberProformaHtml(input: CyberProformaInput): string {
  const heading =
    input.proformaType === "NATGRID"
      ? "NATGRID PROFORMA"
      : input.proformaType === "CDR"
        ? "PROFORMA FOR CALL DETAIL RECORDS (CDR & IMEI)"
        : "CYBER CELL REQUISITION";
  const documents = input.proformaType === "NATGRID" ? NATGRID_DOCUMENTS : input.proformaType === "CDR" ? CDR_DOCUMENTS : ["Requisition as detailed below"];
  const caseRef = input.firNumber
    ? `FIR No. ${escapeHtml(input.firNumber)}`
    : input.complaintNumber
      ? `Complaint No. ${escapeHtml(input.complaintNumber)}`
      : "";
  const documentRows = documents
    .map((line, index) => `<tr><td class="num">${index + 1}</td><td>${escapeHtml(line)}</td></tr>`)
    .join("");

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" />
<title>${escapeHtml(heading)} - ${escapeHtml(input.requestNumber)}</title>
<style>
  body{font-family:"Segoe UI",Arial,sans-serif;color:#0f172a;margin:32px;line-height:1.5}
  .head{text-align:center;border-bottom:2px solid #1e3a8a;padding-bottom:10px}
  .head h1{margin:0;font-size:17px;letter-spacing:.5px}
  .head h2{margin:4px 0 0;font-size:14px;color:#1e3a8a}
  .memo{display:flex;justify-content:space-between;font-size:12px;margin:14px 0 6px}
  table{width:100%;border-collapse:collapse;font-size:12px;margin-top:10px}
  th,td{border:1px solid #94a3b8;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#f1f5f9}
  td.num{width:34px;text-align:center}
  .label{width:30%;background:#f8fafc;font-weight:600}
  .sign{display:flex;justify-content:space-between;margin-top:42px;font-size:12px}
  .sign div{text-align:center;width:45%}
  .sign .line{margin-top:34px;border-top:1px solid #0f172a;padding-top:4px}
  footer{margin-top:28px;font-size:10px;color:#64748b;text-align:center}
</style></head>
<body>
  <div class="head">
    <h1>HARYANA POLICE &nbsp;|&nbsp; हरियाणा पुलिस</h1>
    <h2>${escapeHtml(heading)}</h2>
    <div>${escapeHtml(input.proformaType === "NATGRID" ? "Multi-Agency Intelligence Requisition" : "Requisition under Section 94 BNSS, 2023")}</div>
  </div>
  <div class="memo"><span>Memo No.: <b>${escapeHtml(input.requestNumber)}</b></span><span>Date: ${escapeHtml(input.issuedAt)}</span></div>
  <table>
    <tr><td class="label">Case reference</td><td>${caseRef}</td></tr>
    <tr><td class="label">Police Station / District</td><td>${escapeHtml(input.policeStation)}, ${escapeHtml(input.district)}</td></tr>
    <tr><td class="label">Act &amp; Sections</td><td>${escapeHtml(input.sections || "As per FIR")}</td></tr>
    <tr><td class="label">Complainant</td><td>${escapeHtml(input.complainantName || "-")}</td></tr>
    <tr><td class="label">Investigating Officer</td><td>${escapeHtml(input.ioName || "-")}</td></tr>
    <tr><td class="label">Subject</td><td>${escapeHtml(input.subject)}</td></tr>
    <tr><td class="label">Purpose</td><td>${escapeHtml(input.purpose || "-")}</td></tr>
    <tr><td class="label">Reply required by</td><td>${escapeHtml(input.requiredBy || "-")}</td></tr>
    ${input.dispatchNo ? `<tr><td class="label">Dispatch / Memo No.</td><td>${escapeHtml(input.dispatchNo)}</td></tr>` : ""}
    ${input.toAuthority ? `<tr><td class="label">Addressed to</td><td>${escapeHtml(input.toAuthority)}</td></tr>` : ""}
    ${input.noticeeName ? `<tr><td class="label">Accused / Noticee</td><td>${escapeHtml(input.noticeeName)}${input.noticeeFather ? ` S/O ${escapeHtml(input.noticeeFather)}` : ""}${input.noticeeAge ? `, Age ${escapeHtml(input.noticeeAge)}` : ""}${input.noticeeAddress ? `, ${escapeHtml(input.noticeeAddress)}` : ""}</td></tr>` : ""}
    ${input.incidentDate ? `<tr><td class="label">Date of incident</td><td>${escapeHtml(input.incidentDate)}</td></tr>` : ""}
    ${input.allegations ? `<tr><td class="label">Brief facts</td><td>${escapeHtml(input.allegations)}</td></tr>` : ""}
    ${input.documentsRequired ? `<tr><td class="label">Records required</td><td>${escapeHtml(input.documentsRequired)}</td></tr>` : ""}
    ${input.targetNumbers ? `<tr><td class="label">Mobile / IMEI numbers</td><td>${escapeHtml(input.targetNumbers)}</td></tr>` : ""}
    ${input.targetPeriod ? `<tr><td class="label">CDR / IPDR period</td><td>${escapeHtml(input.targetPeriod)}</td></tr>` : ""}
    ${input.natgridReason ? `<tr><td class="label">Reason for requisition</td><td>${escapeHtml(input.natgridReason)}</td></tr>` : ""}
    ${input.natgridDepartments ? `<tr><td class="label">Departments</td><td>${escapeHtml(input.natgridDepartments)}</td></tr>` : ""}
    ${input.natgridInfoRequired ? `<tr><td class="label">Information required</td><td>${escapeHtml(input.natgridInfoRequired)}</td></tr>` : ""}
    ${input.natgridOtherInfo ? `<tr><td class="label">Other particulars</td><td>${escapeHtml(input.natgridOtherInfo)}</td></tr>` : ""}
    ${input.officerName ? `<tr><td class="label">Requisitioning officer</td><td>${escapeHtml(input.officerName)}${input.officerRank ? ` (${escapeHtml(input.officerRank)})` : ""}${input.officerPno ? `, No. ${escapeHtml(input.officerPno)}` : ""}</td></tr>` : ""}
    ${input.shoName ? `<tr><td class="label">SHO</td><td>${escapeHtml(input.shoName)}</td></tr>` : ""}
  </table>
  <p style="font-size:12px;margin-top:16px">You are hereby requested to provide the following records / intelligence for the above case:</p>
  <table><tr><th>S.No.</th><th>Requisition particulars</th></tr>${documentRows}</table>
  <p style="font-size:12px;margin-top:16px">The records are required in connection with the investigation of the above case and may be supplied in Excel / PDF format through the CMS Cyber Cell Requests module. Confidentiality of the information shall be maintained as per law.</p>
  <div class="sign">
    <div>
      <div class="line"><b>${escapeHtml(input.officerName || input.ioName || "Investigating Officer")}</b></div>
      <div>${escapeHtml([input.officerRank, input.officerPno ? `No. ${input.officerPno}` : ""].filter(Boolean).join(" · "))}</div>
      ${input.officerPhone ? `<div>Mob: ${escapeHtml(input.officerPhone)}</div>` : ""}
      <div>${escapeHtml(input.policeStation)}</div>
    </div>
    <div>
      <div class="line"><b>${escapeHtml(input.shoName || "Station House Officer (SHO)")}</b></div>
      <div>${escapeHtml([input.shoRank || "SHO", input.shoPhone ? `Mob: ${input.shoPhone}` : ""].filter(Boolean).join(" · "))}</div>
      <div>${escapeHtml(input.stationName || input.policeStation)}${input.district ? `, ${escapeHtml(input.district)}` : ""}</div>
    </div>
  </div>
  <footer>Generated by Haryana Police CMS &middot; Cyber Cell Requests &middot; ${escapeHtml(input.requestNumber)}</footer>
</body></html>`;
}
