param(
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\deploy\.env.production'),
  [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.production.yaml'
$envPath = (Resolve-Path -LiteralPath $EnvFile).Path

$values = @{}
foreach ($line in Get-Content -LiteralPath $envPath) {
  if ($line -match '^\s*(#|$)') { continue }
  if ($line -match '^\s*([A-Z0-9_]+)=(.*)$') {
    $values[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
  }
}

foreach ($name in @('PUBLIC_HOSTNAME', 'POSTGRES_PASSWORD', 'BACKUP_ENCRYPTION_KEY', 'ADMIN_API_TOKEN', 'GRAFANA_ADMIN_PASSWORD', 'RESEND_API_KEY', 'AUTH_EMAIL_FROM')) {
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

$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', 'pcworld-prod')
Push-Location $projectRoot
try {
  & docker @composeArgs config --quiet
  if ($LASTEXITCODE -ne 0) { throw 'Production Compose configuration is invalid.' }
  if ($ValidateOnly) { Write-Output 'Production configuration validation passed.'; return }
  & docker @composeArgs up -d --build
  if ($LASTEXITCODE -ne 0) { throw 'Production stack failed to start.' }
  & docker @composeArgs ps
  if ($LASTEXITCODE -ne 0) { throw 'Could not read production stack status.' }
} finally {
  Pop-Location
}

