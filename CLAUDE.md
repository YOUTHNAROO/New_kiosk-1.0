# 시립마포청소년센터 세로형 터치 키오스크 — Claude 작업 안내

Claude Code가 이 폴더를 열 때마다 읽는 안내예요. 사람용 이어받기 안내는 `이어서-작업하기.md`에 있어요.

## 대화

- 답은 한국어, 쉬운 말로 해요. 사용자는 센터 담당자예요.
- 화면에 보이는 글도 쉬운 존댓말("~해 주세요", "~예요")로 써요. 화면 문구의 말투는 지금 있는 글을 따라요.

## 폴더

| 폴더·파일 | 내용 |
|---|---|
| `kiosk.html`, `kit/`, `config/`, `assets/` | 키오스크 화면 (웹). `kit/`는 화면 엔진(KioskKit)·부품·관리자 화면, `config/youth-center.js`는 메뉴·단계 정의, `config/floors.js`는 3D 배치도 원본 데이터 |
| `index.html`, `docs/` | 키오스크 화면 바로가기와 출시 점검 기록 |
| `windows/` | 키오스크 윈도우 앱 (C# .NET 10 + WebView2). 기기 연결·영수증·결제·통합플랫폼·관리 서버 연동 |
| `server/` | 관리 서버 + 관리 웹 (ASP.NET, 포트 5300), `server/google-sheets/Code.gs` |
| `staff/` | 직원 PC 알림 앱 (트레이) |
| `CONTRACT.md` | 키오스크 ↔ 관리 서버 ↔ 직원 앱 통신 규약·설정 JSON |
| `기존-키오스크-비교.md` | 기존 짐어스 키오스크 분석·반영·차이 보고서 |
| `예약시스템-연동-요청.md` | 예약 시스템(space.youthnaroo.or.kr) 업체에 보낼 연동 요청서 |
| `엔지니어/` | 엔지니어 QR (평문 코드는 여기에만 있어요) |
| `개발도구/` | 시험 도구: 앱 다시 빌드·실행, 화면 JS 실행, 화면 캡처 |
| `기존프로그램/` | 기존 짐어스 프로그램 사본 (전달 zip에는 빠져 있어요. 아래 '지켜야 할 것' 참고) |

자세한 설명: `windows/README.md`, `server/README.md`, `staff/README.md`, `CONTRACT.md`.

## 실행 · 빌드 · 확인

- [README](README.md)와 [출시 점검](docs/출시점검.md)을 확인합니다.
- 3D 도면의 원본 좌표와 공용 계산은 config/floors.js에서 관리합니다. renderer/scene.js를 수정하면 renderer에서 npm ci 후 npm run build를 실행합니다.
- node tests/plan.cjs 및 python tests/run.py로 로컬에서 점검합니다.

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
