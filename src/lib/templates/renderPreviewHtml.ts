import { escapeHtml } from "@/lib/utils";
import type { TemplateDoc, UnifiedTemplate } from "./types";

/** Replace `{{token}}` placeholders using liveData, preserving missing tokens visibly. */
export function interpolateTemplateTokens(
  text: string,
  liveData?: Record<string, string>
): string {
  if (!text) return "";
  return text.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    if (liveData && Object.prototype.hasOwnProperty.call(liveData, key)) {
      return liveData[key] ?? "";
    }
    return full;
  });
}

function renderSectionHtml(
  section: TemplateDoc["sections"][number],
  liveData?: Record<string, string>
): string {
  const title = escapeHtml(interpolateTemplateTokens(section.title, liveData));
  if (section.type === "paragraph") {
    const body = escapeHtml(interpolateTemplateTokens(section.body || "", liveData)).replace(
      /\n/g,
      "<br/>"
    );
    return `
      <div class="tpl-section">
        ${title ? `<div class="tpl-sec-title">${title}</div>` : ""}
        <p class="tpl-para">${body}</p>
      </div>
    `;
  }

  if (section.type === "keyvalue") {
    const pairs = (section.pairs || [])
      .map(
        (pair) => `
          <tr>
            <td class="tpl-kv-key">${escapeHtml(interpolateTemplateTokens(pair.label, liveData))}</td>
            <td class="tpl-kv-val">${escapeHtml(interpolateTemplateTokens(pair.value, liveData))}</td>
          </tr>
        `
      )
      .join("");
    return `
      <div class="tpl-section">
        ${title ? `<div class="tpl-sec-title">${title}</div>` : ""}
        <table class="tpl-table"><tbody>${pairs}</tbody></table>
      </div>
    `;
  }

  if (section.type === "table") {
    const cols = section.columns || [];
    const headers = cols
      .map((c) => `<th>${escapeHtml(interpolateTemplateTokens(c, liveData))}</th>`)
      .join("");
    const rows = (section.rows || [])
      .map(
        (row) => `
          <tr>
            ${cols
              .map(
                (_, idx) =>
                  `<td>${escapeHtml(interpolateTemplateTokens(row[idx] ?? "", liveData))}</td>`
              )
              .join("")}
          </tr>
        `
      )
      .join("");
    return `
      <div class="tpl-section">
        ${title ? `<div class="tpl-sec-title">${title}</div>` : ""}
        <table class="tpl-table">
          <thead><tr>${headers}</tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  if (section.type === "checklist") {
    const items = (section.items || [])
      .map(
        (item) => `
          <li class="tpl-chk-item">
            <span class="tpl-chk-box">&#9744;</span>
            <span>${escapeHtml(interpolateTemplateTokens(item, liveData))}</span>
          </li>
        `
      )
      .join("");
    return `
      <div class="tpl-section">
        ${title ? `<div class="tpl-sec-title">${title}</div>` : ""}
        <ul class="tpl-chk-list">${items}</ul>
      </div>
    `;
  }

  return "";
}

/** Build standalone printable A4/Legal HTML for a template document. */
export function buildTemplateDocumentHtml(
  template: Pick<UnifiedTemplate, "name" | "doc">,
  liveData?: Record<string, string>
): string {
  const { doc } = template;
  const pageSize = doc.print?.pageSize === "Legal" ? "Legal" : "A4";
  const orientation = doc.print?.orientation === "landscape" ? "landscape" : "portrait";
  const marginMm = Number.isFinite(doc.print?.marginMm) ? Math.max(4, Math.min(25, doc.print.marginMm)) : 10;

  const officeName = escapeHtml(interpolateTemplateTokens(doc.header.officeName, liveData));
  const subTitle = escapeHtml(interpolateTemplateTokens(doc.header.subTitle, liveData));
  const refFormat = escapeHtml(interpolateTemplateTokens(doc.header.refFormat, liveData));
  const dateFormat = escapeHtml(interpolateTemplateTokens(doc.header.dateFormat, liveData));
  const recipient = escapeHtml(interpolateTemplateTokens(doc.header.recipient, liveData));
  const subject = escapeHtml(interpolateTemplateTokens(doc.header.subject, liveData));

  const sectionsHtml = (doc.sections || []).map((s) => renderSectionHtml(s, liveData)).join("");

  const sigLeft = escapeHtml(interpolateTemplateTokens(doc.footer.signatoryLeft, liveData));
  const sigCenter = escapeHtml(interpolateTemplateTokens(doc.footer.signatoryCenter, liveData));
  const sigRight = escapeHtml(interpolateTemplateTokens(doc.footer.signatoryRight, liveData));
  const copyTo = escapeHtml(interpolateTemplateTokens(doc.footer.copyTo, liveData));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(template.name)}</title>
  <style>
    @page { size: ${pageSize} ${orientation}; margin: ${marginMm}mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Times New Roman", "Nirmala UI", "Noto Sans Devanagari", Georgia, serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 12px;
      line-height: 1.5;
    }
    .tpl-sheet {
      width: 100%;
      padding: 8px 4px;
    }
    .tpl-header {
      text-align: center;
      border-bottom: 2px solid #0b192c;
      padding-bottom: 10px;
      margin-bottom: 12px;
    }
    .tpl-logo-pill {
      display: inline-block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: #0b192c;
      border: 1px solid #0b192c;
      padding: 2px 8px;
      margin-bottom: 6px;
    }
    .tpl-office {
      font-size: 15px;
      font-weight: 700;
      text-transform: uppercase;
      color: #0b192c;
      margin: 0;
    }
    .tpl-subtitle {
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      margin: 3px 0 0;
      text-transform: uppercase;
    }
    .tpl-meta-row {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 11px;
      font-weight: 600;
      margin-bottom: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .tpl-recipient {
      font-size: 12px;
      margin-bottom: 6px;
      white-space: pre-line;
    }
    .tpl-subject {
      font-size: 12px;
      font-weight: 700;
      margin-bottom: 12px;
      text-decoration: underline;
    }
    .tpl-section {
      margin-bottom: 12px;
      break-inside: avoid;
    }
    .tpl-sec-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #0b192c;
      margin-bottom: 4px;
      border-left: 3px solid #0b192c;
      padding-left: 6px;
    }
    .tpl-para {
      margin: 0;
      text-align: justify;
    }
    .tpl-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 11px;
      table-layout: fixed;
    }
    .tpl-table th, .tpl-table td {
      border: 1px solid #475569;
      padding: 5px 7px;
      text-align: left;
      vertical-align: top;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .tpl-table th {
      background: #f1f5f9;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 10px;
    }
    .tpl-kv-key {
      width: 34%;
      font-weight: 700;
      background: #f8fafc;
    }
    .tpl-chk-list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .tpl-chk-item {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-bottom: 4px;
    }
    .tpl-chk-box {
      font-size: 13px;
      line-height: 1.2;
    }
    .tpl-footer {
      margin-top: 26px;
      padding-top: 12px;
      border-top: 1px solid #94a3b8;
      break-inside: avoid;
    }
    .tpl-sigs {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      font-size: 11px;
      font-weight: 700;
    }
    .tpl-sigs > div {
      flex: 1;
      padding-top: 20px;
    }
    .tpl-copy {
      margin-top: 12px;
      font-size: 10px;
      color: #475569;
      border-top: 1px dashed #cbd5e1;
      padding-top: 6px;
    }
  </style>
</head>
<body>
  <div class="tpl-sheet">
    ${
      doc.print?.showHeader !== false
        ? `<div class="tpl-header">
            ${doc.print?.showLogo !== false ? `<div class="tpl-logo-pill">Haryana Police • Sewa Suraksha Sahyog</div>` : ""}
            <h1 class="tpl-office">${officeName}</h1>
            ${subTitle ? `<div class="tpl-subtitle">${subTitle}</div>` : ""}
          </div>`
        : ""
    }
    <div class="tpl-meta-row">
      <span>${refFormat}</span>
      <span>${dateFormat}</span>
    </div>
    ${recipient ? `<div class="tpl-recipient">${recipient}</div>` : ""}
    ${subject ? `<div class="tpl-subject">${subject}</div>` : ""}
    ${sectionsHtml}
    ${
      doc.print?.showFooter !== false
        ? `<div class="tpl-footer">
            <div class="tpl-sigs">
              <div>${sigLeft}</div>
              <div style="text-align:center;">${sigCenter}</div>
              <div style="text-align:right;">${sigRight}</div>
            </div>
            ${copyTo ? `<div class="tpl-copy">${copyTo}</div>` : ""}
          </div>`
        : ""
    }
  </div>
</body>
</html>`;
}
