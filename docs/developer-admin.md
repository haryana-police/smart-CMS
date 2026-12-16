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
| GD / Roznamcha | delete record from the preview | GD preview modal |
| Registrations (NCR, UIDB, missing person/cattle, lost property) | register/edit/delete (same UI as SHO) | `/registrations` |
| Intake anywhere | any station / district, back-dated dates | all intake forms |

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
