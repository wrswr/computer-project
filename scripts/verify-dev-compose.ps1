$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.yaml'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-dev-compose-' + [Guid]::NewGuid().ToString('N'))
$envPath = Join-Path $testRoot '.env.verify'
$projectName = 'pcw-dev-' + [Guid]::NewGuid().ToString('N').Substring(0, 10)
$stackStarted = $false

function New-RandomHex([int]$Length) {
  $bytes = New-Object byte[] $Length
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $generator.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-', '') }
  finally { $generator.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Get-FreeTcpPort {
  $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
  try { $listener.Start(); return ([Net.IPEndPoint]$listener.LocalEndpoint).Port }
  finally { $listener.Stop() }
}

function Invoke-DevCompose([string[]]$Arguments) {
  $dockerArguments = $script:composeArguments + $Arguments
  & docker @dockerArguments
  if ($LASTEXITCODE -ne 0) { throw "Docker Compose $($Arguments -join ' ') failed with exit code $LASTEXITCODE during isolated development stack verification." }
}

New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
$allocatedPorts = @()
while ($allocatedPorts.Count -lt 5) {
  $port = Get-FreeTcpPort
  if ($allocatedPorts -notcontains $port) { $allocatedPorts += $port }
}
$webPort, $previewPort, $apiPort, $realtimePort, $databasePort = $allocatedPorts
$webOrigin = "http://localhost:$webPort"
Write-Output "Isolated Compose ports: web=$webPort preview=$previewPort api=$apiPort realtime=$realtimePort db=$databasePort"
@(
  "POSTGRES_PASSWORD=$(New-RandomHex 24)"
  "PCWORLD_WEB_HOST_PORT=$webPort"
  "PCWORLD_PREVIEW_HOST_PORT=$previewPort"
  "PCWORLD_API_HOST_PORT=$apiPort"
  "PCWORLD_REALTIME_HOST_PORT=$realtimePort"
  "PCWORLD_DB_HOST_PORT=$databasePort"
  "WEB_ORIGIN=$webOrigin"
  "WEB_ORIGINS=$webOrigin,http://127.0.0.1:$webPort"
  "PUBLIC_WEB_URL=$webOrigin"
  'REQUIRE_VERIFIED_EMAIL=false'
  'AUTH_EMAIL_MODE=console'
) | Set-Content -LiteralPath $envPath -Encoding ascii

$script:composeArguments = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', $projectName)

try {
  foreach ($image in @('node:24-bookworm-slim', 'postgres:18-alpine')) {
    & docker image inspect $image --format '{{.Id}}' *> $null
    if ($LASTEXITCODE -ne 0) { throw "$image is not present locally; verification stopped without pulling container images." }
  }

  Invoke-DevCompose @('config', '--quiet')
  $stackStarted = $true
  Invoke-DevCompose @('up', '--pull', 'never', '--build', '-d', '--wait', '--wait-timeout', '600')

  $responseLines = @(& node (Join-Path $PSScriptRoot 'measure-loopback-page.mjs') $webOrigin)
  if ($LASTEXITCODE -ne 0) { throw 'The isolated Vite development server did not return the PC WORLD application.' }
  $webResponses = ($responseLines -join "`n") | ConvertFrom-Json
  $firstPageMs = [int]$webResponses.first.elapsedMs
  $warmPageMs = [int]$webResponses.warm.elapsedMs
  Write-Output "Isolated Vite page responses: first host request $($firstPageMs)ms; warm second request $($warmPageMs)ms."
  if ($firstPageMs -gt 10000) {
    throw "The first Vite page response took ${firstPageMs}ms; expected no more than 10000ms during a cold Docker Desktop start."
  }
  if ($warmPageMs -gt 10000) {
    throw "The warm Vite page response took ${warmPageMs}ms; expected no more than 10000ms on the local Docker Desktop stack."
  }
  $apiHealth = $null
  $apiLastError = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $apiHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$apiPort/api/health" -TimeoutSec 3
      if ($apiHealth.status -eq 'ok') { break }
    } catch { $apiLastError = $_ }
    Start-Sleep -Milliseconds 500
  }
  if ($apiHealth.status -ne 'ok') { throw "The API host port did not report healthy PostgreSQL after 15 seconds on port $apiPort. $apiLastError" }

  $realtimeHealth = $null
  $realtimeLastError = $null
  for ($attempt = 0; $attempt -lt 30; $attempt++) {
    try {
      $realtimeHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$realtimePort/health" -TimeoutSec 3
      if ($realtimeHealth.status -eq 'ok') { break }
    } catch { $realtimeLastError = $_ }
    Start-Sleep -Milliseconds 500
  }
  if ($realtimeHealth.status -ne 'ok') { throw "The realtime host port did not become healthy after 15 seconds on port $realtimePort. $realtimeLastError" }

  $queryArguments = $script:composeArguments + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-Atqc', 'SELECT count(*) FROM schema_migrations')
  $migrationCount = (& docker @queryArguments) -join ''
  if ($LASTEXITCODE -ne 0) { throw 'Could not query the isolated database migration table.' }
  if ([int]$migrationCount.Trim() -lt 1) { throw 'The API did not apply database migrations on first startup.' }

  Write-Output "Isolated development Compose passed: first host web HTTP 200 in ${firstPageMs}ms, warm web HTTP 200 in ${warmPageMs}ms, API/PostgreSQL healthy, realtime healthy, $($migrationCount.Trim()) migrations applied."
} catch {
  if ($stackStarted) {
    Write-Output "Isolated Compose failure: $($_.Exception.Message)"
    & docker @($script:composeArguments + @('ps', '--all'))
    $logArguments = $script:composeArguments + @('logs', '--no-color', '--tail=80', 'web', 'api', 'realtime', 'db')
    & docker @logArguments
  }
  throw
} finally {
  if ($stackStarted) {
    $downArguments = $script:composeArguments + @('down', '--volumes', '--remove-orphans')
    & docker @downArguments *> $null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the isolated development Compose stack.' }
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
