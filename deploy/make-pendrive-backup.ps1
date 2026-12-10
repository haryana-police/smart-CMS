# Copy everything needed to rebuild this project onto a pendrive / external disk.
#
#   powershell -File deploy/make-pendrive-backup.ps1 -Destination E:\CMS-BACKUP
#
# Creates, inside -Destination:
#   db\cms-db.dump        fresh PostgreSQL dump (pg_dump, ~13 MB)      <- the data
#   db\db-snapshot.json.gz  portable snapshot used by npm run db:bootstrap
#   uploads\              4017 FIR PDFs (791 MB)
#   storage\              prisma/storage evidence files
#   prisma\               seed JSONs (chandinibagh, complaints, accounts...)
#   src\ scripts\         application code
#   config\               package.json, tsconfig, next config, prisma schema
#   env\                  .env and .env.local  (SECRETS - keep this drive safe)
#   README-RESTORE.txt    how to bring it back up on a new machine
#
# Not copied on purpose: node_modules (npm ci), .next (npm run build), .git
# (the repository lives on GitHub).
param(
  [Parameter(Mandatory = $true)][string]$Destination,
  [switch]$SkipUploads
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root

if (-not (Test-Path $Destination)) { New-Item -ItemType Directory -Force -Path $Destination | Out-Null }
$dest = (Resolve-Path $Destination).Path
Write-Host "[backup] destination: $dest"

$pgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe'
$url = ((Get-Content .env.local | Where-Object { $_ -match '^POSTGRES_DATABASE_URL=' }) -split '=', 2)[1].Trim()

# 1. database
New-Item -ItemType Directory -Force -Path (Join-Path $dest 'db') | Out-Null
if (Test-Path $pgDump) {
  & $pgDump --no-owner --no-privileges -Fc -f (Join-Path $dest 'db\cms-db.dump') $url
  if ($LASTEXITCODE -ne 0) { throw 'pg_dump FAILED - is PostgreSQL running?' }
  Write-Host "[backup] db\cms-db.dump  $([math]::Round((Get-Item (Join-Path $dest 'db\cms-db.dump')).Length/1MB,1)) MB"
} else {
  Write-Warning "pg_dump not found at $pgDump - copy output\gdrive-sync\cms-backup-*.zip manually"
}
foreach ($f in 'prisma\backup\db-snapshot.json.gz', 'prisma\backup\schema.sql', 'prisma\backup\cms-storage.tgz') {
  if (Test-Path $f) { Copy-Item $f (Join-Path $dest 'db') -Force }
}

# 2. uploads (the big part)
if (-not $SkipUploads) {
  Write-Host '[backup] copying public/uploads (791 MB)...'
  robocopy 'public\uploads' (Join-Path $dest 'uploads') /E /NFL /NDL /NJH /NJS /NP | Out-Null
  Write-Host '[backup] uploads copied'
}

# 3. storage + seeds
robocopy 'prisma\storage' (Join-Path $dest 'storage') /E /NFL /NDL /NJH /NJS /NP | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $dest 'prisma') | Out-Null
Get-ChildItem 'prisma' -File -Filter *.json | ForEach-Object { Copy-Item $_.FullName (Join-Path $dest 'prisma') -Force }
if (Test-Path 'prisma\schema.prisma') { Copy-Item 'prisma\schema.prisma' (Join-Path $dest 'prisma') -Force }

# 4. code + config
robocopy 'src' (Join-Path $dest 'src') /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy 'scripts' (Join-Path $dest 'scripts') /E /NFL /NDL /NJH /NJS /NP | Out-Null
robocopy 'deploy' (Join-Path $dest 'deploy') /E /NFL /NDL /NJH /NJS /NP | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $dest 'config') | Out-Null
foreach ($f in 'package.json', 'package-lock.json', 'tsconfig.json', 'next.config.ts', 'next.config.js', 'next.config.mjs', 'eslint.config.mjs', 'postcss.config.mjs', 'tailwind.config.ts') {
  if (Test-Path $f) { Copy-Item $f (Join-Path $dest 'config') -Force }
}

# 5. env (secrets)
New-Item -ItemType Directory -Force -Path (Join-Path $dest 'env') | Out-Null
Get-ChildItem -Force -Filter '.env*' | Where-Object { -not $_.PSIsContainer } | ForEach-Object {
  Copy-Item $_.FullName (Join-Path $dest 'env') -Force
}
Write-Host '[backup] env/ copied - this drive now contains secrets and FIR data'

# 6. readme
@'
CMS project - restore from this drive
=====================================

What is here
  db\cms-db.dump          PostgreSQL dump (all FIRs, users, registers)
  db\db-snapshot.json.gz  portable snapshot (npm run db:bootstrap)
  db\schema.sql           exact database schema
  db\cms-storage.tgz      evidence storage archive
  uploads\                4017 FIR PDFs -> copy to public/uploads
  storage\                -> copy to prisma/storage
  prisma\                 seed JSONs + schema.prisma
  src\ scripts\ deploy\   application code (or use git clone)
  config\                 package.json, tsconfig, next config
  env\                    .env and .env.local (SECRETS)

Restore on a new machine
  1. Install Node 22 and PostgreSQL 17
  2. Get the code:  git clone https://github.com/haryana-police/smart-CMS.git cms
     (or copy src/ scripts/ config/ into an empty folder)
  3. npm ci
  4. Copy this drive's env\.env and env\.env.local next to package.json,
     and edit POSTGRES_DATABASE_URL for the new server
  5. Create the database:
       "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -U postgres cms_ak
  6. Restore data - either:
       "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -h 127.0.0.1 -U cms_test -d cms_ak --clean --if-exists db\cms-db.dump
     or the portable snapshot:
       copy db\db-snapshot.json.gz and db\schema.sql into prisma\backup\
       npm run db:bootstrap
  7. Copy uploads\* to public\uploads\ and storage\* to prisma\storage\
  8. npm run build  then  npm run start:safe
  9. Verify: npm run db:doctor   (expect FirRecord = 4017)

Security: this drive contains police FIR data and secrets. Keep it locked.
'@ | Out-File (Join-Path $dest 'README-RESTORE.txt') -Encoding utf8

# 7. summary
$total = (Get-ChildItem $dest -Recurse -File | Measure-Object -Property Length -Sum)
Write-Host ''
Write-Host ("[done] {0} files, {1} GB copied to {2}" -f $total.Count, [math]::Round($total.Sum/1GB,2), $dest)
