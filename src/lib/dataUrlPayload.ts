/**
 * Decode a `data:<mime>;...` URL payload into raw bytes.
 *
 * The CMS stores uploaded files as `;base64` data URLs but generated documents
 * (complaint docket, intake proforma, ...) as percent-encoded ones:
 *   data:text/html;charset=utf-8,${encodeURIComponent(html)}
 *
 * Base64-decoding a percent-encoded payload silently produces garbage bytes,
 * which breaks SHA-256 verification and serves corrupt downloads. This helper
 * mirrors the decoding used by the evidence processing route.
 */
export function decodeDataUrlPayload(dataUrl: string): Buffer {
  const commaIndex = dataUrl.indexOf(",");
  const meta = commaIndex === -1 ? "" : dataUrl.slice(0, commaIndex);
  const payload = commaIndex === -1 ? dataUrl : dataUrl.slice(commaIndex + 1);
  if (/;[ \t]*base64/i.test(meta)) return Buffer.from(payload, "base64");
  if (payload.includes("%")) {
    try {
      return Buffer.from(decodeURIComponent(payload), "utf-8");
    } catch {
      return Buffer.from(payload, "utf-8");
    }
  }
  if (!/^[A-Za-z0-9+/=\s]*$/.test(payload)) return Buffer.from(payload, "utf-8");
  return Buffer.from(payload, "base64");
}
