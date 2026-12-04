param(
  [string]$ComposeFile = (Join-Path $PSScriptRoot '..\compose.production.yaml')
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composePath = (Resolve-Path -LiteralPath $ComposeFile).Path
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-backup-e2e-' + [Guid]::NewGuid().ToString('N'))
$backupDirectory = Join-Path $testRoot 'backups'
$envPath = Join-Path $testRoot '.env.production.test'
$projectName = 'pcworld-backup-' + [Guid]::NewGuid().ToString('N').Substring(0, 10)
$stackStarted = $false

function New-RandomHex([int]$Length) {
  $bytes = New-Object byte[] $Length
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $generator.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-', '') }
  finally { $generator.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Invoke-BackupDocker([string[]]$Arguments) {
  & docker @Arguments
  if ($LASTEXITCODE -ne 0) { throw 'Docker command failed during the isolated backup verification.' }
}

New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
$databaseKey = New-RandomHex 32
$backupKey = New-RandomHex 32
$adminToken = 'pcworld-backup-check-' + [Guid]::NewGuid().ToString('N')
$grafanaPassword = 'pcworld-backup-check-' + [Guid]::NewGuid().ToString('N')
@(
  'PUBLIC_HOSTNAME=backup-check.invalid'
  'PUBLIC_BIND_ADDRESS=127.0.0.1'
  'PUBLIC_HTTP_PORT=18080'
  'PUBLIC_HTTPS_PORT=18443'
  "POSTGRES_PASSWORD=$databaseKey"
  "BACKUP_ENCRYPTION_KEY=$backupKey"
  "ADMIN_API_TOKEN=$adminToken"
  "GRAFANA_ADMIN_PASSWORD=$grafanaPassword"
  'RESEND_API_KEY=re_abcdefghijklmnopqrstuvwxyz1234'
  'AUTH_EMAIL_FROM="PC WORLD <no-reply@backup-check.invalid>"'
) | Set-Content -LiteralPath $envPath -Encoding ascii

$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composePath, '-p', $projectName)
try {
  & (Join-Path $PSScriptRoot 'deploy-production.ps1') -EnvFile $envPath -ValidateOnly
  & docker image inspect postgres:18-alpine --format '{{.Id}}' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'postgres:18-alpine is not present locally; verification stopped without pulling images.' }
  & docker image inspect node:24-bookworm-slim --format '{{.Id}}' *> $null
  if ($LASTEXITCODE -ne 0) { throw 'node:24-bookworm-slim is not present locally; verification stopped without pulling images.' }
  $stackStarted = $true
  Invoke-BackupDocker ($composeArgs + @('up', '--pull', 'never', '-d', '--wait', 'db', 'api'))

  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', 'CREATE TABLE backup_verify_probe (id integer primary key, value text not null); INSERT INTO backup_verify_probe VALUES (1, ''before'');'))
  $output = & (Join-Path $PSScriptRoot 'backup-production.ps1') -EnvFile $envPath -ProjectName $projectName -OutputDirectory $backupDirectory
  if ($LASTEXITCODE -ne 0) { throw 'Encrypted production backup script failed.' }
  $backupLine = $output | Where-Object { $_ -like 'Backup: *' } | Select-Object -Last 1
  if (-not $backupLine) { throw 'Encrypted backup script did not report its output file.' }
  $backupPath = ($backupLine -replace '^Backup:\s*', '').Trim()
  if (-not (Test-Path -LiteralPath $backupPath) -or $backupPath -notmatch '\.dump\.enc$') { throw 'Backup script did not create an encrypted archive.' }
  if (Get-ChildItem -LiteralPath $backupDirectory -Filter '*.plain-*' -ErrorAction SilentlyContinue) { throw 'Plaintext database archive remained in the backup directory.' }

  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE backup_verify_probe SET value = 'after' WHERE id = 1;"))
  $tamperedBackupPath = Join-Path $backupDirectory 'tampered.dump.enc'
  [IO.File]::Copy($backupPath, $tamperedBackupPath)
  $tamperedBytes = [IO.File]::ReadAllBytes($tamperedBackupPath)
  $tamperedBytes[27] = $tamperedBytes[27] -bxor 1
  [IO.File]::WriteAllBytes($tamperedBackupPath, $tamperedBytes)
  $tamperedRestoreRejected = $false
  try {
    $null = & (Join-Path $PSScriptRoot 'restore-production.ps1') -BackupPath $tamperedBackupPath -EnvFile $envPath -ProjectName $projectName -BackupOutputDirectory $backupDirectory -ConfirmRestore
    throw 'The production restore wrapper unexpectedly accepted a tampered archive.'
  } catch {
    if ($_.Exception.Message -notmatch 'authentication failed') { throw }
    $tamperedRestoreRejected = $true
  }
  if (-not $tamperedRestoreRejected) { throw 'The production restore wrapper did not reject the tampered archive.' }
  $afterRejectedRestore = (& docker @composeArgs exec -T db psql -U pcworld -d pcworld -Atqc 'SELECT value FROM backup_verify_probe WHERE id = 1') -join ''
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the verification row after rejecting the tampered archive.' }
  if ($afterRejectedRestore.Trim() -ne 'after') { throw 'A rejected tampered archive changed the live verification data.' }

  $restoreOutput = & (Join-Path $PSScriptRoot 'restore-production.ps1') -BackupPath $backupPath -EnvFile $envPath -ProjectName $projectName -BackupOutputDirectory $backupDirectory -ConfirmRestore
  if ($LASTEXITCODE -ne 0) { throw 'Production restore wrapper or its post-restore API health check failed.' }
  $observed = (& docker @composeArgs exec -T db psql -U pcworld -d pcworld -Atqc 'SELECT value FROM backup_verify_probe WHERE id = 1') -join ''
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the restored verification row.' }
  if ($observed.Trim() -ne 'before') { throw 'Restored database data did not match the encrypted backup.' }
  if (-not ($restoreOutput -match 'pc-world-api')) { throw 'The restore wrapper did not report a successful API health response.' }
  if ((Get-ChildItem -LiteralPath $backupDirectory -Filter '*.dump.enc').Count -lt 2) { throw 'The restore wrapper did not create a pre-restore encrypted backup.' }

  Write-Output 'Encrypted production backup verification passed: tamper rejection without data change, pre-restore backup, pg_restore, restored row, and post-restore API health check.'
} finally {
  if ($stackStarted) {
    & docker @composeArgs down --volumes --remove-orphans *> $null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the isolated backup verification stack.' }
  }
  if (Test-Path -LiteralPath $testRoot) {
    $resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
    $resolvedTempRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ''))
    $tempPrefix = $resolvedTempRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $resolvedTestRoot.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Refusing to clean a path outside the system temp directory.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
  }
}
