# CMS backup updater - local se Google Drive par incremental sync.
#
# Usage (PowerShell, project root se):
#   powershell -File deploy/update-gdrive-backup.ps1
#   powershell -File deploy/update-gdrive-backup.ps1 -FullTar   # force full tgz banana
#
# Kya karta hai:
#   1. PostgreSQL cms_ak ka fresh pg_dump banata hai (har baar poora, sirf ~11 MB)
#   2. rclone installed ho to:
#        - dump ko gdrive:cms-transfer par replace karta hai
#        - public/uploads ko gdrive:cms-uploads par INCREMENTAL copy karta hai
#          (sirf naye/badle files upload hote hain - 600 MB dobara nahi jata)
#        - prisma storage+case-analysis ka chhota tar bhi replace karta hai
#   3. rclone NAHI hai to manual mode: last backup ke baad ke naye files ka
#      chhota incremental tgz banata hai (browser se Drive par upload karo)
#
# Ek baar setup: winget install Rclone.Rclone   |   rclone config   (remote name: gdrive)

#requires -Version 5.1
param(
  [switch]$FullTar
)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

# --- 1) Fresh DB dump (hamesha poora - chhota hai) ---------------------------
$url = ((Get-Content .env.local | Where-Object { $_ -match '^POSTGRES_DATABASE_URL=' }) -split '=', 2)[1].Trim()
$outDir = 'output/gdrive-sync'
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$pgDump = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe'
if (-not (Test-Path $pgDump)) { throw "pg_dump not found at $pgDump - path adjust karo" }
& $pgDump --no-owner --no-privileges -Fc -f "$outDir/cms-db.dump" $url
if ($LASTEXITCODE -ne 0) { throw 'pg_dump FAILED' }
$dumpMB = [math]::Round((Get-Item "$outDir/cms-db.dump").Length / 1MB, 1)
Write-Host "[ok] cms-db.dump refreshed ($dumpMB MB)"

# --- 2) Storage + case-analysis ka chhota tar --------------------------------
tar -czf "$outDir/cms-storage.tgz" prisma/storage prisma/case-analysis
if ($LASTEXITCODE -ne 0) { throw 'storage tar FAILED' }
Write-Host '[ok] cms-storage.tgz refreshed'

# --- 3) Drive sync ------------------------------------------------------------
$rclone = Get-Command rclone -ErrorAction SilentlyContinue
if ($rclone) {
  rclone copy "$outDir/cms-db.dump" gdrive:cms-transfer --progress
  if ($LASTEXITCODE -ne 0) { throw 'rclone dump upload FAILED (rclone config me remote "gdrive" hai?)' }

  if (-not $FullTar) {
    # Incremental: sirf naye/badle files jaate hain
    rclone copy public/uploads gdrive:cms-uploads --transfers 4 --progress
    if ($LASTEXITCODE -ne 0) { throw 'rclone uploads sync FAILED' }
    Write-Host '[ok] gdrive:cms-uploads synced (sirf naye files transfer hue)'
  } else {
    $stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
    tar -czf "$outDir/cms-uploads-full-$stamp.tgz" -C public uploads
    rclone copy "$outDir/cms-uploads-full-$stamp.tgz" gdrive:cms-transfer --progress
    Write-Host "[ok] full tar uploaded: cms-uploads-full-$stamp.tgz"
  }

  rclone copy "$outDir/cms-storage.tgz" gdrive:cms-transfer --progress
  Get-Date -Format 'yyyy-MM-dd HH:mm:ss' | Out-File "$outDir/.last-backup" -Encoding ascii
  Write-Host '[done] Google Drive par backup update ho gaya.'
} else {
  # --- Manual mode (rclone install nahi hai) --------------------------------
  $marker = Join-Path $outDir '.last-backup'
  if (Test-Path $marker) {
    $raw = (Get-Content $marker -ErrorAction SilentlyContinue | Select-Object -First 1).Trim()
    if ($raw) {
      # Purane ISO-format markers ko bhi bsdtar-friendly format me normalize karo
      try { $since = ([datetime]::Parse($raw)).ToString('yyyy-MM-dd HH:mm:ss') } catch { $since = '' }
    }
  }
  if (-not $since) { $since = '' }
  $stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
  if ($since) {
    $incTgz = "$outDir/cms-updates-$stamp.tgz"
    tar -czf $incTgz "--newer-mtime=$since" -C public uploads
    if ($LASTEXITCODE -ne 0) { throw 'incremental tar FAILED' }
    $cnt = (tar -tzf $incTgz | Measure-Object).Count
    Write-Host "[ok] incremental tar bana: cms-updates-$stamp.tgz ($cnt entries, $since ke baad wali files)"
  } else {
    Write-Host '[info] Pehli baar - poori uploads folder browser se upload karo (ya rclone install karo).'
  }
  Get-Date -Format 'yyyy-MM-dd HH:mm:ss' | Out-File $marker -Encoding ascii
  Write-Host ''
  Write-Host '[rclone missing] Install karo:  winget install Rclone.Rclone'
  Write-Host 'Phir remote banao:              rclone config   (name: gdrive, storage: drive)'
  Write-Host 'Iske baad ye script har baar sirf naya dump + naye files upload karegi.'
  Write-Host ''
  Write-Host 'Manual (browser) upload abhi ke liye:'
  Write-Host "  - $outDir/cms-db.dump      (Drive: cms-transfer me pehle wale ki jagah replace)"
  Write-Host "  - $outDir/cms-storage.tgz  (same)"
  if ($since -and (Test-Path "$outDir/cms-updates-$stamp.tgz")) {
    Write-Host "  - $outDir/cms-updates-$stamp.tgz  (VM par existing uploads ke UPAR extract karna)"
  }
}
