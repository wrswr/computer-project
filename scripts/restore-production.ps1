param(
  [Parameter(Mandatory = $true)]
  [string]$BackupPath,
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\deploy\.env.production'),
  [string]$ProjectName = 'pcworld-prod',
  [string]$BackupOutputDirectory = (Join-Path $PSScriptRoot '..\backups'),
  [switch]$ConfirmRestore
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmRestore) {
  throw 'Restore replaces database objects. Re-run with -ConfirmRestore after verifying the target stack and backup file.'
}
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.production.yaml'
$envPath = (Resolve-Path -LiteralPath $EnvFile).Path
. (Join-Path $PSScriptRoot 'production-env-guard.ps1')
Assert-PcworldProductionEnvironment $envPath
$backupFullPath = (Resolve-Path -LiteralPath $BackupPath).Path
if ((Get-Item -LiteralPath $backupFullPath).Length -lt 128) { throw 'Backup file is unexpectedly small.' }
$encryptionKey = $null
foreach ($line in Get-Content -LiteralPath $envPath) {
  if ($line -match '^\s*BACKUP_ENCRYPTION_KEY=(.*)$') { $encryptionKey = $matches[1].Trim().Trim('"').Trim("'"); break }
}
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')
if ($encryptionKey -notmatch '^[0-9A-Fa-f]{64}$') { throw 'Set BACKUP_ENCRYPTION_KEY to 64 hexadecimal characters in the production env file.' }
$containerPath = '/tmp/pcworld-restore-' + [Guid]::NewGuid().ToString('N') + '.dump'
$plainRestorePath = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-restore-' + [Guid]::NewGuid().ToString('N') + '.dump')
$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', $ProjectName)

Push-Location $projectRoot
try {
  Write-Output 'Creating a pre-restore backup of the current database.'
  $backupOutput = & (Join-Path $PSScriptRoot 'backup-production.ps1') -EnvFile $envPath -ProjectName $ProjectName -OutputDirectory $BackupOutputDirectory
  if ($LASTEXITCODE -ne 0) { throw 'Pre-restore backup failed; restore was stopped.' }
  if (-not ($backupOutput | Where-Object { $_ -like 'Readback: HMAC accepted; decrypted payload SHA-256 matches the pg_dump output.' })) {
    throw 'Pre-restore backup did not pass cryptographic read-back; restore was stopped.'
  }
  $backupLine = $backupOutput | Where-Object { $_ -like 'Backup: *' } | Select-Object -Last 1
  if (-not $backupLine) { throw 'Pre-restore backup did not report its encrypted archive.' }
  $rollbackPath = ($backupLine -replace '^Backup:\s*', '').Trim()
  if ($rollbackPath -notmatch '\.dump\.enc$' -or -not (Test-Path -LiteralPath $rollbackPath -PathType Leaf) -or (Get-Item -LiteralPath $rollbackPath).Length -lt 128) {
    throw 'Pre-restore rollback point is missing, unencrypted, or unexpectedly small.'
  }
  foreach ($line in $backupOutput) { Write-Output $line }
  Unprotect-PcworldBackup -InputPath $backupFullPath -OutputPath $plainRestorePath -HexKey $encryptionKey
  if ((Get-Item -LiteralPath $plainRestorePath).Length -lt 128) { throw 'Decrypted database backup is unexpectedly small.' }
  & docker @composeArgs cp $plainRestorePath ('db:' + $containerPath)
  if ($LASTEXITCODE -ne 0) { throw 'Could not copy the selected backup into the database container.' }
  & docker @composeArgs exec -T db pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --single-transaction -U pcworld -d pcworld $containerPath
  if ($LASTEXITCODE -ne 0) { throw 'Database restore failed. The selected archive remains in the backups folder.' }
  & docker @composeArgs exec -T db rm -f $containerPath
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Restore completed, but its temporary archive could not be removed.' }
  & docker @composeArgs exec -T api node -e "fetch('http://127.0.0.1:3000/api/health').then(async (r) => { if (!r.ok) process.exit(1); console.log(await r.text()); }).catch(() => process.exit(1))"
  if ($LASTEXITCODE -ne 0) { throw 'Database restore finished, but the API health check failed.' }
} finally {
  try {
    if (Test-Path -LiteralPath $plainRestorePath) { Remove-Item -LiteralPath $plainRestorePath -Force }
  } catch {
    Write-Warning ('Could not remove decrypted temporary restore file: ' + [IO.Path]::GetFileName($plainRestorePath))
  }
  try {
    & docker @composeArgs exec -T db rm -f $containerPath 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the temporary restore archive from the database container.' }
  } catch {
    Write-Warning 'Could not remove the temporary restore archive from the database container.'
  }
  Pop-Location
}
