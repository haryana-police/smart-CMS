"""Render every page of a PDF to PNG (300 dpi) and dump its text layer.

Used by scripts/fir-import/import-missing-2024.mjs: unpdf supplies the text
layer, PyMuPDF renders page images that tesseract.js OCRs for the Hindi fields.

Usage: python scripts/fir-import/render-pages.py <pdf> <outdir> [dpi]
Writes page-1.png ... page-N.png and returns {"pages": N, "text": "..."} on stdout.
"""
import json
import sys
from pathlib import Path

import pymupdf


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: render-pages.py <pdf> <outdir> [dpi]", file=sys.stderr)
        return 2
    pdf_path = Path(sys.argv[1])
    out_dir = Path(sys.argv[2])
    dpi = int(sys.argv[3]) if len(sys.argv) > 3 else 300
    out_dir.mkdir(parents=True, exist_ok=True)

    doc = pymupdf.open(str(pdf_path))
    text = "\n".join(page.get_text() for page in doc)
    pages = 0
    for index in range(doc.page_count):
        pix = doc.load_page(index).get_pixmap(dpi=dpi)
        pix.save(str(out_dir / f"page-{index + 1}.png"))
        pages += 1
    doc.close()

    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"pages": pages, "text": text}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
