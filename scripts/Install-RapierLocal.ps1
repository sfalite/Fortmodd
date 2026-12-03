$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$PackageName = '@dimforge/rapier2d-deterministic-compat'
$PackageVersion = '0.20.0'
$TarballUrl = 'https://registry.npmjs.org/@dimforge/rapier2d-deterministic-compat/-/rapier2d-deterministic-compat-0.20.0.tgz'
$ExpectedSha512Base64 = 'xeGwfjhOSrolAtf4Ov7GJ0f0IzVd+bmyyFPlVcv6m5AZtruFYA521ToF2xr3ZXMEIopYrGI46UCO6r0zb29KLg=='
$VendorDir = Join-Path $ProjectRoot 'vendor/rapier2d-deterministic-compat'
$RuntimeDir = Join-Path $VendorDir 'runtime'
$DistDir = Join-Path $VendorDir 'dist'
$SimPath = Join-Path $ProjectRoot 'sim.ts'
$ManifestPath = Join-Path $ProjectRoot 'npm/package.json'
$LockPath = Join-Path $ProjectRoot 'npm/package-lock.json'
$GitIgnorePath = Join-Path $ProjectRoot '.gitignore'

function Write-Utf8NoBom([string]$Path, [string]$Text) {
  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Text, $encoding)
}

function Test-RapierFiles([string]$Folder) {
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'rapier.mjs') -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'rapier_wasm2d_bg.wasm') -PathType Leaf)) { return $false }
  $jsFiles = @(Get-ChildItem -LiteralPath $Folder -Filter '*.js' -File -Recurse -ErrorAction SilentlyContinue)
  if ($jsFiles.Count -eq 0) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'rapier.d.ts') -PathType Leaf)) { return $false }
  return $true
}

function Test-RapierRuntime([string]$PackageDir) {
  $runtime = Join-Path $PackageDir 'runtime'
  if (-not (Test-RapierFiles -Folder $runtime)) { return $false }
  $metaPath = Join-Path $PackageDir 'package.json'
  if (-not (Test-Path -LiteralPath $metaPath -PathType Leaf)) { return $false }
  $meta = [System.IO.File]::ReadAllText($metaPath)
  if (-not [regex]::IsMatch($meta, '"name"\s*:\s*"@dimforge/rapier2d-deterministic-compat"')) { return $false }
  if (-not [regex]::IsMatch($meta, '"version"\s*:\s*"0\.20\.0"')) { return $false }
  if (-not [regex]::IsMatch($meta, '"module"\s*:\s*"runtime/rapier\.mjs"')) { return $false }
  return $true
}

function Test-RapierDist([string]$Folder) {
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'rapier.mjs') -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath (Join-Path $Folder 'rapier_wasm2d_bg.wasm') -PathType Leaf)) { return $false }
  $jsFiles = @(Get-ChildItem -LiteralPath $Folder -Filter '*.js' -File -Recurse -ErrorAction SilentlyContinue)
  return ($jsFiles.Count -gt 0)
}

function Copy-RapierRuntime([string]$SourceDir, [string]$DestinationDir) {
  if (-not (Test-Path -LiteralPath $SourceDir -PathType Container)) {
    throw "Rapier source folder not found: $SourceDir"
  }
  if (Test-Path -LiteralPath $DestinationDir) { Remove-Item -LiteralPath $DestinationDir -Recurse -Force }
  New-Item -ItemType Directory -Path $DestinationDir -Force | Out-Null
  foreach ($file in (Get-ChildItem -LiteralPath $SourceDir -File -Recurse -ErrorAction Stop)) {
    $name = $file.Name
    # Source maps and CommonJS duplicate the runtime payload but are not needed by this ESM game.
    if ($name.EndsWith('.map', [System.StringComparison]::OrdinalIgnoreCase)) { continue }
    if ($name -eq 'rapier.cjs') { continue }
    $keep = $name.EndsWith('.d.ts', [System.StringComparison]::OrdinalIgnoreCase) -or
      $name.EndsWith('.js', [System.StringComparison]::OrdinalIgnoreCase) -or
      $name.EndsWith('.mjs', [System.StringComparison]::OrdinalIgnoreCase) -or
      $name.EndsWith('.wasm', [System.StringComparison]::OrdinalIgnoreCase)
    if (-not $keep) { continue }

    $relative = $file.FullName.Substring($SourceDir.Length).TrimStart([char[]]@('\','/'))
    $target = Join-Path $DestinationDir $relative
    $targetParent = Split-Path -Parent $target
    New-Item -ItemType Directory -Path $targetParent -Force | Out-Null
    Copy-Item -LiteralPath $file.FullName -Destination $target -Force
  }
  if (-not (Test-RapierFiles -Folder $DestinationDir)) {
    throw 'The compact Rapier runtime is missing rapier.mjs, the WebAssembly binary, or TypeScript declarations.'
  }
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

$TempRoot = Join-Path ([System.IO.Path]::GetTempPath()) ('fortmodd-rapier-' + [Guid]::NewGuid().ToString('N'))
$StageRuntime = Join-Path $TempRoot 'runtime-stage'
$SourceDist = $null
$SourcePackageRoot = $null
New-Item -ItemType Directory -Path $TempRoot -Force | Out-Null
try {
  # Prefer an already-verified compact runtime, then the existing repository's dist folder.
  if (Test-RapierRuntime -PackageDir $VendorDir) {
    Write-Host 'A compact local Rapier runtime already exists; pruning it to required files...'
    Copy-RapierRuntime -SourceDir $RuntimeDir -DestinationDir $StageRuntime
    $SourcePackageRoot = $VendorDir
  } elseif (Test-RapierDist -Folder $DistDir) {
    Write-Host 'Found the existing Rapier dist folder; converting it to a compact runtime...'
    Copy-RapierRuntime -SourceDir $DistDir -DestinationDir $StageRuntime
    $SourcePackageRoot = $VendorDir
  } else {
    if (-not (Get-Command Invoke-WebRequest -ErrorAction SilentlyContinue)) {
      throw 'PowerShell Invoke-WebRequest is not available. Use Windows PowerShell 5.1 or PowerShell 7.'
    }
    $ArchivePath = Join-Path $TempRoot 'rapier.tgz'
    $ExtractPath = Join-Path $TempRoot 'extract'
    New-Item -ItemType Directory -Path $ExtractPath -Force | Out-Null
    Write-Host "Downloading official $PackageName@$PackageVersion package once..."
    Invoke-WebRequest -Uri $TarballUrl -OutFile $ArchivePath -UseBasicParsing

    $ExpectedHashHex = ([BitConverter]::ToString([Convert]::FromBase64String($ExpectedSha512Base64))).Replace('-', '').ToLowerInvariant()
    $ActualHashHex = (Get-FileHash -LiteralPath $ArchivePath -Algorithm SHA512).Hash.ToLowerInvariant()
    if ($ActualHashHex -ne $ExpectedHashHex) {
      throw 'Rapier archive integrity check failed. The downloaded package was not installed.'
    }

    & tar.exe -xzf $ArchivePath -C $ExtractPath
    if ($LASTEXITCODE -ne 0) { throw 'Windows tar.exe could not extract the verified Rapier archive.' }

    $SourcePackageRoot = Join-Path $ExtractPath 'package'
    $SourceDist = Join-Path $SourcePackageRoot 'dist'
    if (-not (Test-RapierDist -Folder $SourceDist)) {
      $entryCandidates = @(Get-ChildItem -LiteralPath $ExtractPath -Filter 'rapier.mjs' -File -Recurse -ErrorAction SilentlyContinue)
      if ($entryCandidates.Count -gt 0) {
        $SourceDist = Split-Path -Parent $entryCandidates[0].FullName
        $SourcePackageRoot = Split-Path -Parent $SourceDist
      }
    }
    if (-not (Test-RapierDist -Folder $SourceDist)) {
      $files = @(Get-ChildItem -LiteralPath $ExtractPath -File -Recurse -ErrorAction SilentlyContinue | Select-Object -First 25 -ExpandProperty FullName)
      throw "The official Rapier 0.20.0 archive is missing the expected runtime files. Extracted files: $($files -join '; ')"
    }
    $packageText = [System.IO.File]::ReadAllText((Join-Path $SourcePackageRoot 'package.json'))
    if (-not [regex]::IsMatch($packageText, '"name"\s*:\s*"@dimforge/rapier2d-deterministic-compat"') -or
        -not [regex]::IsMatch($packageText, '"version"\s*:\s*"0\.20\.0"')) {
      throw 'The downloaded archive metadata did not match the pinned Rapier package.'
    }
    Copy-RapierRuntime -SourceDir $SourceDist -DestinationDir $StageRuntime
  }

  if (-not (Test-RapierFiles -Folder $StageRuntime)) { throw 'Compact Rapier runtime verification failed before installation.' }
  New-Item -ItemType Directory -Path $VendorDir -Force | Out-Null
  if (Test-Path -LiteralPath $RuntimeDir) { Remove-Item -LiteralPath $RuntimeDir -Recurse -Force }
  Copy-DirectoryContents -Source $StageRuntime -Destination $RuntimeDir
  if (-not (Test-RapierFiles -Folder $RuntimeDir)) { throw 'Rapier runtime verification failed after copying.' }

  # Retain upstream attribution/license files, but no longer keep the heavy dist tree.
  if ($SourcePackageRoot -and (Test-Path -LiteralPath (Join-Path $SourcePackageRoot 'LICENSE') -PathType Leaf)) {
    Copy-Item -LiteralPath (Join-Path $SourcePackageRoot 'LICENSE') -Destination (Join-Path $VendorDir 'LICENSE') -Force
  }
  if ($SourcePackageRoot -and (Test-Path -LiteralPath (Join-Path $SourcePackageRoot 'README.md') -PathType Leaf)) {
    Copy-Item -LiteralPath (Join-Path $SourcePackageRoot 'README.md') -Destination (Join-Path $VendorDir 'README.md') -Force
  }

  $LocalPackageManifest = @'
{
  "name": "@dimforge/rapier2d-deterministic-compat",
  "version": "0.20.0",
  "description": "Rapier 2D deterministic runtime vendored locally for Fortmodd; source maps and the duplicate CommonJS build are omitted.",
  "license": "Apache-2.0",
  "type": "module",
  "module": "runtime/rapier.mjs",
  "main": "runtime/rapier.mjs",
  "types": "runtime/rapier.d.ts",
  "sideEffects": false,
  "exports": {
    ".": {
      "types": "./runtime/rapier.d.ts",
      "import": "./runtime/rapier.mjs",
      "default": "./runtime/rapier.mjs"
    }
  }
}
'@
  Write-Utf8NoBom -Path (Join-Path $VendorDir 'package.json') -Text $LocalPackageManifest

  if (Test-Path -LiteralPath $DistDir) { Remove-Item -LiteralPath $DistDir -Recurse -Force }

  # Keep only the generated output directory at the repository root ignored; nested runtime files remain importable.
  if (Test-Path -LiteralPath $GitIgnorePath -PathType Leaf) {
    $ignoreText = [System.IO.File]::ReadAllText($GitIgnorePath)
    $ignoreText = [regex]::Replace($ignoreText, '(?m)^dist/\s*$', '/dist/')
    if (-not [regex]::IsMatch($ignoreText, '(?m)^/dist/\s*$')) {
      $ignoreText = $ignoreText.TrimEnd() + [Environment]::NewLine + '/dist/' + [Environment]::NewLine
    }
    Write-Utf8NoBom -Path $GitIgnorePath -Text $ignoreText
  }

  # Switch to local package only after runtime validation succeeds.
  $simText = [System.IO.File]::ReadAllText($SimPath)
  $npmImportPattern = '(?m)^import\s+RAPIER\s+from\s+["'']@dimforge/rapier2d-deterministic-compat["''];\s*$'
  $localImport = "import RAPIER from './vendor/rapier2d-deterministic-compat';"
  if ([regex]::IsMatch($simText, $npmImportPattern)) {
    $simText = [regex]::Replace($simText, $npmImportPattern, $localImport, 1)
  } elseif (-not [regex]::IsMatch($simText, '(?m)^import\s+RAPIER\s+from\s+["'']\.\/vendor\/rapier2d-deterministic-compat["''];')) {
    throw 'sim.ts did not contain the expected Rapier import. It was not modified.'
  }
  Write-Utf8NoBom -Path $SimPath -Text $simText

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

  $runtimeBytes = (Get-ChildItem -LiteralPath $RuntimeDir -File -Recurse | Measure-Object -Property Length -Sum).Sum
  Write-Host ''
  Write-Host 'Rapier compact runtime installed and verified.' -ForegroundColor Green
  Write-Host ('Runtime size: {0:N2} MiB' -f ($runtimeBytes / 1MB)) -ForegroundColor Green
  Write-Host 'Removed vendor/rapier2d-deterministic-compat/dist and omitted .map + rapier.cjs files.' -ForegroundColor Green
  Write-Host 'sim.ts uses the local Rapier package; no runtime CDN is used.' -ForegroundColor Green
  Write-Host 'The .gitignore rule is now /dist/ so it only excludes the root build output.' -ForegroundColor Green
  Write-Host 'predict: world was not changed.' -ForegroundColor Green
  Write-Host 'Run npx moddio@latest test before publishing.' -ForegroundColor Yellow
} finally {
  if (Test-Path -LiteralPath $TempRoot) { Remove-Item -LiteralPath $TempRoot -Recurse -Force -ErrorAction SilentlyContinue }
}
