/* ==========================================================================
   KioskKit · Runtime
   키오스크 화면을 띄울 때 공통으로 하는 일: 설정 불러오기, 어댑터에 기기 연결,
   관리자 진입(로고 5번), 서버 광고·설정 반영.
   - 윈도우 앱(WebView2) 안: C# 호스트(KioskKit.native)가 설정·프린터·결제·주차·서버를 맡음

   KioskRuntime.boot(config, { el, frame, fit }) → Promise<kiosk>
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const native = KK.native || { available: false };
  /* 콤마 설문 기본값 — 구글 폼 '청소년자유공간 콤마 4분기 방명록'과 같은 질문 (관리자 화면에서 고침)
     type: single(하나) · multi(여러 개) · text(글로 쓰기) · etc: '기타' 칸 · optional: 건너뛰기 허용 */
  function defaultSurvey() {
    return [
      { id: 'want', title: '콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?', type: 'multi', options: ['혼자쉬기', '친구랑 수다', '보드게임', '오락기기', '음악듣기', '공부/자기계발'], etc: true, optional: true },
      { id: 'wish', title: '콤마에 있었으면 하는 시설이나 물품은?', type: 'single', options: ['빈백/소파', '조용한 자리', '보드게임 더', '감성조명'], etc: true, optional: true },
      { id: 'day', title: '콤마DAY에서 뭐 하고 싶나요?', type: 'single', options: ['만들기', '힐링/쉬기', '게임/대회', '친구랑 활동'], etc: true, optional: true },
      { id: 'rental', title: '오늘 빌릴 보드게임이 있나요?', type: 'text', options: [], etc: false, optional: true },
    ];
  }

  /* CONTRACT.md 2장 KioskSettings 기본값 */
  function defaultSettings() {
    return {
      revision: 0,
      kiosk: { id: 'KIOSK-01', name: '1층 로비 키오스크', location: '1층 로비' },
      server: { url: '', deviceKey: '' },
      screen: { idleSeconds: 90, resultSeconds: 15, adminPin: '' },
      // connection: driver(윈도우 프린터) · serial(COM 포트 ESC/POS — 기존 키오스크: COM1 · 115200bps)
      printer: { enabled: true, paperCheck: true, connection: 'driver', name: '', port: 'COM1', baud: 115200, feedLines: 4, paperWidth: 80, footer: '시립마포청소년센터', logo: true, business: { name: '시립마포청소년센터', number: '105-82-16725', ceo: '하중래', address: '서울 마포구 월드컵로 212 (성산동 370)', tel: '02-3153-5900' } },
      menus: { retake: true, refund: true, mcard: true, parking: true, comma: true, facility: true },
      // mode: api(회원관리 API) · platform(서울시 청소년시설 통합플랫폼 — 기존 짐어스 키오스크와 같은 DB) · off
      member: { mode: 'off', apiUrl: '', apiKey: '', platform: { url: 'http://platform.youth.seoul.kr', basePath: '/be.asp/ty.youth', centerId: '116', apiKey: '', userId: 'KIOSK', ip: '', write: false, autoCancel: false, cancelUrl: '', cancelKey: '', postJson: false, tokenMinutes: 30, limitRetake: false, retakeFrom: 1, retakeTo: 31, spaceComma: '90000000878', spaceRental: '90000000879', spaceGroup: '90000000880' } },
      // input: keyboard(키보드 입력식 USB) · serial(COM 포트 — 기존 키오스크: COM2 · 9600bps) · app
      memberCard: { mode: 'off', input: 'keyboard', port: 'COM2', baud: 9600 },
      groupDb: { mode: 'off', apiUrl: '', apiKey: '' },
      guardian: { enabled: true, underAge: 15 },
      // 직원 QR: 원래 문구는 저장하지 않고 SHA-256 값만 { id, name, hash, createdAt }
      staffQr: { codes: [] },
      // 콤마·활동실 이용 제한: 사유 목록 + 막아 둔 시간 { id, target: 'comma'|'room', roomId, roomName, from, to('' = 다시 풀 때까지), reason, by, createdAt }
      access: { reasons: ['교실 공사중', '대관중', '사용중지', '시설 점검', '행사 준비'], blocks: [] },
      comma: { survey: defaultSurvey(), maxAge: 24 }, // maxAge: 콤마 회원가입 나이 상한 (만 나이)
      card: {
        mode: 'off', agentUrl: 'http://127.0.0.1:8090', van: 'KICC', vanOther: '', terminalId: '',
        readerPort: 'COM5', readerBaud: 9600, vatPolicy: 'server', signatureMode: 'screen',
        cultureSplit: false, cultureTerminalId: '', clearCultureTerminalId: false, cultureTerminalRegistered: false,
        localCard: false, localTerminalId: '', clearLocalTerminalId: false, localTerminalRegistered: false,
        seoulPay: {enabled:false, merchant:'', dealType:'', port:8091, paired:false},
        zeroPayReader: 'agent', zeroPay: {enabled:false, merchant:'', dealType:'', port:8092, paired:false}
      },
      parking: { mode: 'off', apiUrl: '', apiKey: '', memberMinutes: 120, showImage: true, feeText: '무료 시간이 지나면 10분마다 500원이 붙어요.' },
      staffCall: { enabled: true, url: '', message: '키오스크에서 직원을 호출했어요' },
    };
  }
  const SECRETS = ['card.localTerminalId', 'card.cultureTerminalId', 'card.seoulPay.key', 'card.zeroPay.key', 'server.deviceKey', 'screen.adminPin', 'parking.apiKey', 'member.apiKey', 'groupDb.apiKey', 'member.platform.apiKey', 'member.platform.cancelKey'];
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  function merge(base, over) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObj(over)) return out;
    for (const k of Object.keys(over)) out[k] = isObj(base && base[k]) && isObj(over[k]) ? merge(base[k], over[k]) : over[k];
    return out;
  }
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] = a[k] || {}), o)[last] = v; };

  const store = {
    mode: 'app',
    getSettings: () => native.call('settings.get'),
    saveSettings: (s) => native.call('settings.save', s),
    logout: () => native.call('admin.close').catch(() => {}),
    verifyPin: (pin) => native.call('app.verifyPin', { pin }),
    printers: () => native.call('printers.list'),
    test: (target, settings, extra) => native.call('device.test', Object.assign({ target, settings }, extra || {}), 60000),
    refunds: () => native.call('refund.list'),
    addRefund: (r) => native.call('refund.submit', r),
    payments: () => native.call('payment.list'),
    cancelPayment: (id) => native.call('payment.cancel', { id }, 150000),
    resyncPayment: (id) => native.call('payment.resyncMember', { id }, 30000),
    info: () => native.call('app.info'),
    reload: () => native.call('app.reload'),
    restart: () => native.call('app.restart'),
    quit: (pin) => native.call('app.quit', { pin }),
    /* 엔지니어 설정: 고정 엔지니어 QR 확인 → 앱이 엔지니어 명령을 잠시(60분) 허용 */
    verifyEngineer: (code) => native.call('engineer.verify', { code }),
    eng: (cmd, args, timeout) => native.call('engineer.' + cmd, args || {}, timeout || 60000),
  };

  /* ---- 직원 QR ----------------------------------------------------------
     회원관리 시스템이 cardType 'staff' 로 알려 주는 직원증도 직원으로 봄 (identify 단계) */
  async function sha256(text) {
    if (!(global.crypto && global.crypto.subtle)) return '';
    const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text).trim()));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  KK.staff = {
    hash: sha256,
    /** 직원 QR이면 { id, name }, 아니면 null */
    async check(code,admin=false) {
      if (!code || !native.available || !KK.settings.staffQr?.codes?.length) return null;
      return native.call('staff.verify',{code,admin});
    },
  };

  /* ---- 이용 제한 (콤마·활동실) ------------------------------------------- */
  const p2 = (n) => String(n).padStart(2, '0');
  const localIso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const toDate = (s) => (s ? new Date(s) : null);
  const accessOf = () => (KK.settings && KK.settings.access) || {};
  const live = (b, now = new Date()) => !b.to || toDate(b.to) > now;
  KK.access = {
    localIso,
    reasons: () => (accessOf().reasons || []).filter(Boolean),
    /** 끝나지 않은 제한 (지금 걸린 것 + 앞으로 걸릴 것) */
    blocks: () => (accessOf().blocks || []).filter((b) => b && live(b)),
    /** 대상의 제한 중 [from, to) 와 겹치는 것 */
    overlapping(target, roomId, from, to) {
      return KK.access.blocks().filter((b) => b.target === target && (target !== 'room' || b.roomId === roomId)
        && toDate(b.from) < to && (!b.to || toDate(b.to) > from));
    },
    /** 지금 걸려 있는 제한 */
    activeNow(target, roomId) { const n = new Date(); return KK.access.overlapping(target, roomId, n, new Date(n.getTime() + 1000))[0] || null; },
    /** '15:00까지' · '11월 20일 18:00까지' · '다시 열 때까지' */
    untilLabel(b) {
      if (!b.to) return '다시 열 때까지';
      const t = toDate(b.to), n = new Date();
      const same = t.toDateString() === n.toDateString();
      return `${same ? '' : `${t.getMonth() + 1}월 ${t.getDate()}일 `}${p2(t.getHours())}:${p2(t.getMinutes())}까지`;
    },
    rangeLabel(b) {
      const f = toDate(b.from), n = new Date();
      const day = (d) => (d.toDateString() === n.toDateString() ? '오늘' : `${d.getMonth() + 1}월 ${d.getDate()}일`);
      const from = `${day(f)} ${p2(f.getHours())}:${p2(f.getMinutes())}`;
      if (!b.to) return `${from}부터 다시 열 때까지`;
      const t = toDate(b.to);
      return `${from} – ${t.toDateString() === f.toDateString() ? '' : day(t) + ' '}${p2(t.getHours())}:${p2(t.getMinutes())}`;
    },
    targetLabel: (b) => (b.target === 'comma' ? '콤마 전체' : b.roomName || b.roomId),
    /** 오늘 시간표(30분 칸)에서 막힌 칸 { 'HH:MM': 사유 } */
    slotMap(target, roomId, open, close) {
      const toMin = (t) => { const [x, y] = t.split(':').map(Number); return x * 60 + y; };
      const at = (m) => { const d = new Date(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };
      const out = {};
      for (let m = toMin(open); m + 30 <= toMin(close); m += 30) {
        const b = KK.access.overlapping(target, roomId, at(m), at(m + 30))[0];
        if (b) out[`${p2(Math.floor(m / 60))}:${p2(m % 60)}`] = b.reason;
      }
      return out;
    },
    /** 제한 바꾸기 (직원 QR 화면) — 지금 설정에 반영해 저장 */
    async update(fn) {
      const cur = merge(defaultSettings(), await store.getSettings());
      SECRETS.forEach((p) => setPath(cur, p, '')); // 비밀값은 그대로 둠
      cur.access = cur.access || {};
      cur.access.blocks = fn((cur.access.blocks || []).filter((b) => b && live(b))) || [];
      const res = await native.call('access.save',{blocks:cur.access.blocks});
      if (res && res.ok === false) throw new Error(res.message || '저장하지 못했어요.');
      apply(merge(cur, (res && res.settings) || {}));
      return KK.access.blocks();
    },
    add: (b) => KK.access.update((list) => list.concat([Object.assign({ id: 'BLK-' + Date.now().toString(36), createdAt: new Date().toISOString() }, b)])),
    remove: (ids) => KK.access.update((list) => list.filter((b) => !ids.includes(b.id))),
  };

  /* 회원관리 API 가 준 회원 정보에 화면에 필요한 값 채우기 */
  function normalizeMember(m, q) {
    const ageOf = (b) => { if (!/^\d{8}$/.test(b || '')) return null; const n = new Date(), y = +b.slice(0, 4), mo = +b.slice(4, 6), d = +b.slice(6, 8); return n.getFullYear() - y - (n.getMonth() + 1 < mo || (n.getMonth() + 1 === mo && n.getDate() < d) ? 1 : 0); };
    const phone = m.phone || q.phone || '';
    return Object.assign({ groups: [], cardType: q.cardId ? 'group' : null }, m, {
      key: m.key || m.id || q.cardId || q.phone,
      masked: m.masked || (m.name ? m.name[0] + '*' + m.name.slice(2) : ''),
      age: m.age != null ? m.age : ageOf(m.birth),
      phoneMasked: m.phoneMasked || (phone ? `010-••••-${phone.slice(-4)}` : ''),
    });
  }

  function liveAdapter() {
    const a = {};
    const modeOf = (k) => KK.settings[k]?.mode || 'off';
    const unavailable = () => { throw new Error('현재 이용할 수 없어요. 1층 안내데스크에 문의해 주세요.'); };
    const viaApp = (cmd, args, ms) => {
      if (!native.available) return Promise.reject(new Error('회원관리 시스템 연동은 윈도우 앱에서만 돼요.'));
      return native.call(cmd, args, ms || 20000);
    };
    // 서울시 청소년시설 통합플랫폼 (기존 짐어스 키오스크와 같은 DB) — 윈도우 앱이 호출
    const platformOn = () => modeOf('member') === 'platform';
    const platformWrite = () => !!(((KK.settings || {}).member || {}).platform || {}).write;
    const isPlatformMember = (m) => !!(m && m.source === 'platform');
    a.findMember = async (q) => {
      // 활동단 회원증은 활동단 회원 DB 를 먼저 (회원 한 명이 활동단 여러 곳일 수 있음 → groups 배열)
      if (q.cardId && q.menu === 'MEMBER_FREESPACE' && modeOf('groupDb') === 'api') {
        const g = await viaApp('member.find', Object.assign({ db: 'group' }, q));
        if (g) return normalizeMember(Object.assign({ cardType: 'group' }, g), q);
      }
      const mode = modeOf('member');
      if (mode === 'off') return null;
      if (mode === 'platform') {
        const m = await viaApp('platform.find', { cardId: q.cardId, phone: q.phone, memberNo: q.memberNo, menu: q.menu || 'MEMBER_REG' });
        if (!m) return null;
        if (m.candidates) return m; // 한 번호에 여러 명 → 화면에서 이름 고르기
        return normalizeMember(Object.assign({ cardType: q.cardId ? 'platform' : null }, m), Object.assign({}, q, { cardId: null }));
      }
      if (mode === 'api') {
        const m = await viaApp('member.find', Object.assign({ db: 'member' }, q));
        return m ? normalizeMember(m, q) : null;
      }
      return unavailable();
    };
    const today = () => localIso(new Date()).slice(0, 10);
    const base = {
      listRooms: async () => {
        if (modeOf('groupDb') !== 'api') return [];
        const rooms = await viaApp('rooms.list');
        return rooms.filter((r) => r.active !== false && r.kioskBookable !== false && r.slotMinutes === 30);
      },
      roomSlots: async (roomId) => {
        const date = today();
        const d = await viaApp('rooms.slots', { roomId, date });
        if (d.date !== date || !Array.isArray(d.slots) || d.slotMinutes !== 30 || !d.open || !d.close) return unavailable();
        const free = new Set(d.slots.filter((slot) => slot.status === 'free').map((slot) => slot.start));
        const booked = [];
        for (let i = 0; i < 48; i++) {
          const t = p2(Math.floor(i / 2)) + (i % 2 ? ':30' : ':00');
          if (!free.has(t)) booked.push(t);
        }
        return { dateLabel: date, open: d.open, close: d.close, booked };
      },
      reserveRoom: async ({ member, room, group, slot }) => {
        const date = today(), kioskId = KK.settings.kiosk.id;
        const booking = await viaApp('rooms.reserve', { roomId: room.id, date, start: slot.start, end: slot.end,
          group: { id: group.id, name: group.name }, member: { id: member.id, name: member.name },
          source: 'kiosk', kioskId, idempotencyKey: [kioskId, date, member.id, room.id, slot.start, slot.end].join('/') });
        if (booking?.status !== 'confirmed' || !booking.reservationNo) return unavailable();
        return booking;
      },
    };
    // 활동실 이용 제한: 막아 둔 시간은 시간표에서 사유와 함께 막고, 남은 시간·지금 상태를 다시 셈
    if (base.roomSlots) {
      const toMin = (t) => { const [x, y] = t.split(':').map(Number); return x * 60 + y; };
      const at = (m) => { const d = new Date(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };
      a.roomSlots = async (roomId) => {
        const d = await base.roomSlots(roomId);
        return Object.assign({}, d, { blocked: Object.assign({}, d.blocked || {}, KK.access.slotMap('room', roomId, d.open, d.close)) });
      };
      a.listRooms = async () => {
        const rooms = await base.listRooms();
        return Promise.all(rooms.map(async (r) => {
          const d = await a.roomSlots(r.id), booked = new Set(d.booked || []), nowMin = new Date().getHours() * 60 + new Date().getMinutes();
          let free = 0;
          for (let m = toMin(d.open); m + 30 <= toMin(d.close); m += 30) {
            const t = `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
            if (m >= nowMin && !booked.has(t) && !d.blocked[t]) free += 1;
          }
          const now = KK.access.activeNow('room', r.id);
          const hrs = (n) => { const m = n * 30; return [m >= 60 ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' '); };
          return Object.assign({}, r, { freeSlots: free, freeLabel: hrs(free), blockedNow: now ? { reason: now.reason, until: KK.access.untilLabel(now) } : null });
        }));
      };
      a.reserveRoom = async (x) => {
        const s = at(toMin(x.slot.start)), e = at(toMin(x.slot.end));
        const b = KK.access.overlapping('room', x.room.id, s, e)[0];
        if (b) throw new Error(`그 시간은 '${b.reason}'(으)로 쓸 수 없어요. 시간을 다시 골라 주세요.`);
        return base.reserveRoom(x);
      };
    }
    // 콤마 회원: 간편비밀번호 확인 · 키오스크 회원가입 · 간편비밀번호 만들기 · 모바일패스 보내기
    const memberCall = (name, cmd, map) => async (x) => (modeOf('member') === 'api' ? viaApp(cmd, map ? map(x) : x) : unavailable());
    a.verifyMemberPin = memberCall('verifyMemberPin', 'member.verifyPin', (x) => ({ memberId: x.member.id, phone: x.member.phone || x.member.phoneInput, pin: x.pin }));
    a.registerMember = memberCall('registerMember', 'member.register');
    a.setMemberPin = memberCall('setMemberPin', 'member.setPin');
    a.sendMobilePass = async (x) => {
      const r = await memberCall('sendMobilePass', 'member.sendPass')(x);
      if (r?.ok !== true || !r.sentTo?.trim()) return unavailable();
      return r;
    };
    a.callStaff = async (info) => {
      const sc = (KK.settings && KK.settings.staffCall) || {};
      if (sc.enabled === false) throw new Error('지금은 직원 호출을 쓰지 않아요. 1층 안내데스크로 와 주세요.');
      return native.available ? native.call('staff.call', info || {}) : unavailable();
    };
    a.listRetakeable = (memberId) => (platformOn() ? viaApp('platform.retakeList', { memberCode: memberId }) : unavailable());
    a.quoteRetake = async (x) => {
      if (!platformOn()) return unavailable();
      const items = await viaApp('platform.retakeQuote', { memberCode: x.member.id, items: x.programs.map((p) => ({ id: p.id, raw: p.raw, months: x.months })) });
      const named = items.map((q) => Object.assign({ name: (x.programs.find((p) => p.id === q.id) || {}).name || '' }, q));
      return { items: named, paymentMethods: named[0]?.paymentMethods || [], paymentPlan: named[0]?.paymentPlan, total: named.reduce((s, q) => s + (q.amount || 0), 0) };
    };
    a.listEnrollments = (memberId) => (platformOn() ? viaApp('platform.enrollments', { memberCode: memberId }) : unavailable());
    a.refundCodes = () => (platformOn() ? viaApp('platform.refundCodes', {}) : unavailable());
    a.commaEnter = async (x) => {
      if (!platformOn()) return unavailable();
      if (!platformWrite() || !isPlatformMember(x.member)) return unavailable(); // 저장을 꺼 두었거나 플랫폼 회원이 아니면 기록하지 않음
      const r = await viaApp('platform.enter', { memberCode: x.member.id, gender: x.member.gender || '', space: x.space || '01' });
      if (!r?.trsNo || !r.enterNo) return unavailable();
      return r;
    };
    a.requestRefund = async (args) => {
      const e = args.enrollment;
      const savedToPlatform = platformOn() && platformWrite() && isPlatformMember(args.member);
      if (savedToPlatform && (!e.trsNo || e.trsSeq == null)) return unavailable();
      const r = savedToPlatform
        ? await viaApp('platform.refund', { memberCode: args.member.id, trsNo: e.trsNo, trsSeq: e.trsSeq, reasonCode: args.reason.id, bankCode: args.bank.id, bankName: args.bank.title, holder: args.holder, accountNo: args.account })
          .then(result => result?.ok === true ? { receiptNo: 'RF-' + e.trsNo + '-' + e.trsSeq } : unavailable())
        : { receiptNo: 'RF-' + crypto.randomUUID() };
      // 관리 서버(관리 웹 '환불 신청')에도 남김 — 통합플랫폼에 저장했으면 계좌번호는 뒤 4자리만
      const receipt = await store.addRefund({
        localId: r.receiptNo, receiptNo: r.receiptNo,
        member: { id: args.member.id, name: args.member.name, masked: args.member.masked },
        program: { name: e.name, term: e.term || e.period || '' },
        fee: e.fee, reason: args.reason ? args.reason.title : '',
        bank: args.bank ? args.bank.title : '', holder: args.holder || '',
        account: savedToPlatform ? '' : String(args.account || ''), accountLast4: String(args.account || '').slice(-4),
        platform: savedToPlatform, createdAt: new Date().toISOString(),
      }).catch((error) => {
        if (!savedToPlatform) throw error;
        console.error('환불 접수 후 관리 서버 사본 저장 실패');
      });
      if (!savedToPlatform && receipt?.ok !== true) return unavailable();
      return r;
    };
    a.commaGuestbook = async ({ key, ...entry }) => {
      const localId = 'CM-' + crypto.randomUUID();
      const saved = await viaApp('guestbook.submit', { ...entry, localId, createdAt: new Date().toISOString() });
      if (saved?.ok !== true) return unavailable();
      return { no: localId, at: localIso(new Date()).slice(11) };
    };
    a.sendAuthCode = async (info) => {
      const r = await viaApp('member.sendCode', info);
      if (r?.ok !== true || !r.requestId || !(r.expiresIn > 0)) return unavailable();
      return r;
    };
    a.verifyAuthCode = async (info) => {
      const r = await viaApp('member.verifyCode', info);
      if (r?.ok !== true || !r.verificationToken) return { ok: false };
      return r;
    };
    a.issueMobileCard = async ({ member, channel, verificationToken }) => {
      if (!verificationToken) return unavailable();
      const r = await viaApp('member.issueCard', { memberId: member.id, channel: channel.id, verificationToken });
      if (r?.ok !== true) return unavailable();
      if (channel.id === 'qr') {
        if (!/^https:\/\//i.test(r.url) || !(r.validMin > 0)) return unavailable();
        KioskQR.qrEncode(r.url);
      }
      return r;
    };
    a.reEnroll = async (x) => {
      if (!platformOn() || !platformWrite() || !isPlatformMember(x.member)) return unavailable();
      if (x.quote.total > 0 && (!x.payment || !x.quote.paymentMethods?.includes(x.payment.id) || !['agent', 'niceVcat', 'niceDll'].includes(modeOf('card')))) return unavailable();
      return viaApp('platform.retakePay', { member: { id: x.member.id, name: x.member.name }, expectedTotal: x.quote.total,
        items: x.programs.map((p) => ({ id: p.id, name: p.name, raw: p.raw, months: x.months })),
        paymentPlan: x.quote.paymentPlan, installment: x.payment?.id === 'card' ? x.installment || 0 : 0, paymentMethod: x.payment?.id }, 495000);
    };
    if (native.available) {
      a.findVehicles = (last4) => native.call('parking.findVehicles', { last4 });
      // 입차 사진(image)은 다시 보내지 않음
      a.registerParking = ({ vehicle, purpose }) => native.call('parking.register', { vehicle: { id: vehicle.id, plate: vehicle.plate, inAt: vehicle.inAt, desc: vehicle.desc }, purpose: { id: purpose.id, title: purpose.title, minutes: purpose.minutes } });
    }
    return a;
  }

  /* ---- 설정을 화면에 반영 ------------------------------------------------ */
  let kioskRef = null;
  /* 메뉴 켜기·끄기: 꺼진 메뉴는 hidden → 처음 화면에서 빠지고 남은 메뉴가 칸을 채움 */
  function applyMenus(services) {
    const { menus, member, groupDb, parking, server } = KK.settings;
    const platform = member.mode === 'platform' && member.platform?.url && KK.settings.platformConfigured === true;
    const paired = server.url && KK.settings.serverConfigured === true;
    const api = member.mode === 'api' && member.apiUrl;
    const ready = {
      retake: platform && member.platform.write && (['niceDll', 'niceVcat'].includes(KK.settings.card.mode) || (KK.settings.card.mode === 'agent' && KK.settings.card.agentUrl)),
      refund: platform && (member.platform.write || paired),
      mcard: api,
      parking: (api || platform) && parking.mode === 'api' && parking.apiUrl,
      comma: paired || api || platform || (groupDb.mode === 'api' && groupDb.apiUrl),
      facility: true,
    };
    services.forEach((service) => {
      service.hidden = menus[service.id] === false || (service.id === 'retake' && !service.checkOpen().visible);
      service.atDesk = service.id !== 'facility' && !(native.available && ready[service.id]);
    });
  }
  let refreshing = null, expiryTimer;
  KK.centerTime = () => {
    const info = KK.platformInfo;
    if (!info || !Number.isFinite(info.time)) return null;
    return new Date(info.time + performance.now() - info.receivedAt);
  };
  function showCenter(info) {
    clearTimeout(expiryTimer);
    KK.platformInfo = info;
    applyMenus(kioskRef.services);
    const t = info?.retake;
    kioskRef.setNotices(info?.notices || [], t?.visible ? (t.open ? 'open' : 'closed') : 'hidden');
    if (t) {
      expiryTimer = setTimeout(() => {
        if (KK.platformInfo !== info) return;
        showCenter({ ...info, retake: null });
        refreshCenter();
      }, Math.max(0, info.expiresAt - performance.now()));
    }
  }
  async function refreshCenter() {
    const settings = KK.settings;
    if (!native.available || !settings.platformConfigured || settings.member.mode !== 'platform' || refreshing === settings) return;
    refreshing = settings;
    try {
      const info = await native.call('platform.info', {}, 26000);
      if (KK.settings !== settings) return;
      const receivedAt = performance.now();
      const time = Date.parse(info.serverTime);
      const ttl = Number(info.retake?.validSeconds);
      if (!Number.isFinite(time) || !(ttl > 0 && ttl <= 75)) info.retake = null;
      showCenter({ ...info, receivedAt, time, expiresAt: receivedAt + ttl * 1000 });
    } catch {
      if (KK.settings === settings) showCenter(null);
    } finally {
      if (refreshing === settings) refreshing = null;
    }
  }
  function apply(settings) {
    KK.settings = merge(defaultSettings(), settings);
    if (!kioskRef) return;
    KK.platformInfo = null;
    applyMenus(kioskRef.services);
    kioskRef.setNotices([], 'hidden');
    refreshCenter();
    kioskRef.opts.idleSeconds = Number(KK.settings.screen.idleSeconds) || 90;
    kioskRef.opts.resultSeconds = Number(KK.settings.screen.resultSeconds) || kioskRef.opts.resultSeconds || 15;
    const bar = kioskRef._utilBar(); kioskRef.utilEl.replaceWith(bar); kioskRef.utilEl = bar;
    kioskRef.setBrand({ place: KK.settings.kiosk.location }); // 처음 화면이면 다시 그림
  }

  async function boot(cfg, opts = {}) {
    let saved = {};
    try { if (native.available) saved = await store.getSettings(); } catch (e) { console.warn('[KioskRuntime] 설정을 못 읽어 기본값으로 시작', e); }
    KK.settings = merge(defaultSettings(), saved);
    const s = KK.settings;
    applyMenus(cfg.services);

    const kiosk = KK.create(Object.assign({ el: opts.el || '#kiosk' }, cfg, {
      adapter: liveAdapter(),
      idleSeconds: Number(s.screen.idleSeconds) || cfg.idleSeconds || 90,
      resultSeconds: Number(s.screen.resultSeconds) || cfg.resultSeconds || 15,
      brand: Object.assign({}, cfg.brand, { place: s.kiosk.location || (cfg.brand && cfg.brand.place) }),
      admin: native.available && { taps: 5, within: 3000, onOpen: (k) => KK.admin.open(k, store) },
    }));
    kioskRef = kiosk;
    if (opts.frame) KK.fitTo(kiosk, opts.frame, opts.fit || {});

    if (native.available) {
      native.call('app.log', { level: 'info', message: '화면 준비됨', data: { services: cfg.services.length } }).catch(() => {});
      // 서버에서 받은 광고 (없으면 화면에 들어 있는 기본 배너)
      let photoUpdate = false;
      native.call('roomPhotos.get').then((photos) => { if (!photoUpdate) KK.roomPhotos = photos || {}; }).catch(() => {});
      native.call('ads.get').then((ads) => { if (ads && ads.length) kiosk.setAds(ads); }).catch(() => {});
      native.on((event, data) => {
        if (event === 'roomPhotos.changed') { photoUpdate = true; KK.roomPhotos = data || {}; }
        if (event === 'ads.changed' && Array.isArray(data)) kiosk.setAds(data.length ? data : cfg.ads);
        if (event === 'payment.progress' && data) {
          const panel = kiosk.layer.querySelector('.kk-loading');
          if (panel?.lastChild?.nodeType === 3) {
            if (['seoulPay','zeroPay'].includes(data.method)) {
              panel.lastChild.textContent = (data.method === 'seoulPay' ? '서울Pay+ ' : '제로페이 ') + Number(data.amount).toLocaleString('ko-KR') + '원 · 결제용 QR이나 바코드를 단말기 스캐너에 보여 주세요.';
              return;
            }
            const stage = data.method === 'local' ? '지역화폐 카드' : data.count > 1 ? data.current + ' / ' + data.count + '  ' + (data.culture ? '문화비' : '일반') : data.culture ? '문화비' : '카드';
            panel.lastChild.textContent = data.reversing ? '첫 번째 승인을 취소하는 중입니다. 단말기 안내를 따라 주세요.' :
              stage + ' ' + Number(data.amount).toLocaleString('ko-KR') + '원 · 단말기 안내에 따라 카드를 넣어 주세요.' +
              (data.signature === 'screen' ? ' 서명창이 뜨면 화면에 서명해 주세요.' :
                data.signature === 'pad' ? ' 서명을 요청하면 서명패드를 사용해 주세요.' : '');
          }
        }
        if (event === 'settings.changed') apply(data);
      });
      kiosk.on('screen', (e) => native.call('app.state', { screen: e.screen }).catch(() => {}));
      // 처음 화면은 구독 전에 그려지므로, 새로고침 뒤 지금 상태를 한 번 알려 줌 (밀린 화면 업데이트 적용용)
      native.call('app.state', { screen: kiosk.state.screen === 'boot' ? 'home' : kiosk.state.screen }).catch(() => {});
      kiosk.on('*', (e) => {
        if (['complete', 'error', 'timeout', 'cancel', 'staff', 'adclick'].includes(e.type)) {
          native.call('app.log', { level: e.type === 'error' ? 'warn' : 'info', message: e.type, data: { service: e.service, step: e.step, message: e.message } }).catch(() => {});
        }
      });
    }
    refreshCenter();
    setInterval(refreshCenter, 30000);
    return kiosk;
  }

  global.KioskRuntime = { boot, apply, store, defaultSettings, merge, getPath, setPath, SECRETS };
})(window);
