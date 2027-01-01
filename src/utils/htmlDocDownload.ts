import type { ComplaintDocumentItem } from "@/types";

type HtmlDocLike = Pick<ComplaintDocumentItem, "fileName" | "dataUrl" | "fileUrl" | "contentHtml">;

/** Decode a `data:text/html,...` URL (percent-encoded or base64) to its HTML string. */
export function decodeHtmlDataUrl(dataUrl?: string): string | null {
  if (!dataUrl || !/^data:text\/html/i.test(dataUrl)) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const meta = dataUrl.slice(0, comma);
  const payload = dataUrl.slice(comma + 1);
  if (/;\s*base64/i.test(meta)) {
    try {
      const bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes);
    } catch {
      return null;
    }
  }
  try {
    return decodeURIComponent(payload);
  } catch {
    return payload;
  }
}

/** HTML source when the document's bytes are an HTML document (generated docket/proforma etc.). */
export function htmlSourceOfDocument(doc: HtmlDocLike): string | null {
  if (doc.contentHtml && doc.contentHtml.trim()) return doc.contentHtml;
  return decodeHtmlDataUrl(doc.dataUrl) ?? decodeHtmlDataUrl(doc.fileUrl);
}

/**
 * True for generated documents that are really HTML but named `*.pdf`
 * (e.g. `Registered_Complaint_*.pdf`). Saving those bytes verbatim gives a
 * `.pdf` file containing HTML, which Chrome's PDF viewer refuses to open
 * ("Failed to load PDF document").
 */
export function isHtmlBackedPdfDocument(doc: HtmlDocLike): boolean {
  if (!/\.pdf$/i.test(doc.fileName || "")) return false;
  if (doc.contentHtml && doc.contentHtml.trim()) return true;
  return !!decodeHtmlDataUrl(doc.dataUrl) || !!decodeHtmlDataUrl(doc.fileUrl);
}

/**
 * Render an HTML-backed PDF document to a genuine PDF and download it with the
 * same A4 print pipeline the app already uses for receipts/reports.
 * Returns false when the document is not HTML-backed (caller falls back to the
 * normal byte download).
 */
export async function downloadHtmlBackedPdfDocument(doc: HtmlDocLike): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const html = htmlSourceOfDocument(doc);
  if (!html) return false;
  const name = (doc.fileName || "document.pdf").replace(/\.(pdf|html?)$/i, "") + ".pdf";
  const { downloadHtmlAsPdf } = await import("@/utils/printElement");
  await downloadHtmlAsPdf(html, name);
  return true;
}
