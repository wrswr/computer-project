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
  if ($LASTEXITCODE -ne 0) { throw 'Docker Compose failed during the isolated development stack verification.' }
}

New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
$allocatedPorts = @()
while ($allocatedPorts.Count -lt 5) {
  $port = Get-FreeTcpPort
  if ($allocatedPorts -notcontains $port) { $allocatedPorts += $port }
}
$webPort, $previewPort, $apiPort, $realtimePort, $databasePort = $allocatedPorts
$webOrigin = "http://localhost:$webPort"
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
  Invoke-DevCompose @('up', '--pull', 'never', '--build', '-d', '--wait', '--wait-timeout', '240')

  $webResponse = Invoke-WebRequest -Uri "http://127.0.0.1:$webPort/" -TimeoutSec 30
  if ($webResponse.StatusCode -ne 200 -or $webResponse.Content -notmatch 'PC WORLD') {
    throw 'The isolated Vite development server did not return the PC WORLD application.'
  }
  $apiHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$apiPort/api/health" -TimeoutSec 15
  if ($apiHealth.status -ne 'ok') { throw 'The API health endpoint did not report a healthy database connection.' }
  $realtimeHealth = Invoke-RestMethod -Uri "http://127.0.0.1:$realtimePort/health" -TimeoutSec 15
  if ($realtimeHealth.status -ne 'ok') { throw 'The realtime service health endpoint did not report ready.' }

  $queryArguments = $script:composeArguments + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-Atqc', 'SELECT count(*) FROM schema_migrations')
  $migrationCount = (& docker @queryArguments) -join ''
  if ($LASTEXITCODE -ne 0) { throw 'Could not query the isolated database migration table.' }
  if ([int]$migrationCount.Trim() -lt 1) { throw 'The API did not apply database migrations on first startup.' }

  Write-Output "Isolated development Compose passed: web HTTP 200, API/PostgreSQL healthy, realtime healthy, $($migrationCount.Trim()) migrations applied."
} catch {
  if ($stackStarted) {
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
  if (Test-Path -LiteralPath $testRoot) {
    $resolvedTestRoot = (Resolve-Path -LiteralPath $testRoot).Path
    $resolvedTempRoot = [IO.Path]::GetFullPath((Join-Path ([IO.Path]::GetTempPath()) ''))
    $tempPrefix = $resolvedTempRoot.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    if (-not $resolvedTestRoot.StartsWith($tempPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Refusing to clean a path outside the system temp directory.' }
    Remove-Item -LiteralPath $resolvedTestRoot -Recurse -Force
  }
}
