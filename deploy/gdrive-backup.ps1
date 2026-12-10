# Google Drive backup (portable rclone, no install needed)
#
#   powershell -File deploy/gdrive-backup.ps1              # sync now
#   powershell -File deploy/gdrive-backup.ps1 -Setup       # one-time: create the "gdrive" remote
#
# Uses the portable rclone that ships in output/gdrive-sync/rclone, so nothing
# has to be installed system-wide. After -Setup succeeds, plain runs upload:
#   cms-transfer/cms-db.dump        (database, ~13 MB)
#   cms-transfer/cms-storage.tgz    (evidence storage)
#   cms-uploads/...                 (PDFs, incremental - only new files)
param([switch]$Setup)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root

$rcloneDir = Get-ChildItem 'output/gdrive-sync/rclone' -Directory -ErrorAction SilentlyContinue |
  Where-Object { Test-Path (Join-Path $_.FullName 'rclone.exe') } | Select-Object -First 1
if (-not $rcloneDir) {
  throw 'Portable rclone missing. Download it again (see deploy/update-gdrive-backup.ps1 notes) or: winget install Rclone.Rclone'
}
$env:PATH = "$($rcloneDir.FullName);$env:PATH"
Write-Host "[gdrive] using $($rcloneDir.FullName)\rclone.exe"

if ($Setup) {
  Write-Host '[gdrive] one-time setup: create a remote named "gdrive" (Storage: drive, auto config: y)'
  & (Join-Path $rcloneDir.FullName 'rclone.exe') config
  exit $LASTEXITCODE
}

& (Join-Path $rcloneDir.FullName 'rclone.exe') listremotes | Out-Null
if ($LASTEXITCODE -ne 0 -or -not ((& (Join-Path $rcloneDir.FullName 'rclone.exe') listremotes) -match '^gdrive:')) {
  throw 'No "gdrive" remote configured. Run: powershell -File deploy/gdrive-backup.ps1 -Setup'
}

powershell -ExecutionPolicy Bypass -File 'deploy/update-gdrive-backup.ps1'
