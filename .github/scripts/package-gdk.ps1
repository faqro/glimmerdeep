#Requires -Version 7
<#
.SYNOPSIS
  Packages the Electron win-unpacked build as a Microsoft Store (GDK) .msixvc with makepkg.

.NOTES
  Requires the Microsoft GDK (makepkg.exe on PATH, or MAKEPKG set to its full path) and a prior
  `electron-builder --win dir` build.
  Identity values come from the Partner Center "Game setup > Identity" page and are read from the
  environment so the same script runs locally and in CI:
    GDK_IDENTITY_NAME, GDK_IDENTITY_PUBLISHER, GDK_PUBLISHER_DISPLAY_NAME   (required)
    GDK_STORE_ID      Required: XStore (add-on licensing and purchase) only works with a Store ID.
    GDK_MSA_APP_ID, GDK_TITLE_ID                                            (optional)
    GDK_LEKB_BASE64   Base64 `makepkg genkey` key; when set the package uses `/lk` instead of `/l`.
#>
[CmdletBinding()]
param(
  [string]$AppDir = 'release-electron/win-unpacked',
  [string]$WorkDir = 'gdk-build',
  [string]$Executable = 'Glimmerdeep.exe',
  [string]$DisplayName = 'Glimmerdeep',
  [string]$Description = '16-bit top-down action roguelike',
  [string]$Version
)

$ErrorActionPreference = 'Stop'
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '../..')
Set-Location $repoRoot

function Get-RequiredEnv([string]$name) {
  $value = [Environment]::GetEnvironmentVariable($name)
  if ([string]::IsNullOrWhiteSpace($value)) {
    throw "Missing required setting '$name'. Copy it from Partner Center > Game setup > Identity."
  }
  $value.Trim()
}

function Escape-Xml([string]$value) { [Security.SecurityElement]::Escape($value) }

# Match the .exe explicitly: other toolchains (e.g. MSYS2/devkitPro) ship an unrelated extensionless
# `makepkg` script that would otherwise shadow the GDK tool.
$makepkg = $env:MAKEPKG
if (-not $makepkg) {
  $makepkg = (Get-Command makepkg.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}
if (-not $makepkg) {
  throw 'GDK makepkg.exe was not found on PATH. Install the Microsoft GDK or set MAKEPKG to its full path.'
}
if (-not (Test-Path (Join-Path $AppDir $Executable))) {
  throw "$Executable not found in '$AppDir'. Run 'npx electron-builder --win dir' first."
}

if (-not $Version) {
  $Version = (Get-Content package.json -Raw | ConvertFrom-Json).version
}
# MSIXVC identity versions are four-part; the fourth part is reserved for the Microsoft Store.
if ($Version -notmatch '^(\d+)\.(\d+)\.(\d+)') { throw "Cannot derive a package version from '$Version'." }
$packageVersion = "$($Matches[1]).$($Matches[2]).$($Matches[3]).0"

$identityName = Get-RequiredEnv 'GDK_IDENTITY_NAME'
$identityPublisher = Get-RequiredEnv 'GDK_IDENTITY_PUBLISHER'
$publisherDisplayName = Get-RequiredEnv 'GDK_PUBLISHER_DISPLAY_NAME'
$storeId = Get-RequiredEnv 'GDK_STORE_ID'

$addon = Join-Path $AppDir 'resources/app.asar.unpacked/electron/native/gdk_store.node'
if (-not (Test-Path $addon)) {
  throw "XStore addon missing from the packaged app ($addon). Build gdk/store-addon and copy gdk_store.node to electron/native before running electron-builder."
}

$content = Join-Path $WorkDir 'content'
$out = Join-Path $WorkDir 'out'
Remove-Item $WorkDir -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force $content, $out | Out-Null

Write-Host "Staging $AppDir -> $content"
Copy-Item (Join-Path $AppDir '*') $content -Recurse -Force
# Debug symbols are not supported in MSIXVC payloads.
Get-ChildItem $content -Recurse -Filter *.pdb | Remove-Item -Force
Copy-Item 'gdk/assets/*.png' $content -Force
# The Store build runs with steamworks=false, so the Steamworks SDK (including steam_api64.lib, which the
# MSIXVC validator flags as a bad extension) is dead weight.
Remove-Item (Join-Path $content 'resources/app.asar.unpacked/node_modules/steamworks.js') -Recurse -Force -ErrorAction SilentlyContinue

# Xbox Live is not available without ID@Xbox, so its identifiers are opt-in.
$optional = @("  <StoreId>$(Escape-Xml $storeId)</StoreId>")
if ($env:GDK_MSA_APP_ID) { $optional += "  <MSAAppId>$(Escape-Xml ($env:GDK_MSA_APP_ID.Trim()))</MSAAppId>" }
if ($env:GDK_TITLE_ID) { $optional += "  <TitleId>$(Escape-Xml ($env:GDK_TITLE_ID.Trim()))</TitleId>" }

$tokens = @{
  IDENTITY_NAME          = $identityName
  IDENTITY_PUBLISHER     = $identityPublisher
  VERSION                = $packageVersion
  EXECUTABLE             = $Executable
  DISPLAY_NAME           = $DisplayName
  PUBLISHER_DISPLAY_NAME = $publisherDisplayName
  DESCRIPTION            = $Description
}
$config = Get-Content 'gdk/MicrosoftGame.config' -Raw
foreach ($key in $tokens.Keys) {
  $config = $config.Replace("{{$key}}", (Escape-Xml $tokens[$key]))
}
$config = $config.Replace('{{OPTIONAL_IDS}}', ($optional -join "`n"))
$configPath = Join-Path $content 'MicrosoftGame.config'
$null = [xml]$config # fail early on malformed XML
Set-Content -Path $configPath -Value $config -Encoding utf8NoBOM
Write-Host "Generated MicrosoftGame.config (version $packageVersion)"

function Invoke-MakePkg {
  Write-Host "makepkg $($args -join ' ')"
  & $makepkg @args
  if ($LASTEXITCODE -ne 0) { throw "makepkg $($args[0]) failed with exit code $LASTEXITCODE" }
}

$layout = Join-Path $WorkDir 'layout.xml'
Invoke-MakePkg genmap /f $layout /d $content

$packArgs = @('pack', '/f', $layout, '/d', $content, '/pc', '/pd', $out, '/loggable', '/skipsymbolbundling')
if ($env:GDK_LEKB_BASE64) {
  $keyPath = Join-Path $WorkDir 'package.lekb'
  [IO.File]::WriteAllBytes((Join-Path $repoRoot $keyPath), [Convert]::FromBase64String($env:GDK_LEKB_BASE64.Trim()))
  $packArgs += @('/lk', $keyPath)
} else {
  $packArgs += '/l'
}
Invoke-MakePkg @packArgs

$package = Get-ChildItem $out -Filter *.msixvc
if ($package.Count -ne 1) { throw "Expected exactly one .msixvc in '$out', found $($package.Count)." }
Get-ChildItem $out | Format-Table Name, Length
Write-Host "Created $($package.FullName)"
