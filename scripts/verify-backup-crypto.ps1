$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')

$testRoot = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-backup-crypto-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $testRoot | Out-Null
$plainPath = Join-Path $testRoot 'source.dump'
$encryptedPath = Join-Path $testRoot 'source.dump.enc'
$restoredPath = Join-Path $testRoot 'restored.dump'
$wrongKeyOutputPath = Join-Path $testRoot 'wrong-key.dump'
$tamperedPath = Join-Path $testRoot 'tampered.dump.enc'
$tamperedOutputPath = Join-Path $testRoot 'tampered.dump'
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$payload = New-Object byte[] (1024 * 1024 + 173)
$rng.GetBytes($payload)
$keyBytes = New-Object byte[] 32
$wrongKeyBytes = New-Object byte[] 32
$rng.GetBytes($keyBytes)
$rng.GetBytes($wrongKeyBytes)
$keyHex = [BitConverter]::ToString($keyBytes).Replace('-', '')
$wrongKeyHex = [BitConverter]::ToString($wrongKeyBytes).Replace('-', '')
[IO.File]::WriteAllBytes($plainPath, $payload)

try {
  Protect-PcworldBackup -InputPath $plainPath -OutputPath $encryptedPath -HexKey $keyHex
  Unprotect-PcworldBackup -InputPath $encryptedPath -OutputPath $restoredPath -HexKey $keyHex
  $sourceHash = (Get-FileHash -LiteralPath $plainPath -Algorithm SHA256).Hash
  $restoredHash = (Get-FileHash -LiteralPath $restoredPath -Algorithm SHA256).Hash
  if ($sourceHash -ne $restoredHash) { throw 'Encrypted backup round-trip changed the database bytes.' }

  try {
    Unprotect-PcworldBackup -InputPath $encryptedPath -OutputPath $wrongKeyOutputPath -HexKey $wrongKeyHex
    throw 'Backup unexpectedly accepted the wrong encryption key.'
  } catch {
    if ($_.Exception.Message -notmatch 'authentication failed') { throw }
  }

  $tamperedBytes = [IO.File]::ReadAllBytes($encryptedPath)
  $tamperedBytes[27] = $tamperedBytes[27] -bxor 1
  [IO.File]::WriteAllBytes($tamperedPath, $tamperedBytes)
  try {
    Unprotect-PcworldBackup -InputPath $tamperedPath -OutputPath $tamperedOutputPath -HexKey $keyHex
    throw 'Backup unexpectedly accepted modified ciphertext.'
  } catch {
    if ($_.Exception.Message -notmatch 'authentication failed') { throw }
  }
  if (Test-Path -LiteralPath $wrongKeyOutputPath) { throw 'Wrong-key attempt left decrypted bytes behind.' }
  if (Test-Path -LiteralPath $tamperedOutputPath) { throw 'Tampered-file attempt left decrypted bytes behind.' }
  Write-Output 'Backup encryption verification passed: round-trip, wrong-key rejection, tamper rejection.'
} finally {
  $rng.Dispose()
  [Array]::Clear($payload, 0, $payload.Length)
  [Array]::Clear($keyBytes, 0, $keyBytes.Length)
  [Array]::Clear($wrongKeyBytes, 0, $wrongKeyBytes.Length)
  if (Test-Path -LiteralPath $testRoot) { Remove-Item -LiteralPath $testRoot -Recurse -Force }
}
