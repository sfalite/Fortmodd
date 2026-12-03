$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PackageName = '@dimforge/rapier2d-deterministic-compat'
$PackageVersion = '0.20.0'
$TarballUrl = 'https://registry.npmjs.org/@dimforge/rapier2d-deterministic-compat/-/rapier2d-deterministic-compat-0.20.0.tgz'
$ExpectedSha512Base64 = 'xeGwfjhOSrolAtf4Ov7GJ0f0IzVd+bmyyFPlVcv6m5AZtruFYA521ToF2xr3ZXMEIopYrGI46UCO6r0zb29KLg=='
$VendorDir = Join-Path $ProjectRoot 'vendor/rapier2d-deterministic-compat'
$SimPath = Join-Path $ProjectRoot 'sim.ts'
$ManifestPath = Join-Path $ProjectRoot 'npm/package.json'
$LockPath = Join-Path $ProjectRoot 'npm/package-lock.json'

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Text, $encoding)
}

function Test-RapierPackage([string]$PackageDir) {
  if (-not (Test-Path -LiteralPath (Join-Path $PackageDir 'package.json') -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $PackageDir 'dist/rapier.mjs') -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $PackageDir 'dist/rapier_wasm2d_bg.wasm') -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $PackageDir 'dist/rapier.cjs') -PathType Leaf)) { return $false }
  $packageText = [System.IO.File]::ReadAllText((Join-Path $PackageDir 'package.json'))
  if (-not [regex]::IsMatch($packageText, '"name"\s*:\s*"@dimforge/rapier2d-deterministic-compat"')) { return $false }
  if (-not [regex]::IsMatch($packageText, '"version"\s*:\s*"0\.20\.0"')) { return $false }
  return $true
}

function Copy-DirectoryContents([string]$Source, [string]$Destination) {
  New-Item -ItemType Directory -Path $Destination -Force | Out-Null
  foreach ($item in (Get-ChildItem -LiteralPath $Source -Force)) {
    $target = Join-Path $Destination $item.Name
    if ($item.PSIsContainer) {
      Copy-DirectoryContents -Source $item.FullName -Destination $target
    } else {
      Copy-Item -LiteralPath $item.FullName -Destination $target -Force
    }
  }
}

if (-not (Test-Path -LiteralPath $SimPath -PathType Leaf)) {
  throw 'sim.ts was not found. Extract this ZIP and run Install-Rapier-Local.cmd from the Fortmodd folder.'
}
if (-not (Get-Command tar.exe -ErrorAction SilentlyContinue)) {
  throw 'Windows tar.exe was not found. Use a current Windows 10/11 installation.'
}

$AlreadyVendored = Test-RapierPackage -PackageDir $VendorDir
if (-not $AlreadyVendored) {
  $TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('fortmodd-rapier-' + [Guid]::NewGuid().ToString('N'))
  $ArchivePath = Join-Path $TempRoot 'rapier.tgz'
  $ExtractPath = Join-Path $TempRoot 'extract'
  New-Item -ItemType Directory -Path $TempRoot -Force | Out-Null
  New-Item -ItemType Directory -Path $ExtractPath -Force | Out-Null
  try {
    Write-Host "Downloading official $PackageName@$PackageVersion package..."
    Invoke-WebRequest -Uri $TarballUrl -OutFile $ArchivePath -UseBasicParsing

    $ExpectedHashHex = ([BitConverter]::ToString([Convert]::FromBase64String($ExpectedSha512Base64))).Replace('-', '').ToLowerInvariant()
    $ActualHashHex = (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA512).Hash.ToLowerInvariant()
    if ($ActualHashHex -ne $ExpectedHashHex) {
      throw 'Rapier archive integrity check failed. The downloaded package was not installed.'
    }

    & tar.exe -xzf $ArchivePath -C $ExtractPath
    if ($LASTEXITCODE -ne 0) { throw 'Windows tar.exe could not extract the verified Rapier archive.' }

    # Avoid ConvertFrom-Json entirely. Some Windows PowerShell environments throw
    # a parameter-binding error while parsing package metadata. The npm tarball has
    # a fixed, SHA-512-verified package/ layout, so validate known files and identity.
    $SourceDir = Join-Path $ExtractPath 'package'
    if (-not (Test-RapierPackage -PackageDir $SourceDir)) {
      $entryCandidates = @(Get-ChildItem -LiteralPath $ExtractPath -Filter 'rapier.mjs' -File -Recurse -ErrorAction SilentlyContinue)
      if ($entryCandidates.Count -gt 0) {
        $SourceDir = Split-Path -Parent (Split-Path -Parent $entryCandidates[0].FullName)
      }
    }
    if (-not (Test-RapierPackage -PackageDir $SourceDir)) {
      $files = @(Get-ChildItem -LiteralPath $ExtractPath -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 30 -ExpandProperty FullName)
      throw "The downloaded archive did not contain the expected Rapier 0.20.0 files and metadata. Extracted files: $($files -join '; ')"
    }

    if (Test-Path -LiteralPath $VendorDir) { Remove-Item -LiteralPath $VendorDir -Recurse -Force }
    Copy-DirectoryContents -Source $SourceDir -Destination $VendorDir
    if (-not (Test-RapierPackage -PackageDir $VendorDir)) {
      throw 'The Rapier package was downloaded, but local verification failed after copying. Run the installer again.'
    }
  } finally {
    if (Test-Path -LiteralPath $TempRoot) { Remove-Item -LiteralPath $TempRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

# Switch sim.ts to the vendored package only after it has been verified.
$simText = [System.IO.File]::ReadAllText($SimPath)
$importPattern = '(?m)^import\s+RAPIER\s+from\s+["'']@dimforge/rapier2d-deterministic-compat["''];\s*$'
$localImport = "import RAPIER from './vendor/rapier2d-deterministic-compat';"
if ([regex]::IsMatch($simText, $importPattern)) {
  $simText = [regex]::Replace($simText, $importPattern, $localImport, 1)
} elseif (-not [regex]::IsMatch($simText, '(?m)^import\s+RAPIER\s+from\s+["'']\.\/vendor\/rapier2d-deterministic-compat["''];')) {
  throw 'sim.ts did not contain the expected Rapier import. It was not modified.'
}
Write-Utf8NoBom -Path $SimPath -Text $simText

# This project's npm/ folder is dedicated to runtime packages. Once Rapier is vendored,
# leave no Rapier npm dependency that would make the SDK download it again at build time.
# Write the small known manifests directly instead of parsing/re-serializing JSON.
$CleanManifest = @'
{
  "name": "fortmodd-runtime-dependencies",
  "version": "1.0.0",
  "private": true,
  "description": "Runtime dependencies bundled into Fortmodd by the modd.io SDK"
}
'@
$CleanLock = @'
{
  "name": "fortmodd-runtime-dependencies",
  "version": "1.0.0",
  "lockfileVersion": 3,
  "requires": true,
  "packages": {
    "": {
      "name": "fortmodd-runtime-dependencies",
      "version": "1.0.0"
    }
  }
}
'@
New-Item -ItemType Directory -Path (Split-Path -Parent $ManifestPath) -Force | Out-Null
Write-Utf8NoBom -Path $ManifestPath -Text $CleanManifest
Write-Utf8NoBom -Path $LockPath -Text $CleanLock

Write-Host ''
Write-Host 'Rapier local package verified successfully.' -ForegroundColor Green
Write-Host 'No ConvertFrom-Json or ConvertTo-Json calls were used by this installer.' -ForegroundColor Green
Write-Host 'sim.ts imports Rapier from ./vendor/rapier2d-deterministic-compat.' -ForegroundColor Green
Write-Host 'Rapier was removed from npm/ manifests, so the SDK should not fetch it as an npm runtime dependency.' -ForegroundColor Green
Write-Host 'The initial setup downloads the verified package once; the game does not load it from a CDN during a match.' -ForegroundColor Yellow
