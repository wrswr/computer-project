param(
  [ValidateSet('up', 'preview', 'email-test', 'email-test-off', 'admin-init', 'host-dev', 'down', 'restart', 'status', 'logs', 'rebuild')]
  [string]$Action = 'up'
)

$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
  switch ($Action) {
    'up' { docker compose up --build -d; docker compose ps }
    'preview' { docker compose --profile preview up -d preview; docker compose --profile preview ps }
    'email-test' {
      $emailEnvKeys = @('AUTH_EMAIL_MODE', 'REQUIRE_VERIFIED_EMAIL', 'AUTH_EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_REQUIRE_TLS')
      $emailEnvOriginal = @{}
      foreach ($key in $emailEnvKeys) { $emailEnvOriginal[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
      try {
        $env:AUTH_EMAIL_MODE = 'smtp'
        $env:REQUIRE_VERIFIED_EMAIL = 'true'
        $env:AUTH_EMAIL_FROM = 'PC WORLD <no-reply@example.test>'
        $env:SMTP_HOST = 'mailpit'
        $env:SMTP_PORT = '1025'
        $env:SMTP_SECURE = 'false'
        $env:SMTP_USER = ''
        $env:SMTP_PASS = ''
        $env:SMTP_REQUIRE_TLS = 'false'
        docker compose --profile email-test up --build -d api mailpit
        if ($LASTEXITCODE -ne 0) { throw "docker compose failed with exit code $LASTEXITCODE" }
        docker compose --profile email-test ps
        Write-Host 'Email verification is enabled. Open the Mailpit inbox at http://localhost:8025.'
      } finally {
        foreach ($key in $emailEnvKeys) {
          if ($null -eq $emailEnvOriginal[$key]) { Remove-Item "Env:$key" -ErrorAction SilentlyContinue }
          else { Set-Item "Env:$key" $emailEnvOriginal[$key] }
        }
      }
    }
    'email-test-off' {
      $emailEnvKeys = @('AUTH_EMAIL_MODE', 'REQUIRE_VERIFIED_EMAIL', 'AUTH_EMAIL_FROM', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'SMTP_USER', 'SMTP_PASS', 'SMTP_REQUIRE_TLS')
      $emailEnvOriginal = @{}
      foreach ($key in $emailEnvKeys) { $emailEnvOriginal[$key] = [Environment]::GetEnvironmentVariable($key, 'Process') }
      try {
        foreach ($key in $emailEnvKeys) { Remove-Item "Env:$key" -ErrorAction SilentlyContinue }
        docker compose up -d --force-recreate api
        if ($LASTEXITCODE -ne 0) { throw "docker compose failed with exit code $LASTEXITCODE" }
        docker compose --profile email-test stop mailpit
        if ($LASTEXITCODE -ne 0) { throw "docker compose failed with exit code $LASTEXITCODE" }
        docker compose ps
      } finally {
        foreach ($key in $emailEnvKeys) {
          if ($null -eq $emailEnvOriginal[$key]) { Remove-Item "Env:$key" -ErrorAction SilentlyContinue }
          else { Set-Item "Env:$key" $emailEnvOriginal[$key] }
        }
      }
    }
    'admin-init' {
      $envPath = Join-Path $PSScriptRoot '.env'
      $envText = if (Test-Path -LiteralPath $envPath) { [IO.File]::ReadAllText($envPath) } else { "POSTGRES_PASSWORD=pcworld-dev-only`n" }
      $ownerMatch = [regex]::Match($envText, '(?m)^ADMIN_API_TOKEN=(.*)$')
      $ownerToken = if ($ownerMatch.Success) { $ownerMatch.Groups[1].Value.Trim().Trim('"').Trim("'") } else { '' }
      $createdToken = $false
      if ($ownerToken.Length -lt 32 -or $ownerToken -match 'replace-with') {
        $random = [Security.Cryptography.RandomNumberGenerator]::Create()
        $randomBytes = New-Object byte[] 32
        try { $random.GetBytes($randomBytes) } finally { $random.Dispose() }
        $ownerToken = [Convert]::ToBase64String($randomBytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
        $newLine = if ($envText.Contains("`r`n")) { "`r`n" } else { "`n" }
        $adminLine = 'ADMIN_API_TOKEN=' + $ownerToken
        if ($ownerMatch.Success) {
          $envText = [regex]::Replace($envText, '(?m)^ADMIN_API_TOKEN=.*$', $adminLine, 1)
        } else {
          $envText = $envText.TrimEnd([char[]]@("`r", "`n")) + $newLine + $adminLine + $newLine
        }
        [IO.File]::WriteAllText($envPath, $envText, [System.Text.UTF8Encoding]::new($false))
        $createdToken = $true
      }

      $previousAdminToken = [Environment]::GetEnvironmentVariable('ADMIN_API_TOKEN', 'Process')
      try {
        $env:ADMIN_API_TOKEN = $ownerToken
        docker compose up -d --force-recreate api
        if ($LASTEXITCODE -ne 0) { throw "docker compose failed with exit code $LASTEXITCODE" }
        $apiReady = $false
        for ($attempt = 0; $attempt -lt 120; $attempt += 1) {
          try {
            $health = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 2 -UseBasicParsing
            if ($health.StatusCode -eq 200) { $apiReady = $true; break }
          } catch { }
          Start-Sleep -Milliseconds 500
        }
        if (-not $apiReady) { throw 'API did not become healthy after enabling the local owner credential.' }
        $access = Invoke-WebRequest -Uri 'http://127.0.0.1:3000/api/admin/ops/access' -Headers @{ Authorization = "Bearer $ownerToken" } -TimeoutSec 5 -UseBasicParsing
        if ($access.StatusCode -ne 200) { throw 'The configured owner credential was not accepted by the operations API.' }
        docker compose ps api
        if ($createdToken) { Write-Host 'Generated a local owner credential and stored it in the gitignored .env file.' }
        else { Write-Host 'Using the existing local owner credential from .env.' }
        Write-Host 'Open http://localhost:5174/admin/operations or /admin/content. Paste the ADMIN_API_TOKEN value from .env; the token was not printed.'
      } finally {
        if ($null -eq $previousAdminToken) { Remove-Item Env:ADMIN_API_TOKEN -ErrorAction SilentlyContinue }
        else { $env:ADMIN_API_TOKEN = $previousAdminToken }
      }
    }
    'host-dev' {
      $composeStdout = Join-Path $env:TEMP ("pc-world-host-dev-$PID.stdout.log")
      $composeStderr = Join-Path $env:TEMP ("pc-world-host-dev-$PID.stderr.log")
      $composeProcess = Start-Process -WindowStyle Hidden -FilePath 'docker' -ArgumentList @('compose', 'up', '-d', 'api', 'realtime', 'db') -RedirectStandardOutput $composeStdout -RedirectStandardError $composeStderr -PassThru
      Write-Host "Starting Docker API/realtime/database (PID $($composeProcess.Id)); Compose logs: $composeStdout ; frontend hot reload is independent."
      $env:CHOKIDAR_USEPOLLING = 'false'
      $env:API_PROXY_TARGET = 'http://127.0.0.1:3000'
      $env:REALTIME_PROXY_TARGET = 'http://127.0.0.1:3100'
      pnpm dev --host 127.0.0.1 --port 5176 --strictPort
    }
    'down' { docker compose down }
    'restart' { docker compose restart; docker compose ps }
    'status' { docker compose ps }
    'logs' { docker compose logs -f web api realtime db }
    'rebuild' { docker compose up --build --force-recreate -d; docker compose ps }
  }
} finally {
  Pop-Location
}
