/**
 * Dedicated Crime SITREP PDF Generator & Printer for Haryana Police CMS
 *
 * Exact official Haryana Police A4 Crime SITREP format:
 * - Page 1: Top-left emblem, centered underlined title, report date, cutoff line,
 *   Section I heading & plain white black-bordered 17-row summary table
 * - Page 2+: Centered underlined district heading, plain-text numbered FIR entries
 *   (no dark cards), right-aligned red "Suspected Persons" label
 * - Sections II, III, IV, V (Complete/Partial/Cancellation/Untraced), VI, VII, IX, X, XI
 *   with plain white thin-bordered tables matching official headers
 * - Dynamic "Page X of Y Pages" footer on every printed & downloaded PDF page
 * - Right-aligned signature block: Incharge Control Room, SUPERINTENDENT OF POLICE, <DISTRICT>
 */

import { CrimeSitrepData } from "@/types/reports";
import { printA4Element } from "./printElement";

function esc(value: unknown): string {
  const str = value === undefined || value === null ? "" : String(value);
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safe(value: unknown, fallback = "--"): string {
  if (value === undefined || value === null) return fallback;
  const s = String(value).trim();
  return s ? esc(s) : fallback;
}

function getAuditDateLabel(data: CrimeSitrepData): string {
  if (data.auditDate && data.auditDate.trim()) return data.auditDate.trim();
  const m = String(data.cutoffTime || "").match(/(\d{2}\/\d{2}\/\d{4})/);
  if (m) return m[1];
  return data.reportDate || "--";
}

export function generateSitrepTemplateHtml(data: CrimeSitrepData): string {
  const district = (data.district || "PANIPAT").toUpperCase();
  const reportDate = data.reportDate || "--";
  const auditDate = getAuditDateLabel(data);
  const logoSrc =
    typeof window !== "undefined" ? `${window.location.origin}/haryana-police-logo.png` : "/haryana-police-logo.png";

  const thStyle =
    "border:1px solid #999;padding:4px 5px;text-align:left;font-weight:bold;font-size:10px;background:#ffffff;color:#000;vertical-align:top;";
  const tdStyle =
    "border:1px solid #999;padding:4px 5px;font-size:9.5px;color:#000;vertical-align:top;word-break:break-word;overflow-wrap:anywhere;";
  const sectionHeadingStyle =
    "font-size:15px;font-weight:bold;color:#000;text-align:center;margin:18px 0 8px 0;page-break-after:avoid;break-after:avoid;";
  const subHeadingStyle =
    "font-size:13px;font-weight:bold;color:#000;text-align:center;margin:12px 0 6px 0;page-break-after:avoid;break-after:avoid;";
  const tableStyle = "width:100%;border-collapse:collapse;margin-bottom:10px;background:#fff;";
  const rowBreakStyle = "page-break-inside:avoid;break-inside:avoid;";

  // Page 1: 17-row summary table
  const summaryRows = (data.section1HeadCounts || [])
    .map(
      (h) => `
      <tr style="${rowBreakStyle}">
        <td style="border:1px solid #000;padding:4px 8px;font-size:11px;width:70px;text-align:left;">${esc(h.srNo)}</td>
        <td style="border:1px solid #000;padding:4px 8px;font-size:11px;text-align:left;">${safe(h.head)}</td>
        <td style="border:1px solid #000;padding:4px 8px;font-size:11px;width:240px;text-align:center;">${safe(h.totalNumber)}</td>
      </tr>`
    )
    .join("");

  // Section I: Plain-text numbered FIR entries (matching official PDF Pages 2-7)
  const firEntriesHtml = (data.firEntries || []).length
    ? (data.firEntries || [])
        .map((f, idx) => {
          const isSuspect =
            Boolean(f.suspectedPersons) ||
            /unknown|suspect|अज्ञात/i.test(String(f.accused || ""));
          const propAmt = f.totalPropertyAmount && f.totalPropertyAmount !== "Nil"
            ? safe(f.totalPropertyAmount)
            : "Nil";
          return `
      <div style="margin-bottom:14px;font-size:10.5px;line-height:1.45;color:#000;page-break-inside:avoid;break-inside:avoid;">
        <div style="display:flex;align-items:flex-start;gap:14px;margin-bottom:4px;">
          <span style="font-weight:bold;min-width:18px;">${esc(f.srNo || idx + 1)}</span>
          <span style="font-weight:bold;text-decoration:underline;">P.S: ${safe(f.ps)}--${safe(f.head)}</span>
        </div>
        <div style="padding-left:32px;">
          <div style="margin-bottom:2px;"><b>FIR No:</b> ${safe(f.firNo)} , <b>Dated:</b> ${safe(f.dated)}, &nbsp;<b>U/S</b> ${safe(f.us)}</div>
          <div style="margin-bottom:2px;"><b>Complainant:</b> ${safe(f.complainant)}</div>
          <div style="margin-bottom:2px;"><b>Victim:</b> ${safe(f.victim)}</div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-bottom:2px;">
            <span><b>Accused:</b> ${safe(f.accused, "Nil")}</span>
            ${isSuspect ? `<span style="color:#dc2626;font-weight:bold;white-space:nowrap;">Suspected Persons</span>` : ""}
          </div>
          <div style="margin-bottom:2px;"><b>Complainant Mobile/Phone No.:</b> ${safe(f.complainantMobile)}</div>
          <div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:2px;">
            <span><b>Occurrence From:</b> ${safe(f.occurrenceFrom)}</span>
            <span><b>Occurrence To:</b> ${safe(f.occurrenceTo)}</span>
          </div>
          <div style="margin-bottom:2px;"><b>Total Property Amount.:</b> ${propAmt}</div>
          <div style="margin-bottom:2px;"><b>Place of occurrence:</b> ${safe(f.placeOfOccurrence)}</div>
          <div style="margin-bottom:2px;"><b>Brief facts:</b> ${safe(f.briefFacts)}</div>
          <div style="margin-bottom:2px;"><b>Reason of Delay:</b> ${safe(f.reasonOfDelay, "NA")}</div>
          <div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;">
            <span><b>I.O:</b> ${safe(f.ioNameRank)}</span>
            <span style="min-width:210px;"><b>Mobile/Phone No.</b> ${safe(f.ioMobile)}</span>
          </div>
        </div>
      </div>`;
        })
        .join("")
    : `<div style="padding:10px 32px;font-size:10.5px;color:#444;">NIL</div>`;

  // Section II: Accused arrested
  const arrestRows = (data.arrests || []).length
    ? (data.arrests || [])
        .map(
          (a) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(a.srNo)}</td>
        <td style="${tdStyle}width:70px;white-space:pre-line;">${safe(a.gdNoArrestTime)}</td>
        <td style="${tdStyle}width:75px;">${safe(a.ps)}</td>
        <td style="${tdStyle}width:105px;">${safe(a.firNoAndUs)}</td>
        <td style="${tdStyle}width:90px;">${safe(a.head)}</td>
        <td style="${tdStyle}width:68px;">${safe(a.firDate)}</td>
        <td style="${tdStyle}">${safe(a.accusedDetails)}</td>
        <td style="${tdStyle}width:95px;">${safe(a.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="8" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section III: Case Property Recovered/Seized
  const recoveryRows = (data.recoveries || []).length
    ? (data.recoveries || [])
        .map(
          (r) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(r.srNo)}</td>
        <td style="${tdStyle}width:70px;white-space:pre-line;">${safe(r.gdNoRecoveryTime)}</td>
        <td style="${tdStyle}width:75px;">${safe(r.ps)}</td>
        <td style="${tdStyle}width:105px;">${safe(r.firNoAndUs)}</td>
        <td style="${tdStyle}width:90px;">${safe(r.head)}</td>
        <td style="${tdStyle}width:68px;">${safe(r.firDate)}</td>
        <td style="${tdStyle}">${safe(r.recoveredItems)}</td>
        <td style="${tdStyle}width:95px;">${safe(r.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="8" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section IV: Modification of sections
  const modRows = (data.modifications || []).length
    ? (data.modifications || [])
        .map(
          (m) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(m.srNo)}</td>
        <td style="${tdStyle}width:68px;">${safe(m.ps)}</td>
        <td style="${tdStyle}width:42px;">${safe(m.firNo)}</td>
        <td style="${tdStyle}width:62px;">${safe(m.firDate)}</td>
        <td style="${tdStyle}">${safe(m.originalSection)}</td>
        <td style="${tdStyle}">${safe(m.sectionAdded)}</td>
        <td style="${tdStyle}">${safe(m.sectionRemoved)}</td>
        <td style="${tdStyle}width:80px;">${safe(m.head)}</td>
        <td style="${tdStyle}width:66px;">${safe(m.dateOfModification)}</td>
        <td style="${tdStyle}width:88px;">${safe(m.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="10" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section V: Disposal (4 sub-tables)
  const completeChallanRows = (data.completeChallans || []).length
    ? (data.completeChallans || [])
        .map(
          (c) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(c.srNo)}</td>
        <td style="${tdStyle}width:80px;">${safe(c.ps)}</td>
        <td style="${tdStyle}width:130px;">${safe(c.firNo)}</td>
        <td style="${tdStyle}width:66px;">${safe(c.firDate)}</td>
        <td style="${tdStyle}">${safe(c.head)}</td>
        <td style="${tdStyle}width:58px;text-align:center;">${esc(c.accusedArrested ?? 0)}</td>
        <td style="${tdStyle}width:85px;">${safe(c.type, "Fresh")}</td>
        <td style="${tdStyle}width:100px;">${safe(c.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="8" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  const partialChallanRows = (data.partialChallans || []).length
    ? (data.partialChallans || [])
        .map(
          (c) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(c.srNo)}</td>
        <td style="${tdStyle}width:70px;">${safe(c.ps)}</td>
        <td style="${tdStyle}width:110px;">${safe(c.firNo)}</td>
        <td style="${tdStyle}width:64px;">${safe(c.firDate)}</td>
        <td style="${tdStyle}width:85px;">${safe(c.head)}</td>
        <td style="${tdStyle}width:46px;text-align:center;">${esc(c.accusedArrested ?? 0)}</td>
        <td style="${tdStyle}width:72px;">${safe(c.type, "Fresh")}</td>
        <td style="${tdStyle}width:90px;">${safe(c.ioDetails)}</td>
        <td style="${tdStyle}">${safe(c.reasonOfPartialChallan)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="9" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  const cancellationRows = (data.cancellations || []).length
    ? (data.cancellations || [])
        .map(
          (c) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(c.srNo)}</td>
        <td style="${tdStyle}width:80px;">${safe(c.ps)}</td>
        <td style="${tdStyle}width:120px;">${safe(c.firNo)}</td>
        <td style="${tdStyle}width:68px;">${safe(c.firDate)}</td>
        <td style="${tdStyle}">${safe(c.head)}</td>
        <td style="${tdStyle}width:110px;">${safe(c.ioDetails)}</td>
        <td style="${tdStyle}width:105px;">${safe(c.reason)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="7" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  const untracedRows = (data.untraced || []).length
    ? (data.untraced || [])
        .map(
          (u) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(u.srNo)}</td>
        <td style="${tdStyle}width:80px;">${safe(u.ps)}</td>
        <td style="${tdStyle}width:115px;">${safe(u.firNo)}</td>
        <td style="${tdStyle}width:68px;">${safe(u.firDate)}</td>
        <td style="${tdStyle}">${safe(u.head)}</td>
        <td style="${tdStyle}width:65px;">${safe(u.byName, "No")}</td>
        <td style="${tdStyle}width:105px;">${safe(u.ioDetails)}</td>
        <td style="${tdStyle}width:80px;">${safe(u.propertyStolenOrInvolved, "0.00")}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="8" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section VI: Reopened cases
  const reopenedRows = (data.reopenedCases || []).length
    ? (data.reopenedCases || [])
        .map(
          (r) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(r.srNo)}</td>
        <td style="${tdStyle}width:68px;">${safe(r.ps)}</td>
        <td style="${tdStyle}width:95px;">${safe(r.firNo)}</td>
        <td style="${tdStyle}width:62px;">${safe(r.firDate)}</td>
        <td style="${tdStyle}width:80px;">${safe(r.head)}</td>
        <td style="${tdStyle}width:62px;">${safe(r.dateOfLastIif5)}</td>
        <td style="${tdStyle}width:56px;">${safe(r.typeOfLastIif5)}</td>
        <td style="${tdStyle}width:62px;">${safe(r.dateOfReopening)}</td>
        <td style="${tdStyle}width:72px;">${safe(r.reasonOfReopening)}</td>
        <td style="${tdStyle}width:88px;">${safe(r.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="10" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section VII: Final Reports (IIF-5) submitted in Court
  const finalReportRows = (data.finalReportSubmissions || []).length
    ? (data.finalReportSubmissions || [])
        .map(
          (fr) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(fr.srNo)}</td>
        <td style="${tdStyle}width:90px;">${safe(fr.ps)}</td>
        <td style="${tdStyle}">${safe(fr.firNo)}</td>
        <td style="${tdStyle}width:70px;">${safe(fr.firDate)}</td>
        <td style="${tdStyle}width:68px;">${safe(fr.dateOfIif5)}</td>
        <td style="${tdStyle}width:74px;">${safe(fr.dateOfSubmissionInCourt)}</td>
        <td style="${tdStyle}width:130px;">${safe(fr.nameOfCourt)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="7" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section IX: Unnatural Deaths
  const unnaturalDeathRows = (data.unnaturalDeaths || []).length
    ? (data.unnaturalDeaths || [])
        .map(
          (ud) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(ud.srNo)}</td>
        <td style="${tdStyle}width:72px;">${safe(ud.gdNoTime)}</td>
        <td style="${tdStyle}width:72px;">${safe(ud.ps)}</td>
        <td style="${tdStyle}">${safe(ud.bodyDetails)}</td>
        <td style="${tdStyle}width:76px;">${safe(ud.conditionOfDeadBody)}</td>
        <td style="${tdStyle}width:78px;">${safe(ud.detailsOfInjuries)}</td>
        <td style="${tdStyle}width:72px;">${safe(ud.postMortemExamination)}</td>
        <td style="${tdStyle}width:95px;">${safe(ud.ioDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="8" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section X: Rukka issued
  const rukkaRows = (data.rukkas || []).length
    ? (data.rukkas || [])
        .map(
          (rk) => `
      <tr style="${rowBreakStyle}">
        <td style="${tdStyle}width:28px;text-align:center;">${esc(rk.srNo)}</td>
        <td style="${tdStyle}width:80px;">${safe(rk.ps)}</td>
        <td style="${tdStyle}width:210px;">${safe(rk.patientDetails)}</td>
        <td style="${tdStyle}width:165px;">${safe(rk.rukkaIdHospital)}</td>
        <td style="${tdStyle}">${safe(rk.briefDetails)}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="5" style="${tdStyle}text-align:center;">NIL</td></tr>`;

  // Section XI: Upload summary + bold Total row
  const uploads = data.uploadSummaries || [];
  const totalReg = uploads.reduce((acc, u) => acc + (Number(u.registeredPreviousDay) || 0), 0);
  const totalUp = uploads.reduce((acc, u) => acc + (Number(u.uploadedCitizenPortal) || 0), 0);
  const totalNotUp = uploads.reduce((acc, u) => acc + (Number(u.notUploadedCitizenPortal) || 0), 0);

  const uploadRows = uploads
    .map(
      (u) => `
      <tr style="${rowBreakStyle}">
        <td style="border:1px solid #000;padding:4px 6px;font-size:9.5px;">${safe(u.ps)}</td>
        <td style="border:1px solid #000;padding:4px 6px;font-size:9.5px;">${esc(u.registeredPreviousDay)}</td>
        <td style="border:1px solid #000;padding:4px 6px;font-size:9.5px;">${esc(u.uploadedCitizenPortal)}</td>
        <td style="border:1px solid #000;padding:4px 6px;font-size:9.5px;">${esc(u.notUploadedCitizenPortal)}</td>
      </tr>`
    )
    .join("");

  return `
  <div class="sitrep-official-doc" style="font-family:Verdana,Arial,sans-serif;color:#000;background:#fff;width:100%;box-sizing:border-box;">
    <!-- PAGE 1: CRIME SUMMARY -->
    <div style="page-break-after:always;break-after:page;">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:8px;">
        <div style="width:72px;text-align:center;">
          <img src="${logoSrc}" alt="Haryana Police" style="width:46px;height:46px;object-fit:contain;margin:0 auto;" onerror="this.style.display='none'" />
          <div style="font-size:7px;font-weight:bold;color:#111;line-height:1.15;margin-top:2px;">Haryana Police</div>
        </div>
        <div style="flex:1;text-align:center;padding-right:72px;padding-top:10px;">
          <div style="font-size:17px;font-weight:bold;text-decoration:underline;line-height:1.35;">
            CRIME SITREP For SUPERINTENDENT OF POLICE, ${esc(district)}
          </div>
          <div style="font-size:14px;font-weight:bold;margin-top:10px;">${safe(reportDate)}</div>
          <div style="font-size:11px;font-weight:bold;margin-top:8px;">Up to Midnight of ${safe(auditDate)}</div>
        </div>
      </div>

      <div style="font-size:15px;font-weight:bold;text-align:center;margin:14px 0 8px 0;">
        Section I: Registration of FIR on ${safe(auditDate)}
      </div>

      <table style="width:100%;border-collapse:collapse;margin:0 auto;">
        <thead>
          <tr>
            <th style="border:1px solid #000;padding:5px 8px;font-size:10.5px;font-weight:bold;text-align:left;width:70px;">Sr. No</th>
            <th style="border:1px solid #000;padding:5px 8px;font-size:10.5px;font-weight:bold;text-align:left;">HEAD</th>
            <th style="border:1px solid #000;padding:5px 8px;font-size:10.5px;font-weight:bold;text-align:center;width:240px;">TOTAL NUMBER</th>
          </tr>
        </thead>
        <tbody>
          ${summaryRows}
        </tbody>
      </table>
    </div>

    <!-- PAGE 2+: SECTION I FIR ENTRIES -->
    <div style="page-break-after:always;break-after:page;">
      <div style="font-size:13px;font-weight:bold;text-decoration:underline;text-align:center;margin:0 0 10px 0;">
        ${esc(district)}
      </div>
      ${firEntriesHtml}
    </div>

    <!-- SECTION II: ACCUSED ARRESTED -->
    <div style="page-break-before:auto;">
      <div style="${sectionHeadingStyle}">Section II- Accused arrested on ${safe(auditDate)}</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:70px;">Gd No./ Arrest Time</th>
            <th style="${thStyle}width:75px;">PS</th>
            <th style="${thStyle}width:105px;">FIR No. and U/S</th>
            <th style="${thStyle}width:90px;">Head</th>
            <th style="${thStyle}width:68px;">FIR Date</th>
            <th style="${thStyle}">Details of Accused</th>
            <th style="${thStyle}width:95px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${arrestRows}</tbody>
      </table>
    </div>

    <!-- SECTION III: PROPERTY RECOVERED/SEIZED -->
    <div>
      <div style="${sectionHeadingStyle}">Section III- Case Property Recovered/Seized on ${safe(auditDate)}</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:70px;">Gd No./ Recovery Time</th>
            <th style="${thStyle}width:75px;">PS</th>
            <th style="${thStyle}width:105px;">FIR No. and U/S</th>
            <th style="${thStyle}width:90px;">Head</th>
            <th style="${thStyle}width:68px;">FIR Date</th>
            <th style="${thStyle}">Recovered Items</th>
            <th style="${thStyle}width:95px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${recoveryRows}</tbody>
      </table>
    </div>

    <!-- SECTION IV: MODIFICATION OF SECTIONS -->
    <div>
      <div style="${sectionHeadingStyle}">Section IV- - Modification of sections</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:68px;">PS</th>
            <th style="${thStyle}width:42px;">FIR No.</th>
            <th style="${thStyle}width:62px;">FIR Date</th>
            <th style="${thStyle}">Original Section</th>
            <th style="${thStyle}">Section Added</th>
            <th style="${thStyle}">Section Removed</th>
            <th style="${thStyle}width:80px;">Head</th>
            <th style="${thStyle}width:66px;">Date of modification in Case Diary</th>
            <th style="${thStyle}width:88px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${modRows}</tbody>
      </table>
    </div>

    <!-- SECTION V: DISPOSAL OF CASES -->
    <div>
      <div style="${sectionHeadingStyle}">Section V- Disposal of Cases on ${safe(auditDate)}</div>

      <div style="${subHeadingStyle}">Complete Challan</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:80px;">PS</th>
            <th style="${thStyle}width:130px;">FIR No.</th>
            <th style="${thStyle}width:66px;">FIR Date</th>
            <th style="${thStyle}">Head</th>
            <th style="${thStyle}width:58px;">Accused Arrested</th>
            <th style="${thStyle}width:85px;">Fresh Challan/Supplementary Challan</th>
            <th style="${thStyle}width:100px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${completeChallanRows}</tbody>
      </table>

      <div style="${subHeadingStyle}">Partial Challan</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:70px;">PS</th>
            <th style="${thStyle}width:110px;">FIR No.</th>
            <th style="${thStyle}width:64px;">FIR Date</th>
            <th style="${thStyle}width:85px;">Head</th>
            <th style="${thStyle}width:46px;">Accused Arrested</th>
            <th style="${thStyle}width:72px;">Fresh Challan/Supplementary Challan</th>
            <th style="${thStyle}width:90px;">Details of IO</th>
            <th style="${thStyle}">Reason of Partial Challan</th>
          </tr>
        </thead>
        <tbody>${partialChallanRows}</tbody>
      </table>

      <div style="${subHeadingStyle}">Cancellation</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:80px;">PS</th>
            <th style="${thStyle}width:120px;">FIR No.</th>
            <th style="${thStyle}width:68px;">FIR Date</th>
            <th style="${thStyle}">Head</th>
            <th style="${thStyle}width:110px;">Name of IO</th>
            <th style="${thStyle}width:105px;">Reason of cancellation</th>
          </tr>
        </thead>
        <tbody>${cancellationRows}</tbody>
      </table>

      <div style="${subHeadingStyle}">Untraced</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:80px;">PS</th>
            <th style="${thStyle}width:115px;">FIR No.</th>
            <th style="${thStyle}width:68px;">FIR Date</th>
            <th style="${thStyle}">Head</th>
            <th style="${thStyle}width:65px;">By Name (Yes/No)</th>
            <th style="${thStyle}width:105px;">Details of IO</th>
            <th style="${thStyle}width:80px;">Property amount stolen/Involved</th>
          </tr>
        </thead>
        <tbody>${untracedRows}</tbody>
      </table>
    </div>

    <!-- SECTION VI: REOPENED CASES -->
    <div>
      <div style="${sectionHeadingStyle}">Section VI-Cases reopened for investigation</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:68px;">PS</th>
            <th style="${thStyle}width:95px;">FIR No.</th>
            <th style="${thStyle}width:62px;">FIR Date</th>
            <th style="${thStyle}width:80px;">Head</th>
            <th style="${thStyle}width:62px;">Date of Last IIF-5</th>
            <th style="${thStyle}width:56px;">Type of last IIF-5</th>
            <th style="${thStyle}width:62px;">Date of Reopening</th>
            <th style="${thStyle}width:72px;">Reason of Reopening</th>
            <th style="${thStyle}width:88px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${reopenedRows}</tbody>
      </table>
    </div>

    <!-- SECTION VII: SUBMISSION OF FINAL REPORTS (IIF-5) -->
    <div>
      <div style="${sectionHeadingStyle}">Section VII-Submission of Final Reports(IIF-5 ) u/s 173 CrPC in Court</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:90px;">PS</th>
            <th style="${thStyle}">FIR No.</th>
            <th style="${thStyle}width:70px;">FIR Date</th>
            <th style="${thStyle}width:68px;">Date of IIF-5</th>
            <th style="${thStyle}width:74px;">Date of submission in Court</th>
            <th style="${thStyle}width:130px;">Name of Court</th>
          </tr>
        </thead>
        <tbody>${finalReportRows}</tbody>
      </table>
    </div>

    <!-- SECTION IX: UNNATURAL DEATHS -->
    <div>
      <div style="${sectionHeadingStyle}">Section IX- Unnatural Deaths on ${safe(auditDate)}</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:72px;">Gd No./Time</th>
            <th style="${thStyle}width:72px;">PS</th>
            <th style="${thStyle}">Body Details</th>
            <th style="${thStyle}width:76px;">Condition of Dead Body</th>
            <th style="${thStyle}width:78px;">Details of Injuries</th>
            <th style="${thStyle}width:72px;">Post Mortem Examination</th>
            <th style="${thStyle}width:95px;">Details of IO</th>
          </tr>
        </thead>
        <tbody>${unnaturalDeathRows}</tbody>
      </table>
    </div>

    <!-- SECTION X: RUKKA ISSUED -->
    <div>
      <div style="${sectionHeadingStyle}">Section X- Rukka issued on ${safe(auditDate)}</div>
      <table style="${tableStyle}">
        <thead>
          <tr>
            <th style="${thStyle}width:28px;">SNo.</th>
            <th style="${thStyle}width:80px;">PS</th>
            <th style="${thStyle}width:210px;">Patient Details</th>
            <th style="${thStyle}width:165px;">Rukka ID, Hospital</th>
            <th style="${thStyle}">Brief details of the incident</th>
          </tr>
        </thead>
        <tbody>${rukkaRows}</tbody>
      </table>
    </div>

    <!-- SECTION XI: FIR UPLOAD SUMMARY & SIGNATURE -->
    <div style="page-break-before:always;break-before:page;">
      <div style="font-size:13px;font-weight:bold;text-decoration:underline;text-align:center;margin:0 0 10px 0;">
        Section XI-FIR Upload Summary Report on ${safe(auditDate)}
      </div>
      <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
        <thead>
          <tr>
            <th style="border:1px solid #000;padding:4px 6px;font-size:9.5px;font-weight:bold;text-align:left;">Police Station</th>
            <th style="border:1px solid #000;padding:4px 6px;font-size:9.5px;font-weight:bold;text-align:left;">FIR Registered on Previous Day</th>
            <th style="border:1px solid #000;padding:4px 6px;font-size:9.5px;font-weight:bold;text-align:left;">FIR Uploaded in Citizen Portal on Previous Day</th>
            <th style="border:1px solid #000;padding:4px 6px;font-size:9.5px;font-weight:bold;text-align:left;">FIR NOT Uploaded in Citizen Portal on Previous Day</th>
          </tr>
        </thead>
        <tbody>
          ${uploadRows}
          <tr style="${rowBreakStyle}">
            <td style="border:1px solid #000;padding:5px 6px;font-size:11px;font-weight:bold;text-align:right;">Total</td>
            <td style="border:1px solid #000;padding:5px 6px;font-size:11px;font-weight:bold;">${totalReg}</td>
            <td style="border:1px solid #000;padding:5px 6px;font-size:11px;font-weight:bold;">${totalUp}</td>
            <td style="border:1px solid #000;padding:5px 6px;font-size:11px;font-weight:bold;">${totalNotUp}</td>
          </tr>
        </tbody>
      </table>

      <div style="display:flex;justify-content:flex-end;align-items:flex-end;gap:28px;margin-top:20px;padding-right:16px;">
        <div style="font-size:8.5px;color:#111;margin-bottom:12px;">
          Report generated on ${safe(data.generatedDateTime || new Date().toLocaleString("en-IN"))}
        </div>
        <div style="font-size:12px;font-weight:bold;line-height:1.4;color:#000;text-align:left;">
          <div>Incharge Control</div>
          <div>Room,</div>
          <div>SUPERINTENDENT</div>
          <div>OF POLICE, ${esc(district)}</div>
          <div style="margin-top:2px;font-size:11px;text-align:center;">Dated ${safe(reportDate)}</div>
        </div>
      </div>
    </div>
  </div>
  `;
}

/**
 * Opens browser print dialog using the exact official Haryana Police Crime SITREP format,
 * including automatic "Page X of Y Pages" numbering on every printed page.
 */
export function printSitrepData(data: CrimeSitrepData): void {
  if (typeof window === "undefined") return;
  const district = (data.district || "DISTRICT").toUpperCase();
  const dateStr = (data.reportDate || "DATE").replace(/\//g, "-");
  const title = `CRIME_SITREP_${district}_${dateStr}`;

  const win = window.open("", "_blank", "width=980,height=720");
  if (!win) {
    const temp = document.createElement("div");
    temp.innerHTML = generateSitrepTemplateHtml(data);
    document.body.appendChild(temp);
    printA4Element(temp, title);
    document.body.removeChild(temp);
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 10mm 14mm 10mm;
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right { content: ""; }
      @bottom-left { content: ""; }
      @bottom-right { content: ""; }
      @bottom-center {
        content: "Page " counter(page) " of " counter(pages) " Pages";
        font-family: Verdana, Arial, sans-serif;
        font-size: 9px;
        font-weight: bold;
        color: #000;
      }
    }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      font-family: Verdana, Arial, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    table { border-collapse: collapse; }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
  </style>
</head>
<body>
  ${generateSitrepTemplateHtml(data)}
  <script>
    window.addEventListener('load', function () {
      setTimeout(function () {
        window.print();
      }, 300);
    });
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

/**
 * Downloads a CrimeSitrepData instance directly as a styled official .pdf file
 * with automatic "Page X of Y Pages" footers stamped onto every page.
 */
export async function downloadSitrepDataAsPdf(data: CrimeSitrepData, customFilename?: string): Promise<void> {
  if (typeof window === "undefined") return;

  const district = (data.district || "DISTRICT").toUpperCase();
  const dateStr = (data.reportDate || "DATE").replace(/\//g, "-");
  const filename = customFilename || `CRIME_SITREP_${district}_${dateStr}`;

  const container = document.createElement("div");
  container.id = "temp-pdf-export-container";
  container.style.position = "fixed";
  container.style.left = "-9999px";
  container.style.top = "0";
  container.style.width = "794px";
  container.style.padding = "12px";
  container.style.background = "#ffffff";
  container.style.zIndex = "-1000";
  container.innerHTML = generateSitrepTemplateHtml(data);
  document.body.appendChild(container);

  try {
    const html2pdf = (await import("html2pdf.js")).default;
    const opt = {
      margin: [10, 10, 14, 10] as [number, number, number, number],
      filename: `${filename}.pdf`,
      image: { type: "jpeg" as const, quality: 0.96 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        letterRendering: true,
        windowWidth: 820,
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait" as const,
        compress: true,
      },
      pagebreak: { mode: ["css", "legacy"] },
    };

    const worker = html2pdf().from(container).set(opt).toPdf();
    const pdf = await worker.get("pdf");
    const totalPages = pdf.internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text(
        `Page ${p} of ${totalPages} Pages`,
        pdf.internal.pageSize.getWidth() / 2,
        pdf.internal.pageSize.getHeight() - 6,
        { align: "center" }
      );
    }
    pdf.save(`${filename}.pdf`);
  } catch (err) {
    console.warn("Direct html2pdf conversion encountered an issue, falling back to print utility:", err);
    printSitrepData(data);
  } finally {
    if (document.body.contains(container)) {
      document.body.removeChild(container);
    }
  }
}

/**
 * Downloads an active live DOM element (e.g. #printable-sitrep-document) directly as a styled .pdf file.
 * Used as fallback when raw DOM capture is explicitly requested.
 */
export async function downloadElementAsPdf(elementOrId: HTMLElement | string, filename: string): Promise<void> {
  if (typeof window === "undefined") return;

  const el = typeof elementOrId === "string" ? document.getElementById(elementOrId) : elementOrId;
  if (!el) {
    console.warn("Element not found for PDF download:", elementOrId);
    return;
  }

  const clone = el.cloneNode(true) as HTMLElement;

  const origInputs = el.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input, textarea, select"
  );
  const cloneInputs = clone.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input, textarea, select"
  );
  for (let i = 0; i < origInputs.length; i++) {
    const orig = origInputs[i];
    const dest = cloneInputs[i];
    if (!dest) continue;
    const span = document.createElement("span");
    span.textContent = orig.value || "--";
    span.className = "font-medium text-slate-900";
    dest.parentNode?.replaceChild(span, dest);
  }

  clone.querySelectorAll(".print\\:hidden, .no-print, button, [data-no-print]").forEach((h) => h.remove());

  const wrapper = document.createElement("div");
  wrapper.style.position = "fixed";
  wrapper.style.left = "-9999px";
  wrapper.style.top = "0";
  wrapper.style.width = "794px";
  wrapper.style.padding = "16px";
  wrapper.style.background = "#ffffff";
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    const html2pdf = (await import("html2pdf.js")).default;
    const opt = {
      margin: [10, 10, 14, 10] as [number, number, number, number],
      filename: `${filename}.pdf`,
      image: { type: "jpeg" as const, quality: 0.96 },
      html2canvas: {
        scale: 2,
        useCORS: true,
        letterRendering: true,
        windowWidth: 820,
      },
      jsPDF: {
        unit: "mm",
        format: "a4",
        orientation: "portrait" as const,
        compress: true,
      },
      pagebreak: { mode: ["css", "legacy"] },
    };

    const worker = html2pdf().from(wrapper).set(opt).toPdf();
    const pdf = await worker.get("pdf");
    const totalPages = pdf.internal.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      pdf.setPage(p);
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(0, 0, 0);
      pdf.text(
        `Page ${p} of ${totalPages} Pages`,
        pdf.internal.pageSize.getWidth() / 2,
        pdf.internal.pageSize.getHeight() - 6,
        { align: "center" }
      );
    }
    pdf.save(`${filename}.pdf`);
  } catch (err) {
    console.warn("Direct html2pdf conversion encountered an issue, falling back to print utility:", err);
    printA4Element(wrapper, filename);
  } finally {
    if (document.body.contains(wrapper)) {
      document.body.removeChild(wrapper);
    }
  }
}
