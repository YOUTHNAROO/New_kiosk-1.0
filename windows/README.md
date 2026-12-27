# 시립마포청소년센터 키오스크 — 윈도우 앱

웹으로 만든 키오스크 화면(`../kiosk.html`, `../kit`, `../config`, `../assets`)을 **WebView2 + C#(.NET 10)** 윈도우 앱으로 감싼 프로그램입니다.
앱은 전체 화면 고정, 자동 복구, 주변기기 연결(프린터·카드 결제기·주차관제), 관리 서버 연동을 맡습니다.

```
키오스크 작업/
├─ kiosk.html            키오스크 실기기용 화면 (앱이 여는 페이지)
├─ index.html            기획·프로토타입·디자인 킷·API 문서 (앱에는 안 들어감)
├─ kit/ config/ assets/  화면 코드·설정·로고·배너
├─ CONTRACT.md           키오스크 ↔ 관리 서버 ↔ 직원 알림 앱 통신 규약
├─ server/               관리 서버 + 관리 웹
├─ staff/                직원 PC 알림 앱
└─ windows/              ← 이 폴더: 키오스크 윈도우 앱
   ├─ Program.cs         한 대에 하나만 실행, 오류 시 자동 재시작
   ├─ MainForm.cs        전체 화면 창 + WebView2, 다른 사이트·새 창·다운로드 차단
   ├─ KioskBridge.cs     화면(JS) ↔ 앱(C#) 명령 처리
   ├─ KioskConfig.cs     키오스크 설정 (관리자 화면·관리 웹에서 바꾸는 값)
   ├─ Devices.cs         프린터·카드 결제기·주차관제·직원 호출
   ├─ ServerClient.cs    관리 서버와 30초마다 주고받기 (설정·광고·명령·업데이트)
   ├─ RefundStore.cs     환불 신청 저장·전송
   ├─ appsettings.json   앱 동작 설정 (PC마다 거의 안 바꿈)
   ├─ build.ps1          배포 파일 만들기
   └─ pack-web.ps1       화면 업데이트 zip 만들기
```

## 1. 개발 PC에서 실행하기

```powershell
cd windows
dotnet run -- --dev
```

`--dev`는 세로 비율의 일반 창으로 열고 개발자 도구(F12)를 켭니다.

## 2. 배포 파일 만들기

```powershell
.\windows\build.ps1
```

`windows\dist` 폴더를 통째로 키오스크 PC에 복사하세요 (예: `C:\MapoKiosk`). 앱 업데이트를 받으려면 이 폴더에 키오스크 계정의 쓰기 권한이 있어야 하므로 `Program Files`보다 `C:\MapoKiosk`를 권장해요.

## 3. 키오스크 관리자 설정 · 엔지니어 설정

처음 화면 위쪽 **센터 로고를 3초 안에 5번** 누르면 확인 창이 떠요. 들어가는 방법에 따라 화면이 달라요.

| 들어가는 방법 | 열리는 화면 |
|---|---|
| 관리자 PIN 4자리 · 직원 QR | **관리자 설정** — 센터 직원이 운영 중에 쓰는 항목만 (5분 동안 손대지 않으면 닫힘) |
| 엔지니어 QR (고정) · 엔지니어 코드 직접 입력 | **엔지니어 설정** — 모든 항목 + 점검·업데이트·파일·로그·전원 (15분) |

- PIN을 5번 틀리면 1분, 엔지니어 QR을 5번 틀리면 1분 잠겨요. 엔지니어 인증은 앱에서 60분 동안 유지돼요(명령을 쓸 때마다 다시 60분).
- 엔지니어 입장이 필요하면 별도 발급한 비공개 코드의 SHA-256을 소문자 16진수로 변환해 EngineerQrHash에 넣습니다. 비워 두면 엔지니어 인증은 꺼집니다.
- 모든 글자 입력칸은 **화면 아래 글자판**(한글·ABC·123·기호, 줄바꿈)으로, 숫자칸은 **숫자 키패드**로 입력해요. 윈도우 터치 키보드는 쓰지 않아요.

**관리자 설정 (운영)**

| 메뉴 | 할 수 있는 일 |
|---|---|
| 기본 정보 | 설치 위치(처음 화면 로고 옆에 보임), 키오스크 이름 |
| 메뉴 켜기·끄기 | 메뉴 6개를 각각 켜고 끔. 끈 메뉴는 빠지고 남은 메뉴가 칸을 채움 |
| 카드 결제기 | 안내데스크 결제 허용 |
| 결제 내역 | 승인된 카드 결제와 **[결제 취소]** — 결제기 승인 취소 + 취소 영수증 + **회원관리 시스템에 취소 알림**(실패하면 [회원관리 시스템에 다시 알리기]) |
| 주차 등록 | 회원 무료 주차 시간(분), 입차 사진 보여 주기, 요금 안내 문구 |
| 이용 제한 | 콤마·활동실 막기(대상·시작·끝 또는 기한 없음·사유), 막아 둔 것 고치기·풀기, **사유 더하기·고치기·지우기** |
| 주차 수동 등록 | 차량 번호 뒤 4자리 → 입차 차량(사진) 고르기 → 무료 시간 → 바로 등록 |
| 직원 호출 | 사용 여부, 호출 문구 |
| 환불 신청 | 이 키오스크에서 접수한 환불 신청과 처리 상태 |
| 보안·정보 | 관리자 PIN 바꾸기, 앱·화면 버전, 화면 새로고침 |

콤마 회원가입(보호자 연락처)·콤마 설문·직원 QR·회원관리 시스템 연동은 **관리 웹**에서 설정해요(엔지니어 설정에도 있음).

**엔지니어 설정** — 위 운영 항목 전부 + 아래

| 묶음 | 메뉴 | 할 수 있는 일 |
|---|---|---|
| 엔지니어 도구 | 기기 점검 | 관리 서버·회원관리 시스템·활동단 회원 DB·카드 결제기·주차관제 **전체 점검**, 프린터 시험 출력, 직원 호출 시험, 카드·QR 읽기 시험, 입차 사진 시험 |
| | 키오스크 기능 테스트 | 터치 테스트(화면 전체 칸), 화면 색 테스트, 소리 테스트, 화면 정보(해상도·배율), 메뉴 바로 열어 보기, 글자판 시험 |
| | 업데이트 | 지금 앱·화면 버전, 관리 서버의 **모든 배포 버전 불러오기 → 골라 설치**(다시 설치·예전 버전으로 되돌리기), 기본 화면으로 되돌리기, 지금 서버와 맞추기 |
| | 엔지니어 파일 | 엔지니어 포털에 올린 파일 목록 → **내려받기**(sha256 확인)·열기·지우기, 파일 폴더 열기 (`%LOCALAPPDATA%\MapoKiosk\engineer-files`) |
| | 앱 동작 | appsettings.json: 전체 화면, 항상 위, 커서 숨기기, 절전 막기, 개발자 도구, 매일 새로고침 시각, 시작 페이지 → 저장하고 앱 다시 시작 |
| | 로그 | 날짜별 로그 파일 보기(끝 400줄), 경고·오류만, 로그 폴더 열기 |
| | 데이터 · 설정 | 서버로 아직 안 간 환불·방명록 수, 결제 기록 수, 지금 서버로 보내기, 설정 보기(비밀값 가림)·파일로 내보내기·**초기화**(ID·서버 주소·비밀값은 그대로), 화면 캐시 지우기 |
| | 시스템 · 전원 | PC·윈도우·.NET·WebView2·IP·MAC·화면·메모리·디스크 정보, 화면 새로고침, 앱 다시 시작·종료, **PC 다시 시작·끄기** |
| 연동·기기 | 관리 서버 · 회원 정보 연동 · 회원증 연동 · 활동단 회원 DB · 프린터(**[프린터 목록 새로고침]**) · 카드 결제기(NICE VCAT·부가세 또는 에이전트·VAN·TID) · 주차 연동(API) · 직원 호출 주소 · 키오스크 ID · 처음 화면/완료 화면 시간 | 각 [연결 확인] 버튼 |

- [확인]·[점검] 버튼들은 **저장하기 전에** 지금 입력한 값으로 시험해요.
- 기기 인증 키·관리자 PIN·주차·회원·활동단 API 키는 화면에 다시 보이지 않아요. 바꿀 때만 새 값을 입력하세요.
- 설정은 `%LOCALAPPDATA%\MapoKiosk\kiosk-settings.json`에 저장되고, 관리 웹에서도 같은 항목을 바꿀 수 있어요. 키오스크와 관리 웹 중 **나중에 저장한 쪽**이 적용됩니다. 키오스크 ID와 관리 서버 주소는 키오스크에서만 바꿔요.

**직원 QR** (관리 웹 '직원 QR'에서 만들거나 엔지니어 설정에서 리더로 등록) — 관리자 설정 들어가기, 주차 메뉴에서 차량 직접 등록(무료 시간 고름), 콤마·활동실 메뉴에서 이용 막기·풀기. QR 내용은 저장하지 않고 SHA-256 값만 저장해요. USB 리더가 한글 입력 상태로 글자를 보내면 QR이 깨지므로 키오스크 PC의 기본 입력을 영문으로 두세요.

## 4. appsettings.json (앱 동작)

| 항목 | 기본값 | 설명 |
|---|---|---|
| `AdminPin` | 빈 값 | **처음 실행할 때만** 쓰는 관리자 PIN(숫자 4자리). 설치 직후 관리자 화면 > 보안·정보에서 바꾸세요 |
| `Kiosk` | `true` | 테두리 없는 전체 화면, Alt+F4로 닫히지 않음 |
| `TopMost` | `true` | 다른 창보다 항상 위 |
| `HideCursor` | `false` | 터치 전용이면 `true` |
| `KeepScreenOn` | `true` | 앱이 켜져 있는 동안 화면 꺼짐·절전 막기 |
| `DailyReloadHour` | `4` | 매일 이 시각(0–23)에 처음 화면이면 새로 불러오기. `-1`이면 끔 |
| `WebRoot` | `null` | 화면 폴더를 다른 곳에 둘 때 경로 |
| `DevTools` | `false` | 개발자 도구 허용 (점검용) |
| `StartPage` | `kiosk.html` | web 폴더에서 처음 여는 페이지 |
| `EngineerQrHash` | 빈 값 | 엔지니어 설정에 들어가는 고정 QR. 바꾸려면 새 코드의 SHA-256(소문자 hex) |

`Kiosk`·`TopMost`·`HideCursor`·`KeepScreenOn`·`DevTools`·`DailyReloadHour`·`StartPage` 는 **엔지니어 설정 > 앱 동작**에서도 바꿀 수 있어요(저장하고 앱 다시 시작).

## 5. 관리 서버와 함께 쓰기

키오스크 appsettings.json에서 ServerUrl에 HTTPS 주소(같은 PC는 http://127.0.0.1:5300), DeviceKey에 관리 서버와 같은 24자 이상의 키를 설정하면 30초마다 다음을 주고받아요.

- **상태 보고**: 온라인 여부, 현재 화면, 앱·화면 버전, 프린터·결제기·주차 상태 → 관리 웹 대시보드
- **설정**: 관리 웹에서 바꾼 설정 받기
- **명령**: 화면 새로고침, 앱 다시 시작, 광고 바로 받기
- **광고**: 관리 웹에 올린 배너·영상을 이 PC에 내려받아 두고 보여 줌 (서버가 꺼져도 마지막 광고 유지)
- **환불 신청**: 이 PC에 먼저 저장 → 서버로 전송, 처리 상태 받아 오기
- **업데이트**: 화면(web) 업데이트는 내려받은 뒤 이용자가 처음 화면으로 돌아왔을 때 바뀌고, 앱 업데이트는 앱을 닫고 새 파일을 복사한 뒤 다시 켜요

화면 업데이트 zip은 `.\windows\pack-web.ps1`로 만들어 관리 웹 > 업데이트에 올립니다. 앱 업데이트는 `build.ps1`로 만든 `dist` 폴더 내용을 zip으로 묶어(`appsettings.json` 빼고) 올립니다.

## 6. 키오스크 PC 설정

1. **WebView2 런타임**: 윈도우 11에는 기본으로 들어 있어요. 윈도우 10이면 'WebView2 Runtime'을 설치하세요.
2. **화면**: 설정 → 시스템 → 디스플레이에서 방향 **세로**, 해상도 **1080×1920**, 배율 **100%**.
3. **전용 계정**: 관리자 권한이 없는 로컬 계정(예: `kiosk`)을 만들고 자동 로그인을 켭니다. Sysinternals Autologon을 쓰면 암호가 암호화되어 저장돼요.
4. **자동 실행**: `kiosk` 계정으로 로그인한 뒤 `Win+R` → `shell:startup` 폴더에 `MapoKiosk.exe` 바로가기를 넣습니다.
5. **절전 끄기** (관리자 PowerShell): `powercfg /change monitor-timeout-ac 0`, `powercfg /change standby-timeout-ac 0`
6. **잠금**: 윈도우 에디션에 따라 다릅니다.
   - **Enterprise / IoT Enterprise / Education**: Shell Launcher로 탐색기 대신 `MapoKiosk.exe`를 셸로 지정하는 방법이 가장 확실해요.
   - **Pro**: 할당된 액세스(Assigned Access)를 쓰거나 그룹 정책(`gpedit.msc`)으로 잠급니다 — 화면 가장자리 밀기 끄기(*Allow edge swipe* 사용 안 함), 작업 관리자 제거, 알림 끄기, Windows 업데이트 사용 시간 지정.
   - Win 키·Alt+Tab 같은 시스템 단축키는 앱이 막을 수 없어서 윈도우 설정으로 막아요.

## 7. 주변기기 연결 규격

업체 규격이 아래와 다르면 `Devices.cs`의 해당 클래스만 고치면 됩니다.

**기존 Gymus와 NICE VCAT**. `Import-Gymus.cmd`로 기존 키와 장치 설정을 가져옵니다. `nice-bridge`의 .NET Framework 4.8 x86 프로그램을 빌드해 앱 리소스에 포함합니다. `NiceDll.cs`가 이 프로그램과 로컬 파이프로 통신하며, `NicePlan.cs`가 부가세·면세·문화비 금액을 나눕니다. `niceVcat`은 HTTP 9188 연결이 설정된 이전 기기에서만 선택하세요. [전환과 검수 절차](../docs/Gymus-전환.md)를 참고하세요.

**카드 결제기 — 결제 에이전트** (`AgentPaymentTerminal`). VAN사가 PC에 설치해 주는 결제 프로그램이 로컬 HTTP로 받는다고 가정해요.

| 요청 | 본문 | 응답 |
|---|---|---|
| `POST {에이전트 주소}/approve` | `{ amount, item, terminalId, van }` | `{ approved, approvalNo, message }` (카드 투입·승인까지 최대 150초 기다림) |
| `POST {에이전트 주소}/cancel` | `{ approvalNo, amount, approvedAt, terminalId, van }` | `{ cancelled, message }` (결제 취소) |
| `GET {에이전트 주소}/health` | — | 200이면 정상 |

`van` 값: `KICC` · `NICE` · `KIS` · `KSNET` · `SMARTRO` · `KOCES` · `JTNET` · `DAOU`, 기타면 관리자 화면에 적은 이름.

**회원 정보 연동 — 회원관리 API · 활동단 회원 DB API** (`MemberApi`, 두 시스템 모두 같은 모양). 헤더 `X-Api-Key`. 없는 회원·회원증은 `404`(또는 `410`).

| 요청 | 본문 | 응답 |
|---|---|---|
| `GET {API 주소}/members?phone=01012345678` | — | 회원 JSON (아래) |
| `GET {API 주소}/cards/{카드 번호}` | — | 같은 모양. `cardType`: `group`(활동단 회원증) · `comma`(콤마 모바일패스) |
| `POST {API 주소}/members/{id}/verify-pin` | `{ pin, phone }` | `200 { ok: true }` · 틀리면 `401 { message }` (5번 틀림 잠금은 회원 시스템에서) |
| `POST {API 주소}/members` | `{ name, gender, age, birth, phone, guardianPhone, consent }` | `{ id }` — 콤마 키오스크 회원가입. 이미 있는 번호면 `409 { message }`. 만 나이가 `comma.maxAge`(기본 24)를 넘으면 앱이 보내지 않아요(회원 시스템도 `400 { message }`로 거절해도 그 문장을 보여 줘요) |
| `PUT {API 주소}/members/{id}/pin` | `{ pin }` | `200`/`204` — 간편비밀번호 6자리 만들기 (회원 시스템이 해시로 저장) |
| `POST {API 주소}/members/{id}/mobile-pass` | `{ phone }` | `{ sentTo }` — 콤마 모바일패스를 가입한 휴대폰으로 문자 발송 |
| `POST {API 주소}/payments/cancel` | `{ approvalNo, amount, approvedAt, cancelledAt, item, receiptNo, memberId, programId, kioskId }` | `200` — 키오스크에서 카드 결제를 취소했을 때 알림. 회원관리 시스템이 그 재수강 신청·결제 상태를 정리 |
| `GET {API 주소}/health` | — | 200이면 정상 |

회원 JSON: `{ id, name, gender, birth(YYYYMMDD), phone, grade, status, expiresAt, cardType, groups: [{ id, name, status }], vehicle, guestbookToday }`

- `birth`(없으면 `age`)로 만 나이를 계산해 `comma.maxAge`(기본 24)를 넘으면 콤마에 입장하지 못해요. 활동단 회원 DB도 콤마 입장을 막으려면 `birth`를 주세요(없으면 막지 않음).

- **회원증 확인은 윈도우 앱이 함**: `status`가 `active`가 아니거나 `expiresAt`(또는 `validUntil`)이 지났으면, 이유를 화면에 보이지 않고 "사용할 수 없는 회원증이에요. 1층 안내데스크에 문의해 주세요."만 보여 줘요. 로그에도 개인정보는 남기지 않아요.
- 활동단 회원증은 **활동단 회원 DB**를 먼저 찾고(`groupDb.mode = api`), 없으면 회원관리 API에서 찾아요. `groups` 중 `status`가 `active`인 소속만 쓰고, 활성 소속이 하나도 없으면 같은 안내를 보여 줘요. 소속이 2곳 이상이면 키오스크가 소속을 고르게 해요. (`group` 하나만 주면 `groups` 하나로 바꿔요.)
- `vehicle`(예: `12가 3456`)이 있으면 주차 메뉴에서 회원증만 대도 그 차량의 입차 기록을 찾아 바로 등록해요.
- 화면에 보내지 않는 값: `pin`, `pinHash`, `guardianPhone` (보호자 연락처는 '내 정보 확인' 화면에 나오지 않음).

**회원증 리더**: 키보드 입력식 USB 리더는 그대로 꽂으면 돼요 (카드 번호를 빠르게 입력하고 Enter를 치는 방식, 6자리 이상). SDK가 필요한 리더는 업체 SDK로 카드를 읽은 뒤 화면에 `card.read` 알림(`{ cardId }`)을 보내도록 `KioskBridge.PushEvent`를 부르면 됩니다.

**모바일카드 발급**은 회원관리 API와 실제 문자 발송 시스템을 연결해야 합니다. 회원관리 API는 X-Api-Key를 확인하고 발급 대상과 인증 정보를 서버에서 대조합니다.

| POST | 요청 필드 | 필요한 응답 |
|---|---|---|
| /auth/send-code | phone, memberId | ok, requestId, expiresIn |
| /auth/verify-code | requestId, code | ok, verificationToken |
| /mobile-cards | memberId, channel, verificationToken | ok와 QR 방식의 경우 HTTPS url, validMin |

활동실 목록, 시간표와 예약은 groupDb.apiUrl을 기준으로 GET /rooms, GET /rooms/{id}/availability?date=YYYY-MM-DD, POST /reservations로 요청합니다. 응답 필드는 kit/kiosk-runtime.js를 참고합니다. 실제 연동사의 URL과 인증 방식, 응답 검증이 필요합니다.

**주차관제 API** (`ApiParking`). 헤더 `X-Api-Key`.

| 요청 | 본문 | 응답 |
|---|---|---|
| `GET {API 주소}/vehicles?last4=1234` | — | `[ { id, plate, inAt, desc, imageUrl } ]` — 입차 사진은 `imageUrl`(주소) 또는 `image`(base64·data URL) |
| `POST {API 주소}/discounts` | `{ vehicleId, plate, minutes, purpose: "member" }` | `{ until }` (무료 종료 시각 "HH:mm") |

- 무료 시간(`minutes`)은 화면이 보낸 값이 아니라 키오스크 설정 `parking.memberMinutes`를 써요.
- **입차 사진**: `imageUrl`이면 앱이 받아서 화면에 넘겨요(6초·3MB까지, `image/*`만). 주소가 주차관제 API와 같은 서버일 때만 `X-Api-Key`를 붙여요. 사진을 못 받아도 차량 목록은 그대로 보여 줘요. 관리자 화면 '입차 사진 보여 주기'를 끄면 받지 않아요.
| `GET {API 주소}/health` | — | 200이면 정상 |

**영수증 프린터** (`ReceiptPrinter`): 윈도우 프린터 드라이버로 출력해요. 영수증 프린터 업체의 윈도우 드라이버를 먼저 설치하고, 관리자 화면에서 프린터를 고르세요. 출력한 내용은 `%LOCALAPPDATA%\MapoKiosk\receipts`에도 남아요.

**직원 호출** (`StaffCaller`): `POST {관리 서버}/api/kiosk/staff-calls` (CONTRACT.md 3장). 관리 서버가 직원 알림 앱(`../staff`)이 켜진 모든 PC에 알림을 띄워요.

### 7-3. 서울시 청소년시설 통합플랫폼 (`member.mode = "platform"`)

기존 짐어스 키오스크(`기존프로그램/Gymus`)가 쓰던 DB와 같은 곳이에요. 설정은 엔지니어 설정 > 회원 정보 연동(관리 웹: 회원관리 시스템 연동)에서 해요. 구현: `YouthPlatform.cs`.

| 화면 | 앱이 부르는 순서 (모두 `{url}{basePath}/api/kiosk_golf.pc/`) |
|---|---|
| 로그인 | `POST login/p` `{ api_key, user_mac, user_ip }` → `ResultData[0].Token` (이후 `Authorization: Bearer` — 로그에 없어 업체 확인 필요) |
| 회원 확인 | 카드 `membercard_info` → `member_info` · 휴대폰 `member_search_phone`(콤마는 `freespace_member_search_phone`, 여러 명이면 이름 고르기) → `member_info` · 회원번호 `member_info` |
| 재수강 | `repayment_member_valid_list` → (개월 수) `repayment_recalc` → 기간·휴관·서버 시각 재확인 → `trs_no`(T) → `Insert_Save_Data_Multi` → 카드 승인 → `trs_no`(CARD·PA) → `approval_insert` → `Update_Save_Data`(강좌마다) → `CF_Receipt_Print`(영수증). 결제가 안 되면 `jjim_cancel`·`kiosk_member_cancel` |
| 환불 신청 | `Member_Current_List` · `Refund_Reason_List` · `common_code_list?as_common_code=H26`(은행) → `refund_request_save_data` |
| 자유공간 입장 | `freespace_get_product` → `trs_no` → `wf_day_save_insert_new_v2`(0원) → `Update_Save_Data`(U1) → `wf_freespace_enter_insert` → `Enter_No` |
| 처음 화면 | 공지 `search_notice`는 30초마다 확인합니다. `repayment_term`·`center_holiday_check`·`date_time`은 3분마다 또는 날짜 변경 시 갱신하고 결제 직전에 다시 확인합니다. `system_setting`은 연결 후 조회합니다. |

- **플랫폼에 저장**(`write`)을 끄면 읽기만 해요(회원·강좌·금액·공지). 재수강은 안내데스크로 연결해요. 저장 요청의 형식(폼 전송, 상수 `D1`·`U1`·`001` 등)은 기존 실행 파일과 로그에서 확인한 것이라, **운영 DB에 켜기 전에 업체(짐어스)와 확인**해 주세요. `postJson: true`로 바꾸면 폼 대신 JSON으로 보내요.
- 엔지니어 설정의 **회원 시스템 연결 확인**은 로그인과 읽기(`center/name`·`system_setting`)만 해요.
- 금액은 화면이 보낸 값을 쓰지 않고 결제 직전에 `repayment_recalc`로 다시 계산한 금액으로 결제해요.
- 승인 후 거래 일련번호 발급이나 등록 확정에 실패하면 저장 미확인으로 표시합니다. 다시 결제하기 전에 거래번호로 승인과 등록 상태를 확인하세요. [1.5.8 연동 및 검수](../docs/통합플랫폼-연동.md)
- 플랫폼이 `member_info` 응답에 SQL 문을 함께 보내는데, 앱은 그 값을 버려요. 주소는 `http`(암호화 안 됨)라 센터 내부망에서만 쓰는 것을 권해요.

### 7-4. 시리얼(COM) 기기 — 기존 키오스크와 같은 연결

- 회원증 리더: 엔지니어 설정 > 회원증 연동 > 리더 종류 **시리얼(COM) 리더** · 포트(기존 COM2) · 9600bps. 읽은 값은 화면에 `card.read`로 넘어가요(줄바꿈까지, 줄바꿈이 없으면 0.15초 쉬면 끝).
- 영수증 프린터: 프린터 > 연결 **시리얼(COM) 포트** · 포트(기존 COM1) · 115200bps. ESC/POS(CP949)로 바로 출력하고 `feedLines`줄 올린 뒤 잘라요.
- 기존 프로그램(G_Tray·G_KioskBrowser)이 켜져 있으면 COM 포트를 쓰고 있어 열리지 않아요. 기존 프로그램을 끄고 시작프로그램(`키오스크부팅.bat`)에서 빼 주세요.
- 결제 에이전트 `POST /approve`에 `installment`(할부 개월, 0 = 일시불)를 더 보내요. 통합플랫폼 승인 기록에 쓰도록 응답에 `cardNo`(가린 번호)·`cardName`·`acquirer`·`purchaseCode`·`terminalId`·`responseCode`·`approvalDate`·`approvalTime`을 주면 그대로 저장해요.

### 7-5. 영수증 · 결제 내역

- 영수증은 기존 짐어스 키오스크 영수증과 같은 내용을 같은 순서로 찍어요(`Receipt.cs`, 80mm 42칸 · 58mm 32칸 고정폭): 상호 · 영수증 종류 → 사업자번호 · 대표자 · 주소 · 전화 → 회원(이름 가림) · 회원번호 · 거래번호 → 품목 · 개월(수량) · 금액 → 할인 · 합계 · 과세 공급가 · 부가세 · 면세 → **[신용카드 매출전표]** 카드종류 · 카드번호(앞 6 · 뒤 4자리만) · 할부 · 승인번호 · 승인일시 · 승인금액 · 단말기 → "상기 금액을 정히 영수합니다." · 발행 시각 · 키오스크 · 아래 문구.
- 통합플랫폼 결제는 플랫폼의 사업장 정보(`company_info`)와 영수증 내용(`CF_Receipt_Print`)으로, 그 밖에는 설정 `printer.business`와 화면 금액으로 찍어요. 기본값은 센터 사업장 정보(시립마포청소년센터 · 105-82-16725 · 대표 하중래 · 서울 마포구 월드컵로 212 · 02-3153-5900)예요.
- **로고**(설정 `printer.logo`, 기본 켬): 영수증 맨 위에 센터 로고를 찍고, 큰 센터 이름 줄 대신 사업장 정보에 `상호` 줄을 넣어요(`ReceiptLogo.cs`). 감열 프린터는 검은색만 찍으므로 흑백으로 바꿔요. 글자는 또렷하게, 색 부분은 점 무늬(회색)로 나와요. 그림은 데이터 폴더(`%LOCALAPPDATA%\MapoKiosk`)의 `receipt-logo.png`가 있으면 그것, 없으면 화면 파일의 `assets\mapo-logo.png`예요. 크기는 인쇄 폭의 70%(높이 160점까지)이고, 시리얼 프린터에는 ESC/POS 그림 명령(`GS v 0`)으로 보내요.
- 엔지니어 설정 > 프린터 > **영수증 미리보기**: 종이 없이 지금 입력한 설정(용지 폭·사업장 정보·문구)으로 예시 영수증을 그려 줘요. `device.receiptPreview` 명령.
- 관리자 화면 > 결제 내역: 결제마다 **영수증 다시 출력**(재발행 표시) · **결제 취소**(같은 내용의 **[신용카드 취소전표]** 출력). 통합플랫폼 결제를 취소하면 카드 결제만 취소되고, "짐어스 관리 프로그램에서 거래번호 …를 취소해 주세요"가 남아요.
- 결제·취소 기록은 관리 서버로 보내져 관리 웹 **결제 현황**에 보여요(`POST /api/kiosk/payments`).
- 화면에서 영수증을 찍을 때는 `device.printReceipt { receipt: { title, receiptNo, member, items: [{ name, detail, qty, amount }], discount, total, supply, vat, taxFree, card: { name, no, installment, approvalNo, approvedAt, terminalId, amount }, cancel } }` (예전 `lines` 방식도 돼요).

## 8. 로그

`%LOCALAPPDATA%\MapoKiosk\logs\날짜.log` (30일 보관): 시작·종료, 설정 변경, 처리 완료, 오류, 시간 초과, 직원 호출, 서버 연결, 업데이트.

## 9. 글꼴

외부 웹폰트를 호출하지 않습니다. 설치 PC의 Noto Sans KR 또는 맑은 고딕을 사용합니다.

## 지역화폐와 문화비 전용 단말기

[등록 및 연동 규약](../docs/지역화폐.md)을 참고하세요. 제로페이는 NICE 원본 DLL의 리더기·서명패드 또는 외부 프로그램을 선택할 수 있습니다. 원본 DLL 방식은 32비트 프로그램이 결제 코드를 직접 읽어 구매와 전액 환불에 사용합니다. 서울Pay+ 전용 프로그램과 두 서비스의 짐어스 상품권 수납 연동은 별도로 준비합니다. [지원 범위와 검수 조건](../docs/NICE-연동확인.md)을 확인하세요.

## NICE 서명

전체 화면 모드에서 NICE 화면 서명을 기본으로 설정합니다. 현장 관리자와 운영자 콘솔의 **카드 결제기 → 서명 방식**에서 서명패드로 변경할 수 있습니다. [설치 조건과 점검 절차](../docs/화면서명.md)를 확인하세요. 배경과 버튼은 앱에 내장됩니다. 디자인을 변경할 때는 Playwright와 Chromium이 설치된 환경에서 `python 개발도구/signature.py`로 리소스와 콘솔 미리보기를 함께 갱신한 뒤 앱과 서버를 빌드합니다.
