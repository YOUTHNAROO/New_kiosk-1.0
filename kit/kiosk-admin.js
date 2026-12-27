/* ==========================================================================
   KioskKit · 키오스크 관리자 화면 · 엔지니어 설정
   처음 화면의 센터 로고를 3초 안에 5번 → 관리자 PIN · 직원 QR → 관리자 설정 (운영에 쓰는 항목)
                                        → 엔지니어 QR(고정)       → 엔지니어 설정 (모든 항목 + 점검·업데이트·파일·로그·전원)
   eng: true 인 구역·칸은 엔지니어 설정에서만 보여요. 엔지니어 전용 도구는 kiosk-engineer.js 가 더함.
   저장소(store)는 kiosk-runtime.js 가 넘겨줌: 윈도우 앱에서만 사용.
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const { h, icon, ui } = KK;
  const RT = () => global.KioskRuntime;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const won = (n) => (Number(n) || 0).toLocaleString('ko-KR') + '원';
  const p2 = (n) => String(n).padStart(2, '0');
  const fmtTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '-' : `${d.getMonth() + 1}.${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const on = (s, path) => RT().getPath(s, path);

  /* 설정 화면 구성 — 항목을 더하려면 여기에 한 줄 추가 */
  const providers = [['seoulPay', '서울Pay+'], ['zeroPay', '제로페이']];
  const SECTIONS = [
    { id: 'basic', icon: 'home', title: '기본 정보', desc: '이 키오스크의 이름과 설치 위치예요. 설치 위치는 처음 화면 위쪽 로고 옆에 보여요.', fields: [
      { key: 'kiosk.location', label: '설치 위치', type: 'text', placeholder: '예: 1층 로비' },
      { key: 'kiosk.name', label: '키오스크 이름', type: 'text', help: '관리 웹 목록과 직원 호출 알림에 나오는 이름이에요.' },
      { key: 'kiosk.id', eng: true, label: '키오스크 ID', type: 'text', help: '관리 웹에서 이 키오스크를 구분해요. 영문·숫자·-만 쓰고 키오스크마다 달라야 해요.' },
      { key: 'screen.idleSeconds', eng: true, label: '입력이 없으면 처음 화면으로 (초)', type: 'number', digits: 3, help: '20–600초. 개인정보 보호를 위해 90초를 권장해요.' },
      { key: 'screen.resultSeconds', eng: true, label: '완료 화면에서 처음 화면으로 (초)', type: 'number', digits: 2, help: '3–60초. 기본 15초.' },
    ] },
    { id: 'menus', icon: 'grid', title: '메뉴 켜기·끄기', desc: '끈 메뉴는 처음 화면에서 빠지고 나머지 메뉴가 칸을 채워요.', menus: true },
    { id: 'server', eng: true, icon: 'gear', title: '관리 서버', desc: '광고·업데이트·환불 신청·직원 호출을 주고받는 센터 관리 서버예요.', fields: [
      { key: 'server.url', label: '관리 서버 주소', type: 'text', placeholder: 'https://kiosk.example.org', help: 'HTTPS 주소를 입력하세요. 같은 PC에서는 http://127.0.0.1:5300도 쓸 수 있어요. 비우면 서버 없이 이 키오스크만 동작해요.' },
      { key: 'server.deviceKey', label: '기기 인증 키', type: 'secret', help: '관리 서버 appsettings.json의 DeviceKey와 같은 값이에요.' },
    ], test: { target: 'server', label: '서버 연결 확인' } },
    { id: 'member', eng: true, icon: 'users', title: '회원 정보 연동', desc: '휴대폰 번호나 회원증으로 회원을 찾을 때 쓰는 센터 회원관리 시스템이에요.', fields: [
      { key: 'member.mode', label: '연동 방식', type: 'choice', options: [['platform', '통합플랫폼 (기존 키오스크와 같은 DB)'], ['api', '회원관리 API'], ['off', '사용 안 함']], help: '통합플랫폼: 서울시 청소년시설 통합플랫폼(짐어스) — 기존 키오스크가 쓰던 회원·수강·결제 DB예요. 회원증이 있는지·쓸 수 있는지(활성)는 회원 시스템이 확인해요. 사용 안 함이면 휴대폰 번호로 회원을 찾지 않고, 콤마는 가입·간편비밀번호 없이 방명록만 써요.' },
      { key: 'member.apiUrl', label: 'API 주소', type: 'text', placeholder: 'https://member.example.or.kr/api', showIf: (s) => s.member.mode === 'api' },
      { key: 'member.apiKey', label: 'API 인증 키', type: 'secret', showIf: (s) => s.member.mode === 'api' },
      { key: 'member.platform.url', label: '통합플랫폼 주소', type: 'text', placeholder: 'http://platform.youth.seoul.kr', showIf: (s) => s.member.mode === 'platform', help: '기존 주소가 HTTP이면 기관의 보호 회선에서만 사용하세요.' },
      { key: 'member.platform.basePath', label: 'API 경로', type: 'text', placeholder: '/be.asp/ty.youth', showIf: (s) => s.member.mode === 'platform' },
      { key: 'member.platform.centerId', label: '센터 ID', type: 'text', numeric: true, digits: 6, showIf: (s) => s.member.mode === 'platform', help: '시립마포청소년센터는 116이에요.' },
      { key: 'member.platform.apiKey', label: 'API 키', type: 'secret', kbd: 'en', showIf: (s) => s.member.mode === 'platform', help: '데이터 · 설정에서 Gymus.ini를 가져올 수 있어요. 주소나 센터를 바꿀 때는 키를 다시 등록하세요.' },
      { key: 'member.platform.write', label: '플랫폼에 저장 (결제·환불 신청·입장 기록)', type: 'toggle', showIf: (s) => s.member.mode === 'platform', help: '끄면 회원·강좌·공지만 읽고, 카드 결제는 숨겨요(안내데스크 문의). 업체(짐어스)와 저장 형식을 확인한 뒤 켜 주세요.' },
      { key: 'member.platform.autoCancel', label: '카드 취소 시 수강등록 자동 취소', type: 'toggle', showIf: (s) => s.member.mode === 'platform', help: '플랫폼 저장이 켜진 상태에서 전체 카드 취소가 확인되면 수강 취소를 요청합니다. 전용 연동 서버가 필요해요.' },
      { key: 'member.platform.cancelUrl', label: '수강 취소 전용 HTTPS 주소', type: 'text', kbd: 'en', showIf: (s) => s.member.mode === 'platform' && s.member.platform.autoCancel },
      { key: 'member.platform.cancelKey', label: '수강 취소 전용 인증 키', type: 'secret', kbd: 'en', showIf: (s) => s.member.mode === 'platform' && s.member.platform.autoCancel, help: '통합플랫폼 키와 별개입니다. 센터나 주소 변경 시 다시 입력하세요.' },
      { key: 'member.platform.spaceComma', label: '자유공간 상품 코드 · 콤마', type: 'text', numeric: true, digits: 20, showIf: (s) => s.member.mode === 'platform' },
      { key: 'member.platform.spaceRental', label: '자유공간 상품 코드 · 공간대여', type: 'text', numeric: true, digits: 20, showIf: (s) => s.member.mode === 'platform' },
      { key: 'member.platform.spaceGroup', label: '자유공간 상품 코드 · 청소년활동단', type: 'text', numeric: true, digits: 20, showIf: (s) => s.member.mode === 'platform' },
    ], test: { target: 'member', label: '회원 시스템 연결 확인' } },
    { id: 'memberCard', eng: true, icon: 'idcard', title: '회원증 연동', desc: '활동단 회원증과 콤마 모바일패스를 읽는 카드 리더예요.', fields: [
      { key: 'memberCard.mode', label: '연동 방식', type: 'choice', options: [['reader', '카드 리더'], ['off', '사용 안 함']], help: '사용 안 함이면 회원 확인에서 회원증 태그가 빠지고 휴대폰 번호만 받아요.' },
      { key: 'memberCard.input', label: '리더 종류', type: 'choice', options: [['keyboard', '키보드 입력식 USB 리더'], ['serial', '시리얼(COM) 리더'], ['app', '리더기 SDK']], showIf: (s) => s.memberCard.mode === 'reader', help: '대부분의 USB 카드 리더는 카드 번호를 키보드처럼 입력해요. 기존 키오스크의 바코드 리더는 시리얼(COM2 · 9600)이에요.' },
      { key: 'memberCard.port', label: '리더 포트', type: 'text', kbd: 'en', placeholder: 'COM2', showIf: (s) => s.memberCard.mode === 'reader' && s.memberCard.input === 'serial' },
      { key: 'memberCard.baud', label: '통신 속도 (bps)', type: 'choice', options: [[9600, '9600'], [19200, '19200'], [38400, '38400'], [57600, '57600'], [115200, '115200']], showIf: (s) => s.memberCard.mode === 'reader' && s.memberCard.input === 'serial' },
    ], test: { target: 'cardReader', label: '카드 읽기 시험' } },
    { id: 'groupDb', eng: true, icon: 'users', title: '활동단 회원 DB', desc: '활동단 회원증은 활동단 회원 DB에서 따로 확인해요. 없는 회원증·만료된 회원증이면 이유를 보여 주지 않고 \'안내데스크에 문의\' 안내만 나와요. 한 사람이 활동단 여러 곳에 소속되어 있으면 소속을 고르는 화면이 떠요.', fields: [
      { key: 'groupDb.mode', label: '연동 방식', type: 'choice', options: [['api', '활동단 회원 DB API'], ['off', '사용 안 함']], help: '사용 안 함이면 활동단 회원증도 회원 정보 연동(회원관리 시스템)에서만 찾아요.' },
      { key: 'groupDb.apiUrl', label: 'API 주소', type: 'text', placeholder: 'https://group.example.or.kr/api', showIf: (s) => s.groupDb.mode === 'api' },
      { key: 'groupDb.apiKey', label: 'API 인증 키', type: 'secret', showIf: (s) => s.groupDb.mode === 'api' },
    ], test: { target: 'groupDb', label: '활동단 회원 DB 연결 확인' } },
    { id: 'printer', eng: true, icon: 'printer', title: '프린터', desc: '결제 영수증을 뽑는 프린터예요. 윈도우에 설치된 프린터를 고르거나, COM 포트에 바로 연결해요.', fields: [
      { key: 'printer.enabled', label: '영수증 출력', type: 'toggle' },
      { key: 'printer.paperCheck', label: '용지 부족·소진 감지', type: 'toggle', showIf: (s) => s.printer.enabled, help: '30초마다, 출력 직전에 확인해요. 센서가 없는 프린터는 확인 불가로 표시돼요.' },
      { key: 'printer.connection', label: '연결', type: 'choice', options: [['driver', '윈도우 프린터'], ['serial', '시리얼(COM) 포트']], showIf: (s) => s.printer.enabled, help: '기존 키오스크의 영수증 프린터는 시리얼(COM1 · 115200)이에요.' },
      { key: 'printer.name', label: '프린터', type: 'printer', showIf: (s) => s.printer.enabled && s.printer.connection !== 'serial' },
      { key: 'printer.port', label: '프린터 포트', type: 'text', kbd: 'en', placeholder: 'COM1', showIf: (s) => s.printer.enabled && s.printer.connection === 'serial' },
      { key: 'printer.baud', label: '통신 속도 (bps)', type: 'choice', options: [[9600, '9600'], [19200, '19200'], [38400, '38400'], [57600, '57600'], [115200, '115200']], showIf: (s) => s.printer.enabled && s.printer.connection === 'serial' },
      { key: 'printer.feedLines', label: '자르기 전에 올릴 줄 수', type: 'number', digits: 2, showIf: (s) => s.printer.enabled && s.printer.connection === 'serial' },
      { key: 'printer.paperWidth', label: '용지 폭', type: 'choice', options: [[58, '58mm'], [80, '80mm']], showIf: (s) => s.printer.enabled },
      { key: 'printer.footer', label: '영수증 아래 문구', type: 'text', showIf: (s) => s.printer.enabled },
      { key: 'printer.logo', label: '영수증 맨 위 로고', type: 'toggle', showIf: (s) => s.printer.enabled, help: '센터 로고를 흑백으로 찍어요(색 부분은 검게 나와요). 다른 그림을 쓰려면 데이터 폴더(%LOCALAPPDATA%\\MapoKiosk)에 receipt-logo.png 를 넣어 주세요.' },
      { key: 'printer.business.name', label: '영수증 · 상호', type: 'text', showIf: (s) => s.printer.enabled, help: '영수증 맨 위 사업장 정보예요. 통합플랫폼 연동이면 플랫폼에 등록된 사업장 정보를 먼저 써요.' },
      { key: 'printer.business.number', label: '영수증 · 사업자번호', type: 'text', kbd: 'en', placeholder: '000-00-00000', showIf: (s) => s.printer.enabled },
      { key: 'printer.business.ceo', label: '영수증 · 대표자', type: 'text', showIf: (s) => s.printer.enabled },
      { key: 'printer.business.address', label: '영수증 · 주소', type: 'text', showIf: (s) => s.printer.enabled },
      { key: 'printer.business.tel', label: '영수증 · 전화', type: 'text', kbd: 'en', showIf: (s) => s.printer.enabled },
    ], test: { target: 'printer', label: '테스트 출력' }, custom: 'receiptPreview' },
    { id: 'card', icon: 'card', title: '카드 결제기', desc: '재수강 수강료를 받는 카드 결제기예요. 결제 대행사(VAN) 프로그램과 연결해요.', fields: [
      { key: 'card.mode', eng: true, label: '연결 방식', type: 'choice', options: [['niceDll', 'NICE 원본 DLL (32비트)'], ['niceVcat', 'NICE VCAT (HTTP)'], ['agent', '결제 에이전트'], ['off', '사용 안 함']], help: '사용 안 함이면 결제 방법에서 카드·지역화폐 카드가 사라져요.' },
      { key: 'card.signatureMode', label: '서명 방식', type: 'choice', options: [['screen', '화면 서명'], ['pad', '서명패드']], showIf: s => ['niceDll','niceVcat'].includes(s.card.mode),
        help: s => s.card.signatureMode === 'pad' ? 'NICE에 등록된 서명패드를 사용해요. 포트와 통신 속도를 먼저 확인해 주세요.' : 'NICE에서 서명을 요청할 때 키오스크 화면에 서명창이 떠요. 저장한 뒤 아래에서 서명 설정을 확인해 주세요.' },
      { key: 'card.vatPolicy', eng: true, label: 'NICE 부가세', type: 'choice', options: [['server', '플랫폼 금액만 사용'], ['item', '누락 시 강좌별 내세 계산']], showIf: (s) => ['niceDll','niceVcat'].includes(s.card.mode), help: '기관과 VAN사가 확인한 방식만 사용하세요.' },
      { key: 'card.cultureTerminalId', label: '문화비 전용 단말기 번호', type: 'secret', digits: 10, showIf: s => ['niceDll','niceVcat'].includes(s.card.mode) && !s.card.clearCultureTerminalId,
        help: s => (s.card.cultureTerminalRegistered ? '기기에 등록됨. ' : '') + '통합플랫폼 번호가 비어 있을 때 쓰는 영문·숫자 10자리입니다. 비워 두면 유지합니다.' },
      { key: 'card.clearCultureTerminalId', label: '기기 등록 번호 삭제', type: 'toggle', showIf: s => ['niceDll','niceVcat'].includes(s.card.mode) && s.card.cultureTerminalRegistered, help: '저장하면 기기에서 지웁니다. 플랫폼에 등록된 번호는 유지합니다.' },
      { key: 'card.cultureSplit', label: '문화비 전용 승인 · 분리 결제', type: 'toggle', showIf: s => ['niceDll','niceVcat'].includes(s.card.mode), help: '문화비 전용 단말기 번호와 플랫폼의 복수 승인 저장을 확인한 뒤 켜세요. 분리 결제는 일시불로 진행합니다.' },
      { key: 'card.agentUrl', eng: true, label: '결제 에이전트 주소', type: 'text', placeholder: 'http://127.0.0.1:8090', showIf: (s) => s.card.mode === 'agent' },
      { key: 'card.van', eng: true, label: 'VAN사', type: 'choice', showIf: (s) => s.card.mode === 'agent',
        options: [['KICC', '한국정보통신(KICC)'], ['NICE', 'NICE정보통신'], ['KIS', 'KIS정보통신'], ['KSNET', 'KSNET'], ['SMARTRO', '스마트로'], ['KOCES', '코세스(KOCES)'], ['JTNET', 'JTNet'], ['DAOU', '다우데이타'], ['ETC', '기타']] },
      { key: 'card.vanOther', eng: true, label: 'VAN사 이름', type: 'text', showIf: (s) => s.card.mode === 'agent' && s.card.van === 'ETC' },
      { key: 'card.terminalId', eng: true, label: '단말기 번호 (TID)', type: 'text', showIf: (s) => s.card.mode === 'agent' },
    ], test: { target: 'card', label: '결제기 연결 확인' } },
    { id: 'regional', icon: 'won', title: '지역화폐', desc: 'NICE 연결 기기에서 이용합니다. 지역화폐는 일시불로 결제하며 문화비가 포함된 강좌에는 표시하지 않습니다.', fields: [
      { key: 'card.localCard', label: '지역화폐 카드', type: 'toggle', help: 'NICE로 수납 가능한 가맹점만 켜세요. 카드 종류는 자동 판별하지 않습니다.' },
      { key: 'card.localTerminalId', label: '지역화폐 카드 단말기 번호', type: 'secret', digits: 10, showIf: s => s.card.localCard && !s.card.clearLocalTerminalId,
        help: s => s.card.localTerminalRegistered ? '등록됨. 비워 두면 유지합니다.' : '지역화폐 전용 번호가 있으면 영문·숫자 10자리를 입력하세요. 없으면 일반 단말기를 사용합니다.' },
      { key: 'card.clearLocalTerminalId', label: '지역화폐 전용 번호 삭제', type: 'toggle', showIf: s => s.card.localCard && s.card.localTerminalRegistered, help: '삭제 후에는 일반 단말기 번호를 사용합니다.' },
      ...providers.flatMap(([id, label]) => {
        const prefix = 'card.' + id + '.', showIf = s => s.card[id].enabled;
        return [
          { key: prefix+'enabled', label, type: 'toggle', help: '모바일 상품권 · 스캐너와 수납 에이전트 연결을 확인한 뒤 표시합니다.' },
          ...(id === 'zeroPay' ? [{ key:'card.zeroPayReader', label:'제로페이 승인·취소 방식', type:'choice', showIf,
            options:[['agent','외부 에이전트'],['reader','NICE 리더기'],['pad','NICE 서명패드']],
            help:'NICE 기기는 원본 DLL과 짐어스 전용 수납 연결이 모두 필요합니다.' }] : []),
          { key: prefix+'merchant', label: label+' 가맹점 ID', type: 'text', digits: 40, kbd: 'en', showIf },
          { key: prefix+'dealType', label: label+' 수납 구분', type: 'text', digits: 12, kbd: 'en', showIf,
            help: '짐어스 전표의 승인 구분을 입력하세요. 비워 두면 방문객에게 이 수단이 표시되지 않습니다.' },
          { key: prefix+'port', label: label+' 에이전트 포트', type: 'number', digits: 5, showIf, help: '이 PC의 127.0.0.1로만 연결합니다.' },
          { key: prefix+'key', label: label+' 연결 키', type: 'secret', digits: 64, showIf,
            help: s => (s.card[id].paired ? '등록됨. ' : '') + '에이전트와 공유하는 64자리 16진수 키입니다. 가맹점이나 포트 변경 시 다시 등록하세요.' },
        ];
      }),
    ] },
    { id: 'payments', icon: 'receipt', title: '결제 내역', desc: '카드·모바일 상품권의 승인을 취소할 수 있어요. 통합플랫폼의 수강 등록은 짐어스에서 별도로 취소하세요.', custom: 'payments' },
    { id: 'parking', icon: 'car', title: '주차 등록', desc: '회원증을 대면 회원 정보에 등록된 차량의 입차 기록을 주차관제 시스템에서 찾아 무료 주차를 바로 적용해요. 입차 기록이 없으면 차량 번호 뒤 4자리로 찾아요.', fields: [
      { key: 'parking.mode', eng: true, label: '연결 방식', type: 'choice', options: [['api', '주차관제 API'], ['off', '사용 안 함']] },
      { key: 'parking.apiUrl', eng: true, label: 'API 주소', type: 'text', placeholder: 'http://192.168.0.20:8080', showIf: (s) => s.parking.mode === 'api' },
      { key: 'parking.apiKey', eng: true, label: 'API 인증 키', type: 'secret', showIf: (s) => s.parking.mode === 'api' },
      { key: 'parking.memberMinutes', label: '회원 무료 주차 시간 (분)', type: 'number', digits: 4, help: '회원증으로 주차를 등록하면 입차 시각부터 이 시간만큼 무료예요. 예: 120 → 2시간' },
      { key: 'parking.showImage', label: '입차 사진 보여 주기', type: 'toggle', help: '주차관제 시스템이 입차 사진을 주면 차량 고르기·주차 완료 화면에 함께 보여요. 사진이 없는 차량은 그대로 글자만 보여요.' },
      { key: 'parking.feeText', label: '요금 안내 문구', type: 'text', help: '주차 등록을 마친 화면에 보여요.' },
    ], test: { target: 'parking', label: '주차관제 연결 확인' }, custom: 'parkingPhoto' },
    { id: 'comma', adminHidden: true, icon: 'sofa', title: '콤마 회원가입', desc: '휴대폰 번호로 처음 온 청소년은 키오스크에서 콤마 회원으로 가입하고 간편비밀번호 6자리를 만들어요.', fields: [
      { key: 'comma.maxAge', label: '콤마를 이용할 수 있는 나이 (만 나이, 이하)', type: 'number', digits: 2, help: '예: 24 → 만 24세까지 가입·입장하고, 만 25세부터는 새로 가입할 수 없고 기존 회원도 콤마에 들어갈 수 없어요(활동실 대여는 그대로). 9–29세로 정해요.' },
      { key: 'guardian.enabled', label: '보호자 연락처 받기', type: 'toggle', help: '켜면 아래 나이보다 어린 청소년은 가입할 때 보호자(부모님) 휴대폰 번호도 적어요. 보호자 번호는 \'내 정보 확인\' 화면에 보이지 않아요.' },
      { key: 'guardian.underAge', label: '보호자 연락처를 받는 나이 (만 나이, 미만)', type: 'number', digits: 2, help: '예: 15 → 만 15세 미만이면 보호자 번호를 받아요.', showIf: (s) => s.guardian.enabled !== false },
    ] },
    { id: 'survey', adminHidden: true, icon: 'memo', title: '콤마 설문', desc: '콤마에 들어갈 때 하루에 한 번 묻는 설문이에요. 질문·보기·순서를 바꾸면 저장한 뒤부터 적용돼요. 답은 방명록과 함께 관리 서버·구글 스프레드시트로 가요.', custom: 'survey', keys: ['comma.survey'] },
    { id: 'access', icon: 'shield', title: '이용 제한', desc: '콤마·활동실을 정한 시간 동안 막아요 (공사·대관·사용중지 등). 직원 QR로 키오스크에서 바로 막거나 풀 수도 있어요. 막아 둔 동안 콤마 입장을 받지 않고, 활동실은 그 시간에 예약할 수 없어요.', custom: 'access', keys: ['access.reasons', 'access.blocks'] },
    { id: 'staffQr', adminHidden: true, icon: 'idcard', title: '직원 QR', desc: '직원 QR을 대면 관리자 화면에 들어오고, 주차 메뉴에서 차량을 직접 등록하고, 콤마·활동실 메뉴에서 이용을 막거나 풀 수 있어요. QR 내용은 저장하지 않고 확인용 값(SHA-256)만 저장해요.', custom: 'staffQr', keys: ['staffQr.codes'] },
    { id: 'parkManual', icon: 'car', title: '주차 수동 등록', desc: '입차한 차량을 번호로 찾아 무료 주차를 바로 등록해요. 저장 버튼 없이 바로 주차관제에 등록돼요.', custom: 'parkManual' },
    { id: 'staff', icon: 'bell', title: '직원 호출', desc: '이용자가 \'직원 호출\'을 누르면 직원 PC에 알림이 떠요. 직원 PC에는 \'직원 알림\' 앱을 설치해요.', fields: [
      { key: 'staffCall.enabled', label: '직원 호출 사용', type: 'toggle' },
      { key: 'staffCall.url', eng: true, label: '호출을 보낼 주소', type: 'text', placeholder: '비우면 관리 서버로 보내요', help: '보통은 비워 두세요. 관리 서버가 직원 알림 앱이 켜진 모든 PC에 알려요.', showIf: (s) => s.staffCall.enabled },
      { key: 'staffCall.message', label: '호출 문구', type: 'text', showIf: (s) => s.staffCall.enabled },
    ], test: { target: 'staff', label: '테스트 호출 보내기' } },
    { id: 'refunds', icon: 'won', title: '환불 신청', desc: '이 키오스크에서 접수한 환불 신청이에요. 처리 상태는 관리 웹에서 바꿔요.', custom: 'refunds' },
    { id: 'system', icon: 'shield', title: '보안·정보', desc: '관리자 PIN과 앱 정보예요. 콤마 회원가입·콤마 설문·직원 QR·회원관리 시스템 연동은 관리 웹에서 설정해요. 앱 다시 시작·종료와 기기 점검은 엔지니어 설정에 있어요.', fields: [
      { key: 'screen.adminPin', label: '관리자 PIN 바꾸기', type: 'secret', numeric: true, digits: 4, placeholder: '눌러서 새 PIN 4자리 입력 (비워 두면 그대로)' },
    ], custom: 'system' },
  ];

  function validate(s) {
    const url = (v) => !v || /^https?:\/\/\S+$/i.test(v);
    if (!/^[A-Za-z0-9-]{2,32}$/.test(s.kiosk.id || '')) return ['basic', '키오스크 ID는 영문·숫자·-로 2–32자예요.'];
    if (!String(s.kiosk.location || '').trim()) return ['basic', '설치 위치를 적어 주세요.'];
    const idle = Number(s.screen.idleSeconds);
    if (!(idle >= 20 && idle <= 600)) return ['basic', '처음 화면으로 돌아가는 시간은 20–600초로 정해 주세요.'];
    { const r = Number(s.screen.resultSeconds == null ? 15 : s.screen.resultSeconds); if (!(r >= 3 && r <= 60)) return ['basic', '완료 화면 시간은 3–60초로 정해 주세요.']; }
    if (!url(s.server.url)) return ['server', '관리 서버의 HTTPS 주소를 확인하세요.'];
    if (['niceDll','niceVcat'].includes(s.card.mode)) s.card.van = 'NICE';
    for (const [id, label] of providers) {
      const p = s.card[id];
      if (p.enabled && !/^[A-Za-z0-9_-]{1,40}$/.test(p.merchant)) return ['regional', label + ' 가맹점 ID를 확인해 주세요.'];
      if (p.dealType && (!/^[A-Z0-9]{1,12}$/.test(p.dealType) || ['D1','SC','ZC','CC','KC'].includes(p.dealType))) return ['regional', label + ' 수납 구분을 확인해 주세요.'];
      if (p.key && (!/^[0-9a-fA-F]{64}$/.test(p.key) || /^0+$/.test(p.key))) return ['regional', label + ' 연결 키는 64자리 16진수입니다.'];
      if (!Number.isInteger(p.port) || p.port < 1024 || p.port > 65535) return ['regional', label + ' 포트는 1024부터 65535까지 입력해 주세요.'];
    }
    if (s.card.zeroPay.enabled && s.card.zeroPayReader === 'pad' && s.card.signatureMode === 'screen') return ['card', '제로페이 스캐너가 서명패드로 설정돼 있어요. 서명패드를 선택하거나 지역화폐에서 스캐너를 바꿔 주세요.'];
    if (s.card.zeroPay.enabled && s.card.zeroPayReader !== 'agent' && s.card.mode !== 'niceDll') return ['regional', '제로페이 직접 연결은 NICE 원본 DLL 방식에서만 사용할 수 있습니다.'];
    if (s.card.seoulPay.dealType && s.card.seoulPay.dealType === s.card.zeroPay.dealType) return ['regional', '서울Pay+와 제로페이의 수납 구분을 구별할 수 없습니다.'];
    if (s.card.clearLocalTerminalId) s.card.localTerminalId = '';
    if (s.card.localTerminalId && (!/^[a-zA-Z0-9]{10}$/.test(s.card.localTerminalId) || s.card.localTerminalId === '0000000000')) return ['regional', '지역화폐 단말기 번호는 영문·숫자 10자리로 입력해 주세요.'];
    if (s.card.clearCultureTerminalId) s.card.cultureTerminalId = '';
    if (s.card.cultureTerminalId && (!/^[a-zA-Z0-9]{10}$/.test(s.card.cultureTerminalId) || s.card.cultureTerminalId === '0000000000')) return ['card', '문화비 단말기 번호는 영문·숫자 10자리로 입력해 주세요.'];
    if (s.card.mode === 'agent' && (!s.card.agentUrl || !url(s.card.agentUrl))) return ['card', '결제 에이전트 주소를 http:// 로 적어 주세요.'];
    if (s.parking.mode === 'api' && (!s.parking.apiUrl || !url(s.parking.apiUrl))) return ['parking', '주차관제 API 주소를 http:// 로 적어 주세요.'];
    { const m = Number(s.parking.memberMinutes); if (!(m >= 10 && m <= 1440)) return ['parking', '회원 무료 주차 시간은 10–1440분으로 적어 주세요.']; }
    if (s.groupDb && s.groupDb.mode === 'api' && (!s.groupDb.apiUrl || !url(s.groupDb.apiUrl))) return ['groupDb', '활동단 회원 DB API 주소를 http:// 또는 https:// 로 적어 주세요.'];
    { const m = Number(s.comma && s.comma.maxAge != null ? s.comma.maxAge : 24); if (!(m >= 9 && m <= 29)) return ['comma', '콤마를 이용할 수 있는 나이는 만 9–29세로 적어 주세요.']; }
    if (s.guardian && s.guardian.enabled !== false) { const a = Number(s.guardian.underAge); if (!(a >= 1 && a <= 24)) return ['comma', '보호자 연락처를 받는 나이는 1–24세로 적어 주세요.']; }
    const reasons = (s.access && s.access.reasons) || [];
    if (reasons.length > 20) return ['access', '사유는 20개까지 만들 수 있어요.'];
    if (reasons.some((r) => !String(r || '').trim() || String(r).length > 20)) return ['access', '사유는 1–20자로 적어 주세요.'];
    for (const b of (s.access && s.access.blocks) || []) {
      if (!b.reason) return ['access', '막아 둔 것에 사유가 없어요.'];
      if (b.target === 'room' && !b.roomId) return ['access', '막을 활동실을 골라 주세요.'];
      if (b.to && new Date(b.to) <= new Date(b.from)) return ['access', '막는 시간의 끝이 시작보다 뒤여야 해요.'];
    }
    if (((s.staffQr && s.staffQr.codes) || []).some((x) => !String(x.name || '').trim() || String(x.name).length > 20)) return ['staffQr', '직원 이름은 1–20자로 적어 주세요.'];
    const sv = (s.comma && s.comma.survey) || [];
    if (sv.length > 10) return ['survey', '설문은 10개까지 만들 수 있어요.'];
    for (let i = 0; i < sv.length; i++) {
      const q = sv[i], n = `${i + 1}번 질문`;
      if (!String(q.title || '').trim()) return ['survey', `${n}의 내용을 적어 주세요.`];
      if (q.type !== 'text' && (q.options || []).length + (q.etc ? 1 : 0) < 2) return ['survey', `${n}에 보기를 2개 이상 적어 주세요.`];
      if ((q.options || []).length > 12) return ['survey', `${n}의 보기는 12개까지예요.`];
    }
    if (!url(s.staffCall.url)) return ['staff', '호출을 보낼 주소는 http:// 로 시작해야 해요.'];
    if (s.screen.adminPin && (!/^\d{4}$/.test(s.screen.adminPin) || ['1357','0000'].includes(s.screen.adminPin))) return ['system', '0000과 1357을 제외한 숫자 4자리를 입력하세요.'];
    if (s.menus && Object.keys(s.menus).length && Object.values(s.menus).every((v) => v === false)) return ['menus', '메뉴를 하나 이상 켜 주세요.'];
    if (s.member && s.member.mode === 'api' && (!s.member.apiUrl || !url(s.member.apiUrl))) return ['member', '회원관리 API 주소를 http:// 또는 https:// 로 적어 주세요.'];
    if (s.member && s.member.mode === 'platform') {
      const p = s.member.platform || {};
      if (!p.url || !url(p.url)) return ['member', '통합플랫폼 주소를 http:// 또는 https:// 로 적어 주세요.'];
      if (!/^\d{1,6}$/.test(String(p.centerId || ''))) return ['member', '센터 ID는 숫자로 적어 주세요 (마포 116).'];
      if (!/^\/[\w./-]*$/.test(p.basePath || '')) return ['member', 'API 경로는 /be.asp/ty.youth 처럼 /로 시작해요.'];
    }
    const com = (v) => /^COM\d{1,3}$/.test(String(v || ''));
    if (s.printer && s.printer.connection === 'serial' && !com(s.printer.port)) return ['printer', '프린터 포트는 COM1처럼 적어 주세요.'];
    if (s.printer && s.printer.connection === 'serial') { const n = Number(s.printer.feedLines); if (!(n >= 0 && n <= 20)) return ['printer', '자르기 전에 올릴 줄 수는 0–20이에요.']; }
    if (s.memberCard && s.memberCard.input === 'serial' && s.memberCard.mode === 'reader' && !com(s.memberCard.port)) return ['memberCard', '회원증 리더 포트는 COM2처럼 적어 주세요.'];
    if (s.card.mode === 'agent' && s.card.van === 'ETC' && !String(s.card.vanOther || '').trim()) return ['card', 'VAN사 이름을 적어 주세요.'];
    return null;
  }

  /* ---- 1단계: PIN 확인 ---------------------------------------------------- */
  function open(kiosk, store) {
    if (kiosk.layer.querySelector('.kka') || kiosk.layer.querySelector('.kka-auth')) return;
    // 관리자 PIN 또는 직원 QR (관리자 화면 '직원 QR'에 등록한 QR)
    let stop = () => {};
    const done = () => { stop(); scrim.remove(); };
    const byQr = async (code) => {
      // 엔지니어 QR(고정) → 엔지니어 설정, 직원 QR → 관리자 설정
      const e = store.verifyEngineer ? await store.verifyEngineer(code).catch(() => null) : null;
      if (e && e.ok) { done(); page(kiosk, store, null, null, 'engineer'); return; }
      const s = KK.staff ? await KK.staff.check(code,true) : null;
      if (!s) { kiosk.toast('등록된 직원 QR·엔지니어 QR이 아니에요.'); return; }
      done(); page(kiosk, store, null, s);
    };
    // 리더기가 없을 때: 엔지니어 코드를 글자판으로 입력
    const codeEntry = () => {
      let code = '';
      const shown = h('div', { class: 'kk-textdisp kka-codedisp' }, h('span', { class: 'kk-textdisp__ph' }, '엔지니어 QR에 적힌 코드'));
      const kb = ui.fullKeyboard({ mode: 'en', maxLength: 64, onChange: (t) => { code = t; KK.fill(shown, t ? [h('span', null, '•'.repeat(t.length))] : [h('span', { class: 'kk-textdisp__ph' }, '엔지니어 QR에 적힌 코드')]); } });
      KK.fill(modal, [h('h2', { class: 'kk-modal__title' }, '엔지니어 코드 입력'), h('p', { class: 'kk-modal__msg' }, '엔지니어 QR 아래에 적힌 코드를 눌러 주세요.'), shown, kb,
        h('div', { class: 'kk-modal__actions' },
          h('button', { class: 'kk-btn kk-btn--secondary', style: 'flex:1', onclick: done }, '닫기'),
          h('button', { class: 'kk-btn kk-btn--primary', style: 'flex:1', onclick: () => (code ? byQr(code.trim()) : kiosk.toast('코드를 눌러 주세요.')) }, '확인'))]);
      modal.classList.add('kka-codemodal');
    };
    const modal = h('div', { class: 'kk-modal', role: 'dialog', 'aria-modal': 'true' });
    const scrim = h('div', { class: 'kk-scrim kka-auth' }, modal);
    KK.fill(modal, [
      h('h2', { class: 'kk-modal__title' }, '관리자 확인'),
      h('p', { class: 'kk-modal__msg' }, '관리자 PIN 4자리를 누르거나 직원 QR·엔지니어 QR을 리더기에 대 주세요.'),
      h('div', { style: 'margin-top:32px' }, ui.numberPad({ length: 4, mask: true, onComplete: async (pin) => {
        try {
          const r = await store.verifyPin(pin);
          done();
          if (r && r.ok) page(kiosk, store, pin); else kiosk.toast((r && r.message) || 'PIN이 맞지 않아요.');
        } catch (e) { done(); kiosk.toast(e.message); }
      } })),
      h('button', { class: 'kka-codelink', onclick: codeEntry }, '엔지니어 코드 직접 입력'),
      h('div', { class: 'kk-modal__actions' }, h('button', { class: 'kk-btn kk-btn--secondary', style: 'flex:1', onclick: done }, '닫기'))]);
    kiosk.layer.append(scrim);
    stop = ui.listenCardReader(byQr);
  }

  /* ---- 2단계: 설정 화면 --------------------------------------------------- */
  async function page(kiosk, store, pin, staff, mode) {
    const R = RT();
    const eng = mode === 'engineer';
    // 엔지니어 설정: 운영 구역 + 연동·기기 구역 + 엔지니어 도구 / 관리자 설정: 운영 구역만
    // 콤마 회원가입·콤마 설문·직원 QR·회원관리 시스템 연동은 관리 웹에서 설정 (키오스크 관리자 설정에서는 뺌, 엔지니어 설정에는 있음)
    const sections = SECTIONS.filter((s) => eng || (!s.eng && !s.adminHidden)).concat(eng ? KK.admin.engineerSections || [] : []);
    let saved;
    try { saved = R.merge(R.defaultSettings(), await store.getSettings()); }
    catch (e) { kiosk.toast('설정을 불러오지 못했어요.'); return; }
    R.SECRETS.forEach((p) => R.setPath(saved, p, '')); // 비밀값은 화면에 보이지 않음 — 새 값만 입력
    let form = clone(saved);
    let current = eng && (KK.admin.engineerSections || []).length ? KK.admin.engineerSections[0].id : 'basic', printers = null, refunds = null, info = null, payments = null;
    const engState = {}; // 엔지니어 도구가 화면을 다시 그려도 남겨 둘 값
    const photo = { last4: '', pending: false, result: null }; // 입차 사진 시험
    const sq = { name: '', code: '', listening: false };          // 직원 QR 등록
    const ab = { editId: null, target: 'comma', fromDate: '', fromTime: '', toDate: '', toTime: '', open: false, reason: '' }; // 이용 제한 입력
    const pm = { last4: '', list: null, pick: null, minutes: null, pending: false, done: null }; // 주차 수동 등록
    let rooms = null;
    // 메뉴 켜기·끄기 칸은 이 키오스크의 메뉴 목록으로 만듦 (키가 없으면 켜진 것)
    const fieldsOf = (sec) => (sec.menus ? kiosk.services.map((sv) => ({ key: 'menus.' + sv.id, label: sv.label, type: 'toggle', defaultOn: true, help: sv.sub })) : sec.fields || []).filter((f) => eng || !f.eng);
    const results = {};
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const dirty = () => !same(form, saved);
    const secDirty = (sec) => fieldsOf(sec).concat((sec.keys || []).map((key) => ({ key }))).some((f) => !same(on(form, f.key), on(saved, f.key)));

    const nav = h('nav', { class: 'kka-nav', 'aria-label': '설정 메뉴' });
    const main = h('div', { class: 'kka-main' });
    const headInfo = h('span');
    const footMsg = h('p');
    const undoBtn = h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => { form = clone(saved); render(); } }, '되돌리기');
    const saveBtn = h('button', { class: 'kk-btn kk-btn--primary', onclick: () => save() }, '저장');
    // 숫자 입력칸(PIN·복귀 시간·무료 주차 시간)을 누르면 화면 아래에 뜨는 숫자 키패드
    const padHost = h('div', { class: 'kka-pad', hidden: true, role: 'group', 'aria-label': '숫자 키패드' });
    let padInput = null;
    function closePad() { if (padInput) padInput.classList.remove('is-editing'); padInput = null; padHost.hidden = true; }
    function openPad(input, label, max) {
      if (typeof closeKbd === 'function') closeKbd();
      if (padInput) padInput.classList.remove('is-editing');
      padInput = input;
      input.classList.add('is-editing');
      const put = (v) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
      const press = (k) => {
        const v = input.value;
        if (k === 'del') put(v.slice(0, -1));
        else if (k === 'clr') put('');
        else if (v.length < max) put(v + k);
      };
      KK.fill(padHost, [
        h('div', { class: 'kka-pad__head' }, h('strong', null, label), h('button', { class: 'kk-btn kk-btn--primary', onclick: closePad }, '완료')),
        h('div', { class: 'kk-keypad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clr', '0', 'del'].map((k) =>
          h('button', { class: 'kk-key' + (k.length > 1 ? ' kk-key--fn' : ''), 'aria-label': k === 'del' ? '한 글자 지우기' : k === 'clr' ? '전체 지우기' : k, onclick: () => press(k) },
            k === 'del' ? icon('backspace') : k === 'clr' ? '전체삭제' : k))),
      ]);
      padHost.hidden = false;
      requestAnimationFrame(() => input.scrollIntoView({ block: 'center' }));
    }

    // 글자 입력칸을 누르면 화면 아래에 뜨는 글자판 (한글·영문·숫자/기호) — 윈도우 터치 키보드를 쓰지 않음
    const kbdHost = h('div', { class: 'kka-pad kka-kbdhost', hidden: true, role: 'group', 'aria-label': '글자판' });
    let kbdInput = null;
    function closeKbd() { if (kbdInput) kbdInput.classList.remove('is-editing'); kbdInput = null; kbdHost.hidden = true; }
    function openKbd(input, label) {
      closePad();
      if (kbdInput) kbdInput.classList.remove('is-editing');
      kbdInput = input;
      input.classList.add('is-editing');
      const max = input.maxLength > 0 ? input.maxLength : 500;
      const ml = input.tagName === 'TEXTAREA';
      const kmode = input.dataset.kbdMode || (input.type === 'password' ? 'en' : undefined); // 칸마다 처음 글자판 (en·sym·ko)
      KK.fill(kbdHost, [
        h('div', { class: 'kka-pad__head' }, h('strong', null, label || '입력'), h('button', { class: 'kk-btn kk-btn--primary', onclick: closeKbd }, '완료')),
        ui.fullKeyboard({ value: input.value, maxLength: max, multiline: ml, mode: kmode,
          onChange: (t) => { input.value = t; input.dispatchEvent(new Event('input', { bubbles: true })); } }),
      ]);
      kbdHost.hidden = false;
      requestAnimationFrame(() => input.scrollIntoView({ block: 'center' }));
    }
    const labelOf = (el) => el.getAttribute('aria-label') || ((el.closest('.kka-field') || {}).querySelector ? ((el.closest('.kka-field').querySelector('.kka-label, .kka-help') || {}).textContent || '') : '') || el.placeholder || '입력';
    // 화면을 그릴 때마다 글자칸을 글자판으로 연결 (숫자칸은 이미 숫자 키패드)
    function armInputs(scope) {
      scope.querySelectorAll('input:not([readonly]):not([type=checkbox]):not([type=radio]), textarea:not([readonly])').forEach((el) => {
        el.readOnly = true; el.setAttribute('inputmode', 'none'); el.dataset.kbd = '1';
        el.addEventListener('click', () => openKbd(el, labelOf(el)));
      });
    }

    const root = h('div', { class: 'kka' + (eng ? ' kka--eng' : ''), role: 'dialog', 'aria-label': eng ? '엔지니어 설정' : '관리자 설정' },
      h('header', { class: 'kka-head' }, icon(eng ? 'shield' : 'gear'), h('h2', null, eng ? '엔지니어 설정' : '관리자 설정'), headInfo,
        h('button', { class: 'kka-close', onclick: () => close() }, icon('close'), '닫기')),
      h('div', { class: 'kka-body' }, nav, main),
      padHost, kbdHost,
      h('footer', { class: 'kka-foot' }, footMsg, undoBtn, saveBtn));

    // 5분 동안 손대지 않으면 자동으로 닫음 (관리자 화면이 열린 채 방치되지 않게)
    let idle;
    const idleMin = eng ? 15 : 5;
    const bump = () => { clearTimeout(idle); idle = setTimeout(() => { kiosk.toast(`${idleMin}분 동안 입력이 없어 ${eng ? '엔지니어' : '관리자'} 화면을 닫았어요.`); finish(); }, idleMin * 60 * 1000); };
    root.addEventListener('pointerdown', bump, true);
    root.addEventListener('keydown', bump, true);
    bump();

    function finish() { store.logout(); clearTimeout(idle); root.remove(); kiosk.home(); }
    async function close() {
      if (dirty() && !(await kiosk.confirm({ title: '저장하지 않고 닫을까요?', message: '바꾼 내용이 사라져요.', okLabel: '닫기', cancelLabel: '계속 고치기' }))) return;
      finish();
    }

    function chrome() {
      const navBtn = (sec) => h('button', { 'aria-current': sec.id === current ? 'page' : null, onclick: () => { current = sec.id; render(); main.scrollTop = 0; } },
        icon(sec.icon), sec.title, secDirty(sec) ? h('span', { class: 'kka-dot', title: '바뀐 내용 있음' }) : null);
      const group = (title, list) => (list.length ? [h('div', { class: 'kka-nav__group' }, title)].concat(list.map(navBtn)) : []);
      KK.fill(nav, eng
        ? [].concat(group('엔지니어 도구', sections.filter((s) => s.tool)), group('연동·기기', sections.filter((s) => s.eng && !s.tool)), group('운영', sections.filter((s) => !s.eng && !s.tool)))
        : sections.map(navBtn));
      const d = dirty();
      footMsg.textContent = d ? '저장하지 않은 변경이 있어요.' : '바꾼 뒤 저장을 눌러야 적용돼요.';
      footMsg.className = d ? 'is-dirty' : '';
      saveBtn.disabled = !d;
      undoBtn.disabled = !d;
      headInfo.textContent = `${saved.kiosk.id} · ${saved.kiosk.location}${staff ? ` · 직원 ${staff.name}` : ''}${eng ? ' · 엔지니어' : ''}`;
    }

    function render() {
      closePad(); closeKbd();
      const sec = sections.find((x) => x.id === current) || sections[0];
      const fields = fieldsOf(sec).filter((f) => !f.showIf || f.showIf(form));
      KK.fill(main, [
        h('h3', null, sec.title), h('p', { class: 'kka-desc' }, sec.desc),
        fields.length ? h('div', { class: 'kka-card' }, fields.map(fieldEl)) : null,
        sec.test && eng ? testRow(sec.test) : null,
        sec.id === 'card' && ['niceDll','niceVcat'].includes(form.card.mode) ? testRow({target:'signature',label:'서명 설정 확인'}) : null,
        ...providers.map(([id, label]) => sec.id === 'regional' && form.card[id].enabled ? testRow({target:id,label:label+' 연결 확인'}) : null),
        sec.id === 'printer' && form.printer.enabled && form.printer.paperCheck ? testRow({target:'paper',label:'용지 상태 확인'}) : null,
        sec.id === 'card' && ['niceDll','niceVcat'].includes(form.card.mode) && form.member.mode === 'platform' ? testRow({target:'platform',label:'단말기 등록 확인'}) : null,
        sec.custom === 'refunds' ? refundsEl() : null,
        sec.custom === 'receiptPreview' ? receiptPreviewEl() : null,
        sec.custom === 'payments' ? paymentsEl() : null,
        sec.custom === 'survey' ? surveyEl() : null,
        sec.custom === 'parkingPhoto' && eng ? parkingPhotoEl() : null,
        sec.custom === 'access' ? accessEl() : null,
        sec.custom === 'staffQr' ? staffQrEl() : null,
        sec.custom === 'parkManual' ? parkManualEl() : null,
        sec.custom === 'system' ? systemEl() : null,
        sec.render ? sec.render(env) : null,
      ]);
      armInputs(main);
      chrome();
    }

    function fieldEl(f) {
      const v = on(form, f.key);
      const id = 'kka-' + f.key.replace(/\./g, '-');
      const set = (val, rerender) => { if (f.key.startsWith('card.')) delete results.signature; R.setPath(form, f.key, val); if (rerender) render(); else chrome(); };
      const label = h('span', { class: 'kka-label', id: id + '-l' }, f.label);
      const help = f.help ? h('span', { class: 'kka-help' }, typeof f.help === 'function' ? f.help(form) : f.help) : null;
      if (f.type === 'toggle') {
        return h('div', { class: 'kka-toggle' }, h('div', { class: 'kka-field' }, label, help),
          h('button', { class: 'kka-switch', role: 'switch', 'aria-checked': String(f.defaultOn ? v !== false : !!v), 'aria-labelledby': id + '-l', onclick: () => set(!(f.defaultOn ? v !== false : !!v), true) }));
      }
      let ctl;
      if (f.type === 'choice') {
        ctl = h('div', { class: 'kka-seg', role: 'radiogroup', 'aria-labelledby': id + '-l' },
          f.options.map(([val, text]) => h('button', { role: 'radio', 'aria-pressed': String(v === val), 'aria-checked': String(v === val), onclick: () => set(val, true) }, text)));
      } else if (f.type === 'printer') {
        if (printers === null) store.printers().then((l) => { printers = l || []; render(); }, () => { printers = []; render(); });
        ctl = printers === null ? h('div', { class: 'kka-help' }, '프린터 목록을 불러오는 중…')
          : printers.length ? h('div', { class: 'kka-list', role: 'radiogroup', 'aria-labelledby': id + '-l' }, printers.map((p) =>
            h('button', { role: 'radio', 'aria-pressed': String(v === p), 'aria-checked': String(v === p), onclick: () => set(p, true) }, h('span', { class: 'kk-check', 'aria-hidden': 'true' }, icon('check')), p)))
          : h('div', { class: 'kka-empty' }, '설치된 프린터가 없어요. 윈도우에 프린터 드라이버를 먼저 설치해 주세요.');
        ctl = h('div', { class: 'kk-stack' }, ctl, h('div', { class: 'kka-test' },
          h('button', { class: 'kk-btn kk-btn--ghost', disabled: printers === null, onclick: () => { printers = null; render(); } }, icon('refresh'), '프린터 목록 새로고침'),
          h('span', { class: 'kka-result' }, '프린터를 새로 꽂거나 드라이버를 설치했으면 눌러 주세요.')));
      } else if (f.type === 'minutes') {
        // 숫자칸은 시스템 키보드 대신 아래 숫자 키패드로 입력
        ctl = h('div', { class: 'kka-row' }, f.parts.map(([k, text]) => h('label', { class: 'kka-field' }, h('span', { class: 'kka-help' }, text),
          h('input', { class: 'kka-input', type: 'text', inputmode: 'none', readonly: true, value: String((v || {})[k] == null ? '' : v[k]),
            onclick: (e) => openPad(e.currentTarget, `${f.label} · ${text}`, 4),
            oninput: (e) => { const o = Object.assign({}, on(form, f.key)); o[k] = Number(e.target.value); set(o); } }))));
      } else {
        const isNum = f.type === 'number' || f.numeric;
        ctl = h('input', {
          class: 'kka-input', id, type: f.type === 'secret' ? 'password' : 'text',
          inputmode: isNum ? 'none' : null, readonly: isNum ? true : null, maxlength: isNum ? String(f.digits || 4) : f.digits || null,
          onclick: isNum ? (e) => openPad(e.currentTarget, f.label, f.digits || 4) : null,
          autocomplete: 'off', spellcheck: 'false', 'aria-labelledby': id + '-l', 'aria-label': f.label,
          'data-kbd-mode': f.kbd || (f.type === 'secret' || /url|Url|kiosk.id|terminalId|vanOther/.test(f.key) ? 'en' : null),
          placeholder: f.placeholder || (f.type === 'secret' ? '바꾸려면 새 값 입력 (비워 두면 그대로)' : null),
          value: v == null ? '' : String(v),
          oninput: (e) => set(f.type === 'number' ? Number(e.target.value) : e.target.value),
        });
      }
      return h('div', { class: 'kka-field' }, label, ctl, help);
    }

    /* 숫자칸 (아래 숫자 키패드로 입력) */
    const numInput = (value, label, max, onval, placeholder) => h('input', { class: 'kka-input kka-input--short', type: 'text', inputmode: 'none', readonly: true, maxlength: String(max),
      placeholder: placeholder || '', value: value || '', 'aria-label': label, onclick: (e) => openPad(e.currentTarget, label, max), oninput: (e) => onval(e.target.value) });
    const p2a = (n) => String(n).padStart(2, '0');
    const ymd = (d) => `${d.getFullYear()}${p2a(d.getMonth() + 1)}${p2a(d.getDate())}`;
    const hm = (d) => `${p2a(d.getHours())}${p2a(d.getMinutes())}`;
    const toIso = (date, time) => {
      if (!/^\d{8}$/.test(date || '') || !/^\d{4}$/.test(time || '')) return null;
      const y = +date.slice(0, 4), mo = +date.slice(4, 6), d = +date.slice(6), hh = +time.slice(0, 2), mi = +time.slice(2);
      const dt = new Date(y, mo - 1, d, hh, mi);
      if (dt.getMonth() !== mo - 1 || dt.getDate() !== d || hh > 23 || mi > 59) return null;
      return KK.access.localIso(dt);
    };

    /* 이용 제한: 사유 목록 · 막아 둔 것 · 새로 막기/고치기 */
    function accessEl() {
      const A = () => form.access;
      const set = (fn, rerender = true) => { const a = clone(A()); fn(a); form.access = a; if (rerender) render(); else chrome(); };
      if (rooms === null) { rooms = []; Promise.resolve(kiosk.adapter.listRooms ? kiosk.adapter.listRooms() : []).then((l) => { rooms = l || []; render(); }, () => {}); }
      if (!ab.fromDate) { const n = new Date(); ab.fromDate = ymd(n); ab.fromTime = hm(n); ab.toDate = ymd(n); ab.toTime = '2100'; }
      const reasons = A().reasons || [];
      if (!ab.reason || !reasons.includes(ab.reason)) ab.reason = reasons[0] || '';
      const live = (A().blocks || []).filter((b) => !b.to || new Date(b.to) > new Date());
      const newReason = { v: '' };
      const reasonCard = h('div', { class: 'kka-card' },
        h('span', { class: 'kka-label' }, '사유'),
        h('span', { class: 'kka-help' }, '직원 QR 화면과 아래 \'새로 막기\'에서 고르는 사유예요. 글자를 고치면 바로 바뀌어요.'),
        reasons.map((r, i) => h('div', { class: 'kka-inline' },
          h('input', { class: 'kka-input', type: 'text', maxlength: '20', value: r, 'aria-label': `사유 ${i + 1}`, oninput: (e) => set((a) => { a.reasons[i] = e.target.value; }, false) }),
          h('button', { class: 'kk-btn kk-btn--danger', onclick: () => set((a) => { a.reasons.splice(i, 1); }) }, '삭제'))),
        h('div', { class: 'kka-inline' },
          h('input', { class: 'kka-input', type: 'text', maxlength: '20', placeholder: '새 사유 (예: 소독 중)', 'aria-label': '새 사유', oninput: (e) => { newReason.v = e.target.value; } }),
          h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => {
            const v = newReason.v.trim();
            if (!v) { kiosk.toast('새 사유를 적어 주세요.'); return; }
            if (reasons.includes(v)) { kiosk.toast('이미 있는 사유예요.'); return; }
            set((a) => { a.reasons = (a.reasons || []).concat([v]); });
          } }, '사유 추가')));
      const listCard = h('div', { class: 'kk-stack' },
        h('span', { class: 'kka-label' }, `막아 둔 것 ${live.length}건`),
        live.length ? live.map((b) => h('div', { class: 'kka-card kka-refund' },
          h('strong', null, `${KK.access.targetLabel(b)} · ${b.reason}`),
          h('span', { class: 'kka-pill kka-pill--' + (new Date(b.from) <= new Date() ? 'processing' : 'received') }, new Date(b.from) <= new Date() ? '막는 중' : '예정'),
          h('p', null, [KK.access.rangeLabel(b), b.by ? `등록 ${b.by}` : null].filter(Boolean).join(' · ')),
          h('div', { class: 'kka-actions', style: 'grid-column: 1 / -1' },
            h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => {
              const f = new Date(b.from), t = b.to ? new Date(b.to) : null;
              Object.assign(ab, { editId: b.id, target: b.target === 'comma' ? 'comma' : b.roomId, fromDate: ymd(f), fromTime: hm(f), toDate: t ? ymd(t) : ymd(f), toTime: t ? hm(t) : '2100', open: !t, reason: b.reason });
              render();
            } }, '고치기'),
            h('button', { class: 'kk-btn kk-btn--danger', onclick: async () => {
              if (!(await kiosk.confirm({ title: '이 제한을 풀까요?', message: `${KK.access.targetLabel(b)} · ${b.reason}. 저장을 눌러야 적용돼요.`, okLabel: '풀기', cancelLabel: '취소' }))) return;
              set((a) => { a.blocks = (a.blocks || []).filter((x) => x.id !== b.id); });
            } }, '풀기'))))
          : h('div', { class: 'kka-empty' }, '막아 둔 것이 없어요.'));
      const targets = [['comma', '콤마 전체']].concat((rooms || []).map((r) => [r.id, r.name]));
      const seg = (opts, cur, onpick) => h('div', { class: 'kka-seg', role: 'radiogroup' }, opts.map(([v, t]) =>
        h('button', { role: 'radio', 'aria-pressed': String(cur === v), 'aria-checked': String(cur === v), onclick: () => onpick(v) }, t)));
      const submit = () => {
        const from = toIso(ab.fromDate, ab.fromTime), to = ab.open ? '' : toIso(ab.toDate, ab.toTime);
        if (!from || (!ab.open && !to)) { kiosk.toast('날짜는 8자리(예: 20261114), 시간은 4자리(예: 1830)로 눌러 주세요.'); return; }
        if (to && new Date(to) <= new Date(from)) { kiosk.toast('끝나는 시간이 시작보다 뒤여야 해요.'); return; }
        if (to && new Date(to) <= new Date()) { kiosk.toast('이미 지난 시간이에요.'); return; }
        if (!ab.reason) { kiosk.toast('사유를 골라 주세요.'); return; }
        const room = (rooms || []).find((r) => r.id === ab.target);
        const rec = { target: ab.target === 'comma' ? 'comma' : 'room', roomId: ab.target === 'comma' ? '' : ab.target, roomName: room ? room.name : '', from, to, reason: ab.reason, by: staff ? staff.name : '관리자' };
        set((a) => {
          a.blocks = a.blocks || [];
          const i = a.blocks.findIndex((x) => x.id === ab.editId);
          if (i >= 0) a.blocks[i] = Object.assign({}, a.blocks[i], rec);
          else a.blocks.push(Object.assign({ id: 'BLK-' + Date.now().toString(36), createdAt: new Date().toISOString() }, rec));
        });
        kiosk.toast(ab.editId ? '고쳤어요. 저장을 눌러야 적용돼요.' : '추가했어요. 저장을 눌러야 적용돼요.');
        ab.editId = null; render();
      };
      const formCard = h('div', { class: 'kka-card' },
        h('span', { class: 'kka-label' }, ab.editId ? '막아 둔 것 고치기' : '새로 막기'),
        h('div', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '대상'), seg(targets, ab.target, (v) => { ab.target = v; render(); })),
        h('div', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '시작 (날짜 8자리 · 시간 4자리)'),
          h('div', { class: 'kka-inline' }, numInput(ab.fromDate, '시작 날짜', 8, (v) => { ab.fromDate = v; }, '20261114'), numInput(ab.fromTime, '시작 시간', 4, (v) => { ab.fromTime = v; }, '0900'))),
        h('div', { class: 'kka-toggle' }, h('span', { class: 'kka-label' }, '기한 없음 (다시 풀 때까지)'),
          h('button', { class: 'kka-switch', role: 'switch', 'aria-checked': String(ab.open), 'aria-label': '기한 없음', onclick: () => { ab.open = !ab.open; render(); } })),
        ab.open ? null : h('div', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '끝 (날짜 8자리 · 시간 4자리)'),
          h('div', { class: 'kka-inline' }, numInput(ab.toDate, '끝 날짜', 8, (v) => { ab.toDate = v; }, '20261114'), numInput(ab.toTime, '끝 시간', 4, (v) => { ab.toTime = v; }, '2100'))),
        h('div', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '사유'), reasons.length ? seg(reasons.map((r) => [r, r]), ab.reason, (v) => { ab.reason = v; render(); }) : h('span', { class: 'kka-help' }, '먼저 사유를 추가해 주세요.')),
        h('div', { class: 'kka-actions' },
          ab.editId ? h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => { ab.editId = null; render(); } }, '고치기 취소') : null,
          h('button', { class: 'kk-btn kk-btn--secondary', onclick: submit }, ab.editId ? '고친 내용 넣기' : '막기 추가')));
      return h('div', { class: 'kk-stack' }, listCard, formCard, reasonCard);
    }

    /* 직원 QR: 리더기로 읽거나 QR 내용을 직접 입력해 등록 (SHA-256 값만 저장) */
    function staffQrEl() {
      const list = () => (form.staffQr && form.staffQr.codes) || [];
      const setList = (l) => { form.staffQr = Object.assign({}, form.staffQr, { codes: l }); render(); };
      const addCode = async (code) => {
        const name = sq.name.trim();
        if (!name) { kiosk.toast('직원 이름을 먼저 적어 주세요.'); return; }
        if (String(code || '').trim().length < 6) { kiosk.toast('QR 내용이 너무 짧아요. 6자 이상이어야 해요.'); return; }
        const hash = await KK.staff.hash(code);
        if (!hash) { kiosk.toast('이 화면에서는 QR을 등록할 수 없어요.'); return; }
        if (list().some((x) => x.hash === hash)) { kiosk.toast('이미 등록된 QR이에요.'); return; }
        setList(list().concat([{ id: 'SQ-' + Date.now().toString(36), name, hash, createdAt: new Date().toISOString() }]));
        sq.name = ''; sq.code = '';
        kiosk.toast(`${name} 직원 QR을 넣었어요. 저장을 눌러야 적용돼요.`); render();
      };
      const scan = () => {
        if (sq.listening) return;
        if (!sq.name.trim()) { kiosk.toast('직원 이름을 먼저 적어 주세요.'); return; }
        if (document.activeElement) document.activeElement.blur();
        sq.listening = true; render();
        let timer = null;
        const stop = KK.ui.listenCardReader((code) => { clearTimeout(timer); stop(); sq.listening = false; addCode(code); });
        timer = setTimeout(() => { stop(); sq.listening = false; kiosk.toast('15초 동안 QR이 읽히지 않았어요.'); render(); }, 15000);
      };
      return h('div', { class: 'kk-stack' },
        h('div', { class: 'kka-card' },
          h('span', { class: 'kka-label' }, '직원 QR 넣기'),
          h('label', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '직원 이름'),
            h('input', { class: 'kka-input', type: 'text', maxlength: '20', value: sq.name, placeholder: '예: 홍길동', oninput: (e) => { sq.name = e.target.value; } })),
          h('div', { class: 'kka-test' },
            h('button', { class: 'kk-btn kk-btn--ghost', disabled: sq.listening, onclick: scan }, icon('qr'), '리더기로 QR 읽기'),
            h('span', { class: 'kka-result' }, sq.listening ? '지금 직원 QR을 리더기에 대 주세요… (15초)' : '직원증 QR이나 직원용으로 만든 QR을 리더기에 대면 돼요.')),
          h('label', { class: 'kka-field' }, h('span', { class: 'kka-help' }, '또는 QR 내용을 직접 입력'),
            h('div', { class: 'kka-inline' },
              h('input', { class: 'kka-input', type: 'password', autocomplete: 'off', value: sq.code, placeholder: 'QR에 담긴 문구 (6자 이상)', oninput: (e) => { sq.code = e.target.value; } }),
              h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => addCode(sq.code) }, '넣기'))),
        ),
        h('span', { class: 'kka-label' }, `등록된 직원 QR ${list().length}개`),
        list().length ? list().map((x) => h('div', { class: 'kka-card kka-refund' },
          h('strong', null, x.name || '직원'),
          h('span', { class: 'kka-pill kka-pill--done' }, '사용 중'),
          h('p', null, `등록 ${fmtTime(x.createdAt)} · 확인값 ${String(x.hash).slice(0, 8)}…`),
          h('div', { class: 'kka-actions', style: 'grid-column: 1 / -1' },
            h('button', { class: 'kk-btn kk-btn--danger', onclick: async () => {
              if (!(await kiosk.confirm({ title: `${x.name} 직원 QR을 지울까요?`, message: '저장을 누르면 이 QR로는 더 이상 들어올 수 없어요.', okLabel: '지우기', cancelLabel: '취소' }))) return;
              setList(list().filter((y) => y.id !== x.id));
            } }, '지우기'))))
          : h('div', { class: 'kka-empty' }, '등록된 직원 QR이 없어요.'));
    }

    /* 주차 수동 등록: 차량 번호 뒤 4자리 → 입차 차량 고르기 → 무료 시간 → 등록 (바로 적용) */
    function parkManualEl() {
      const MINS = [60, 120, 180, 240, 480];
      const hrs = (m) => [m >= 60 ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' ');
      if (pm.minutes == null) pm.minutes = Number((form.parking || {}).memberMinutes) || 120;
      const find = async () => {
        if (!/^\d{4}$/.test(pm.last4)) { kiosk.toast('차량 번호 뒤 4자리를 눌러 주세요.'); return; }
        closePad(); pm.pending = true; pm.list = null; pm.pick = null; pm.done = null; render();
        try { pm.list = (await kiosk.adapter.findVehicles(pm.last4)) || []; }
        catch (e) { pm.list = []; kiosk.toast(e.message); }
        pm.pending = false; render();
      };
      const register = async () => {
        const v = pm.pick;
        if (!v) { kiosk.toast('등록할 차량을 골라 주세요.'); return; }
        if (!(await kiosk.confirm({ title: `${v.plate} 차량을 등록할까요?`, message: `입차 ${v.inAt}부터 ${hrs(pm.minutes)} 무료로 등록해요.`, okLabel: '등록', cancelLabel: '취소' }))) return;
        try {
          const r = await kiosk.busy(kiosk.adapter.registerParking({ vehicle: v, purpose: { id: 'admin', title: `관리자 등록${staff ? ` (${staff.name})` : ''}`, minutes: pm.minutes } }), '주차를 등록하는 중');
          pm.done = `${v.plate} · ${r.until}까지 무료로 등록했어요.`; pm.pick = null;
        } catch (e) { kiosk.toast(e.message || '등록하지 못했어요.'); }
        render();
      };
      return h('div', { class: 'kk-stack' },
        h('div', { class: 'kka-card' },
          h('span', { class: 'kka-label' }, '차량 번호 뒤 4자리'),
          h('div', { class: 'kka-test' }, numInput(pm.last4, '차량 번호 뒤 4자리', 4, (v) => { pm.last4 = v; }, '예: 3456'),
            h('button', { class: 'kk-btn kk-btn--ghost', disabled: pm.pending, onclick: find }, icon('car'), '입차 기록 찾기'),
            pm.pending ? h('span', { class: 'kka-result' }, '찾는 중…') : null),
          pm.list ? (pm.list.length ? h('div', { class: 'kka-list', role: 'radiogroup', 'aria-label': '입차 차량' }, pm.list.map((v) =>
            h('button', { role: 'radio', class: 'kka-vehicle', 'aria-pressed': String(pm.pick === v), 'aria-checked': String(pm.pick === v), onclick: () => { pm.pick = v; render(); } },
              v.image ? h('img', { src: v.image, alt: '' }) : h('span', { class: 'kk-check', 'aria-hidden': 'true' }, icon('car')),
              h('span', null, h('strong', null, v.plate), h('small', null, `입차 ${v.inAt}${v.desc ? ' · ' + v.desc : ''}`)))))
            : h('div', { class: 'kka-empty' }, `입차 기록이 없어요 (뒤 4자리 ${pm.last4}).`)) : null),
        pm.pick ? h('div', { class: 'kka-card' },
          h('span', { class: 'kka-label' }, '무료 시간'),
          h('div', { class: 'kka-seg', role: 'radiogroup' }, MINS.map((m) => h('button', { role: 'radio', 'aria-pressed': String(pm.minutes === m), 'aria-checked': String(pm.minutes === m), onclick: () => { pm.minutes = m; render(); } }, hrs(m)))),
          h('div', { class: 'kka-actions' }, h('button', { class: 'kk-btn kk-btn--primary', onclick: register }, `${pm.pick.plate} 무료 주차 등록`))) : null,
        pm.done ? h('div', { class: 'kka-test' }, h('span', { class: 'kka-result is-ok' }, icon('checkBold'), pm.done)) : null);
    }

    /* 입차 사진 시험: 차량 번호 뒤 4자리로 입차 기록을 찾아 사진이 오는지 봄 (저장 전 입력값으로) */
    function parkingPhotoEl() {
      const run = async () => {
        if (!/^\d{4}$/.test(photo.last4)) { kiosk.toast('차량 번호 뒤 4자리를 눌러 주세요.'); return; }
        closePad();
        photo.pending = true; photo.result = null; render();
        try {
          photo.result = await store.test('parkingImage', form, { last4: photo.last4 });
        } catch (e) { photo.result = { ok: false, message: e.message, vehicles: [] }; }
        photo.pending = false; render();
      };
      const r = photo.result;
      const input = h('input', { class: 'kka-input kka-input--short', type: 'text', inputmode: 'none', readonly: true, maxlength: '4', placeholder: '예: 3456', value: photo.last4,
        'aria-label': '차량 번호 뒤 4자리', onclick: (e) => openPad(e.currentTarget, '입차 사진 시험 · 차량 번호 뒤 4자리', 4), oninput: (e) => { photo.last4 = e.target.value; } });
      return h('div', { class: 'kka-card' },
        h('div', { class: 'kka-field' }, h('span', { class: 'kka-label' }, '입차 사진 시험'),
          h('span', { class: 'kka-help' }, '입차한 차량 번호 뒤 4자리로 입차 기록을 찾아, 주차관제 시스템이 입차 사진을 주는지 확인해요. 저장하기 전에 지금 입력한 값으로 시험해요.')),
        h('div', { class: 'kka-test' }, input,
          h('button', { class: 'kk-btn kk-btn--ghost', disabled: photo.pending, onclick: run }, icon('car'), '입차 사진 확인'),
          photo.pending ? h('span', { class: 'kka-result' }, '확인하는 중…')
            : r ? h('span', { class: 'kka-result ' + (r.ok ? 'is-ok' : 'is-err') }, icon(r.ok ? 'checkBold' : 'alert'), r.message || '') : null),
        r && r.vehicles && r.vehicles.length ? h('div', { class: 'kka-photos' }, r.vehicles.map((v) => h('figure', null,
          v.image ? h('img', { src: v.image, alt: `${v.plate} 입차 사진` }) : h('div', { class: 'kka-photos__none' }, '사진 없음'),
          h('figcaption', null, `${v.plate} · 입차 ${v.inAt}`)))) : null);
    }

    /* 콤마 설문 편집: 질문 · 답하는 방식 · 보기(한 줄에 하나) · 기타 칸 · 건너뛰기 · 순서 */
    function surveyEl() {
      const list = () => form.comma.survey;
      const TYPES = [['single', '하나 고르기'], ['multi', '여러 개 고르기'], ['text', '글로 쓰기']];
      const edit = (fn, rerender) => { const l = clone(list()); fn(l); form.comma.survey = l; if (rerender) render(); else chrome(); };
      const move = (i, d) => edit((l) => { const [q] = l.splice(i, 1); l.splice(i + d, 0, q); }, true);
      const remove = async (i) => {
        if (!(await kiosk.confirm({ title: `${i + 1}번 질문을 지울까요?`, message: '저장하기 전까지는 되돌리기로 살릴 수 있어요.', okLabel: '지우기', cancelLabel: '취소' }))) return;
        edit((l) => l.splice(i, 1), true);
      };
      const sw = (isOn, label, onclick) => h('div', { class: 'kka-toggle' }, h('span', { class: 'kka-label' }, label),
        h('button', { class: 'kka-switch', role: 'switch', 'aria-checked': String(isOn), 'aria-label': label, onclick }));
      const card = (q, i) => h('div', { class: 'kka-card kka-q' },
        h('div', { class: 'kka-q__head' }, h('strong', null, `${i + 1}번 질문`),
          h('button', { class: 'kk-btn kk-btn--ghost', disabled: i === 0, onclick: () => move(i, -1) }, '위로'),
          h('button', { class: 'kk-btn kk-btn--ghost', disabled: i === list().length - 1, onclick: () => move(i, 1) }, '아래로'),
          h('button', { class: 'kk-btn kk-btn--danger', onclick: () => remove(i) }, '삭제')),
        h('label', { class: 'kka-field' }, h('span', { class: 'kka-label' }, '질문'),
          h('input', { class: 'kka-input', type: 'text', maxlength: '60', value: q.title || '', autocomplete: 'off', oninput: (e) => edit((l) => { l[i].title = e.target.value; }) })),
        h('div', { class: 'kka-field' }, h('span', { class: 'kka-label' }, '답하는 방식'),
          h('div', { class: 'kka-seg', role: 'radiogroup' }, TYPES.map(([v, text]) => h('button', { role: 'radio', 'aria-pressed': String((q.type || 'single') === v), 'aria-checked': String((q.type || 'single') === v),
            onclick: () => edit((l) => { l[i].type = v; if (v === 'text') l[i].etc = false; }, true) }, text)))),
        q.type === 'text' ? null : h('label', { class: 'kka-field' }, h('span', { class: 'kka-label' }, '보기 (한 줄에 하나)'),
          h('textarea', { class: 'kka-input kka-input--area', rows: '5', autocomplete: 'off', spellcheck: 'false',
            oninput: (e) => edit((l) => { l[i].options = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); }) }, (q.options || []).join('\n')),
          h('span', { class: 'kka-help' }, '보기는 12개까지예요. \'기타\'는 아래 스위치로 켜요.')),
        q.type === 'text' ? null : sw(!!q.etc, '\'기타\' 보기 (직접 쓰기)', () => edit((l) => { l[i].etc = !l[i].etc; }, true)),
        sw(q.optional !== false, '건너뛰기 허용', () => edit((l) => { l[i].optional = l[i].optional === false; }, true)));
      return h('div', { class: 'kk-stack' },
        list().length ? list().map(card) : h('div', { class: 'kka-empty' }, '설문이 없어요. 콤마에 들어갈 때 질문 없이 바로 입장해요.'),
        h('div', { class: 'kka-actions' },
          h('button', { class: 'kk-btn kk-btn--secondary', disabled: list().length >= 10, onclick: () => edit((l) => l.push({ id: 'q' + Date.now().toString(36), title: '', type: 'single', options: [], etc: false, optional: true }), true) }, '질문 추가'),
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: async () => {
            if (await kiosk.confirm({ title: '기본 설문으로 되돌릴까요?', message: '구글 폼 콤마 방명록과 같은 4개 질문으로 바뀌어요.', okLabel: '되돌리기', cancelLabel: '취소' })) edit((l) => { l.splice(0, l.length, ...clone(R.defaultSettings().comma.survey)); }, true);
          } }, '기본 설문으로')));
    }

    function testRow(t) {
      const r = results[t.target];
      const run = async () => {
        if (t.target === 'cardReader') { results[t.target] = { pending: true, message: '지금 회원증을 리더기에 대 주세요… (15초)' }; render(); results[t.target] = await readCardTest(); render(); return; }
        results[t.target] = { pending: true }; render();
        try { const res = await store.test(t.target, form); results[t.target] = { ok: !!(res && res.ok), message: (res && res.message) || '' }; }
        catch (e) { results[t.target] = { ok: false, message: e.message }; }
        render();
      };
      const btn = h('button', { class: 'kk-btn kk-btn--ghost', disabled: !!(r && r.pending), onclick: run }, icon('refresh'), t.label);
      const out = !r ? h('span', { class: 'kka-result' }, t.target === 'signature' ? '저장한 서명 방식을 기기에 적용하고 설정을 확인해요. 결제는 진행하지 않아요.' : '저장하기 전에 지금 입력한 값으로 시험할 수 있어요.')
        : r.pending ? h('span', { class: 'kka-result' }, r.message || '확인하는 중…')
          : h('span', { class: 'kka-result ' + (r.ok ? 'is-ok' : 'is-err') }, icon(r.ok ? 'checkBold' : 'alert'), r.message || (r.ok ? '정상이에요.' : '실패했어요.'));
      return h('div', { class: 'kka-test' }, btn, out);
    }

    /* 회원증 리더 시험: 15초 안에 카드를 대면 읽힌 번호(일부 가림)를 보여 줌 */
    function readCardTest() {
      const mode = form.memberCard.mode;
      if (mode === 'off') return Promise.resolve({ ok: false, message: '회원증 연동을 사용 안 함으로 해 두었어요.' });
      return new Promise((resolve) => {
        let timer = null;
        const stop = KK.ui.listenCardReader((id) => {
          clearTimeout(timer); stop();
          resolve({ ok: true, message: `카드를 읽었어요: ${id.slice(0, 4)}••••${id.slice(-2)} (${id.length}자리)` });
        });
        timer = setTimeout(() => { stop(); resolve({ ok: false, message: '15초 동안 카드가 읽히지 않았어요. 리더 연결과 리더 종류를 확인해 주세요.' }); }, 15000);
      });
    }

    /* 결제 내역 · 결제 취소 */
    function paymentsEl() {
      if (payments === null) {
        Promise.resolve(store.payments ? store.payments() : []).then((l) => { payments = l || []; render(); }, () => { payments = []; render(); });
        return h('div', { class: 'kka-empty' }, '불러오는 중…');
      }
      const ST = { approved: ['결제됨', 'done'], cancelled: ['취소됨', 'rejected'] };
      // 회원관리 시스템 반영 상태 (결제 취소 뒤)
      const SYNC = { done: ['회원 시스템 반영됨', 'done'], failed: ['회원 시스템 반영 실패', 'rejected'], off: ['회원 시스템 연동 안 함', 'received'], pending: ['회원 시스템 알리는 중', 'processing'],
        manual: ['통합플랫폼 취소 필요', 'rejected'], waiting: ['나머지 승인 취소 대기', 'processing'],
        unconfirmed: ['수강 취소 미확인', 'rejected'] };
      const verifyVoucher = async (p) => {
        try {
          const r = await kiosk.busy(KK.native.call('payment.verifyVoucher', { id: p.id }, 60000), '통합플랫폼 전표를 대조하는 중');
          kiosk.toast(r.message);
        } catch (e) { kiosk.toast(e.message || '수납을 확인하지 못했습니다. 재결제하지 말고 짐어스 내역을 확인하세요.'); }
        payments = null; render();
      };
      const cancel = async (p) => {
        const ok = await kiosk.confirm({ title: `${won(p.amount)} 결제를 취소할까요?`, message: `${p.item} · 승인번호 ${p.approvalNo}. `
          + (p.scanOnRefund ? '원승인 때 사용한 제로페이 결제 수단을 준비하고 단말기에서 코드를 다시 읽어 주세요. ' : providers.some(([id]) => id === p.paymentMethod) ? '원승인 상품권의 결제를 취소합니다. ' : '결제기에서 카드를 넣으라고 나오면 결제한 카드를 넣어 주세요. ')
          + (p.split ? '선택한 승인 한 건만 취소합니다. 같은 거래번호의 다른 승인도 확인하세요. ' : '') + (p.platform ? (saved.member.platform?.autoCancel && saved.member.platform.write && p.platformSaved && ['card','local'].includes(p.paymentMethod)
            ? '전체 카드 취소가 확인되면 이 거래의 수강등록도 취소 요청합니다. 처리 결과를 꼭 확인하세요.'
            : '카드 취소와 별도로 짐어스에서 수강등록 취소를 확인하세요.') : '취소하면 회원관리 시스템에도 알려요.'), okLabel: '결제 취소', cancelLabel: '닫기' });
        if (!ok) return;
        try { const r = await kiosk.busy(store.cancelPayment(p.id), p.scanOnRefund ? '원결제 수단의 코드를 NICE 스캐너에 보여 주세요.' : '결제를 취소하는 중'); kiosk.toast((r && r.message) || '결제를 취소했어요.'); }
        catch (e) { kiosk.toast(e.message || '결제를 취소하지 못했어요.'); }
        payments = null; render();
      };
      const reprint = async (p) => {
        try { const r = await kiosk.busy(KK.native.call('payment.reprint', { id: p.id }), '영수증을 출력하는 중'); kiosk.toast(r && r.printed ? '영수증을 다시 출력했어요.' : '프린터로 보내지 못했어요. 프린터를 확인해 주세요.'); }
        catch (e) { kiosk.toast(e.message || '영수증을 출력하지 못했어요.'); }
      };
      const resync = async (p) => {
        if (p.platform && !(await kiosk.confirm({ title: '수강 취소 요청을 다시 보낼까요?', message: '카드는 다시 취소하지 않습니다. 짐어스에서 처리 상태를 먼저 확인하세요. 같은 거래의 수강등록 전체에 적용됩니다.', okLabel: '수강 취소 요청', cancelLabel: '닫기' }))) return;
        try { const r = await kiosk.busy(store.resyncPayment(p.id), '회원관리 시스템에 알리는 중'); kiosk.toast((r && r.message) || '알렸어요.'); }
        catch (e) { kiosk.toast(e.message || '알리지 못했어요.'); }
        payments = null; render();
      };
      return h('div', { class: 'kk-stack' },
        h('div', { class: 'kka-test' },
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => { payments = null; render(); } }, icon('refresh'), '새로고침'),
          h('span', { class: 'kka-result' }, `${payments.length}건`)),
        payments.length ? payments.map((p) => {
          const st = p.cancelPending ? ['취소 상태 확인 필요', 'rejected'] : ST[p.status] || ST.approved;
          return h('div', { class: 'kka-card kka-refund' },
            h('strong', null, `${p.item || '-'} · ${won(p.amount)}`),
            h('span', null, h('span', { class: 'kka-pill kka-pill--' + st[1] }, st[0]),
              p.status === 'cancelled' && SYNC[p.memberSync] ? h('span', { class: 'kka-pill kka-pill--' + SYNC[p.memberSync][1] }, p.platform && p.memberSync === 'done' ? '수강 취소 완료' : SYNC[p.memberSync][0]) : null),
            h('p', null, [fmtTime(p.approvedAt), p.memberName, p.method, p.installment > 1 ? `할부 ${p.installment}개월` : null, `승인번호 ${p.approvalNo}`,
              p.receiptNo ? `${p.platform ? '거래번호' : '접수번호'} ${p.receiptNo}` : null, p.platform && p.status === 'approved' && p.platformSaved === false ? '통합플랫폼 수납 미확인 · 재결제 금지' : null,
              p.platform && p.status === 'approved' && p.platformSaved === true ? '통합플랫폼 수납 확인' : null,
              p.cancelledAt ? `취소 ${fmtTime(p.cancelledAt)}` : null, p.memberSyncMessage && p.memberSync !== 'done' ? p.memberSyncMessage : null].filter(Boolean).join(' · ')),
            h('div', { class: 'kka-actions', style: 'grid-column: 1 / -1' },
              p.canVerifyVoucher && KK.native?.available ? h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => verifyVoucher(p) }, icon('refresh'), '수납 전표 재조회') : null,
              p.receipt && (KK.native && KK.native.available) ? h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => reprint(p) }, icon('printer'), '영수증 다시 출력') : null,
              p.status === 'approved' && !p.cancelPending ? h('button', { class: 'kk-btn kk-btn--danger', onclick: () => cancel(p) }, '결제 취소')
                : p.platform && p.status === 'cancelled' && ['unconfirmed','pending'].includes(p.memberSync)
                  ? h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => resync(p) }, '수강 취소 다시 요청')
                : p.memberSync === 'failed' ? h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => resync(p) }, '회원관리 시스템에 다시 알리기') : null));
        }) : h('div', { class: 'kka-empty' }, '아직 이 키오스크에서 받은 결제가 없어요.'));
    }

    /* 영수증 미리보기: 지금 입력한 프린터 설정(용지 폭·사업장 정보·아래 문구)으로 점검용 출력물을 그림 (윈도우 앱) */
    let preview = null;
    function receiptPreviewEl() {
      if (!(KK.native && KK.native.available)) return h('div', { class: 'kka-help' }, '영수증 미리보기는 윈도우 앱에서 볼 수 있어요.');
      const show = async () => {
        try { const r = await kiosk.busy(KK.native.call('device.receiptPreview', { settings: form }), '영수증을 그리는 중'); preview = r.image; render(); }
        catch (e) { kiosk.toast(e.message || '미리보기를 만들지 못했어요.'); }
      };
      return h('div', { class: 'kka-card' },
        h('div', { class: 'kka-test' },
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: show }, icon('printer'), preview ? '미리보기 다시 그리기' : '영수증 미리보기'),
          h('span', { class: 'kka-result' }, '종이를 쓰지 않고 영수증 모양을 확인해요.')),
        preview ? h('img', { src: preview, alt: '영수증 미리보기', style: 'display:block;max-width:100%;margin:16px auto 0;border:1px solid var(--kk-line);border-radius:8px' }) : null);
    }

    function refundsEl() {
      if (refunds === null) {
        store.refunds().then((l) => { refunds = l || []; render(); }, () => { refunds = []; render(); });
        return h('div', { class: 'kka-empty' }, '불러오는 중…');
      }
      const STATUS = { received: '접수', processing: '처리 중', done: '환불 완료', rejected: '반려' };
      return h('div', { class: 'kk-stack' },
        h('div', { class: 'kka-test' },
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => { refunds = null; render(); } }, icon('refresh'), '새로고침'),
          h('span', { class: 'kka-result' }, `${refunds.length}건`)),
        refunds.length ? refunds.map((r) => h('div', { class: 'kka-card kka-refund' },
          h('strong', null, `${(r.program && r.program.name) || '-'} · ${won(r.amount || r.fee || 0)}`),
          h('span', { class: 'kka-pill kka-pill--' + (STATUS[r.status] ? r.status : 'received') }, STATUS[r.status] || '접수'),
          h('p', null, [fmtTime(r.createdAt), r.member && (r.member.name || r.member.masked), r.reason, r.bank ? `${r.bank} ••••${r.accountLast4 || ''}` : '', `접수번호 ${r.receiptNo}`].filter(Boolean).join(' · '),
            r.memo ? h('br') : null, r.memo ? `메모: ${r.memo}` : null)))
          : h('div', { class: 'kka-empty' }, '아직 이 키오스크에서 접수한 환불 신청이 없어요.'));
    }

    function systemEl() {
      if (info === null) { info = {}; store.info().then((i) => { info = i || {}; render(); }, () => {}); }
      const row = (k, v) => [h('dt', null, k), h('dd', null, v == null || v === '' ? '-' : String(v))];
      const ask = async (o, fn) => { if (await kiosk.confirm(o)) fn().catch((e) => kiosk.toast(e.message)); };
      return h('div', { class: 'kk-stack' },
        h('div', { class: 'kka-card' }, h('dl', { class: 'kka-dl' },
          row('앱 버전', info.version), row('화면 버전', info.webVersion), row('PC 이름', info.machine),
          row('관리 서버', info.server), row('마지막 서버 연결', info.lastSync), row('로그 폴더', info.logFolder))),
        h('div', { class: 'kka-actions' },
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => store.reload() }, '화면 새로고침'),
          eng ? null : h('span', { class: 'kka-help', style: 'flex: 2 1 400px; align-self: center' }, '앱 다시 시작·종료, 기기 점검, 업데이트는 엔지니어 설정(엔지니어 QR)에서 해요.'),
          !eng ? null : h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => ask({ title: '앱을 다시 시작할까요?', message: '10초쯤 화면이 꺼졌다 켜져요.', okLabel: '다시 시작', cancelLabel: '취소' }, () => store.restart()) }, '앱 다시 시작'),
          !eng ? null : h('button', { class: 'kk-btn kk-btn--danger', onclick: () => ask({ title: '앱을 종료할까요?', message: '종료하면 키오스크 화면이 꺼지고 윈도우 바탕화면이 보여요.', okLabel: '종료', cancelLabel: '취소' }, () => (eng ? store.eng('power', { action: 'appQuit' }) : pin ? store.quit(pin) : Promise.reject(new Error('앱 종료는 관리자 PIN으로 들어왔을 때만 할 수 있어요.')))) }, '앱 종료')));
    }

    async function save() {
      if (form.access) form.access.blocks = (form.access.blocks || []).filter((b) => !b.to || new Date(b.to) > new Date()); // 끝난 제한은 지움
      const bad = validate(form);
      if (bad) { current = bad[0]; render(); kiosk.toast(bad[1]); return; }
      saveBtn.disabled = true;
      try {
        const res = await store.saveSettings(form);
        if (res && res.ok === false) throw new Error(res.message || '저장하지 못했어요.');
        if (form.screen.adminPin) pin = form.screen.adminPin;
        const applied = R.merge(form, (res && res.settings) || {});
        R.SECRETS.forEach((p) => R.setPath(applied, p, ''));
        R.apply(applied); // 화면에 바로 반영 (설치 위치·복귀 시간·주차 무료 시간)
        saved = clone(applied);
        form = clone(applied);
        kiosk.toast('저장했어요.');
      } catch (e) { kiosk.toast(e.message || '저장하지 못했어요.'); }
      render();
    }

    // 엔지니어 도구(kiosk-engineer.js)에 넘기는 값
    const env = {
      root, kiosk, store, R, h, icon, ui, eng, staff, state: engState, results, fmtTime, clone,
      get form() { return form; }, set form(v) { form = v; },
      get saved() { return saved; },
      render, chrome, openPad, closePad, openKbd, closeKbd, numInput: (...a) => numInput(...a), testRow: (t) => testRow(t),
      readCardTest: () => readCardTest(), parkingPhotoEl: () => parkingPhotoEl(),
      finish: () => finish(), goto: (id) => { current = id; render(); main.scrollTop = 0; },
    };

    kiosk.layer.append(root);
    kiosk.emit('screen', { screen: 'admin' });
    render();
  }

  KK.admin = Object.assign(KK.admin || {}, { open, page, SECTIONS, validate });
})(window);
