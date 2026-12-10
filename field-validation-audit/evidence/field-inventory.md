# Field Inventory — Rojnamcha, Complaint & FIR Modules

**Application URL**: `http://localhost:3000`
**Audit Date**: 2026-12-07
**Scope**: Read-only live DOM discovery + source-code verification across Rojnamcha, Complaint, and FIR modules.

---

## 1. Rojnamcha (General Diary) Module

### Form 1.1: GD Register List & Filters (`/general-diary`)
| # | Field / Control | Tag | Type | `inputMode` | `maxLength` | `required` |
|---|---|---|---|---|---|---|
| 1 | Search GD (`Search GD by officer, subject, keyword, GD no...`) | `input` | `text` | — | None | No |
| 2 | GD Type Filter (`Search or select GD type...`) | `input` | `text` | — | None | No |
| 3 | From Date (Picker) | `input` | `date` | — | — | No |
| 4 | From Date (Manual `DD/MM/YYYY`) | `input` | `text` | `numeric` | None | No |
| 5 | To Date (Picker) | `input` | `date` | — | — | No |
| 6 | To Date (Manual `DD/MM/YYYY`) | `input` | `text` | `numeric` | None | No |

### Form 1.2: New GD Entry (`/general-diary/new`)
| # | Field / Control | Tag | Type | `inputMode` | `maxLength` | `required` |
|---|---|---|---|---|---|---|
| 1 | Activity Date (Picker) | `input` | `date` | — | — | No |
| 2 | Activity Date (Manual `DD/MM/YYYY`) | `input` | `text` | `numeric` | None | No |
| 3 | Activity Time Hour | `select` | `select` | — | — | No |
| 4 | Activity Time Minute | `select` | `select` | — | — | No |
| 5 | Officer Selector (Station Roster) | `select` | `select` | — | — | No |
| 6 | GD Type (`Type to search from official CCTNS list…`) | `input` | `text` | — | None | No |
| 7 | Subject (`Subject *`) | `input` | `text` | — | None | No (JS check on submit) |
| 8 | Attachment Upload | `input` | `file` | — | — | No |
| 9 | GD Brief / Narrative | `textarea` | `textarea` | — | None | No (JS check on submit) |

---

## 2. Complaint Module

### Form 2.1: Register Complaint (`/complaints/register`)
| # | Field / Control | Tag | Type | `inputMode` | `maxLength` | `min` / `max` | `required` |
|---|---|---|---|---|---|---|---|
| 1 | Complainant Full Name * | `input` | `text` | — | None | — | JS check |
| 2 | Relation | `select` | `select` | — | — | — | No |
| 3 | Relative Name | `input` | `text` | — | None | — | No |
| 4 | Age | `input` | `number` | — | None | `10` / `120` (HTML) | JS check |
| 5 | Gender | `select` | `select` | — | — | — | No |
| 6 | Nationality * | `select` | `select` | — | — | — | JS check |
| 7 | Address (House / Street / Mohalla) * | `textarea` | `textarea` | — | None | — | JS check |
| 8 | Village / City * | `input` | `text` | — | None | — | JS check |
| 9 | District * | `input` | `text` | — | None | — | JS check |
| 10 | State * | `input` | `text` | — | None | — | JS check |
| 11 | Country * | `select` | `select` | — | — | — | JS check |
| 12 | Complainant Mobile | `input` | `tel` | — | `10` | — | JS check |
| 13 | Alternate Phone (when expanded) | `input` | `tel` | — | `15` | — | No |
| 14 | Permanent Address Same Checkbox | `input` | `checkbox` | — | — | — | No |
| 15 | Place of Incident * | `input` | `text` | — | None | — | JS check |
| 16 | Incident Date (Picker + `DD/MM/YYYY`) | `input` | `date` / `text` | `numeric` | None | — | JS check |
| 17 | Incident Time | `input` | `time` | — | — | — | No |
| 18 | Mode of Intake * | `select` | `select` | — | — | — | JS check |
| 19 | Subject (Brief Headline) * | `input` | `text` | — | None | — | JS check |
| 20 | Verbatim Complaint Text | `textarea` | `textarea` | — | None | — | No |
| 21 | Complaint Brief Synopsis * | `textarea` | `textarea` | — | None | — | JS check |
| 22 | Type of Complaint (Classification) * | `select` | `select` | — | — | — | JS check |
| 23 | Other Specific Category (conditional) | `input` | `text` | — | `120` | — | Conditional |
| 24 | Complaint Purpose * | `select` | `select` | — | — | — | JS check |
| 25 | Attachment Upload | `input` | `file` | — | — | — | No |

---

## 3. FIR Module

### Form 3.1: Register FIR (`/fir/register` — Multi-Tab Wizard)
- **Basic & GD Tab**: 24 fields (`State`, `District`, `Police Station`, `FIR Number`, `Registration Date/Time`, `GD Number *` [HTML `required`], `Case Type *`, `Occurrence Date/Time`, `Source of Complaint *` [HTML `required`], `Complaint / Docket No.`, `Written/Oral` radio, `Heinous Crime`, `Sensitive FIR`, `Remarks`, `Major Head`, `Minor Head`).
- **Occurrence Tab**: 34 discovered input/select/textarea controls (occurrence date/time, place, beat, distance/direction from PS, address).
- **Complainant Tab**: Includes `Complainant Name`, `Father/Husband Name`, `Age`, `Gender`, `Mobile Number` (`type="tel"`), `Email` (`type="email"`), `Aadhaar / UID` (`maxLength=12`, digits-only filter), `Address`, `PIN Code`.
- **Victim Tab**: 84 discovered input/select/textarea controls (victim particulars, age, mobile, Aadhaar/ID, address, injury/medical flags).
- **Accused Tab**: 62 discovered input/select/textarea controls (accused name, alias, age/DOB/YOB panel, mobile, email, address, previous history).
- **Acts & Sections Tab**: 62 discovered input/select/textarea controls (Act search, Section input, Major/Minor classification).
