import { apiAccess } from "@/lib/apiSecurity";
import {
  readComplaintAttachmentDataUrl,
  readComplaintAttachmentMetadata,
  readComplaintForAttachmentAccess,
} from "@/services/complaintAttachmentStore";
import { canViewComplaint } from "@/utils/complaintPermissions";

export const runtime = "nodejs";

type DecodedAttachment = {
  bytes: Buffer;
  contentType: string;
};

function decodeDataUrl(dataUrl: string, fallbackType: string): DecodedAttachment | null {
  if (!dataUrl.startsWith("data:")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;

  const parts = dataUrl.slice(5, comma).split(";");
  const mediaType = parts[0]?.trim() || fallbackType || "application/octet-stream";
  const isBase64 = parts.some((part) => part.trim().toLowerCase() === "base64");
  const charset = parts
    .map((part) => part.trim())
    .find((part) => part.toLowerCase().startsWith("charset="))
    ?.slice("charset=".length);
  const encoded = dataUrl.slice(comma + 1);

  let body = encoded;
  if (!isBase64) {
    try {
      body = decodeURIComponent(encoded);
    } catch {
      // Preserve the original payload if a legacy attachment has a malformed escape.
    }
  }

  const bytes = isBase64
    ? Buffer.from(encoded.replace(/\s+/g, ""), "base64")
    : Buffer.from(body, "utf8");
  return {
    bytes,
    contentType: charset ? `${mediaType}; charset=${charset}` : mediaType,
  };
}

function contentDisposition(fileName: string, download: boolean): string {
  const clean = (fileName || "attachment").replace(/[\r\n"]/g, "_");
  const ascii = clean.replace(/[^\x20-\x7E]/g, "_");
  const encoded = encodeURIComponent(clean).replace(/['()]/g, (char) =>
    `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

function parseRange(value: string | null, total: number): { start: number; end: number } | null | "invalid" {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!match) return "invalid";
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return "invalid";

  if (!rawStart) {
    const suffixLength = Number(rawEnd);
    if (!Number.isInteger(suffixLength) || suffixLength <= 0) return "invalid";
    return { start: Math.max(0, total - suffixLength), end: total - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Number(rawEnd) : total - 1;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= total ||
    end < start
  ) {
    return "invalid";
  }
  return { start, end: Math.min(end, total - 1) };
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string; attachmentId: string }> },
) {
  const user = await apiAccess(req);
  if (user instanceof Response) return user;

  try {
    const { id, attachmentId } = await context.params;
    const complaintId = decodeURIComponent(id || "").trim();
    const normalizedAttachmentId = decodeURIComponent(attachmentId || "").trim();
    if (!complaintId || !normalizedAttachmentId) {
      return Response.json({ error: "Complaint and attachment ids are required." }, { status: 400 });
    }

    const complaint = await readComplaintForAttachmentAccess(complaintId);
    if (!complaint) return Response.json({ error: "Complaint not found." }, { status: 404 });
    if (!canViewComplaint(user, complaint).allowed) {
      return Response.json({ error: "Access denied for this complaint attachment." }, { status: 403 });
    }

    const dataUrl = await readComplaintAttachmentDataUrl(complaintId, normalizedAttachmentId);
    if (!dataUrl) {
      return Response.json({ error: "Attachment not found." }, { status: 404 });
    }
    if (/^https?:\/\//i.test(dataUrl)) return Response.redirect(dataUrl, 302);

    const metadata = await readComplaintAttachmentMetadata(complaintId, normalizedAttachmentId);
    const decoded = decodeDataUrl(dataUrl, metadata?.type || "application/octet-stream");
    if (!decoded?.bytes.length) {
      return Response.json({ error: "Attachment data is invalid." }, { status: 422 });
    }

    const total = decoded.bytes.length;
    const range = parseRange(req.headers.get("range"), total);
    if (range === "invalid") {
      return new Response(null, {
        status: 416,
        headers: { "Content-Range": `bytes */${total}` },
      });
    }

    const download = new URL(req.url).searchParams.get("download") === "1";
    const headers = new Headers({
      "Content-Type": decoded.contentType,
      "Content-Disposition": contentDisposition(metadata?.name || normalizedAttachmentId, download),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    });

    if (range) {
      const chunk = decoded.bytes.subarray(range.start, range.end + 1);
      headers.set("Content-Range", `bytes ${range.start}-${range.end}/${total}`);
      headers.set("Content-Length", String(chunk.length));
      return new Response(new Uint8Array(chunk).buffer, { status: 206, headers });
    }

    headers.set("Content-Length", String(total));
    return new Response(new Uint8Array(decoded.bytes).buffer, { status: 200, headers });
  } catch {
    return Response.json({ error: "Complaint attachment could not be loaded." }, { status: 503 });
  }
}
