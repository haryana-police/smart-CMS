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

exec ./node_modules/.bin/next start -p 8091
