/* ==========================================================================
   KioskKit · Core  v0.1
   설정 객체 하나(브랜드·광고·메뉴·단계)로 세로형 터치 키오스크를 그리는 작은 엔진.
   의존성 없음. icons.js → kiosk-core.js → kiosk-steps.js 순서로 불러옵니다.
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = (global.KioskKit = global.KioskKit || {});
  const stepTypes = {};

  /* ---- 작은 DOM 헬퍼 ---------------------------------------------------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('--')) el.style.setProperty(k, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const c of [kids].flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const fill = (el, kids) => { el.replaceChildren(); return append(el, kids); }; // null·배열 안전한 replaceChildren
  const val = (x, ctx) => (typeof x === 'function' ? x(ctx) : x);
  const icon = (name) => (KK.icons && KK.icons[name] ? h('span', { class: 'kk-ico', 'aria-hidden': 'true', html: KK.icons[name] }) : null);
  const pad2 = (n) => String(n).padStart(2, '0');

  /* ---- Kiosk ------------------------------------------------------------ */
  class Kiosk {
    constructor(opts) {
      this.opts = Object.assign({ idleSeconds: 90, warnSeconds: 10, resultSeconds: 15, columns: 2, adLabel: '홍보' }, opts);
      this.adapter = this.opts.adapter || {};
      this.services = (this.opts.services || []).slice();
      this.root = typeof opts.el === 'string' ? document.querySelector(opts.el) : opts.el;
      this.root.classList.add('kk');
      this.root.setAttribute('role', 'application');
      this.root.setAttribute('aria-label', (this.opts.brand && this.opts.brand.name) || '키오스크');
      this.prefs = { text: 'normal', contrast: 'normal', low: 'off', idle: true };
      this._ev = {};
      this._timers = new Set();
      this._beforeNext = [];
      this.state = { screen: 'boot' };

      // 화면 골격: [광고] [바뀌는 화면] [하단 도움 바]
      // 광고와 도움 바는 처음 화면·메뉴 화면 어디서나 그대로 유지되고, 가운데 view만 바뀝니다.
      this.view = h('div', { class: 'kk-view' });
      this.layer = h('div', { class: 'kk-layer' });
      this.adEl = this._buildAd();
      this.utilEl = this._utilBar();
      const low = h('div', { class: 'kk-lownote', 'aria-hidden': 'true' }, icon('lower'),
        h('div', null, h('strong', null, '낮은 화면 모드'), '버튼을 모두 화면 아래쪽으로 옮겼어요'));
      this.root.replaceChildren(this.adEl, low, this.view, this.utilEl, this.layer);

      this.setTheme(this.opts.theme || {});
      this._taps = [];
      this._onActivity = (e) => {
        if (this.state.screen === 'flow') this._resetIdle();
        // 관리자 진입: 헤더 로고를 정해진 시간 안에 N번 누르기 (opts.admin)
        const adm = this.opts.admin;
        if (adm && adm.onOpen && e.target && e.target.closest && e.target.closest('.kk-brand')) {
          const now = Date.now();
          this._taps = this._taps.filter((t) => now - t < (adm.within || 3000)).concat(now);
          if (this._taps.length >= (adm.taps || 5)) { this._taps = []; adm.onOpen(this); }
        }
      };
      this.root.addEventListener('pointerdown', this._onActivity, true);
      // Gymus 방향 키패드. Enter는 버튼의 기본 동작으로 한 번만 처리한다.
      this._onPad = (e) => {
        if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || this._inFlight ||
            !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(e.key) ||
            e.target.closest?.('input,textarea,select,[contenteditable],.kka,.kka-auth') ||
            document.querySelector('.kka,.kka-auth') || (e.target !== document.body && !this.root.contains(e.target))) return;
        if (e.key === 'Enter' && e.repeat) { e.preventDefault(); return; }
        if (this._warn) { e.preventDefault(); this._resetIdle(); return; }
        if (this.state.screen === 'flow') this._resetIdle();
        const area = Array.from(this.root.querySelectorAll('.kk-scrim')).pop() || this.root;
        if (e.key === 'Enter') { if (!area.contains(e.target)) e.preventDefault(); return; }
        e.preventDefault();
        const list = Array.from(area.querySelectorAll('button:enabled')).filter(b =>
          b.tabIndex >= 0 && b.getClientRects().length && !b.closest('[inert],[hidden],[aria-hidden="true"]') &&
          getComputedStyle(b).visibility === 'visible');
        const from = document.activeElement;
        let next = list.find(b => b.matches('.kk-tile, .kk-step button, .kk-result button')) || list[0];
        if (list.includes(from)) {
          const horizontal = ['ArrowLeft', 'ArrowRight'].includes(e.key);
          const sign = ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 1;
          const center = b => {
            const r = b.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
            return horizontal ? [x, y] : [y, x];
          };
          const [x, y] = center(from);
          let best = Infinity;
          next = null;
          for (const b of list) {
            const [a, c] = center(b), forward = (a - x) * sign;
            if (forward < 2) continue;
            const score = forward + 2.5 * Math.abs(c - y);
            if (score < best) { best = score; next = b; }
          }
        }
        next?.focus({ preventScroll: true });
        next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      };
      document.addEventListener('keydown', this._onPad);
      this._clockTimer = setInterval(() => this._tickClock(), 5000);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => this._fitSoon()); // 글꼴이 늦게 오면 다시 맞춤
      this.home();
    }

    /* ---- 이벤트 ---- */
    on(type, fn) { (this._ev[type] = this._ev[type] || new Set()).add(fn); return () => this._ev[type].delete(fn); }
    emit(type, detail = {}) {
      const run = (set, arg) => set && set.forEach((fn) => { try { fn(arg, this); } catch (e) { console.error(e); } });
      run(this._ev[type], detail);
      run(this._ev['*'], Object.assign({ type }, detail));
    }

    /* ---- 설정 변경 ---- */
    setTheme(t = {}) {
      if (t.primary) this.root.style.setProperty('--kk-brand', t.primary);
      if (t.accent) this.root.style.setProperty('--kk-accent', t.accent);
      if (t.font) this.root.style.setProperty('--kk-font', t.font);
      this.emit('theme', t);
    }
    setPref(name, value) {
      this.prefs[name] = value;
      const attr = { text: 'data-text', contrast: 'data-contrast', low: 'data-low' }[name];
      if (attr) this.root.setAttribute(attr, value);
      if (name === 'idle') this._resetIdle();
      this._fitSoon();
      this.root.querySelectorAll('.kk-chip[data-pref]').forEach((b) =>
        b.setAttribute('aria-pressed', String(this.prefs[b.dataset.pref] === b.dataset.on)));
      this.emit('pref', { name, value });
    }
    togglePref(name) {
      const pair = { text: ['normal', 'large'], contrast: ['normal', 'high'], low: ['off', 'on'] }[name];
      if (pair) this.setPref(name, this.prefs[name] === pair[1] ? pair[0] : pair[1]);
    }
    setAds(ads) {
      this.opts.ads = ads || [];
      const el = this._buildAd();
      this.adEl.replaceWith(el);
      this.adEl = el;
      this.emit('ads', { count: this.opts.ads.length });
    }
    /** 기관 이름·설치 위치 등 헤더 정보 변경 */
    setBrand(b) { this.opts.brand = Object.assign({}, this.opts.brand, b); if (this.state.screen === 'home') this.home(); }
    addService(def, index) {
      this.services = this.services.filter((s) => s.id !== def.id);
      this.services.splice(index == null ? this.services.length : index, 0, def);
      if (this.state.screen === 'home') this.home();
    }
    removeService(id) { this.services = this.services.filter((s) => s.id !== id); if (this.state.screen === 'home') this.home(); }

    /* ---- 홈 ---- */
    home() {
      this._leave();
      delete this.root.dataset.service;
      this.state = { screen: 'home' };
      const o = this.opts, b = o.brand || {}, hm = o.home || {};
      // 꺼진 메뉴(hidden)는 빼고 그리고, 마지막 줄이 비면 마지막 타일을 늘려 칸을 채움
      const shown = this.services.filter((s) => !s.hidden);
      const cols = o.columns;
      const cells = shown.reduce((n, s) => n + (s.wide ? cols : 1), 0);
      const rem = cells % cols;
      const grid = h('div', { class: 'kk-grid', '--kk-cols': cols, 'data-rows': Math.ceil(cells / cols) });
      shown.forEach((s, i) => {
        const t = this._tile(s);
        if (rem && i === shown.length - 1 && !s.wide) { t.classList.add('kk-tile--wide'); t.style.gridColumn = `span ${cols - rem + 1}`; }
        grid.append(t);
      });
      if (!shown.length) grid.append(h('div', { class: 'kk-empty', style: 'grid-column: 1 / -1' }, '지금은 키오스크 메뉴를 쓸 수 없어요. 1층 안내데스크로 와 주세요.'));
      this.view.replaceChildren(
        h('header', { class: 'kk-header' },
          h('div', { class: 'kk-brand' },
            b.logoSrc
              ? h('img', { class: 'kk-brand__logo', src: b.logoSrc, alt: b.name || '' })   // 이미지 로고: 원본 비율 유지
              : [h('span', { class: 'kk-brand__mark', html: b.logo || KK.icons.brandMark }), h('span', { class: 'kk-brand__name' }, b.name || '')],
            b.place ? h('span', { class: 'kk-brand__place' }, b.place) : null),
          this._clock()),
        h('main', { class: 'kk-home' },
          h('div', { class: 'kk-home__head' },
            h('h1', { class: 'kk-home__title' }, hm.title || '무엇을 도와드릴까요?'),
            hm.subtitle ? h('p', { class: 'kk-home__sub' }, hm.subtitle) : null),
          this._homeNotice(),
          grid));
      this._replay();
      this.emit('screen', { screen: 'home' });
    }
    /** 처음 화면 안내 — 통합플랫폼 공지사항·휴관일 (setNotices) */
    _homeNotice() {
      clearInterval(this._noticeTimer);
      const n = this._notices || {};
      const list = (n.list || []).filter(Boolean);
      if (!KK.ui || (!n.holiday && !list.length)) return null;
      const gap = (el) => { el.style.marginBottom = '24px'; return el; };
      if (n.holiday) return gap(KK.ui.notice({ tone: 'warn', title: '오늘은 휴관일이에요', text: list[0] || '이용 안내는 1층 안내데스크에 문의해 주세요.' }));
      let i = 0;
      const el = gap(KK.ui.notice({ title: list.length > 1 ? `공지사항 1/${list.length}` : '공지사항', text: list[0] }));
      if (list.length > 1) {
        this._noticeTimer = setInterval(() => {
          if (!el.isConnected) { clearInterval(this._noticeTimer); return; }
          i = (i + 1) % list.length;
          const box = el.lastElementChild;
          box.replaceChildren(h('strong', null, `공지사항 ${i + 1}/${list.length}`), list[i]);
        }, 8000);
      }
      return el;
    }
    /** 공지사항·휴관일 바꾸기 — 처음 화면이면 다시 그림 */
    setNotices(list, holiday, retakeState) {
      const ads = this._retakeAdState();
      if (ads !== this._adState && this.opts.ads?.some(ad => ad.action === 'retake')) this.setAds(this.opts.ads);
      const next = { retakeState, list: (list || []).slice(0, 10), holiday: !!holiday };
      if (JSON.stringify(next) === JSON.stringify(this._notices || {})) return;
      this._notices = next;
      if (this.state.screen === 'home') this.home();
    }
    _tile(s) {
      const badge = s.atDesk ? '안내데스크' : val(s.badge, this); // 함수면 홈을 그릴 때마다 계산 (예: 접수 기간에만 표시)
      return h('button', { class: 'kk-tile' + (s.wide ? ' kk-tile--wide' : ''), '--tile-hue': s.color || null, 'data-service': s.id, 'data-desk': String(!!s.atDesk), onclick: () => this.open(s.id) },
        badge ? h('span', { class: 'kk-tile__badge' }, badge) : null,
        h('span', { class: 'kk-tile__icon', 'aria-hidden': 'true', html: KK.icons[s.icon] || s.icon || '' }),
        h('span', { class: 'kk-tile__text' },
          h('span', { class: 'kk-tile__label' }, s.label),
          s.sub ? h('span', { class: 'kk-tile__sub' }, s.sub) : null));
    }
    _utilBar() {
      const defs = {
        text: { icon: 'text', label: '큰 글씨', pref: 'text', on: 'large' },
        low: { icon: 'lower', label: '낮은 화면', pref: 'low', on: 'on' },
        contrast: { icon: 'contrast', label: '고대비', pref: 'contrast', on: 'high' },
        staff: { icon: 'bell', label: '직원 호출', action: (k) => k.callStaff() },
      };
      const settings = KK.settings;
      if (!KK.native?.available || !settings.staffCall.enabled || !(settings.staffCall.url || (settings.server.url && settings.serverConfigured === true))) {
        defs.staff = { icon: 'pin', label: '안내데스크', action: (k) => {
          if (k.state.screen !== 'home' || k.services.find((s) => s.id === 'facility')?.hidden) return k.toast('1층 정문 옆 안내데스크에 문의해 주세요.');
          k.open('facility', { destination: '안내데스크' });
        } };
      }
      const items = this.opts.utilities || ['text', 'low', 'contrast', 'staff'];
      return h('div', { class: 'kk-util' }, items.map((it) => {
        const d = typeof it === 'string' ? defs[it] : it;
        if (!d) return null;
        const b = h('button', { class: 'kk-chip', onclick: () => (d.pref ? this.togglePref(d.pref) : d.action(this)) }, icon(d.icon), d.label);
        if (d.pref) { b.dataset.pref = d.pref; b.dataset.on = d.on; b.setAttribute('aria-pressed', String(this.prefs[d.pref] === d.on)); }
        return b;
      }));
    }

    /* ---- 광고 회전: 한 번 만들면 화면이 바뀌어도 끊기지 않고 계속 돎 ---- */
    _retakeAdState() {
      const s = this.services.find(service => service.id === 'retake');
      if (!s || s.hidden) return 'hidden';
      const period = s.checkOpen?.();
      return period?.visible ? period.startDay + '-' + period.endDay : 'hidden';
    }
    _buildAd() {
      clearTimeout(this._adTimer);
      if (this.adEl) this.adEl.querySelectorAll('video').forEach((v) => v.pause());
      // 기존 기본 배너 이미지에 인쇄된 날짜와 실제 플랫폼 일정이 다르면 제외한다.
      this._adState = this._retakeAdState();
      const ads = (this.opts.ads || []).filter(ad => {
        if (ad.action !== 'retake') return true;
        if (this._adState === 'hidden') return false;
        const fixed = ad.src === 'assets/ad-enroll.jpg' || /재접수 매월 20/.test(ad.alt || '');
        return !fixed || this._adState === '20-25';
      });
      const wrap = h('section', { class: 'kk-ad', 'aria-label': this.opts.adLabel });
      if (!ads.length) return wrap;
      const slides = ads.map((ad, i) => {
        let media;
        if (ad.type === 'video') media = h('video', { src: ad.src, muted: true, playsinline: true, preload: 'auto' });
        else if (ad.type === 'image') media = h('img', { src: ad.src, alt: ad.alt || '' });
        else if (ad.type === 'poster') media = poster(ad);
        else media = h('div', { class: 'kk-ad__html', html: val(ad.html, this) || '' });
        const slide = h('div', { class: 'kk-ad__slide' }, media);
        // 광고를 눌러 메뉴로 가는 건 처음 화면에서만 (이용 중인 흐름을 끊지 않게)
        if (ad.action) slide.addEventListener('click', () => {
          if (this.state.screen !== 'home') return;
          this.emit('adclick', { index: i, action: ad.action });
          this.open(ad.action);
        });
        return slide;
      });
      const dots = h('div', { class: 'kk-ad__dots' }, ads.map(() => h('span', { class: 'kk-ad__dot' })));
      append(wrap, [slides, ads.length > 1 ? dots : null, this.opts.adTag === false ? null : h('span', { class: 'kk-ad__tag' }, this.opts.adLabel)]);
      let cur = -1;
      const show = (n) => {
        clearTimeout(this._adTimer);
        if (cur >= 0) { slides[cur].classList.remove('is-on'); const pv = slides[cur].querySelector('video'); if (pv) pv.pause(); }
        cur = (n + ads.length) % ads.length;
        slides[cur].classList.add('is-on');
        [...dots.children].forEach((d, i) => d.classList.toggle('is-on', i === cur));
        const ad = ads[cur], v = slides[cur].querySelector('video');
        const later = (sec) => { if (ads.length > 1) this._adTimer = setTimeout(() => show(cur + 1), sec * 1000); };
        if (v) {
          v.muted = true; v.loop = ads.length === 1; v.currentTime = 0;
          v.play().catch(() => {});
          v.onended = () => ads.length > 1 && show(cur + 1);
          if (ad.duration) later(ad.duration);
        } else later(ad.duration || 7);
      };
      show(0);
      return wrap;
    }

    /* ---- 서비스 흐름 ---- */
    open(id, initial) {
      const svc = this.services.find((s) => s.id === id);
      if (!svc) { console.warn('[KioskKit] 알 수 없는 서비스:', id); return; }
      if (svc.hidden || this._busyNext) return;
      if (svc.atDesk) {
        const guide = this.services.find((s) => s.id === 'facility' && !s.hidden);
        if (!guide) return this.toast('1층 안내데스크에서 도와드려요.');
        this.confirm({ title: svc.label, message: '지금은 1층 안내데스크에서 도와드려요.', okLabel: '위치 보기', cancelLabel: '닫기' })
          .then(ok => { if (ok) this.open('facility', { destination: '안내데스크' }); });
        return;
      }
      const status = svc.checkOpen?.();
      if (status && !status.open) return this.toast(status.message);
      this._leave();
      const ctx = { service: svc, data: Object.assign({}, initial), member: null, adapter: this.adapter, kiosk: this, startedAt: new Date() };
      this.root.dataset.service = id;
      this.state = { screen: 'flow', service: svc, ctx, index: -1, history: [] };
      this.emit('open', { service: id });
      this._goto(this._nextIndex(-1));
    }
    _nextIndex(from) {
      const st = this.state.service.steps;
      for (let i = from + 1; i < st.length; i++) if (!val(st[i].skipIf, this.state.ctx)) return i;
      return -1;
    }
    _goto(i) {
      if (i < 0) return this.home();
      if (this.state.index >= 0) this.state.history.push(this.state.index);
      this.state.index = i;
      this._render();
    }
    async next() {
      const { service, ctx, index } = this.state;
      if (this._busyNext || this.state.screen !== 'flow') return;
      const step = service.steps[index];
      this._busyNext = true;
      try {
        for (const fn of this._beforeNext) { if ((await fn()) === false) return; }
        if (step.onNext) await this.busy(Promise.resolve().then(() => step.onNext(ctx, this.adapter, this)), val(step.busyLabel, ctx) || '처리하는 중');
        if (ctx !== this.state.ctx || index !== this.state.index) return;
        this.emit('step', { service: service.id, step: step.id || step.type, data: ctx.data });
        this._goto(this._nextIndex(index));
      } catch (e) {
        this.toast((e && e.message) || '다시 시도해 주세요.');
        this.emit('error', { service: service.id, step: step.id || step.type, message: e && e.message });
      } finally { this._busyNext = false; }
    }
    back() {
      if (this._busyNext || this._inFlight) return;
      const hist = this.state.history || [];
      if (!hist.length) return this.home();
      this.state.index = hist.pop();
      this._render();
    }
    async cancel() {
      if (this._busyNext || this._inFlight) return;
      if (this.state.screen === 'flow' && (this.state.history || []).length) {
        const ok = await this.confirm({ title: '처음 화면으로 갈까요?', message: '지금까지 입력한 내용은 저장되지 않아요.', okLabel: '처음으로', cancelLabel: '계속하기' });
        if (!ok) return;
        this.emit('cancel', { service: this.state.service.id });
      }
      this.home();
    }

    _render() {
      const { service: svc, ctx, index } = this.state;
      const step = svc.steps[index];
      const def = stepTypes[step.type];
      if (!def) throw new Error('[KioskKit] 등록되지 않은 단계 타입: ' + step.type);
      this._leave(true);
      this._beforeNext = [];
      const terminal = !!def.terminal;
      const nextLabel = h('span', null, val(step.nextLabel, ctx) || '다음');
      const nextBtn = h('button', { class: 'kk-btn kk-btn--primary', onclick: () => this.next() }, nextLabel, icon('arrowRight'));
      const api = {
        kiosk: this, ctx, step, adapter: this.adapter, h, icon, val,
        get: (f) => ctx.data[f],
        set: (f, v) => { ctx.data[f] = v; this.emit('change', { service: svc.id, field: f, value: v }); },
        next: () => this.next(), back: () => this.back(), home: () => this.home(),
        setNextEnabled: (on) => { nextBtn.disabled = !on; },
        setNextLabel: (t) => { nextLabel.textContent = t; },
        beforeNext: (fn) => this._beforeNext.push(fn),
        /** 이 단계를 떠날 때 정리할 일 (이벤트 해제 등) */
        onLeave: (fn) => (this._cleanups = this._cleanups || []).push(fn),
        toast: (m) => this.toast(m), busy: (p, l) => this.busy(p, l),
        /** 단계 안 내용이 바뀌었을 때 다시 한 화면에 맞추기 */
        fit: () => this._fitSoon(),
      };
      const body = def.render(step, ctx, api);
      const title = val(step.title, ctx), desc = val(step.desc, ctx);
      const screen = terminal ? body : h('section', { class: 'kk-step' },
        title ? h('h2', { class: 'kk-step__title' }, title) : null,
        desc ? h('p', { class: 'kk-step__desc' }, desc) : null,
        h('div', { class: 'kk-step__body' + (def.list || step.list ? ' kk-step__body--list' : '') }, body));
      const actions = terminal || step.hideActions || def.hideActions ? null
        : h('footer', { class: 'kk-actions' }, h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => this.back() }, '이전'), nextBtn);
      fill(this.view, [this._topbar(svc, terminal), terminal ? null : this._progress(), screen, actions]);
      this._fitSoon();
      this._replay();
      this._resetIdle();
      this.emit('screen', { screen: terminal ? 'result' : 'step', service: svc.id, step: step.id || step.type, index });
    }
    _topbar(svc, terminal) {
      this._timerEl = h('span', { class: 'kk-timer', 'aria-hidden': 'true' });
      return h('header', { class: 'kk-topbar' },
        h('div', { class: 'kk-topbar__title', '--tile-hue': svc.color || null },
          h('span', { class: 'kk-topbar__icon', 'aria-hidden': 'true', html: KK.icons[svc.icon] || '' }), svc.title || svc.label),
        h('div', { class: 'kk-topbar__right' }, terminal ? null : this._timerEl,
          terminal ? null : h('button', { class: 'kk-navbtn', onclick: () => this.cancel() }, icon('home'), '처음으로')));
    }
    _progress() {
      const { service, ctx, index } = this.state;
      const vis = service.steps.map((s, i) => ({ s, i }))
        .filter(({ s }) => !(stepTypes[s.type] || {}).terminal && !s.hideProgress && !val(s.skipIf, ctx));
      if (vis.length < 2) return null;
      // 단계가 많으면 칸마다 이름을 쓰지 않고 "3 / 11 · 이름" 한 줄로
      if (vis.length > 6) {
        // 진행 막대에 안 나오는 보조 단계(예: '기타' 직접 쓰기)는 바로 앞 질문의 위치로 표시
        const pos = vis.reduce((p, v, n) => (v.i <= index ? n : p), 0);
        return h('nav', { class: 'kk-progress kk-progress--compact', 'aria-label': '진행 단계' },
          h('div', { class: 'kk-progress__bars' }, vis.map(({ i }) => h('span', { class: 'kk-progress__bar' + (i <= index ? ' is-on' : '') }))),
          h('span', { class: 'kk-progress__now' }, `${pos + 1} / ${vis.length} · ${(vis[pos] && vis[pos].s.label) || ''}`));
      }
      return h('nav', { class: 'kk-progress', 'aria-label': '진행 단계' }, vis.map(({ s, i }, n) =>
        h('div', { class: 'kk-progress__seg' + (i < index ? ' is-done' : i === index ? ' is-current' : ''), 'aria-current': i === index ? 'step' : null },
          h('span', { class: 'kk-progress__bar' }), `${n + 1}. ${s.label || ''}`)));
    }

    /* ---- 오버레이 ---- */
    toast(msg, ms = 2600) {
      if (this._toast) this._toast.remove();
      const t = (this._toast = h('div', { class: 'kk-toast', role: 'status' }, msg));
      this.layer.append(t);
      requestAnimationFrame(() => t.classList.add('is-on'));
      setTimeout(() => { t.classList.remove('is-on'); setTimeout(() => t.remove(), 300); }, ms);
    }
    confirm({ title, message, okLabel = '확인', cancelLabel = '취소' }) {
      return new Promise((res) => {
        const close = (v) => { scrim.remove(); res(v); };
        const scrim = h('div', { class: 'kk-scrim' }, h('div', { class: 'kk-modal', role: 'dialog', 'aria-modal': 'true' },
          h('h2', { class: 'kk-modal__title' }, title),
          message ? h('p', { class: 'kk-modal__msg' }, message) : null,
          h('div', { class: 'kk-modal__actions' },
            cancelLabel ? h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => close(false) }, cancelLabel) : null,
            h('button', { class: 'kk-btn kk-btn--primary', onclick: () => close(true) }, okLabel))));
        this.layer.append(scrim);
      });
    }
    /** 목록에서 하나 고르기 (예: 한 휴대폰 번호에 회원이 여러 명). items: [{ title, desc }] → 고른 순서(0…) 또는 -1 */
    pick({ title, message, items = [], cancelLabel = '취소' }) {
      return new Promise((res) => {
        const close = (v) => { scrim.remove(); res(v); };
        const scrim = h('div', { class: 'kk-scrim' }, h('div', { class: 'kk-modal', role: 'dialog', 'aria-modal': 'true' },
          h('h2', { class: 'kk-modal__title' }, title),
          message ? h('p', { class: 'kk-modal__msg' }, message) : null,
          h('div', { class: 'kk-options', role: 'listbox', style: 'margin-top:36px;text-align:left' }, items.map((it, i) =>
            h('button', { class: 'kk-option', role: 'option', onclick: () => close(i) },
              h('span', { class: 'kk-option__main' }, h('span', { class: 'kk-option__title' }, it.title), it.desc ? h('span', { class: 'kk-option__desc' }, it.desc) : null)))),
          h('div', { class: 'kk-modal__actions' }, h('button', { class: 'kk-btn kk-btn--secondary', onclick: () => close(-1) }, cancelLabel))));
        this.layer.append(scrim);
      });
    }
    async busy(promise, label = '확인하는 중') {
      const scrim = h('div', { class: 'kk-scrim' }, h('div', { class: 'kk-loading', role: 'status' }, h('div', { class: 'kk-spinner' }), label));
      const t = setTimeout(() => this.layer.append(scrim), 150);
      this._inFlight = (this._inFlight || 0) + 1;
      try { return await promise; } finally { this._inFlight--; clearTimeout(t); scrim.remove(); }
    }
    async callStaff() {
      const ok = await this.confirm({ title: '직원을 부를까요?', message: '안내데스크 직원이 키오스크 앞으로 와서 도와드려요.', okLabel: '직원 호출', cancelLabel: '취소' });
      if (!ok) return;
      try {
        await this.busy(Promise.resolve(this.adapter.callStaff && this.adapter.callStaff({ screen: this.state.screen, service: this.state.service ? this.state.service.id : null })), '호출하는 중');
        this.toast('직원을 호출했어요. 잠시만 기다려 주세요.');
        this.emit('staff', {});
      } catch (e) { this.toast('호출하지 못했어요. 1층 안내데스크로 와 주세요.'); }
    }

    /* ---- 자동 복귀 (개인정보 보호) ---- */
    _resetIdle() {
      clearInterval(this._idleTick);
      if (this._warn) { this._warn.remove(); this._warn = null; }
      if (this._timerEl) this._timerEl.textContent = '';
      if (this.state.screen !== 'flow' || !this.prefs.idle) return;
      let left = this.opts.idleSeconds;
      const paint = () => {
        if (this._timerEl) { this._timerEl.textContent = `${left}초`; this._timerEl.classList.toggle('is-low', left <= this.opts.warnSeconds); }
        if (this._warn) this._warn.querySelector('.kk-modal__count').textContent = left;
      };
      paint();
      this._idleTick = setInterval(() => {
        if (this._inFlight) return;
        left -= 1;
        if (left === this.opts.warnSeconds) this._showWarn();
        paint();
        if (left <= 0) { const id = this.state.service && this.state.service.id; this.emit('timeout', { service: id }); this.home(); }
      }, 1000);
    }
    _showWarn() {
      this._warn = h('div', { class: 'kk-scrim' }, h('div', { class: 'kk-modal', role: 'alertdialog' },
        h('div', { class: 'kk-modal__count' }, this.opts.warnSeconds),
        h('h2', { class: 'kk-modal__title' }, '계속 이용하시겠어요?'),
        h('p', { class: 'kk-modal__msg' }, '입력이 없으면 개인정보 보호를 위해 처음 화면으로 돌아가요.'),
        h('div', { class: 'kk-modal__actions' }, h('button', { class: 'kk-btn kk-btn--primary', onclick: () => this._resetIdle() }, '계속 이용하기'))));
      this.layer.append(this._warn);
    }

    /* ---- 시계 ---- */
    _clock() {
      this._clockDate = h('span', { class: 'kk-clock__date' });
      this._clockTime = h('span', { class: 'kk-clock__time' });
      this._tickClock();
      return h('div', { class: 'kk-clock' }, this._clockDate, this._clockTime);
    }
    _tickClock() {
      if (!this._clockTime) return;
      const d = KK.centerTime?.() || new Date();
      this._clockDate.textContent = `${d.getMonth() + 1}/${d.getDate()} (${'일월화수목금토'[d.getDay()]})`;
      this._clockTime.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }

    /* ---- 정리 ---- */
    _leave(keepState) {
      (this._cleanups || []).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
      this._cleanups = [];
      clearInterval(this._idleTick);
      this._timers.forEach((t) => clearInterval(t));
      this._timers.clear();
      this.layer.querySelectorAll('.kk-scrim').forEach((n) => n.remove());
      this._warn = null;
      if (!keepState) this._timerEl = null;
    }
    _replay() { this.view.style.animation = 'none'; void this.view.offsetWidth; this.view.style.animation = ''; }

    /* 목록이 아닌 화면은 스크롤 없이 한 화면에: 넘치면 여백·설명·입력 칸을 두 단계로 줄이고(숫자키·화면 키보드 크기는 그대로),
       그래도 넘칠 때만 마지막 수단으로 스크롤 (목록 단계는 def.list 로 스크롤 허용) */
    _fit() {
      const sec = this.view.querySelector('.kk-step, .kk-result');
      if (!sec) return;
      const body = sec.classList.contains('kk-result') ? sec : sec.querySelector('.kk-step__body');
      if (!body || body.classList.contains('kk-step__body--list')) return;
      sec.classList.remove('is-tight', 'is-tighter', 'is-overflow');
      const over = () => body.scrollHeight > body.clientHeight + 1;
      if (over()) sec.classList.add('is-tight');
      if (over()) sec.classList.add('is-tighter');
      if (over()) sec.classList.add('is-overflow');
    }
    _fitSoon() {
      cancelAnimationFrame(this._fitRaf);
      this._fitRaf = requestAnimationFrame(() => this._fit());
    }
    destroy() {
      this._leave();
      clearTimeout(this._adTimer);
      clearInterval(this._clockTimer);
      document.removeEventListener('keydown', this._onPad);
      this.root.removeEventListener('pointerdown', this._onActivity, true);
      this.root.replaceChildren();
      this.emit('destroy');
      this._ev = {};
    }
  }

  /* ---- 텍스트 포스터 광고 ---------------------------------------------- */
  function poster(ad) {
    return h('div', { class: 'kk-poster', '--poster-bg': ad.bg || null, '--poster-fg': ad.fg || null, '--poster-art': ad.artColor || null },
      ad.glyph ? h('span', { class: 'kk-poster__glyph', 'aria-hidden': 'true' }, ad.glyph) : null,
      ad.art ? h('span', { class: 'kk-poster__art', 'aria-hidden': 'true', html: ad.art }) : null,
      ad.eyebrow ? h('span', { class: 'kk-poster__eyebrow' }, ad.eyebrow) : null,
      h('strong', { class: 'kk-poster__title' }, ad.title || ''),
      ad.sub ? h('span', { class: 'kk-poster__sub' }, ad.sub) : null,
      ad.cta ? h('span', { class: 'kk-poster__cta' }, ad.cta) : null);
  }

  /* ---- 화면 맞춤: 1080×1920 캔버스를 컨테이너 크기에 맞춰 축소 ------------ */
  function fitTo(kiosk, frame, opts = {}) {
    const root = kiosk.root || kiosk;
    const W = 1080, H = 1920;
    Object.assign(root.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
    frame.style.position = 'relative';
    const apply = () => {
      const avail = (opts.measure ? opts.measure() : frame.parentElement.clientWidth) || W;
      const maxH = typeof opts.maxHeight === 'function' ? opts.maxHeight() : opts.maxHeight || Infinity;
      const s = Math.max(0.15, Math.min(avail / W, maxH / H, opts.maxScale || 1));
      root.style.transform = `scale(${s})`;
      frame.style.width = W * s + 'px';
      frame.style.height = H * s + 'px';
      return s;
    };
    const ro = new ResizeObserver(apply);
    ro.observe(frame.parentElement);
    global.addEventListener('resize', apply);
    apply();
    return { refresh: apply, stop: () => { ro.disconnect(); global.removeEventListener('resize', apply); } };
  }

  Object.assign(KK, {
    version: '0.1.0',
    create: (opts) => new Kiosk(opts),
    Kiosk,
    registerStep: (type, def) => { stepTypes[type] = def; },
    steps: stepTypes,
    h, append, fill, val, icon, poster, fitTo,
  });
})(window);
