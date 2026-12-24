import { cleanGdNarrative } from "@/services/generalDiaryService";
import { GeneralDiaryRecord } from "@/types/generalDiary";
import { toDDMMYYYY, parseGDActivityDateTime } from "@/lib/gdDateTime";
import { escapeHtml } from "@/lib/utils";
import { downloadHtmlAsPdf } from "@/utils/printElement";

export interface GroupedGdRecords {
  sortedDateKeys: string[];
  groups: Record<string, GeneralDiaryRecord[]>;
}

/** Format an ISO yyyy-mm-dd date string with its weekday name for GD register headings. */
export function formatGdHeaderDate(iso: string): string {
  try {
    const parts = iso.split("-");
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parseInt(parts[2], 10);
      const dt = new Date(y, m, d);
      const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      return `${toDDMMYYYY(iso)} (${dayNames[dt.getDay()]})`;
    }
    return toDDMMYYYY(iso);
  } catch {
    return toDDMMYYYY(iso);
  }
}

/** Group GD records by yyyy-mm-dd descending and sort each day chronologically by sequencePerDay. */
export function groupGdRecordsByDate(records: GeneralDiaryRecord[]): GroupedGdRecords {
  const groups: Record<string, GeneralDiaryRecord[]> = {};

  records.forEach((rec) => {
    const dateISO =
      (rec as GeneralDiaryRecord & { _sortGdDate?: string })._sortGdDate ||
      parseGDActivityDateTime(rec.activityDateTime || "").dateISO ||
      "Unknown";

    if (!groups[dateISO]) {
      groups[dateISO] = [];
    }
    groups[dateISO].push(rec);
  });

  const sortedDateKeys = Object.keys(groups).sort((a, b) => b.localeCompare(a));
  sortedDateKeys.forEach((key) => {
    groups[key].sort((a, b) => (a.sequencePerDay || 0) - (b.sequencePerDay || 0));
  });

  return { sortedDateKeys, groups };
}

export interface BuildGdRegisterHtmlOptions {
  records: GeneralDiaryRecord[];
  startDate?: string;
  endDate?: string;
  fallbackStation?: string;
  title?: string;
}

/** Build printable A4 HTML for the General Diary Register over a selected date range. */
export function buildGdRegisterHtml({
  records,
  startDate,
  endDate,
  fallbackStation = "PS City Panipat",
  title = "GENERAL DIARY REGISTER NO. II",
}: BuildGdRegisterHtmlOptions): { fullHtml: string; policeStation: string; dateRangeLabel: string } {
  const groupedData = groupGdRecordsByDate(records);
  const policeStation = records[0]?.policeStation || fallbackStation;
  const district = records[0]?.district || "Panipat";
  const dateRangeLabel =
    startDate && endDate
      ? `${toDDMMYYYY(startDate)} to ${toDDMMYYYY(endDate)}`
      : startDate
      ? `From ${toDDMMYYYY(startDate)}`
      : endDate
      ? `Until ${toDDMMYYYY(endDate)}`
      : "Complete Register (All Days)";

  let sectionsHtml = "";

  groupedData.sortedDateKeys.forEach((dateKey) => {
    const dayRecords = groupedData.groups[dateKey];
    const headerDateStr = formatGdHeaderDate(dateKey);

    let rowsHtml = "";
    dayRecords.forEach((rec) => {
      const timePart = rec.activityDateTime.includes(" ")
        ? rec.activityDateTime.split(" ").slice(1).join(" ")
        : "—";

      rowsHtml += `
          <tr>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: bold; font-family: monospace; text-align: center; vertical-align: top; word-break: break-word; overflow-wrap: anywhere;">
              ${escapeHtml(rec.sequencePerDay || 1)}
              <div style="font-size: 9px; color: #64748b; font-weight: normal; line-height: 1.25; margin-top: 2px; word-break: break-word; overflow-wrap: anywhere;">${escapeHtml(rec.gdNumber)}</div>
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-family: monospace; white-space: nowrap; vertical-align: top;">
              ${escapeHtml(timePart)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: 600; vertical-align: top; word-break: break-word; overflow-wrap: anywhere;">
              ${escapeHtml(rec.typeDisplay)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; vertical-align: top; word-break: break-word; overflow-wrap: anywhere;">
              <strong>${escapeHtml(rec.entryForOfficer?.name || "Station Staff")}</strong>
              <div style="font-size: 10px; color: #475569;">${escapeHtml(rec.entryForOfficer?.rank || "Officer")} • ${escapeHtml(rec.entryForOfficer?.beltNumber || "Station Staff")}</div>
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; font-weight: bold; vertical-align: top; word-break: break-word; overflow-wrap: anywhere; word-wrap: break-word;">
              ${escapeHtml(rec.subject)}
            </td>
            <td style="border: 1px solid #475569; padding: 6px 8px; line-height: 1.45; vertical-align: top; word-break: break-word; overflow-wrap: anywhere; word-wrap: break-word;">
              ${escapeHtml(cleanGdNarrative(rec.narrative))}
            </td>
          </tr>
        `;
    });

    sectionsHtml += `
        <div class="gd-day-section" style="margin-top: 24px; page-break-inside: avoid;">
          <div style="background-color: #f1f5f9; color: #0f172a; border: 1.5px solid #475569; border-bottom: 2px solid #0f172a; padding: 7px 12px; font-weight: bold; font-size: 13px; display: flex; justify-content: space-between; align-items: center;">
            <span>Date: <strong style="color: #1e3a8a; font-family: monospace; font-size: 13px; margin-left: 4px;">${escapeHtml(headerDateStr)}</strong></span>
            <span style="color: #334155; font-size: 11.5px; font-weight: 600;">Entries: ${dayRecords.length}</span>
          </div>
          <table style="width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 11px; margin-top: 0px;">
            <colgroup>
              <col style="width: 12%;" />
              <col style="width: 9%;" />
              <col style="width: 14%;" />
              <col style="width: 16%;" />
              <col style="width: 17%;" />
              <col style="width: 32%;" />
            </colgroup>
            <thead>
              <tr style="background-color: #f1f5f9; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px;">
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: center;">GD No.</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Time</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Type</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Officer</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Subject</th>
                <th style="border: 1px solid #475569; padding: 6px 8px; text-align: left;">Brief Description</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>
        </div>
      `;
  });

  const fullHtml = `<!DOCTYPE html>
<html lang="hi">
<head>
  <meta charset="UTF-8">
  <title></title>
  <style>
    @page { size: A4 portrait; margin: 8mm 10mm; }
    html { margin: 0; padding: 0; width: 100%; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 0; width: 100%; background: #fff; }
    .header { text-align: center; border-bottom: 2px solid #0b192c; padding-bottom: 10px; margin-bottom: 15px; width: 100%; }
    .header h1 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: bold; color: #0b192c; }
    .header h2 { margin: 4px 0; font-size: 14px; font-weight: 600; color: #0f172a; }
    .header p { margin: 2px 0; font-size: 11px; color: #475569; font-family: monospace; }
    .footer-signatures { margin-top: 35px; padding-top: 15px; border-top: 1px solid #94a3b8; display: flex; justify-content: space-between; font-size: 11px; font-weight: bold; width: 100%; }
    @media print {
      .noprint { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml(title)}</h1>
    <h2>${escapeHtml(policeStation)}, District ${escapeHtml(district)}</h2>
    <p>Range: ${escapeHtml(dateRangeLabel)} • Total Entries: ${records.length} • Generated on: ${escapeHtml(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))}</p>
  </div>
  ${sectionsHtml}
  <div class="footer-signatures gd-day-section">
    <div>Prepared by (MHC / DO): ____________________</div>
    <div style="text-align: center;">Checked by (SI / Reader): ____________________</div>
    <div style="text-align: right;">SHO / In-Charge: ____________________</div>
  </div>
</body>
</html>`;

  return { fullHtml, policeStation, dateRangeLabel };
}

/** Generate and download the General Diary Register PDF for the provided records and date range. */
export async function downloadGdRegisterPdf(options: BuildGdRegisterHtmlOptions): Promise<void> {
  const { fullHtml } = buildGdRegisterHtml(options);
  const safeStart = options.startDate ? options.startDate.replace(/[^0-9-]/g, "") : "all";
  const safeEnd = options.endDate ? options.endDate.replace(/[^0-9-]/g, "") : "latest";
  await downloadHtmlAsPdf(fullHtml, `GD_Register_${safeStart}_to_${safeEnd}.pdf`);
}
