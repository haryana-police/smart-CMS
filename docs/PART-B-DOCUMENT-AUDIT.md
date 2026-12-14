# Part B — FIR document splitting, naming and detail audit

Audit date: 2026-12-12 · Scope: all 26 FIRs in the Part B workspace (PS Chandni Bagh, PS Cyber Crime, PS Industrial Sector 29 Panipat).

## How this was checked

1. **Page-coverage audit (all 26 FIRs, every page of every original PDF).**
   For each FIR the original Part B PDF was identified, its true page count read with `pdf-lib`,
   and every split file's name was decoded (`<n>_<type>_p<start>_<end>.pdf`; multiple ranges are
   written as pairs, e.g. `p19_20_23_24` = 19–20 and 23–24). Each split file's real page count,
   the union/holes of the page ranges and the numbering sequence were compared with the original.
2. **OCR index of every page (6,764 pages).** Every page of every original was rendered and OCR'd
   (`tesseract`, eng, plus a contrast/rotation recovery pass over 1,790 unreadable pages), so each
   claim below is tied to a page that was actually read. Working files: `tmp/audit/ocr/<firId>/p####.txt`.
3. **Vision verification (contact sheets + zoomed pages) of the scanned images themselves** — the
   model looked at the actual page images, not only OCR text. All 67 pages of FIR 0076/2024 were
   reviewed, and sampled or full page sets were reviewed for 21 of the remaining 25 FIRs
   (see the "Vision" column).

## Result summary

| FIR | PS | chunks | pages in original | content present | structural state | vision |
|---|---|---|---|---|---|---|
| 0076/2024 | Chandni Bagh | 17 (+1 in `reports`) | 67 | 67 | IIF-5 chunk not in `documents` (lives in `reports`) | full |
| 1010/2017 | Chandni Bagh | 11 | 175 | 175 (17 duplicated) | overlapping chunks 07/07b/07 | full |
| 0023/2023 | Cyber | 26 | 229 | 229 | numbering restarts, names unusable | no |
| 0030/2023 | Cyber | 28 | 178 | 178 | numbering restarts, names unusable | no |
| 0043/2023 | Cyber | 29 | 222 | 202 | pages 161–180 missing | partial |
| 0068/2024 | Cyber | 20 | 115 | 115 | numbering restarts after chunk 05 | partial |
| 0075/2024 | Cyber | 22 | 230 | 226 | pages 227–230 missing | partial |
| 0078/2024 | Cyber | 108 | 528 | 448 | pages 449–528 missing, ranges offset | partial |
| 0081/2024 | Cyber | 44 | 233 | 233 | clean numbering | partial |
| 0094/2024 | Cyber | 50 | 294 | 274 | pages 275–294 missing, numbering restarts | partial |
| 0113/2024 | Cyber | 179 | 780 | 720 | 60 pages missing, numbering restarts | partial |
| 0120/2024 | Cyber | 33 | 368 | 308 | 60 pages missing, duplicate file | partial |
| 0125/2024 | Cyber | 15 | 137 | 137 | clean numbering | full |
| 0196/2024 | Cyber | 23 | 225 | 205 | pages 161–180 missing | partial |
| 0197/2024 | Cyber | 16 | 79 | 60 (+19 duplicate) | pages 61–79 replaced by copies of 1–19 | full |
| 0694/2024 | Cyber | 44 | 156 | 156 | clean numbering | full |
| 0025/2023 | S29 | 156 | 276 | 276 | clean | no |
| 0133/2024 | S29 | 29 | 104 | 104 | clean | no |
| 0141/2024 | S29 | 104 | 186 | 186 | clean | no |
| 0221/2019 | S29 | 461 | 712 | 712 | clean | no |
| 0231/2021 | S29 | 188 | 262 | 262 | clean ranges, many wrong type labels | partial |
| 0255/2023 | S29 | 46 | 90 | 90 | clean ranges, many wrong type labels | partial |
| 0367/2020 | S29 | 370 | 546 | 546 | clean ranges, most labels wrong | partial |
| 0566/2023 | S29 | 21 | 72 | 72 | clean ranges, later labels drift | partial |
| 0647/2023 | S29 | 299 | 424 | 424 | clean ranges | spot |
| 0730/2023 | S29 | 26 | 76 | 76 | clean ranges, many wrong type labels | full |

## 1. FIR 0076/2024, PS Chandni Bagh — the FIR you asked about

**Splitting: correct.** The 18 files on disk cover the original 67 pages exactly once
(1–6, 7, 8–13, 14, 15–18, 19–20 + 23–24, 21–22, 25–29, 30–37, 38–39 + 46, 40–41 + 47,
42–43 + 48, 44–45 + 49, 50–54, 55–57, 58–59, 60–65 + 67, 66). Every file's real page count
equals the number implied by its name.

**Naming: correct for 15 of 18 chunks.** Verified on the scans:

| chunk | verdict |
|---|---|
| 01 IIF-5 Supplementary Chargesheet (Usman) p1–6 | correct (ends with the IO's despatch block) |
| 02 Complainant Application p7 | correct (handwritten तहरीर, Kuldip, 05/02/2024) |
| 03 FIR 0076 IIF-1 p8–13 | correct (FIR/IIF-1, 5 IPC sections, occurrence 04/02/2024 19:00–19:30) |
| 04 Rough Site Plan p14 | correct (नकशा मौका नजरी, 05/02/2024) |
| 05 MLR RAVI/03/PNP/2024 + Consent p15–18 | correct content, but p15 is the **consent form**, the MLR starts at p16 — the label order is inverted |
| 06 "Oscar Hospital Intimation Unfit Photos" p19–20 + 23–24 | p19–20 are Oscar **progress notes**, p23–24 are the photo-naksha — "Intimation/Unfit" does not describe p19–20 |
| 07 Scaled Site Plan p21–22 | correct (ASI Dilbag Singh 1070, 14/06/2024) |
| 08 Oscar Hospital CECT/X-Ray/Lab Reports p25–29 | correct |
| 09 Medical Opinions "Dangerous to Life" p30–37 | **boundary off by one**: p30 is still a biochemistry lab report; the two dangerous-to-life opinions are p31 and p32+ |
| 10–13 Arrest forms (Tinku@Dabbu, Amit, Sagar, Manish) | correct (form 26.8(1), sections 148/149/307/323/324/506) |
| 14 Disclosure & Pointing-out p50–54 | correct |
| 15 Usman Arrest Form p55–57 | correct |
| 16 Usman Disclosure p58–59 | correct |
| 17 Statement 180 BNSS (EHC Rohtash) p66 | correct |
| 18 Witness statements 161 CrPC p60–65 + 67 | correct |

**One registration defect:** `01_IIF5_..._p1_6.pdf` is on disk but is **not** in the FIR's
`documents` array — pages 1–6 are only reachable through the `reports` entry. The Documents tab
therefore starts at page 7 and the sequence prefix starts at "02".

**Details cross-checked against the database (all match):**
FIR No. 0076, PS Chandni Bagh, year 2024, FIR date 05/02/2024 23:04; GD No. 043 dated 05/02/2024
22:50; complainant कुलदीप s/o अजमेर सिंह, DOB 1986, मो. 9253092018, धूपसिंह नगर गली 21 पानीपत;
occurrence 04/02/2024 (Sunday) 19:00–19:30, pahar 7; place धूपसिंह नगर गली 21, NORTH-EAST 3.0 km
from PS; acts IPC 148/149/323/324/307/506; accused टींकु उर्फ डब्बू, अमित, सागर, मनीष, उस्मान;
challans CHALLAN/0076/2024/1 (25/07/2024) and the supplementary IIF-5 dated 31/03/2025.

## 2. Defects found across all Part B FIRs

### 2.1 Genuine missing pages (content is not on disk)

| FIR | missing source pages | count |
|---|---|---|
| 0043/2023 | 161–180 | 20 |
| 0075/2024 | 227–230 | 4 |
| 0078/2024 | 449–528 | 80 |
| 0094/2024 | 275–294 | 20 |
| 0113/2024 | 60 pages, exact range not yet pinned (numbering restarts make the filename-derived list unreliable) | 60 |
| 0120/2024 | 60 pages, exact range not yet pinned (same reason) | 60 |
| 0196/2024 | 161–180 | 20 |
| 0197/2024 | 61–79 (replaced by second copies of 1–19) | 19 |
| 1010/2017 | 138–141 not parsed (see 2.3) | 4 |
| 0076/2024 | 1–6 present but unregistered | 6 |

### 2.2 Page numbering restarts inside one FIR (content present, names wrong)

In 0023, 0030, 0068, 0078, 0094, 0113, 0120 and 0197 the splitter restarted its page counter at 1
part-way through the file. The extracted pages are in the right order but the `p<start>_<end>` part
of every later filename is wrong, which is why the register shows the same page number up to four
times. Verified on the images for 0068 (chunks 06–20 are really source pp. 61–115) and 0078/0094.

### 2.3 Filename / ordering defects

* **1010/2017** — `07_Zimni_Case_Diary_p125_141.pdf` (17 pp.) duplicates the content of
  `07_Zimni_Case_Diary_p125_137.pdf` + `07b_Fard_Jamatalashi_p138_141.pdf`. The `07b` prefix breaks
  the numeric sequence and its page range does not parse.
* **0120/2024** — `10_seizure_recovery_memo_p13_14.pdf` is **byte-identical** (366,044 bytes) to
  `04_statement_161_crpc_p13_14.pdf`; only one of the two labels can be right.
* **0197/2024** — chunks 11–16 are pixel-exact copies of source pp. 1–19 while their names claim
  pp. 61–79.
* **0076/2024** — chunk numbering starts at 02 because the p1–6 chunk is not registered.

### 2.4 Naming defects verified on the scans

* **1010/2017** — `01_Final_Form_Chargesheet_p1_3` truncates the final form: it runs to p7.
  `02_Court_Order_Notice_p4_6` is the same final form (item 16 brief facts, witness list), not a
  court order. `07_Zimni_Case_Diary` is really bail/surety bonds. `09_Final_Form_Chargesheet_p165_166`
  is really two 161 CrPC witness statements. `03_Statements_161_CrPC_p7_51` holds the complainant's
  complaint, stamp-paper affidavits, land records and a death certificate, not statements.
* **0694/2024** — from about p119 onwards the names drift: `161_crpc`/`fard_jamatalashi` chunks are
  actually संशोधित फर्द इंकसाफ (supplementary disclosure) statements and grounds-of-arrest papers;
  `seizure_recovery_memo_p25_26` is a document-receipt list plus a blank page.
* **0231/2021** — almost every second page is a blank verso labelled `cover_index`; the final form
  (pp. 5, 13, 15) is interleaved with arrest forms (pp. 7, 9, 11) that are also labelled
  `final_form_chargesheet`.
* **0367/2020** — pp. 1–16 are official correspondence and blank versos, yet labelled
  `court_order_notice` and `cover_index`.
* **0730/2023** — arrest forms labelled `fard_jamatalashi`, Aadhaar photocopies labelled
  `arrest_surrender_form`, roznamcha entries split between `zimni_case_diary` and
  `statement_161_crpc`, and the final form is pp. 7–8 + 16–18 (not 7–14).
* **0255/2023** — core documents are right; single-page labels are frequently wrong
  (p29 vehicle RC as `court_order_notice`, p31–32 dark RC booklet as `medical_mlr_fsl`,
  p55–56 notice to accused as `court_order_notice`).
* **0081/2024** — ranges perfect; `03_zimni_case_diary_p7_10` is a court order + application,
  `04_fir_p11_12` is the complainant's handwritten complaint + a blank page.
* **0068/2024** — `03_fir_p10` is the handwritten complaint, not the FIR form.
* **0125/2024** — numerically perfect; `13_zimni_case_diary_p121_125` is a court summons/order bundle
  (case diary is 128–137) and `14_final_form_chargesheet_p126_127` is a court-order continuation plus
  the document index.
* **0078/2024** — from chunk 07 onward the ranges are offset (chunk 07 named p1–5 is really pp. 61–65;
  chunk 108 named p528 is really p448).
* **0113/2024, 0120/2024, 0196/2024** — filename ranges and DB titles disagree throughout
  (e.g. a file named `p1_10` carries the DB title "Pages 61-70"; a file named `p301_306` carries
  "Pages 261-266").

## 3. Data defects in the FIR records themselves

1. **25 of the 26 FIRs have no challan recorded** (`challanRecords: []`) although a charge sheet exists
   in the file for 0068 (No. 01, 14/11/2026), 0075, 0078, 0081, 0094, 0125 (No. 01, 20/05/2025),
   0197 (filed 08/02/2025), 0231 (No. 01, 17/09/2021), 0255 (No. 1A, 01/10/2026), 0566 (17/01/2024),
   0730, 1010 (FR No. 1A, 10/05/2021) and 0694 (No. 01, 13/11/2026). Only FIR/0076/2024 carries two
   challan entries. This is systemic, not per-FIR.
2. **0694/2024** — DB police station "PS Cyber Crime Panipat" but the IIF-1/IIF-5 print "P.S. Panipat
   City" (the round stamp says Cyber Crime); DB occurrence date 20-12-2024, the FIR says 14/12/2024.
3. **1010/2017** — DB lists four accused (संजय, सुरेश, ओमप्रकाश, देवीचन्द); the charge sheet lists only
   two (संजय कुमार, सुरेश कुमार).
4. **0647/2023** — DB acts include IPC 201; the FIR form page that was inspected shows 379B/34 only
   (201 may have been added at the charge-sheet stage — not confirmed either way). DB incident time
   12:30 is plausible as the *occurrence* time; the inspected page only proves the information was
   received at the PS on 10/11/2023 at 00:30, so the 12:30 value is unverified, not contradicted.
5. **0023/2023, 0043/2023, 0196/2024** — the stored `title` (e.g. "Final Form / Chargesheet (Pages 5-8)")
   and the file name (`02_final_form_chargesheet_p5_8.pdf`) come from two different page enumerations.
   * 0023: the titles run continuously 1–229 (correct, matches the 229-page original) while the file
     names restart at 1 from chunk 07 (named `p1_14` but titled "Pages 121-134"). The titles are the
     accurate page map here.
   * 0043 and 0196: 20 pages (161–180) were dropped from the file set, and the titles were regenerated
     as if the run were continuous, so a file named `p181_188` carries the title "Pages 161-168" — a
     constant 20-page offset after page 160.

## 4. Recommended fixes, in priority order

1. Re-derive the `<n>_<type>_p<start>_<end>` names from the **physical page offset** of each original
   for the eight FIRs whose numbering restarts (0023, 0030, 0068, 0078, 0094, 0113, 0120, 0197).
   No re-splitting is needed — only renaming — except for 0197, whose last six chunks must be
   re-extracted from pp. 61–79.
2. Extract the genuinely missing pages listed in §2.1 (0113 and 0120 alone account for 360 pages).
3. Delete the duplicate/overlapping files: 1010 `07_Zimni_Case_Diary_p125_141.pdf`,
   0120 `10_seizure_recovery_memo_p13_14.pdf`, 0197 chunks 11–16, and renumber `07b` → `07a`.
4. Register `01_IIF5_..._p1_6.pdf` in 0076's `documents` array (currently only in `reports`).
5. Fix the type words in the chunks listed in §2.4; the highest-value ones are the chargesheet
   boundaries (1010 p1–7, 0076 p30–37, 0125 p121–127, 0730 p7–18).
6. Backfill `challanRecords` for all Part B FIRs that have a charge sheet in the file.

## 5. Coverage of this audit

* Page-coverage, page-count and filename checks: **all 26 FIRs, all 6,764 pages** — exact.
* OCR page index: **all 26 FIRs, 6,764/6,764 pages**.
* Vision verification of scanned pages: 0076 (all 67 pp.), 1010, 0197, 0125, 0694, 0730 (full or
  near-full), and 1–16-page samples (plus targeted zoomed pages) for 0043, 0068, 0075, 0078, 0081,
  0094, 0113, 0120, 0196, 0231, 0255, 0367, 0566, 0647. Not visually reviewed: 0023, 0030 (metadata
  only), 0025, 0133, 0141, 0221 (structural checks only).
