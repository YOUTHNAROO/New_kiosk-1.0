# 키오스크 앱을 개발 창(세로 창)으로 빌드해서 켜요.
# 프로젝트 폴더의 '키오스크 실행.cmd'를 두 번 누르면 이 파일이 실행돼요.
#   개발 창: 전체 화면이 아니라 일반 세로 창으로 열리고, F12로 개발자 도구를 볼 수 있어요.
$here = $PSScriptRoot
$Host.UI.RawUI.WindowTitle = '키오스크 실행'

function Stop-WithMessage($text) {
    Write-Host ''
    Write-Host $text -ForegroundColor Yellow
    Read-Host '엔터를 누르면 창이 닫혀요'
    exit 1
}

$dotnet = (Get-Command dotnet -ErrorAction SilentlyContinue).Source
if (-not $dotnet -and (Test-Path "$env:ProgramFiles\dotnet\dotnet.exe")) { $dotnet = "$env:ProgramFiles\dotnet\dotnet.exe" }
if (-not $dotnet -or -not ((& $dotnet --list-sdks) -match '^10\.')) {
    Stop-WithMessage '.NET 10 SDK가 없어요. https://dotnet.microsoft.com/download 에서 .NET 10 SDK를 설치한 뒤 다시 실행해 주세요.'
}

# 이미 켜져 있으면 끄고 새로 빌드해요 (한 대에 하나만 켜져요)
Get-Process MapoKiosk -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Milliseconds 800

Write-Host '키오스크 앱을 빌드하는 중이에요… (처음에는 1~2분 걸릴 수 있어요)'
& $dotnet build "$here\MapoKiosk.csproj" -c Debug -nologo -v q
if ($LASTEXITCODE -ne 0) { Stop-WithMessage '빌드하지 못했어요. 위에 나온 오류를 Claude에게 보여 주세요.' }

$exe = "$here\bin\Debug\net10.0-windows\win-x64\MapoKiosk.exe"
if (-not (Test-Path $exe)) { Stop-WithMessage "실행 파일을 찾지 못했어요: $exe" }
Start-Process -FilePath $exe -ArgumentList '--dev' -WorkingDirectory (Split-Path $exe)
Write-Host ''
Write-Host '키오스크 앱을 켰어요. 이 창은 잠시 뒤 저절로 닫혀요.' -ForegroundColor Green
Start-Sleep -Seconds 3
