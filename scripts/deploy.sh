#!/bin/sh
# Deploy the CMS container on the test VM.
set -eu
cd "$(dirname "$0")/.."

if [ "${1:-}" != "--no-pull" ]; then
  echo "== sync"
  if ! git remote get-url upstream >/dev/null 2>&1; then
    git remote add upstream https://github.com/haryana-police/smart-CMS.git
  fi
  git pull --ff-only upstream main
  git log --oneline -1
fi

# AI-Investigation is a sibling checkout, not part of this image. Pull it here so
# the pairing step at the end rebuilds InvestiQ from the code that was just
# pushed; otherwise its container keeps running last month's build and the new
# Telecom view never appears. A dirty or diverged checkout is reported, not fatal.
INVESTIQ_DIR_PULL="${AI_INVESTIGATION_DIR:-../AI-Investigation}"
if [ -f "$INVESTIQ_DIR_PULL/backend/server.js" ] && [ -d "$INVESTIQ_DIR_PULL/.git" ]; then
  echo "== sync AI-Investigation"
  if git -C "$INVESTIQ_DIR_PULL" pull --ff-only; then
    git -C "$INVESTIQ_DIR_PULL" log --oneline -1
  else
    echo "WARNING: AI-Investigation pull failed (local changes or divergence)." >&2
    echo "         Rebuilding from the code already on disk." >&2
  fi
fi

echo "== build"
sudo docker compose build cms

echo "== verify PostgreSQL connectivity"
sudo docker compose run --rm --no-deps -T cms sh -ec '
  : "${POSTGRES_DATABASE_URL:?Set POSTGRES_DATABASE_URL in the hosted Compose environment}"
  printf "SELECT 1;\n" | ./node_modules/.bin/prisma db execute --stdin --schema /app/runtime-postgresql/schema.prisma
'

# --- data safety -------------------------------------------------------------
# 1) Full database dump + files archive BEFORE anything is rebuilt, so every
#    deploy has a rollback point even if a migration or seed goes wrong.
# 2) A row-count baseline stored on the persistent volume; it is re-checked
#    after the new container starts. A deploy that loses user rows fails here
#    instead of silently shipping an empty register.
echo "== pre-deploy backup"
if [ -f deploy/backup-cms.sh ]; then
  if sh deploy/backup-cms.sh; then
    echo "   backup ok"
  else
    echo "WARNING: pre-deploy backup failed — fix this before trusting a rollback." >&2
  fi
else
  echo "   deploy/backup-cms.sh not found — skipping pre-deploy backup"
fi

echo "== record data baseline"
BASELINE=/app/prisma/.deploy/pre-deploy.json
if sudo docker compose exec -T cms node scripts/data-guard.mjs --snapshot "$BASELINE"; then
  echo "   baseline saved ($BASELINE)"
else
  echo "WARNING: could not record a data baseline (container not running?); post-deploy verification will be skipped." >&2
  BASELINE=""
fi

echo "== restart"
if ! sudo docker compose up -d --force-recreate --wait --wait-timeout 120 cms; then
  sudo docker compose logs --tail=80 cms
  exit 1
fi

echo "== verify login endpoint"
curl --fail --silent --show-error --output /dev/null --write-out "app_http=%{http_code}\n" \
  http://127.0.0.1:8091/login

echo "== verify user data preserved"
if [ -n "${BASELINE:-}" ]; then
  VERIFY_FLAGS=""
  if [ "${CMS_ALLOW_DATA_LOSS:-false}" = "true" ]; then VERIFY_FLAGS="--allow-loss"; fi
  if sudo docker compose exec -T cms node scripts/data-guard.mjs --verify "$BASELINE" $VERIFY_FLAGS; then
    echo "   no rows lost"
  else
    echo "ERROR: this deploy lost database rows (see the table list above)." >&2
    echo "       Restore the newest dump in /var/backups/cms before serving traffic." >&2
    echo "       If the loss was intentional, re-run with CMS_ALLOW_DATA_LOSS=true." >&2
    exit 1
  fi
else
  echo "   skipped (no baseline was recorded)"
fi

# AI-Investigation SSO pairing. The shared HMAC secret is NEVER committed to git
# (see .gitignore / docs/ai-investigation-link.md); this step pairs both sides on
# the box after every deploy, so "AI Investigation" opens from CMS right away.
# sync-investiq.sh reuses an existing valid secret, or mints one and writes it to:
#   smart-CMS/.env, AI-Investigation/backend/.env, AI-Investigation/.env
# then restarts the InvestiQ service and proves the handshake with a signed probe.
echo "== pair AI-Investigation SSO env"
if [ -f deploy/sync-investiq.sh ]; then
  if sh deploy/sync-investiq.sh --public-url "${AI_INVESTIGATION_PUBLIC_URL:-http://112.196.123.220:18093}"; then
    echo "== AI-Investigation SSO verified"
  else
    echo "WARNING: AI-Investigation is not paired; 'AI Investigation' will not open from CMS." >&2
    echo "         Run on the VM: sh deploy/sync-investiq.sh --public-url <investiq-url>" >&2
  fi
else
  echo "   deploy/sync-investiq.sh not found - skipping SSO pairing"
fi

echo "deploy ok"
