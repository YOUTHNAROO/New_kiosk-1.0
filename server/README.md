# 키오스크 관리 서버 (MapoKiosk.Server)

시립마포청소년센터 로비 키오스크를 한곳에서 관리하는 프로그램이에요. 센터 안 PC 한 대(예: 사무실 PC)에서 켜 두면 아래 일을 해요.

- 키오스크 앱이 30초마다 상태를 알려 와요. 관리 웹에서 온라인 여부, 지금 화면, 장치 상태를 볼 수 있어요.
- 관리 웹에서 키오스크 설정을 바꾸고, 화면 새로고침·앱 재시작 같은 명령을 보내요.
- 키오스크 위쪽 광고(1080×490)를 올리고 순서와 게시 기간을 정해요.
- 키오스크 화면(web)과 앱(app)의 새 버전을 올리고 배포해요.
- 키오스크에서 들어온 환불 신청을 처리하고, 직원 호출을 실시간으로 받아요.
- 키오스크에서 남긴 콤마 방명록을 모으고, 구글 스프레드시트로 자동으로 보내요.

키오스크 앱(`windows\`), 직원 알림 앱(`staff\`)과 주고받는 규약은 [`../CONTRACT.md`](../CONTRACT.md)에 있어요.

## 실행 방법

### 개발할 때

.NET 10 SDK가 있어야 해요.

```powershell
cd server
dotnet run
```

브라우저에서 <http://localhost:5300> 을 열어요. 개발 중에는 데이터가 `server\bin\Debug\net10.0\data` 에 쌓여요.

### 센터에 설치할 때

1. 개발 PC에서 빌드해요.
   ```powershell
   .\server\build.ps1
   ```
   `server\dist` 폴더에 `MapoKiosk.Server.exe`, `wwwroot\`, `seed\`, `appsettings.json` 이 생겨요. 서버 PC에 .NET을 따로 깔지 않아도 돼요.
2. `dist` 폴더를 통째로 서버 PC에 복사해요. (예: `C:\MapoKiosk.Server`)
3. `appsettings.json` 의 `DeviceKey` 와 `AdminPassword` 를 바꿔요. (아래 설명 참고)
4. `MapoKiosk.Server.exe` 를 실행해요.

> 이미 쓰던 `dist` 에 다시 빌드해도 `data` 폴더와 `appsettings.json` 은 그대로 남아요.

## 처음 로그인과 비밀번호 변경

1. 브라우저에서 `http://127.0.0.1:5300` 을 열어요.
2. `appsettings.json` 의 `AdminPassword` (최초 12자 이상)로 로그인해요.
3. 바로 새 비밀번호를 정하는 화면이 나와요. 8자 이상으로 정해 주세요. 바꾸기 전에는 다른 메뉴를 쓸 수 없어요.
4. 새 비밀번호는 `data\auth.json` 에 해시(PBKDF2)로만 저장돼요. 이때부터 `AdminPassword` 는 쓰이지 않아요.

로그인은 12시간 동안 쓰지 않으면 풀려요. 비밀번호를 5번 틀리면 1분 동안 잠겨요.

**비밀번호를 잊었을 때:** 서버를 끄고 `data\auth.json` 을 지운 뒤 다시 켜면 `AdminPassword` 로 로그인할 수 있어요. 그다음 다시 새 비밀번호를 정해요.

## DeviceKey 바꾸기

키오스크 앱과 직원 알림 앱은 `X-Device-Key` 헤더로 이 서버에 연결해요. 24자 이상으로 정해 주세요.

1. 긴 무작위 값을 만들어요. 예:
   ```powershell
   -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
   ```
2. 서버 `appsettings.json` 의 `Kiosk:DeviceKey` 에 넣고 서버를 다시 시작해요.
3. **모든 키오스크 앱과 직원 알림 앱에도 같은 값을 넣어요.** 값이 다르면 연결되지 않아요.

`appsettings.json` 의 다른 값:

| 이름 | 뜻 |
|---|---|
| `Urls` | 서버 주소. 기본 `http://127.0.0.1:5300` (서버 PC에서 접속) |
| `Kiosk:DataFolder` | 데이터 폴더. 상대 경로면 exe 폴더 기준. 기본 `data` |
| `Kiosk:MaxUploadMB` | 한 번에 올릴 수 있는 파일 크기(MB). 기본 300 |

## 다른 PC 연결

기본 바인딩은 서버 PC의 루프백입니다. 다른 PC에서는 센터가 관리하는 인증서가 적용된 HTTPS 주소를 사용합니다. 역방향 프록시를 사용할 경우 장시간 유지되는 SSE 연결과 업데이트 업로드 용량을 확인합니다. 관리망에서 필요한 접속만 허용합니다.

## 윈도우를 켤 때 자동 실행 (작업 스케줄러)

관리자 권한 PowerShell에서 (경로는 실제 설치 폴더로 바꾸세요):

```powershell
$exe = 'C:\MapoKiosk.Server\MapoKiosk.Server.exe'
$action  = New-ScheduledTaskAction -Execute $exe -WorkingDirectory (Split-Path $exe)
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName 'MapoKiosk Server' -Action $action -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest
```

- 로그인하지 않아도 PC가 켜지면 서버가 시작돼요. 창은 보이지 않아요.
- 바로 시작해 보기: `Start-ScheduledTask -TaskName 'MapoKiosk Server'`
- 멈추기: `Stop-ScheduledTask -TaskName 'MapoKiosk Server'`
- 업데이트할 때는 먼저 멈춘 뒤 파일을 바꾸고 다시 시작해요.

## 재수강 기간과 메뉴 관리

**키오스크 → 설정 편집**에서 업무별 메뉴와 재수강 표시 기간을 관리합니다. 재수강은 통합플랫폼에서 받은 기간에만 표시됩니다. **이 기기에서 표시 기간 더 좁히기**를 켜면 해당 기기만 두 기간이 겹치는 날로 제한합니다. 기본값은 꺼짐입니다. [플랫폼 연결 및 오류 처리](../docs/통합플랫폼-연동.md)를 참고하세요.

## 콤마 방명록과 구글 스프레드시트

키오스크의 "콤마 · 활동실" 메뉴에서 남긴 방명록은 관리 서버에 저장되고, 관리 웹 **콤마 방명록** 메뉴에서 기간별로 보고 CSV로 내려받을 수 있어요. CSV는 엑셀에서 한글이 깨지지 않게 UTF-8(BOM)로 만들어요.

- 콤마 입장 설문은 **키오스크 > 설정 편집 > 콤마 설문**에서 키오스크마다 바꿔요(10문항까지, 하나 고르기·여러 개 고르기·직접 쓰기). "다른 키오스크에도 같은 설문 적용"으로 모든 키오스크를 같게 맞출 수 있어요. 문항 id는 답을 모으는 열쇠라서 한 번 정하면 바꾸지 않는 게 좋아요.
- **카드 결제기**에서는 원본 32비트 DLL 방식이나 HTTP 방식을 선택합니다. COM 포트는 대조용입니다. 부가세와 문화비 분리 정책을 기기별로 설정할 수 있습니다. 실제 DLL 위치와 플랫폼 키는 [Gymus 전환](../docs/Gymus-전환.md) 절차로 현장에서 지정하세요.
- **회원관리 시스템 연동**에서 **통합플랫폼 (기존 키오스크와 같은 DB)**을 고르면 서울시 청소년시설 통합플랫폼(기존 짐어스 키오스크의 DB)에 연결해요. 주소·API 경로·센터 ID(마포 116)·API 키(새 값만)·**통합플랫폼에 저장** 스위치·자유공간 상품 코드를 넣어요. 저장 스위치를 끄면 키오스크는 읽기만 하고 카드 결제를 숨겨요. 연결 확인은 키오스크 엔지니어 설정에서 해요.
- **영수증 프린터**는 연결을 윈도우 프린터 또는 **시리얼(COM) 포트**(기존 키오스크: COM1 · 115200)로, **회원증 연동**의 리더 입력 방식은 **시리얼(COM) 리더**(기존: COM2 · 9600)로도 고를 수 있어요.
- **환불 신청**은 기존 키오스크처럼 계좌 환불이에요. 목록에 사유와 환불 계좌(은행 · 뒤 4자리 · 예금주)가 보이고, 통합플랫폼에 저장되지 않은 건만 처리 창에 계좌번호 전체가 보여요.
- 콤마를 만 몇 세까지 이용할지(기본 만 24세, 9–29)와 만 몇 세 미만 신규 가입자에게 보호자 연락처를 받을지도 같은 화면의 **콤마 이용 나이 · 보호자 연락처**에서 정해요. 상한을 넘으면 새로 가입할 수 없고, 기존 회원도 콤마에 들어갈 수 없어요(1층 안내데스크로 안내, 활동실 대여는 그대로). 보호자 연락처는 관리 웹과 CSV에만 보여요.
- 동의서의 보유기간(1년)에 맞춰, 서버의 방명록은 1년이 지나면 자동으로 지워져요(서버를 켤 때와 하루에 한 번). 시트에 옮겨진 줄은 기관이 직접 정리해요.
- 서버 로그에는 이름·연락처를 남기지 않아요.

### 구글 스프레드시트로 자동 보내기 설정

[콤마 통합 방명록](../docs/콤마-통합방명록.md)의 Apps Script v3 전송을 사용합니다. 기존 응답 파일에서 폼과 키오스크 신청을 통합합니다. 관리 웹에서 토큰을 설정한 후 행을 추가하지 않는 연결 확인을 실행합니다. 보호자 정보와 회원번호는 보내지 않습니다.

### 카드 취소 후 수강 취소

[수강 취소 연동 서버](../docs/수강취소-서버.md)는 기본 꺼짐입니다. 관리 API 권한과 기기별 키를 별도로 등록하고 시험 환경에서 대조합니다.

## 엔지니어 포털 (`/engineer`)

설치·유지보수 업체용 화면이에요. `http://127.0.0.1:5300/engineer` 로 열어요. **관리 웹과 따로 로그인**하고, 관리 웹 로그인으로는 들어갈 수 없어요(반대도 마찬가지).

- 처음 비밀번호는 `appsettings.json` 의 `Kiosk:EngineerPassword` (최초 12자 이상). 처음 로그인하면 바로 새 비밀번호(8자 이상)로 바꾸게 되고, 새 비밀번호는 `data\engineer-auth.json` 에 PBKDF2 해시로만 저장돼요. 관리 웹 비밀번호와 같은 방식이에요.
- `EngineerPassword` 를 비워 두면(그리고 `engineer-auth.json` 이 없으면) 엔지니어 포털에 로그인할 수 없어요. 서버를 켤 때 경고가 나와요.
- 비밀번호를 잊었을 때: 서버를 끄고 `data\engineer-auth.json` 을 지운 뒤 다시 켜면 `EngineerPassword` 로 로그인할 수 있어요.
- `build.ps1` 은 이미 있는 `dist\appsettings.json` 을 그대로 두는데, `EngineerPassword` 가 없으면 처음 값으로 더해 줘요.

| 화면 | 하는 일 |
|---|---|
| 파일 | 드라이버·설치 파일·펌웨어·설정·문서를 올려요(하나에 1GB까지). 이름·분류·메모·대상 키오스크를 정하고 고치거나 지워요. 키오스크 엔지니어 설정에서 내려받아요. |
| 배포 버전 | 관리 웹의 업데이트와 같은 목록: zip 올리기, 배포, 키오스크별 적용 상태 |
| 키오스크 상태 | 키오스크별 앱·화면 버전, 마지막 연결, 기기 상태 (읽기만) |
| 로그 | 키오스크 로그 가져오기(요청하면 다음 접속 때 올라옴, 7일 보관) · 서버 로그 보기 |

파일은 `data\engineer-files\` 에 `f-번호.dat` 로 저장하고(원래 이름은 목록에 보관), 올리는 동안 메모리에 통째로 올리지 않고 바로 디스크에 쓰면서 SHA-256을 계산해요.

## 로그

- **서버 로그**: 중요한 일(시작, 로그인 실패, 시트 전송 오류, 배포, 키오스크 연결 끊김·기기 오류 등)을 `data\logs\yyyy-MM-dd.log` 에 남기고 30일 보관해요. 비밀번호·인증 키·방명록 개인정보·파일 내용은 남기지 않아요. 엔지니어 포털 '로그 > 서버 로그'에서 봐요.
- **키오스크 로그**: 엔지니어 포털에서 '로그 가져오기'를 누르면 키오스크가 다음 접속 때(30초 안) 최근 로그 3개를 올려요. 키오스크·파일 이름별로 마지막 것만, 파일마다 2MB까지, 7일 보관해요(`data\kiosk-logs\`).

## 데이터 백업

모든 데이터는 exe 옆 `data` 폴더에 있어요. 이 폴더를 통째로 복사하면 백업돼요.

| 파일·폴더 | 내용 |
|---|---|
| `kiosks.json` | 키오스크 목록, 서버에 저장한 설정, 보내기 전 명령 |
| `ads.json`, `media\` | 광고 목록과 광고 파일 |
| `refunds.json` | 환불 신청 |
| `payments.json` | 결제 현황 (키오스크 카드 결제·취소 기록, 1년 보관) |
| `guestbook.json` | 콤마 방명록 (개인정보, 1년 보관) |
| `integrations.json` | 구글 스프레드시트 연결 설정 (보안 토큰 포함 — 백업도 안전한 곳에) |
| `staffcalls.json` | 직원 호출 (최근 1000건) |
| `releases.json`, `releases\` | 올린 버전과 zip 파일 |
| `auth.json` | 관리 웹 비밀번호 해시 |
| `engineer-auth.json` | 엔지니어 포털 비밀번호 해시 |
| `engineer-files.json`, `engineer-files\` | 엔지니어 포털에 올린 파일 |
| `kiosk-logs.json`, `kiosk-logs\` | 키오스크가 올린 로그 (7일) |
| `logs\` | 서버 로그 (30일) |
| `keys\` | 로그인 쿠키 암호화 키 (이 PC에서만 풀 수 있어요) |

서버가 켜져 있어도 복사할 수 있어요. 파일은 늘 임시 파일에 먼저 쓴 뒤 바꿔치기해서 중간에 꺼져도 깨지지 않아요. 되살릴 때는 서버를 끄고 `data` 폴더를 덮어쓴 뒤 다시 켜요. 다른 PC로 옮기면 `keys\` 는 쓸 수 없어서 한 번 다시 로그인하면 돼요.

처음 실행할 때 `ads.json` 이 없으면 `seed\` 의 기본 광고 3개를 넣어요.

## 관리 웹 메뉴

| 메뉴 | 하는 일 |
|---|---|
| 키오스크 | 상태 카드, 명령(화면 새로고침·앱 재시작·광고 바로 받기), 설정 편집, 목록에서 삭제 |
| 광고 | 미리보기, 순서 바꾸기, 켜기·끄기, 편집, 올리기(1080×490 권장), 삭제 |
| 배치도 관리 | 공통 출구 위치와 방향 동기화, 기기별 설치 지점 및 복도 경유점 편집, 현장 확인 후 이동 경로 공개 |
| 온라인 업데이트 | 화면(web)·앱(app) zip 올리기, 배포, 키오스크별 적용 상태 |
| 결제 현황 | 기간별 키오스크 카드 결제·취소 목록, 결제·취소 합계, 통합플랫폼에서 따로 취소해야 하는 건 거르기 |
| 환불 신청 | 목록, 상태로 거르기, 상태·메모 바꾸기 |
| 콤마 방명록 | 기간별 목록(실시간), CSV 내려받기, 구글 스프레드시트 전송 상태·지금 보내기·연결 설정 |
| 직원 호출 | 실시간 목록, 확인 처리, 소리·브라우저 알림 |
| 설정 | 서버 주소, DeviceKey 안내, 비밀번호 변경, 데이터 폴더 |

- 화면(web) zip은 `windows\pack-web.ps1` 로 만들어요. zip 맨 위에 `kiosk.html` 이 있어야 해요.
- 앱(app) zip은 맨 위에 `MapoKiosk.exe` 가 있어야 하고 `appsettings.json` 은 넣지 않아요.

## API 요약

규약 전체는 [`../CONTRACT.md`](../CONTRACT.md)에 있어요. 이 서버가 구현한 경로:

| 누가 | 경로 |
|---|---|
| 키오스크 (`X-Device-Key`) | `POST /api/kiosk/heartbeat`, `GET /api/kiosk/ads`, `POST /api/kiosk/staff-calls`, `POST·GET /api/kiosk/refunds`, `POST /api/kiosk/guestbook`, `GET /api/kiosk/releases`, `GET /api/kiosk/releases/{id}/download`, `GET /api/kiosk/engineer-files`, `GET /api/kiosk/engineer-files/{id}/download`, `POST /api/kiosk/logs` |
| 엔지니어 포털 (엔지니어 쿠키) | `/api/engineer/login·logout·me·password`, `/api/engineer/files…`, `/api/engineer/releases…`, `/api/engineer/kiosks`, `/api/engineer/kiosks/{id}/logs…`, `/api/engineer/server-logs…` |
| 직원 알림 앱 (`X-Device-Key`) | `GET /api/events?role=staff` (SSE), `POST /api/staff-calls/{id}/ack` |
| 관리 웹 (쿠키) | `/api/auth/*`, `/api/kiosks…`, `/api/ads…`, `/api/refunds…`, `/api/staff-calls`, `/api/releases…`, `GET /api/guestbook`, `GET /api/guestbook.csv`, `/api/integrations/google-sheets…`, `GET /api/events` |
| 누구나 | `/media/*` (광고 파일), `/google-sheets/Code.gs` (Apps Script 코드, 비밀값 없음) |

규약에 없는 것으로 관리 웹용 `GET /api/server-info`, `POST /api/kiosks/{id}/staff-qr`(직원 QR 만들기), `POST /api/kiosks/{id}/test-connection`(회원관리 시스템·활동단 회원 DB 연결 확인), 엔지니어 포털용 `POST /api/engineer/password` 가 더 있어요.

## 문제 해결

- **"포트를 다른 프로그램이 쓰고 있어요"**: 관리 서버가 이미 켜져 있는지 작업 관리자에서 확인해요.
- **키오스크가 목록에 안 나와요**: 키오스크의 서버 주소와 DeviceKey, HTTPS 접속 경로을 확인해요. 서버 창에 "기기 인증 키가 없거나 맞지 않아요"가 보이면 DeviceKey가 다른 거예요.
- **데이터 파일이 깨졌어요**: 서버가 `파일이름.broken-날짜` 로 남겨 두고 빈 목록으로 시작해요. 백업에서 되살려 주세요.
