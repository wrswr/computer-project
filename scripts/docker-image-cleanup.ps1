function Remove-PcworldTemporaryComposeImages {
  [CmdletBinding()]
  param(
    [Parameter(Mandatory)]
    [string]$ProjectName
  )

  if ($ProjectName -notmatch '^(pcw-(dev|multi)-[a-f0-9]{10,12}|pcworld-(alert|backup)-[a-f0-9]{10})$') {
    Write-Warning "Refusing to clean images for an unexpected temporary Compose project name: $ProjectName"
    return
  }

  $imageReferences = @(& docker image ls --format '{{.Repository}}:{{.Tag}}' 2>&1)
  if ($LASTEXITCODE -ne 0) {
    Write-Warning "Could not list images for temporary Compose project '$ProjectName'."
    return
  }

  $prefix = "$ProjectName-"
  $images = @(
    $imageReferences |
      ForEach-Object { $_.ToString().Trim() } |
      Where-Object {
        $separator = $_.LastIndexOf(':')
        $separator -gt 0 -and $_.Substring(0, $separator).StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
      } |
      Sort-Object -Unique
  )

  foreach ($image in $images) {
    $removeOutput = & docker image rm $image 2>&1
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Could not remove temporary PC WORLD image '$image'; Docker still reports it in use."
    }
  }
}
function Remove-PcworldSupersededImages {
  [CmdletBinding()]
  param(
    [string[]]$PreviousImageIds = @(),
    [string[]]$CurrentImageIds = @()
  )

  $previous = @($PreviousImageIds | Where-Object { $_ } | Sort-Object -Unique)
  if ($previous.Count -eq 0) { return }

  $danglingOutput = @(& docker image ls --filter dangling=true --no-trunc --format '{{.ID}}' 2>&1)
  if ($LASTEXITCODE -ne 0) {
    Write-Warning 'Could not list dangling images for superseded PC WORLD builds.'
    return
  }
  $danglingImageIds = @($danglingOutput | ForEach-Object { $_.ToString().Trim() } | Sort-Object -Unique)

  foreach ($imageId in $previous) {
    if ($CurrentImageIds -contains $imageId -or $danglingImageIds -notcontains $imageId) { continue }
    $removeOutput = & docker image rm $imageId 2>&1
    if ($LASTEXITCODE -ne 0) {
      Write-Warning "Superseded image $imageId is still referenced by a container; keeping it."
    }
  }
}