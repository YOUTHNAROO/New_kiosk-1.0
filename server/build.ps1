# 관리 서버 배포용 빌드: server\dist 폴더에 MapoKiosk.Server.exe + wwwroot\ + seed\ + appsettings.json 이 만들어집니다.
# 사용법 (PowerShell):  .\server\build.ps1
# dist 안에 이미 data 폴더나 고친 appsettings.json이 있으면 그대로 둡니다.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = Join-Path $here 'dist'

# 새 창에서 dotnet을 못 찾을 때를 대비해 시스템 PATH를 다시 읽음
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
if (-not (Get-Command dotnet -ErrorAction SilentlyContinue)) { throw '.NET 10 SDK(dotnet)를 찾지 못했어요. 먼저 설치해 주세요.' }

# 이전 빌드 정리 (data 폴더와 appsettings.json은 남김)
$savedSettings = $null
if (Test-Path $dist) {
    $settingsPath = Join-Path $dist 'appsettings.json'
    if (Test-Path $settingsPath) { $savedSettings = [IO.File]::ReadAllBytes($settingsPath) }
    Get-ChildItem $dist -Force | Where-Object { $_.Name -ne 'data' } | Remove-Item -Recurse -Force
}

dotnet publish (Join-Path $here 'MapoKiosk.Server.csproj') -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o $dist
if ($LASTEXITCODE -ne 0) { throw "빌드 실패 ($LASTEXITCODE)" }

if ($savedSettings) {
    $settingsPath = Join-Path $dist 'appsettings.json'
    [IO.File]::WriteAllBytes($settingsPath, $savedSettings)
    Write-Host '기존 dist\appsettings.json을 그대로 두었어요.'
    # 새 버전에서 생긴 설정(Kiosk:EngineerPassword)이 없으면 처음 값으로 더함 — 다른 값은 건드리지 않음
    try {
        $text = [Text.Encoding]::UTF8.GetString($savedSettings).TrimStart([char]0xFEFF)
        $json = $text | ConvertFrom-Json
        if ($json.Kiosk -and -not ($json.Kiosk.PSObject.Properties.Name -contains 'EngineerPassword')) {
            $json.Kiosk | Add-Member -NotePropertyName 'EngineerPassword' -NotePropertyValue 'change-me-engineer'
            [IO.File]::WriteAllText($settingsPath, ($json | ConvertTo-Json -Depth 10), (New-Object Text.UTF8Encoding($false)))
            Write-Host 'appsettings.json에 Kiosk:EngineerPassword(처음 값 change-me-engineer)를 더했어요. 엔지니어 포털에 처음 로그인하면 바로 바꾸게 돼요.'
        }
    } catch {
        Write-Host '주의: appsettings.json을 읽지 못해 Kiosk:EngineerPassword를 더하지 못했어요. 엔지니어 포털을 쓰려면 직접 넣어 주세요.'
    }
}

Write-Host ''
Write-Host "완료: $dist\MapoKiosk.Server.exe"
Write-Host 'dist 폴더 전체를 서버 PC로 복사하세요. (예: C:\MapoKiosk.Server)'
Write-Host '처음이라면 appsettings.json의 DeviceKey, AdminPassword, EngineerPassword를 먼저 바꾸세요.'
