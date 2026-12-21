# Compose gives process environment variables precedence over --env-file.
# Only the listed production settings are constrained by this guard.
function Assert-PcworldProductionEnvironment([string]$EnvPath) {
  $names = @(
    'PUBLIC_HOSTNAME', 'POSTGRES_PASSWORD', 'BACKUP_ENCRYPTION_KEY',
    'ADMIN_API_TOKEN', 'GRAFANA_ADMIN_PASSWORD', 'RESEND_API_KEY', 'AUTH_EMAIL_FROM',
    'ALERT_WEBHOOK_URL_FILE', 'CONTENT_READ_TOKEN', 'CONTENT_PUBLISH_TOKEN',
    'CONTENT_ROLLBACK_TOKEN', 'OPS_READ_TOKEN', 'OPS_MANAGE_TOKEN',
    'WEB_ORIGIN', 'PUBLIC_WEB_URL', 'PUBLIC_BIND_ADDRESS',
    'NODE_IMAGE', 'CADDY_IMAGE', 'POSTGRES_IMAGE', 'PROMETHEUS_IMAGE',
    'GRAFANA_IMAGE', 'ALERTMANAGER_IMAGE', 'PUBLIC_HTTP_PORT', 'PUBLIC_HTTPS_PORT',
    'PROMETHEUS_PORT', 'GRAFANA_PORT', 'ALERTMANAGER_PORT', 'PG_POOL_MAX'
  )
  foreach ($name in $names) {
    if ($null -ne [Environment]::GetEnvironmentVariable($name, 'Process')) {
      throw "Process environment overrides production setting $name. Remove the override before continuing."
    }
  }
  $seen = @{}
  foreach ($line in Get-Content -LiteralPath $EnvPath) {
    if ($line -match '^\s*(#|$)') { continue }
    if ($line -notmatch '^\s*([A-Z0-9_]+)=(.*)$') {
      throw 'Production env file contains an unsupported line.'
    }
    $name = $matches[1]
    $literal = $matches[2].Trim()
    if ($name -notin $names) { continue }
    if ($seen.ContainsKey($name)) { throw "Duplicate production setting $name." }
    $seen[$name] = $true
    if ($literal.Contains('$')) {
      throw "Production setting $name must be a literal without dollar expansion."
    }
  }
}
