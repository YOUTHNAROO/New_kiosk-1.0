# 관리 서버를 켜고 관리 웹(http://localhost:5300)을 열어요.
# 프로젝트 폴더의 '관리 서버 실행.cmd'를 두 번 누르면 이 파일이 실행돼요.
# 이 창을 닫으면 서버도 꺼져요. 개발 중 데이터는 server\bin\Debug\net10.0\data 에 쌓여요.
param([switch]$NoBrowser)
$here = $PSScriptRoot
$Host.UI.RawUI.WindowTitle = '관리 서버 (이 창을 닫으면 꺼져요)'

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
if (Get-NetTCPConnection -LocalPort 5300 -State Listen -ErrorAction SilentlyContinue) {
    if (-not $NoBrowser) { Start-Process 'http://localhost:5300' }
    Stop-WithMessage '관리 서버가 이미 켜져 있어요 (5300번 포트). 관리 웹을 열었어요.'
}

# 서버가 뜨면 관리 웹을 브라우저로 열기
if (-not $NoBrowser) {
    Start-Job -ScriptBlock {
        for ($i = 0; $i -lt 180; $i++) {
            # localhost 는 IPv6 를 먼저 찾느라 2초쯤 걸려서 127.0.0.1 로 확인
            try { Invoke-WebRequest 'http://127.0.0.1:5300/' -UseBasicParsing -TimeoutSec 5 | Out-Null; Start-Process 'http://localhost:5300'; break }
            catch { Start-Sleep -Seconds 1 }
        }
    } | Out-Null
}

Write-Host '관리 서버를 켜는 중이에요… 처음에는 빌드 때문에 1~2분 걸릴 수 있어요.'
Write-Host '이 창을 닫으면 서버가 꺼져요.' -ForegroundColor Yellow
Set-Location $here   # appsettings.json·wwwroot 를 이 폴더에서 찾아요
& $dotnet run --project "$here\MapoKiosk.Server.csproj"
if ($LASTEXITCODE -ne 0) { Stop-WithMessage '관리 서버가 멈췄어요. 위에 나온 오류를 Claude에게 보여 주세요.' }
