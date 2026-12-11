#!/bin/sh
set -eu

: "${POSTGRES_DATABASE_URL:?Set POSTGRES_DATABASE_URL before starting CMS}"
./node_modules/.bin/prisma migrate deploy --schema /app/runtime-postgresql/schema.prisma

seed_file=${CMS_ACCOUNTS_SEED_FILE:-/run/cms-bootstrap/accounts-seed.json}
if [ -f "$seed_file" ] || [ -n "${CMS_ACCOUNTS_SEED_FILE:-}" ]; then
  CMS_ACCOUNTS_SEED_FILE="$seed_file" node scripts/seed-accounts.mjs --bootstrap
fi

node scripts/sync-5-accounts.mjs
node scripts/sync-fir-76-2024.mjs

# HRMS roster sync (officers/SHO/IO/MHC/MM) - only when the VM .env provides
# HRMS_DATABASE_URL (setu_dev restored on the VM). The script itself exits 0
# when the variable is missing; the guard keeps a failing HRMS connection from
# blocking the app from starting.
if ! node scripts/sync-hrms-panipat-district.mjs; then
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

# One-shot number corrections for cases registered before the numbering fix.
# Idempotent: a case already carrying its register number is skipped, so this is
# safe to run on every start.
if ! node scripts/fix-known-fir-numbers.mjs; then
  echo "[start-cms] WARNING: known FIR number fix failed; continuing." >&2
fi

exec ./node_modules/.bin/next start -p 8091
