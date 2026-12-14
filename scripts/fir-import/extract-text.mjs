// Dump the text layer of IIF-1 FIR PDFs for parser development.
// Usage: node scripts/fir-import/extract-text.mjs <pdf> [<pdf> ...]
import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";

const paths = process.argv.slice(2);
if (!paths.length) {
  console.error("Usage: node scripts/fir-import/extract-text.mjs <pdf> [<pdf> ...]");
  process.exit(1);
}

for (const filePath of paths) {
  const buffer = await readFile(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  console.log(`===== ${filePath} (${totalPages} pages) =====`);
  text.forEach((pageText, index) => {
    console.log(`----- page ${index + 1} -----`);
    console.log(pageText);
  });
}
