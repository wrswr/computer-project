param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\deploy\.env.production'),
  [string]$ProjectName = 'pcworld-prod',
  [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\backups')
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.production.yaml'
$envPath = (Resolve-Path -LiteralPath $EnvFile).Path
. (Join-Path $PSScriptRoot 'production-env-guard.ps1')
Assert-PcworldProductionEnvironment $envPath
$encryptionKey = $null
foreach ($line in Get-Content -LiteralPath $envPath) {
  if ($line -match '^\s*BACKUP_ENCRYPTION_KEY=(.*)$') { $encryptionKey = $matches[1].Trim().Trim('"').Trim("'"); break }
}
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')
if ($encryptionKey -notmatch '^[0-9A-Fa-f]{64}$') { throw 'Set BACKUP_ENCRYPTION_KEY to 64 hexadecimal characters in the production env file.' }
New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null
$outputRoot = (Resolve-Path -LiteralPath $OutputDirectory).Path
$fileName = 'pcworld-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8) + '.dump'
$containerPath = '/tmp/' + $fileName
$plainPath = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-backup-' + [Guid]::NewGuid().ToString('N') + '.dump')
$verifiedPlainPath = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-backup-verify-' + [Guid]::NewGuid().ToString('N') + '.dump')
$encryptedTemporaryPath = Join-Path $outputRoot ($fileName + '.enc-tmp-' + [Guid]::NewGuid().ToString('N'))
$backupPath = Join-Path $outputRoot ($fileName + '.enc')
$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', $ProjectName)

Push-Location $projectRoot
try {
  & docker @composeArgs exec -T db sh -ec "pg_dump -U pcworld -d pcworld -Fc -f '$containerPath' && test -s '$containerPath'"
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL backup failed.' }
  & docker @composeArgs cp ('db:' + $containerPath) $plainPath
  if ($LASTEXITCODE -ne 0) { throw 'Could not copy the database backup out of the container.' }
  $plainBackup = Get-Item -LiteralPath $plainPath
  if ($plainBackup.Length -lt 128) { throw 'The resulting database backup is unexpectedly small.' }
  $expectedPlainHash = (Get-FileHash -LiteralPath $plainPath -Algorithm SHA256).Hash
  Protect-PcworldBackup -InputPath $plainPath -OutputPath $encryptedTemporaryPath -HexKey $encryptionKey
  Unprotect-PcworldBackup -InputPath $encryptedTemporaryPath -OutputPath $verifiedPlainPath -HexKey $encryptionKey
  $verifiedPlain = Get-Item -LiteralPath $verifiedPlainPath
  $verifiedPlainHash = (Get-FileHash -LiteralPath $verifiedPlainPath -Algorithm SHA256).Hash
  if ($verifiedPlain.Length -ne $plainBackup.Length -or $verifiedPlainHash -ne $expectedPlainHash) {
    throw 'Encrypted backup read-back did not reproduce the original database archive.'
  }
  Move-Item -LiteralPath $encryptedTemporaryPath -Destination $backupPath
  Remove-Item -LiteralPath $plainPath -Force
  $backup = Get-Item -LiteralPath $backupPath
  $hash = (Get-FileHash -LiteralPath $backupPath -Algorithm SHA256).Hash
  Write-Output "Backup: $backupPath"
  Write-Output "Size: $($backup.Length) bytes"
  Write-Output "SHA256: $hash"
  Write-Output 'Readback: HMAC accepted; decrypted payload SHA-256 matches the pg_dump output.'
} finally {
  try {
    & docker @composeArgs exec -T db rm -f $containerPath 2>$null | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the temporary archive from the database container.' }
  } catch {
    Write-Warning 'Could not remove the temporary archive from the database container.'
  }
  foreach ($temporaryPath in @($plainPath, $verifiedPlainPath, $encryptedTemporaryPath)) {
    try {
      if (Test-Path -LiteralPath $temporaryPath) { Remove-Item -LiteralPath $temporaryPath -Force }
    } catch {
      Write-Warning ('Could not remove a temporary backup file: ' + [IO.Path]::GetFileName($temporaryPath))
    }
  }
  Pop-Location
}
