# 통신 규약 — 키오스크 앱 · 관리 서버 · 직원 알림 앱

시립마포청소년센터 키오스크 시스템의 세 프로그램이 주고받는 HTTP API 규약입니다. 이 문서가 기준이며, 바꿀 때는 세 쪽을 함께 고칩니다.

```
[키오스크 앱 windows/]  ──HTTP──▶  [관리 서버 server/]  ◀──HTTP──  [관리 웹 (브라우저)]
                                         │  SSE
                                         ▼
                              [직원 알림 앱 staff/]  (안내데스크·사무실 PC)
```

- 관리 서버: ASP.NET Core (.NET 10), 기본 주소 `http://127.0.0.1:5300`. 센터 안 PC 한 대(예: 사무실 PC)에서 실행.
- 모든 요청·응답 본문은 JSON(UTF-8), 속성 이름은 camelCase. 시각은 ISO 8601 문자열(`2026-11-14T10:20:30+09:00`).
- 오류 응답: HTTP 4xx/5xx + `{ "error": "사람이 읽을 한국어 문장" }`.

관리 서버 연결은 원격 HTTPS 또는 로컬 루프백 HTTP를 사용합니다. 기기 인증 키는 24자 이상, 운영자와 엔지니어의 첫 로그인 비밀번호는 각각 12자 이상으로 설정합니다.

## 1. 인증

| 누가 | 방법 |
|---|---|
| 키오스크 앱, 직원 알림 앱 | 헤더 `X-Device-Key: <DeviceKey>` (서버 `appsettings.json`의 `DeviceKey`와 같아야 함) |
| 관리 웹 | `POST /api/auth/login` `{ "password" }` → 쿠키 로그인. `GET /api/auth/me` (200/401), `POST /api/auth/logout`, `POST /api/auth/password` `{ "current", "next" }` |
| 광고 파일 `/media/*` | 인증 없음 (키오스크 화면이 `<img>`로 직접 읽어야 하므로) |

## 2. 키오스크 설정 객체 (`KioskSettings`)

키오스크 관리자 화면·관리 웹·키오스크 앱이 같은 모양을 씁니다. `*` 표시는 비밀값: 서버로 보낼 때는 빈 문자열로 보내고, 서버가 빈 문자열이 아닌 값을 내려 주면 그때만 키오스크가 바꿉니다. 관리 웹에는 비밀값을 보여 주지 않고 "새 값 입력"만 받습니다.

```json
{
  "revision": 1731547230000,
  "kiosk":   { "id": "KIOSK-01", "name": "1층 로비 키오스크", "location": "1층 로비" },
  "server":  { "url": "https://kiosk.example.org", "deviceKey*": "" },
  "screen":  { "idleSeconds": 90, "adminPin*": "" },
  "printer": { "enabled": true, "paperCheck": true, "connection": "driver", "name": "", "port": "COM1", "baud": 115200, "feedLines": 4, "paperWidth": 80, "footer": "시립마포청소년센터", "logo": true,
               "business": { "name": "시립마포청소년센터", "number": "105-82-16725", "ceo": "하중래", "address": "서울 마포구 월드컵로 212 (성산동 370)", "tel": "02-3153-5900" } },
  "menus":   { "retake": true, "refund": true, "mcard": true, "parking": true, "comma": true, "facility": true },
  "member":  { "mode": "off", "apiUrl": "", "apiKey*": "",
               "platform": { "url": "http://platform.youth.seoul.kr", "basePath": "/be.asp/ty.youth", "centerId": "116", "apiKey*": "", "userId": "KIOSK", "ip": "",
                             "write": false, "postJson": false, "tokenMinutes": 30, "spaceComma": "90000000878", "spaceRental": "90000000879", "spaceGroup": "90000000880" } },
  "groupDb": { "mode": "off", "apiUrl": "", "apiKey*": "" },
  "guardian": { "enabled": true, "underAge": 15 },
  "staffQr": { "codes": [ { "id": "SQ-…", "name": "홍길동", "hash": "(SHA-256 소문자 hex 64자)", "createdAt": "ISO", "enabled": true } ] },
  "access":  { "reasons": ["교실 공사중", "대관중", "사용중지", "시설 점검", "행사 준비"],
               "blocks": [ { "id": "BLK-…", "target": "comma", "roomId": "", "roomName": "", "from": "2026-11-14T13:00", "to": "2026-11-14T18:00", "reason": "대관중", "by": "홍길동", "createdAt": "ISO" } ] },
  "comma":   { "maxAge": 24, "survey": [
    { "id": "want", "title": "콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?", "type": "multi", "options": ["혼자쉬기", "친구랑 수다", "보드게임", "오락기기", "음악듣기", "공부/자기계발"], "etc": true, "optional": true },
    { "id": "rental", "title": "오늘 빌릴 보드게임이 있나요?", "type": "text", "options": [], "etc": false, "optional": true }
  ] },
  "memberCard": { "mode": "off", "input": "keyboard", "port": "COM2", "baud": 9600 },
  "card":    { "mode": "off", "agentUrl": "http://127.0.0.1:8090", "van": "KICC", "vanOther": "", "terminalId": "", "readerPort": "COM5", "readerBaud": 9600, "vatPolicy": "server", "cultureSplit": false },
  "parking": { "mode": "off", "apiUrl": "", "apiKey*": "", "memberMinutes": 120, "showImage": true, "feeText": "무료 시간이 지나면 10분마다 500원이 붙어요." },
  "staffCall": { "enabled": true, "url": "", "message": "키오스크에서 직원을 호출했어요" }
}
```

(실제 JSON 키 이름에는 `*`가 없습니다: `deviceKey`, `adminPin`, `apiKey` — `parking.apiKey`, `member.apiKey`, `groupDb.apiKey`, `member.platform.apiKey` 모두 비밀값.)

- `menus`: 메뉴 id별 켜기(`true`)/끄기(`false`). 끈 메뉴는 처음 화면에서 빠지고 나머지가 칸을 채움. 키가 없으면 켜진 것으로 봄.
- `member.mode`: 회원 정보 연동 — `platform`(서울시 청소년시설 통합플랫폼 — 기존 짐어스 키오스크와 같은 DB) · `api`(회원관리 시스템 HTTP API) · `off`(연동 안 함: 휴대폰 번호로 회원을 찾지 않음)
- `member.platform`: 통합플랫폼 키오스크 API (`{url}{basePath}/api/kiosk_golf.pc/…`, 윈도우 앱이 호출). `centerId`: 마포 116. `apiKey`: 기존 키오스크 `Gymus.ini` [SERVER] `API_KEY`(BASE64를 푼 글자). `write`: `true`면 재수강 결제·환불 신청·자유공간 입장 기록을 플랫폼에 저장, `false`면 회원·강좌·공지만 읽고 카드 결제를 숨김(안내데스크 결제). `space*`: 자유공간 이용 상품 코드(01 콤마 · 02 공간대여 · 03 청소년활동단). 통합플랫폼 모드에서는 콤마 회원가입·간편비밀번호·모바일패스가 없고(플랫폼에 그 기능이 없음) 처음 온 번호는 방명록만 써요. 자세한 호출 순서: `기존-키오스크-비교.md` 5장, `windows/README.md` 7장.
- `member.platform.limitRetake` 기본값은 false입니다. true이면 `retakeFrom`부터 `retakeTo`까지 매월 표시 범위를 제한합니다. 각 값은 1~31 정수이며 기본값은 1과 31입니다. 항상 서버의 재접수 기간 안에서만 유효합니다.
- 앱이 방문객 화면에 전달하는 `platformConfigured`와 `serverConfigured`는 키가 설정됐는지를 알려 주는 읽기 전용 값입니다. 연결 성공 여부는 실제 호출에서 확인합니다. `platform.info`의 `retake`가 없거나 유효 시간이 지나면 메뉴를 숨깁니다. 자세한 흐름은 [통합플랫폼 연동](docs/통합플랫폼-연동.md)을 따릅니다.
- `memberCard.mode`: 회원증 연동(활동단 회원증 · 콤마 모바일패스) — `reader`(실제 카드 리더) · `off`(회원증 안 받음, 휴대폰 번호만). `memberCard.input`: `keyboard`(USB 리더가 카드 번호를 키보드처럼 입력) · `serial`(COM 포트 리더 — `port`·`baud`, 기존 키오스크는 COM2 · 9600) · `app`(리더기 SDK — 윈도우 앱이 `card.read` 알림)
- `groupDb`: 활동단 회원 DB 연동 (활동단 회원증 확인·소속 활동단). `mode`: `api` · `off`. `groupDb.apiKey`도 비밀값.
- `guardian`: 콤마 회원가입 때 보호자 연락처 받기. `enabled`(켜기/끄기), `underAge`(이 나이 **미만**이면 받음, 만 나이, 기본 15)
- `comma.maxAge`: 콤마 이용 나이 상한(만 나이, **이하**, 9–29, 기본 24). 새로 가입하는 사람과 기존 회원 입장 모두에 적용.
  - 회원가입: 나이 고르기에서 `상한+1세 이상`을 고르면 "만 24세까지 가입할 수 있어요" 안내로 끝나고, 생년월일로 계산한 만 나이가 상한을 넘으면 그 화면에서 다시 확인하게 해요. 윈도우 앱도 회원관리 시스템에 보내기 전에 한 번 더 막아요.
  - 기존 회원: 회원 정보의 `birth`(없으면 `age`)로 만 나이를 계산해 상한을 넘으면 "콤마는 만 24세까지 이용할 수 있어요" 안내로 끝나요. 휴대폰 번호로 온 사람은 **간편비밀번호를 확인한 뒤**에만 안내해요(번호만으로 나이를 알 수 없게). 활동단 회원증은 '콤마 이용'만 막히고 활동실 대여는 그대로예요. 생년월일·나이가 둘 다 없는 회원은 막지 않아요.
- `comma.survey`: 콤마 입장 설문(관리자가 편집). 문항 `{ id(영문·숫자), title, type: "single"(하나) | "multi"(여러 개) | "text"(직접 쓰기), options: [보기], etc: "기타" 보기 추가 여부, optional: 건너뛸 수 있는지 }`. 순서대로 한 화면에 한 문항. 방명록에는 `answers: { [id]: 답 }` 로 저장.
- `parking.memberMinutes`: 회원증으로 확인한 차량의 무료 주차 시간(분, 기본 120). 예전 `parking.freeMinutes`(목적별)는 더 쓰지 않음(남아 있어도 무시).
- `staffQr.codes`: 직원 QR. **QR 내용은 저장·전송하지 않고** `hash` = SHA-256(QR 문자열, 앞뒤 공백 제거, UTF-8)의 소문자 hex만. 직원 QR로 할 수 있는 일: 키오스크 관리자 화면 들어가기(PIN 대신), 주차 메뉴에서 차량 직접 등록(무료 시간 고름), 콤마·활동실 메뉴에서 이용 막기·풀기. 회원관리 API가 `cardType: "staff"`로 알려 주는 직원증도 직원으로 봄.
- `access`: 콤마·활동실 이용 제한. `reasons`: 사유 목록(1–20자, 20개까지, 관리자가 더하고 고침). `blocks`: 막아 둔 시간 — `target`: `comma`(콤마 전체) · `room`(`roomId`·`roomName` 필요), `from`/`to`: 키오스크 현지 시각 `yyyy-MM-ddTHH:mm`, `to`가 `""`이면 다시 풀 때까지, `by`: 막은 사람(직원 이름, 키오스크 관리자 설정은 `관리자`, 관리 웹은 `관리 웹`). 키오스크는 끝난 제한을 저장할 때 지움. 막는 동안 콤마 입장을 받지 않고(처음 화면 콤마 칸에 사유 표시), 활동실은 그 시간 칸을 사유와 함께 막아 예약할 수 없음.
- `parking.showImage`: `true`면 주차관제 시스템이 주는 **입차 사진**을 '내 차를 골라 주세요' 목록과 주차 완료 화면에 함께 보여 줌. 사진이 없는 차량은 글자만. 관리 웹 라벨: 입차 사진 보여 주기 (기본 켜짐)
- 회원증 확인: 회원증을 대면 키오스크(윈도우 앱)가 회원관리 시스템·활동단 회원 DB에 **있는지·활성인지** 물어 확인. 없거나 만료·정지된 회원증은 이유를 화면에 보이지 않고 "사용할 수 없는 회원증이에요. 1층 안내데스크에 문의해 주세요."만 보여 줌. 회원 API 모양은 `windows/README.md` 7장.
- `card.van`: `KICC` · `NICE` · `KIS` · `KSNET` · `SMARTRO` · `KOCES` · `JTNET` · `DAOU` · `ETC`(이때 `card.vanOther`에 이름). 화면 라벨: 한국정보통신(KICC), NICE정보통신, KIS정보통신, KSNET, 스마트로, 코세스(KOCES), JTNet, 다우데이타, 기타

- `revision`: 마지막으로 바꾼 시각(Unix ms). 키오스크에서 바꾸든 관리 웹에서 바꾸든 **더 큰 revision이 이깁니다.**
- `card.mode`는 `niceDll`(기존 NVCAT.dll과 별도 32비트 프로그램), `niceVcat`(HTTP 9188), `agent`, `off`를 지원합니다. 두 NICE 모드는 `van=NICE`를 요구합니다. `readerPort`와 `readerBaud`는 대조용입니다. `vatPolicy`는 `server` 또는 `item`입니다. `cultureSplit`은 기본 false입니다.
- `engineer.selectNiceDll`은 기기에서 DLL 파일을 선택합니다. 로컬 경로는 일반 설정과 상태 보고에서 제외합니다. 설치본에는 별도 프로그램이 포함되며 원본 DLL은 포함하지 않습니다.
- `platform.retakeQuote`의 첫 항목에 `paymentPlan`이 들어 있습니다. 일반 금액, 문화비, 총 부가세와 면세액, 문화비에 배분한 부가세와 면세액을 `regular, culture, vat, exempt, cultureVat, cultureExempt`로 전달합니다. `platform.retakePay`에서 확인한 구성을 돌려받아 새 조회와 대조합니다. `payment.progress`는 승인 순서와 구분·금액 또는 취소 진행을 알립니다. `partial`, `reversed`, `reconcile`은 각각 일부 승인 확인 필요, 첫 승인 취소 완료, 플랫폼 전표 대조 필요를 뜻합니다. [연동 절차](docs/Gymus-전환.md)를 참고하세요.
- `engineer.importGymus`는 인증된 Windows 설정 화면에서 파일 선택창을 엽니다. 키는 `localPlatformKey`로 로컬에만 보호 저장합니다. 화면과 상태 보고에는 `platformConfigured`만 포함하며 키 값은 비웁니다.
- `platform.retakePay`가 `paymentUnknown=true`를 반환하면 재결제를 유도하지 않습니다. `cancelPending=true`인 거래는 취소 결과 확인 전 재취소할 수 없습니다.
- `parking.mode`: `api` · `off`
- `printer.paperWidth`: `58` 또는 `80` (mm)
- `printer.logo`: 영수증 맨 위에 센터 로고를 흑백으로 찍어요(기본 켬). 그림은 키오스크 데이터 폴더의 `receipt-logo.png`가 있으면 그것, 없으면 화면 파일의 `assets/mapo-logo.png`. 로고를 찍으면 큰 센터 이름 줄 대신 사업장 정보에 `상호` 줄이 들어가요.
- `printer.business`: 영수증 맨 위 사업장 정보(상호·사업자번호·대표자·주소·전화, 각 100자까지). 통합플랫폼 연동이면 플랫폼의 사업장 정보(`company_info`)를 먼저 써요.
- `printer.connection`: `driver`(윈도우에 설치된 프린터 `name`) · `serial`(COM 포트 `port`·`baud`로 ESC/POS 직접 출력, 한글 CP949, `feedLines` 줄 올린 뒤 자름 — 기존 키오스크는 COM1 · 115200). `baud`: 9600 · 19200 · 38400 · 57600 · 115200
- `staffCall.url`: 비우면 `{server.url}/api/kiosk/staff-calls`

### NICE 서명

- `card.signatureMode`는 `screen`(기본값) 또는 `pad`입니다. `niceDll`과 `niceVcat`에서 사용합니다. 이전 버전에서 `zeroPay.enabled`가 켜져 있고 `zeroPayReader`가 `pad`이면 기존 패드를 유지합니다. 화면 서명과 활성화된 제로페이 패드 스캔을 함께 저장하면 거부합니다.
- 관리자 인증 후 `device.test`에서 `target=signature`를 보내면 저장된 방식을 다시 적용해 `ok`와 `message`를 돌려줍니다. 승인 요청은 보내지 않습니다.
- `devices.signature`는 기기의 마지막 설정 상태입니다. `screen`, `pad`, `pending`, `off` 이외의 `setup`, `conflict`, `noPort`, `size`, `layout`, `access`, `missing`, `check`는 점검 대상입니다. `payment.progress.signature`로 상태를 전달해 카드 결제 안내를 선택합니다. 서명 데이터는 전달하지 않습니다. [적용 조건](docs/화면서명.md)을 참조하세요.

### 문화비와 지역화폐

- `card.cultureTerminalId` 및 `card.localTerminalId`는 NICE 전용 TID입니다. 미입력은 유지합니다. 명시적인 삭제는 각각 `clearCultureTerminalId`와 `clearLocalTerminalId`를 사용합니다. 화면과 기기 보고에는 `cultureTerminalRegistered` 및 `localTerminalRegistered`만 공개합니다.
- `card.localCard`, `card.seoulPay.enabled`, `card.zeroPay.enabled`는 각각 기본 false입니다. 서비스별 `merchant`는 영문·숫자·밑줄·하이픈 1~40자, `port`는 로컬 1024~65535입니다. `key`는 로컬 관리자만 입력하며 공개 상태는 `paired`입니다. 연결 확인용 `device.test`의 대상은 `seoulPay`와 `zeroPay`입니다.
- `platform.retakeQuote`의 첫 항목은 `paymentMethods` 배열도 제공합니다. `platform.retakePay`는 화면이 선택한 `paymentMethod`를 `card`, `local`, `seoulPay`, `zeroPay` 중에서 검증합니다. 임의 표시명을 승인 근거로 사용하지 않습니다. 두 상품권의 [로컬 에이전트 요청과 응답](docs/지역화폐.md)은 기기별로 인증합니다.
- `card.zeroPayReader`는 기본값 `agent`, NICE 리더기 `reader`, 서명패드 `pad` 중 하나입니다. 직접 연결은 `niceDll`에서만 사용합니다. [직접 연결과 수납 전용 요청](docs/지역화폐.md)에 따라 `health`와 `finalize`만 외부로 위임합니다. 바코드 원문을 웹 화면이나 수납 프로그램에 전달하지 않습니다.
- `card.seoulPay.dealType`과 `card.zeroPay.dealType`은 전표 대조용 문자열입니다. 비어 있으면 해당 승인 수단을 표시하지 않습니다. [연결 확인 및 원승인 대조 조건](docs/지역화폐.md)을 참조하세요.
- `payment.list`에서 원승인 정보가 있고 재조회 가능한 건만 `canVerifyVoucher`를 제공합니다. `payment.verifyVoucher`는 관리자 인증 후 기기 내 결제 `id`만 받습니다. 서버에 `CF_Receipt_Print` 조회만 요청합니다. 연결 장애나 인증 만료 시 공통 조회 로직이 한 차례 더 시도할 수 있습니다. 일치하는 경우 취소 진행 여부와 원본 변경을 다시 확인하고 `platformSaved`를 true로 저장합니다.
- 일반과 지역화폐 실물 카드는 NICE 원승인 정보로 취소합니다. 상품권은 원결제사, 가맹점, 기기, 센터, 거래번호와 승인 정보를 사용합니다. 원격 결제 목록에 연동 프로그램의 거래 참조 ID를 전송하지 않습니다.

### 배치도 설정

`wayfinding`은 미설정 시 null이며 최초 위치는 1층 로비입니다. 도면의 좌표 단위는 원본 1920 × 1080 기준입니다. 관리 화면은 현재 위치와 경유점을 정수로 저장합니다. 도착점과 방향은 wayfinding.shared.floors의 해당 층을 사용하며 미설정인 층은 원본 출구를 사용합니다.

```json
{"revision":2,"floor":"1F","point":[1090,670],"routes":[
  {"via":[[1090,796],[1082,833],[1082,939]],"verified":false},
  {"via":[[1090,558],[1090,467],[1031,467]],"verified":false},
  {"via":[[1090,558],[1090,467],[1090,430],[1430,430]],"verified":false},
  {"via":[[1090,693],[1152,693]],"verified":false}
]}
```

도면 버전은 설정 변경 시각 revision과 별도입니다. 경로 배열은 각 층의 원본 출구 순서와 일치해야 합니다. 경유점은 최대 40개입니다. 도면 버전, 기기 설치 층, 확인 여부, 도면 경계, 벽 교차 조건을 통과한 경로만 방문객에게 표시합니다.

### 공통 출구 동기화

운영자 인증 후 `GET /api/exit-plan`은 version과 floors를 반환합니다. 초기 version은 0이고 floors는 비어 있습니다. `PUT /api/exit-plan`은 현재 version, 층 코드 floor, 해당 층의 전체 exits 배열을 받습니다. 아래는 문 번호가 0부터 시작하는 B2의 원본 값입니다.

```json
{"version":0,"floor":"B2","exits":[{"door":3,"kind":"emergency","label":"계단 쪽","direction":4}]}
```

각 항목은 원본 doors의 고유 인덱스, 종류(exit 또는 emergency), 이름(1~16자), 방향(오른쪽 0부터 시계 방향 45도 단위로 7까지)을 가집니다. 층별 개수는 server/OriginalPlan.json과 같습니다. 정상 응답에는 plan과 변경된 kiosks가 포함됩니다. 중복 문 등은 400, 버전 충돌은 409입니다.

서버는 공통 버전을 올려 기기 설정의 wayfinding.shared에 넣고 설정 revision을 갱신합니다. 온라인 상태 보고 시 새 기기와 다시 연결한 기기도 동기화합니다. 출구 항목이 바뀌면 해당 설치 층의 해당 경로 verified를 해제합니다. 단말별 설정 PUT에서 wayfinding을 보낼 때 최상위 필드 expectedExitVersion으로 조회한 공통 버전을 전달합니다. 단말별 요청의 shared는 무시합니다. 경유점이 없으면 시작점과 출구 사이 구간을 그대로 검증합니다. 복도 초안은 운영자 화면에서 생성하고 via에 저장합니다. 설치 단말은 해당 층의 verified가 true인 경로 중 도면 경계, 벽과 출구 진입 방향 검사를 통과한 경우에만 이동 경로를 표시합니다.

### 공간 사진

- 인증된 운영자 콘솔의 `GET /api/room-photos`는 `{version, photos}`를 반환합니다. 키는 `v2-1F-9`처럼 도면 버전, 층, 원본에서 이름이 있는 공간의 0부터 시작하는 순서로 구성합니다. 도면 순서 변경 시 버전과 `shared/RoomPhotos.cs`를 함께 검토합니다. EPS는 등록 대상에서 제외합니다.
- `PUT /api/room-photos/{id}`는 현재 `version`과 `action`을 받습니다. `upload`에는 가로와 세로가 각각 1,152픽셀 이내이며 최대 96KB인 JPEG의 Base64 문자열을 `image`로 전송합니다. `hide`는 빈 해시로 표시하고 `reset`은 키를 지웁니다. 없는 키는 기본 사진을 사용합니다. 이전 버전으로 변경을 요청하면 409입니다.
- 기기는 `roomPhotoVersion`이 바뀌면 기기 키로 `GET /api/kiosk/room-photos`를 조회합니다. 새 사진만 `GET /api/kiosk/room-photos/{id}/{hash}`에서 받아 SHA-256을 확인합니다. 콘솔은 `GET /api/room-photos/{id}/{hash}`를 사용합니다. 저장 파일을 읽을 수 없으면 버전은 null이며 사진 API는 503입니다. 사진은 기기 설정과 출구 동기화에서 분리됩니다.
- Windows 앱은 `roomPhotos.get`과 `roomPhotos.changed`로 공간 ID와 로컬 이미지 주소를 전달합니다. 실제 경로는 기기 미디어 폴더의 rooms 하위에 둡니다.

### 공간 운영과 휴대폰 지도

- 관리자는 `GET /api/room-guide`로 `version, mobileUrl, liftOut, rooms`를 조회합니다. `PUT /api/room-guide`로 현재 버전과 공개 지도 주소, 운행 중지 여부를 저장합니다. 동시 수정 시 409를 반환합니다.
- `PUT /api/room-guide/{id}`는 공간 사진과 동일한 도면 ID, 현재 `version`과 `room`을 받습니다. EPS와 비상구는 제외됩니다. `action=reset`은 해당 정보를 제거합니다. `room`은 `summary, equipment, capacity, open, close, status, bookingId, events, approved`입니다. 운영 상태는 `auto, busy, maintenance, closed` 중 하나입니다.
- 일정은 날짜(yyyy-MM-dd), 시작·종료(HH:mm), 제목과 유형을 `date, start, end, title, type`에 저장합니다. 유형은 `class, rental, event, maintenance, closed` 중 하나입니다. 한 공간에 최대 120건을 저장하며 구간의 끝은 포함하지 않습니다. `approved`는 `도면버전/층/x/y` 형태의 현장 확인 출발점 목록입니다.
- 기기 인증이 필요한 `GET /api/kiosk/room-guide`를 Windows의 `roomGuide.get`에서 호출합니다. 서버 시각 `now`와 한국 시간 기준 당일 일정만 전달합니다. 자동 연동 대상 밖에서 기존 예약실 ID를 지정한 경우에만 `rooms.slots`를 읽습니다.
- 콘솔과 기기 GET 응답의 `sync`에는 `state, date, checkedAt, count, total`이 있습니다. 상태 값은 `off, ready, partial, key, offline, format`입니다. 관리자에게만 연결 설정 변경용 `revision`을 보냅니다. `automatic[도면ID]`는 `complete, parts, events`를 제공합니다. 자동 일정은 저장 요청에 복사하지 않습니다.
- 관리자는 HTTPS 또는 서버 로컬에서 `PUT /api/room-sources`에 `revision, key`를 보내 조회 연결을 검증하고 저장합니다. 해제할 때는 `revision, action=disconnect`를 보냅니다. 갱신 충돌은 409이며 키는 응답에 포함하지 않습니다.
- 관리 서버만 [Open Schedule API](https://github.com/YOUTHNAROO/Open_Schedule/blob/v2/supabase/functions/kiosk-api/index.ts)의 `GET /v1/schedule?date=yyyy-MM-dd`에 조회 키를 사용합니다. 응답을 층·공간별로 대조하고 한국 날짜와 연속된 13개 시간 구간을 검증합니다. 완료된 시간표만 이용 가능으로 판단합니다. 공개 분류, 시간, 공간 외의 원본 필드는 전달하지 않습니다. [v2 직원 승인](https://github.com/YOUTHNAROO/Open_Schedule/blob/v2/supabase/migration_staff_schedule.sql)은 운영 예약표를 통해 반영합니다.
- 공개용 정적 지도는 `#도면버전/층/x/y/공간ID/이동수단`을 해석합니다. 이동수단은 `lift, stairs, accessible` 중 하나입니다. 같은 버전의 보행 그래프로 경로를 다시 계산하고 잘못된 출발점, EPS와 출구, 불완전한 무장애 경로는 거부합니다. QR에 운영자 인증이나 거래 데이터는 없습니다.

## 3. 키오스크 → 서버

### `POST /api/kiosk/heartbeat` (30초마다)
요청
```json
{
  "kioskId": "KIOSK-01", "name": "1층 로비 키오스크", "location": "1층 로비",
  "appVersion": "1.6.3", "webVersion": "bundled",
  "screen": "home", "uptimeSec": 3600, "updateStatus": null,
  "devices": { "printer": "ok", "card": "off", "signature": "off", "parking": "off" },
  "settings": { "...KioskSettings, 비밀값은 빈 문자열": "" }
}
```
- `devices.*` 값: `ok` · `off` · `error`
- `screen`: `home` · `step` · `result` · `admin`

서버 처리: 키오스크를 등록·갱신(`lastSeen` = 지금). 관리 웹에서 저장한 설정의 revision이 요청의 `settings.revision`보다 크면 응답에 넣고, 아니면 요청의 설정을 서버 사본으로 저장.

응답
```json
{
  "serverTime": "2026-11-14T10:20:30+09:00",
  "settings": null,
  "commands": [ { "id": "c-1", "type": "reload" } ],
  "adsVersion": "9f2c1a",
  "roomPhotoVersion": "0",
  "updates": [ { "id": "r-3", "kind": "web", "generation": 1, "version": "2026.11.20-1", "url": "/api/kiosk/releases/r-3/download", "sha256": "..." } ]
}
```
- `settings`: 서버 쪽이 더 새로우면 `KioskSettings` 전체, 아니면 `null`
- `commands`: 쌓여 있던 명령. 한 번 내려 주면 서버에서 지움. `type`: `reload`(화면 새로고침) · `restart`(앱 재시작) · `syncAds`(광고 바로 다시 받기) · `uploadLogs`(최근 로그 올리기 — 엔지니어 포털 '키오스크 로그')
- `adsVersion`: 이 키오스크에 보일 광고 목록의 해시. 키오스크는 바뀌었을 때만 광고 목록을 다시 받음
- `updates`: 이 키오스크에 배포된 최신 릴리스 중 버전이 키오스크가 보고한 버전(`webVersion` / `appVersion`)과 다른 것. 없으면 `[]`

- `updateStatus`는 null 또는 { id, generation, state, message }입니다. receiving, staged, failed와 현재 버전을 운영자 콘솔에서 확인합니다. 웹과 앱은 독립 배포하며 각 기기에서 가장 나중에 지정한 배포를 따릅니다. 중지한 배포는 대체 버전을 자동으로 내리지 않습니다.

### `GET /api/kiosk/ads?kioskId=KIOSK-01`
```json
{ "version": "9f2c1a", "ads": [
  { "id": "ad-1", "type": "image", "url": "/media/ad-1.jpg", "alt": "온라인·오프라인 접수 운영", "action": "retake", "duration": 8 }
] }
```
- 사용 중(`enabled`)이고 게시 기간 안이며 대상에 이 키오스크가 포함된 광고만, 순서대로.
- `type`: `image` · `video`. `action`: `retake` · `refund` · `mcard` · `parking` · `facility` · `comma` · `room` · `null`
- 메뉴 id와 이름 (6개): `retake` 재수강 신청 · `refund` 환불 신청 · `mcard` 모바일카드 발급 · `parking` 주차 등록 · `comma` 콤마 · 활동실 (콤마 방명록·활동실 대여) · `facility` 시설 안내. `room`은 예전 '활동실 예약' 메뉴 id로, 이제 `comma` 메뉴 안에 들어가 있어 새로 쓰지 않지만 이름 매핑에는 남겨 둬도 됩니다.

### `POST /api/kiosk/staff-calls`
```json
{ "kioskId": "KIOSK-01", "kioskName": "1층 로비 키오스크", "location": "1층 로비", "screen": "step", "service": "parking", "message": "키오스크에서 직원을 호출했어요" }
```
응답 `{ "id": "sc-12" }`. 서버는 저장 후 SSE `staffCall`을 보냄.

### `POST /api/kiosk/payments` — 카드 결제·취소 기록 (관리 웹 '결제 현황')

키오스크가 결제를 승인하거나 취소하면(관리자 화면 > 결제 내역) 그 기록을 보냅니다. 같은 `kioskId`+`localId`면 서버가 고쳐 써요(취소·회원 시스템 반영 결과도 같은 기록으로 다시 보냄). 영수증 내용은 보내지 않아요.

```json
{ "kioskId": "KIOSK-01", "localId": "PAY-261114-195413-112", "approvalNo": "27375387", "amount": 289560, "item": "아침06A-중급(월수금06시) 외 1건",
  "method": "신용·체크카드", "cardName": "국민카드", "installment": 3, "approvedAt": "ISO", "status": "approved" | "cancelled", "cancelledAt": "ISO | null",
  "memberId": "00000001", "memberName": "김하늘", "receiptNo": "202611140001",
  "platform": true, "platformSaved": true, "memberSync": "done" | "failed" | "off" | "manual" | "waiting" | "pending" | "unconfirmed", "memberSyncMessage": "..." }
```

- 서버는 회원 이름을 가려서(`김*늘`) 저장하고 1년이 지난 기록은 지워요.
- 통합플랫폼 결제는 전체 승인 취소 후 설정된 연동 서버에 [수강 취소 요청](docs/용지와-수강취소.md)을 보냅니다. member.platform.autoCancel, cancelUrl, cancelKey를 사용합니다. memberSync가 done일 때만 등록 취소 완료입니다. waiting은 나머지 승인 대기, pending은 응답 대기, unconfirmed는 확인 불가, manual은 짐어스 직접 확인 대상입니다.
- printer.paperCheck가 켜진 경우 heartbeat의 devices.printer는 ok, paperLow, paperEmpty, paperUnknown 또는 error입니다. 출력 자체가 꺼지면 off, 용지 감지만 끄면 unchecked입니다.
- 관리 웹: `GET /api/payments?from=yyyy-MM-dd&to=yyyy-MM-dd&kioskId=` (쿠키) → 위 모양 배열(+`kioskName`, `receivedAt`, `updatedAt`). 카드 취소 자체는 결제기가 있는 키오스크에서만 해요.

### `POST /api/kiosk/refunds`
```json
{ "kioskId": "KIOSK-01", "localId": "RF-261114-102030", "receiptNo": "RF-261114-102030",
  "member": { "id": "M-2024-0318", "masked": "김*늘" },
  "program": { "name": "방송댄스 중급", "term": "11월반" },
  "amount": 26660, "fee": 40000, "rule": "1/3 경과 전 · 2/3 환불", "reason": "시간이 맞지 않아요", "paidBy": "신용카드",
  "createdAt": "2026-11-14T10:20:30+09:00" }
```
응답 `{ "id": "rf-7", "status": "received" }`. 같은 `kioskId`+`localId`를 다시 보내면 새로 만들지 않고 기존 건을 돌려줌(재전송 안전). 서버는 SSE `refund`를 보냄.

### `GET /api/kiosk/refunds?kioskId=KIOSK-01`
`[ { "id", "localId", "receiptNo", "status", "memo", "updatedAt" } ]`
- `status`: `received`(접수) · `processing`(처리 중) · `done`(환불 완료) · `rejected`(반려)

### `POST /api/kiosk/guestbook` — 콤마 방명록
구글 폼 "청소년자유공간 콤마 4분기 방명록"과 같은 항목. 키오스크는 먼저 PC에 저장한 뒤 보내고, 실패하면 다시 보냄.
```json
{ "kioskId": "KIOSK-01", "localId": "CM-261114-102030", "createdAt": "2026-11-14T10:20:30+09:00",
  "name": "박지우", "gender": "여자", "age": 15, "birth": "20110318", "phone": "01012340000",
  "want": ["보드게임", "기타: 보드게임 대회"], "wish": "조용한 자리", "day": null, "rental": "",
  "answers": { "want": ["보드게임", "기타: 보드게임 대회"], "rental": "" },
  "guardianPhone": "",
  "consent": true, "memberId": null, "via": "phone", "cardType": null }
```
- `answers`: 관리자가 편집한 설문(`comma.survey`)의 답 `{ 문항 id: 답 }` — 하나 고르기는 문자열, 여러 개는 배열, 직접 쓰기는 문자열, 고르지 않으면 `null`. "기타"는 `"기타: 쓴 내용"`. 시트·CSV 열은 설문 문항 제목으로 만듦.
- `want`·`wish`·`day`·`rental`: 예전 고정 설문 필드. 설문 문항 id가 같으면 함께 채워 보냄(이전 버전 호환).
- `guardianPhone`: 만 `guardian.underAge`세 미만 신규 가입자의 보호자 연락처. 관리 웹·시트에는 보이되 키오스크 화면의 '내 정보'에는 보이지 않음.
- `phone`: 처음 온 방문자는 누른 번호 전체, 회원은 회원 정보의 번호
- `via`: `card` · `phone`, `cardType`: `group`(활동단 회원증) · `comma`(콤마 모바일패스) · `null`
응답 `{ "id": "gb-31" }`. 같은 `kioskId`+`localId`를 다시 보내면 기존 건을 돌려줌(재전송 안전). 서버는 SSE `guestbook`(관리 웹만)을 보내고, 구글 스프레드시트 연동이 켜져 있으면 시트로 넘김(6장).

### `GET /api/kiosk/releases/{id}/download`
릴리스 zip 파일. `X-Device-Key` 필요.
- `kind: "web"`: zip 맨 위에 `kiosk.html`, `kit/`, `config/`, `assets/` (키오스크 앱의 `web` 폴더와 같은 구성)
- `kind: "app"`: zip 맨 위에 `MapoKiosk.exe` (그 밖의 파일 포함 가능, `appsettings.json`은 넣지 않음)

### `GET /api/kiosk/releases?kioskId=KIOSK-01` — 엔지니어 설정: 배포 버전 목록
`X-Device-Key` 필요. 서버에 올라간 **모든** 릴리스(최신순). 엔지니어가 키오스크에서 골라 설치(되돌리기 포함).
```json
[ { "id": "r-3", "kind": "web", "generation": 1, "version": "2026.11.20-1", "notes": "…", "createdAt": "ISO", "size": 123456, "sha256": "…", "url": "/api/kiosk/releases/r-3/download", "deployed": true } ]
```
- `deployed`: 이 키오스크(또는 전체)에 배포된 최신 릴리스인지

### `GET /api/kiosk/engineer-files?kioskId=KIOSK-01` — 엔지니어 파일 목록
`X-Device-Key` 필요. 엔지니어 포털에 올린 파일 중 '전체 키오스크' 또는 이 키오스크 대상인 것(최신순).
```json
[ { "id": "f-2", "name": "영수증 프린터 드라이버 v3", "fileName": "printer-driver-v3.zip", "category": "driver", "notes": "…", "size": 2048000, "sha256": "…", "uploadedAt": "ISO", "url": "/api/kiosk/engineer-files/f-2/download" } ]
```
- `category`: `driver`(드라이버) · `installer`(설치 파일) · `firmware`(펌웨어) · `config`(설정) · `doc`(문서) · `etc`(기타)

### `POST /api/kiosk/logs` — 키오스크 로그 올리기 (`uploadLogs` 명령을 받았을 때)
`X-Device-Key` 필요. 최근 로그 파일 3개의 끝부분(파일마다 마지막 2000줄)을 보냄. 서버는 키오스크·파일 이름별로 마지막에 받은 것만 보관.
```json
{ "kioskId": "KIOSK-01", "files": [ { "name": "2026-11-14.log", "size": 12345, "modified": "ISO", "text": "…" } ] }
```

### `GET /api/kiosk/engineer-files/{id}/download`
파일 그대로 (`Content-Disposition`에 `fileName`). `X-Device-Key` 필요. 키오스크는 `%LOCALAPPDATA%\MapoKiosk\engineer-files` 에 내려받고 sha256을 확인.

## 4. 직원 알림 앱 → 서버

### `GET /api/events?role=staff` (SSE)
`X-Device-Key` 필요(관리 웹은 쿠키로 `GET /api/events`). 20초마다 `: ping` 주석을 보냄.
```
event: staffCall
data: {"id":"sc-12","kioskId":"KIOSK-01","kioskName":"1층 로비 키오스크","location":"1층 로비","screen":"step","service":"parking","message":"키오스크에서 직원을 호출했어요","createdAt":"...","ackBy":null,"ackAt":null}

event: staffCallAck
data: {"id":"sc-12","ackBy":"안내데스크 김OO","ackAt":"..."}
```
관리 웹 연결에는 추가로 `kioskStatus`(키오스크 요약, `GET /api/kiosks` 항목과 같은 모양)와 `refund`(환불 신청 객체) 이벤트가 옴.

### `POST /api/staff-calls/{id}/ack`
`{ "by": "안내데스크 김OO" }` — `X-Device-Key` 또는 관리 웹 쿠키. 서버는 SSE `staffCallAck`을 모두에게 보냄.

## 5. 관리 웹 → 서버 (쿠키 필요)

| 메서드 · 경로 | 내용 |
|---|---|
| `GET /api/kiosks` | `[ { kioskId, name, location, appVersion, webVersion, screen, uptimeSec, lastSeen, online, devices, settings } ]` — `online`은 `lastSeen`이 90초 안 |
| `PUT /api/kiosks/{id}/settings` | 본문 `KioskSettings`. 서버가 `revision`을 지금 시각으로 바꿔 저장 → 다음 heartbeat 때 전달. 비밀값이 빈 문자열이면 "바꾸지 않음" |
| `POST /api/kiosks/{id}/commands` | `{ "type": "reload" \| "restart" \| "syncAds" }` |
| `DELETE /api/kiosks/{id}` | 목록에서 지움 |
| `GET /api/ads` | 전체 광고(꺼진 것 포함) `[ Ad ]` |
| `POST /api/ads` | multipart: `file`(이미지·영상), `alt`, `action`, `duration`, `startAt`, `endAt`, `enabled`, `targets`(쉼표로 구분한 kioskId, 비우면 전체) |
| `PUT /api/ads/{id}` | JSON으로 위 항목 수정 (파일 제외) |
| `PUT /api/ads/order` | `{ "ids": ["ad-3","ad-1"] }` |
| `DELETE /api/ads/{id}` | 광고와 파일 삭제 |
| `GET /api/refunds` · `PUT /api/refunds/{id}` | 목록 · `{ status, memo }` 수정 |
| `GET /api/staff-calls` | 최근 200건 |
| `GET /api/releases` · `POST /api/releases` | 목록 · multipart `file`(zip), `kind`(`web`·`app`), `version`, `notes` |
| `POST /api/releases/{id}/deploy` | `{ "kioskIds": null }`(전체) 또는 `{ "kioskIds": ["KIOSK-01"] }` |
| `POST /api/releases/{id}/pause` | 해당 버전의 신규 전달 중지 |
| `GET /api/events` | SSE (위 4장) |

| `GET /api/guestbook?from=2026-11-01&to=2026-11-30` | 콤마 방명록 목록 (최신순) |
| `GET /api/guestbook.csv?from=&to=` | 같은 내용 CSV (엑셀에서 한글 깨지지 않게 UTF-8 BOM) |
| `GET /api/integrations/google-sheets` · `PUT` | `{ enabled, webAppUrl, token }` — token은 비밀값(빈 문자열이면 그대로). GET 응답에는 `{ enabled, webAppUrl, hasToken, lastSyncAt, lastError, pending }` |
| `POST /api/integrations/google-sheets/test` | 시트로 시험 한 줄 보내기 → `{ ok, message }` |
| `POST /api/integrations/google-sheets/sync` | 밀린 방명록 지금 보내기 |

`Ad` = `{ id, type, url, fileName, width, height, alt, action, duration, startAt, endAt, enabled, targets: [], order, createdAt }`


관리 웹 추가 API (쿠키 필요):

| 요청 | 내용 |
|---|---|
| `POST /api/kiosks/{id}/staff-qr` | `{ name, allKiosks? }` → 서버가 `MAPO-STAFF-` + 24자 코드를 만들어 **SHA-256만** 그 키오스크(또는 전체)의 `staffQr.codes`에 저장하고, 코드는 응답으로 한 번만 돌려줌(인쇄용 QR) |
| `POST /api/kiosks/{id}/test-connection` | `{ kind, apiUrl?, apiKey? }` (`kind`: `member` 회원관리 시스템 · `groupDb` 활동단 회원 DB) → `GET {apiUrl}/health`(`X-Api-Key`, 10초) 결과. 키오스크에 이미 전달된 키는 서버에 남지 않으므로 시험할 때 키를 다시 입력 |

## 6. 구글 스프레드시트 자동 전송 (콤마 방명록)

관리 서버가 새 방명록을 **구글 Apps Script 웹 앱**으로 보내 시트에 한 줄씩 추가합니다 (구글 클라우드 설정·서비스 계정 없이 시트 하나로 끝나는 방식).

- 서버 → 웹 앱: `POST {webAppUrl}` 본문(JSON) `{ "token": "...", "header": [열 이름…], "rows": [[…], …] }`. 응답 `{ "ok": true, "appended": n, "version": 2 }`. 웹 앱은 302로 결과 URL에 보내므로 따라가서(GET) 결과를 읽음.
- **`Code.gs` 버전 2 필요**: 서버는 보내기 전에 웹 앱 `GET`으로 `version`을 확인하고, 2보다 낮으면 보내지 않고 관리 웹 방명록 화면에 "코드가 예전 버전" 오류를 보여 줌. `server/google-sheets/Code.gs`를 Apps Script에 다시 붙여 넣고 **새 버전으로 배포**해야 함.
- 열: 타임스탬프, 이름, 성별, 나이, 생년월일, 연락처, 보호자 연락처, 개인정보 동의, 키오스크, 확인 방법, 그다음 **설문 문항마다 한 열**(열 이름 = 문항 제목, 보낼 건들의 문항을 모두 합친 것), 마지막에 방명록 ID.
- 웹 앱은 첫 줄(열 이름)을 읽어 **이름으로** 칸을 맞춰 씀. 없는 열 이름은 오른쪽 끝에 새로 추가하므로, 설문을 바꿔도 예전 열·줄은 그대로 남음. 문항 제목을 바꾸면 새 답은 새 열로 들어감. 지운 문항의 답은 문항 id가 열 이름이 됨.
- 웹 앱은 '방명록 ID' 열(이름으로 찾음)에 이미 있는 ID는 건너뜀(재전송해도 중복 없음).
- 서버는 30초마다 밀린 건을 묶어 보내고, 실패하면 다음에 다시 보냄. 마지막 성공 시각·오류·대기 건수를 관리 웹에 보여 줌.
- 보유기간: 동의서의 보유기간 1년에 맞춰 서버의 방명록은 1년이 지나면 지움. 시트 쪽 정리는 기관이 직접.

광고 소재 규격은 **1080 × 490** (센터 홈페이지 배너와 같음). 키오스크는 소재를 자르거나 늘리지 않고(`object-fit: contain`) 원본 비율 그대로 보여 줍니다.

## 7. 엔지니어 포털 (`/engineer`, 엔지니어 쿠키 필요)

설치·유지보수 업체용 화면. 관리 웹과 **따로 로그인**(서버 appsettings.json `EngineerPassword`, 관리 웹 비밀번호와 같은 방식으로 저장·확인). 관리 웹 로그인으로는 들어갈 수 없음.

| 요청 | 내용 |
|---|---|
| `POST /api/engineer/login` · `POST /api/engineer/logout` · `GET /api/engineer/me` | 엔지니어 로그인 (쿠키) |
| `GET /api/engineer/files` · `POST /api/engineer/files` | 목록 · multipart `file`, `name`, `category`, `notes`, `targets`(빈 값 = 전체 키오스크, 또는 `KIOSK-01,KIOSK-02`) |
| `PUT /api/engineer/files/{id}` · `DELETE /api/engineer/files/{id}` · `GET /api/engineer/files/{id}/download` | 이름·분류·메모·대상 고치기 · 지우기 · 내려받기 |
| `GET /api/engineer/releases` · `POST /api/engineer/releases` · `POST /api/engineer/releases/{id}/deploy` | 관리 웹의 배포 버전 기능과 같음 |
| `POST /api/engineer/password` | `{ current, next }` — 처음 로그인하면 꼭 바꿈(8자 이상). 해시만 `data/engineer-auth.json`에 저장 |
| `GET /api/engineer/kiosks` | 키오스크별 앱·화면 버전, 마지막 연결, 기기 상태 (읽기 전용) |
| `POST /api/engineer/kiosks/{id}/logs/request` | 그 키오스크에 `uploadLogs` 명령을 쌓음 (다음 하트비트, 30초 안에 올라옴) |
| `GET /api/engineer/kiosks/{id}/logs` · `GET /api/engineer/kiosks/{id}/logs/{name}` | 받은 키오스크 로그 목록(이름·크기·받은 시각) · 내용(text/plain) |
| `GET /api/engineer/server-logs` · `GET /api/engineer/server-logs/{name}` | 관리 서버 자신의 로그 파일 목록 · 끝부분 |

- 파일 하나 최대 1GB, 파일은 서버 data 폴더 아래에 저장. 원래 파일 이름은 `fileName`으로 보관.
- 엔지니어 QR(키오스크 엔지니어 설정 들어가기)은 **고정 QR**: 키오스크 앱 appsettings.json `EngineerQrHash`(SHA-256) — 서버와 관계없음.
