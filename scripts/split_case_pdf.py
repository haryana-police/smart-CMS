"""
Offline Haryana Police Case PDF Splitter using Tesseract OCR (hin + eng) + PyMuPDF.

Usage:
    python scripts/split_case_pdf.py <input_pdf_path> <output_dir>
"""

import io
import json
import os
import sys
import fitz
import pytesseract
from PIL import Image, ImageOps

TESSERACT_CMD = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
if os.path.exists(TESSERACT_CMD):
    pytesseract.pytesseract.tesseract_cmd = TESSERACT_CMD


SECTION_RULES = [
    (
        "Final Form / Chargesheet",
        [
            "FINAL FORM", "173", "CHARGE SHEET", "CHARGESHEET", "CHALLAN",
            "अंतिम रिपोर्ट", "चालान", "धारा 173",
        ],
    ),
    (
        "FIR",
        [
            "FIRST INFORMATION REPORT", "F.I.R", "FIR NO", "154 CR",
            "प्रथम सूचना रिपोर्ट", "एफ.आई.आर",
        ],
    ),
    (
        "Fard Jamatalashi / Personal Search",
        [
            "JAMATALASHI", "PERSONAL SEARCH", "FARD JAMATALASHI",
            "जमातलाशी", "फर्द जमातलाशी", "तलाशी",
        ],
    ),
    (
        "Zimni / Case Diary",
        [
            "CASE DIARY", "ZIMNI", "JIMNI", "172",
            "ज़िमनी", "जिमनी", "केस डायरी", "दैनिकी",
        ],
    ),
    (
        "Statement (161 CrPC)",
        [
            "161", "STATEMENT OF WITNESS", "STMT",
            "बयान", "धारा 161", "गवाह",
        ],
    ),
    (
        "Seizure / Recovery Memo",
        [
            "SEIZURE", "RECOVERY", "FARD BARAMADGI", "TAKES INTO POSSESSION",
            "बरामदगी", "फर्द बरामदगी", "कब्जा पुलिस",
        ],
    ),
    (
        "Arrest / Bail Memo",
        [
            "ARREST MEMO", "ARREST", "BAIL", "SURETY",
            "गिरफ्तारी", "फर्द गिरफ्तारी", "जमानत",
        ],
    ),
    (
        "Site Plan (Naksha Mauka)",
        [
            "SITE PLAN", "NAKSHA", "नक्शा मौका", "नक़्शा मौका",
        ],
    ),
    (
        "Medical / MLR Report",
        [
            "MLR", "MEDICAL", "POSTMORTEM", "DOCTOR", "HOSPITAL",
            "मेडिकल", "पोस्टमार्टम", "चिकित्सा",
        ],
    ),
    (
        "Court Order / Notice",
        [
            "COURT", "MAGISTRATE", "ORDER", "SUMMON", "WARRANT",
            "न्यायालय", "अदालत", "आदेश", "समन", "वारंट",
        ],
    ),
]


def preprocess_for_ocr(img: Image.Image) -> Image.Image:
    gray = ImageOps.grayscale(img)
    contrasted = ImageOps.autocontrast(gray, cutoff=2)
    return contrasted.point(lambda p: 255 if p > 170 else 0)


def classify_text(text: str):
    # Only check the top 6 non-empty lines (headings) to avoid body-text false positives
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()][:6]
    heading_text = "\n".join(lines)
    upper = heading_text.upper()
    for section_name, keywords in SECTION_RULES:
        for kw in keywords:
            if kw in upper or kw in heading_text:
                return section_name
    return None


def split_pdf(input_pdf: str, output_dir: str, lang: str = "hin+eng"):
    os.makedirs(output_dir, exist_ok=True)
    doc = fitz.open(input_pdf)
    total = len(doc)
    print(f"Scanning {total} pages with Tesseract ({lang})...", flush=True)

    current = "Cover / Index"
    start = 1
    groups = []

    for i, page in enumerate(doc):
        rect = page.rect
        clip = fitz.Rect(0, 0, rect.width, rect.height * 0.40)
        pix = page.get_pixmap(dpi=220, clip=clip)
        img = preprocess_for_ocr(Image.open(io.BytesIO(pix.tobytes("png"))))
        try:
            text = pytesseract.image_to_string(img, lang=lang)
        except pytesseract.TesseractError:
            text = pytesseract.image_to_string(img, lang="eng")

        sec = classify_text(text)
        if sec and sec != current:
            if start <= i:
                groups.append((start, i, current))
            current = sec
            start = i + 1

        if (i + 1) % 20 == 0 or i == total - 1:
            print(f"Processed {i + 1}/{total} pages", flush=True)

    if start <= total:
        groups.append((start, total, current))

    manifest = []
    for idx, (s, e, sec_name) in enumerate(groups, 1):
        safe = (
            sec_name.lower()
            .replace("/", "_")
            .replace(" ", "_")
            .replace("(", "")
            .replace(")", "")
        )
        while "__" in safe:
            safe = safe.replace("__", "_")
        fname = f"{idx:02d}_{safe}_p{s}_{e}.pdf"
        out_path = os.path.join(output_dir, fname)
        out_doc = fitz.open()
        out_doc.insert_pdf(doc, from_page=s - 1, to_page=e - 1)
        out_doc.save(out_path)
        out_doc.close()
        manifest.append({
            "section": sec_name,
            "startPage": s,
            "endPage": e,
            "pageCount": e - s + 1,
            "fileName": fname,
            "filePath": out_path,
        })
        print(f"Created {fname} ({e - s + 1} pages): {sec_name}")

    manifest_path = os.path.join(output_dir, "manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    print(f"Done! Manifest saved to {manifest_path}")
    return manifest


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("Usage: python scripts/split_case_pdf.py <input_pdf> <output_dir>")
        sys.exit(1)
    split_pdf(sys.argv[1], sys.argv[2])
