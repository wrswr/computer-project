param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\deploy\.env.production'),
  [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'docker-image-cleanup.ps1')
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.production.yaml'
$envPath = (Resolve-Path -LiteralPath $EnvFile).Path
. (Join-Path $PSScriptRoot 'production-env-guard.ps1')
Assert-PcworldProductionEnvironment $envPath

$values = @{}
foreach ($line in Get-Content -LiteralPath $envPath) {
  if ($line -match '^\s*(#|$)') { continue }
  if ($line -match '^\s*([A-Z0-9_]+)=(.*)$') {
    $values[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
  }
}

foreach ($name in @('PUBLIC_HOSTNAME', 'POSTGRES_PASSWORD', 'BACKUP_ENCRYPTION_KEY', 'ADMIN_API_TOKEN', 'GRAFANA_ADMIN_PASSWORD', 'RESEND_API_KEY', 'AUTH_EMAIL_FROM', 'ALERT_WEBHOOK_URL_FILE')) {
  if (-not $values.ContainsKey($name) -or [string]::IsNullOrWhiteSpace($values[$name])) {
    throw "Production configuration is missing $name in $envPath."
  }
}
if ($values.PUBLIC_HOSTNAME -notmatch '^[A-Za-z0-9.-]+$' -or $values.PUBLIC_HOSTNAME -match 'example\.com$') {
  throw 'Set PUBLIC_HOSTNAME to the real public DNS hostname (without scheme or port).'
}
if ($values.POSTGRES_PASSWORD -notmatch '^[0-9A-Fa-f]{64}$') {
  throw 'POSTGRES_PASSWORD must be 64 hexadecimal characters so DATABASE_URL is parsed safely.'
}
if ($values.BACKUP_ENCRYPTION_KEY -notmatch '^[0-9A-Fa-f]{64}$') {
  throw 'BACKUP_ENCRYPTION_KEY must be a separate 64-character random hexadecimal key; store it separately from off-site backup copies.'
}
if ($values.BACKUP_ENCRYPTION_KEY -eq $values.POSTGRES_PASSWORD -or $values.BACKUP_ENCRYPTION_KEY -eq $values.ADMIN_API_TOKEN) {
  throw 'BACKUP_ENCRYPTION_KEY must not be reused as the database password or admin token.'
}
if ($values.ADMIN_API_TOKEN.Length -lt 32 -or $values.ADMIN_API_TOKEN -match 'replace|example|change-me') {
  throw 'ADMIN_API_TOKEN must be a unique secret of at least 32 characters; do not use the example value.'
}
if ($values.GRAFANA_ADMIN_PASSWORD.Length -lt 24 -or $values.GRAFANA_ADMIN_PASSWORD -match 'replace|example|change-me') {
  throw 'GRAFANA_ADMIN_PASSWORD must be a unique secret of at least 24 characters; do not use the example value.'
}
$scopedTokenNames = @('CONTENT_READ_TOKEN', 'CONTENT_PUBLISH_TOKEN', 'CONTENT_ROLLBACK_TOKEN', 'OPS_READ_TOKEN', 'OPS_MANAGE_TOKEN')
foreach ($name in $scopedTokenNames) {
  if ($values.ContainsKey($name) -and -not [string]::IsNullOrWhiteSpace($values[$name]) -and $values[$name].Length -lt 32) {
    throw "$name must be at least 32 characters when configured."
  }
}
$configuredTokens = @('ADMIN_API_TOKEN') + $scopedTokenNames | Where-Object { $values.ContainsKey($_) -and -not [string]::IsNullOrWhiteSpace($values[$_]) } | ForEach-Object { $values[$_] }
if (($configuredTokens | Select-Object -Unique).Count -ne $configuredTokens.Count) {
  throw 'Admin credentials must be unique; never reuse a token across roles.'
}
if ($values.RESEND_API_KEY -notmatch '^re_[A-Za-z0-9_-]{12,}$' -or $values.AUTH_EMAIL_FROM -match 'example\.com') {
  throw 'Set a real Resend API key and a sender address verified by Resend.'
}
if ([IO.Path]::IsPathRooted($values.ALERT_WEBHOOK_URL_FILE)) { $alertWebhookPath = $values.ALERT_WEBHOOK_URL_FILE } else { $alertWebhookPath = Join-Path $projectRoot $values.ALERT_WEBHOOK_URL_FILE }
if (-not (Test-Path -LiteralPath $alertWebhookPath -PathType Leaf)) { throw 'ALERT_WEBHOOK_URL_FILE must point to an existing private file containing the HTTPS webhook URL.' }
$alertWebhookPath = (Resolve-Path -LiteralPath $alertWebhookPath).Path
$projectPrefix = $projectRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
if ($alertWebhookPath.StartsWith($projectPrefix, [StringComparison]::OrdinalIgnoreCase)) {
  $relativeAlertSecret = $alertWebhookPath.Substring($projectPrefix.Length).Replace('\', '/')
  if (-not $relativeAlertSecret.StartsWith('deploy/secrets/', [StringComparison]::OrdinalIgnoreCase)) { throw 'Store in-repository alert secrets only under the Git-ignored deploy/secrets directory.' }
}
$alertWebhookValue = [IO.File]::ReadAllText($alertWebhookPath).Trim()
try { $alertWebhookUri = [Uri]$alertWebhookValue } catch { throw 'The file referenced by ALERT_WEBHOOK_URL_FILE must contain an absolute HTTPS webhook URL.' }
if (-not $alertWebhookUri.IsAbsoluteUri -or $alertWebhookUri.Scheme -ne 'https' -or -not [string]::IsNullOrEmpty($alertWebhookUri.UserInfo) -or -not [string]::IsNullOrEmpty($alertWebhookUri.Fragment) -or $alertWebhookValue.Length -gt 2048 -or $alertWebhookUri.Host -match '(^|\.)example\.(com|net|org)$|\.invalid$|your-domain') {
  throw 'The webhook secret file must contain an absolute HTTPS URL, at most 2048 characters, without embedded credentials, a fragment, or an example host.'
}

$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', 'pcworld-prod')
Push-Location $projectRoot
try {
  & docker @composeArgs config --quiet
  if ($LASTEXITCODE -ne 0) { throw 'Production Compose configuration is invalid.' }
  if ($ValidateOnly) { Write-Output 'Production configuration validation passed.'; return }
  Write-Output 'Starting PostgreSQL and creating an encrypted pre-deploy backup before application migrations.'
  & docker @composeArgs up -d --wait db
  if ($LASTEXITCODE -ne 0) { throw 'Production PostgreSQL did not become healthy; application rollout was stopped before migrations.' }
  $backupDirectory = Join-Path $projectRoot 'backups'
  $backupOutput = & (Join-Path $PSScriptRoot 'backup-production.ps1') -EnvFile $envPath -ProjectName 'pcworld-prod' -OutputDirectory $backupDirectory
  if ($LASTEXITCODE -ne 0) { throw 'Pre-deploy encrypted database backup failed; application rollout was stopped before migrations.' }
  if (-not ($backupOutput | Where-Object { $_ -like 'Readback: HMAC accepted; decrypted payload SHA-256 matches the pg_dump output.' })) {
    throw 'Pre-deploy database archive did not pass cryptographic read-back; application rollout was stopped before migrations.'
  }
  $backupLine = $backupOutput | Where-Object { $_ -like 'Backup: *' } | Select-Object -Last 1
  if (-not $backupLine) { throw 'Pre-deploy backup did not report its encrypted archive.' }
  $preDeployBackup = ($backupLine -replace '^Backup:\s*', '').Trim()
  if ($preDeployBackup -notmatch '\.dump\.enc$' -or -not (Test-Path -LiteralPath $preDeployBackup -PathType Leaf) -or (Get-Item -LiteralPath $preDeployBackup).Length -lt 128) {
    throw 'Pre-deploy rollback point is missing, unencrypted, or unexpectedly small; application rollout was stopped.'
  }
  foreach ($line in $backupOutput) { Write-Output $line }
  Write-Output "Verified pre-deploy rollback point: $preDeployBackup"
  $previousImageIds = @()
  foreach ($image in @('pcworld-prod-web:latest', 'pcworld-prod-api:latest', 'pcworld-prod-realtime:latest')) {
    $imageId = & docker image inspect --format '{{.Id}}' $image 2>$null | Select-Object -First 1
    if ($LASTEXITCODE -eq 0 -and $imageId) { $previousImageIds += $imageId.ToString().Trim() }
  }
  & docker @composeArgs up -d --build
  if ($LASTEXITCODE -ne 0) { throw 'Production stack failed to start.' }
  & docker @composeArgs ps
  if ($LASTEXITCODE -ne 0) { throw 'Could not read production stack status.' }
  $currentImageIds = @()
  foreach ($image in @('pcworld-prod-web:latest', 'pcworld-prod-api:latest', 'pcworld-prod-realtime:latest')) {
    $imageId = & docker image inspect --format '{{.Id}}' $image 2>$null | Select-Object -First 1
    if ($LASTEXITCODE -eq 0 -and $imageId) { $currentImageIds += $imageId.ToString().Trim() }
  }
  Remove-PcworldSupersededImages -PreviousImageIds $previousImageIds -CurrentImageIds $currentImageIds
} finally {
  Pop-Location
}

