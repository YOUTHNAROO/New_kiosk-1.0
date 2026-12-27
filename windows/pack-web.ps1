# 화면(web) 업데이트 파일 만들기
# 관리 웹 > 업데이트 에 올리면 키오스크들이 받아서, 처음 화면으로 돌아왔을 때 새 화면으로 바뀝니다.
# 사용법 (PowerShell):  .\windows\pack-web.ps1            → 버전은 오늘 날짜-시각
#                       .\windows\pack-web.ps1 2026.11.20-1
param([string]$Version = (Get-Date -Format 'yyyy.MM.dd-HHmm'))
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$out = Join-Path $root "windows\dist-web"
if ($Version -eq 'bundled' -or $Version -notmatch '\A[0-9A-Za-z][0-9A-Za-z._-]{0,63}\z') { throw '버전 형식을 확인하세요.' }
$stage = Join-Path $env:TEMP ([guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $stage, $out | Out-Null
Copy-Item (Join-Path $root 'kiosk.html') $stage
foreach ($d in 'kit', 'config', 'assets') { Copy-Item (Join-Path $root $d) (Join-Path $stage $d) -Recurse }
$zip = Join-Path $out "web-$Version.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($stage, $zip)
Remove-Item $stage -Recurse -Force
Write-Host "완료: $zip"
Write-Host "관리 웹 > 업데이트 에서 종류 '화면(web)', 버전 '$Version' 으로 올리세요."
