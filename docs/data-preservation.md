# Data preservation across redeploys

User-entered data must survive every redeploy. This document records the
guarantees, the guards that enforce them, and the emergency commands.

## Why data used to disappear

The application keeps everything in PostgreSQL (`FirRecord`, `ComplaintRecord`,
`ImportedJsonDocument`, `User`, …) and uploaded files under `prisma/storage`.
A plain redeploy never deleted those rows. Data disappeared when the database
was empty/recreated at start time and `scripts/bootstrap-runtime.mjs` restored
the committed seed snapshot — after `DELETE`-ing every table it was about to
load. The snapshot contains seed data only, so the result looked like "sirf seed
data bacha".

A second, smaller leak was `scripts/sync-fir-76-2024.mjs`, which ran on every
start, overwrote FIR 0076/2024's payload from the seed and deleted that case's
`FirCaseDiary` rows.

## Guarantees (enforced in code)

| Guard | Where | Behaviour |
|---|---|---|
| Bootstrap restore only on a truly empty DB | `scripts/bootstrap-runtime.mjs` | Any existing row in any snapshot table stops the restore. Wiping needs `--force --yes` (or `CMS_ALLOW_DESTRUCTIVE_BOOTSTRAP=true`), and a JSON backup of the current rows is written to `prisma/backup/pre-bootstrap-*.json` first. |
| Seed is insert-only | `prisma/seed.mjs` | Existing rows are kept; officer edits, password changes and statuses are never overwritten. `--update` opts into the old overwrite behaviour. |
| FIR 0076/2024 import is additive | `scripts/sync-fir-76-2024.mjs` | Existing payload is kept and only missing keys are filled; `FirCaseDiary` is never touched. `--force` refreshes the payload but keeps app-managed assignment/state keys and the diary. |
| HRMS user sync never deletes | `scripts/sync-hrms-users.mjs` | Accounts outside the synced stations are marked `INACTIVE`; `--purge` is the explicit opt-in for deletion. |
| Startup row-count guard | `deploy/start-cms.sh` | Snapshots row counts, runs the seeds, then verifies no table lost rows; prints `CRITICAL` if it did. |
| Database-replacement marker | `deploy/start-cms.sh` + `scripts/data-guard.mjs` | The last healthy state (row counts + database OID) is kept on the volume at `prisma/.deploy/last-known.json`. A later start whose database has a different OID prints `CRITICAL: this is not the database from the last start` — that is exactly the "DB was recreated, only seeds came back" case. |
| Deploy backup + verification | `scripts/deploy.sh` | Takes a full `pg_dump` + files archive before rebuilding, records a row-count baseline on the volume, and fails the deploy if any table lost rows afterwards. |

## Deploy flow

```
scripts/deploy.sh
  ├─ deploy/backup-cms.sh              → /var/backups/cms/cms-db-*.dump + cms-files-*.tgz
  ├─ data-guard --snapshot             → /app/prisma/.deploy/pre-deploy.json (volume)
  ├─ docker compose build + up         → deploy/start-cms.sh
  │     ├─ prisma migrate deploy       (additive migrations only)
  │     ├─ verify against last-known.json (database OID changed? → CRITICAL)
  │     ├─ data-guard --snapshot       → /tmp/cms-start-baseline.json
  │     ├─ additive seeds (accounts, FIR 76, HRMS, station FIRs, numbering)
  │     ├─ data-guard --verify         → CRITICAL log if a row disappeared
  │     └─ data-guard --snapshot       → prisma/.deploy/last-known.json
  └─ data-guard --verify               → deploy FAILS if a table lost rows
```

## Commands

```sh
# Row counts before / after a manual operation
node scripts/data-guard.mjs --snapshot /tmp/before.json
node scripts/data-guard.mjs --verify   /tmp/before.json

# Backup now (VM)
sh deploy/backup-cms.sh

# Restore a dump (never into the live DB without a fresh backup)
pg_restore -d "$POSTGRES_DATABASE_URL" --no-owner /var/backups/cms/cms-db-<STAMP>.dump
```

Intentional row deletion (a migration that cleans up data) must be announced:

```sh
CMS_ALLOW_DATA_LOSS=true sh scripts/deploy.sh     # downgrades the check to a warning
node scripts/data-guard.mjs --verify /tmp/before.json --allow-loss
```

## Notes

- Uploaded evidence lives under `prisma/storage/**`, mounted from the
  `18k-cms-db` volume. `docker compose down -v`, `docker volume rm 18k-cms-db`
  or a recreated volume still destroys those files — take the files archive from
  `deploy/backup-cms.sh` before any volume operation.
- `prisma/backup/` (including `pre-bootstrap-*.json`) is git-ignored.
- The same audit still has to be applied to e-MALKHANA once its repository is
  available in this workspace.
