import { readEvidenceStore } from "@/services/processedEvidenceStore";
import { canReadCaseEvidence } from "@/services/evidenceCaseAccess";
import { apiAccess } from "@/lib/apiSecurity";
import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { createHash } from "node:crypto";
import { UniversalEvidenceRecord } from "@/types/evidence";
import { decodeDataUrlPayload } from "@/lib/dataUrlPayload";

const STORAGE_ROOT = path.join(process.cwd(), "prisma", "storage", "evidence");
const ORIGINAL_STORAGE_DIR = path.join(STORAGE_ROOT, "original");
const COMPRESSED_STORAGE_DIR = path.join(STORAGE_ROOT, "compressed");

/** RFC 6266 attachment header: ASCII fallback + UTF-8 filename* (keeps spaces/unicode intact). */
function contentDispositionAttachment(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}



export async function GET(req: NextRequest) {
  const apiUser = await apiAccess(req); if (apiUser instanceof Response) return apiUser;

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    const sha256 = searchParams.get("sha256");
    const type = (searchParams.get("type") || "original").toLowerCase(); // 'original' | 'compressed'

    if (!id && !sha256) {
      return NextResponse.json({ error: "Missing evidence id or sha256 hash parameter." }, { status: 400 });
    }

    const store = await readEvidenceStore();
    const matches = store.filter((r) => ((!!id && (r.id === id || r.fileId === id)) || (!!sha256 && r.rawDocument?.sha256Hash === sha256)));

    let record: UniversalEvidenceRecord | undefined;
    for (const candidate of matches) {
      if (await canReadCaseEvidence(apiUser, candidate)) { record = candidate; break; }
    }
    if (!record) {
      return NextResponse.json({ error: "Evidence record not found in system." }, { status: 404 });
    }


    const origFileName = record.rawDocument.fileName || "evidence_document.bin";
    const mimeType = record.rawDocument.mimeType || record.rawDocument.fileType || "application/octet-stream";
    const originalHash = record.rawDocument.sha256Hash || "";

    // 1. Authoritative Original Download
    if (type === "original" || !record.compression || record.compression.status !== "VERIFIED_LOSSLESS") {
      let origBuf: Buffer | null = null;

      // Check disk storage first
      if (originalHash) {
        const cleanName = origFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        const diskPath = path.join(ORIGINAL_STORAGE_DIR, `${originalHash.substring(0, 16)}_${cleanName}`);
        if (fs.existsSync(diskPath)) {
          origBuf = fs.readFileSync(diskPath);
        }
      }

      // Check dataUrl (handles both `;base64` uploads and percent-encoded generated documents)
      if (!origBuf && record.rawDocument.dataUrl && record.rawDocument.dataUrl.includes(",")) {
        origBuf = decodeDataUrlPayload(record.rawDocument.dataUrl);
      }

      if (!origBuf) {
        return NextResponse.json({ error: "Original file content could not be located." }, { status: 404 });
      }

      // Legacy records may have no stored hash — bytes still served, verification skipped.
      if (originalHash && createHash('sha256').update(origBuf).digest('hex') !== originalHash.toLowerCase()) {
        return NextResponse.json({error:'Original evidence failed SHA-256 verification.'},{status:409});
      }

      return new NextResponse(new Uint8Array(origBuf), {
        status: 200,
        headers: {
          "Content-Type": mimeType,
          "Content-Disposition": contentDispositionAttachment(origFileName),
          "Content-Length": origBuf.length.toString(),
          "X-Evidence-Type": "AUTHORITATIVE_ORIGINAL",
          "X-Evidence-SHA256": originalHash,
          "X-Evidence-Case": encodeURIComponent(record.caseNumber || record.caseId || "N/A"),
          "Cache-Control": "private, no-store",
        },
      });
    }

    // 2. Verified Lossless Compressed Download
    const cleanName = origFileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const compMethod = record.compression.compressionMethod;
    const compExt = compMethod === "SHARP_LOSSLESS_PNG" ? ".png" : compMethod === "SHARP_LOSSLESS_WEBP" ? ".webp" : ".br";
    const compDiskPath = path.join(COMPRESSED_STORAGE_DIR, `${originalHash.substring(0, 16)}_${cleanName}${compExt}`);

    let compBuf: Buffer | null = null;
    if (fs.existsSync(compDiskPath)) {
      compBuf = fs.readFileSync(compDiskPath);
    }

    if (!compBuf) {
      return NextResponse.json({error:"Verified compressed copy is unavailable. Download the original or rerun compression."},{status:404});
    }
    if (createHash('sha256').update(compBuf).digest('hex') !== record.compression.compressedSha256?.toLowerCase()) {
      return NextResponse.json({error:'Compressed evidence failed SHA-256 verification.'},{status:409});
    }
    // Determine download filename and content type
    let downloadFileName = `${path.parse(origFileName).name}.lossless${compExt}`;
    let compMime = mimeType;
    if (compExt === ".br") compMime = "application/x-brotli";
    else if (compExt === ".webp") compMime = "image/webp";
    else if (compExt === ".png") compMime = "image/png";

    return new NextResponse(new Uint8Array(compBuf), {
      status: 200,
      headers: {
        "Content-Type": compMime,
        "Content-Disposition": contentDispositionAttachment(downloadFileName),
        "Content-Length": compBuf.length.toString(),
        "X-Evidence-Type": "VERIFIED_LOSSLESS_COMPRESSED",
        "X-Evidence-Original-SHA256": originalHash,
        "X-Evidence-Compressed-SHA256": record.compression.compressedSha256 || "",
        "X-Space-Saved-Percent": `${record.compression.savedPercentage}%`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err: any) {
    console.error("[EvidenceDownloadAPI] Error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
