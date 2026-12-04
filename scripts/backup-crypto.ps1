function Get-PcworldBackupKey([string]$HexKey) {
  if ($HexKey -notmatch '^[0-9A-Fa-f]{64}$') {
    throw 'BACKUP_ENCRYPTION_KEY must be 64 hexadecimal characters (32 random bytes).'
  }
  $master = New-Object byte[] 32
  for ($index = 0; $index -lt $master.Length; $index++) {
    $master[$index] = [Convert]::ToByte($HexKey.Substring($index * 2, 2), 16)
  }
  $deriver = [System.Security.Cryptography.HMACSHA256]::new($master)
  try {
    return @{
      Encryption = $deriver.ComputeHash([Text.Encoding]::UTF8.GetBytes('PC WORLD database backup encryption v1'))
      Authentication = $deriver.ComputeHash([Text.Encoding]::UTF8.GetBytes('PC WORLD database backup authentication v1'))
    }
  } finally {
    $deriver.Dispose()
    [Array]::Clear($master, 0, $master.Length)
  }
}

function Protect-PcworldBackup([string]$InputPath, [string]$OutputPath, [string]$HexKey) {
  $key = Get-PcworldBackupKey $HexKey
  $aes = [System.Security.Cryptography.Aes]::Create()
  $inputStream = $null
  $outputStream = $null
  $cryptoStream = $null
  $tagStream = $null
  try {
    $aes.KeySize = 256
    $aes.BlockSize = 128
    $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $key.Encryption
    $aes.GenerateIV()

    $inputStream = [IO.File]::OpenRead($InputPath)
    $outputStream = [IO.File]::Open($OutputPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $magic = [Text.Encoding]::ASCII.GetBytes('PCWORLDDBK1')
    $outputStream.Write($magic, 0, $magic.Length)
    $outputStream.Write($aes.IV, 0, $aes.IV.Length)
    $cryptoStream = [System.Security.Cryptography.CryptoStream]::new(
      $outputStream, $aes.CreateEncryptor(), [System.Security.Cryptography.CryptoStreamMode]::Write, $true)
    $inputStream.CopyTo($cryptoStream)
    $cryptoStream.FlushFinalBlock()
    $cryptoStream.Dispose()
    $cryptoStream = $null
    $outputStream.Flush($true)
    $outputStream.Dispose()
    $outputStream = $null
    $inputStream.Dispose()
    $inputStream = $null

    $authenticator = [System.Security.Cryptography.HMACSHA256]::new($key.Authentication)
    try {
      $tagStream = [IO.File]::OpenRead($OutputPath)
      $tag = $authenticator.ComputeHash($tagStream)
      $tagStream.Dispose()
      $tagStream = $null
      $outputStream = [IO.File]::Open($OutputPath, [IO.FileMode]::Append, [IO.FileAccess]::Write, [IO.FileShare]::None)
      $outputStream.Write($tag, 0, $tag.Length)
      $outputStream.Flush($true)
    } finally {
      $authenticator.Dispose()
    }
  } finally {
    if ($cryptoStream) { $cryptoStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($outputStream) { $outputStream.Dispose() }
    if ($tagStream) { $tagStream.Dispose() }
    $aes.Dispose()
    [Array]::Clear($key.Encryption, 0, $key.Encryption.Length)
    [Array]::Clear($key.Authentication, 0, $key.Authentication.Length)
  }
}

function Unprotect-PcworldBackup([string]$InputPath, [string]$OutputPath, [string]$HexKey) {
  $key = Get-PcworldBackupKey $HexKey
  $inputStream = $null
  $cipherStream = $null
  $plainStream = $null
  $cryptoStream = $null
  $aes = [System.Security.Cryptography.Aes]::Create()
  $cipherPath = Join-Path ([IO.Path]::GetTempPath()) ('pcworld-cipher-' + [Guid]::NewGuid().ToString('N') + '.tmp')
  $createdOutput = $false
  $completed = $false
  try {
    $inputStream = [IO.File]::OpenRead($InputPath)
    $magic = [Text.Encoding]::ASCII.GetBytes('PCWORLDDBK1')
    $tagLength = 32
    $ivLength = 16
    $payloadLength = $inputStream.Length - $tagLength
    if ($payloadLength -lt ($magic.Length + $ivLength + 16)) { throw 'Encrypted backup is truncated.' }

    $actualMagic = New-Object byte[] $magic.Length
    if ($inputStream.Read($actualMagic, 0, $actualMagic.Length) -ne $actualMagic.Length -or
      [Convert]::ToBase64String($actualMagic) -ne [Convert]::ToBase64String($magic)) {
      throw 'Encrypted backup has an unknown file format.'
    }
    $iv = New-Object byte[] $ivLength
    if ($inputStream.Read($iv, 0, $iv.Length) -ne $iv.Length) { throw 'Encrypted backup is truncated.' }
    $cipherLength = $payloadLength - $magic.Length - $ivLength
    if ($cipherLength -le 0 -or ($cipherLength % 16) -ne 0) { throw 'Encrypted backup has an invalid ciphertext length.' }

    $inputStream.Position = 0
    $authenticator = [System.Security.Cryptography.HMACSHA256]::new($key.Authentication)
    try {
      $buffer = New-Object byte[] 65536
      $remaining = $payloadLength
      while ($remaining -gt 0) {
        $readLength = [Math]::Min($buffer.Length, $remaining)
        $read = $inputStream.Read($buffer, 0, $readLength)
        if ($read -le 0) { throw 'Encrypted backup is truncated.' }
        [void]$authenticator.TransformBlock($buffer, 0, $read, $buffer, 0)
        $remaining -= $read
      }
      [void]$authenticator.TransformFinalBlock((New-Object byte[] 0), 0, 0)
      $expectedTag = $authenticator.Hash
    } finally {
      $authenticator.Dispose()
    }

    $storedTag = New-Object byte[] $tagLength
    $inputStream.Position = $payloadLength
    if ($inputStream.Read($storedTag, 0, $storedTag.Length) -ne $storedTag.Length) { throw 'Encrypted backup is truncated.' }
    $difference = 0
    for ($index = 0; $index -lt $tagLength; $index++) { $difference = $difference -bor ($expectedTag[$index] -bxor $storedTag[$index]) }
    if ($difference -ne 0) { throw 'Encrypted backup authentication failed; the key is incorrect or the file was altered.' }

    $inputStream.Position = $magic.Length + $ivLength
    $cipherStream = [IO.File]::Open($cipherPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $remaining = $cipherLength
    $buffer = New-Object byte[] 65536
    while ($remaining -gt 0) {
      $readLength = [Math]::Min($buffer.Length, $remaining)
      $read = $inputStream.Read($buffer, 0, $readLength)
      if ($read -le 0) { throw 'Encrypted backup is truncated.' }
      $cipherStream.Write($buffer, 0, $read)
      $remaining -= $read
    }
    $cipherStream.Flush($true)
    $cipherStream.Dispose()
    $cipherStream = $null
    $inputStream.Dispose()
    $inputStream = $null

    $aes.KeySize = 256
    $aes.BlockSize = 128
    $aes.Mode = [System.Security.Cryptography.CipherMode]::CBC
    $aes.Padding = [System.Security.Cryptography.PaddingMode]::PKCS7
    $aes.Key = $key.Encryption
    $aes.IV = $iv
    $cipherStream = [IO.File]::OpenRead($cipherPath)
    $cryptoStream = [System.Security.Cryptography.CryptoStream]::new(
      $cipherStream, $aes.CreateDecryptor(), [System.Security.Cryptography.CryptoStreamMode]::Read)
    $plainStream = [IO.File]::Open($OutputPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    $createdOutput = $true
    $cryptoStream.CopyTo($plainStream)
    $plainStream.Flush($true)
    $completed = $true
  } catch {
    throw
  } finally {
    if ($cryptoStream) { $cryptoStream.Dispose() }
    if ($cipherStream) { $cipherStream.Dispose() }
    if ($plainStream) { $plainStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($createdOutput -and -not $completed -and (Test-Path -LiteralPath $OutputPath)) { Remove-Item -LiteralPath $OutputPath -Force }
    if (Test-Path -LiteralPath $cipherPath) { Remove-Item -LiteralPath $cipherPath -Force }
    $aes.Dispose()
    [Array]::Clear($key.Encryption, 0, $key.Encryption.Length)
    [Array]::Clear($key.Authentication, 0, $key.Authentication.Length)
  }
}
