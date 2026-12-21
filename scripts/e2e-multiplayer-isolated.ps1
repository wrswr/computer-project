param([switch]$LoadBenchmark, [switch]$Soak, [switch]$UseLocalImage, [switch]$Browser, [switch]$UseCurrentWorkspace, [switch]$CloudBrowser, [switch]$ClinicCloudBrowser, [switch]$Standing)

if ($ClinicCloudBrowser) { $CloudBrowser = $true }

$ErrorActionPreference = 'Stop'
if ($Soak) { $LoadBenchmark = $true }
if ($Browser -and $LoadBenchmark) { throw 'Choose either browser verification or load benchmarking.' }
if ($Standing -and (-not $UseCurrentWorkspace -or $Browser -or $CloudBrowser -or $LoadBenchmark)) { throw 'Standing verification requires only -UseCurrentWorkspace -Standing.' }
if ($UseCurrentWorkspace -and $UseLocalImage) { throw 'Choose either workspace-source verification or image-only verification.' }
$reuseLocalImage = $LoadBenchmark -or $UseLocalImage -or $Browser -or $UseCurrentWorkspace

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$composeFile = Join-Path $projectRoot 'compose.yaml'
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-multiplayer-e2e-' + [Guid]::NewGuid().ToString('N'))
$envPath = Join-Path $testRoot '.env.verify'
$projectName = 'pcw-multi-' + [Guid]::NewGuid().ToString('N').Substring(0, 12)
$stackStarted = $false

function New-RandomHex([int]$Length) {
  $bytes = New-Object byte[] $Length
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $generator.GetBytes($bytes); return [BitConverter]::ToString($bytes).Replace('-', '') }
  finally { $generator.Dispose(); [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Invoke-IsolatedCompose([string[]]$Arguments) {
  $dockerArguments = $script:composeArguments + $Arguments
  & docker @dockerArguments
  if ($LASTEXITCODE -ne 0) { throw "Isolated multiplayer Compose failed: docker compose $($Arguments -join ' ')" }
}

New-Item -ItemType Directory -Path $testRoot -Force | Out-Null
$databasePassword = New-RandomHex 24
if ($Browser -or $CloudBrowser) {
  # Docker Desktop can report ephemeral port 0 bindings inconsistently.
  # Reserve distinct loopback ports and verify the actual bindings after startup.
  $listeners = @()
  try {
    for ($index = 0; $index -lt 4; $index++) {
      $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 0)
      $listener.Start()
      $listeners += $listener
    }
    $env:PCWORLD_API_HOST_PORT = [string]$listeners[0].LocalEndpoint.Port
    $env:PCWORLD_REALTIME_HOST_PORT = [string]$listeners[1].LocalEndpoint.Port
    $env:PCWORLD_DB_HOST_PORT = [string]$listeners[2].LocalEndpoint.Port
    $env:PCWORLD_TEST_WEB_PORT = [string]$listeners[3].LocalEndpoint.Port
  } finally {
    foreach ($listener in $listeners) { $listener.Stop() }
  }
}
@(
  "POSTGRES_PASSWORD=$databasePassword"
  'PCWORLD_WEB_HOST_PORT=0'
  'PCWORLD_PREVIEW_HOST_PORT=0'
  'PCWORLD_API_HOST_PORT=0'
  'PCWORLD_REALTIME_HOST_PORT=0'
  'PCWORLD_DB_HOST_PORT=0'
  'WEB_ORIGIN=http://localhost:5174'
  if ($Browser) { "WEB_ORIGINS=http://localhost:5174,http://127.0.0.1:$env:PCWORLD_TEST_WEB_PORT" } else { 'WEB_ORIGINS=http://localhost:5174,http://127.0.0.1:5174,http://localhost:5175,http://127.0.0.1:5175,http://localhost:5176,http://127.0.0.1:5176' }
  'PUBLIC_WEB_URL=http://localhost:5174'
  'REQUIRE_VERIFIED_EMAIL=false'
  'AUTH_EMAIL_MODE=console'
) | Set-Content -LiteralPath $envPath -Encoding ascii

$script:composeArguments = @('compose', '--project-directory', $projectRoot, '--env-file', $envPath, '-f', $composeFile, '-p', $projectName)
try {
  foreach ($image in @('node:24-bookworm-slim', 'postgres:18-alpine')) {
    & docker image inspect $image --format '{{.Id}}' *> $null
    if ($LASTEXITCODE -ne 0) { throw "$image is not present locally; isolated E2E stopped without pulling container images." }
  }

  if ($reuseLocalImage) {
    if ($UseCurrentWorkspace) {
      # Reuse only dependency volumes from the live development stack. Bind the current
      # workspace into the isolated project so API, realtime, and the E2E runner use
      # current source rather than an older API image snapshot.
      $activeCompose = @('compose', '--project-directory', $projectRoot, '-f', $composeFile, 'ps', '-q')
      $activeApi = (& docker @($activeCompose + @('api')) | Select-Object -First 1).Trim()
      $activeRealtime = (& docker @($activeCompose + @('realtime')) | Select-Object -First 1).Trim()
      if ($LASTEXITCODE -ne 0 -or $activeApi -notmatch '^[a-f0-9]{12,64}$' -or $activeRealtime -notmatch '^[a-f0-9]{12,64}$') {
        throw 'Workspace-source mode requires the active development API and realtime containers.'
      }
      $apiMounts = (& docker inspect --format '{{json .Mounts}}' $activeApi | ConvertFrom-Json)
      if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the active API dependency mounts.' }
      $nodeModulesMount = $apiMounts | Where-Object { $_.Destination -eq '/workspace/node_modules' -and $_.Type -eq 'volume' } | Select-Object -First 1
      $pnpmStoreMount = $apiMounts | Where-Object { $_.Destination -eq '/pnpm/store' -and $_.Type -eq 'volume' } | Select-Object -First 1
      if (-not $nodeModulesMount -or -not $pnpmStoreMount) { throw 'Active development dependency volumes were not found.' }

      # Use the same canonical key calculation as docker-dev-init.sh and image builds.
      $expectedDependencyKey = (& docker exec -w /workspace $activeApi sh docker-deps-key.sh).Trim()
      $installedDependencyKey = (& docker exec $activeApi sh -lc 'cat /workspace/node_modules/.pc-world-deps-key').Trim()
      if ($LASTEXITCODE -ne 0 -or $expectedDependencyKey -notmatch '^[a-f0-9]{64}$' -or $installedDependencyKey -ne $expectedDependencyKey) {
        throw 'Active dependency volume does not match the current workspace lockfile; refresh the development dependencies before running this mode.'
      }
      $apiImage = (& docker inspect --format '{{.Config.Image}}' $activeApi).Trim()
      $realtimeImage = (& docker inspect --format '{{.Config.Image}}' $activeRealtime).Trim()
      $workspaceSource = $projectRoot.Replace('\', '/')
      $overridePath = Join-Path $testRoot 'compose.workspace.yaml'
      @"
services:
  api:
    image: "$apiImage"
    command: ["node", "--experimental-strip-types", "apps/api/server.mjs"]
    restart: "no"
    volumes:
      - type: bind
        source: "$workspaceSource"
        target: /workspace
      - type: volume
        source: node_modules
        target: /workspace/node_modules
      - type: volume
        source: pnpm_store
        target: /pnpm/store
  realtime:
    image: "$realtimeImage"
    command: ["node", "--experimental-strip-types", "apps/realtime/server.mjs"]
    restart: "no"
    volumes:
      - type: bind
        source: "$workspaceSource"
        target: /workspace
      - type: volume
        source: node_modules
        target: /workspace/node_modules
      - type: volume
        source: pnpm_store
        target: /pnpm/store
volumes:
  node_modules:
    external: true
    name: "$($nodeModulesMount.Name)"
  pnpm_store:
    external: true
    name: "$($pnpmStoreMount.Name)"
"@ | Set-Content -LiteralPath $overridePath -Encoding utf8
      $script:composeArguments += @('-f', $overridePath)
    } else {
      # Reuse the local image only when its dependency lock matches the workspace.
      # This avoids network installation and never modifies the shared image.
      $lockHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'pnpm-lock.yaml') -Algorithm SHA256).Hash.ToLowerInvariant()
      $imageHash = & docker run --rm --network none computerstudy-api:latest node -e "const f=require('fs'),c=require('crypto');process.stdout.write(c.createHash('sha256').update(f.readFileSync('pnpm-lock.yaml')).digest('hex'))"
      if ($LASTEXITCODE -ne 0 -or $imageHash -ne $lockHash) { throw 'Local computerstudy-api:latest image does not match the workspace lockfile. Build the project image before benchmarking.' }
      $overridePath = Join-Path $testRoot 'compose.load.yaml'
      @('services:', '  api:', '    image: computerstudy-api:latest', '    command: ["node", "--experimental-strip-types", "apps/api/server.mjs"]',
        '  realtime:', '    image: computerstudy-api:latest', '    command: ["node", "--experimental-strip-types", "apps/realtime/server.mjs"]') | Set-Content -LiteralPath $overridePath -Encoding ascii
      $script:composeArguments += @('-f', $overridePath)
    }
  }
  Invoke-IsolatedCompose @('config', '--quiet')
  $stackStarted = $true
  if ($reuseLocalImage) {
    $services = if ($Browser) { @('api', 'realtime') } else { @('api') }
    Invoke-IsolatedCompose (@('up', '--pull', 'never', '--no-build', '-d', '--wait', '--wait-timeout', '180') + $services)
  } else {
    Invoke-IsolatedCompose @('up', '--pull', 'never', '--build', '-d', '--wait', '--wait-timeout', '180', 'api')
  }
  $sourceDescription = if ($UseCurrentWorkspace) { 'current workspace mounted into isolated services; dependency volume lock verified' } elseif ($reuseLocalImage) { 'lockfile-verified local image' } else { 'temporary build image' }
  Write-Output "Running multiplayer verification on isolated database project '$projectName' using $sourceDescription; the active development stack and database are untouched."
  if ($Browser -or $CloudBrowser) {
    function Get-IsolatedPort([string]$Service, [string]$Port) {
      $containerId = & docker @($script:composeArguments + @('ps', '-q', $Service))
      if ($LASTEXITCODE -ne 0 -or $containerId -notmatch '^[a-f0-9]{12,64}$') { throw "Could not identify isolated $Service container." }
      $portJson = & docker inspect --format '{{json .NetworkSettings.Ports}}' $containerId
      if ($LASTEXITCODE -ne 0) { throw "Could not inspect isolated $Service ports." }
      $bindings = ($portJson | ConvertFrom-Json)."$Port/tcp"
      $binding = @($bindings | Where-Object { $_.HostIp -eq '127.0.0.1' -and [int]$_.HostPort -gt 0 }) | Select-Object -First 1
      if (-not $binding) { throw "No loopback binding for isolated $Service port $Port. Bindings: $portJson" }
      return [string]$binding.HostPort
    }
    $apiPort = Get-IsolatedPort 'api' '3000'
    $realtimePort = if ($Browser) { Get-IsolatedPort 'realtime' '3100' } else { $null }
    $dbPort = Get-IsolatedPort 'db' '5432'
    $env:PCWORLD_BROWSER_TEST_API = "http://127.0.0.1:$apiPort"
    $env:API_PROXY_TARGET = $env:PCWORLD_BROWSER_TEST_API
    if ($Browser) { $env:REALTIME_PROXY_TARGET = "http://127.0.0.1:$realtimePort" }
    # This test covers online UI and shared saves. The separate scene tests cover WebGL.
    $env:PCWORLD_BROWSER_DISABLE_WEBGL = '1'
    $env:DATABASE_URL = "postgresql://pcworld:${databasePassword}@127.0.0.1:$dbPort/pcworld"
    if ($CloudBrowser) {
      if (-not $UseCurrentWorkspace) { throw 'Cloud browser verification requires -UseCurrentWorkspace.' }
      if ($ClinicCloudBrowser) { & node (Join-Path $projectRoot 'scripts/e2e-cloud-two-device-browser.mjs') --clinic-reports }
      else { & node (Join-Path $projectRoot 'scripts/e2e-cloud-two-device-browser.mjs') }
    } else {
      & node (Join-Path $projectRoot 'scripts/e2e-multiplayer-browser.mjs')
    }
    if ($LASTEXITCODE -ne 0) { throw "Isolated browser verification failed ($LASTEXITCODE)." }
  } elseif ($Standing) {
    Invoke-IsolatedCompose @('run', '--pull', 'never', '--rm', '--no-deps', '-T', '-e', 'PCWORLD_ISOLATED_STANDING_TEST=1',
      'api', 'node', '--experimental-strip-types', 'scripts/e2e-leaderboard-standing.mjs')
  } elseif ($LoadBenchmark) {
    $soakSetting = if ($Soak) { 'PCWORLD_LOAD_SOAK=1' } else { 'PCWORLD_LOAD_SOAK=0' }
    $benchmarkArguments = $script:composeArguments + @('run', '--pull', 'never', '--rm', '--no-deps', '-T', '-e', 'PCWORLD_ISOLATED_LOAD=1', '-e', $soakSetting, 'api', 'node', 'scripts/benchmark-multiplayer.mjs')
    $benchmarkOutput = @(& docker @benchmarkArguments)
    $benchmarkExit = $LASTEXITCODE
    $benchmarkOutput | Write-Output
    $reportLine = $benchmarkOutput | Where-Object { $_ -like 'PCWORLD_MULTIPLAYER_BENCHMARK *' } | Select-Object -Last 1
    if ($reportLine) {
      $reportDirectory = Join-Path $projectRoot ('docs/evidence/' + (Get-Date -Format 'yyyy-MM-dd') + '/multiplayer-load')
      New-Item -ItemType Directory -Path $reportDirectory -Force | Out-Null
      $reportPath = Join-Path $reportDirectory ('run-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.json')
      $reportLine.Substring('PCWORLD_MULTIPLAYER_BENCHMARK '.Length) | ConvertFrom-Json | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $reportPath -Encoding utf8
      Write-Output "Benchmark report saved to $reportPath"
    }
    if ($benchmarkExit -ne 0 -or -not $reportLine) { throw "Isolated multiplayer benchmark failed ($benchmarkExit)." }
  } else {
    Invoke-IsolatedCompose @('run', '--pull', 'never', '--rm', '--no-deps', '-T', 'api', 'node', '--experimental-strip-types', 'scripts/e2e-multiplayer.mjs')
  }
} catch {
  if ($stackStarted) {
    & docker @($script:composeArguments + @('logs', '--no-color', '--tail=80', 'api', 'db'))
  }
  throw
} finally {
  if ($stackStarted) {
    & docker @($script:composeArguments + @('down', '--volumes', '--remove-orphans')) *> $null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the isolated multiplayer E2E project and volumes.' }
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
