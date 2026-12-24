#!/bin/sh
# CMS nightly backup: PostgreSQL database + evidence/files Docker volume.
#
# Install on the live VM:
#   1. Copy this file next to docker-compose.yml (e.g. /opt/cms/deploy/backup-cms.sh)
#   2. chmod +x backup-cms.sh
#   3. Cron (root):  /etc/cron.d/cms-backup
#      0 23 * * * root /opt/cms/deploy/backup-cms.sh >> /var/log/cms-backup.log 2>&1
#   4. Off-VM copy (second machine, weekly) in /etc/cron.d/cms-backup-offsite:
#      0 4 * * 0 root rsync -a --delete /var/backups/cms/ backup-user@BACKUP-PC:/backups/cms/
#
# Restore drill (run once a month to prove backups work):
#   pg_restore --list "$BACKUP_DIR/cms-db-LATEST.dump"   # inspect
#   pg_restore -h ... -p ... -U cms_test -d cms_ak_test --no-owner --role=cms_test cms-db-LATEST.dump
#   docker run --rm -v 18k-cms-db-test:/restore -v "$BACKUP_DIR":/backup alpine \
#     sh -c "cd /restore && tar xzf /backup/cms-files-LATEST.tgz"

set -eu

# --- Configuration (override via environment) -------------------------------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
DEFAULT_ENV_FILE="$SCRIPT_DIR/../.env"
if [ ! -f "$DEFAULT_ENV_FILE" ] && [ -f /opt/cms/.env ]; then
  DEFAULT_ENV_FILE=/opt/cms/.env
fi
ENV_FILE="${CMS_ENV_FILE:-$DEFAULT_ENV_FILE}"       # host .env with POSTGRES_DATABASE_URL
BACKUP_DIR="${CMS_BACKUP_DIR:-/var/backups/cms}"
KEEP_DAYS="${CMS_BACKUP_KEEP_DAYS:-30}"
FILES_VOLUME="${CMS_FILES_VOLUME:-18k-cms-db}"
# If PostgreSQL runs as a Docker container instead of natively on the VM,
# set CMS_PG_CONTAINER=<container-name> and pg_dump runs inside it.
PG_CONTAINER="${CMS_PG_CONTAINER:-}"

# --- Load POSTGRES_DATABASE_URL ---------------------------------------------
if [ -z "${POSTGRES_DATABASE_URL:-}" ] && [ -f "$ENV_FILE" ]; then
  RAW_LINE="$(grep -E '^[[:space:]]*POSTGRES_DATABASE_URL=' "$ENV_FILE" | tail -n 1 || true)"
  if [ -n "$RAW_LINE" ]; then
    POSTGRES_DATABASE_URL="$(printf '%s' "${RAW_LINE#*=}" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")"
  fi
fi
: "${POSTGRES_DATABASE_URL:?POSTGRES_DATABASE_URL not set (check CMS_ENV_FILE=$ENV_FILE)}"

# The app's URL is Prisma-shaped (postgresql://...?schema=public). pg_dump is a
# libpq client and rejects the unknown query parameter with
# "pg_dump: error: invalid URI query parameter: \"schema\"", which left a 0-byte
# dump. Connect with the same URL minus its query string.
PG_URL="$(printf '%s' "$POSTGRES_DATABASE_URL" | sed 's/?.*$//')"
# Host-side pg_dump cannot always resolve Docker's host.docker.internal alias.
if [ -z "$PG_CONTAINER" ]; then
  PG_URL="$(printf '%s' "$PG_URL" | sed 's/@host\.docker\.internal\([:/]\)/@127.0.0.1\1/')"
fi

STAMP="$(date +%F_%H%M)"
mkdir -p "$BACKUP_DIR"

# --- 1) Database dump --------------------------------------------------------
if [ -n "$PG_CONTAINER" ]; then
  docker exec "$PG_CONTAINER" pg_dump "$PG_URL" -Fc \
    > "$BACKUP_DIR/cms-db-$STAMP.dump"
else
  pg_dump "$PG_URL" -Fc -f "$BACKUP_DIR/cms-db-$STAMP.dump"
fi
[ -s "$BACKUP_DIR/cms-db-$STAMP.dump" ] || { echo "[backup] DB dump is empty - FAILED"; exit 1; }

# --- 2) Evidence/attachment files volume -------------------------------------
docker run --rm -v "$FILES_VOLUME":/data:ro -v "$BACKUP_DIR":/backup alpine \
  tar czf "/backup/cms-files-$STAMP.tgz" -C /data .
[ -s "$BACKUP_DIR/cms-files-$STAMP.tgz" ] || { echo "[backup] files tar is empty - FAILED"; exit 1; }

# --- 3) Retention ------------------------------------------------------------
find "$BACKUP_DIR" -type f \( -name 'cms-db-*' -o -name 'cms-files-*' \) \
  -mtime "+$KEEP_DAYS" -delete

echo "[backup] OK $STAMP -> $BACKUP_DIR (db + files)"
