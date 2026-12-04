# 키오스크 앱을 끄고 → 다시 빌드하고 → 개발 모드(--dev, 화면 디버깅 포트 9229)로 켜기
#   powershell -ExecutionPolicy Bypass -File 개발도구\refresh.ps1
Get-Process MapoKiosk -ErrorAction SilentlyContinue | Stop-Process -Confirm:$false
Start-Sleep -Milliseconds 800
$root = Split-Path -Parent $PSScriptRoot
Set-Location (Join-Path $root 'windows')
$dotnet = (Get-Command dotnet -ErrorAction SilentlyContinue).Source
if (-not $dotnet) { $dotnet = Join-Path $env:ProgramFiles 'dotnet\dotnet.exe' }
& $dotnet build MapoKiosk.csproj -c Debug -nologo -v q | Select-Object -Last 3
Start-Process -FilePath ".\bin\Debug\net10.0-windows\win-x64\MapoKiosk.exe" -ArgumentList "--dev"
Start-Sleep -Seconds 7
"restarted"
