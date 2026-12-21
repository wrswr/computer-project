param(
  [int]$TimeoutSeconds = 60
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-alert-e2e-' + [Guid]::NewGuid().ToString('N'))
$envPath = Join-Path $testRoot '.env.alerts.test'
$alertWebhookPath = Join-Path $testRoot 'alert_webhook_url'
$projectName = 'pcworld-alert-' + [Guid]::NewGuid().ToString('N').Substring(0, 10)
$composeFiles = @('-f', (Join-Path $projectRoot 'compose.production.yaml'), '-f', (Join-Path $projectRoot 'compose.alerts.verify.yaml'))
$stackStarted = $false

function New-RandomHex([int]$Length) {
  $bytes = New-Object byte[] $Length
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $generator.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-', '') }
  finally { $generator.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Invoke-AlertDocker([string[]]$Arguments) {
  & docker @Arguments
  if ($LASTEXITCODE -ne 0) { throw 'Docker command failed during isolated alert-delivery verification.' }
}

New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
$databaseKey = New-RandomHex 32
$backupKey = New-RandomHex 32
$adminToken = 'pcworld-alert-check-' + [Guid]::NewGuid().ToString('N')
$grafanaPassword = 'pcworld-alert-check-' + [Guid]::NewGuid().ToString('N')
$webhookUrl = 'http://alert-receiver:3901/alerts'
$null = [IO.File]::WriteAllText($alertWebhookPath, $webhookUrl)
@(
  'PUBLIC_HOSTNAME=alerts-check.invalid'
  'PUBLIC_BIND_ADDRESS=127.0.0.1'
  'PUBLIC_HTTP_PORT=19080'
  'PUBLIC_HTTPS_PORT=19443'
  "POSTGRES_PASSWORD=$databaseKey"
  "BACKUP_ENCRYPTION_KEY=$backupKey"
  "ADMIN_API_TOKEN=$adminToken"
  "GRAFANA_ADMIN_PASSWORD=$grafanaPassword"
  "ALERT_WEBHOOK_URL_FILE=$alertWebhookPath"
  'ALERTMANAGER_PORT=0'
  'RESEND_API_KEY=re_abcdefghijklmnopqrstuvwxyz1234'
  'AUTH_EMAIL_FROM="PC WORLD <no-reply@alerts-check.invalid>"'
) | Set-Content -LiteralPath $envPath -Encoding ascii

$composeArgs = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath) + $composeFiles + @('-p', $projectName)
try {
  Invoke-AlertDocker ($composeArgs + @('config', '--quiet'))
  $stackStarted = $true
  Invoke-AlertDocker ($composeArgs + @('up', '--pull', 'missing', '-d', '--wait', 'alertmanager', 'alert-receiver'))

  $binding = (& docker @($composeArgs + @('port', 'alertmanager', '9093'))) -join ''
  if ($LASTEXITCODE -ne 0 -or $binding -notmatch '^127\.0\.0\.1:(\d+)$') {
    throw "Could not discover the isolated Alertmanager loopback port. Binding: $binding"
  }
  $port = [int]$Matches[1]
  Write-Output "Isolated Alertmanager host port: $port"
  $baseUri = "http://127.0.0.1:$port"
  $healthy = $false
  for ($attempt = 0; $attempt -lt 20; $attempt++) {
    try {
      Invoke-RestMethod -Uri "$baseUri/-/healthy" -TimeoutSec 3 | Out-Null
      $healthy = $true
      break
    } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $healthy) { throw 'Alertmanager did not become healthy in the isolated Compose stack.' }

  $alertName = 'PCWorldAlertDeliverySmoke'
  $startsAt = [DateTime]::UtcNow
  $alertBatch = @(
    @{
      labels = @{ alertname = $alertName; severity = 'warning'; service = 'verification'; instance = 'isolated-compose' }
      annotations = @{ summary = 'PC WORLD isolated webhook delivery check'; description = 'This synthetic alert is confined to the temporary verification stack.' }
      startsAt = $startsAt.ToString('o')
      endsAt = $startsAt.AddMinutes(3).ToString('o')
      generatorURL = 'http://verification.invalid/alerts'
    }
  )
  $payload = ConvertTo-Json -InputObject $alertBatch -Depth 6
  Invoke-RestMethod -Method Post -Uri "$baseUri/api/v2/alerts" -ContentType 'application/json' -Body $payload -TimeoutSec 5 | Out-Null

  $delivered = $false
  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  while ([DateTime]::UtcNow -lt $deadline) {
    $logs = & docker @($composeArgs + @('logs', '--no-color', 'alert-receiver')) 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the isolated webhook receiver logs.' }
    $line = ($logs -split "`r?`n" | Where-Object { $_ -match 'PCWORLD_ALERT_RECEIVED ' } | Select-Object -Last 1)
    if ($line) {
      $jsonText = $line.Substring($line.IndexOf('PCWORLD_ALERT_RECEIVED ') + 'PCWORLD_ALERT_RECEIVED '.Length)
      $received = $jsonText | ConvertFrom-Json
      $matchingAlert = @($received.alerts | Where-Object { $_.labels.alertname -eq $alertName -and $_.status -eq 'firing' })
      if ($matchingAlert.Count -gt 0) { $delivered = $true; break }
    }
    Start-Sleep -Milliseconds 750
  }
  if (-not $delivered) { throw "Alertmanager did not deliver the synthetic firing alert within $TimeoutSeconds seconds." }
  Write-Output 'Production alert delivery verification passed: isolated Alertmanager accepted a synthetic firing alert and POSTed it to the webhook receiver.'
} finally {
  if ($stackStarted) {
    & docker @($composeArgs + @('down', '--volumes', '--remove-orphans')) *> $null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the isolated alert verification stack.' }
  }
  . (Join-Path $PSScriptRoot 'docker-image-cleanup.ps1')
  Remove-PcworldTemporaryComposeImages -ProjectName $projectName
  if (Test-Path -LiteralPath $testRoot) {
    $resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
    $resolvedTempRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ''))
    $tempPrefix = $resolvedTempRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $resolvedTestRoot.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Refusing to clean a path outside the system temp directory.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
  }
}
