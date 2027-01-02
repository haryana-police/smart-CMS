#!/bin/sh
set -eu

: "${POSTGRES_DATABASE_URL:?Set POSTGRES_DATABASE_URL before starting CMS}"

# The runtime schema is copied from prisma/postgresql/full, so its migrations
# folder only carries whatever was committed there. Migrations added under
# prisma/migrations were silently skipped ("No pending migrations to apply")
# and left the app querying columns that never got created (User.authSource).
# Copy any NEW migration folder that exists under prisma/migrations but is
# missing from runtime-postgresql before deploying. Only folders newer than the
# newest runtime migration are copied: prisma/migrations still carries an older
# SQLite-lineage history (20261122..._init with DATETIME columns) that must
# never be applied to PostgreSQL.
latest_runtime=""
for existing_dir in /app/runtime-postgresql/migrations/*/; do
  existing_name=$(basename "$existing_dir")
  if [ "$existing_name" \> "$latest_runtime" ]; then
    latest_runtime="$existing_name"
  fi
done
if [ -d /app/prisma/migrations ] && [ -n "$latest_runtime" ]; then
  for migration_dir in /app/prisma/migrations/*/; do
    migration_name=$(basename "$migration_dir")
    if [ ! -d "/app/runtime-postgresql/migrations/$migration_name" ] && [ "$migration_name" \> "$latest_runtime" ]; then
      echo "[start-cms] copying missing runtime migration: $migration_name"
      cp -r "$migration_dir" "/app/runtime-postgresql/migrations/$migration_name"
    fi
  done
fi

./node_modules/.bin/prisma migrate deploy --schema /app/runtime-postgresql/schema.prisma

# Data guard: remember the row counts, then prove the startup seeds below did
# not remove any user-created row. The deploy script verifies the same baseline
# again after the container is recreated.
#
# The last-known marker lives on the persistent volume, so a database that was
# recreated or repointed since the previous start is caught here too.
PERSIST_MARKER=/app/prisma/.deploy/last-known.json
if [ -f "$PERSIST_MARKER" ]; then
  persist_status=0
  node scripts/data-guard.mjs --verify "$PERSIST_MARKER" --fingerprint-only || persist_status=$?
  if [ "$persist_status" -eq 1 ]; then
    echo "[start-cms] CRITICAL: this is not the database from the last start (recreated or repointed)." >&2
    echo "[start-cms]           User data is unreachable; restore the newest dump from /var/backups/cms." >&2
  elif [ "$persist_status" -ne 0 ]; then
    echo "[start-cms] WARNING: could not compare against the last-known data marker." >&2
  fi
fi

GUARD_BASELINE=/tmp/cms-start-baseline.json
node scripts/data-guard.mjs --snapshot "$GUARD_BASELINE" \
  || echo "[start-cms] WARNING: could not record a data baseline." >&2

seed_file=${CMS_ACCOUNTS_SEED_FILE:-/run/cms-bootstrap/accounts-seed.json}
if [ -f "$seed_file" ] || [ -n "${CMS_ACCOUNTS_SEED_FILE:-}" ]; then
  CMS_ACCOUNTS_SEED_FILE="$seed_file" node scripts/seed-accounts.mjs --bootstrap
fi

node scripts/sync-5-accounts.mjs
node scripts/sync-fir-76-2024.mjs

# The Panipat SP login is an explicit manual identity: HRMS does not currently
# expose a Panipat SP login row. Provision it up-front from the deployment
# password hash so auto-pulled containers stay in sync; HRMS cleanup preserves
# this configured identity.
if [ -n "${CMS_SP_PASSWORD_HASH:-}" ] || [ -n "${SP_PASSWORD_HASH:-}" ]; then
  if ! node scripts/create-panipat-sp.mjs; then
    echo "[start-cms] WARNING: manual Panipat SP account could not be provisioned." >&2
  fi
fi

# HRMS is the authoritative login source. The app runs the state-wide HRMS pull
# inside the Node instrumentation hook on server startup and daily at 12:01 AM.
# The old Panipat-only script is kept for explicit single-district runs only;
# running it after the state-wide sync would make Panipat-specific postings win
# briefly on every restart.
if [ "${CMS_HRMS_DISTRICT_UNITS:-all}" = "all" ]; then
  echo "[start-cms] State-wide HRMS sync will run inside the app after startup."
elif ! node scripts/sync-hrms-panipat-district.mjs; then
  echo "[start-cms] WARNING: HRMS roster sync failed; continuing with existing users." >&2
fi

# Station FIR imports (signed IIF-I PDFs). Idempotent: a FIR that already exists
# is merged, and an assignment/timeline/documents added in the app are kept, so
# running this on every start is safe.
if [ -f prisma/ind29-2026-0478-0486-seed.json ]; then
  if ! node scripts/load-ind29-seed.mjs --apply; then
    echo "[start-cms] WARNING: PS Industrial Sector 29 FIR import failed; continuing." >&2
  fi
fi

if [ -f prisma/cyber-2026-0149-seed.json ]; then
  if ! node scripts/load-cyber-seed.mjs --apply; then
    echo "[start-cms] WARNING: PS Cyber Crime FIR 0149 import failed; continuing." >&2
  fi
fi

if [ -f prisma/chandni-2026-0562-0566-seed.json ]; then
  if ! node scripts/load-chandni-seed.mjs --apply; then
    echo "[start-cms] WARNING: PS Chandni Bagh FIR 0562-0566 import failed; continuing." >&2
  fi
fi

# The DB-only FIR register (3,989 rows: Cyber Crime Panipat, PS Industrial Sector
# 29 and PS Chandni Bagh Panipat, including the 35 Chandni Bagh 2024 gap FIRs
# and the 17.07.2024 zero FIR). The seed is committed but nothing used to load
# it, so fresh deploys booted without those FIRs. `--ensure` makes it a single
# id-existence check once the rows are in (a restart is not a re-merge).
if [ -f prisma/firs-missing-cbg-cyber-ind29-seed.json ]; then
  if ! node scripts/load-missing-firs-seed.mjs --apply --ensure; then
    echo "[start-cms] WARNING: missing-FIR register seed failed; continuing." >&2
  fi
fi

# One-shot number corrections for cases registered before the numbering fix.
# Idempotent: a case already carrying its register number is skipped, so this is
# safe to run on every start.
if ! node scripts/fix-known-fir-numbers.mjs; then
  echo "[start-cms] WARNING: known FIR number fix failed; continuing." >&2
fi

# Diary-based FIR workflow classification (trackingState COMPLETED / PART_B_*).
# The script records a completion marker in ImportedJsonDocument and exits at
# once on later starts, so officer trackingState edits are never reset. It was
# wired only into package.json predev/prestart — which this container command
# skips — so the 4,827-row classification never reached the VM database.
if ! node scripts/apply-fir-ui-classification.mjs; then
  echo "[start-cms] WARNING: FIR UI classification failed; continuing." >&2
fi

# The seeds above are additive, so this must pass. Exit 1 means a user-created
# row disappeared during startup — surface it loudly instead of losing it
# quietly. Any other non-zero code means the check itself could not run.
guard_status=0
node scripts/data-guard.mjs --verify "$GUARD_BASELINE" || guard_status=$?
case "$guard_status" in
  0) ;;
  1)
    echo "[start-cms] CRITICAL: startup seeds removed rows that existed before this start." >&2
    echo "[start-cms]           The app will still start; restore the pre-deploy backup and investigate." >&2
    ;;
  *)
    echo "[start-cms] WARNING: could not verify data after startup seeds (data-guard exit $guard_status)." >&2
    ;;
esac

# Remember the healthy state so the next start can detect a replaced database.
node scripts/data-guard.mjs --snapshot "$PERSIST_MARKER" \
  || echo "[start-cms] WARNING: could not update the last-known data marker." >&2

exec ./node_modules/.bin/next start -p 8091
