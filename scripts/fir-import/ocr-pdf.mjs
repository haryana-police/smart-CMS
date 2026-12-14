// Render each page of an IIF-1 FIR PDF to PNG and OCR it with Tesseract.
// The text layer of these legacy-font CCTNS PDFs garbles Devanagari, so OCR
// supplies the Hindi text while the text layer keeps the English/numeric
// fields authoritative.
//
// CLI: node scripts/fir-import/ocr-pdf.mjs <pdf> <outdir> [--scale 4.17] [--psm 3]
// Library: import { ocrPdf } from "./ocr-pdf.mjs";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { getDocumentProxy, renderPageAsImage } from "unpdf";

export function resolveTesseractExe() {
  return process.env.TESSERACT_EXE
    || "C:\\Program Files\\Tesseract-OCR\\tesseract.exe";
}

export function resolveTessdataPrefix() {
  return process.env.TESSDATA_PREFIX
    || path.join(process.cwd(), "installers", "tessdata");
}

export async function ocrPdf(pdfPath, outDir, { scale = 4.17, psm = "3", quiet = false, reuse = false } = {}) {
  const cacheFile = path.join(outDir, "ocr.txt");
  if (reuse) {
    const cached = await readFile(cacheFile, "utf8").catch(() => "");
    if (cached.trim()) return { pageCount: 0, ocrText: cached };
  }
  const tesseract = resolveTesseractExe();
  const tesseractReady = await readFile(tesseract).then(() => true).catch(() => false);
  if (!tesseractReady) throw new Error(`Tesseract not found at: ${tesseract}`);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  const buffer = await readFile(pdfPath);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const pageCount = pdf.numPages;

  for (let page = 1; page <= pageCount; page++) {
    const png = await renderPageAsImage(pdf, page, {
      scale,
      format: "png",
      canvasImport: () => import("@napi-rs/canvas"),
    });
    const imagePath = path.join(outDir, `page-${page}.png`);
    await writeFile(imagePath, png);
    const base = path.join(outDir, `page-${page}`);
    const result = spawnSync(
      tesseract,
      [imagePath, base, "-l", "hin+eng", "--psm", psm],
      {
        stdio: "ignore",
        windowsHide: true,
        env: { ...process.env, TESSDATA_PREFIX: resolveTessdataPrefix() },
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`tesseract failed on page ${page} (exit ${result.status})`);
    if (!quiet) {
      const text = await readFile(`${base}.txt`, "utf8").catch(() => "");
      console.log(`[ocr-pdf] page ${page}/${pageCount}: ${text.trim().length} chars`);
    }
  }

  let combined = "";
  for (let page = 1; page <= pageCount; page++) {
    const pageText = await readFile(path.join(outDir, `page-${page}.txt`), "utf8").catch(() => "");
    combined += `\n===== OCR page ${page} =====\n${pageText}`;
  }
  await writeFile(path.join(outDir, "ocr.txt"), combined, "utf8");
  return { pageCount, ocrText: combined };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const args = process.argv.slice(2);
  const pdfPath = args[0];
  const outDir = args[1];
  if (!pdfPath || !outDir) {
    console.error("Usage: node scripts/fir-import/ocr-pdf.mjs <pdf> <outdir> [--scale 4.17] [--psm 3]");
    process.exit(1);
  }
  const scaleArg = (() => {
    const i = args.indexOf("--scale");
    return i >= 0 ? Number(args[i + 1]) : 4.17;
  })();
  const psm = (() => {
    const i = args.indexOf("--psm");
    return i >= 0 ? String(args[i + 1]) : "3";
  })();
  const { pageCount } = await ocrPdf(pdfPath, outDir, { scale: scaleArg, psm });
  console.log(`[ocr-pdf] wrote ${path.join(outDir, "ocr.txt")} (${pageCount} pages)`);
}

// Keep fileURLToPath referenced for future CLI extensions (no unused-import lint noise).
void fileURLToPath;
