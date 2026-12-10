# Field Validation Matrix — Rojnamcha, Complaint & FIR

Legend: `ACCEPTED` | `REJECTED` | `INCORRECTLY ACCEPTED` | `INCORRECTLY REJECTED` | `NOT TESTED` | `NOT APPLICABLE`

| Module | Form | Field | Expected Type | Expected Length / Format | Alphabets | Numbers | Special Chars | Paste Test | Actual Status |
|---|---|---|---|---|---|---|---|---|---|
| Rojnamcha | GD Register | Search GD | Search Text | Free-text search | ACCEPTED | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (ROJ-F001)**: No `maxLength`, accepts emojis/symbols |
| Rojnamcha | New GD Entry | Subject * | Text | Non-empty subject | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (ROJ-F002)**: Accepts `123456!@#$%😀` + 250 chars |
| Rojnamcha | New GD Entry | Activity Date (`DD/MM/YYYY`) | Date | Valid `DD/MM/YYYY`, not future | NOT TESTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (ROJ-F003)**: Accepts `99/99/9999` with `validityValid: true` |
| Rojnamcha | New GD Entry | GD Brief / Narrative | Narrative Text | Non-empty text | ACCEPTED | ACCEPTED | ACCEPTED | ACCEPTED | **PASS** (Natural text field) |
| Complaint | Register Complaint | Complainant Full Name * | Name Text | Alphabetic / Hindi / spaces | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (CMP-F001)**: Accepts `12345 @#$% 😀` |
| Complaint | Register Complaint | Age | Integer | `10`–`120` | REJECTED | ACCEPTED | INCORRECTLY ACCEPTED (`-`) | INCORRECTLY ACCEPTED (`-999`) | **PARTIAL (CMP-F002)**: HTML `min=10 max=120` flags invalid, but allows typing `-999`/`9999` |
| Complaint | Register Complaint | Complainant Mobile | 10-digit Phone | 10 digits (`0-9`) | REJECTED | ACCEPTED | REJECTED | REJECTED | **PASS** (Strips non-digits on type & paste; missing `inputMode="numeric"`) |
| Complaint | Register Complaint | Village / City * | Place Text | Place name | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (CMP-F004)**: Accepts `12345!@#$%` |
| Complaint | Register Complaint | District * / State * | Place Text | Place name | ACCEPTED | NOT TESTED | NOT TESTED | NOT TESTED | **NOT TESTED** (Same text input pattern as City) |
| FIR | Register FIR (Basic) | GD Number * | Reference ID | `GD-XXXX/DD-MM-YYYY` | ACCEPTED | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (FIR-F001)**: Accepts `INVALID!@#$😀` |
| FIR | Register FIR (Complainant) | Complainant Name | Name Text | Alphabetic / Hindi / spaces | ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | INCORRECTLY ACCEPTED | **FAIL (FIR-F005)**: Accepts `99999 @#$% 😀` |
| FIR | Register FIR (Complainant) | Mobile Number | 10-digit Phone | 10 digits (`0-9`) | REJECTED | ACCEPTED | REJECTED | NOT TESTED | **PASS** (Strips non-digits `XYZ!@#9999` -> `9999`) |
| FIR | Register FIR (Complainant) | Aadhaar / UID | 12-digit ID | 12 digits (`0-9`) | REJECTED | ACCEPTED | REJECTED | REJECTED | **PASS** (Strips non-digits & caps at 12 digits: `1234567890123` -> `123456789012`) |
| FIR | Register FIR (Complainant) | Email | Email | Valid email format | ACCEPTED | ACCEPTED | ACCEPTED | ACCEPTED | **PASS (HTML5)**: `type="email"` flags `not-an-email@@bad` (`validityValid: false`) |
| FIR | Register FIR (List) | FIR Register Search | Search Text | Free-text search | NOT TESTED | NOT TESTED | NOT TESTED | NOT TESTED | **NOT TESTED** |
