// Quick test: dump parsed text-layer fields for the given FIR PDFs.
// Usage: node scripts/fir-import/test-parse.mjs <pdf> [<pdf> ...]
import { readFile } from "node:fs/promises";
import { extractText, getDocumentProxy } from "unpdf";
import { parseTextLayer } from "./parse-iif1.mjs";

for (const filePath of process.argv.slice(2)) {
  const buffer = await readFile(filePath);
  const pdf = await getDocumentProxy(new Uint8Array(buffer));
  const { text } = await extractText(pdf, { mergePages: true });
  const parsed = parseTextLayer(text);
  const { raw, ...fields } = parsed;
  console.log(`\n===== ${filePath.split("\\").pop()} =====`);
  console.log(JSON.stringify(fields, null, 2));
}
