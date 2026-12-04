/* ==========================================================================
   목업 어댑터 (시연용 가짜 데이터)
   실제 운영 시 이 객체와 같은 함수 이름으로 기관 회원·수강 관리 서버를 호출하는
   어댑터를 만들어 KioskKit.create({ adapter }) 에 넘기면 됩니다.
   시연 규칙: 휴대폰 끝 4자리 0000 → 회원 없음, 1111 → 콤마 입실 중인 회원
              차량번호 0000 → 차량 없음
   ========================================================================== */
(function (global) {
  'use strict';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad2 = (n) => String(n).padStart(2, '0');
  const hhmm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const addMin = (t, m) => { const [a, b] = t.split(':').map(Number); const x = a * 60 + b + m; return `${pad2(Math.floor(x / 60) % 24)}:${pad2(x % 60)}`; };
  const minTime = (a, b) => (a < b ? a : b);
  const stamp = () => { const d = new Date(); return `${d.getFullYear() % 100}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`; };
  const won = (n) => (n === 0 ? '무료' : n.toLocaleString('ko-KR') + '원');

  /* 접수 일정 — 센터 '온라인·오프라인 접수 운영' 배너 기준
     재접수 매월 20–25일 · 신규접수 매월 26일–익월 7일 · 월–금 07–20시, 토 09–18시 (공휴일엔 변동) */
  const ENROLL = {
    target: '12월반',
    re: '11.20(금)–11.25(수)',
    fresh: '11.26(목)–12.7(월)',
    rule: '재접수 매월 20일–25일 · 신규접수 매월 26일–익월 7일',
    hours: '월–금 07:00–20:00 · 토 09:00–18:00',
  };
  function enrollCheck(d = new Date()) {
    const t = (global.KioskKit && global.KioskKit.platformInfo && global.KioskKit.platformInfo.retake) || {};
    const s = Number(t.startDay) || 20, e = Number(t.endDay) || 25; // 통합플랫폼 재등록 기간 (기존 키오스크: 매월 20–25일)
    const day = d.getDate(), wd = d.getDay(), m = d.getHours() * 60 + d.getMinutes();
    const inWindow = day >= s && day <= e;
    const inHours = (wd >= 1 && wd <= 5 && m >= 7 * 60 && m < 20 * 60) || (wd === 6 && m >= 9 * 60 && m < 18 * 60);
    const message = !inWindow ? `지금은 재접수 기간이 아니에요. 재접수는 매월 ${s}일–${e}일이에요.`
      : !inHours ? '지금은 접수 시간이 아니에요. 월–금 07:00–20:00, 토 09:00–18:00에 신청할 수 있어요.' : '';
    return { inWindow, inHours, open: inWindow && inHours, message, startDay: s, endDay: e };
  }

  /* 이번 달(11월반) 수강 → 다음 달(12월반) 재접수 대상 */
  const RETAKE = [
    { id: 'P-DANCE-B', name: '방송댄스 기초', prev: '11월반 수강 중', next: '12월반', start: '12.1(화)', when: '12.1(화)–12.31(목) · 화·목 16:00–17:30', fee: 30000, left: 4, cap: 15 },
    { id: 'P-CODE', name: '코딩으로 만드는 게임', prev: '11월반 수강 중', next: '12월반', start: '12.2(수)', when: '12.2(수)–12.30(수) · 수 15:00–17:00', fee: 0, left: 1, cap: 12 },
    { id: 'P-UKE', name: '우쿨렐레 앙상블', prev: '11월반 수강 중', next: '12월반', start: '12.3(목)', when: '12.3(목)–12.31(목) · 목 18:00–19:30', fee: 20000, left: 0, cap: 10 },
    { id: 'P-COOK', name: '청소년 요리교실', prev: '11월반 수강 중', next: '12월반', start: '12.5(토)', when: '12.5(토)–12.26(토) · 토 10:00–12:00', fee: 45000, left: 7, cap: 12, note: '재료비 포함' },
  ];

  /* 현재 수강·신청 내역 (환불 대상) — 월 단위 반 */
  const ENROLLED = [
    { id: 'E-1031', name: '방송댄스 중급', term: '11월반', when: '11.10(화)–12.3(목) · 화·목 17:00–18:30', fee: 40000, done: 2, total: 8, paidBy: '신용카드', months: 1 },
    { id: 'E-1044', name: '드로잉 클래스', term: '12월반', when: '12.5(토) 개강 · 토 10:00–12:00', fee: 25000, done: 0, total: 4, paidBy: '체크카드', months: 1, paidToday: true },
    { id: 'E-0987', name: '통기타 기초', term: '11월반', when: '11.4(수)–11.25(수) · 수 16:00–17:30', fee: 30000, done: 2, total: 4, paidBy: '지역화폐', months: 1, requested: true },
    { id: 'E-1002', name: '진로탐색 캠프', term: '11월', when: '11.28(토) 1일', fee: 0, done: 0, total: 1, paidBy: '-', months: 1 },
  ];
  /* 통합플랫폼 코드 (기존 키오스크 로그의 Refund_Reason_List · common_code_list H26 과 같은 값) */
  const REFUND_REASONS = [['01', '개인사유'], ['02', '감면혜택'], ['03', '서비스불만족'], ['04', '결제방법변경'], ['99', '기타']].map(([id, title]) => ({ id, title }));
  const BANKS = [['07', '국민은행'], ['19', '우리은행'], ['88', '신한은행'], ['81', '하나은행'], ['15', '농협중앙회'], ['17', '농협회원조합'], ['05', '기업은행'],
    ['90', '카카오뱅크'], ['89', '케이뱅크'], ['92', '토스뱅크'], ['71', '우체국'], ['37', '새마을금고'], ['39', '신협중앙회'], ['11', '수협중앙회'], ['03', '산업은행'],
    ['21', 'SC제일은행'], ['23', '한국씨티은행'], ['25', '대구은행'], ['27', '부산은행'], ['29', '광주은행'], ['31', '제주은행'], ['33', '전북은행'], ['35', '경남은행'], ['41', '상호저축은행']].map(([id, title]) => ({ id, title }));
  /* 처음 화면 공지 (통합플랫폼 search_notice) — 시연에서는 비워 둠 */
  const NOTICES = [];

  /* 예시 환불 규정 — 기관 규정에 맞게 이 함수만 바꾸면 됩니다 */
  function refundQuote(e) {
    if (e.fee === 0) return { amount: 0, rule: '무료 프로그램', ok: false };
    const r = e.done / e.total;
    if (e.done === 0) return { amount: e.fee, rule: '개강 전 · 전액 환불', ok: true };
    if (r < 1 / 3) return { amount: Math.floor((e.fee * 2) / 3 / 10) * 10, rule: '1/3 경과 전 · 2/3 환불', ok: true };
    if (r < 1 / 2) return { amount: Math.floor(e.fee / 2 / 10) * 10, rule: '1/2 경과 전 · 1/2 환불', ok: true };
    return { amount: 0, rule: '1/2 경과 후 · 환불 불가', ok: false };
  }

  const CLOSE = '21:00';

  /* 시연 입차 사진 — 실제로는 주차관제 시스템의 입차 카메라 사진 (data URL 또는 주소) */
  function entryPhoto(plate, inAt, color) {
    const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" font-family="Noto Sans KR, sans-serif">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#46506A"/><stop offset="1" stop-color="#232838"/></linearGradient></defs>
<rect width="640" height="400" fill="url(#s)"/><path d="M0 300H640V400H0z" fill="#2B303E"/>
<path d="M30 400L230 300M610 400L410 300" stroke="#E8C547" stroke-width="6" opacity=".55"/>
<path d="M205 182L247 112H393L435 182z" fill="${color}"/><path d="M224 177L257 124H383L416 177z" fill="#A9C1D6"/>
<rect x="148" y="172" width="344" height="146" rx="40" fill="${color}"/>
<rect x="168" y="212" width="74" height="28" rx="12" fill="#FFF6C8"/><rect x="398" y="212" width="74" height="28" rx="12" fill="#FFF6C8"/>
<rect x="262" y="216" width="116" height="24" rx="6" fill="#2A2E38"/>
<rect x="246" y="260" width="148" height="42" rx="6" fill="#FFFFFF" stroke="#111" stroke-width="3"/>
<text x="320" y="290" font-size="25" font-weight="800" text-anchor="middle" fill="#111">${plate}</text>
<rect x="164" y="306" width="52" height="34" rx="8" fill="#111"/><rect x="424" y="306" width="52" height="34" rx="8" fill="#111"/>
<rect width="640" height="46" fill="#000" opacity=".5"/>
<text x="18" y="31" font-size="21" fill="#FFF">입차 ${day} ${inAt} · 정문 카메라</text>
<text x="622" y="31" font-size="21" font-weight="700" text-anchor="end" fill="#FFD34D">시연 사진</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /* 콤마 방명록 — 하루 1인 1작성 (시연: 휴대폰 끝 1111 은 오늘 이미 쓴 회원) */
  const guestbook = [];
  const authCodes = new Map(); // 휴대폰 인증 요청
  const today = () => new Date().toDateString();
  const wroteToday = (key) => guestbook.some((g) => g.key === key && g.day === today());
  /** YYYYMMDD → 만 나이 */
  function ageOf(birth) {
    const y = +birth.slice(0, 4), m = +birth.slice(4, 6), d = +birth.slice(6, 8), now = new Date();
    return now.getFullYear() - y - (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d) ? 1 : 0);
  }
  /* 시연 회원 ------------------------------------------------------------
     회원증: DEMO-GROUP → 활동단 회원증(김하늘, 활동단 2곳, 등록 차량 12가 3456 — 입차 기록 있음)
             DEMO-COMMA → 콤마 모바일패스(이서준, 등록 차량 45나 0000 — 입차 기록 없음)
             DEMO-EXPIRED → 만료된 회원증 · 그 밖의 번호 → 없는 회원증 (둘 다 '안내데스크 문의')
     휴대폰: 끝 0000 → 처음 온 번호(회원가입) · 그 밖 → 기존 회원 김하늘(간편비밀번호 123456)
             끝 2222 → 활동단이 아닌 회원 · 끝 1111 → 오늘 방명록을 이미 쓴 회원
             끝 2525 → 콤마 이용 나이(만 24세)를 넘은 기존 회원 박도윤(간편비밀번호 123456)
             끝 3333 → 한 번호에 회원 두 명 (김하늘 · 이서준) → 이름 고르기
     회원번호: M-2024-0318(김하늘) · C-2025-1107(이서준) · C-2019-0505(박도윤) — 시연 키패드는 숫자만 → 20240318 · 20251107 · 20190505 */
  const PEOPLE = {
    group: { id: 'M-2024-0318', name: '김하늘', gender: '여자', birth: '20110318', grade: '중학교 3학년', phone: '01012345678', status: 'active', vehicle: '12가 3456',
      groups: [{ id: 'G-07', name: '댄스 동아리 STEP UP' }, { id: 'G-12', name: '밴드 동아리 소리울' }] },
    adult: { id: 'C-2019-0505', name: '박도윤', gender: '남자', birth: '20000505', grade: '', phone: '01025252525', status: 'active', vehicle: '', groups: [] },
    comma: { id: 'C-2025-1107', name: '이서준', gender: '남자', birth: '20120905', grade: '중학교 2학년', phone: '01024682468', status: 'active', vehicle: '45나 0000', groups: [] },
  };
  const CARD_HELP = '사용할 수 없는 회원증이에요. 1층 안내데스크에 문의해 주세요.';
  const registered = new Map();                                   // 이번 실행에서 키오스크로 가입한 회원 (휴대폰 → 회원)
  const pins = new Map([['M-2024-0318', '123456'], ['C-2025-1107', '123456'], ['C-2019-0505', '123456']]);
  const person = (p, key, cardType, extra) => Object.assign({}, p, {
    key, cardType, age: ageOf(p.birth),
    masked: p.name[0] + '*' + p.name.slice(2),
    phoneMasked: `010-••••-${p.phone.slice(-4)}`,
    guestbookToday: wroteToday(key),
  }, extra || {});

  /* 활동실 (활동단 전용 · 당일 예약 · 30분 단위) */
  const ROOMS = [
    { id: 'dance-a', name: '댄스연습실 A', floor: '3층', capacity: 20, icon: 'users', equipment: '전신 거울 · 음향 장비' },
    { id: 'dance-b', name: '댄스연습실 B', floor: '3층', capacity: 10, icon: 'users', equipment: '전신 거울 · 블루투스 스피커' },
    { id: 'band', name: '밴드합주실', floor: '3층', capacity: 8, icon: 'mic', equipment: '드럼 · 앰프 · 키보드' },
    { id: 'record', name: '녹음실', floor: '3층', capacity: 4, icon: 'mic', equipment: '마이크 · 오디오 인터페이스' },
  ];
  const ROOM_OPEN = '10:00', ROOM_CLOSE = '21:00';
  const slotList = () => { const out = []; for (let m = 600; m + 30 <= 1260; m += 30) out.push(`${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`); return out; };
  const roomBooked = {
    'dance-a': ['14:00', '14:30', '15:00', '15:30', '19:00', '19:30'],
    'dance-b': ['16:00', '16:30'],
    band: ['10:00', '10:30', '11:00', '11:30', '17:00', '17:30', '18:00', '18:30'],
    record: slotList(), // 시연: 오늘 마감
  };
  const todayLabel = () => { const d = new Date(); return `${d.getMonth() + 1}.${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
  const freeSlots = (id) => { const now = hhmm(new Date()); return slotList().filter((t) => t >= now && !roomBooked[id].includes(t)); };
  const durLabel = (m) => [m >= 60 ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' ') || '0분';

  const MockAdapter = {
    /* 회원 찾기 — 회원증은 '있는지·활성인지'를 여기(회원 시스템 쪽)에서 확인하고,
       아니면 이유를 밝히지 않고 같은 안내만 돌려줌 */
    async findMember({ phone, cardId, memberNo }) {
      await wait(650);
      if (memberNo) {
        const p = Object.values(PEOPLE).find((x) => x.id === memberNo || x.id.replace(/\D/g, '') === memberNo);
        return p ? person(p, p.id, null) : null;
      }
      if (phone && phone.endsWith('3333')) {
        return { candidates: [PEOPLE.group, PEOPLE.comma].map((p) => ({ id: p.id, name: p.name[0] + '*' + p.name.slice(2), phoneMasked: `010-••••-${phone.slice(-4)}`, birthYear: p.birth.slice(0, 4) })) };
      }
      if (cardId) {
        const p = cardId === 'DEMO-GROUP' || cardId === 'DEMO-CARD' ? PEOPLE.group : cardId === 'DEMO-COMMA' ? PEOPLE.comma : null;
        if (!p || p.status !== 'active') throw new Error(CARD_HELP); // DEMO-EXPIRED·없는 번호
        return person(p, cardId, cardId === 'DEMO-COMMA' ? 'comma' : 'group');
      }
      if (registered.has(phone)) return person(registered.get(phone), phone, null);
      if (phone.endsWith('0000')) return null;
      if (phone.endsWith('2525')) return person(Object.assign({}, PEOPLE.adult, { phone }), phone, null);
      if (phone.endsWith('1111') && !wroteToday(phone)) guestbook.push({ key: phone, day: today(), demo: true });
      return person(Object.assign({}, PEOPLE.group, { phone }), phone, null, phone.endsWith('2222') ? { groups: [] } : null);
    },
    async verifyMemberPin({ member, pin }) {
      await wait(500);
      return pins.get(member.id) === pin ? { ok: true } : { ok: false, message: '간편비밀번호가 맞지 않아요.' };
    },
    /** 키오스크 회원가입 (콤마) */
    async registerMember(info) {
      await wait(800);
      // 회원관리 시스템처럼 나이 상한을 한 번 더 확인 (화면에서 먼저 막음)
      const comma = (window.KioskKit && KioskKit.settings && KioskKit.settings.comma) || {};
      const max = Number(comma.maxAge) || 24;
      if (/^\d{8}$/.test(info.birth || '') && ageOf(info.birth) > max) throw new Error(`만 ${max}세가 넘으면 콤마 회원으로 가입할 수 없어요.`);
      const id = 'C-' + stamp();
      registered.set(info.phone, { id, name: info.name, gender: info.gender, birth: info.birth, grade: '', phone: info.phone, guardianPhone: info.guardianPhone || '', status: 'active', vehicle: '', groups: [] });
      return { id };
    },
    async setMemberPin({ memberId, pin }) { await wait(500); pins.set(memberId, pin); return { ok: true }; },
    /** 콤마 모바일패스를 가입한 휴대폰으로 보냄 (시연: 보낸 것으로 처리) */
    async sendMobilePass({ memberId, phone }) { await wait(800); return { ok: true, sentTo: `010-••••-${String(phone).slice(-4)}`, memberId }; },
    enrollCheck,
    async listRetakeable() { await wait(450); return RETAKE; },
    /** 개월 수를 정하면 금액 다시 계산 (통합플랫폼 repayment_recalc 와 같은 자리) */
    async quoteRetake({ programs, months }) {
      await wait(400);
      const items = programs.map((p) => ({ id: p.id, name: p.name, months, unitPrice: p.fee, discount: 0, addDiscount: 0, deduct: 0, amount: p.fee * months }));
      return { items, total: items.reduce((s, x) => s + x.amount, 0) };
    },
    async reEnroll({ programs, payment }) { await wait(payment && payment.id === 'card' ? 1800 : 900); return { receiptNo: 'RE-' + stamp(), programs: programs.map((p) => p.id) }; },

    async listEnrollments() { await wait(450); return ENROLLED.map((e) => Object.assign({}, e, { quote: refundQuote(e) })); },
    refundQuote,
    async refundCodes() { await wait(300); return { reasons: REFUND_REASONS, banks: BANKS }; },
    async requestRefund() { await wait(900); return { receiptNo: 'RF-' + stamp() }; },
    /** 자유공간 입장 기록 (통합플랫폼 wf_freespace_enter_insert) — 시연에서는 번호만 */
    async commaEnter() { await wait(300); return { enterNo: String(5000 + Math.floor(Math.random() * 900)) }; },
    /** 처음 화면 공지·휴관일 · 재등록 기간 (통합플랫폼 search_notice · center_holiday_check · repayment_term) */
    async centerInfo() { return { notices: NOTICES, holiday: false, retake: { startDay: 20, endDay: 25 } }; },

    async issueMobileCard({ member, channel }) { await wait(900); return { url: `https://example.org/m-card/${member.id}?t=${stamp()}`, validMin: 10, channel: channel.id }; },

    async findVehicles(last4) {
      await wait(600);
      if (last4 === '0000') return [];
      return [
        { id: 'v1', plate: `12가 ${last4}`, inAt: '13:42', desc: '흰색 승용차', image: entryPhoto(`12가 ${last4}`, '13:42', '#E9ECF1') },
        { id: 'v2', plate: `305나 ${last4}`, inAt: '15:08', desc: '회색 SUV', image: entryPhoto(`305나 ${last4}`, '15:08', '#8A909C') },
      ];
    },
    async registerParking({ vehicle, purpose }) { await wait(800); return { until: addMin(vehicle.inAt, purpose.minutes) }; },

    /* 휴대폰 본인 확인 — 시연: 문자 대신 화면에 인증번호를 보여 줌 (운영 시 문자 발송 업체와 연결) */
    async sendAuthCode({ phone }) {
      await wait(700);
      const requestId = 'AUTH-' + stamp(), code = String(Math.floor(100000 + Math.random() * 900000));
      authCodes.set(requestId, { code, phone, at: Date.now() });
      return { requestId, expiresIn: 180, demoCode: code };
    },
    async verifyAuthCode({ requestId, code }) {
      await wait(500);
      const a = authCodes.get(requestId);
      if (!a || Date.now() - a.at > 180000) return { ok: false, message: '인증 시간이 지났어요. 인증번호를 다시 받아 주세요.' };
      return a.code === code ? { ok: true } : { ok: false, message: '인증번호가 맞지 않아요.' };
    },

    /** 콤마 방명록 저장 (구글 폼 '청소년자유공간 콤마 4분기 방명록'과 같은 항목) */
    async commaGuestbook(entry) {
      await wait(700);
      const at = hhmm(new Date());
      guestbook.push(Object.assign({ day: today(), at }, entry));
      return { at, no: 'CM-' + stamp() };
    },
    /** 오늘 이미 방명록을 쓴 사람의 재입장 기록 */
    async commaVisit({ member }) { await wait(400); return { at: hhmm(new Date()), key: member.key }; },

    async listRooms() {
      await wait(400);
      return ROOMS.map((r) => { const n = freeSlots(r.id).length; return Object.assign({}, r, { freeSlots: n, freeLabel: durLabel(n * 30) }); });
    },
    async roomSlots(roomId) {
      await wait(350);
      return { dateLabel: `오늘 ${todayLabel()}`, open: ROOM_OPEN, close: ROOM_CLOSE, booked: roomBooked[roomId].slice() };
    },
    async reserveRoom({ room, slot }) {
      await wait(800);
      const want = slotList().filter((t) => t >= slot.start && t < slot.end);
      if (want.some((t) => roomBooked[room.id].includes(t))) throw new Error('방금 다른 활동단이 그 시간을 예약했어요. 시간을 다시 골라 주세요.');
      roomBooked[room.id].push(...want);
      return { reservationNo: 'RM-' + stamp() };
    },

    async callStaff() { await wait(700); return true; },
  };

  global.MockAdapter = MockAdapter;
  global.KioskFmt = { won, hhmm, addMin, minTime, CLOSE };
  global.KioskEnroll = { ENROLL, enrollCheck };
})(window);
