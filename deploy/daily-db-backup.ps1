#requires -Version 5.1
# CMS daily local backup: dated PostgreSQL dump + storage archive + 30-day retention.
#
#   powershell -ExecutionPolicy Bypass -File deploy/daily-db-backup.ps1
#   powershell -ExecutionPolicy Bypass -File deploy/daily-db-backup.ps1 -KeepDays 14
#
# Exit 0 = success, 1 = failure (so Task Scheduler reports a non-zero result).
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
