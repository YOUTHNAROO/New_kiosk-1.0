# 시립마포청소년센터 유스나루 키오스크 1.5.1

센터의 회원 업무와 3D 시설 안내를 한 화면에서 제공합니다. 세로형 1080 × 1920 Windows 키오스크, 운영자 콘솔, 직원 호출 알림 앱으로 구성됩니다.

**1.5.1은 현장 검수용입니다.** 방문객 배포본에서 가상 회원과 모의 결제·발급·예약을 제거했습니다. 기존 거래 데이터에서 모의 기록을 걸러내는 코드와 별도 자동 테스트는 유지합니다. 실제 통합플랫폼, 결제 단말, 프린터 및 현장 동선은 센터 검수가 남아 있습니다.

[설치와 운영](docs/운영안내.md) · [기존 플랫폼 연동](docs/통합플랫폼-연동.md) · [출시 점검](docs/출시점검.md) · [디자인 조사](docs/배치도-디자인-조사.md) · [통신 규약](CONTRACT.md)

## 처음 화면

**재수강 신청**은 통합플랫폼이 알려 준 매월 시작일부터 종료일까지만 나타납니다. 기간 밖이거나 일정을 확인할 수 없으면 아래 다섯 메뉴가 화면을 채웁니다. 운영자는 기기별로 메뉴를 끄거나 재수강 표시 기간을 더 좁힐 수 있습니다. 필수 연동이 없는 업무에는 **안내데스크** 표시와 위치 안내가 제공됩니다.

| 메뉴 | 처리 방식 |
|---|---|
| 환불 신청 | 통합플랫폼 수강 이력을 조회해 플랫폼 또는 관리 서버로 신청을 접수합니다. 환불금 지급은 별도 처리합니다. |
| 모바일카드 발급 | 회원관리 API의 문자 인증과 발급 결과를 확인합니다. |
| 주차 등록 | 회원과 입차 차량을 조회하고 주차관제 API에서 처리 결과를 받습니다. |
| 콤마 · 활동실 | 방명록을 저장합니다. 입장 기록과 활동실 예약은 각각 설정한 플랫폼과 예약 API를 사용합니다. |
| 시설 안내 | 5개 층의 공간 85곳과 출구 12곳을 3D로 탐색합니다. |

<p>
<img src="docs/screenshots/retake-window.png" width="32%" alt="접수 기간 중 재수강을 포함한 업무 여섯 가지">
<img src="docs/screenshots/kiosk-home.png" width="32%" alt="접수 기간 외의 메뉴 다섯 가지">
</p>

왼쪽은 테스트에서 일정을 제공한 화면이고 오른쪽은 일정이 없는 화면입니다. 접수일은 플랫폼에서 가져오며 캡처의 날짜를 기본값으로 쓰지 않습니다.

## 시설 안내

브라우저에서는 `kiosk.html`을 열어 미연동 상태의 화면을 확인할 수 있습니다. **시설 안내**를 누르면 기기가 설치된 층이 열립니다. 한 손가락으로 회전하고 두 손가락으로 확대·축소하거나 이동합니다. WebGL 2를 사용할 수 없는 환경에서는 평면도를 표시합니다.

**비상구 안내**는 현재 위치에서 시작해 복도와 문을 지나는 여러 경로를 화살표와 빛으로 표시합니다. 현장에서 확인한 경로만 활성화되며 출구를 누르면 해당 경로를 강조합니다. 단독 HTML과 미승인 기기는 출구 위치만 표시합니다.

<p>
<img src="docs/screenshots/kiosk-facility.png" width="30%" alt="원본에 기반한 1층 입체 배치도와 현재 위치">
<img src="docs/screenshots/routes.png" width="30%" alt="현장 확인 전에는 1층 출구 위치만 표시">
<img src="docs/screenshots/stack.png" width="30%" alt="유스나루 5개 층 펼쳐 보기">
</p>

**공간명 또는 초성으로 검색**에서 ‘ㅅㅇㅈ’을 입력한 다음 B2를 고르면 수영장 두 곳을 볼 수 있습니다. 검색 결과를 누르면 설치 위치에서 출발하는 경로가 열립니다. 수영장 이용객은 B1 수영장 입구까지 안내받고 B2 내부 위치를 볼 수 있습니다. 화장실과 계단이 여러 곳일 때는 지도와 목록에 같은 번호가 붙습니다. 다른 층을 살펴본 후 **내 위치**를 누르면 키오스크가 있는 층과 처음 각도로 돌아갑니다.

<p>
<img src="docs/screenshots/amenity.png" width="30%" alt="1층 화장실 두 곳을 구분하는 번호">
<img src="docs/screenshots/search.png" width="30%" alt="한글 초성 검색과 층 선택">
<img src="docs/screenshots/selected.png" width="30%" alt="엘리베이터를 선택한 3D 지도">
</p>


### 일반 공간 길찾기

지도, 목록, 편의시설 버튼 또는 검색에서 공간을 고릅니다. 같은 층은 파란 화살표가 현재 위치부터 목적지 입구까지 움직입니다. 다른 층은 엘리베이터와 계단 중 하나를 고르고 출발 층과 도착 층의 경로를 번갈아 볼 수 있습니다. 일반 길찾기 도중에도 **비상구 안내**를 누르면 설치 층의 비상구 화면으로 전환합니다. 일반 길찾기는 비상 대피용이 아닙니다.

<p>
<img src="docs/screenshots/walk.png" width="30%" alt="1층 세미나실 입구까지 가는 길">
<img src="docs/screenshots/depart.png" width="30%" alt="엘리베이터를 이용하는 출발 층">
<img src="docs/screenshots/arrive.png" width="30%" alt="2층 열린공연 나루까지 가는 길">
</p>

동선은 제공된 도면을 바탕으로 구성했습니다. 수영장, 내부 전용 공간과 출입문 정보가 부족한 일부 시설은 입구나 인접 복도까지 표시합니다. 현장 검수 전에는 [운영 안내](docs/운영안내.md)의 층별 확인 항목을 검토하세요.

## 운영자 콘솔

**배치도 관리 → 공통 출구 편집**에서 출구의 문, 종류, 이름, 방향을 같은 서버의 모든 기기에 동기화합니다. **기기별 위치 · 경로**에서 현재 위치를 지정한 뒤 **복도 따라 연결**로 경로를 만들고 경유점을 편집합니다. 현장에서 확인한 이동 경로만 공개합니다. **온라인 업데이트**에서는 앱과 화면 버전을 따로 관리합니다. ZIP 업로드 후 대상 기기를 선택하여 배포합니다. 아래 캡처는 로컬 점검용 장치에서 얻었습니다.

![공통 출구 관리](docs/screenshots/common.png)
![배치도 관리](docs/screenshots/editor.png)
![온라인 업데이트](docs/screenshots/updates.png)

## 소스에서 빌드하기

Windows x64와 .NET 10 SDK를 기준으로 합니다. 이미 빌드된 3D 번들이 포함되어 있습니다. 모델 렌더링을 변경할 때만 Node.js에서 `renderer` 폴더로 이동하여 `npm ci`와 `npm run build`를 차례로 실행합니다. 프로젝트 루트의 PowerShell에서 필요한 명령을 실행합니다.

```powershell
.\server\build.ps1
.\windows\build.ps1
.\staff\build.ps1
.\windows\pack-web.ps1 1.5.1
.\windows\pack-app.ps1
```

기존 설비를 업데이트할 때는 설정과 데이터를 백업하고 관리 서버를 교체한 후 앱 1.5.1, 화면 1.5.1 순으로 적용합니다. 앱이 연동 준비 상태와 재접수 기간을 제공하므로 두 패키지가 모두 필요합니다. 각 프로젝트의 dist 폴더를 통째로 사용합니다. 업데이트용 ZIP은 최초 설치에 쓰지 않습니다. 운영 설정은 각 PC의 배포 폴더에만 두고 공유 파일과 저장소에서 제외합니다.

## 테스트

Node.js, .NET 10 SDK와 Python 3 환경에서 실행합니다. tests/run.py는 임시 서버와 임의의 로컬 포트, 일회용 자격 증명을 사용합니다. 실기기와 외부 결제 서비스에 연결하지 않습니다. 실제 Windows 연동 코드를 분리해 접수 기간과 조회·등록 순서, 금액 불일치, 승인 후 저장 장애도 확인합니다.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/run.py
```

설치된 Chrome을 사용하려면 환경 변수 BROWSER_CHANNEL을 chrome으로 설정합니다. 앱 ZIP 시험을 포함하려면 KIOSK_APP_PACKAGE에 1.5.1 앱 ZIP의 경로를 지정합니다. 도면만 확인하려면 `node tests/plan.cjs`를 실행합니다.

## 코드 위치

| 경로 | 역할 |
|---|---|
| config/floors.js | 원본 방, 문, 벽, 층별 비상구와 공통 좌표 검사, 평면도와 경로 애니메이션 |
| config/walking.js | 일반 보행 경로, 층간 연결, 도면별 출입 예외와 애니메이션 |
| config/floor-guide.js | 방문객 터치 조작, 공간 검색과 비상구 선택 |
| renderer/scene.js | 원본 모델과 카메라, Three.js와 OrbitControls. 배포 번들은 kit/scene.bundle.js |
| kit/three.LICENSE.txt | Three.js 라이선스 |
| config/youth-center.js, kit/kiosk-runtime.js | 메뉴, 이용 절차와 실제 연동 조건 |
| windows/YouthPlatform.cs | 통합플랫폼 로그인, 공지와 일정, 회원 조회·재수강·환불·입장 처리 |
| [windows](windows/README.md) | WebView2 호스트, 연동, 로컬 기록, 업데이트 적용과 실행 확인 |
| [server](server/README.md) | 관리 API, 운영자 콘솔, 엔지니어 포털 |
| shared/ReleasePackage.cs | 서버와 키오스크가 함께 쓰는 배포 ZIP 검사 |
| [staff](staff/README.md) | 직원 PC 알림 |
