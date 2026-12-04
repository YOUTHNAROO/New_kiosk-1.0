/* ==========================================================================
   KioskKit · 기본 단계(Step) 타입
   identify · keypad · choice · review · content · result
   새 타입은 KioskKit.registerStep('이름', { render(step, ctx, api) { ... } }) 로 추가합니다.
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const { h, icon, val, registerStep } = KK;
  /** 없는·만료된 회원증 등: 이유를 드러내지 않는 공통 안내 */
  KK.CARD_HELP = '사용할 수 없는 회원증이에요. 1층 안내데스크에 문의해 주세요.';

  /* ---- UI 조각 (화면 밖에서도 재사용 가능) ------------------------------ */
  // placeholder: 자리 수가 정해지지 않은 번호(format 'free')가 비어 있을 때 입력 칸에 보이는 안내
  function numberPad({ value = '', length = 4, format = 'digits', mask = false, placeholder = '', onChange, onComplete } = {}) {
    let v = value;
    const disp = h('div', { class: 'kk-display', 'aria-live': 'polite' });
    const slot = (i) => h('span', { class: 'kk-display__d' + (i < v.length ? '' : ' is-empty') },
      i < v.length ? (mask && i < v.length - 1 ? '•' : v[i]) : '•');
    const sep = (c) => h('span', { class: 'kk-display__sep' }, c || '-');
    const paint = () => {
      disp.classList.toggle('is-filled', v.length === length);
      if (format === 'phone') KK.fill(disp, [h('span', { class: 'kk-display__fix' }, '010'), sep(), [0, 1, 2, 3].map(slot), sep(), [4, 5, 6, 7].map(slot)]);
      else if (format === 'date') KK.fill(disp, [[0, 1, 2, 3].map(slot), sep('.'), [4, 5].map(slot), sep('.'), [6, 7].map(slot)]); // YYYY.MM.DD
      else if (format === 'free') KK.fill(disp, (v.length ? Array.from(v, (_, i) => slot(i)) : placeholder ? [h('span', { class: 'kk-display__ph' }, placeholder)] : [slot(0)])); // 자리 수가 정해지지 않은 번호 (회원번호·계좌번호)
      else KK.fill(disp, Array.from({ length }, (_, i) => slot(i)));
    };
    const press = (k) => {
      if (k === 'del') v = v.slice(0, -1);
      else if (k === 'clr') v = '';
      else if (v.length < length) v += k;
      else return;
      paint();
      if (onChange) onChange(v);
      if (v.length === length && /\d/.test(k) && onComplete) onComplete(v);
    };
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clr', '0', 'del'];
    const pad = h('div', { class: 'kk-keypad' }, keys.map((k) =>
      h('button', { class: 'kk-key' + (k.length > 1 ? ' kk-key--fn' : ''), 'aria-label': k === 'del' ? '한 글자 지우기' : k === 'clr' ? '전체 지우기' : k, onclick: () => press(k) },
        k === 'del' ? icon('backspace') : k === 'clr' ? '전체삭제' : k)));
    paint();
    return h('div', { class: 'kk-numpad' }, disp, pad);
  }

  function badge(b) {
    if (!b) return null;
    const o = typeof b === 'string' ? { text: b } : b;
    return h('span', { class: 'kk-badge' + (o.tone ? ' kk-badge--' + o.tone : '') }, o.text);
  }

  function notice(n) {
    if (!n) return null;
    const o = typeof n === 'string' ? { text: n } : n;
    return h('div', { class: 'kk-notice' + (o.tone ? ' kk-notice--' + o.tone : '') }, icon(o.tone === 'warn' ? 'alert' : 'info'),
      h('div', null,
        o.title ? h('strong', null, o.title) : null,
        o.text || null,
        o.items ? h('ul', null, o.items.map((t) => h('li', null, t))) : null));
  }

  function summary(rows) {
    return h('div', { class: 'kk-card' }, h('dl', { class: 'kk-summary' }, (rows || []).filter(Boolean).map((r) =>
      h('div', { class: 'kk-summary__row' + (r[2] && r[2].total ? ' kk-summary__row--total' : '') }, h('dt', null, r[0]), h('dd', null, r[1])))));
  }

  /* 시연용 QR 모양 (실제 QR 아님 — 운영 시 서버가 준 QR 이미지로 교체) */
  function qrBox(text, caption) {
    const n = 29, u = 10;
    const c = h('canvas', { width: n * u, height: n * u, role: 'img', 'aria-label': 'QR 코드' });
    const g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, n * u, n * u); g.fillStyle = '#111111';
    let s = [...String(text)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
    const inFinder = (x, y) => (x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9);
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) if (!inFinder(x, y) && rnd() > 0.52) g.fillRect(x * u, y * u, u, u);
    const finder = (fx, fy) => { for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      const edge = i === 0 || j === 0 || i === 6 || j === 6, core = i >= 2 && i <= 4 && j >= 2 && j <= 4;
      if (edge || core) g.fillRect((fx + i) * u, (fy + j) * u, u, u); } };
    finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
    return h('figure', { class: 'kk-qr' }, c, h('figcaption', null, caption || '시연용 QR · 운영 시 실제 발급 링크로 바뀝니다'));
  }

  /* 시연 버튼: 실제 리더기 대신 카드를 댄 것처럼 */
  const demoButtons = (cards, onTag) => (onTag && cards.length ? h('div', { class: 'kk-demo' }, h('span', { class: 'kk-demo__tag' }, '시연'), cards.map((c) =>
    h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => onTag(c.id) }, c.label))) : null);

  function tagZone(step, onTag, cards) {
    return h('div', { class: 'kk-tagzone' },
      h('span', { class: 'kk-tagzone__art', 'aria-hidden': 'true', html: KK.icons.tagArt }),
      h('div', { class: 'kk-tagzone__text' }, val(step.tagText) || '회원카드를 아래 리더기에 대 주세요'),
      h('div', { class: 'kk-tagzone__hint' }, val(step.tagHint) || '모바일 회원카드는 QR 화면을 리더기에 비춰 주세요'),
      h('span', { class: 'kk-tagzone__arrow' }, icon('arrowDown')),
      demoButtons(cards || [{ id: 'DEMO-CARD', label: '카드 태그하기' }], onTag));
  }

  /* 카드 리더 연결
     - 대부분의 USB RF 리더는 카드를 대면 카드 번호를 키보드처럼 빠르게 치고 Enter를 누릅니다.
       회원 확인 화면이 떠 있는 동안 그렇게 들어온 글자를 카드 인식으로 처리합니다.
     - 업체 SDK를 쓰는 리더는 윈도우 앱이 'card.read' 알림({ cardId })을 보내면 됩니다. */
  function listenCardReader(onCard) {
    let buf = '', last = 0;
    const onKey = (e) => {
      if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      const now = Date.now();
      if (now - last > 150) buf = '';
      last = now;
      if (e.key === 'Enter') { if (buf.length >= 6) { e.preventDefault(); onCard(buf); } buf = ''; }
      else if (e.key.length === 1 && e.key > ' ') buf += e.key; // QR 은 '-'·'/'·':' 같은 기호도 담음
    };
    document.addEventListener('keydown', onKey, true);
    const off = KK.native && KK.native.available ? KK.native.on((ev, d) => { if (ev === 'card.read' && d && d.cardId) onCard(d.cardId); }) : null;
    return () => { document.removeEventListener('keydown', onKey, true); if (off) off(); };
  }

  /* ---- identify: 회원 확인 (회원카드 태그 / 휴대폰 번호) -----------------
     methods: ['card','phone','memberNo'(회원번호)] (기본 card·phone, 카드가 먼저) · layout: 'combined' 면 탭 없이 한 화면에서 카드·휴대폰
     menu: 통합플랫폼 메뉴 구분 (MEMBER_REG 재등록 · MEMBER_REFUND 환불 · MEMBER_FREESPACE 자유공간) — 어댑터에 그대로 넘김
     한 휴대폰 번호에 회원이 여러 명이면(어댑터가 { candidates } 를 줌) 이름을 골라서 확인
     allowUnknown: 등록 안 된 휴대폰 번호도 '처음 온 방문자'로 통과
     demoCards: [{ id, label }] 시연 버튼
     staff: true 면 직원 QR(KioskKit.staff)을 받아 ctx.member = { staff: true, name } 으로 넘김 (주차·콤마 메뉴)
     notice: 화면 위 안내 (예: '콤마 이용 제한 중')
     결과: ctx.member (+ via: 'card' | 'phone'), ctx.data.idMethod */
  registerStep('identify', {
    render(step, ctx, api) {
      // 회원증 연동 설정(KioskKit.settings.memberCard): off → 휴대폰 번호만, reader → 시연 버튼 없이 실제 리더만
      const mc = (KK.settings && KK.settings.memberCard) || {};
      let methods = (val(step.methods, ctx) || ['card', 'phone']).filter((m) => !(m === 'card' && mc.mode === 'off'));
      if (!methods.length) methods = ['phone'];
      const field = step.field || 'member';
      const combined = step.layout === 'combined' && methods.includes('card') && methods.includes('phone');
      const cards = mc.mode && mc.mode !== 'demo' ? [] : val(step.demoCards, ctx) || [{ id: 'DEMO-CARD', label: '회원카드 태그' }, { id: 'DEMO-EXPIRED', label: '만료된 회원증' }];
      let method = methods[0], phone = '', memberNo = '', viaCard = false;
      const menu = val(step.menu, ctx) || null;

      const lookup = async (query) => {
        // 직원 QR: 이 단계가 받으면 직원으로, 아니면 안내만
        const staff = query.cardId && KK.staff ? await KK.staff.check(query.cardId) : null;
        if (staff) {
          if (!step.staff) throw new Error('직원 QR은 주차·콤마 메뉴와 관리자 화면에서 써요.');
          const s = { staff: true, id: staff.id, name: staff.name, via: 'staff', groups: [] };
          ctx.member = s; api.set(field, s); api.set('idMethod', 'staff');
          return s;
        }
        let m = await api.busy(Promise.resolve(api.adapter.findMember(Object.assign({ menu }, query))), '회원 정보를 확인하는 중');
        // 한 번호에 여러 명 (가족이 같은 번호로 가입) → 이름 고르기
        if (m && m.candidates) {
          const list = m.candidates;
          const i = await api.kiosk.pick({ title: '누구인가요?', message: '이 번호로 가입한 회원이 여러 명이에요. 본인 이름을 골라 주세요.',
            items: list.map((x) => ({ title: x.name, desc: [x.phoneMasked, x.birthYear ? `${x.birthYear}년생` : ''].filter(Boolean).join(' · ') })) });
          if (i < 0) return null;
          m = await api.busy(Promise.resolve(api.adapter.findMember({ menu, memberNo: list[i].id, phone: query.phone })), '회원 정보를 확인하는 중');
        }
        if (m && m.cardType === 'staff') {
          if (!step.staff) throw new Error('직원 QR은 주차·콤마 메뉴와 관리자 화면에서 써요.');
          m.staff = true;
        }
        if (!m && step.allowUnknown && query.phone) {
          m = { guest: true, phone: query.phone, masked: '', phoneMasked: `010-••••-${query.phone.slice(-4)}`, groups: [] };
        }
        // 회원증이 없거나 만료된 경우 이유를 화면에 드러내지 않고 같은 안내만 (확인은 회원 시스템 쪽에서)
        if (!m) throw new Error(query.cardId ? KK.CARD_HELP : query.memberNo ? '일치하는 회원이 없어요. 회원번호를 다시 확인해 주세요.' : val(step.notFound, ctx) || '일치하는 회원이 없어요. 번호를 다시 확인해 주세요.');
        m.via = query.cardId ? 'card' : query.memberNo ? 'memberNo' : 'phone';
        if (query.phone) m.phoneInput = query.phone; // 본인 인증(verify) 단계에서 씀
        ctx.member = m;
        api.set(field, m);
        api.set('idMethod', m.via);
        return m;
      };
      const byCard = async (cardId) => {
        if (viaCard) return;
        try { viaCard = true; if (await lookup({ cardId })) api.next(); else viaCard = false; }
        catch (e) { viaCard = false; api.toast(e.message); }
      };
      api.onLeave(listenCardReader(byCard));
      api.beforeNext(async () => {
        if (viaCard) return;
        if (method === 'memberNo') { if (!(await lookup({ memberNo }))) return false; return; }
        // confirmPhone: "010-1234-5678 전화번호가 맞나요?" 를 먼저 묻기
        if (step.confirmPhone) {
          const ok = await api.kiosk.confirm({ title: `010-${phone.slice(0, 4)}-${phone.slice(4)}`, message: '이 전화번호가 맞나요?', okLabel: '네, 맞아요', cancelLabel: '다시 입력' });
          if (!ok) return false;
        }
        if (!(await lookup({ phone: '010' + phone }))) return false; // 여러 명 중 고르기를 취소함
      });
      const noPad = () => numberPad({ value: memberNo, length: 12, format: 'free', placeholder: '회원카드에 적힌 회원번호', onChange: (v) => { memberNo = v; api.setNextEnabled(v.length >= 4); } });
      const pad = () => numberPad({ value: phone, length: 8, format: 'phone', onChange: (v) => { phone = v; api.setNextEnabled(v.length === 8); } });

      const top = notice(val(step.notice, ctx));
      if (combined) {
        api.setNextEnabled(false);
        api.setNextLabel(val(step.nextLabel, ctx) || '확인');
        return [top, h('div', { class: 'kk-idboth' },
          h('div', { class: 'kk-idboth__card' },
            h('span', { class: 'kk-idboth__art', 'aria-hidden': 'true', html: KK.icons.tagArt }),
            h('div', { class: 'kk-idboth__text' },
              h('strong', null, val(step.tagText, ctx) || '회원증을 아래 리더기에 대 주세요'),
              h('span', null, val(step.tagHint, ctx) || '대기만 하면 바로 확인돼요'),
              demoButtons(cards, byCard))),
          h('div', { class: 'kk-idboth__or' }, '또는 휴대폰 번호'),
          pad())];
      }

      const tabs = methods.length > 1 ? h('div', { class: 'kk-tabs', role: 'tablist' }) : null;
      const pane = h('div', { class: 'kk-idpane' });
      const draw = () => {
        if (tabs) KK.fill(tabs, methods.map((m) => h('button', {
          class: 'kk-tab', role: 'tab', 'aria-selected': String(m === method), onclick: () => { method = m; draw(); },
        }, icon(m === 'phone' ? 'phone' : m === 'memberNo' ? 'idcard' : 'cardTag'), m === 'phone' ? '휴대폰 번호' : m === 'memberNo' ? '회원번호' : '회원카드 태그')));
        if (method === 'memberNo') {
          KK.fill(pane, [noPad()]); // 안내는 입력 칸 안에 (숫자키가 줄지 않게)
          api.setNextEnabled(memberNo.length >= 4);
          api.setNextLabel(val(step.nextLabel, ctx) || '확인');
        } else if (method === 'phone') {
          KK.fill(pane, [pad()]);
          api.setNextEnabled(phone.length === 8);
          api.setNextLabel(val(step.nextLabel, ctx) || '확인');
        } else {
          KK.fill(pane, [tagZone(step, byCard, cards)]);
          api.setNextEnabled(false);
        }
        api.fit();
      };
      draw();
      return [top, tabs, pane];
    },
  });

  /* ---- verify: 휴대폰 인증번호로 본인 확인 ---------------------------------
     adapter.sendAuthCode({ phone }) → { requestId, expiresIn(초), demoCode?(시연용) }
     adapter.verifyAuthCode({ requestId, code }) → { ok, message }
     phone: 기본은 회원 확인 단계에서 누른 번호(ctx.member.phoneInput) */
  registerStep('verify', {
    render(step, ctx, api) {
      const len = step.length || 6;
      const phone = val(step.phone, ctx) || (ctx.member && ctx.member.phoneInput) || '';
      const masked = phone ? `010-••••-${phone.slice(-4)}` : '휴대폰';
      let req = null, left = 0, code = '', tries = 0;
      const info = h('span', { class: 'kk-verify__info' }, '인증번호를 보내는 중이에요…');
      const timerEl = h('strong', { class: 'kk-verify__timer', 'aria-live': 'off' });
      const demo = h('div', { class: 'kk-verify__demo' });
      const paint = () => {
        if (!req) return;
        timerEl.textContent = left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '시간 초과';
        timerEl.classList.toggle('is-low', left <= 30);
      };
      const send = async () => {
        try {
          req = await api.busy(Promise.resolve(api.adapter.sendAuthCode({ phone })), '인증번호를 보내는 중');
          left = req.expiresIn || 180; tries = 0;
          info.textContent = `${masked}(으)로 보냈어요.`; // 짧게: 좁은 화면에서 남은 시간과 한 줄에
          KK.fill(demo, req.demoCode ? [`시연 인증번호: ${req.demoCode}`] : []);
          api.setNextEnabled(code.length === len);
          paint();
        } catch (e) { info.textContent = '인증번호를 보내지 못했어요.'; api.toast(e.message || '인증번호를 보내지 못했어요.'); }
        api.fit(); // 안내·시연 인증번호 줄이 늘어난 만큼 다시 한 화면에 맞춤
      };
      const t = setInterval(() => { if (req && left > 0) { left -= 1; paint(); if (!left) api.setNextEnabled(false); } }, 1000);
      api.onLeave(() => clearInterval(t));
      api.beforeNext(async () => {
        if (!req) throw new Error('인증번호를 먼저 받아 주세요.');
        if (left <= 0) throw new Error('인증 시간이 지났어요. 인증번호를 다시 받아 주세요.');
        const r = await api.busy(Promise.resolve(api.adapter.verifyAuthCode({ requestId: req.requestId, code })), '인증번호를 확인하는 중');
        if (!r || !r.ok) {
          tries += 1;
          if (tries >= 5) { left = 0; paint(); api.setNextEnabled(false); throw new Error('5번 틀려서 인증을 멈췄어요. 인증번호를 다시 받아 주세요.'); }
          throw new Error(`${(r && r.message) || '인증번호가 맞지 않아요.'} (${tries}/5)`);
        }
        api.set(step.field || 'verified', true);
      });
      api.setNextEnabled(false);
      api.setNextLabel(val(step.nextLabel, ctx) || '인증하기');
      send();
      return h('div', { class: 'kk-verify' },
        h('div', { class: 'kk-verify__head' }, h('div', { class: 'kk-verify__text' }, info, timerEl),
          h('button', { class: 'kk-btn kk-btn--ghost', onclick: () => send() }, icon('refresh'), '다시 받기')),
        demo,
        numberPad({ length: len, onChange: (v) => { code = v; api.setNextEnabled(v.length === len && left > 0); } }));
    },
  });

  /* ---- keypad: 숫자 입력 (차량번호 뒤 4자리 등) -------------------------- */
  registerStep('keypad', {
    render(step, ctx, api) {
      // minLength 를 주면 그 자리 수부터 length 까지 (예: 계좌번호 8–16자리)
      const f = step.field, len = step.length || 4, min = step.minLength || len;
      const ok = (v) => (v || '').length >= min && (v || '').length <= len;
      api.setNextEnabled(ok(api.get(f)));
      // validate(값, ctx) → 오류 문장 또는 null (예: 생년월일 날짜 확인)
      if (step.validate) api.beforeNext(() => { const err = step.validate(api.get(f), ctx); if (err) throw new Error(err); });
      return [notice(val(step.notice, ctx)), numberPad({
        value: api.get(f) || '', length: len, format: step.format || (min < len ? 'free' : undefined), mask: step.mask,
        onChange: (v) => { api.set(f, v); api.setNextEnabled(ok(v)); },
        onComplete: step.autoNext ? () => setTimeout(() => api.next(), 200) : null,
      })];
    },
  });

  /* ---- pin: 간편비밀번호 (숫자 6자리) -----------------------------------
     mode 'verify': check(ctx, adapter, pin) → { ok, message } 로 확인, 5번 틀리면 멈춤
     mode 'set'   : 두 번 눌러 같으면 ctx.data[field] 에 저장 (쉬운 번호는 거절) */
  registerStep('pin', {
    render(step, ctx, api) {
      const len = step.length || 6;
      const f = step.field || 'pin';
      let value = '', first = null, tries = 0;
      const hint = h('p', { class: 'kk-pin__hint' });
      const holder = h('div');
      const pad = () => { value = ''; api.setNextEnabled(false); KK.fill(holder, [numberPad({ length: len, mask: true, onChange: (v) => { value = v; api.setNextEnabled(v.length === len); } })]); };
      const easy = (p) => /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
      if (step.mode === 'set') {
        hint.textContent = '사용할 숫자 6자리를 눌러 주세요.';
        api.beforeNext(() => {
          if (first === null) {
            if (easy(value)) { pad(); throw new Error('같은 숫자나 연속된 숫자는 쓸 수 없어요.'); }
            first = value; hint.textContent = '확인을 위해 한 번 더 눌러 주세요.'; pad(); return false;
          }
          if (value !== first) { first = null; hint.textContent = '사용할 숫자 6자리를 눌러 주세요.'; pad(); throw new Error('두 번 누른 번호가 달라요. 처음부터 다시 눌러 주세요.'); }
          api.set(f, value);
        });
      } else {
        hint.textContent = val(step.hint, ctx) || '처음 가입할 때 만든 숫자 6자리예요.';
        api.beforeNext(async () => {
          if (tries >= 5) throw new Error('간편비밀번호를 5번 틀렸어요. 1층 안내데스크에 문의해 주세요.');
          const r = await api.busy(Promise.resolve(step.check(ctx, api.adapter, value)), '확인하는 중');
          if (!r || !r.ok) {
            tries += 1; pad();
            throw new Error(tries >= 5 ? '간편비밀번호를 5번 틀렸어요. 1층 안내데스크에 문의해 주세요.' : `${(r && r.message) || '간편비밀번호가 맞지 않아요.'} (${tries}/5)`);
          }
        });
      }
      pad();
      return h('div', { class: 'kk-pin' }, hint, holder,
        step.mode === 'set' ? null : h('button', { class: 'kk-pin__forgot', onclick: () => api.toast('간편비밀번호는 1층 안내데스크에서 다시 만들 수 있어요.') }, '간편비밀번호를 잊었어요'));
    },
  });

  /* ---- choice: 목록에서 고르기 (단일/복수, 리스트/그리드, 비동기 목록) ----- */
  registerStep('choice', {
    list: true, // 목록이라 넘치면 스크롤 허용
    render(step, ctx, api) {
      const f = step.field, multi = !!step.multiple;
      const key = (o) => (o && typeof o === 'object' ? o.id != null ? o.id : JSON.stringify(o) : o);
      let selected = api.get(f), opts = [];
      const isSel = (o) => (multi ? (selected || []).some((s) => key(s) === key(o)) : selected != null && key(selected) === key(o));
      // optional: 안 골라도 다음으로 (버튼이 '건너뛰기'로 바뀜)
      const sync = () => {
        const none = multi ? !(selected || []).length : selected == null;
        api.setNextEnabled(!!step.optional || !none);
        if (step.optional) api.setNextLabel(none ? '건너뛰기' : val(step.nextLabel, ctx) || '다음');
      };
      const layoutClass = step.layout === 'grid' ? ' kk-options--grid' : step.layout === 'chips' ? ' kk-options--chips' : '';
      const list = h('div', { class: 'kk-options' + layoutClass, role: multi ? 'group' : 'radiogroup', '--kk-opt-cols': step.columns || null });
      const pick = (o) => {
        if (multi) { const rest = (selected || []).filter((s) => key(s) !== key(o)); selected = isSel(o) ? rest : rest.concat([o]); }
        else selected = o;
        api.set(f, selected);
        [...list.children].forEach((n, i) => n.setAttribute('aria-checked', String(isSel(opts[i]))));
        sync();
        if (step.autoNext && !multi) setTimeout(() => api.next(), 220);
      };
      const draw = (arr) => {
        opts = arr || [];
        if (!opts.length) { list.replaceChildren(h('div', { class: 'kk-empty' }, val(step.empty, ctx) || '선택할 수 있는 항목이 없어요.')); api.setNextEnabled(!!step.optional); return; }
        if (!multi && selected != null && !opts.some((o) => key(o) === key(selected))) { selected = null; api.set(f, null); }
        // preselectSingle: 고를 게 하나뿐이면 미리 골라 둠 (그래도 '다음'은 직접 누름)
        if (step.preselectSingle && opts.length === 1 && (multi ? !(selected || []).length : selected == null)) {
          selected = multi ? [opts[0]] : opts[0];
          api.set(f, selected);
        }
        list.replaceChildren(...opts.map((o) => {
          const v = step.view ? step.view(o, ctx) : typeof o === 'object' ? o : { title: String(o) };
          return h('button', { class: 'kk-option', role: multi ? 'checkbox' : 'radio', 'aria-checked': String(isSel(o)), 'aria-disabled': v.disabled ? 'true' : null, onclick: () => pick(o) },
            // image: 사진(예: 입차 사진)이 있으면 아이콘 대신 사진
            v.image ? h('img', { class: 'kk-option__img', src: v.image, alt: v.imageAlt || '', draggable: 'false' })
              : v.icon ? h('span', { class: 'kk-option__icon', html: KK.icons[v.icon] || v.icon }) : null,
            h('span', { class: 'kk-option__main' },
              v.eyebrow ? h('span', { class: 'kk-option__eyebrow' }, v.eyebrow) : null,
              h('span', { class: 'kk-option__title' }, v.title),
              v.desc ? h('span', { class: 'kk-option__desc' }, v.desc) : null,
              v.meta && v.meta.length ? h('span', { class: 'kk-option__meta' }, v.meta.filter(Boolean).map((m) => h('span', null, m))) : null),
            v.badge || v.value ? h('span', { class: 'kk-option__side' }, badge(v.badge), v.value ? h('span', { class: 'kk-option__value' }, v.value) : null) : null,
            h('span', { class: 'kk-check', 'aria-hidden': 'true' }, icon('check')));
        }));
        sync();
      };
      api.setNextEnabled(false);
      const src = val(step.options, ctx);
      if (src && typeof src.then === 'function') {
        list.replaceChildren(h('div', { class: 'kk-empty' }, '목록을 불러오는 중…'));
        src.then(draw, (e) => list.replaceChildren(h('div', { class: 'kk-empty' }, (e && e.message) || '목록을 불러오지 못했어요.')));
      } else draw(src);
      return [notice(val(step.notice, ctx)), list]; // notice: 목록 위 안내 (선택)
    },
  });

  /* ---- slots: 예약 시간 고르기 --------------------------------------------
     source(ctx) → { dateLabel, open: '10:00', close: '21:00', booked: ['14:00', …] }
     unitMinutes(기본 30) 단위 칸을 눌러 고르고, 옆 칸을 이어서 누르면 maxSlots(기본 4)까지 늘어남.
     앞·뒤 끝 칸을 다시 누르면 줄어들고, 한 칸만 고른 상태에서 다시 누르면 취소.
     결과: ctx.data[field] = { start, end, minutes, count } */
  registerStep('slots', {
    list: true,
    render(step, ctx, api) {
      const f = step.field || 'slot';
      const unit = step.unitMinutes || 30, max = step.maxSlots || 4;
      const p2 = (n) => String(n).padStart(2, '0');
      const toMin = (t) => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
      const fmt = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
      const dur = (n) => { const m = n * unit; return [m >= 60 ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' '); };
      let slots = [], sel = null; // { a, b } 칸 번호 (양끝 포함)
      const pick = h('div', { class: 'kk-slots__pick', 'aria-live': 'polite' });
      const grid = h('div', { class: 'kk-slots__grid', role: 'group', 'aria-label': '예약 시간' });
      const dateEl = h('span', { class: 'kk-slots__date' }, '시간표를 불러오는 중…');
      const head = h('div', { class: 'kk-slots__head' }, dateEl,
        h('span', { class: 'kk-slots__legend' },
          h('span', null, h('i', { class: 'is-sel' }), '고른 시간'), h('span', null, h('i'), val(step.freeText, ctx) || '예약 가능'), h('span', null, h('i', { class: 'is-off' }), val(step.offText, ctx) || '예약됨·지난 시간')));

      const paint = () => {
        [...grid.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!sel && i >= sel.a && i <= sel.b)));
        if (sel) {
          const s = slots[sel.a].start, e = slots[sel.b].start + unit, n = sel.b - sel.a + 1;
          KK.fill(pick, [h('strong', null, `${fmt(s)} – ${fmt(e)}`), h('span', null, `${dur(n)} · 최대 ${dur(max)}까지 이어서 고를 수 있어요`)]);
          api.set(f, { start: fmt(s), end: fmt(e), minutes: n * unit, count: n });
          api.setNextEnabled(true);
        } else {
          KK.fill(pick, [h('strong', null, '시작 시간을 눌러 주세요'), h('span', null, `옆 칸을 이어서 누르면 ${dur(max)}까지 늘어나요`)]);
          api.set(f, null);
          api.setNextEnabled(false);
        }
      };
      const tap = (i) => {
        if (!sel) sel = { a: i, b: i };
        else if (i === sel.b + 1 || i === sel.a - 1) {
          if (sel.b - sel.a + 1 >= max) { api.toast(val(step.maxMessage, ctx) || `한 번에 최대 ${dur(max)}까지 예약할 수 있어요.`); return; }
          if (i > sel.b) sel.b = i; else sel.a = i;
        } else if (i === sel.a && i === sel.b) sel = null;
        else if (i === sel.a) sel.a += 1;
        else if (i === sel.b) sel.b -= 1;
        else sel = { a: i, b: i };
        paint();
      };

      api.setNextEnabled(false);
      Promise.resolve(val(step.source, ctx)).then((d) => {
        dateEl.textContent = d.dateLabel || '오늘';
        const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
        const booked = new Set(d.booked || []);
        const blocked = d.blocked || {}; // { 'HH:MM': '대관중' } — 이용 제한 사유
        slots = [];
        for (let m = toMin(d.open); m + unit <= toMin(d.close); m += unit) {
          const past = m < nowMin, taken = booked.has(fmt(m)), why = blocked[fmt(m)];
          slots.push({ start: m, free: !past && !taken && !why, note: past ? '지난 시간' : why || (taken ? '예약됨' : '') });
        }
        if (!slots.some((s) => s.free)) {
          KK.fill(grid, [h('div', { class: 'kk-empty', style: 'grid-column: 1 / -1' }, val(step.empty, ctx) || '오늘은 더 예약할 수 있는 시간이 없어요.')]);
          KK.fill(pick, []);
          return;
        }
        KK.fill(grid, slots.map((s, i) => h('button', { class: 'kk-slot', 'aria-pressed': 'false', 'aria-disabled': s.free ? null : 'true', onclick: () => tap(i) },
          fmt(s.start), s.note ? h('small', null, s.note) : null)));
        const prev = api.get(f);
        if (prev) { const a = slots.findIndex((s) => fmt(s.start) === prev.start); if (a >= 0) sel = { a, b: a + prev.count - 1 }; }
        paint();
      }, (e) => KK.fill(grid, [h('div', { class: 'kk-empty', style: 'grid-column: 1 / -1' }, (e && e.message) || '시간표를 불러오지 못했어요.')]));
      return [notice(val(step.notice, ctx)), head, grid, pick];
    },
  });

  /* ---- review: 확인 + 안내 + 동의 ----------------------------------------- */
  registerStep('review', {
    render(step, ctx, api) {
      const out = [summary(val(step.rows, ctx)), notice(val(step.notice, ctx))];
      if (step.agree) {
        const f = step.agreeField || 'agreed';
        let on = !!api.get(f);
        const box = h('button', { class: 'kk-agree', role: 'checkbox', 'aria-checked': String(on), onclick: () => {
          on = !on; box.setAttribute('aria-checked', String(on)); api.set(f, on); api.setNextEnabled(on);
        } }, h('span', { class: 'kk-check', 'aria-hidden': 'true' }, icon('check')), val(step.agree, ctx));
        out.push(box);
        api.setNextEnabled(on);
      }
      return out;
    },
  });

  /* ---- content: 자유 화면 (render 함수가 요소/HTML 반환) ------------------ */
  registerStep('content', {
    render(step, ctx, api) {
      const r = step.render(ctx, api);
      return typeof r === 'string' ? h('div', { html: r }) : r;
    },
  });

  /* ---- result: 완료 화면 (자동 복귀 카운트다운) -------------------------- */
  registerStep('result', {
    terminal: true,
    render(step, ctx, api) {
      const k = api.kiosk;
      k.state.screen = 'result';
      const tone = val(step.tone, ctx) || 'success';
      let left = k.opts.resultSeconds;
      const label = h('span', null, `처음으로 (${left})`);
      const t = setInterval(() => { left -= 1; label.textContent = `처음으로 (${left})`; if (left <= 0) k.home(); }, 1000);
      k._timers.add(t);
      k.emit('complete', { service: ctx.service.id, data: ctx.data, member: ctx.member });
      const qr = val(step.qr, ctx), rows = val(step.rows, ctx), photo = val(step.photo, ctx);
      return h('section', { class: 'kk-result' },
        h('div', { class: 'kk-result__mark kk-result__mark--' + tone }, icon(tone === 'success' ? 'checkBold' : 'info')),
        h('h2', { class: 'kk-result__title' }, val(step.title, ctx)),
        step.message ? h('p', { class: 'kk-result__msg' }, val(step.message, ctx)) : null,
        qr ? qrBox(qr) : null,
        // photo: { src, caption } — 예: 주차 완료 화면의 입차 사진
        photo && photo.src ? h('figure', { class: 'kk-result__photo' }, h('img', { src: photo.src, alt: photo.alt || photo.caption || '', draggable: 'false' }),
          photo.caption ? h('figcaption', null, photo.caption) : null) : null,
        rows && rows.length ? h('div', { class: 'kk-result__card' }, summary(rows)) : null,
        step.notice ? h('div', { class: 'kk-result__note' }, notice(val(step.notice, ctx))) : null,
        h('div', { class: 'kk-result__foot' }, h('div', { class: 'kk-actions' },
          h('button', { class: 'kk-btn kk-btn--primary', onclick: () => k.home() }, icon('home'), label))));
    },
  });

  KK.ui = { numberPad, badge, notice, summary, qrBox, tagZone, listenCardReader };
})(window);
