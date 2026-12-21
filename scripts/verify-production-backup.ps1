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
$alertWebhookPath = Join-Path $testRoot 'alert_webhook_url'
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

function Escape-SqlLiteral([string]$Value) {
  return $Value.Replace("'", "''")
}

function Invoke-BackupReplayProbe([object[]]$Cases) {
  $payload = ConvertTo-Json -InputObject $Cases -Depth 20 -Compress
  $probe = @'
const cases = JSON.parse(process.argv[1]);
for (const test of cases) {
  const response = await fetch(`http://127.0.0.1:3000/api/matches/${test.id}/replay`);
  const body = await response.json();
  if (!test.expectedValid) {
    if (response.status !== 409) throw new Error(`${test.label}: expected 409 for unsupported/tampered snapshot, got ${response.status}: ${JSON.stringify(body)}`);
    continue;
  }
  const result = body.replay?.result_json;
  if (!response.ok || body.verification?.valid !== true || !result ||
      result.rulesVersion !== test.rulesVersion || result.contentVersion !== test.contentVersion ||
      result.reason !== test.reason || result.rounds.length !== test.rounds ||
      result.finalScores?.[1] !== test.scoreOne || result.finalScores?.[2] !== test.scoreTwo ||
      !/^[a-f0-9]{64}$/.test(body.replayEnvelope?.finalFingerprint ?? '')) {
    throw new Error(`${test.label}: restored replay mismatch (${response.status}): ${JSON.stringify(body)}`);
  }
}
console.log(JSON.stringify({ passed: true, cases: cases.map(({ label, expectedValid }) => ({ label, expectedValid })) }));
'@
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'api', 'node', '--input-type=module', '-e', $probe, $payload))
}

function Invoke-BackupAdventureReplayProbe([object]$Case) {
  $payload = ConvertTo-Json -InputObject $Case -Depth 20 -Compress
  $probe = @'
const test = JSON.parse(process.argv[1]);
const response = await fetch(`http://127.0.0.1:3000/api/matches/${test.id}/replay`);
const body = await response.json();
if (!test.expectedValid) {
  if (response.status !== 409 || body.error !== 'replay_verification_failed') throw new Error(`${test.label}: expected historical replay rejection, got ${response.status}: ${JSON.stringify(body)}`);
} else if (!response.ok || body.verification?.valid !== true ||
    body.replayEnvelope?.contentVersion !== test.contentVersion ||
    body.replayEnvelope?.simulationRulesVersion !== test.simulationVersion ||
    body.replayEnvelope?.score !== test.score) {
  throw new Error(`${test.label}: restored historical adventure replay mismatch (${response.status}): ${JSON.stringify(body)}`);
}
console.log(JSON.stringify({ passed: true, label: test.label, expectedValid: test.expectedValid, contentVersion: test.contentVersion, simulationVersion: test.simulationVersion, score: test.score }));
'@
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'api', 'node', '--input-type=module', '-e', $probe, $payload))
}

New-Item -ItemType Directory -Path $backupDirectory -Force | Out-Null
$null = [IO.File]::WriteAllText($alertWebhookPath, 'https://hooks.backup-check.test/pcworld')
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
  "ALERT_WEBHOOK_URL_FILE=$alertWebhookPath"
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

  $completeReplay = Get-Content -LiteralPath (Join-Path $projectRoot 'scripts/fixtures/multiplayer-match-v1-replay.json') -Raw | ConvertFrom-Json
  $outcomeArchive = Get-Content -LiteralPath (Join-Path $projectRoot 'scripts/fixtures/multiplayer-match-v1-outcomes.json') -Raw | ConvertFrom-Json
  $snapshotCases = [System.Collections.Generic.List[object]]::new()
  $snapshotCases.Add([pscustomobject]@{ label = 'completed-v1'; result = $completeReplay })
  foreach ($snapshot in $outcomeArchive.snapshots) {
    $snapshotCases.Add([pscustomobject]@{ label = $snapshot.id; result = $snapshot.result })
  }
  $unknownReplay = ConvertFrom-Json (ConvertTo-Json -InputObject $completeReplay -Depth 30 -Compress)
  $unknownReplay.rulesVersion = 'pc-world-match-999'
  $snapshotCases.Add([pscustomobject]@{ label = 'unknown-rules-version'; result = $unknownReplay; expectedValid = $false })

  $playerOneId = [Guid]::NewGuid().ToString()
  $playerTwoId = [Guid]::NewGuid().ToString()
  $playerOneSql = Escape-SqlLiteral $playerOneId
  $playerTwoSql = Escape-SqlLiteral $playerTwoId
  $fixtureTag = [Guid]::NewGuid().ToString('N')
  $statements = [System.Collections.Generic.List[string]]::new()
  $statements.Add("INSERT INTO users (id, email, password_hash) VALUES ('$playerOneSql', 'backup-replay-$fixtureTag-a@example.test', 'synthetic-backup-test-hash'), ('$playerTwoSql', 'backup-replay-$fixtureTag-b@example.test', 'synthetic-backup-test-hash');")

  $adventureFixturePath = Join-Path $projectRoot 'docs\evidence\2026-12-20\adventure-v2-archive-replay\fixture.json'
  $adventureFixture = Get-Content -LiteralPath $adventureFixturePath -Raw | ConvertFrom-Json
  $archivedRelease = $adventureFixture.contentRelease
  $archivedMatch = $adventureFixture.match
  $releaseVersionSql = Escape-SqlLiteral ([string]$archivedRelease.contentVersion)
  $manifestHashSql = Escape-SqlLiteral ([string]$archivedRelease.manifestHash)
  $manifestJsonSql = Escape-SqlLiteral (ConvertTo-Json -InputObject $archivedRelease.manifest -Depth 40 -Compress)
  $cpuHashSql = Escape-SqlLiteral ([string]$archivedRelease.cpuHash)
  $cpuDocumentSql = Escape-SqlLiteral (ConvertTo-Json -InputObject $archivedRelease.cpuDocument -Depth 20 -Compress)
  $statements.Add("INSERT INTO content_releases (content_version, manifest_hash, manifest_json, status, published_at) VALUES ('$releaseVersionSql', '$manifestHashSql', '$manifestJsonSql'::jsonb, 'retired', now());")
  $statements.Add("INSERT INTO content_world_documents (content_version, world_id, content_sha256, document_json) VALUES ('$releaseVersionSql', 'cpu', '$cpuHashSql', '$cpuDocumentSql'::jsonb);")
  $adventureMatchId = [Guid]::NewGuid().ToString()
  $adventureMatchSql = Escape-SqlLiteral $adventureMatchId
  $adventureResultJson = Escape-SqlLiteral (ConvertTo-Json -InputObject $archivedMatch.result -Depth 40 -Compress)
  $adventureInitialJson = Escape-SqlLiteral (ConvertTo-Json -InputObject $archivedMatch.initialState -Depth 30 -Compress)
  $adventureRulesSql = Escape-SqlLiteral ([string]$archivedMatch.rulesVersion)
  $statements.Add("INSERT INTO matches (id, mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) VALUES ('$adventureMatchSql', 'adventure', 'completed', '$adventureRulesSql', '$releaseVersionSql', $([long]$archivedMatch.seed), '$adventureInitialJson'::jsonb, '$adventureResultJson'::jsonb, '$playerOneSql', now(), now());")
  $statements.Add("INSERT INTO match_players (match_id, user_id, side, score, outcome) VALUES ('$adventureMatchSql', '$playerOneSql', 1, $([int]$archivedMatch.result.score), 'win');")
  $adventureCommandRows = [System.Collections.Generic.List[string]]::new()
  $adventureSequence = 0
  foreach ($action in @($archivedMatch.result.actions)) {
    $actionJson = Escape-SqlLiteral (ConvertTo-Json -InputObject $action -Depth 15 -Compress)
    $adventureCommandRows.Add("('$adventureMatchSql', $adventureSequence, '$playerOneSql', $([int]$action.atTick), '$actionJson'::jsonb, true)")
    $adventureSequence += 1
  }
  if ($adventureCommandRows.Count -eq 0) { throw 'The archived adventure replay fixture has no commands.' }
  $statements.Add('INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ' + ($adventureCommandRows -join ', ') + ';')
  $adventureProbe = [pscustomobject]@{
    id = $adventureMatchId; label = 'adventure-campaign-1.5.84-sim-2'
    expectedValid = $true; contentVersion = [string]$archivedMatch.contentVersion
    simulationVersion = [string]$archivedMatch.initialState.rulesVersion; score = [int]$archivedMatch.result.score
  }

  $apiCases = [System.Collections.Generic.List[object]]::new()
  $completedMatchId = $null
  foreach ($snapshot in $snapshotCases) {
    $result = $snapshot.result
    $matchId = [Guid]::NewGuid().ToString()
    if ($snapshot.label -eq 'completed-v1') { $completedMatchId = $matchId }
    $matchSql = Escape-SqlLiteral $matchId
    $rulesSql = Escape-SqlLiteral ([string]$result.rulesVersion)
    $contentSql = Escape-SqlLiteral ([string]$result.contentVersion)
    $resultSql = Escape-SqlLiteral (ConvertTo-Json -InputObject $result -Depth 30 -Compress)
    $initialSql = Escape-SqlLiteral (ConvertTo-Json -InputObject ([ordered]@{ seed = [long]$result.seed; rulesVersion = [string]$result.rulesVersion }) -Compress)
    $winnerSql = 'NULL'
    if ($null -ne $result.winnerSide) {
      $winnerSql = if ([int]$result.winnerSide -eq 1) { "'$playerOneSql'" } else { "'$playerTwoSql'" }
    }
    $statements.Add("INSERT INTO matches (id, mode, status, rules_version, content_version, seed, initial_state_json, result_json, winner_user_id, started_at, finished_at) VALUES ('$matchSql', 'multiplayer', 'completed', '$rulesSql', '$contentSql', $([long]$result.seed), '$initialSql'::jsonb, '$resultSql'::jsonb, $winnerSql, now(), now());")
    $statements.Add("INSERT INTO match_players (match_id, user_id, side) VALUES ('$matchSql', '$playerOneSql', 1), ('$matchSql', '$playerTwoSql', 2);")

    $commandRows = [System.Collections.Generic.List[string]]::new()
    $sequence = 0
    foreach ($round in @($result.rounds)) {
      $roundIndex = [int]$round.roundIndex
      $engineerSide = [int]$round.engineerSide
      $auditorSide = [int]$round.auditorSide
      $engineerUser = if ($engineerSide -eq 1) { $playerOneSql } else { $playerTwoSql }
      $auditorUser = if ($auditorSide -eq 1) { $playerOneSql } else { $playerTwoSql }
      $engineerCommand = [ordered]@{
        type = 'submit_action'; side = $engineerSide; role = 'engineer'; roundIndex = $roundIndex
        component = [string]$round.engineer.component; repairActionId = [string]$round.engineer.repairActionId
      }
      $auditorCommand = [ordered]@{
        type = 'submit_action'; side = $auditorSide; role = 'auditor'; roundIndex = $roundIndex
        component = [string]$round.auditor.component
      }
      foreach ($command in @(
        [pscustomobject]@{ userId = $engineerUser; value = $engineerCommand }
        [pscustomobject]@{ userId = $auditorUser; value = $auditorCommand }
      )) {
        $commandSql = Escape-SqlLiteral (ConvertTo-Json -InputObject $command.value -Depth 10 -Compress)
        $commandRows.Add("('$matchSql', $sequence, '$($command.userId)', $roundIndex, '$commandSql'::jsonb, true)")
        $sequence += 1
      }
    }
    if ($commandRows.Count -gt 0) {
      $statements.Add('INSERT INTO match_commands (match_id, sequence, user_id, tick, command_json, accepted) VALUES ' + ($commandRows -join ', ') + ';')
    }
    $scoreOne = [int]$result.finalScores.PSObject.Properties['1'].Value
    $scoreTwo = [int]$result.finalScores.PSObject.Properties['2'].Value
    $apiCases.Add([pscustomobject]@{
      id = $matchId; label = $snapshot.label; expectedValid = $snapshot.expectedValid -ne $false
      rulesVersion = [string]$result.rulesVersion; contentVersion = [string]$result.contentVersion
      reason = [string]$result.reason; rounds = @($result.rounds).Count; scoreOne = $scoreOne; scoreTwo = $scoreTwo
    })
  }

  $fixtureSqlPath = Join-Path $testRoot 'multiplayer-replay-fixtures.sql'
  [IO.File]::WriteAllText($fixtureSqlPath, ($statements -join [Environment]::NewLine) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
  Invoke-BackupDocker ($composeArgs + @('cp', $fixtureSqlPath, 'db:/tmp/multiplayer-replay-fixtures.sql'))
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-f', '/tmp/multiplayer-replay-fixtures.sql'))
  Invoke-BackupReplayProbe $apiCases.ToArray()
  Invoke-BackupAdventureReplayProbe $adventureProbe

  $output = & (Join-Path $PSScriptRoot 'backup-production.ps1') -EnvFile $envPath -ProjectName $projectName -OutputDirectory $backupDirectory
  if ($LASTEXITCODE -ne 0) { throw 'Encrypted production backup script failed.' }
  if (-not ($output | Where-Object { $_ -like 'Readback: HMAC accepted; decrypted payload SHA-256 matches the pg_dump output.' })) {
    throw 'The encrypted backup did not report a successful cryptographic read-back.'
  }
  $backupLine = $output | Where-Object { $_ -like 'Backup: *' } | Select-Object -Last 1
  if (-not $backupLine) { throw 'Encrypted backup script did not report its output file.' }
  $backupPath = ($backupLine -replace '^Backup:\s*', '').Trim()
  if (-not (Test-Path -LiteralPath $backupPath) -or $backupPath -notmatch '\.dump\.enc$') { throw 'Backup script did not create an encrypted archive.' }
  if (Get-ChildItem -LiteralPath $backupDirectory -Filter '*.plain-*' -ErrorAction SilentlyContinue) { throw 'Plaintext database archive remained in the backup directory.' }

  $tamperedFixtureSql = "UPDATE backup_verify_probe SET value = 'after' WHERE id = 1; UPDATE matches SET result_json = jsonb_set(result_json, '{finalScores,1}', to_jsonb((result_json->'finalScores'->>'1')::integer + 1)) WHERE id = '$completedMatchId';"
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', $tamperedFixtureSql))
  Invoke-BackupReplayProbe @([pscustomobject]@{ id = $completedMatchId; label = 'tampered-score-before-restore'; expectedValid = $false })
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', "ALTER TABLE backup_verify_probe ADD COLUMN post_backup_migration_marker text NOT NULL DEFAULT 'applied';"))
  $migrationMarker = (& docker @composeArgs exec -T db psql -U pcworld -d pcworld -Atqc "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'backup_verify_probe' AND column_name = 'post_backup_migration_marker'") -join ''
  if ($LASTEXITCODE -ne 0 -or $migrationMarker.Trim() -ne '1') { throw 'The isolated post-backup migration fixture was not applied.' }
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

  $restoreTimer = [Diagnostics.Stopwatch]::StartNew()
  $restoreOutput = & (Join-Path $PSScriptRoot 'restore-production.ps1') -BackupPath $backupPath -EnvFile $envPath -ProjectName $projectName -BackupOutputDirectory $backupDirectory -ConfirmRestore
  $restoreTimer.Stop()
  if ($LASTEXITCODE -ne 0) { throw 'Production restore wrapper or its post-restore API health check failed.' }
  $observed = (& docker @composeArgs exec -T db psql -U pcworld -d pcworld -Atqc 'SELECT value FROM backup_verify_probe WHERE id = 1') -join ''
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the restored verification row.' }
  if ($observed.Trim() -ne 'before') { throw 'Restored database data did not match the encrypted backup.' }
  $rolledBackColumnCount = (& docker @composeArgs exec -T db psql -U pcworld -d pcworld -Atqc "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'backup_verify_probe' AND column_name = 'post_backup_migration_marker'") -join ''
  if ($LASTEXITCODE -ne 0 -or $rolledBackColumnCount.Trim() -ne '0') { throw 'Restoring the pre-migration backup did not roll back the isolated schema fixture.' }
  if (-not ($restoreOutput -match 'pc-world-api')) { throw 'The restore wrapper did not report a successful API health response.' }
  if ((Get-ChildItem -LiteralPath $backupDirectory -Filter '*.dump.enc').Count -lt 2) { throw 'The restore wrapper did not create a pre-restore encrypted backup.' }
  Invoke-BackupReplayProbe $apiCases.ToArray()
  Invoke-BackupAdventureReplayProbe $adventureProbe
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE matches SET result_json = jsonb_set(result_json, '{finalScores,2}', to_jsonb((result_json->'finalScores'->>'2')::integer + 1)) WHERE id = '$completedMatchId';"))
  Invoke-BackupReplayProbe @([pscustomobject]@{ id = $completedMatchId; label = 'tampered-score-after-restore'; expectedValid = $false })
  Invoke-BackupDocker ($composeArgs + @('exec', '-T', 'db', 'psql', '-U', 'pcworld', '-d', 'pcworld', '-v', 'ON_ERROR_STOP=1', '-c', "UPDATE matches SET result_json = jsonb_set(result_json, '{challenge,mission,name}', to_jsonb('篡改历史冒险'::text)) WHERE id = '$adventureMatchSql';"))
  $tamperedAdventureProbe = [pscustomobject]@{ id = $adventureMatchId; label = 'tampered-adventure-campaign-1.5.84-after-restore'; expectedValid = $false; contentVersion = [string]$archivedMatch.contentVersion; simulationVersion = [string]$archivedMatch.initialState.rulesVersion; score = [int]$archivedMatch.result.score }
  Invoke-BackupAdventureReplayProbe $tamperedAdventureProbe

  Write-Output ('Isolated restore elapsed to API health: {0:N2}s (development-host observation; not an RTO SLA). The committed pre-backup marker was restored and the post-backup mutation was absent (fixture RPO: 0 committed rows at the backup cut).' -f $restoreTimer.Elapsed.TotalSeconds)
  Write-Output 'Encrypted production backup and replay verification passed: multiplayer v1 completion/forfeit snapshots, archived adventure campaign-1.5.84 sim-2 replay, JSONB score recomputation, unknown-version and score/content-tamper rejection, isolated encrypted restore, replay API health, restored probe row, and rollback of a synthetic post-backup schema change.'
} finally {
  if ($stackStarted) {
    & docker @composeArgs down --volumes --remove-orphans *> $null
    if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not remove the isolated backup verification stack.' }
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
