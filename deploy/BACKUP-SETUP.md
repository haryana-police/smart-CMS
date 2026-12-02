# CMS VM Backup Setup (for VM Admin)

Nightly backups of the CMS database (FIR/complaints/GD records) and the
evidence/attachment files Docker volume. Time required: ~10 minutes.

## Prerequisites
- You have root/ssh on the VM where `docker-compose.yml` runs.
- The CMS `.env` file on the VM contains `POSTGRES_DATABASE_URL=postgresql://...`
  (default expected at `/opt/cms/.env` — adjust `CMS_ENV_FILE` below if different).
- `pg_dump` available on the VM host. If PostgreSQL runs as a Docker container
  instead, note its container name for step 3.

## Setup

```bash
cd <directory containing docker-compose.yml>   # e.g. /opt/cms

# 1. Get the latest repo (script is inside: deploy/backup-cms.sh)
git pull

# 2. Make the script executable
chmod +x deploy/backup-cms.sh

# 3. Run once manually to test
#    - If .env is NOT at /opt/cms/.env, set its path first:
#      export CMS_ENV_FILE=/actual/path/.env
#    - If PostgreSQL runs as a Docker container, also set:
#      export CMS_PG_CONTAINER=<postgres-container-name>
./deploy/backup-cms.sh

#    Expected output: "[backup] OK <date> -> /var/backups/cms (db + files)"
#    Check: ls -lh /var/backups/cms/   -> cms-db-*.dump + cms-files-*.tgz

# 4. Schedule nightly at 23:00
echo '0 23 * * * root /opt/cms/deploy/backup-cms.sh >> /var/log/cms-backup.log 2>&1' \
  > /etc/cron.d/cms-backup

# 5. Copy backups OFF this VM weekly (replace target with a second PC/NAS):
#    echo '0 4 * * 0 root rsync -a --delete /var/backups/cms/ backupuser@BACKUP-PC-IP:/backups/cms/' \
#      > /etc/cron.d/cms-backup-offsite
```

## Notes
- Backups land in `/var/backups/cms/` (override with `CMS_BACKUP_DIR`).
- Files older than 30 days are auto-deleted (override with `CMS_BACKUP_KEEP_DAYS`).
- Docker log rotation is now configured in docker-compose.yml (10 MB x 3 per
  container) — applies after the next `docker compose up -d`.

## Monthly restore drill (5 minutes, strongly recommended)
```bash
# 1. Restore the DB dump into a THROWAWAY database (never the live one):
psql "$POSTGRES_DATABASE_URL" -c "CREATE DATABASE cms_restore_test"
TEST_URL="$(echo "$POSTGRES_DATABASE_URL" | sed 's|/cms_ak|/cms_restore_test|')"
pg_restore -d "$TEST_URL" --no-owner --role=cms_test \
  /var/backups/cms/cms-db-<LATEST>.dump

# 2. Untar the files archive into a throwaway volume:
docker run --rm -v 18k-cms-db-test:/restore -v /var/backups/cms:/backup alpine \
  sh -c "cd /restore && tar xzf /backup/cms-files-<LATEST>.tgz"

# 3. Drop the throwaway db + volume afterwards:
psql "$POSTGRES_DATABASE_URL" -c "DROP DATABASE cms_restore_test"
docker volume rm 18k-cms-db-test
```
If step 1 or 2 fails, the backup is not trustworthy — escalate immediately.
