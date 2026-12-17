# Developer Admin — permissions, storage and migration notes

## Who is Developer Admin
- Session identity: `cms_developer_admin` (role `SUPER_ADMIN`).
- Only this identity gets the override controls; every other role stays read-only where it was read-only.
- Server checks live in `src/lib/developerAdmin.ts` (`isDeveloperAdmin`); the role is also accepted in
  `canRegisterFir` / `canRegisterNcr` and in the complaint/FIR repositories because no other DB user holds `SUPER_ADMIN`.

## What Developer Admin can do
| Area | Capability | Where |
|---|---|---|
| FIR register (UI Part A) | inline row edit + row delete | `/fir` row actions |
| FIR Part B | inline row edit + row delete | `/fir/part-b` row actions |
| FIR profile | edit every step (complainant, acts, occurrence, accused add/delete, IO, contents), full edit page, delete record | `/fir/[id]`, `/fir/[id]/edit` |
| Complaints | open + row delete | `/complaints` row actions |
| GD / Roznamcha | delete record from the preview; full-field edit (subject, narrative, type, category, officer, activity date) | GD preview modal |
| Registrations (NCR, UIDB, missing person/cattle, lost property) | register/edit/delete (same UI as SHO) | `/registrations` |
| Audits / Inspection | edit/delete saved audits, requirements, reviews and whole inspection runs; delete complaint/FIR/GD/scrutiny source rows from the audit table | `/audits`, `/api/audits` |
| Helpdesk / Grievances | see every ticket, edit ticket content, change status, comment, delete a ticket (comments cascade) | `/grievances`, `/api/grievances/[id]` |
| Re-number | preview + confirm a FIR or complaint number change | `/fir/[id]` and `/complaints/[id]` → Re-number |
| Evidence metadata | edit title/category/sub-category/case number and delete any officer's evidence metadata record | evidence data modal, `/api/evidence/store` |
| Prosecution tables | delete IIF-VI records, IIF-VII appeals, saved court affidavits and any officer's scrutiny record | `/prosecution` views, `/api/dev-admin/prosecution` |
| Form / document | regenerate generated FIR proformas (IIF-I and IIF-II) from the current FIR data | FIR profile → Documents → Regenerate |
| Intake anywhere | any station / district, back-dated dates | all intake forms |

## Newer overrides (all backed up + logged)
- **GD full-field edit** — `PATCH /api/dev-admin/gd` updates subject, narrative, type/category, officer name and activity date; the GD number, day sequence and station stay immutable.
- **Helpdesk** — the grievance access check now recognises `cms_developer_admin`/`SUPER_ADMIN`, so the ticket list is complete and content edits, status changes and deletes are allowed. `DELETE /api/grievances/<id>` backs up the row and its comments.
- **Re-number** — `GET /api/dev-admin/renumber` returns a before/after preview (format, year and duplicate checks); `POST` with `confirm: true` rewrites the payload number and the linked register reference (`ComplaintRecord.firNumber` / `FirRecord.sourceComplaintNumber`). It never calls the register save paths that intentionally reject identity changes.
- **Evidence metadata** — `PUT`/`DELETE /api/evidence/store` accept the developer admin, keep the original owner and append an audit entry; deleting writes `prisma/backup/dev-admin/EvidenceStore/<id>.json` first.
- **Prosecution deletes** — `DELETE /api/dev-admin/prosecution` handles `kind=iif-vi|iif-vii|affidavit|scrutiny`, backs the row up under `prisma/backup/dev-admin/Prosecution/` and logs it; buttons sit on the IIF-VI register, IIF-VII appeal register and the scrutiny table.
- **Regenerate** — FIR documents get a developer-only **Regenerate** button for the generated IIF-I proforma (rebuilt and downloaded from the current FIR payload) and for the IIF-II Crime Details document (reopens the form prefilled so saving writes a fresh snapshot). Uploaded files, final reports and complaint reports keep their own review workflow and are never overwritten automatically.

## Audits override
- `DELETE /api/audits?id=…` deletes one metadata event (an inspection deletes its whole run); `PATCH /api/audits` edits the name and selected data fields. Developer Admin only.
- Events still referenced by newer audit activity are refused with 409; delete the newer events first.
- Each override copies the old event to `prisma/backup/dev-admin/AuditEvent/` and appends `prisma/backup/dev-admin/audit.log` (24-hour restore window). The audit table's **Delete source record** button uses the generic `DELETE /api/dev-admin/row` path.

## Delete model
- Delete removes the row from the live table immediately (so it disappears for everyone).
- The full row is copied to `prisma/backup/dev-admin/<Table>/<id>.json` first.
- Restore is possible while the backup is younger than **24 hours**; later it is purged permanently.
- Every action appends a line to `prisma/backup/dev-admin/audit.log`.

## Storage map (after the migrations)
| Data | Store |
|---|---|
| FIR, complaints, GD entries, case diaries, weekly diary, scrutiny | PostgreSQL tables |
| Cyber requests / notifications | PostgreSQL via `runtimeJsonStore` (`cyber-requests-store.json`, `cyber-notifications-store.json` keys) |
| NCR | PostgreSQL `KalandraRecord` (client already uses `/api/kalandra`) |
| UIDB / missing person / missing cattle / lost property | PostgreSQL `ImportedJsonDocument` under `registrations/<TYPE>/<id>`, mirrored on every save; localStorage is only the instant cache |
| Dropdown masters | PostgreSQL `config/dropdowns` (`/api/config/dropdowns`) |
| Acts & sections catalogue | PostgreSQL `config/acts` (`/api/config/acts`) |
| GD templates / types | PostgreSQL `config/gd-templates` (`/api/config/gd-templates`) |
| Station staff roster | PostgreSQL/HRMS-sourced; local cache only |
| Theme, language, AI caches, table column order | localStorage (intentional) |

## One-time migrations already wired
- Registrations: the registrations page uploads local-only records to the DB on the first sync.
- NCR: "Import browser NCR → DB" button on `/registrations?tab=NCR` (Developer Admin).
- Dropdowns: Dropdown Manager uploads the local config on first run when the DB has none.
- Acts: `/acts-sections` uploads the local catalogue on first run when the DB has none.
- Cyber: already DB-backed, nothing to migrate.

## Remaining follow-ups
1. GD templates/types: page-mount sync + first-run upload (save mirror is done).
2. Manual two-browser verification of each module after login.
3. Re-number preview/confirm and document regeneration are not implemented yet.
