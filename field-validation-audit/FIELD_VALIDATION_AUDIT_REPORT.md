# Field-Level Input Validation, Data Type & Form Constraint Audit Report

## A. Executive Summary
- **Application URL**: `http://localhost:3000`
- **Audit Date**: 2026-12-07
- **Audit Type**: Strict Read-Only Field Validation Audit (Zero code changes, zero DB writes)
- **Modules Inspected**:
  1. **Rojnamcha Module** (`/general-diary`, `/general-diary/new`)
  2. **Complaint Module** (`/complaints`, `/complaints/register`)
  3. **FIR Module** (`/fir`, `/fir/register` across Basic, Occurrence, Complainant, Victim, Accused, Acts tabs)
- **Forms Discovered**: 6 primary forms / wizards (including 5 FIR sub-tabs)
- **Total Fields Discovered**: 307+ DOM input/select/textarea controls across all pages & tabs (15 in Rojnamcha, 26+ in Complaint Register, 266+ across FIR Register tabs)
- **Confirmed Defects**: **9** (plus **2** cross-cutting EN/HI & Mobile findings)
  - **Rojnamcha**: 3 (`ROJ-F001`, `ROJ-F002`, `ROJ-F003`)
  - **Complaint**: 4 (`CMP-F001`, `CMP-F004`, `CMP-HI-001`, `CMP-MOB-001`) + 1 Partial (`CMP-F002`)
  - **FIR**: 2 (`FIR-F001`, `FIR-F005`)
- **Correctly Working Fields Verified**: 4 (`CMP-F003` Mobile, `FIR-F002` Mobile, `FIR-F003`/`FIR-F006` Aadhaar, `FIR-F004` Email)
- **Blocked / Unverified Tests**: See [`evidence/blocked-tests.md`](evidence/blocked-tests.md)

---

## B. Rojnamcha Module Findings

### `ROJ-F001` — GD Register Search Accepts Unbounded Special Characters & Emojis
- **Module / Form / Field**: Rojnamcha / GD Register (`/general-diary`) / `Search GD by officer, subject, keyword, GD no...`
- **Expected Data Type / Format**: Search text with reasonable `maxLength` (e.g., 100–120 chars).
- **Test Input**: `@@@###$$$%%%😀🔥` + 120 `A` characters (135 chars total).
- **Expected Result**: Bounded length and/or sanitization of non-search control/emoji characters.
- **Actual Result**: Accepted full 135-character string including emojis (`validityValid: true`, no `maxLength` attribute).
- **Severity**: **LOW**
- **EN / HI / Mobile**: Consistent lack of `maxLength` in EN, HI, and Mobile (`412×891`).
- **Screenshot Proof**: [`ROJNAMCHA-F001-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F001-BEFORE.png) | [`ROJNAMCHA-F001-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F001-ANNOTATED.png)
- **Recommended Correction**: Add `maxLength={120}` and trim whitespace before querying.

### `ROJ-F002` — New GD Entry `Subject *` Accepts Numbers-Only, Symbols, Emojis & Unbounded Length
- **Module / Form / Field**: Rojnamcha / New GD Entry (`/general-diary/new`) / `Subject *`
- **Expected Data Type / Format**: Meaningful English/Hindi subject headline (bounded length, e.g., 150–200 chars).
- **Test Input**: `123456!@#$%😀 ` + 250 `X` characters.
- **Expected Result**: Length cap (`maxLength`) and rejection of emoji / symbol-only subjects.
- **Actual Result**: Accepted all 263 characters including emojis and symbols (`validityValid: true`, no inline error).
- **Severity**: **MEDIUM**
- **Frontend / Backend Status**: Frontend only checks `!subject.trim()` on submit (`src/app/general-diary/new/page.tsx:764`).
- **Screenshot Proof**: [`ROJNAMCHA-F002-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F002-BEFORE.png) | [`ROJNAMCHA-F002-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F002-ANNOTATED.png)
- **Recommended Correction**: Add `maxLength={200}` and validate minimum meaningful text (at least 3 letters in EN/HI).

### `ROJ-F003` — New GD Entry `Activity Date (DD/MM/YYYY)` Accepts Impossible Date `99/99/9999`
- **Module / Form / Field**: Rojnamcha / New GD Entry (`/general-diary/new`) / `Activity Date (DD/MM/YYYY)`
- **Expected Data Type / Format**: Valid calendar date in `DD/MM/YYYY` (not future).
- **Test Input**: `99/99/9999`
- **Expected Result**: Reject impossible month/day (`99/99/9999`) with an inline error message.
- **Actual Result**: Field accepted `99/99/9999` with `validityValid: true` and zero inline feedback.
- **Severity**: **HIGH**
- **Screenshot Proof**: [`ROJNAMCHA-F003-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F003-BEFORE.png) | [`ROJNAMCHA-F003-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F003-ANNOTATED.png)
- **Recommended Correction**: Validate `DD/MM/YYYY` against real calendar bounds (`01–31`, `01–12`, leap-year aware) on blur and display `"Please enter a valid date."`.

---

## C. Complaint Module Findings

### `CMP-F001` — `Complainant Full Name *` Accepts Digits, Special Characters & Emojis
- **Module / Form / Field**: Complaint / Register Complaint (`/complaints/register`) / `Complainant Full Name *`
- **Expected Data Type / Format**: Person name (English/Hindi letters, spaces, dots, hyphens, apostrophes).
- **Test Input**: `12345 @#$% 😀`
- **Expected Result**: Reject digits, emojis, and arbitrary symbols (`@#$%`) with an inline error.
- **Actual Result**: Accepted `12345 @#$% 😀` with `validityValid: true` and no error message.
- **Severity**: **HIGH**
- **Frontend / Backend Status**: `complaintRegistrationSchema` (`src/lib/validations/complaint.ts:37`) only checks `z.string().min(2)`.
- **Screenshot Proof**: [`COMPLAINT-F001-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F001-BEFORE.png) | [`COMPLAINT-F001-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F001-ANNOTATED.png)
- **Recommended Correction**: Allow Unicode letters (`\p{L}` for EN + HI), spaces, `.`, `'`, `-`; reject digits, emojis, and special symbols.

### `CMP-F002` — `Age` Allows Typing Negative (`-999`) and Excessive (`9999`) Values (Partial)
- **Module / Form / Field**: Complaint / Register Complaint (`/complaints/register`) / `Age`
- **Expected Data Type / Format**: Integer `10`–`120`.
- **Test Input**: `-999` and `9999`
- **Actual Result**: HTML `min=10` and `max=120` mark `validityValid: false` (`"Value must be greater than or equal to 10."` / `"Value must be less than or equal to 120."`), but the input still allows typing `-`, `9999`, and scientific notation `e` without inline feedback on blur.
- **Severity**: **MEDIUM**
- **Screenshot Proof**: [`COMPLAINT-F002-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F002-BEFORE.png) | [`COMPLAINT-F002-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F002-ANNOTATED.png)
- **Recommended Correction**: Strip non-digit characters (`-`, `e`, `.`), cap at 3 digits, and show inline range error on blur.

### `CMP-F004` — `Village / City *` Accepts Digits-Only & Special Characters
- **Module / Form / Field**: Complaint / Register Complaint (`/complaints/register`) / `Village / City *`
- **Expected Data Type / Format**: Place name (English/Hindi letters, spaces, numbers like `Sector 29`).
- **Test Input**: `12345!@#$%`
- **Actual Result**: Accepted `12345!@#$%` with `validityValid: true` and no error message.
- **Severity**: **MEDIUM**
- **Screenshot Proof**: [`COMPLAINT-F004-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F004-ANNOTATED.png) | [`COMPLAINT-F004-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F004-ANNOTATED.png)
- **Recommended Correction**: Disallow special symbols (`!@#$%`) while still allowing alphanumeric place names like `Sector 29` and Hindi text.

### `CMP-HI-001` — Hindi (`HI`) Language Mode Leaves Complaint Form Labels in English
- **Module / Form**: Complaint / Register Complaint (`/complaints/register`)
- **Actual Result**: After clicking `HI`, form labels (`Complainant Full Name *`, `Relation`, `Relative Name`, `Age`, `Gender`, `Nationality *`, `Village / City *`, `District *`, `State *`) remained in English. Hindi Devanagari text input (`रामेश्वर दास`) was accepted properly.
- **Severity**: **MEDIUM**

### `CMP-MOB-001` — Mobile (`412×891`) Missing `inputMode="numeric"` on Mobile & Age Inputs
- **Module / Form**: Complaint / Register Complaint (`/complaints/register`)
- **Actual Result**: At `412×891`, `Complainant Mobile` (`type="tel"`) and `Age` (`type="number"`) have `inputMode: ""`.
- **Severity**: **LOW**

---

## D. FIR Module Findings

### `FIR-F001` — `GD Number *` Accepts Invalid Symbols & Emojis
- **Module / Form / Field**: FIR / Register FIR (Basic Tab) / `GD Number *`
- **Expected Data Type / Format**: GD reference format (e.g. `GD-0042/28-03-2026`).
- **Test Input**: `INVALID!@#$😀`
- **Actual Result**: Accepted `INVALID!@#$😀` with `validityValid: true` and no format error.
- **Severity**: **HIGH**
- **Screenshot Proof**: [`FIR-F001-BEFORE.png`](screenshots/fir/before/FIR-F001-BEFORE.png) | [`FIR-F001-ANNOTATED.png`](screenshots/fir/annotated/FIR-F001-ANNOTATED.png)
- **Recommended Correction**: Enforce alphanumeric + `/` + `-` format validation (`^[A-Za-z0-9/-]+$`) and show inline format guidance.

### `FIR-F005` — FIR `Complainant Name` Accepts Digits, Symbols & Emojis
- **Module / Form / Field**: FIR / Register FIR (Complainant Tab) / `Complainant Name`
- **Expected Data Type / Format**: Person name (English/Hindi letters, spaces, `.`, `-`, `'`).
- **Test Input**: `99999 @#$% 😀`
- **Actual Result**: Accepted `99999 @#$% 😀` with `validityValid: true` and no error message.
- **Severity**: **HIGH**
- **Screenshot Proof**: [`FIR-F005-BEFORE.png`](screenshots/fir/before/FIR-F005-BEFORE.png) | [`FIR-F005-ANNOTATED.png`](screenshots/fir/annotated/FIR-F005-ANNOTATED.png)
- **Recommended Correction**: Apply Unicode letter-only validation (`\p{L}` for EN + HI) consistent with Complaint Name.

---

## E. Severity-Wise Issue Summary

| Severity | Rojnamcha | Complaint | FIR | Total |
|---|---:|---:|---:|---:|
| Critical | 0 | 0 | 0 | 0 |
| High | 1 | 1 | 2 | 4 |
| Medium | 1 | 3 | 0 | 4 |
| Low | 1 | 1 | 0 | 2 |
| **Total** | **3** | **5** | **2** | **10** |

---

## F. Field Validation Matrix
See full matrix in [`evidence/validation-matrix.md`](evidence/validation-matrix.md) and full discovered inventory in [`evidence/field-inventory.md`](evidence/field-inventory.md).

---

## G. Screenshot Evidence
All raw (`BEFORE`) and red-box (`ANNOTATED`) screenshots are stored under `field-validation-audit/screenshots/`:

| Issue ID | Before | Annotated |
|---|---|---|
| `ROJ-F001` | [`ROJNAMCHA-F001-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F001-BEFORE.png) | [`ROJNAMCHA-F001-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F001-ANNOTATED.png) |
| `ROJ-F002` | [`ROJNAMCHA-F002-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F002-BEFORE.png) | [`ROJNAMCHA-F002-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F002-ANNOTATED.png) |
| `ROJ-F003` | [`ROJNAMCHA-F003-BEFORE.png`](screenshots/rojnamcha/before/ROJNAMCHA-F003-BEFORE.png) | [`ROJNAMCHA-F003-ANNOTATED.png`](screenshots/rojnamcha/annotated/ROJNAMCHA-F003-ANNOTATED.png) |
| `CMP-F001` | [`COMPLAINT-F001-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F001-BEFORE.png) | [`COMPLAINT-F001-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F001-ANNOTATED.png) |
| `CMP-F002` | [`COMPLAINT-F002-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F002-BEFORE.png) | [`COMPLAINT-F002-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F002-ANNOTATED.png) |
| `CMP-F003` (Pass) | [`COMPLAINT-F003-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F003-BEFORE.png) | [`COMPLAINT-F003-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F003-ANNOTATED.png) |
| `CMP-F004` | [`COMPLAINT-F004-BEFORE.png`](screenshots/complaint/before/COMPLAINT-F004-BEFORE.png) | [`COMPLAINT-F004-ANNOTATED.png`](screenshots/complaint/annotated/COMPLAINT-F004-ANNOTATED.png) |
| `FIR-F001` | [`FIR-F001-BEFORE.png`](screenshots/fir/before/FIR-F001-BEFORE.png) | [`FIR-F001-ANNOTATED.png`](screenshots/fir/annotated/FIR-F001-ANNOTATED.png) |
| `FIR-F002` (Pass) | [`FIR-F002-BEFORE.png`](screenshots/fir/before/FIR-F002-BEFORE.png) | [`FIR-F002-ANNOTATED.png`](screenshots/fir/annotated/FIR-F002-ANNOTATED.png) |
| `FIR-F003` (Pass) | [`FIR-F003-BEFORE.png`](screenshots/fir/before/FIR-F003-BEFORE.png) | [`FIR-F003-ANNOTATED.png`](screenshots/fir/annotated/FIR-F003-ANNOTATED.png) |
| `FIR-F004` (Pass) | [`FIR-F004-BEFORE.png`](screenshots/fir/before/FIR-F004-BEFORE.png) | [`FIR-F004-ANNOTATED.png`](screenshots/fir/annotated/FIR-F004-ANNOTATED.png) |
| `FIR-F005` | [`FIR-F005-BEFORE.png`](screenshots/fir/before/FIR-F005-BEFORE.png) | [`FIR-F005-ANNOTATED.png`](screenshots/fir/annotated/FIR-F005-ANNOTATED.png) |

---

## H. Correctly Working Fields
1. **Complaint Mobile (`CMP-F003`)**: Strips non-digits on both keyboard typing (`ABCD!@#$12` → `12`) and paste (`ABCDEFGHIJ123` → `123`), `maxLength=10`.
2. **FIR Complainant Mobile (`FIR-F002`)**: Strips non-digits (`XYZ!@#9999` → `9999`).
3. **FIR Complainant Aadhaar / UID (`FIR-F003` / `FIR-F006`)**: Strips alphabets/symbols (`ABCD1234!@#999` → `12349`) and caps at 12 digits (`1234567890123` → `123456789012`).
4. **FIR Complainant Email (`FIR-F004`)**: HTML5 `type="email"` flags malformed input (`not-an-email@@bad` → `validityValid: false`).
5. **Hindi Devanagari Text Input**: Accepted cleanly in Name/Subject/Narrative fields (`रामेश्वर दास`).

---

## I. Unverified and Blocked Tests
See [`evidence/blocked-tests.md`](evidence/blocked-tests.md).

---

## J. Recommended Improvements (Not Implemented)
1. **Person Name Fields (`CMP-F001`, `FIR-F005`)**: Enforce Unicode letter + space + `.-'` validation (supporting both EN and HI) and reject digits/emojis.
2. **Date Text Inputs (`ROJ-F003`)**: Validate `DD/MM/YYYY` calendar correctness on blur and reject impossible dates like `99/99/9999`.
3. **Reference IDs (`FIR-F001`)**: Restrict `GD Number *` to `[A-Za-z0-9/-]` and enforce `maxLength`.
4. **Numeric Mobile Keyboards (`CMP-MOB-001`)**: Add `inputMode="numeric"` to mobile and age inputs.
5. **Hindi (`HI`) Translation Coverage (`CMP-HI-001`)**: Translate `/complaints/register` field labels and validation messages when `HI` mode is active.
