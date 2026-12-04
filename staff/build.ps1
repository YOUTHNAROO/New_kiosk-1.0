# 직원 호출 알림 앱 배포용 빌드
# staff\dist 폴더에 MapoKioskStaff.exe 와 appsettings.json 이 만들어져요.
# 사용법 (PowerShell):  .\staff\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$proj = Join-Path $here 'MapoKiosk.StaffNotifier.csproj'
$dist = Join-Path $here 'dist'

# 새로 연 창에서 dotnet 을 못 찾으면 시스템 PATH 를 다시 읽어요
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    throw '.NET SDK(dotnet)를 찾지 못했어요. .NET 10 SDK를 설치해 주세요.'
}

if (Test-Path $dist) {
    try {
        Remove-Item $dist -Recurse -Force
    }
    catch {
        throw "dist 폴더를 지우지 못했어요. 실행 중인 MapoKioskStaff.exe 를 먼저 종료해 주세요. ($($_.Exception.Message))"
    }
}

dotnet publish $proj -c Release -r win-x64 --self-contained true `
    -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true `
    -o $dist
if ($LASTEXITCODE -ne 0) { throw "빌드 실패 ($LASTEXITCODE)" }

if (-not (Test-Path (Join-Path $dist 'appsettings.json'))) {
    Copy-Item (Join-Path $here 'appsettings.json') $dist
}

Write-Host ''
Write-Host "완료: $dist\MapoKioskStaff.exe"
Write-Host 'dist 폴더 전체를 안내데스크·사무실 PC로 복사한 뒤 MapoKioskStaff.exe 를 실행하세요. (예: C:\MapoKioskStaff)'
Write-Host '복사한 뒤 appsettings.json 의 ServerUrl 과 DeviceKey 를 관리 서버에 맞게 고쳐 주세요.'
