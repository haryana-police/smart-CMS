"use client";

import { useEffect } from "react";

/**
 * App-wide table tools.
 *
 * Every data table that is rendered anywhere in the app gets the same two
 * conveniences the FIR / Complaints registers already have:
 *   • a per-column search box in the header (filters rows client-side), and
 *   • draggable column headers so the column order can be changed.
 *
 * Implemented as a single DOM layer (mounted once from AppShell) instead of
 * rewriting every table component, so new tables inherit it automatically.
 *
 * Tables with merged cells (rowspan / colspan) and printable/paper sheets are
 * left untouched — reordering or filtering those would corrupt their layout.
 */

const ENHANCED = "tableTools";
const ORIGINAL = "ttOrig";
const QUERY = "ttQuery";
const ORDER_KEY = "cms-table-column-order:";

const EXCLUDED_ANCESTOR =
  ".a4-sheet, .printable-content, #cms-printable-fir, #zimni-printable-canvas, .gd-print-area, .gd-register-table, [id^='printable-']";

const tableState = new WeakMap<HTMLTableElement, { perm?: number[] }>();

function labelOf(th: HTMLTableCellElement) {
  return (th.textContent || "").replace(/\s+/g, " ").trim();
}

function orderStorageKey(labels: string[]) {
  return ORDER_KEY + labels.join("|").slice(0, 400);
}

function cellAt(row: HTMLTableRowElement, index: number) {
  const cells = Array.from(row.children).filter(
    (el): el is HTMLTableCellElement => el.tagName === "TD" || el.tagName === "TH"
  );
  return cells[index] ?? null;
}

function applyRowFilters(table: HTMLTableElement) {
  const thead = table.tHead;
  if (!thead || !thead.rows[0]) return;
  const headers = Array.from(thead.rows[0].children).filter(
    (el): el is HTMLTableCellElement => el.tagName === "TH"
  );

  const active = headers
    .map((th, index) => ({ index, query: (th.dataset[QUERY] || "").trim().toLowerCase() }))
    .filter((entry) => entry.query.length > 0);

  for (const body of Array.from(table.tBodies)) {
    for (const row of Array.from(body.rows)) {
      let visible = true;
      for (const { index, query } of active) {
        const cell = cellAt(row, index);
        const text = (cell?.textContent || "").replace(/\s+/g, " ").toLowerCase();
        if (!text.includes(query)) {
          visible = false;
          break;
        }
      }
      if (visible) {
        if (row.dataset.tableToolsHidden === "1") {
          row.style.display = row.dataset.tableToolsPrevDisplay || "";
          row.removeAttribute("data-table-tools-hidden");
        }
      } else if (row.dataset.tableToolsHidden !== "1") {
        row.dataset.tableToolsPrevDisplay = row.style.display;
        row.style.display = "none";
        row.dataset.tableToolsHidden = "1";
      }
    }
  }
}

function reorderColumns(table: HTMLTableElement, order: number[]) {
  const thead = table.tHead;
  if (!thead || !thead.rows[0]) return;
  const row = thead.rows[0];
  const ths = Array.from(row.children).filter(
    (el): el is HTMLTableCellElement => el.tagName === "TH"
  );
  if (ths.length !== order.length) return;

  const positioned = new Map<number, HTMLTableCellElement>();
  ths.forEach((th) => positioned.set(Number(th.dataset[ORIGINAL] ?? 0), th));
  if (order.some((n) => !positioned.has(n))) return;

  for (const n of order) row.appendChild(positioned.get(n)!);

  for (const body of Array.from(table.tBodies)) {
    for (const tr of Array.from(body.rows)) {
      const cells = Array.from(tr.children).filter(
        (el): el is HTMLTableCellElement => el.tagName === "TD" || el.tagName === "TH"
      );
      if (cells.length !== order.length) continue;
      for (const n of order) tr.appendChild(cells[n]);
    }
  }
}

function enhance(table: HTMLTableElement) {
  if (table.dataset[ENHANCED] === "on" || table.dataset[ENHANCED] === "off") return;
  if (table.closest(EXCLUDED_ANCESTOR)) return;

  const thead = table.tHead;
  if (!thead || thead.rows.length !== 1) return;
  const headerRow = thead.rows[0];
  const ths = Array.from(headerRow.children).filter(
    (el): el is HTMLTableCellElement => el.tagName === "TH"
  );
  if (ths.length < 2) return;
  // Merged cells would break index-based filtering/reordering.
  const merged = table.querySelector("th[rowspan], th[colspan], td[rowspan], td[colspan]");
  if (merged) return;
  // Tables that already implement their own column tools.
  if (table.querySelector("[data-column-search-box]")) return;

  table.dataset[ENHANCED] = "on";

  const labels = ths.map(labelOf);
  const storageKey = orderStorageKey(labels);

  ths.forEach((th, index) => {
    th.dataset[ORIGINAL] = String(index);
    th.draggable = true;
    th.style.position = "relative";

    // Keep the existing header content intact while adding the tools.
    const content = document.createElement("span");
    content.className = "tt-content";
    content.style.display = "inline-flex";
    content.style.alignItems = "center";
    content.style.gap = "4px";
    while (th.firstChild) content.appendChild(th.firstChild);

    const tools = document.createElement("span");
    tools.className = "tt-tools";
    tools.style.display = "inline-flex";
    tools.style.alignItems = "center";
    tools.style.gap = "2px";
    tools.style.marginLeft = "4px";
    tools.style.verticalAlign = "middle";

    const grip = document.createElement("span");
    grip.title = "Drag to move this column";
    grip.textContent = "⠿";
    grip.style.cssText = "cursor:grab;font-size:10px;opacity:.55;padding:0 1px";
    grip.addEventListener("mousedown", (event) => event.stopPropagation());

    // Clicking the column name itself opens the search box (same behaviour as
    // the FIR register headers); no separate search icon is shown.
    content.title = "Click to search this column";
    content.style.cursor = "pointer";
    content.addEventListener("click", (event) => {
      const target = event.target as HTMLElement;
      if (target.closest("button, a, input, select, textarea")) return;
      event.stopPropagation();
      openSearch(th, table);
    });

    tools.append(grip);
    content.append(tools);
    th.appendChild(content);

    // Drag & drop reordering.
    th.addEventListener("dragstart", (event) => {
      if (!event.dataTransfer) return;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", String(th.dataset[ORIGINAL]));
      th.style.opacity = "0.5";
    });
    th.addEventListener("dragend", () => {
      th.style.opacity = "";
    });
    th.addEventListener("dragover", (event) => {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    });
    th.addEventListener("drop", (event) => {
      event.preventDefault();
      const from = Number(event.dataTransfer?.getData("text/plain"));
      const target = Number(th.dataset[ORIGINAL]);
      if (!Number.isFinite(from) || !Number.isFinite(target) || from === target) return;

      const current = Array.from(headerRow.children)
        .filter((el): el is HTMLTableCellElement => el.tagName === "TH")
        .map((el) => Number(el.dataset[ORIGINAL]));
      const fromPos = current.indexOf(from);
      const toPos = current.indexOf(target);
      if (fromPos < 0 || toPos < 0) return;
      current.splice(fromPos, 1);
      current.splice(toPos, 0, from);
      reorderColumns(table, current);
      try {
        localStorage.setItem(storageKey, JSON.stringify(current));
      } catch {
        /* storage full / disabled — order simply won't persist */
      }
      applyRowFilters(table);
    });
  });

  // Restore a previously saved order.
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (Array.isArray(saved) && saved.length === ths.length) {
      reorderColumns(table, saved.map(Number));
    }
  } catch {
    /* ignore malformed storage */
  }

  tableState.set(table, {});
}

function openSearch(th: HTMLTableCellElement, table: HTMLTableElement) {
  const existing = th.querySelector<HTMLInputElement>("input.tt-search");
  if (existing) {
    existing.focus();
    return;
  }
  const input = document.createElement("input");
  input.type = "text";
  input.className = "tt-search";
  input.placeholder = "Search…";
  input.value = th.dataset[QUERY] || "";
  // Open the input over the column name itself (same idea as the FIR register
  // headers) instead of hanging it under the header over the first data row.
  input.style.cssText =
    "position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);z-index:40;width:100%;height:22px;padding:0 6px;font-size:11px;line-height:20px;" +
    "font-weight:700;color:#0f172a;background:#ffffff;border:1px solid #94a3b8;border-radius:4px;box-shadow:0 1px 4px rgba(15,23,42,.3)";

  input.addEventListener("input", () => {
    th.dataset[QUERY] = input.value;
    applyRowFilters(table);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      input.blur();
      input.remove();
      if (!(th.dataset[QUERY] || "").trim()) applyRowFilters(table);
    }
  });
  input.addEventListener("blur", () => {
    // Keep the filter active but hide the box, like the register headers do.
    window.setTimeout(() => input.remove(), 150);
  });
  input.addEventListener("mousedown", (event) => event.stopPropagation());
  input.addEventListener("click", (event) => event.stopPropagation());

  th.appendChild(input);
  input.focus();
  input.select();
}

export function GlobalTableTools() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const scan = () => {
      document
        .querySelectorAll<HTMLTableElement>("table")
        .forEach((table) => enhance(table));
    };

    scan();
    let timer: number | undefined;
    const observer = new MutationObserver(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(scan, 200);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return null;
}
