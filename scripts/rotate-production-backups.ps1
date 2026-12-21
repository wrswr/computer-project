param(
  [Parameter(Mandatory = $true)]
  [string]$InputDirectory,
  [string]$OutputDirectory = '',
  [Parameter(Mandatory = $true)]
  [string]$OldKeyFile,
  [Parameter(Mandatory = $true)]
  [string]$NewKeyFile,
  [switch]$ConfirmRotation
)

$ErrorActionPreference = 'Stop'
if (-not $ConfirmRotation) {
  throw 'Backup key rotation creates verified copies and preserves originals. Re-run with -ConfirmRotation after checking the source and destination.'
}
. (Join-Path $PSScriptRoot 'backup-crypto.ps1')
$oldKeyPath = (Resolve-Path -LiteralPath $OldKeyFile).Path
$newKeyPath = (Resolve-Path -LiteralPath $NewKeyFile).Path
$OldKeyHex = [IO.File]::ReadAllText($oldKeyPath).Trim()
$NewKeyHex = [IO.File]::ReadAllText($newKeyPath).Trim()
if ($OldKeyHex -notmatch '^[0-9A-Fa-f]{64}$' -or $NewKeyHex -notmatch '^[0-9A-Fa-f]{64}$') {
  throw 'OldKeyFile and NewKeyFile must each contain a 64-character hexadecimal key (32 random bytes).'
}
if ([string]::Equals($OldKeyHex, $NewKeyHex, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'The new backup encryption key must differ from the old key.'
}

function Get-KeyFingerprint([string]$HexKey) {
  $bytes = New-Object byte[] 32
  for ($index = 0; $index -lt $bytes.Length; $index++) {
    $bytes[$index] = [Convert]::ToByte($HexKey.Substring($index * 2, 2), 16)
  }
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-', '').ToLowerInvariant().Substring(0, 16) }
  finally {
    $sha.Dispose()
    [Array]::Clear($bytes, 0, $bytes.Length)
  }
}

$inputRoot = (Resolve-Path -LiteralPath $InputDirectory).Path
$sources = @(Get-ChildItem -LiteralPath $inputRoot -File -Filter '*.dump.enc' | Sort-Object Name)
if ($sources.Count -eq 0) { throw "No top-level .dump.enc backups found in '$inputRoot'." }

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
  $OutputDirectory = Join-Path $inputRoot ('rekeyed-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
}
$outputFullPath = [IO.Path]::GetFullPath($OutputDirectory)
if ([IO.Directory]::Exists($outputFullPath) -and @(Get-ChildItem -LiteralPath $outputFullPath -Force).Count -gt 0) {
  throw 'OutputDirectory must be new or empty; existing files are never overwritten.'
}
New-Item -ItemType Directory -Force -Path $outputFullPath | Out-Null
$tempRoot = [IO.Path]::GetTempPath()
$manifestEntries = New-Object System.Collections.Generic.List[object]
$oldFingerprint = Get-KeyFingerprint $OldKeyHex
$newFingerprint = Get-KeyFingerprint $NewKeyHex

foreach ($source in $sources) {
  $plainPath = Join-Path $tempRoot ('pcworld-rekey-plain-' + [Guid]::NewGuid().ToString('N') + '.dump')
  $verifyPath = Join-Path $tempRoot ('pcworld-rekey-check-' + [Guid]::NewGuid().ToString('N') + '.dump')
  $stagedPath = Join-Path $outputFullPath ('.' + $source.Name + '.tmp-' + [Guid]::NewGuid().ToString('N'))
  $destinationPath = Join-Path $outputFullPath $source.Name
  try {
    Unprotect-PcworldBackup -InputPath $source.FullName -OutputPath $plainPath -HexKey $OldKeyHex
    Protect-PcworldBackup -InputPath $plainPath -OutputPath $stagedPath -HexKey $NewKeyHex
    Unprotect-PcworldBackup -InputPath $stagedPath -OutputPath $verifyPath -HexKey $NewKeyHex

    $sourcePlainHash = (Get-FileHash -LiteralPath $plainPath -Algorithm SHA256).Hash
    $verifiedPlainHash = (Get-FileHash -LiteralPath $verifyPath -Algorithm SHA256).Hash
    if ($sourcePlainHash -ne $verifiedPlainHash) { throw "Re-encrypted backup verification failed for '$($source.Name)'." }
    Move-Item -LiteralPath $stagedPath -Destination $destinationPath

    $manifestEntries.Add([ordered]@{
      source = $source.Name
      sourceSha256 = (Get-FileHash -LiteralPath $source.FullName -Algorithm SHA256).Hash
      output = $source.Name
      outputSha256 = (Get-FileHash -LiteralPath $destinationPath -Algorithm SHA256).Hash
      plaintextSha256 = $sourcePlainHash
      bytes = (Get-Item -LiteralPath $destinationPath).Length
      verified = $true
    })
  } finally {
    foreach ($temporaryPath in @($plainPath, $verifyPath, $stagedPath)) {
      if (Test-Path -LiteralPath $temporaryPath) { Remove-Item -LiteralPath $temporaryPath -Force }
    }
  }
}

$manifest = [ordered]@{
  format = 'PCWORLD_BACKUP_KEY_ROTATION_V1'
  createdAtUtc = [DateTime]::UtcNow.ToString('o')
  oldKeyFingerprint = $oldFingerprint
  newKeyFingerprint = $newFingerprint
  originalsPreserved = $true
  backups = $manifestEntries.ToArray()
}
$manifestPath = Join-Path $outputFullPath 'rotation-manifest.json'
$manifestTempPath = $manifestPath + '.tmp-' + [Guid]::NewGuid().ToString('N')
try {
  [IO.File]::WriteAllText($manifestTempPath, (ConvertTo-Json -InputObject $manifest -Depth 8), [Text.UTF8Encoding]::new($false))
  Move-Item -LiteralPath $manifestTempPath -Destination $manifestPath
} finally {
  if (Test-Path -LiteralPath $manifestTempPath) { Remove-Item -LiteralPath $manifestTempPath -Force }
}

Write-Output "Rotated and verified $($sources.Count) backup(s)."
Write-Output "Old key fingerprint: $oldFingerprint"
Write-Output "New key fingerprint: $newFingerprint"
Write-Output "Manifest: $manifestPath"
Write-Output 'Original encrypted backups were left unchanged.'
