$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$source = Join-Path $here 'dist\MapoKiosk.exe'
if (-not (Test-Path $source)) { throw "Run windows\build.ps1 first." }
$version = (Get-Item $source).VersionInfo.ProductVersion.Split('+')[0]
if ($version -notmatch '\A[0-9A-Za-z][0-9A-Za-z._-]{0,63}\z') { throw 'Check product version.' }
$out = Join-Path $here 'dist-app'
New-Item -ItemType Directory -Force $out | Out-Null
$zip = Join-Path $out "app-$version.zip"
Compress-Archive -LiteralPath $source -DestinationPath $zip -Force
Write-Host "App $version -> $zip"
