/**
 * Universal A4 Printing & Offline Document Utility for Haryana Police CMS
 * 
 * Ensures that:
 * 1. Pop-up blockers never block printing (uses isolated iframe instead of window.open)
 * 2. Ancestor modal styles (fixed overlays, backdrop-blur, overflow-y-auto) never clip pages
 * 3. Exact preview styles (fonts, Hindi text, tables, margins) are preserved
 * 4. Multi-page documents break naturally across A4 pages without blank screens
 */

export function preparePrintableClone(el: HTMLElement, freezeLayout = false): HTMLElement {
  const clone = el.cloneNode(true) as HTMLElement;
  if (freezeLayout) {
    // Snapshot the actual template appearance so screen/print media queries and
    // missing Tailwind layers in the isolated preview cannot change formatting.
    const properties = ['display', 'box-sizing', 'font-family', 'font-size', 'font-weight',
      'font-style', 'line-height', 'letter-spacing', 'text-align', 'text-transform',
      'text-decoration', 'color', 'white-space', 'word-break', 'overflow-wrap',
      'grid-template-columns', 'grid-column', 'gap', 'flex-direction', 'flex-grow',
      'flex-shrink', 'align-items', 'align-self', 'justify-content',
      'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'border-top', 'border-right', 'border-bottom', 'border-left'];
    const originals = el.querySelectorAll<HTMLElement>('*');
    const copies = clone.querySelectorAll<HTMLElement>('*');
    originals.forEach((source, index) => {
      const computed = window.getComputedStyle(source);
      const copy = copies[index];
      for (const property of properties) copy.style.setProperty(property, computed.getPropertyValue(property));
      if (source.classList.contains('w-full')) copy.style.width = '100%';
      else if (/\bw-\d+\b/.test(source.className)) copy.style.width = computed.width;
      if (/\bh-\d+\b/.test(source.className)) copy.style.height = computed.height;
    });
  }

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
    if (orig.hasAttribute('data-no-print')) { dest.remove(); continue; }

    if (orig instanceof HTMLTextAreaElement) {
      // Replace textarea with auto-wrapping pre-wrap text element in print clone so EVERY typed character and line-break renders completely in Print Preview
      const printBlock = document.createElement("div");
      printBlock.setAttribute("data-print-field", "");
      printBlock.className = (dest.className || "")
        .replace(/\bbg-[^\s]+/g, "bg-transparent")
        .replace(/\bborder-[^\s]+/g, "border-transparent")
        .replace(/\bborder\b/g, "")
        .replace(/\brounded[^\s]*/g, "")
        .replace(/\bshadow[^\s]*/g, "")
        .trim();
      printBlock.textContent = orig.value || "";
      printBlock.style.cssText = dest.style.cssText;
      printBlock.style.whiteSpace = "pre-wrap";
      printBlock.style.wordBreak = "break-word";
      printBlock.style.overflow = "visible";
      printBlock.style.height = "auto";
      printBlock.style.minHeight = freezeLayout ? (dest.style.minHeight || window.getComputedStyle(orig).minHeight) : "auto";
      printBlock.style.display = "block";
      printBlock.style.border = "none";
      printBlock.style.background = "transparent";
      printBlock.style.boxShadow = "none";
      dest.parentNode?.replaceChild(printBlock, dest);
    } else if (orig instanceof HTMLInputElement) {
      if (orig.type === "checkbox" || orig.type === "radio") {
        if (orig.checked) {
          dest.setAttribute("checked", "checked");
          (dest as HTMLInputElement).checked = true;
        } else {
          dest.removeAttribute("checked");
          (dest as HTMLInputElement).checked = false;
        }
      } else if (orig.type === "button" || orig.type === "submit" || orig.type === "reset") {
        // buttons
      } else {
        const printBlock = document.createElement("div");
        printBlock.setAttribute("data-print-field", "");
        printBlock.className = (dest.className || "")
        .replace(/\bbg-[^\s]+/g, "bg-transparent")
        .replace(/\bborder-[^\s]+/g, "border-transparent")
        .replace(/\bborder\b/g, "")
        .replace(/\brounded[^\s]*/g, "")
        .replace(/\bshadow[^\s]*/g, "")
        .trim();
        printBlock.textContent = orig.value || "";
        printBlock.style.cssText = dest.style.cssText;
        printBlock.style.whiteSpace = "pre-wrap";
        printBlock.style.wordBreak = "break-word";
        printBlock.style.overflow = "visible";
        printBlock.style.height = "auto";
        printBlock.style.minHeight = freezeLayout ? (dest.style.minHeight || window.getComputedStyle(orig).minHeight) : "auto";
        printBlock.style.display = "block";
        printBlock.style.border = "none";
        printBlock.style.outline = "none";
        printBlock.style.background = "transparent";
        printBlock.style.boxShadow = "none";
        dest.parentNode?.replaceChild(printBlock, dest);
      }
    } else if (orig instanceof HTMLSelectElement) {
      dest.setAttribute("value", orig.value);
      const selectedIndex = orig.selectedIndex;
      const destOptions = (dest as HTMLSelectElement).options;
      for (let j = 0; j < destOptions.length; j++) {
        if (j === selectedIndex) {
          destOptions[j].setAttribute("selected", "selected");
        } else {
          destOptions[j].removeAttribute("selected");
        }
      }
    }
  }

  if (el.id) {
    clone.id = el.id;
  }
  return clone;
}

export function buildA4PrintHtml(
  elementOrId: HTMLElement | string,
  documentTitle?: string
): string {
  if (typeof window === "undefined") return "";

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) return "";

  if (el.id === "zimni-printable-canvas") {
    return getZimniPagedHtml(el);
  }

  // Collect all stylesheets, filtering out obsolete global print hacks that hide body *
  let stylesHtml = "";
  document.querySelectorAll("link[rel='stylesheet'], style").forEach((node) => {
    if (node.tagName.toLowerCase() === "style") {
      const text = node.textContent || "";
      if (text.includes("visibility: hidden") || text.includes("visibility:hidden")) {
        return;
      }
    }
    stylesHtml += node.outerHTML;
  });

  const title = documentTitle || "Police Legal Document";
  const cloned = preparePrintableClone(el);

  return `
    <!DOCTYPE html>
    <html lang="${document.documentElement.lang === "hi" ? "hi" : "en"}">
    <head>
      <meta charset="utf-8" />
      <title>${title}</title>
      ${stylesHtml}
      <style>
        @page {
          size: A4 portrait;
          margin: 8mm 10mm;
        }
        @media screen {
          body {
            padding: 12mm 14mm !important;
          }
        }
        * {
          box-sizing: border-box !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        html, body {
          background: #ffffff !important;
          color: #000000 !important;
          margin: 0 !important;
          padding: 0 !important;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
          font-size: 10.5pt;
          line-height: 1.5;
          text-rendering: optimizeLegibility;
        }
        body, body * {
          visibility: visible !important;
        }
        .print-container {
          width: 100% !important;
          max-width: 100% !important;
          margin: 0 auto !important;
          padding: 0 !important;
        }
        #printable-receipt {
          width: 100% !important;
          max-width: 100% !important;
          min-height: auto !important;
          box-shadow: none !important;
          border: 1.5px solid #94a3b8 !important;
          padding: 22px 26px !important;
          page-break-inside: auto !important;
          break-inside: auto !important;
        }
        /* Specialized A4 styling for General Diary Record (#printable-gd-record) to match preview 100% */
        #printable-gd-record {
          width: 100% !important;
          max-width: 100% !important;
          min-height: auto !important;
          margin: 0 !important;
          padding: 24px 28px !important;
          border: 1.5px solid #1e293b !important;
          box-shadow: none !important;
          background: #ffffff !important;
          font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, "Noto Serif Devanagari", serif !important;
          font-size: 11pt !important;
          line-height: 1.6 !important;
          box-sizing: border-box !important;
          page-break-inside: auto !important;
          break-inside: auto !important;
        }
        #printable-gd-record h1 {
          font-size: 18pt !important;
          font-weight: 700 !important;
          letter-spacing: 0.05em !important;
        }
        #printable-gd-record h4, #printable-gd-record h5 {
          font-weight: 700 !important;
        }
        #printable-gd-record .font-serif {
          font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, "Noto Serif Devanagari", serif !important;
        }
        #printable-gd-record .font-sans {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
        }
        #printable-gd-record .font-mono {
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
        }
        #printable-gd-record .border-slate-400 {
          border-color: #64748b !important;
        }
        #printable-gd-record .border-slate-300 {
          border-color: #cbd5e1 !important;
        }
        #printable-gd-record .border-slate-900 {
          border-color: #0f172a !important;
        }
        #printable-gd-record .bg-slate-50 {
          background-color: #f8fafc !important;
        }
        #printable-gd-record .bg-white {
          background-color: #ffffff !important;
        }
        #printable-gd-record .grid-cols-2,
        #printable-gd-record .md\:grid-cols-2,
        #printable-gd-record .sm\:grid-cols-2 {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 12px !important;
        }
        #printable-gd-record .grid-cols-4,
        #printable-gd-record .sm\:grid-cols-4 {
          display: grid !important;
          grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
          gap: 8px !important;
        }
        #printable-gd-record .flex-row,
        #printable-gd-record .sm\:flex-row {
          display: flex !important;
          flex-direction: row !important;
        }
        #printable-gd-record .items-center,
        #printable-gd-record .sm\:items-center {
          align-items: center !important;
        }
        #printable-gd-record .items-start,
        #printable-gd-record .sm\:items-start {
          align-items: flex-start !important;
        }
        #printable-gd-record .items-end,
        #printable-gd-record .sm\:items-end {
          align-items: flex-end !important;
        }
        #printable-gd-record .justify-between {
          justify-content: space-between !important;
        }
        #printable-gd-record * {
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        .no-print, button, input[type="button"], [data-no-print] {
          display: none !important;
          visibility: hidden !important;
        }
        /* Preserve flex and grid in print */
        .flex { display: flex !important; }
        .flex-row { flex-direction: row !important; }
        .flex-col { flex-direction: column !important; }
        .items-center { align-items: center !important; }
        .items-start { align-items: flex-start !important; }
        .items-end { align-items: flex-end !important; }
        .justify-between { justify-content: space-between !important; }
        .justify-center { justify-content: center !important; }
        .grid { display: grid !important; }
        .grid-cols-2 { display: grid !important; grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        .grid-cols-4 { display: grid !important; grid-template-columns: repeat(4, minmax(0, 1fr)) !important; }
        .gap-1 { gap: 0.25rem !important; }
        .gap-1\.5 { gap: 0.375rem !important; }
        .gap-2 { gap: 0.5rem !important; }
        .gap-3 { gap: 0.75rem !important; }
        .space-y-0\.5 > * + * { margin-top: 0.125rem !important; }
        .space-y-1\.5 > * + * { margin-top: 0.375rem !important; }
        .space-y-2 > * + * { margin-top: 0.5rem !important; }
        .space-y-4 > * + * { margin-top: 1rem !important; }
        .space-y-5 > * + * { margin-top: 1.25rem !important; }
        
        /* Icons */
        svg { display: inline-block !important; vertical-align: middle !important; }
        svg.w-7 { width: 28px !important; height: 28px !important; }
        svg.w-3\.5 { width: 14px !important; height: 14px !important; }
        svg.w-4 { width: 16px !important; height: 16px !important; }

        /* Borders and backgrounds */
        .border { border: 1px solid #94a3b8 !important; }
        .border-t { border-top: 1px solid #cbd5e1 !important; }
        .border-b { border-bottom: 1px solid #cbd5e1 !important; }
        .border-b-2 { border-bottom: 2px solid #0f172a !important; }
        .border-t-2 { border-top: 2px solid #0f172a !important; }
        .border-slate-300 { border-color: #cbd5e1 !important; }
        .border-slate-400 { border-color: #94a3b8 !important; }
        .border-slate-900 { border-color: #0f172a !important; }
        .border-dashed { border-style: dashed !important; }
        
        .bg-white { background-color: #ffffff !important; }
        .bg-slate-50 { background-color: #f8fafc !important; }
        .bg-slate-100 { background-color: #f1f5f9 !important; }

        /* Typography */
        .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important; }
        .font-bold { font-weight: 700 !important; }
        .font-semibold { font-weight: 600 !important; }
        .uppercase { text-transform: uppercase !important; }
        .text-slate-950 { color: #020617 !important; }
        .text-slate-900 { color: #0f172a !important; }
        .text-slate-800 { color: #1e293b !important; }
        .text-slate-700 { color: #334155 !important; }
        .text-slate-600 { color: #475569 !important; }
        .text-slate-500 { color: #64748b !important; }
        .text-\[\#0b192c\] { color: #0b192c !important; }

        table {
          border-collapse: collapse !important;
          width: 100% !important;
          page-break-inside: auto;
        }
        tr {
          page-break-inside: avoid;
          page-break-after: auto;
        }
        th, td {
          border-color: #000000 !important;
        }
        /* Strip heavy screen shadows */
        .shadow-md, .shadow-lg, .shadow-2xl, .shadow-sm, .shadow-2xs {
          box-shadow: none !important;
        }
        /* Form inputs and textareas in print */
        textarea, input, select {
          border: none !important;
          border-color: transparent !important;
          background: transparent !important;
          box-shadow: none !important;
          color: #000000 !important;
          resize: none !important;
          outline: none !important;
        }
        /* Remove editor field chrome, preserving the Zimni layout's selected borders. */
        #zimni-printable-canvas input,
        #zimni-printable-canvas textarea,
        #zimni-printable-canvas [data-print-field],
        #fir-printable-notice input,
        #fir-printable-notice textarea {
          box-shadow: none !important;
          border: none !important;
          background: transparent !important;
        }
        /* Strip input box borders in print */
        #fir-printable-notice div.bg-slate-50,
        #fir-printable-notice div.border-slate-200,
        #fir-printable-notice div.border {
          border: none !important;
          background: transparent !important;
          box-shadow: none !important;
        }
        /* Fix Table width and cell wrap so nothing overflows */
        table {
          width: 100% !important;
          max-width: 100% !important;
          table-layout: fixed !important;
          border-collapse: collapse !important;
        }
        th, td {
          word-break: break-word !important;
          overflow-wrap: break-word !important;
          white-space: normal !important;
        }
        input::placeholder, textarea::placeholder {
          color: transparent !important;
          opacity: 0 !important;
          -webkit-text-fill-color: transparent !important;
        }
        [contenteditable] {
          border-color: transparent !important;
          outline: none !important;
        }
      </style>
    </head>
    <body>
      <div class="print-container" style="width: 100%; max-width: 100%; margin: 0 auto;">
        ${cloned.outerHTML}
      </div>
    </body>
    </html>
  `;
}

export function printA4Element(
  elementOrId: HTMLElement | string,
  documentTitle?: string
): void {
  if (typeof window === "undefined") return;

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Print target element not found:", elementOrId);
    window.print();
    return;
  }

  let iframe = document.getElementById("cms-print-iframe") as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "cms-print-iframe";
    document.body.appendChild(iframe);
  }
  iframe.style.position = "fixed";
  iframe.style.left = "0";
  iframe.style.top = "0";
  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "0";
  iframe.style.zIndex = "-99999";
  iframe.style.opacity = "1";
  iframe.style.pointerEvents = "none";
  iframe.style.visibility = "visible";

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    window.print();
    return;
  }

  const html = buildA4PrintHtml(el, documentTitle);
  iframeDoc.open();
  iframeDoc.write(html);
  iframeDoc.close();

  if (el.id === "zimni-printable-canvas") {
    const ready = iframeDoc.fonts?.ready || Promise.resolve();
    void ready.then(() => setTimeout(() => iframe?.contentWindow?.print(), 350));
    return;
  }

  setTimeout(() => {
    try {
      iframe?.contentWindow?.focus();
      iframe?.contentWindow?.print();
    } catch (e) {
      console.warn("Iframe print failed, falling back to window.print()", e);
      window.print();
    }
  }, 350);
}

/** Build the same measured A4 sheets for the Zimni preview and printer. */
export function getZimniPagedHtml(el: HTMLElement): string {
  const clone = preparePrintableClone(el, true);
  clone.querySelectorAll('.no-print, button, [data-no-print], [aria-hidden="true"]').forEach(node => node.remove());
  // Keep the print layout independent of Tailwind's responsive/layered rules.
  // These same inline dimensions are used when measuring page overflow below.
  clone.querySelectorAll<HTMLElement>('.grid-cols-12').forEach(row => {
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(12, minmax(0, 1fr))';
    for (const cell of Array.from(row.children) as HTMLElement[]) {
      const span = cell.classList.contains('col-span-9') ? 9 : cell.classList.contains('col-span-2') ? 2 : 1;
      cell.style.gridColumn = `span ${span} / span ${span}`;
      cell.style.minWidth = '0';
      cell.style.boxSizing = 'border-box';
    }
  });
  clone.querySelectorAll<HTMLElement>('[data-print-field]').forEach(field => {
    field.style.width = '100%';
    field.style.maxWidth = '100%';
    field.style.minWidth = '0';
    field.style.boxSizing = 'border-box';
    field.style.wordBreak = 'normal';
    field.style.overflowWrap = 'break-word';
  });
  clone.removeAttribute('id');
  clone.className = 'zimni-page-content';
  clone.removeAttribute('style');
  const table = clone.querySelector<HTMLElement>('[data-zimni-table]');
  const measure = document.createElement('div');
  measure.style.cssText = 'position:absolute;left:-100000px;top:0;width:190mm;visibility:hidden;pointer-events:none';
  const fontSize = el.classList.contains('text-xs') ? '12px' : el.classList.contains('text-base') ? '16px' : '14px';
  measure.style.fontFamily = 'Georgia, "Times New Roman", serif';
  measure.style.fontSize = fontSize;
  measure.style.lineHeight = '1.6';
  document.body.appendChild(measure);
  const ruler = document.createElement('div');
  ruler.style.height = '281mm';
  measure.appendChild(ruler);
  const available = ruler.getBoundingClientRect().height;
  ruler.remove();
  const pages: HTMLElement[] = [];
  let page: HTMLElement;
  let pageTable: HTMLElement | null = null;
  function nextPage() {
    page = document.createElement('div');
    page.className = 'zimni-page-content';
    measure.appendChild(page);
    pages.push(page);
    pageTable = null;
  }
  function appendBlock(block: HTMLElement, inTable: boolean) {
    const target = () => {
      if (!inTable || !table) return page;
      if (!pageTable) {
        pageTable = table.cloneNode(false) as HTMLElement;
        page.appendChild(pageTable);
      }
      return pageTable;
    };
    const hadContent = Boolean(page.textContent?.trim());
    target().appendChild(block);
    if (available > 0 && page.getBoundingClientRect().height > available + 1 && hadContent) {
      block.remove();
      if (pageTable && !pageTable.children.length) pageTable.remove();
      nextPage();
      target().appendChild(block);
    }
  }
  try {
    nextPage();
    for (const child of Array.from(clone.children)) {
      if (child === table) {
        for (const row of Array.from(child.children)) appendBlock(row as HTMLElement, true);
      } else appendBlock(child as HTMLElement, false);
    }
    return `<!DOCTYPE html><html lang="${document.documentElement.lang === "hi" ? "hi" : "en"}"><head><meta charset="utf-8"><style>
      @page { size:A4 portrait; margin:8mm 10mm; }
      * { box-sizing:border-box; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
      html,body { margin:0; padding:0; background:#e2e8f0; }
      .zimni-sheet { width:210mm; min-height:297mm; padding:8mm 10mm; margin:16px auto; background:white; box-shadow:0 1px 6px #94a3b8; }
      .zimni-page-content { width:190mm; font:${fontSize}/1.6 Georgia,"Times New Roman",serif; color:#0f172a; }
      .zimni-page-content .grid-cols-12 { display:grid; grid-template-columns:repeat(12,minmax(0,1fr)); }
      .zimni-page-content [data-print-field] { border:none!important; background:transparent!important; box-shadow:none!important; }
      .zimni-page-content [data-zimni-table] { box-decoration-break:clone; -webkit-box-decoration-break:clone; }
      .zimni-page-content [data-zimni-table] > * { break-inside:avoid; }
      .zimni-page-content .no-print, .zimni-page-content button { display:none!important; }
      @media print {
        html,body { background:white!important; }
        .zimni-sheet { width:190mm; min-height:0; padding:0; margin:0; box-shadow:none; break-after:page; }
        .zimni-sheet:last-child { break-after:auto; }
        .zimni-page-content { width:190mm!important; }
      }
    </style></head><body>${pages.map(p => `<section class="zimni-sheet">${p.outerHTML}</section>`).join('')}</body></html>`;
  } finally { measure.remove(); }
}

/**
 * Universal print function for raw HTML content (e.g. Generated Reports, Notices, Zimni).
 * Uses the isolated iframe to prevent pop-up blocker issues.
 */
export function printHtmlContent(
  htmlContent: string,
  documentTitle?: string
): void {
  if (typeof window === "undefined") return;

  let iframe = document.getElementById("cms-print-iframe") as HTMLIFrameElement | null;
  if (!iframe) {
    iframe = document.createElement("iframe");
    iframe.id = "cms-print-iframe";
    iframe.style.position = "fixed";
    iframe.style.left = "0";
    iframe.style.top = "0";
    iframe.style.width = "100%";
    iframe.style.height = "100%";
    iframe.style.border = "0";
    iframe.style.zIndex = "-99999";
    iframe.style.opacity = "1";
    iframe.style.pointerEvents = "none";
    iframe.style.visibility = "visible";
    document.body.appendChild(iframe);
  } else {
    iframe.style.position = "fixed";
    iframe.style.left = "0";
    iframe.style.top = "0";
    iframe.style.width = "100%";
    iframe.style.height = "100%";
    iframe.style.border = "0";
    iframe.style.zIndex = "-99999";
    iframe.style.opacity = "1";
    iframe.style.pointerEvents = "none";
    iframe.style.visibility = "visible";
  }

  const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!iframeDoc) {
    window.print();
    return;
  }

  const title = documentTitle || "";
  const printCss = `
    <style>
      @page {
        size: A4 portrait;
        margin: 8mm 10mm;
      }
      * {
        box-sizing: border-box !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        visibility: visible !important;
      }
      html {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
      }
      body {
        background: #ffffff !important;
        color: #000000 !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        visibility: visible !important;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
        font-size: 11pt;
        line-height: 1.4;
      }
      .no-print, button, input[type="button"], [data-no-print] {
        display: none !important;
      }
      table {
        border-collapse: collapse !important;
        width: 100% !important;
        table-layout: fixed !important;
        page-break-inside: auto;
      }
      tr {
        page-break-inside: avoid;
        page-break-after: auto;
      }
    </style>
  `;

  const isFullDoc = /<html[^>]*>/i.test(htmlContent);
  let finalDocumentHtml = "";

  if (isFullDoc) {
    if (/<head[^>]*>/i.test(htmlContent)) {
      finalDocumentHtml = htmlContent.replace(/<\/head>/i, () => `${printCss}</head>`);
    } else {
      finalDocumentHtml = htmlContent.replace(/<html[^>]*>/i, () => `<html><head><meta charset="utf-8"/><title>${title}</title>${printCss}</head>`);
    }
  } else {
    finalDocumentHtml = `
      <!DOCTYPE html>
      <html lang="${document.documentElement.lang === "hi" ? "hi" : "en"}">
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        ${printCss}
      </head>
      <body>
        <div class="print-container" style="width: 100%; max-width: 100%; margin: 0 auto; visibility: visible !important;">
          ${htmlContent}
        </div>
      </body>
      </html>
    `;
  }

  iframeDoc.open();
  iframeDoc.write(finalDocumentHtml);
  iframeDoc.close();

  setTimeout(() => {
    try {
      iframe?.contentWindow?.focus();
      iframe?.contentWindow?.print();
    } catch (e) {
      console.warn("Iframe print failed", e);
    }
  }, 400);
}

/**
 * Downloads the given element as an offline-printable, self-contained HTML file.
 */
export function downloadA4DocumentAsHtml(
  elementOrId: HTMLElement | string,
  filename: string,
  documentTitle?: string
): void {
  if (typeof window === "undefined") return;

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Download target element not found:", elementOrId);
    return;
  }

  const title = documentTitle || "Police Legal Document";
  const fullHtml = buildA4PrintHtml(el, title);

  void downloadHtmlAsPdf(fullHtml, filename.replace(/\.html$/i, "") + ".pdf");
}

async function inlineImagesForWord(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll<HTMLImageElement>("img[src]"));
  await Promise.all(
    imgs.map(async (img) => {
      const rawSrc = img.getAttribute("src") || "";
      if (!rawSrc || rawSrc.startsWith("data:")) return;
      try {
        const absUrl = new URL(rawSrc, window.location.origin).href;
        const res = await fetch(absUrl);
        if (!res.ok) return;
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ""));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        if (dataUrl) img.setAttribute("src", dataUrl);
      } catch {
        // Keep original src if fetch fails
      }
    })
  );
}

function convertPreWrapTextNodesForWord(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodesToProcess: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const parent = textNode.parentElement;
    if (parent && textNode.nodeValue && /\r?\n/.test(textNode.nodeValue)) {
      const ws = window.getComputedStyle(parent).whiteSpace;
      if (ws === "pre-wrap" || ws === "pre-line" || ws === "pre") {
        nodesToProcess.push(textNode);
      }
    }
    current = walker.nextNode();
  }

  for (const textNode of nodesToProcess) {
    const parts = (textNode.nodeValue || "").split(/\r?\n/);
    const frag = document.createDocumentFragment();
    parts.forEach((part, idx) => {
      if (idx > 0) frag.appendChild(document.createElement("br"));
      if (part) frag.appendChild(document.createTextNode(part));
    });
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}

function convertFlexRowsToTablesForWord(root: HTMLElement): void {
  // Process innermost flex rows first so nested flex containers work cleanly
  const allEls = Array.from(root.querySelectorAll<HTMLElement>("*")).reverse();
  for (const el of allEls) {
    const cs = window.getComputedStyle(el);
    if (cs.display !== "flex" && cs.display !== "inline-flex") continue;
    if (cs.flexDirection === "column" || cs.flexDirection === "column-reverse") continue;

    const children = Array.from(el.children) as HTMLElement[];
    if (children.length < 2) continue;

    const table = document.createElement("table");
    table.setAttribute("data-word-layout", "true");
    table.setAttribute("cellspacing", "0");
    table.setAttribute("cellpadding", "0");
    table.style.width = "100%";
    table.style.borderCollapse = "collapse";
    table.style.border = "none";
    table.style.marginTop = cs.marginTop;
    table.style.marginBottom = cs.marginBottom;

    const tr = document.createElement("tr");
    const isSpaceBetween = cs.justifyContent === "space-between";
    children.forEach((child, idx) => {
      const td = document.createElement("td");
      td.setAttribute("data-word-layout-cell", "true");
      td.style.border = "none";
      td.style.padding = "0";
      td.style.verticalAlign = "middle";
      if (isSpaceBetween && idx === children.length - 1) {
        td.style.textAlign = "right";
      } else if (isSpaceBetween && idx === 0) {
        td.style.textAlign = "left";
      } else if (cs.justifyContent === "center") {
        td.style.textAlign = "center";
      }
      // Copy font styling from parent/child
      const childCs = window.getComputedStyle(child);
      td.style.fontWeight = childCs.fontWeight;
      td.style.fontSize = childCs.fontSize;
      td.style.color = childCs.color;
      td.appendChild(child.cloneNode(true));
      tr.appendChild(td);
    });

    table.appendChild(tr);
    el.parentNode?.replaceChild(table, el);
  }
}

function normalizeTablesForWord(root: HTMLElement): void {
  const tables = Array.from(root.querySelectorAll<HTMLTableElement>("table"));
  for (const table of tables) {
    if (table.getAttribute("data-word-layout") === "true") continue;
    table.removeAttribute("border");
    table.setAttribute("cellspacing", "0");
    table.style.borderCollapse = "collapse";
    table.style.border = "none";
    const cells = Array.from(table.querySelectorAll<HTMLTableCellElement>("th, td"));
    for (const cell of cells) {
      if (cell.getAttribute("data-word-layout-cell") === "true") continue;
      cell.style.border = "1px solid #0f172a";
      if (!cell.style.padding) {
        cell.style.padding = "8px 10px";
      }
    }
  }
}

export async function downloadHtmlAsDoc(
  htmlContent: string,
  filename: string,
  documentTitle = "Official Report"
): Promise<void> {
  if (typeof window === "undefined") return;

  const allStyles = (htmlContent.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join("\n");
  const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const rawBody = bodyMatch ? bodyMatch[1] : htmlContent;

  const tempDiv = document.createElement("div");
  tempDiv.style.position = "fixed";
  tempDiv.style.left = "-99999px";
  tempDiv.style.top = "0";
  tempDiv.style.width = "960px";
  tempDiv.innerHTML = `${allStyles}${rawBody}`;
  document.body.appendChild(tempDiv);

  let resolvedBody = rawBody;
  try {
    await inlineImagesForWord(tempDiv);
    convertPreWrapTextNodesForWord(tempDiv);
    convertFlexRowsToTablesForWord(tempDiv);
    normalizeTablesForWord(tempDiv);
    // Strip the injected <style> tags inside tempDiv before serializing body
    tempDiv.querySelectorAll("style").forEach((s) => s.remove());
    resolvedBody = tempDiv.innerHTML;
  } finally {
    document.body.removeChild(tempDiv);
  }

  const wordHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${documentTitle}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  ${allStyles}
  <style>
    @page WordSection1 {
      size: 210mm 297mm;
      margin: 12mm 14mm 12mm 14mm;
      mso-header-margin: 8mm;
      mso-footer-margin: 8mm;
    }
    div.WordSection1 { page: WordSection1; }
    body {
      background: #ffffff;
      color: #0f172a;
      margin: 0;
      padding: 0;
    }
    table {
      border-collapse: collapse !important;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    table[data-word-layout="true"],
    table[data-word-layout="true"] td {
      border: none !important;
    }
  </style>
</head>
<body>
  <div class="WordSection1">${resolvedBody}</div>
</body>
</html>`;

  const blob = new Blob(["\ufeff", wordHtml], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.toLowerCase().endsWith(".doc") ? filename : `${filename}.doc`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Converts a raw standalone HTML string directly into an A4 PDF using html2canvas-pro and jsPDF.
 */
export async function downloadHtmlAsPdf(
  htmlContent: string,
  filename: string
): Promise<void> {
  if (typeof window === "undefined") return;

  // Extract head styles and body content
  const styleMatch = htmlContent.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  const allStyles = (htmlContent.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join("\n");
  const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : htmlContent;

  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-99999px";
  container.style.top = "0";
  container.style.width = "960px";
  container.style.backgroundColor = "#ffffff";
  container.style.color = "#0f172a";
  container.style.padding = "20px";
  container.style.boxSizing = "border-box";
  container.style.zIndex = "-9999";
  container.innerHTML = `${allStyles}${bodyContent}`;

  document.body.appendChild(container);

  try {
    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 8;
    const printWidth = pageWidth - margin * 2;
    const printHeight = pageHeight - margin * 2;

    // A4 printable height in container px
    const containerWidth = container.offsetWidth || 960;
    const pageInnerHeightPx = (containerWidth * printHeight) / printWidth;

    // Smart section-aware pagination: prevent splitting .gd-day-section across page cuts
    const sections = Array.from(container.querySelectorAll<HTMLElement>(".gd-day-section"));
    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const sectionTop = rect.top - containerRect.top;
      const sectionHeight = rect.height;

      const pageIndex = Math.floor(sectionTop / pageInnerHeightPx);
      const pageBottom = (pageIndex + 1) * pageInnerHeightPx;

      // If section crosses the bottom of the current page and fits on a fresh page, push it cleanly
      if (sectionTop + sectionHeight > pageBottom && sectionHeight <= pageInnerHeightPx) {
        const neededSpace = Math.ceil(pageBottom - sectionTop) + 2;
        const spacer = document.createElement("div");
        spacer.style.height = `${neededSpace}px`;
        spacer.style.width = "100%";
        spacer.style.display = "block";
        section.parentNode?.insertBefore(spacer, section);
      }
    }

    const renderScale = 1.5;
    const html2canvasModule = (await import("html2canvas-pro")) as {
      default?: (el: HTMLElement, opt?: Record<string, unknown>) => Promise<HTMLCanvasElement>;
    };
    const html2canvas = (html2canvasModule.default || html2canvasModule) as (
      el: HTMLElement,
      opt?: Record<string, unknown>
    ) => Promise<HTMLCanvasElement>;
    const { jsPDF } = await import("jspdf");

    const canvas = await html2canvas(container, {
      scale: renderScale,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      width: container.scrollWidth,
      height: container.scrollHeight,
      windowWidth: container.scrollWidth,
      windowHeight: container.scrollHeight,
    });

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const canvasScale = canvas.width / containerWidth;
    const maxPageCanvasHeight = Math.floor((printHeight / printWidth) * canvas.width);
    const lineBands = collectTextLineBands(container, canvasScale);
    const unbreakableRanges = collectUnbreakableCanvasRanges(
      container,
      canvasScale,
      Math.floor(maxPageCanvasHeight * 0.85)
    );
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = canvas.width;
    const sliceCtx = sliceCanvas.getContext("2d");

    let currentY = 0;
    let pageIdx = 0;

    while (currentY < canvas.height) {
      const idealBreakY = Math.min(currentY + maxPageCanvasHeight, canvas.height);
      let breakY = idealBreakY;

      if (idealBreakY < canvas.height) {
        // Prefer breaking just above any atomic block (such as a <tr>) that straddles the page cut.
        let straddlingTop = -1;
        for (const range of unbreakableRanges) {
          if (range.top > currentY + 4 && range.top < idealBreakY && range.bottom > idealBreakY) {
            const candidate = Math.floor(range.top) - 1;
            if (candidate > currentY + 4 && (straddlingTop < 0 || candidate < straddlingTop)) {
              straddlingTop = candidate;
            }
          }
        }
        breakY =
          straddlingTop > currentY + 4
            ? straddlingTop
            : findSafeCanvasBreakY(
                canvas,
                ctx,
                currentY,
                maxPageCanvasHeight,
                unbreakableRanges,
                lineBands
              );
      }

      const sliceHeight = Math.max(1, breakY - currentY);
      sliceCanvas.height = sliceHeight;
      if (sliceCtx) {
        sliceCtx.fillStyle = "#ffffff";
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceHeight);
        sliceCtx.drawImage(
          canvas,
          0,
          currentY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
      }

      const pageImgData = sliceCanvas.toDataURL("image/jpeg", 0.98);
      const sliceHeightMm = (sliceHeight * printWidth) / canvas.width;
      if (pageIdx > 0) {
        pdf.addPage();
      }
      pdf.addImage(pageImgData, "JPEG", margin, margin, printWidth, sliceHeightMm);

      currentY = breakY;
      pageIdx += 1;
    }

    const cleanFilename = filename.replace(/\.pdf$/i, "");
    pdf.save(`${cleanFilename}.pdf`);
  } catch (err) {
    console.error("Direct HTML to PDF download failed:", err);
    printHtmlContent(htmlContent, filename);
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

/**
 * Downloads the given element directly as a clean A4 PDF file using jsPDF and html2canvas.
 */
type CanvasYRange = { top: number; bottom: number };

function collectUnbreakableCanvasRanges(
  root: HTMLElement,
  canvasScale: number,
  maxBlockHeightPx: number
): CanvasYRange[] {
  const rootRect = root.getBoundingClientRect();
  const ranges: CanvasYRange[] = [];

  const isAtomicSelector =
    "tr, h1, h2, h3, h4, h5, h6, p, li, img, svg, canvas, .break-inside-avoid";
  const candidates = root.querySelectorAll<HTMLElement>(
    `${isAtomicSelector}, div`
  );

  candidates.forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.height <= 0 || rect.width <= 0) return;

    const heightPx = rect.height * canvasScale;
    if (heightPx > maxBlockHeightPx) return;

    if (node.tagName === "DIV") {
      const hasTable = node.querySelector("table") !== null;
      const hasBlockChildren =
        node.querySelector("div, table, p, ul, ol") !== null;
      const style = window.getComputedStyle(node);
      const avoidBreak =
        style.breakInside === "avoid" ||
        style.pageBreakInside === "avoid" ||
        node.classList.contains("break-inside-avoid");

      if (!avoidBreak && !hasTable && hasBlockChildren) return;
      if (hasTable && heightPx > maxBlockHeightPx * 0.6) return;
      // A tall wrapper must never become a page-break candidate: its children
      // (rows, paragraphs) already protect themselves, and snapping to a tall
      // wrapper is what left half a page blank.
      if (heightPx > maxBlockHeightPx * 0.35) return;
    }

    const top = Math.max(0, (rect.top - rootRect.top) * canvasScale);
    const bottom = Math.max(top, (rect.bottom - rootRect.top) * canvasScale);
    if (bottom > top) {
      ranges.push({ top, bottom });
    }
  });

  return ranges;
}

function isWhiteCanvasRow(
  ctx: CanvasRenderingContext2D,
  width: number,
  y: number
): boolean {
  const marginPx = Math.min(24, Math.floor(width * 0.03));
  const scanWidth = width - marginPx * 2;
  if (scanWidth <= 0) return true;
  const rowData = ctx.getImageData(marginPx, y, scanWidth, 1).data;
  for (let i = 0; i < rowData.length; i += 4) {
    if (rowData[i] < 246 || rowData[i + 1] < 246 || rowData[i + 2] < 246) {
      return false;
    }
  }
  return true;
}

/**
 * Real text-line bands, measured from the DOM, in canvas pixels. Using the actual
 * line boxes means a page break can always land in the leading between two lines,
 * never through a glyph (pixel scanning used to slice descenders in half).
 */
function collectTextLineBands(
  root: HTMLElement,
  canvasScale: number
): CanvasYRange[] {
  if (typeof document === "undefined") return [];

  const rootRect = root.getBoundingClientRect();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const bands: CanvasYRange[] = [];
  const offset = (y: number) => (y - rootRect.top) * canvasScale;

  let node = walker.nextNode();
  while (node) {
    const text = node.nodeValue || "";
    if (text.trim()) {
      try {
        range.selectNodeContents(node);
        const rects = range.getClientRects();
        for (let i = 0; i < rects.length; i += 1) {
          const rect = rects[i];
          if (rect.height > 0 && rect.width > 0) {
            bands.push({ top: offset(rect.top), bottom: offset(rect.bottom) });
          }
        }
      } catch {
        // A detached node can throw; its lines simply stay unmeasured.
      }
    }
    node = walker.nextNode();
  }

  if (bands.length === 0) return [];
  bands.sort((a, b) => a.top - b.top);

  const merged: CanvasYRange[] = [];
  for (const band of bands) {
    const last = merged[merged.length - 1];
    if (last && band.top <= last.bottom + 2) {
      last.bottom = Math.max(last.bottom, band.bottom);
    } else {
      merged.push({ ...band });
    }
  }
  return merged;
}

/**
 * Moves a candidate break up to the nearest blank canvas row. DOM measurements and
 * the html2canvas render can differ by a few pixels, so without this check a cut
 * could still land on a descender even though the line box said otherwise.
 */
function ensureBlankBreakY(
  ctx: CanvasRenderingContext2D | null,
  width: number,
  candidateY: number,
  floorY: number
): number {
  if (!ctx) return candidateY;
  const lowest = Math.max(floorY, candidateY - 60);
  for (let y = candidateY; y > lowest; y -= 1) {
    if (isWhiteCanvasRow(ctx, width, y)) return y;
  }
  return candidateY;
}

function findSafeCanvasBreakY(  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D | null,
  currentY: number,
  maxPageCanvasHeight: number,
  unbreakableRanges: CanvasYRange[],
  lineBands: CanvasYRange[] = []
): number {
  const idealBreakY = Math.min(currentY + maxPageCanvasHeight, canvas.height);
  if (idealBreakY >= canvas.height) return canvas.height;

  // Preferred: cut in the middle of the leading between the last line that fits
  // and the first line that would cross the limit, so the whole overflowing line
  // moves to the next page and nothing is sliced.
  let bestLineBreakY = -1;
  let previousBottom = currentY;
  for (const band of lineBands) {
    if (band.bottom <= currentY) {
      previousBottom = Math.max(previousBottom, band.bottom);
      continue;
    }
    if (band.top > idealBreakY + 1) break;
    const cut = Math.max(
      previousBottom + 1,
      Math.floor((previousBottom + band.top) / 2)
    );
    if (cut > currentY + 4 && cut <= idealBreakY && cut > bestLineBreakY) {
      bestLineBreakY = cut;
    }
    previousBottom = Math.max(previousBottom, band.bottom);
  }
  if (bestLineBreakY > 0) {
    // The canvas can be a few pixels off from the measured DOM (font metrics,
    // 2x scale rounding), which used to slice the last line. Walk up to the
    // nearest blank pixel row so the cut is always in clear space.
    return ensureBlankBreakY(ctx, canvas.width, bestLineBreakY, currentY + 4);
  }

  // No text line under the limit (an image or an empty table row): cut on the
  // nearest blank pixel row instead.
  if (ctx) {
    const searchWindow = Math.min(160, Math.floor(maxPageCanvasHeight * 0.2));
    for (let offsetPx = 0; offsetPx <= searchWindow; offsetPx++) {
      const y = idealBreakY - offsetPx;
      if (y > currentY + 4 && isWhiteCanvasRow(ctx, canvas.width, y)) {
        return y;
      }
    }
  }

  // Last resort: the nearest block top, so the cut at least respects a row.
  let bestBreakY = -1;
  for (const range of unbreakableRanges) {
    const top = Math.floor(range.top) - 2;
    if (top <= currentY + 4) continue;
    if (top > idealBreakY) continue;
    if (top > bestBreakY) bestBreakY = top;
  }

  return bestBreakY > 0 ? bestBreakY : idealBreakY;
}

/**
 * Renders the A4 letterhead once as an image. jsPDF cannot shape Devanagari text
 * (matras and conjuncts break), so the browser renders the bilingual header and we
 * stamp the resulting image on every page instead.
 */
async function renderA4LetterheadImage(
  html2canvas: (el: HTMLElement, opt?: Record<string, unknown>) => Promise<HTMLCanvasElement>,
  printWidthMm: number
): Promise<{ dataUrl: string; heightMm: number } | null> {
  if (typeof document === "undefined") return null;

  const pxPerMm = 96 / 25.4;
  const widthPx = Math.round(printWidthMm * pxPerMm);

  const holder = document.createElement("div");
  holder.setAttribute("data-a4-letterhead", "true");
  holder.style.cssText = [
    "position:fixed",
    "left:-10000px",
    "top:0",
    `width:${widthPx}px`,
    "background:#ffffff",
    "color:#000000",
    'font-family:"Times New Roman","Nirmala UI","Noto Sans Devanagari","Mangal",serif',
    "text-align:right",
    "box-sizing:border-box",
    "padding:0 0 3px 0",
    "border-bottom:1px solid #000000",
    "line-height:1.25",
  ].join(";");
  holder.innerHTML =
    '<div style="font-size:12px;font-weight:700">Haryana Police (हरियाणा पुलिस)</div>' +
    '<div style="font-size:12px;font-weight:700">I.I.F.-I (एकीकृत जाँच फॉर्म-I)</div>';

  document.body.appendChild(holder);
  try {
    const canvas = await html2canvas(holder, {
      scale: 2,
      backgroundColor: "#ffffff",
      logging: false,
    });
    if (!canvas.width || !canvas.height) return null;
    return {
      dataUrl: canvas.toDataURL("image/png"),
      heightMm: (canvas.height / canvas.width) * printWidthMm,
    };
  } catch (err) {
    console.warn("A4 letterhead rendering failed:", err);
    return null;
  } finally {
    holder.remove();
  }
}

export async function buildA4ElementPdfDoc(
  elementOrId: HTMLElement | string,
  options?: { letterhead?: boolean }
): Promise<any | null> {
  if (typeof window === "undefined") return null;

  if (typeof elementOrId === "string" && elementOrId.trim().startsWith("<")) {
    return null;
  }

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Target element not found for PDF generation:", elementOrId);
    return null;
  }

  // Remove any stale html2pdf overlay if one exists
  document.querySelectorAll(".html2pdf__overlay").forEach((n) => n.remove());

  try {
    const html2canvasModule = (await import("html2canvas-pro")) as { default?: (el: HTMLElement, opt?: Record<string, unknown>) => Promise<HTMLCanvasElement> };
    const html2canvas = (html2canvasModule.default || html2canvasModule) as (el: HTMLElement, opt?: Record<string, unknown>) => Promise<HTMLCanvasElement>;
    const { jsPDF } = await import("jspdf");

    const elWidth = el.getBoundingClientRect().width || 850;
    const canvas = await html2canvas(el, {
      scale: 2.5,
      useCORS: true,
      logging: false,
      backgroundColor: "#ffffff",
      windowWidth: Math.max(1024, Math.ceil(elWidth)),
      onclone: (_doc: Document, clonedEl: HTMLElement) => {
        clonedEl.style.border = "none";
        clonedEl.style.boxShadow = "none";
      },
    });

    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 10;
    const printWidth = pageWidth - margin * 2;

    // Letterhead + page number are stamped on every page. The letterhead is an
    // image (bilingual, correctly shaped), so the content is pushed below it.
    const letterhead = options?.letterhead === false ? null : await renderA4LetterheadImage(html2canvas, printWidth);
    const letterheadY = 7;
    const letterheadHeight = letterhead?.heightMm ?? 0;
    // Page one carries the form's own heading inside the content, so it must not
    // also receive the stamped letterhead. Later pages are stamped instead.
    const stampedTop = letterheadHeight > 0 ? letterheadY + letterheadHeight + 3 : margin;
    const footerY = pageHeight - 6;
    const pageContentHeightMm = (pageNumber: number) =>
      pageHeight - (pageNumber === 0 ? margin : stampedTop) - 12;
    const pageCanvasHeight = (pageNumber: number) =>
      Math.floor((pageContentHeightMm(pageNumber) / printWidth) * canvas.width);

    const canvasScale = canvas.width / elWidth;
    const lineBands = collectTextLineBands(el, canvasScale);
    const unbreakableRanges = collectUnbreakableCanvasRanges(
      el,
      canvasScale,
      Math.floor(pageCanvasHeight(0) * 0.85)
    );
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = canvas.width;
    const sliceCtx = sliceCanvas.getContext("2d");

    let currentY = 0;
    let pageIndex = 0;

    while (currentY < canvas.height) {
      let breakY = findSafeCanvasBreakY(
        canvas,
        ctx,
        currentY,
        pageCanvasHeight(pageIndex),
        unbreakableRanges,
        lineBands
      );

      // Hard guarantee: the last row of every slice must be blank. If the cut
      // landed on ink (a line, a table border or a descender), walk it up until
      // the page ends in clear space — that is what moves the whole line to the
      // next page instead of slicing it in half.
      if (ctx) {
        const pageLimit = pageCanvasHeight(pageIndex);
        const floorY = currentY + Math.max(8, Math.floor(pageLimit * 0.4));
        let guard = 0;
        while (breakY > floorY && guard < 600) {
          if (isWhiteCanvasRow(ctx, canvas.width, breakY - 1)) break;
          breakY -= 1;
          guard += 1;
        }
      }

      const sliceHeight = Math.max(1, breakY - currentY);

      sliceCanvas.height = sliceHeight;
      if (sliceCtx) {
        sliceCtx.fillStyle = "#ffffff";
        sliceCtx.fillRect(0, 0, sliceCanvas.width, sliceHeight);
        sliceCtx.drawImage(
          canvas,
          0,
          currentY,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
      }

      const sliceImgData = sliceCanvas.toDataURL("image/png");
      const sliceHeightMm = (sliceHeight * printWidth) / canvas.width;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      const pageTop = pageIndex === 0 ? margin : stampedTop;
      pdf.addImage(sliceImgData, "PNG", margin, pageTop, printWidth, sliceHeightMm);
      if (letterhead && pageIndex > 0) {
        pdf.addImage(letterhead.dataUrl, "PNG", margin, letterheadY, printWidth, letterheadHeight);
      }

      currentY = breakY;
      pageIndex++;
    }

    // Page numbers are ASCII digits, so jsPDF's built-in font is enough here.
    const totalPages = pdf.getNumberOfPages();
    pdf.setFont("times", "normal");
    pdf.setFontSize(9);
    for (let page = 1; page <= totalPages; page += 1) {
      pdf.setPage(page);
      pdf.text(`${page} / ${totalPages}`, pageWidth / 2, footerY, { align: "center" });
    }
    pdf.setPage(totalPages);

    return pdf;
  } finally {
    document.querySelectorAll(".html2pdf__overlay").forEach((n) => n.remove());
  }
}

export async function downloadA4ElementAsPdf(
  elementOrId: HTMLElement | string,
  filename: string
): Promise<void> {
  if (typeof window === "undefined") return;

  if (typeof elementOrId === "string" && elementOrId.trim().startsWith("<")) {
    return downloadHtmlAsPdf(elementOrId, filename);
  }

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Target element not found for PDF download:", elementOrId);
    return;
  }

  try {
    const pdf = await buildA4ElementPdfDoc(el);
    if (!pdf) {
      printA4Element(el, filename);
      return;
    }
    pdf.save(`${filename.replace(/\.pdf$/i, "")}.pdf`);
  } catch (err) {
    console.error("Direct canvas/jsPDF download failed, falling back to print utility:", err);
    printA4Element(el, filename);
  }
}

/**
 * Same block-aware A4 pagination as the download button, but returns an object URL
 * so a modal can preview the exact PDF that will be downloaded. The old preview cut
 * one tall canvas at fixed heights, which sliced tables and address rows mid-way.
 */
export async function generateA4ElementPdfUrl(
  elementOrId: HTMLElement | string
): Promise<string | null> {
  if (typeof window === "undefined") return null;

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Target element not found for PDF preview:", elementOrId);
    return null;
  }

  try {
    const pdf = await buildA4ElementPdfDoc(el);
    if (!pdf) return null;
    const blob = pdf.output("blob") as Blob;
    return URL.createObjectURL(blob);
  } catch (err) {
    console.error("PDF preview generation failed:", err);
    return null;
  }
}

/**
 * Returns the standalone, fully styled HTML string of the given element.
 */
export function getA4DocumentHtml(
  elementOrId: HTMLElement | string,
  documentTitle?: string
): string {
  if (typeof window === "undefined") return "";

  const el =
    typeof elementOrId === "string"
      ? document.getElementById(elementOrId)
      : elementOrId;

  if (!el) {
    console.warn("Target element not found:", elementOrId);
    return "";
  }

  let stylesHtml = "";
  document.querySelectorAll("link[rel='stylesheet'], style").forEach((node) => {
    if (node.tagName.toLowerCase() === "style") {
      const text = node.textContent || "";
      if (text.includes("visibility: hidden") || text.includes("visibility:hidden")) {
        return;
      }
    }
    stylesHtml += node.outerHTML;
  });

  const title = documentTitle || "Police Legal Document";
  const cloned = preparePrintableClone(el);
  const contentHtml = cloned.outerHTML;

  return `<!DOCTYPE html>
<html lang="${document.documentElement.lang === "hi" ? "hi" : "en"}">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  ${stylesHtml}
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 15mm 15mm 15mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      background: #f8fafc;
      color: #000000;
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.6;
    }
    .a4-wrapper {
      max-width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      background: #ffffff;
      padding: 18mm 16mm;
      border: 1px solid #cbd5e1;
      box-shadow: 0 4px 12px rgba(0,0,0,0.06);
    }
    @media print {
      body {
        padding: 0 !important;
        background: #ffffff !important;
      }
      .a4-wrapper {
        border: none !important;
        box-shadow: none !important;
        padding: 0 !important;
        max-width: 100% !important;
        min-height: auto !important;
      }
      .no-print, [data-no-print] {
        display: none !important;
      }
    }
    #printable-gd-record {
      width: 100% !important;
      max-width: 100% !important;
      min-height: auto !important;
      margin: 0 auto !important;
      padding: 8mm 10mm !important;
      border: 1.5px solid #1e293b !important;
      box-shadow: none !important;
      background: #ffffff !important;
      font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, "Noto Serif Devanagari", serif !important;
      font-size: 11pt !important;
      line-height: 1.6 !important;
      box-sizing: border-box !important;
    }
    #printable-gd-record h1 {
      font-size: 18pt !important;
      font-weight: 700 !important;
      letter-spacing: 0.05em !important;
    }
    #printable-gd-record .font-serif {
      font-family: ui-serif, Georgia, Cambria, "Times New Roman", Times, "Noto Serif Devanagari", serif !important;
    }
    #printable-gd-record .font-sans {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
    }
    #printable-gd-record .font-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important;
    }
    #printable-gd-record .border-slate-400 {
      border-color: #64748b !important;
    }
    #printable-gd-record .border-slate-300 {
      border-color: #cbd5e1 !important;
    }
    #printable-gd-record .border-slate-900 {
      border-color: #0f172a !important;
    }
    #printable-gd-record .bg-slate-50 {
      background-color: #f8fafc !important;
    }
    #printable-gd-record .bg-white {
      background-color: #ffffff !important;
    }
    #printable-gd-record * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    table {
      border-collapse: collapse !important;
      width: 100% !important;
    }
    th, td {
      border-color: #000000 !important;
    }
  </style>
</head>
<body>
  <div class="a4-wrapper">
    ${contentHtml}
  </div>
</body>
</html>`;
}

/**
 * Converts an HTML document string into an A4 PDF data URL (`data:application/pdf;base64,...`)
 * for saving generated notices/documents as PDFs in the complaint docket.
 */
export async function generatePdfDataUrlFromHtml(
  htmlContent: string
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (typeof window === "undefined") {
    throw new Error("PDF generation is only available in the browser");
  }

  const allStyles = (htmlContent.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join("\n");
  const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : htmlContent;

  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-99999px";
  container.style.top = "0";
  container.style.width = "794px";
  container.style.backgroundColor = "#ffffff";
  container.style.color = "#0f172a";
  container.style.padding = "24px";
  container.style.boxSizing = "border-box";
  container.style.zIndex = "-9999";
  container.innerHTML = `${allStyles}${bodyContent}`;

  document.body.appendChild(container);
  try {
    const html2pdfModule = await import("html2pdf.js");
    const html2pdf = html2pdfModule.default || html2pdfModule;
    const worker = html2pdf()
      .set({
        margin: [10, 10, 10, 10],
        image: { type: "jpeg", quality: 0.96 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      })
      .from(container);

    const dataUrl: string = await worker.outputPdf("datauristring");
    const base64Part = dataUrl.split(",")[1] || "";
    const byteLength = Math.floor((base64Part.length * 3) / 4);
    const sizeKb = Math.max(1, Math.round(byteLength / 1024));
    return { dataUrl, sizeKb };
  } finally {
    container.remove();
  }
}

/**
 * Renders an HTML document string into an A4 PDF data URL using html2canvas-pro
 * (which understands Tailwind v4 `lab()` / `oklch()` colours that html2pdf's
 * bundled html2canvas rejects). Used to save filled proformas as PDF files.
 */
export async function generateHtmlAsPdfDataUrl(
  htmlContent: string
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (typeof window === "undefined") {
    throw new Error("PDF generation is only available in the browser");
  }

  const allStyles = (htmlContent.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || []).join("\n");
  const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const bodyContent = bodyMatch ? bodyMatch[1] : htmlContent;

  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.left = "-99999px";
  container.style.top = "0";
  container.style.width = "794px";
  container.style.backgroundColor = "#ffffff";
  container.style.color = "#0f172a";
  container.style.padding = "20px";
  container.style.boxSizing = "border-box";
  container.style.zIndex = "-9999";
  container.innerHTML = `${allStyles}${bodyContent}`;
  document.body.appendChild(container);

  try {
    // Reuse the block-aware A4 pagination used by the official document PDFs:
    // it breaks between rows/lines instead of slicing through a signature row.
    const pdf = await buildA4ElementPdfDoc(container, { letterhead: false });
    if (!pdf) throw new Error("PDF render failed");
    const dataUrl: string = pdf.output("datauristring");
    const base64Part = dataUrl.split(",")[1] || "";
    const byteLength = Math.floor((base64Part.length * 3) / 4);
    return { dataUrl, sizeKb: Math.max(1, Math.round(byteLength / 1024)) };
  } finally {
    container.remove();
  }
}


