# Daily DB backup — plan + exact commands

Status today (11 Dec 2026): the repo has the backup *scripts*, but **no schedule
is registered anywhere**, so no backup runs on its own. Verified on this PC:

- Windows Task Scheduler: no CMS/backup task (only Microsoft `AppListBackup`).
- `output\gdrive-sync\` is empty — no dump has ever been written here.
- `rclone` is not installed and `%APPDATA%\rclone\rclone.conf` does not exist.
- PostgreSQL 17 service `postgresql-x64-17` is Running; `smart_cms` = 114 MB / 35 tables.
- `public\uploads` = 4017 files / 791 MB, `prisma\storage` = 1.6 MB, `prisma\case-analysis` = 0.3 MB.
- App runs as `next dev` (user `HP`, not elevated) — a per-user task is enough, admin is not required.

Two independent halves, do them in this order:

| Half | Needs | Can be automated now? |
|---|---|---|
| Local dump + retention | nothing (pg_dump exists at `C:\Program Files\PostgreSQL\17\bin\pg_dump.exe`) | yes |
| Google Drive upload | one-time `rclone config` Google login by you | after that login |

---

## Step 1 — the daily dump script

The script is committed at [daily-db-backup.ps1](daily-db-backup.ps1). It writes a
**dated** dump (never overwrites yesterday's), a small storage tgz, deletes
anything older than 30 days, logs to `output\gdrive-sync\backup.log`, and exits
non-zero on failure. Verified once on 11 Dec 2026: exit 0, dump 18.6 MB,
229 TOC entries, storage tgz 1.49 MB / 22 files.

Its content, for reference:

```powershell
#requires -Version 5.1
param(
  [int]$KeepDays = 30,
  [string]$PgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe'
)
$ErrorActionPreference = 'Stop'
$root   = Resolve-Path (Join-Path $PSScriptRoot '..')
$outDir = Join-Path $root 'output\gdrive-sync'
$dbDir  = Join-Path $outDir 'db'
$filDir = Join-Path $outDir 'files'
$log    = Join-Path $outDir 'backup.log'
foreach ($d in $outDir, $dbDir, $filDir) { New-Item -ItemType Directory -Force -Path $d | Out-Null }
function Log($m) { "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $m" | Tee-Object -FilePath $log -Append }

try {
  if (-not (Test-Path $PgDump)) { throw "pg_dump not found: $PgDump" }
  $line = Get-Content (Join-Path $root '.env.local') |
          Where-Object { $_ -match '^POSTGRES_DATABASE_URL=' } | Select-Object -First 1
  if (-not $line) { throw 'POSTGRES_DATABASE_URL missing in .env.local' }
  $url = ($line -split '=', 2)[1].Trim().Trim('"').Trim("'")

  $stamp = (Get-Date).ToString('yyyy-MM-dd_HHmm')
  $dump  = Join-Path $dbDir "cms-db-$stamp.dump"
  & $PgDump --no-owner --no-privileges -Fc -f $dump $url
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $dump)) { throw 'pg_dump FAILED' }
  if ((Get-Item $dump).Length -lt 1MB) { throw "dump suspiciously small: $dump" }
  Log ("[ok] db  " + (Split-Path $dump -Leaf) + " " + [math]::Round((Get-Item $dump).Length/1MB,1) + " MB")

  $tgz = Join-Path $filDir "cms-storage-$stamp.tgz"
  tar -czf $tgz -C $root prisma/storage prisma/case-analysis
  if ($LASTEXITCODE -ne 0) { throw 'storage tar FAILED' }
  Log ("[ok] files " + (Split-Path $tgz -Leaf))

  Get-ChildItem $dbDir, $filDir -File | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } |
    ForEach-Object { Remove-Item $_.FullName -Force; Log "[prune] $($_.Name)" }

  Log '[done] local backup complete'
  exit 0
} catch {
  Log "[FAIL] $($_.Exception.Message)"
  exit 1
}
```

Test it once by hand (first run is the only real proof):

```powershell
cd 'D:\CMS AK'
powershell -ExecutionPolicy Bypass -File .\deploy\daily-db-backup.ps1
Get-ChildItem .\output\gdrive-sync\db | Select-Object Name,@{n='MB';e={[math]::Round($_.Length/1MB,1)}}
Get-Content .\output\gdrive-sync\backup.log -Tail 10
```

You should get `cms-db-<date>_<time>.dump` (Features-compressed, so well under the
114 MB database size — first run tells you the real number) and
`[done] local backup complete` in the log.

---

## Step 2 — schedule it daily at 23:00 (Windows, this PC)

`-LogonType Interactive` = runs only while `HP` is logged on (no stored password,
no admin needed). Standard for a station PC that stays logged in.

```powershell
$task = 'CMS Daily DB Backup'
$act  = New-ScheduledTaskAction -Execute 'powershell.exe' `
          -Argument '-NoProfile -ExecutionPolicy Bypass -File "D:\CMS AK\deploy\daily-db-backup.ps1"' `
          -WorkingDirectory 'D:\CMS AK'
$trg  = New-ScheduledTaskTrigger -Daily -At 23:00
$prn  = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$set  = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
          -ExecutionTimeLimit (New-TimeSpan -Minutes 90) -WakeToRun
Register-ScheduledTask -TaskName $task -Action $act -Trigger $trg -Principal $prn -Settings $set -Description 'Nightly pg_dump of smart_cms + storage archive, 30-day retention' -Force
```

Verify + run it once immediately:

```powershell
Start-ScheduledTask -TaskName 'CMS Daily DB Backup'
Start-Sleep -Seconds 45
Get-ScheduledTaskInfo -TaskName 'CMS Daily DB Backup' | Select-Object LastRunTime,LastTaskResult,NextRunTime
Get-Content 'D:\CMS AK\output\gdrive-sync\backup.log' -Tail 10
```

`LastTaskResult = 0` means success. Remove everything with:

```powershell
Unregister-ScheduledTask -TaskName 'CMS Daily DB Backup' -Confirm:$false
```

If `Register-ScheduledTask` is refused (some locked-down PCs), the GUI route is
identical: Task Scheduler → Create Basic Task → name it → Daily 23:00 → Start a
program → program `powershell.exe`, arguments
`-NoProfile -ExecutionPolicy Bypass -File "D:\CMS AK\deploy\daily-db-backup.ps1"`,
start in `D:\CMS AK` → finish → task properties → "Run only when user is logged on".

---

## Step 3 — Google Drive upload (needs your one-time login)

Nothing can upload until a `gdrive` remote exists; the OAuth consent happens in a
browser and only you can complete it.

```powershell
winget install Rclone.Rclone          # the portable copy gdrive-backup.ps1 expects is not present
# open a NEW terminal so PATH is picked up, then:
rclone config                          # n) new remote  name> gdrive  storage> drive
                                       # auto config> y  (browser kholo, apne account se allow karo)
rclone lsd gdrive:                     # kuch dikhna chahiye = login theek hai
```

Then push today's dated files (rclone `copy` never deletes remote files, so Drive
builds up daily history):

```powershell
cd 'D:\CMS AK'
rclone copy .\output\gdrive-sync\db\    gdrive:cms-transfer\db    --progress
rclone copy .\output\gdrive-sync\files\ gdrive:cms-transfer\files --progress
rclone copy .\public\uploads            gdrive:cms-uploads        --transfers 4 --progress
```

`cms-uploads` is incremental — only new/changed evidence files move (~791 MB first time,
a few MB after that). The existing helper `deploy\update-gdrive-backup.ps1` does the
dump + storage tgz + all three uploads in one shot, so once rclone is configured you can
simply schedule **that** script instead of step 1's, or append these three `rclone copy`
lines to `daily-db-backup.ps1` and keep one task.

---

## Step 4 — off-VM / second copy (do not skip)

A backup sitting on the same disk as the DB is not a backup. Pick one:

```powershell
# A) second PC / NAS on the LAN (robocopy mirror, weekly)
robocopy 'D:\CMS AK\output\gdrive-sync' '\\BACKUP-PC\cms-backup' /MIR /R:2 /W:5 /LOG+:'D:\CMS AK\output\gdrive-sync\copy.log' /TEE

# B) pendrive (existing helper script)
powershell -ExecutionPolicy Bypass -File .\deploy\make-pendrive-backup.ps1
```

---

## Step 5 — monthly restore drill (5 minutes, proves the dump is usable)

Never restore over live `smart_cms`. Use a throwaway database:

```powershell
$bin = 'C:\Program Files\PostgreSQL\17\bin'
$env:PGPASSWORD = '<postgres password from .env.local>'
$latest = Get-ChildItem 'D:\CMS AK\output\gdrive-sync\db\*.dump' | Sort-Object LastWriteTime -Descending | Select-Object -First 1

& "$bin\psql.exe" -U postgres -h localhost -p 5432 -d postgres -c "DROP DATABASE IF EXISTS cms_restore_test"
& "$bin\psql.exe" -U postgres -h localhost -p 5432 -d postgres -c "CREATE DATABASE cms_restore_test"
& "$bin\pg_restore.exe" -U postgres -h localhost -p 5432 -d cms_restore_test --no-owner --no-privileges $latest.FullName

# sanity: expect 35 tables, FirRecord ~4030, User ~72
& "$bin\psql.exe" -U postgres -h localhost -p 5432 -d cms_restore_test -tAc 'select count(*) from information_schema.tables where table_schema = ''public'';'
& "$bin\psql.exe" -U postgres -h localhost -p 5432 -d cms_restore_test -tAc 'select count(*) from "FirRecord";'

& "$bin\psql.exe" -U postgres -h localhost -p 5432 -d postgres -c "DROP DATABASE cms_restore_test"
```

If `pg_restore` errors here, the nightly job is writing something useless — fix it before you need it.

---

## If the live CMS runs on the Linux/Docker VM instead

That path already exists in [backup-cms.sh](backup-cms.sh); just execute the
scheduling part from [BACKUP-SETUP.md](BACKUP-SETUP.md):

```bash
cd /opt/cms
chmod +x deploy/backup-cms.sh
export CMS_ENV_FILE=/opt/cms/.env
export CMS_PG_CONTAINER=$(docker compose ps -q db 2>/dev/null || true)   # only if Postgres is a container
./deploy/backup-cms.sh

echo '0 23 * * * root /opt/cms/deploy/backup-cms.sh >> /var/log/cms-backup.log 2>&1' > /etc/cron.d/cms-backup
echo '0 4 * * 0 root rsync -a --delete /var/backups/cms/ backupuser@BACKUP-PC-IP:/backups/cms/' > /etc/cron.d/cms-backup-offsite
chmod 644 /etc/cron.d/cms-backup /etc/cron.d/cms-backup-offsite

tail -5 /var/log/cms-backup.log        # expect "[backup] OK <date> -> /var/backups/cms (db + files)"
ls -lh /var/backups/cms/
```

On the VM, Google Drive is optional: `rclone copy /var/backups/cms gdrive:cms-transfer/vm`
works the same way once `rclone config` is done on that host (needs a browser or
`rclone config --auth-no-open-browser` + token paste).

---

## One-line summary of what is missing today

1. `deploy\daily-db-backup.ps1` — now committed and test-run (Step 1); only the schedule is missing.
2. A registered 23:00 task — does not exist (Step 2).
3. `rclone` + `gdrive` remote — not installed, never authorized (Step 3).
4. Off-machine copy and a restore drill — none has ever run (Steps 4–5).
