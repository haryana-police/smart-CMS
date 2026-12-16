#!/bin/sh
# Sync smart-CMS (Docker container 18k-cms) and AI-Investigation (InvestiQ) on the Test VM.
#
# Usage (run from smart-CMS root on the Test VM):
#   sh deploy/sync-investiq.sh http://112.196.123.220:18093
#   sh deploy/sync-investiq.sh --public-url http://112.196.123.220:18093 --investiq-dir ../AI-Investigation
set -eu
cd "$(dirname "$0")/.."

if [ $# -eq 0 ]; then
  echo "Usage: sh deploy/sync-investiq.sh <PUBLIC_INVESTIQ_URL> [extra sync-investiq.mjs flags]" >&2
  exit 1
fi

run_docker_compose() {
  if docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    docker compose "$@"
  else
    sudo docker compose "$@"
  fi
}

run_docker_exec() {
  if docker info >/dev/null 2>&1; then
    docker exec "$@"
  else
    sudo docker exec "$@"
  fi
}

echo "== 1/4 syncing smart-CMS and AI-Investigation env configuration"
node scripts/sync-investiq.mjs --docker "$@"

INVESTIQ_URL="$(grep -E '^AI_INVESTIGATION_URL=' .env | tail -n 1 | cut -d= -f2- | sed 's/^"//; s/"$//')"
echo "== 2/4 restarting AI-Investigation service (if managed by systemd)"
if command -v systemctl >/dev/null 2>&1; then
  if systemctl list-unit-files 2>/dev/null | grep -q '^investiq\.service'; then
    if [ "$(id -u)" -eq 0 ]; then
      systemctl restart investiq
    else
      sudo systemctl restart investiq
    fi
    echo "restarted investiq.service"
  else
    echo "NOTE: investiq.service not found; ensure AI-Investigation is running with backend/.env loaded (HOST=0.0.0.0)."
  fi
fi

# A containerised InvestiQ reads its environment when the container is created,
# so the secret just written to AI-Investigation/.env only takes effect after a
# recreate. Without this the handshake in step 4 keeps failing on an old secret.
INVESTIQ_DIR_GUESS="${AI_INVESTIGATION_DIR:-../AI-Investigation}"
if [ -f "$INVESTIQ_DIR_GUESS/docker-compose.yml" ]; then
  running_names() {
    if docker info >/dev/null 2>&1; then docker ps --format '{{.Names}}'; else sudo docker ps --format '{{.Names}}'; fi
  }
  if running_names 2>/dev/null | grep -qx '18k-investiq'; then
    # --build so the container runs the code in the checkout, not whatever image
    # was last built; --force-recreate so it re-reads the paired secret. Building
    # here is what makes a single `scripts/deploy.sh` enough: without it the new
    # Telecom view stays invisible even when the secret is correctly paired.
    echo "rebuilding and recreating the 18k-investiq container (code + paired secret)"
    if ! ( cd "$INVESTIQ_DIR_GUESS" && run_docker_compose up -d --build --force-recreate investiq ); then
      echo "WARNING: InvestiQ build failed; retrying with the image already present." >&2
      if ! ( cd "$INVESTIQ_DIR_GUESS" && run_docker_compose up -d --force-recreate investiq ); then
        echo "WARNING: could not recreate the 18k-investiq container." >&2
      fi
    fi
  else
    echo "NOTE: 18k-investiq container is not running here; skipped container recreate."
  fi
fi

echo "== 3/4 updating 18k-cms container with host-gateway bridge & .env"
run_docker_compose up -d --wait --wait-timeout 120 cms

echo "== 4/4 verifying container -> InvestiQ connectivity and shared SSO secret"
if ! run_docker_exec 18k-cms node -e "
  const crypto = require('node:crypto');
  const base = process.env.AI_INVESTIGATION_URL;
  const secret = process.env.AI_INVESTIGATION_SSO_SECRET || '';
  (async () => {
    const h = await fetch(base + '/api/health', { signal: AbortSignal.timeout(5000) });
    if (!h.ok) throw new Error('health HTTP ' + h.status);
    console.log('container->investiq health:', await h.text());
    const payload = Buffer.from(JSON.stringify({
      v: 1, purpose: 'cms-sync', jti: crypto.randomBytes(16).toString('hex'),
      iat: Date.now(), exp: Date.now() + 60000,
      user: { cmsUserId: 'sync_probe', pno: 'SYNC', name: 'Sync Probe', cmsRole: 'SUPER_ADMIN', district: '', stationName: '' }
    })).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    const r = await fetch(base + '/api/integrations/cms/sync-fir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CMS-Sync-Token': payload + '.' + sig },
      body: '{}',
      signal: AbortSignal.timeout(5000)
    });
    const text = await r.text();
    if (r.status === 400) { console.log('container->investiq SSO secret verified (OK)'); return; }
    throw new Error('SSO handshake failed (HTTP ' + r.status + '): ' + text);
  })().catch(e => { console.error(e.message || e); process.exit(1); });
"; then
  echo "WARNING: 18k-cms -> InvestiQ verification failed for $INVESTIQ_URL." >&2
  echo "Ensure AI-Investigation is listening on 0.0.0.0, port matches, and InvestiQ was restarted to load backend/.env." >&2
  exit 1
fi

echo "CMS + AI-Investigation sync complete."
