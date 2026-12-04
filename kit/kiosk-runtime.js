/* ==========================================================================
   KioskKit · Runtime
   키오스크 화면을 띄울 때 공통으로 하는 일: 설정 불러오기, 어댑터에 기기 연결,
   관리자 진입(로고 5번), 서버 광고·설정 반영.
   - 윈도우 앱(WebView2) 안: C# 호스트(KioskKit.native)가 설정·프린터·결제·주차·서버를 맡음
   - 브라우저(웹 미리보기): 설정은 이 브라우저(localStorage)에만, 기기는 시연 응답

   KioskRuntime.boot(config, { el, frame, fit }) → Promise<kiosk>
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const native = KK.native || { available: false };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = {
    get(k, d) { try { const v = global.localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 못 해도 화면은 동작 */ } },
  };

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
      printer: { enabled: true, connection: 'driver', name: '', port: 'COM1', baud: 115200, feedLines: 4, paperWidth: 80, footer: '시립마포청소년센터', logo: true, business: { name: '시립마포청소년센터', number: '105-82-16725', ceo: '하중래', address: '서울 마포구 월드컵로 212 (성산동 370)', tel: '02-3153-5900' } },
      menus: { retake: true, refund: true, mcard: true, parking: true, comma: true, facility: true },
      // mode: demo · api(회원관리 API) · platform(서울시 청소년시설 통합플랫폼 — 기존 짐어스 키오스크와 같은 DB) · off
      member: { mode: 'demo', apiUrl: '', apiKey: '', platform: { url: 'http://platform.youth.seoul.kr', basePath: '/be.asp/ty.youth', centerId: '116', apiKey: '', userId: 'KIOSK', ip: '', write: false, postJson: false, tokenMinutes: 30, spaceComma: '90000000878', spaceRental: '90000000879', spaceGroup: '90000000880' } },
      // input: keyboard(키보드 입력식 USB) · serial(COM 포트 — 기존 키오스크: COM2 · 9600bps) · app
      memberCard: { mode: 'demo', input: 'keyboard', port: 'COM2', baud: 9600 },
      groupDb: { mode: 'demo', apiUrl: '', apiKey: '' },
      guardian: { enabled: true, underAge: 15 },
      // 직원 QR: 원래 문구는 저장하지 않고 SHA-256 값만 { id, name, hash, createdAt }
      staffQr: { codes: [] },
      // 콤마·활동실 이용 제한: 사유 목록 + 막아 둔 시간 { id, target: 'comma'|'room', roomId, roomName, from, to('' = 다시 풀 때까지), reason, by, createdAt }
      access: { reasons: ['교실 공사중', '대관중', '사용중지', '시설 점검', '행사 준비'], blocks: [] },
      comma: { survey: defaultSurvey(), maxAge: 24 }, // maxAge: 콤마 회원가입 나이 상한 (만 나이)
      card: { mode: 'demo', agentUrl: 'http://127.0.0.1:8090', van: 'KICC', vanOther: '', terminalId: '', allowDeskPayment: true },
      parking: { mode: 'demo', apiUrl: '', apiKey: '', memberMinutes: 120, showImage: true, feeText: '무료 시간이 지나면 10분마다 500원이 붙어요.' },
      staffCall: { enabled: true, url: '', message: '키오스크에서 직원을 호출했어요' },
    };
  }
  /* 엔지니어 QR (고정) — 원래 코드는 '엔지니어/엔지니어-QR.html'에만 있고, 여기에는 SHA-256 값만.
     윈도우 앱은 appsettings.json EngineerQrHash 로 바꿀 수 있어요 */
  const ENGINEER_QR_HASH = '73a7f969f9b4e19b8add7de172acaa75d90be07269074f684519a8583476f7ac';
  const SECRETS = ['server.deviceKey', 'screen.adminPin', 'parking.apiKey', 'member.apiKey', 'groupDb.apiKey', 'member.platform.apiKey'];
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  function merge(base, over) {
    const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
    if (!isObj(over)) return out;
    for (const k of Object.keys(over)) out[k] = isObj(base && base[k]) && isObj(over[k]) ? merge(base[k], over[k]) : over[k];
    return out;
  }
  const getPath = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
  const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => (a[k] = a[k] || {}), o)[last] = v; };

  /* ---- 저장소: 앱이면 C#, 브라우저면 localStorage ---------------------- */
  const DEMO_TEST = {
    server: '브라우저 미리보기에서는 서버에 연결하지 않아요.',
    printer: '시연: 영수증 프린터로 테스트 출력을 보냈어요.',
    card: '시연: 결제기가 응답했어요.',
    parking: '시연: 주차관제 서버가 응답했어요.',
    staff: '시연: 직원 호출을 보냈어요.',
    member: '시연: 회원관리 시스템이 응답했어요.',
    groupDb: '시연: 활동단 회원 DB가 응답했어요.',
  };
  const store = native.available ? {
    mode: 'app',
    getSettings: () => native.call('settings.get'),
    saveSettings: (s) => native.call('settings.save', s),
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
  } : {
    mode: 'browser',
    async getSettings() { return LS.get('kk-settings', {}); },
    async saveSettings(next) {
      const old = merge(defaultSettings(), LS.get('kk-settings', {}));
      const s = merge(old, next);
      SECRETS.forEach((p) => { if (!getPath(next, p)) setPath(s, p, getPath(old, p) || ''); });
      s.revision = Date.now();
      LS.set('kk-settings', s);
      return { ok: true, settings: s };
    },
    async verifyPin(pin) {
      const want = getPath(merge(defaultSettings(), LS.get('kk-settings', {})), 'screen.adminPin') || '0000';
      return pin === want ? { ok: true } : { ok: false, message: 'PIN이 맞지 않아요.' };
    },
    async printers() { return ['시연용 영수증 프린터 (80mm)']; },
    async test(target) { await sleep(700); return { ok: target !== 'server', message: DEMO_TEST[target] || '시연 응답이에요.' }; },
    async refunds() { return LS.get('kk-refunds', []); },
    async addRefund(r) { const l = LS.get('kk-refunds', []); l.unshift(Object.assign({ status: 'received' }, r)); LS.set('kk-refunds', l.slice(0, 50)); return { ok: true }; },
    async payments() { return LS.get('kk-payments', []); },
    async addPayment(p) { const l = LS.get('kk-payments', []); l.unshift(p); LS.set('kk-payments', l.slice(0, 100)); },
    async cancelPayment(id) {
      await sleep(1200);
      const l = LS.get('kk-payments', []);
      const p = l.find((x) => x.id === id);
      if (!p || p.status !== 'approved') throw new Error('취소할 수 있는 결제가 아니에요.');
      p.status = 'cancelled'; p.cancelledAt = new Date().toISOString();
      const mode = ((KK.settings && KK.settings.member) || {}).mode || 'demo';
      p.memberSync = mode === 'off' ? 'off' : 'done'; // 시연: 회원관리 시스템에 알린 것으로
      LS.set('kk-payments', l);
      return { ok: true, message: mode === 'off' ? '시연: 결제를 취소했어요. 회원관리 시스템 연동이 꺼져 있어 수강 취소는 직접 해 주세요.' : '시연: 결제를 취소하고 회원관리 시스템에도 알렸어요.' };
    },
    async resyncPayment(id) {
      const l = LS.get('kk-payments', []); const p = l.find((x) => x.id === id);
      if (p) { p.memberSync = 'done'; LS.set('kk-payments', l); }
      return { ok: true, message: '시연: 회원관리 시스템에 다시 알렸어요.' };
    },
    async info() { return { version: '웹 미리보기', webVersion: 'bundled', machine: '이 브라우저', demoDevices: true, logFolder: '-', server: '연결 안 함 (미리보기)' }; },
    async reload() { global.location.reload(); },
    async restart() { global.location.reload(); },
    async quit() { throw new Error('웹 미리보기에서는 앱을 종료할 수 없어요.'); },
    // 웹 미리보기: 엔지니어 QR(고정 코드의 SHA-256) 또는 시연용 DEMO-ENGINEER
    async verifyEngineer(code) {
      const ok = code === 'DEMO-ENGINEER' || (await sha256(code)) === ENGINEER_QR_HASH;
      return ok ? { ok: true } : { ok: false, message: '엔지니어 QR이 아니에요.' };
    },
    async eng(cmd) {
      if (cmd === 'info') return { app: '웹 미리보기', machine: '이 브라우저', os: navigator.userAgent, screen: `${screen.width}×${screen.height} @${devicePixelRatio}`, network: [] };
      throw new Error('웹 미리보기에서는 할 수 없어요. 윈도우 키오스크 앱에서 해 주세요.');
    },
  };

  /* ---- 직원 QR ----------------------------------------------------------
     관리자 화면 '직원 QR'에 등록한 QR(SHA-256 값으로만 저장)이거나, 시연 모드의 DEMO-STAFF.
     회원관리 시스템이 cardType 'staff' 로 알려 주는 직원증도 직원으로 봄 (identify 단계) */
  async function sha256(text) {
    if (!(global.crypto && global.crypto.subtle)) return '';
    const buf = await global.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text).trim()));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  KK.staff = {
    hash: sha256,
    /** 직원 QR이면 { id, name }, 아니면 null */
    async check(code) {
      const s = KK.settings || {};
      if (!code) return null;
      if (code === 'DEMO-STAFF' && ((s.memberCard || {}).mode || 'demo') === 'demo') return { id: 'demo-staff', name: '시연 직원' };
      const list = ((s.staffQr || {}).codes || []).filter((x) => x && x.hash && x.enabled !== false);
      if (!list.length) return null;
      const hv = await sha256(code);
      const hit = hv && list.find((x) => x.hash === hv);
      return hit ? { id: hit.id, name: hit.name || '직원' } : null;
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
      const res = await store.saveSettings(cur);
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

  /* 결제 항목 이름 (영수증·결제 내역) */
  const itemTitle = (x) => (x.programs.length > 1 ? `${x.programs[0].name} 외 ${x.programs.length - 1}건` : x.programs[0].name) + ` (${x.months}개월)`;

  /* ---- 어댑터 감싸기: 화면 흐름 ↔ 실제 기기 ------------------------------ */
  function wrapAdapter(base) {
    const a = Object.assign({}, base);
    // 회원 정보 연동: 시연(목업) · 회원관리 API(윈도우 앱이 호출) · 사용 안 함
    // 회원증이 있는지·활성인지는 윈도우 앱(C#)이 회원 시스템에 물어 확인하고, 아니면 같은 안내 문장만 돌려줌
    const modeOf = (k) => ((KK.settings && KK.settings[k]) || {}).mode || 'demo';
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
      if (q.cardId && modeOf('groupDb') === 'api') {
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
      return base.findMember(q);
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
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const end = new Date(today.getTime() + 86400000);
        return Promise.all(rooms.map(async (r) => {
          if (!KK.access.overlapping('room', r.id, today, end).length) return r;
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
    const memberCall = (name, cmd, map) => async (x) => (modeOf('member') === 'api' ? viaApp(cmd, map ? map(x) : x) : base[name](x));
    a.verifyMemberPin = memberCall('verifyMemberPin', 'member.verifyPin', (x) => ({ memberId: x.member.id, phone: x.member.phone || x.member.phoneInput, pin: x.pin }));
    a.registerMember = memberCall('registerMember', 'member.register');
    a.setMemberPin = memberCall('setMemberPin', 'member.setPin');
    a.sendMobilePass = memberCall('sendMobilePass', 'member.sendPass');
    a.callStaff = async (info) => {
      const sc = (KK.settings && KK.settings.staffCall) || {};
      if (sc.enabled === false) throw new Error('지금은 직원 호출을 쓰지 않아요. 1층 안내데스크로 와 주세요.');
      return native.available ? native.call('staff.call', info || {}) : base.callStaff(info);
    };
    a.listRetakeable = (memberId) => (platformOn() ? viaApp('platform.retakeList', { memberCode: memberId }) : base.listRetakeable(memberId));
    a.quoteRetake = async (x) => {
      if (!platformOn()) return base.quoteRetake(x);
      const items = await viaApp('platform.retakeQuote', { memberCode: x.member.id, items: x.programs.map((p) => ({ id: p.id, raw: p.raw, months: x.months })) });
      const named = items.map((q) => Object.assign({ name: (x.programs.find((p) => p.id === q.id) || {}).name || '' }, q));
      return { items: named, total: named.reduce((s, q) => s + (q.amount || 0), 0) };
    };
    a.listEnrollments = (memberId) => (platformOn() ? viaApp('platform.enrollments', { memberCode: memberId }) : base.listEnrollments(memberId));
    a.refundCodes = () => (platformOn() ? viaApp('platform.refundCodes', {}) : base.refundCodes());
    a.commaEnter = async (x) => {
      if (!platformOn()) return base.commaEnter ? base.commaEnter(x) : null;
      if (!platformWrite() || !isPlatformMember(x.member)) return null; // 저장을 꺼 두었거나 플랫폼 회원이 아니면 기록하지 않음
      return viaApp('platform.enter', { memberCode: x.member.id, gender: x.member.gender || '', space: x.space || '01' });
    };
    a.requestRefund = async (args) => {
      const e = args.enrollment;
      const savedToPlatform = platformOn() && platformWrite() && isPlatformMember(args.member);
      const r = savedToPlatform
        ? await viaApp('platform.refund', { memberCode: args.member.id, trsNo: e.trsNo, trsSeq: e.trsSeq, reasonCode: args.reason.id, bankCode: args.bank.id, bankName: args.bank.title, holder: args.holder, accountNo: args.account })
          .then(() => ({ receiptNo: 'RF-' + (e.trsNo || Date.now()) }))
        : await base.requestRefund(args);
      // 관리 서버(관리 웹 '환불 신청')에도 남김 — 통합플랫폼에 저장했으면 계좌번호는 뒤 4자리만
      await store.addRefund({
        localId: r.receiptNo, receiptNo: r.receiptNo,
        member: { id: args.member.id, name: args.member.name, masked: args.member.masked },
        program: { name: e.name, term: e.term || e.period || '' },
        fee: e.fee, reason: args.reason ? args.reason.title : '',
        bank: args.bank ? args.bank.title : '', holder: args.holder || '',
        account: savedToPlatform ? '' : String(args.account || ''), accountLast4: String(args.account || '').slice(-4),
        platform: savedToPlatform, createdAt: new Date().toISOString(),
      }).catch(() => {});
      return r;
    };
    if (base.commaGuestbook) {
      // 콤마 방명록: 앱이면 PC에 저장 → 관리 서버 → 구글 스프레드시트
      a.commaGuestbook = async (entry) => {
        const r = await base.commaGuestbook(entry);
        const rec = Object.assign({}, entry, { localId: r.no, createdAt: new Date().toISOString() });
        delete rec.key;
        if (native.available) await native.call('guestbook.submit', rec).catch((e) => console.warn('[방명록] 저장 실패', e));
        return r;
      };
    }
    if (!native.available) {
      // 웹 미리보기: 결제를 시연 결제 내역에 남겨 관리자 화면의 '결제 취소'를 시험할 수 있게
      a.reEnroll = async (x) => {
        const r = await base.reEnroll(x);
        if (x.payment && x.payment.id !== 'desk' && x.quote.total > 0) {
          await store.addPayment({ id: 'PAY-' + Date.now(), approvalNo: String(Math.floor(10000000 + Math.random() * 89999999)), amount: x.quote.total,
            item: itemTitle(x), method: x.payment.title, approvedAt: new Date().toISOString(), status: 'approved', demo: true,
            memberId: x.member && x.member.id, memberName: x.member && x.member.name, programId: x.programs.map((p) => p.id).join(','), receiptNo: r.receiptNo });
        }
        return r;
      };
    }
    if (native.available) {
      a.reEnroll = async (x) => {
        const paid = x.payment && x.payment.id !== 'desk' && x.quote.total > 0;
        // 통합플랫폼: 접수 → 카드 승인 → 승인 기록 → 등록 확정 → 플랫폼 영수증까지 앱이 한 번에 (기존 키오스크와 같은 순서)
        if (platformOn() && paid) {
          return viaApp('platform.retakePay', { member: { id: x.member.id, name: x.member.name },
            items: x.programs.map((p) => ({ id: p.id, name: p.name, raw: p.raw, months: x.months })), installment: x.installment || 0, methodTitle: x.payment.title }, 180000);
        }
        if (platformOn()) return { receiptNo: 'DESK-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + String(Date.now()).slice(-4) }; // 안내데스크 결제: 플랫폼에는 데스크에서 등록
        let ok = null;
        if (paid) {
          ok = await native.call('payment.approve', { amount: x.quote.total, item: itemTitle(x), method: x.payment.id, methodTitle: x.payment.title, installment: x.installment || 0,
            member: { id: x.member && x.member.id, name: x.member && x.member.name }, program: { id: x.programs.map((p) => p.id).join(','), name: itemTitle(x), term: `${x.months}개월` } }, 120000);
          if (!ok.approved) throw new Error(ok.message || '결제가 승인되지 않았어요.');
        }
        const r = await base.reEnroll(x);
        if (paid) {
          // 영수증(기존 키오스크와 같은 내용: 품목·개월·금액·할인·합계 + 신용카드 매출전표) — 결제 기록에도 남겨 다시 출력·취소전표에 씀
          const receipt = {
            title: '수강 등록 영수증', receiptNo: r.receiptNo,
            member: { name: x.member && x.member.name, id: x.member && x.member.id },
            items: x.quote.items.map((q) => ({ name: q.name, detail: q.start && q.end ? `${q.start}~${q.end}` : '', qty: `${q.months}개월`, amount: q.amount })),
            discount: x.quote.items.reduce((s, q) => s + (q.discount || 0) + (q.addDiscount || 0), 0),
            total: x.quote.total,
            card: Object.assign({ installment: x.installment || 0, approvalNo: ok.approvalNo, amount: x.quote.total }, ok.card || {}),
          };
          // 결제 기록에 접수번호·영수증을 붙여 둠 (결제 취소 때 회원관리 시스템에 함께 보냄)
          if (ok.approvalNo) native.call('payment.attach', { approvalNo: ok.approvalNo, receiptNo: r.receiptNo, receipt }).catch(() => {});
          native.call('device.printReceipt', { receipt }).catch(() => {});
        }
        return Object.assign(r, ok ? { approvalNo: ok.approvalNo } : {});
      };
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
    const menus = (KK.settings && KK.settings.menus) || {};
    services.forEach((s) => { s.hidden = menus[s.id] === false; });
  }
  function apply(settings) {
    KK.settings = merge(defaultSettings(), settings);
    if (!kioskRef) return;
    kioskRef.opts.idleSeconds = Number(KK.settings.screen.idleSeconds) || 90;
    kioskRef.opts.resultSeconds = Number(KK.settings.screen.resultSeconds) || kioskRef.opts.resultSeconds || 15;
    applyMenus(kioskRef.services);
    kioskRef.setBrand({ place: KK.settings.kiosk.location }); // 처음 화면이면 다시 그림
  }

  async function boot(cfg, opts = {}) {
    let saved = {};
    try { saved = await store.getSettings(); } catch (e) { console.warn('[KioskRuntime] 설정을 못 읽어 기본값으로 시작', e); }
    KK.settings = merge(defaultSettings(), saved);
    const s = KK.settings;
    applyMenus(cfg.services);

    const kiosk = KK.create(Object.assign({ el: opts.el || '#kiosk' }, cfg, {
      adapter: wrapAdapter(cfg.adapter),
      idleSeconds: Number(s.screen.idleSeconds) || cfg.idleSeconds || 90,
      resultSeconds: Number(s.screen.resultSeconds) || cfg.resultSeconds || 15,
      brand: Object.assign({}, cfg.brand, { place: s.kiosk.location || (cfg.brand && cfg.brand.place) }),
      admin: { taps: 5, within: 3000, onOpen: (k) => KK.admin.open(k, store) },
    }));
    kioskRef = kiosk;
    if (opts.frame) KK.fitTo(kiosk, opts.frame, opts.fit || {});

    if (native.available) {
      native.call('app.log', { level: 'info', message: '화면 준비됨', data: { services: cfg.services.length } }).catch(() => {});
      // 서버에서 받은 광고 (없으면 화면에 들어 있는 기본 배너)
      native.call('ads.get').then((ads) => { if (ads && ads.length) kiosk.setAds(ads); }).catch(() => {});
      native.on((event, data) => {
        if (event === 'ads.changed' && data && data.length) kiosk.setAds(data);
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
    // 통합플랫폼 연동: 공지사항·휴관일·재등록 기간을 1분마다 다시 확인 (기존 키오스크도 계속 확인함)
    const refreshCenter = async () => {
      const on = native.available && ((KK.settings || {}).member || {}).mode === 'platform';
      try {
        const info = on ? await native.call('platform.info', {}, 20000) : null;
        KK.platformInfo = info;
        kiosk.setNotices(info ? info.notices : [], info ? info.holiday : false);
      } catch (e) { console.warn('[통합플랫폼] 공지·휴관일을 확인하지 못했어요', e); }
    };
    refreshCenter();
    setInterval(refreshCenter, 60000);
    return kiosk;
  }

  global.KioskRuntime = { boot, apply, store, defaultSettings, merge, getPath, setPath, SECRETS };
})(window);
