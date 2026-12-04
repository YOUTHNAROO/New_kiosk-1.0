# 키오스크 배포용 빌드: windows\dist 폴더에 MapoKiosk.exe + web\ + appsettings.json 이 만들어집니다.
# 사용법 (PowerShell):  .\windows\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $here 'dist'
if (Test-Path $dist) { Remove-Item $dist -Recurse -Force }
dotnet publish (Join-Path $here 'MapoKiosk.csproj') -c Release -o $dist
if ($LASTEXITCODE -ne 0) { throw "빌드 실패 ($LASTEXITCODE)" }
Write-Host ""
Write-Host "완료: $dist\MapoKiosk.exe"
Write-Host "dist 폴더 전체를 키오스크 PC로 복사하세요. (예: C:\MapoKiosk)"
