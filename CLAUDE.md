# 시립마포청소년센터 세로형 터치 키오스크 — Claude 작업 안내

Claude Code가 이 폴더를 열 때마다 읽는 안내예요. 사람용 이어받기 안내는 `이어서-작업하기.md`에 있어요.

## 대화

- 답은 한국어, 쉬운 말로 해요. 사용자는 센터 담당자예요.
- 화면에 보이는 글도 쉬운 존댓말("~해 주세요", "~예요")로 써요. 화면 문구의 말투는 지금 있는 글을 따라요.

## 폴더

| 폴더·파일 | 내용 |
|---|---|
| `kiosk.html`, `kit/`, `config/`, `assets/` | 키오스크 화면 (웹). `kit/`는 화면 엔진(KioskKit)·부품·관리자 화면, `config/youth-center.js`는 메뉴·단계 정의, `config/mock-adapter.js`는 시연용 가짜 데이터 |
| `index.html`, `docs/` | 기획·프로토타입·디자인 킷·API 문서 페이지 (시연 페이지로도 올림) |
| `windows/` | 키오스크 윈도우 앱 (C# .NET 10 + WebView2). 기기 연결·영수증·결제·통합플랫폼·관리 서버 연동 |
| `server/` | 관리 서버 + 관리 웹 (ASP.NET, 포트 5300), `server/google-sheets/Code.gs` |
| `staff/` | 직원 PC 알림 앱 (트레이) |
| `CONTRACT.md` | 키오스크 ↔ 관리 서버 ↔ 직원 앱 통신 규약·설정 JSON |
| `기존-키오스크-비교.md` | 기존 짐어스 키오스크 분석·반영·차이 보고서 |
| `예약시스템-연동-요청.md` | 예약 시스템(space.youthnaroo.or.kr) 업체에 보낼 연동 요청서 |
| `엔지니어/` | 엔지니어 QR (평문 코드는 여기에만 있어요) |
| `개발도구/` | 시험 도구: 앱 다시 빌드·실행, 화면 JS 실행, 화면 점검 스크립트, 가짜 서버 |
| `기존프로그램/` | 기존 짐어스 프로그램 사본 (전달 zip에는 빠져 있어요. 아래 '지켜야 할 것' 참고) |

자세한 설명: `windows/README.md`, `server/README.md`, `staff/README.md`, `CONTRACT.md`.

## 실행 · 빌드 · 확인

필요한 것: .NET 10 SDK, WebView2 런타임(윈도우 11에는 기본), Node 22 이상, Python 3.

- 두 번 눌러 켜기 (사용자용): `키오스크 실행.cmd` → `windows\start-dev.ps1` (빌드 후 --dev 창), `관리 서버 실행.cmd` → `server\start.ps1` (dotnet run + 관리 웹 열기). .cmd 내용은 영문만 쓰고, .ps1은 UTF-8 BOM으로 저장해요 (윈도우 PowerShell 5.1이 BOM 없는 한글을 깨뜨려요). 서버 준비 확인은 localhost 대신 127.0.0.1로 해요 (localhost는 2초쯤 걸려요).

- 화면만 보기: 프로젝트 폴더에서 `python -m http.server 5174 --bind 127.0.0.1` → <http://127.0.0.1:5174/index.html> (프로토타입) 또는 `kiosk.html`. `.claude/launch.json`에 `kiosk-web`으로 들어 있어요.
- 키오스크 앱: `powershell -ExecutionPolicy Bypass -File 개발도구\refresh.ps1` → 앱을 끄고 빌드한 뒤 `--dev`(세로 창, 화면 디버깅 포트 9229)로 켜요. 빌드하면 `kit/ config/ assets/ kiosk.html`이 `windows\bin\...\web\`으로 복사돼요.
- 앱 화면에서 JS 실행: `node 개발도구\cdp.mjs "return kiosk.state.screen"` 또는 `node 개발도구\cdp.mjs 개발도구\checks\sweep2.js`. 화면 사진: `node 개발도구\cdp-shot.mjs 사진.png "<먼저 실행할 JS>"`.
- 관리 서버: `cd server; dotnet run` → <http://localhost:5300>. 배포 파일은 `server\build.ps1` → `server\dist` (dist의 appsettings.json은 덮어쓰지 않아요).
- 앱 배포 파일: `windows\build.ps1` → `windows\dist`. 직원 앱: `staff\build.ps1`.
- 시험용 가짜 서버 (`개발도구\mock\`, 모두 가짜 회원):
  - `node mock-platform.mjs 5410`: 통합플랫폼 키오스크 API. 앱 설정의 member.platform.url을 `http://127.0.0.1:5410`으로.
  - `node mock-api.mjs`: 회원관리·활동단 API (5390).
  - `node mock-apps-script.mjs <Code.gs 경로> 5320`: 구글 스프레드시트 웹앱.
- 화면 점검 (`개발도구\checks\`): 앱을 `--dev`로 켠 뒤 cdp.mjs로 실행해요.
  - `sweep2/3/4.js`: 주요 흐름에서 목록이 아닌 화면이 스크롤되지 않는지.
  - `keys-size.js`: 숫자키·키보드가 있는 모든 화면의 키 크기 (보통·낮은 화면·큰 글씨·둘 다).
  - `comma-idboth-notice.js`: 콤마 이용 제한 안내가 있을 때 회원 확인 화면.
  - `platform-setup.js` → `platform-flows.js` / `platform-write-off.js`: 가짜 통합플랫폼(5410)으로 재등록·환불·입장 흐름.
  - 점검이 끝나면 앱 설정을 시연 모드로 되돌려요.
- 화면 배치를 바꾸면 위 점검을 모두 돌리고, 바꾼 화면은 사진으로도 확인해요.

## 지켜야 할 것

- 예약 사이트(space.youthnaroo.or.kr)에 사용자 계정으로 로그인하지 않아요. 그 계정 정보를 파일이나 프롬프트에 넣지 않아요.
- 관리 웹 비밀번호는 추측하거나 초기화하지 않아요.
- 엔지니어 코드 평문은 `엔지니어/엔지니어-QR.html`·`.svg`에만 있어요. 다른 곳에는 SHA-256만 써요. 직원 QR 코드는 평문으로 저장하지 않아요(해시만).
- `기존프로그램/Gymus/log/*`에는 회원 개인정보가, `Gymus.ini`에는 통합플랫폼 API 키가 있어요. 내용을 인용하거나 코드·문서·프롬프트에 옮기지 않아요.
- 운영 통합플랫폼(platform.youth.seoul.kr)에는 아직 한 번도 접속하지 않았어요. 사용자가 분명히 허락하기 전에는 접속하지 않고 저장(쓰기)도 켜지 않아요. 저장 형식은 업체(짐어스) 확인 전이라 `member.platform.write` 기본값은 꺼짐이에요.
- 비밀값(API 키·PIN·DeviceKey)은 화면·로그·관리 웹 응답에 보이지 않게 가려요 (`KioskConfig` Masked/KeepSecrets, 서버 `SecretPaths`).

## 디자인 규칙

- 기존 짐어스 키오스크의 화면 디자인은 가져오지 않아요. 기능과 DB 연동만 가져오고, 화면은 우리 KioskKit 부품(choice·keypad·review·result 단계, kk-notice, 모달)으로 만들어요.
- 숫자키는 84px, 화면 키보드 키는 92px, 숫자키 사이 간격은 12px이에요. 어느 화면·모드(낮은 화면·큰 글씨)에서도 같아요. 화면이 넘치면 키가 아니라 여백·설명·입력 칸·안내·카드 칸을 줄여요 (`kit/components.css`의 `is-tight`·`is-tighter`).
- 목록이 아닌 화면은 스크롤 없이 한 화면에 맞춰요 (`kiosk-core.js` `_fit`). 스크롤은 마지막 수단이에요.
- 영수증은 기존 짐어스 영수증과 같은 내용·순서예요 (`windows/Receipt.cs`). 맨 위에 센터 로고(흑백, `ReceiptLogo.cs`)가 들어가요. 사업장 정보 기본값: 시립마포청소년센터 · 105-82-16725 · 대표 하중래 · 서울 마포구 월드컵로 212 (성산동 370) · 02-3153-5900.

## 지금 상태 (2026-11-14)

- 기존 짐어스 키오스크의 마포 기능(재등록·환불·자유공간 입장·공지·휴관일·영수증·시리얼 프린터와 리더)을 반영했어요. 실제 통합플랫폼에는 연결해 보지 않았고, 가짜 서버로만 확인했어요.
- 결제·취소 기록은 관리 웹 '결제 현황'으로 넘어가요. 통합플랫폼 결제를 취소하면 카드만 취소돼요. 수강 등록은 짐어스 관리 프로그램에서 따로 취소하라는 안내가 남아요.
- 실제 감열 프린터 출력, 실제 카드 결제기(NICE 결제 에이전트), 운영 통합플랫폼은 아직 시험하지 않았어요.
- 관리 웹 설정 창의 '영수증 로고' 스위치는 화면으로 확인하지 않았어요 (관리 비밀번호가 필요해서).
- 시연 모드에서 인증번호 화면에 낮은 화면과 큰 글씨를 함께 켜면 약 50px 스크롤돼요. 시연 인증번호 줄 때문이고, 실제 문자 발송에서는 맞아요.

## 남은 일 (사용자 쪽)

- 통합플랫폼 연결 시험: 엔지니어 설정에 API 키를 넣고, 업체에 저장 형식을 확인한 뒤 쓰기를 켜요.
- 카드 결제기용 NICE 결제 에이전트를 준비해요.
- 키오스크를 바꿔 달 때 기존 짐어스 프로그램을 꺼서 COM1(프린터)·COM2(리더)를 비워요.
- 실제 감열 프린터로 영수증을 출력해 봐요 (로고 점 무늬 포함).
- 구글 스프레드시트 `Code.gs`를 다시 배포해요.
- 서버의 엔지니어 비밀번호를 기본값에서 바꿔요.
- 출력한 엔지니어 QR을 실제 스캐너로 시험해요.
- USB 리더를 쓰는 PC는 입력기를 영문으로 둬요.
- 예약 시스템 업체에 `예약시스템-연동-요청.md`를 보내고 답을 기다려요.
