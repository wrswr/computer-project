$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')

$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-backup-rotation-' + [Guid]::NewGuid().ToString('N'))
$inputRoot = Join-Path $testRoot 'input'
$outputRoot = Join-Path $testRoot 'rotated'
$roundTripPath = Join-Path $testRoot 'round-trip.dump'
New-Item -ItemType Directory -Path $inputRoot | Out-Null
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$oldKeyBytes = New-Object byte[] 32
$newKeyBytes = New-Object byte[] 32
$rng.GetBytes($oldKeyBytes)
$rng.GetBytes($newKeyBytes)
$oldKey = [BitConverter]::ToString($oldKeyBytes).Replace('-', '')
$newKey = [BitConverter]::ToString($newKeyBytes).Replace('-', '')
$oldKeyPath = Join-Path $testRoot 'old-key.secret'
$newKeyPath = Join-Path $testRoot 'new-key.secret'
[IO.File]::WriteAllText($oldKeyPath, $oldKey)
[IO.File]::WriteAllText($newKeyPath, $newKey)
$expectedHashes = @{}

try {
  foreach ($name in @('first.dump.enc', 'second.dump.enc')) {
    $plain = New-Object byte[] (32 * 1024 + [int]$name.Length)
    $rng.GetBytes($plain)
    $plainPath = Join-Path $testRoot ($name + '.source')
    $encryptedPath = Join-Path $inputRoot $name
    [IO.File]::WriteAllBytes($plainPath, $plain)
    Protect-PcworldBackup -InputPath $plainPath -OutputPath $encryptedPath -HexKey $oldKey
    $expectedHashes[$name] = (Get-FileHash -LiteralPath $plainPath -Algorithm SHA256).Hash
    [Array]::Clear($plain, 0, $plain.Length)
    Remove-Item -LiteralPath $plainPath -Force
  }

  $scriptPath = Join-Path $PSScriptRoot 'rotate-production-backups.ps1'
  try {
    & $scriptPath -InputDirectory $inputRoot -OutputDirectory $outputRoot -OldKeyFile $oldKeyPath -NewKeyFile $newKeyPath -ConfirmRotation
  } catch {
    Write-Output $_.Exception.ToString()
    Write-Output $_.ScriptStackTrace
    throw
  }
  $manifestPath = Join-Path $outputRoot 'rotation-manifest.json'
  $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  if ($manifest.backups.Count -ne 2 -or -not $manifest.originalsPreserved) { throw 'Rotation manifest is incomplete or claims originals were changed.' }
  if ($manifest.oldKeyFingerprint -eq $manifest.newKeyFingerprint) { throw 'Rotation manifest did not distinguish the keys.' }
  if ($manifestPath -and (Get-Content -LiteralPath $manifestPath -Raw).Contains($oldKey)) { throw 'Rotation manifest leaked the old key.' }
  if ((Get-ChildItem -LiteralPath $inputRoot -Filter '*.dump.enc').Count -ne 2) { throw 'Original backups were not preserved.' }

  foreach ($entry in $manifest.backups) {
    $rotatedPath = Join-Path $outputRoot $entry.output
    Unprotect-PcworldBackup -InputPath $rotatedPath -OutputPath $roundTripPath -HexKey $newKey
    $actualHash = (Get-FileHash -LiteralPath $roundTripPath -Algorithm SHA256).Hash
    if ($actualHash -ne $expectedHashes[$entry.source] -or $actualHash -ne $entry.plaintextSha256) {
      throw "Rotated archive '$($entry.output)' did not reproduce the original plaintext."
    }
    Remove-Item -LiteralPath $roundTripPath -Force

    try {
      Unprotect-PcworldBackup -InputPath $rotatedPath -OutputPath $roundTripPath -HexKey $oldKey
      throw "Rotated archive '$($entry.output)' unexpectedly accepted the old key."
    } catch {
      if ($_.Exception.Message -notmatch 'authentication failed') { throw }
    }
    if (Test-Path -LiteralPath $roundTripPath) { throw 'Wrong-key attempt left decrypted bytes behind.' }
  }

  Write-Output 'Backup key rotation verification passed: two archives re-encrypted, manifest verified, originals preserved, new key accepted and old key rejected.'
} finally {
  $rng.Dispose()
  [Array]::Clear($oldKeyBytes, 0, $oldKeyBytes.Length)
  [Array]::Clear($newKeyBytes, 0, $newKeyBytes.Length)
  foreach ($keyPath in @($oldKeyPath, $newKeyPath)) {
    if (Test-Path -LiteralPath $keyPath) {
      [IO.File]::WriteAllText($keyPath, ('0' * 64))
      Remove-Item -LiteralPath $keyPath -Force
    }
  }
  if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
