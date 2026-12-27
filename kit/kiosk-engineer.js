/* ==========================================================================
   KioskKit · 엔지니어 설정 도구
   엔지니어 QR(고정)로 들어오는 '엔지니어 설정'에만 보이는 구역들.
   kiosk-admin.js 의 설정 화면 틀을 그대로 쓰고, 각 구역은 render(env) 로 그립니다.
   윈도우 앱 명령은 store.eng('<명령>') → C# 'engineer.<명령>' (엔지니어 인증 뒤 60분 동안만 허용)
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const { h, icon } = KK;

  const fmtSize = (n) => (n == null ? '-' : n >= 1 << 30 ? `${(n / (1 << 30)).toFixed(1)}GB` : n >= 1 << 20 ? `${(n / (1 << 20)).toFixed(1)}MB` : n >= 1024 ? `${Math.round(n / 1024)}KB` : `${n}B`);
  const p2 = (n) => String(n).padStart(2, '0');
  const fmtDate = (iso) => { const d = new Date(iso); return isNaN(d) ? '-' : `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const pill = (text, tone) => h('span', { class: 'kka-pill kka-pill--' + (tone || 'received') }, text);
  const btn = (label, onclick, kind, extra) => h('button', Object.assign({ class: 'kk-btn kk-btn--' + (kind || 'ghost'), onclick }, extra || {}), label);
  const dl = (rows) => h('dl', { class: 'kka-dl' }, rows.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v == null || v === '' ? '-' : String(v))]));
  const card = (...kids) => h('div', { class: 'kka-card' }, kids);
  const label = (t) => h('span', { class: 'kka-label' }, t);
  const help = (t) => h('span', { class: 'kka-help' }, t);
  const errBox = (e) => h('div', { class: 'kka-empty' }, (e && e.message) || String(e || '불러오지 못했어요.'));

  /* 상태를 한 번 불러와 env.state 에 두고 다시 그림 (불러오는 동안은 '불러오는 중') */
  function load(env, key, fn) {
    const st = env.state;
    if (st[key] === undefined) {
      st[key] = null;
      Promise.resolve().then(fn).then((v) => { st[key] = { ok: true, v }; env.render(); }, (e) => { st[key] = { ok: false, e }; env.render(); });
    }
    return st[key];
  }
  const reload = (env, key) => { delete env.state[key]; env.render(); };
  const ask = async (env, o) => env.kiosk.confirm(Object.assign({ okLabel: '확인', cancelLabel: '취소' }, o));
  const run = async (env, p, busy, done) => {
    try { const r = await env.kiosk.busy(Promise.resolve(p()), busy || '처리하는 중'); if (done) env.kiosk.toast(typeof done === 'function' ? done(r) : done); return r; }
    catch (e) { env.kiosk.toast(e.message || '실패했어요.'); return null; }
  };

  /* ---- 1. 기기 점검 -------------------------------------------------------- */
  const DEVICES = [
    ['server', '관리 서버'], ['member', '회원관리 시스템'], ['groupDb', '활동단 회원 DB'],
    ['card', '카드 결제기'], ['parking', '주차관제'],
    ['paper', '영수증 용지'], ['printer', '영수증 프린터', '시험 출력이 한 장 나와요'], ['staff', '직원 호출', '직원 PC에 시험 알림이 가요'],
  ];
  function diag(env) {
    const st = env.state.diag = env.state.diag || { res: {}, running: false };
    const test = async (t) => {
      st.res[t] = { pending: true }; env.render();
      try { const r = await env.store.test(t, env.form); st.res[t] = { ok: !!(r && r.ok), message: (r && r.message) || '', at: new Date() }; }
      catch (e) { st.res[t] = { ok: false, message: e.message, at: new Date() }; }
      env.render();
    };
    const all = async () => {
      if (st.running) return;
      st.running = true; env.render();
      for (const [t, , side] of DEVICES) if (!side) await test(t); // 출력·호출처럼 밖으로 나가는 시험은 빼고
      st.running = false; env.render();
      const bad = DEVICES.filter(([t, , side]) => !side && st.res[t] && !st.res[t].ok).length;
      env.kiosk.toast(bad ? `점검을 마쳤어요. ${bad}개에 문제가 있어요.` : '점검을 마쳤어요. 모두 정상이에요.');
    };
    return h('div', { class: 'kk-stack' },
      h('div', { class: 'kka-actions' }, btn([icon('refresh'), st.running ? '점검하는 중…' : '전체 점검 (출력·호출 제외)'], all, 'primary', { disabled: st.running })),
      card(DEVICES.map(([t, name, side]) => {
        const r = st.res[t];
        return h('div', { class: 'kke-row' },
          h('div', { class: 'kke-row__main' }, h('strong', null, name), help(r && !r.pending ? `${r.message || (r.ok ? '정상' : '실패')} · ${p2(r.at.getHours())}:${p2(r.at.getMinutes())}` : side || '아직 점검하지 않았어요.')),
          r ? (r.pending ? pill('확인 중', 'processing') : pill(r.ok ? '정상' : '문제', r.ok ? 'done' : 'rejected')) : pill('-', 'received'),
          btn('점검', () => test(t), 'ghost', { disabled: !!(r && r.pending) }));
      })),
      label('회원증·QR 리더'), env.testRow({ target: 'cardReader', label: '카드·QR 읽기 시험' }),
      label('입차 사진'), env.parkingPhotoEl());
  }

  /* ---- 2. 키오스크 기능 테스트 ------------------------------------------- */
  function overlay(env, cls, build) {
    // 설정 창 안에서 입력과 자동 로그아웃을 함께 관리한다.
    const el = h('div', { class: 'kke-overlay ' + cls, tabindex: '-1' });
    const opener = document.activeElement;
    const background = [...env.root.children].filter((node) => !node.inert);
    const close = () => {
      el.remove();
      background.forEach((node) => { node.inert = false; });
      opener?.focus({ preventScroll: true });
    };
    build(el, close);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    background.forEach((node) => { node.inert = true; });
    env.root.append(el);
    (el.querySelector('button') || el).focus({ preventScroll: true });
    return el;
  }
  function touchTest(env) {
    const cols = 6, rows = 10, n = cols * rows;
    let hit = 0;
    overlay(env, 'kke-touch', (el, close) => {
      const count = h('strong', null, `0 / ${n}`);
      const grid = h('div', { class: 'kke-touch__grid', style: `grid-template-columns: repeat(${cols}, 1fr)` },
        Array.from({ length: n }, () => h('div', { class: 'kke-touch__cell' })));
      const mark = (e) => {
        const c = document.elementFromPoint(e.clientX, e.clientY);
        if (c && c.classList.contains('kke-touch__cell') && !c.classList.contains('is-on')) {
          c.classList.add('is-on'); hit += 1; count.textContent = `${hit} / ${n}`;
          if (hit === n) { count.textContent = `${n} / ${n} · 모든 칸이 눌렸어요`; }
        }
      };
      grid.addEventListener('pointerdown', mark);
      grid.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') mark(e); });
      KK.fill(el, [h('div', { class: 'kke-overlay__bar' }, h('span', null, '터치 테스트 · 화면 전체를 손가락으로 쓸어 보세요'), count, btn('닫기', close, 'primary')), grid]);
    });
  }
  function colorTest(env) {
    const COLORS = [['#FF0000', '빨강'], ['#00FF00', '초록'], ['#0000FF', '파랑'], ['#FFFFFF', '흰색'], ['#000000', '검정'], ['linear-gradient(90deg,#000,#fff)', '회색 단계'], ['#808080', '회색 50%']];
    let i = 0;
    overlay(env, 'kke-color', (el, close) => {
      const tag = h('span', { class: 'kke-color__tag' });
      const paint = () => { el.style.background = COLORS[i][0]; tag.textContent = `${COLORS[i][1]} (${i + 1}/${COLORS.length}) · 화면을 누르면 다음 색 · 마지막 다음은 닫기`; };
      el.addEventListener('click', () => { i += 1; if (i >= COLORS.length) close(); else paint(); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (!e.repeat) el.click(); }
      });
      el.append(tag); paint();
    });
  }
  function soundTest(env) {
    try {
      const A = global.AudioContext || global.webkitAudioContext;
      const ctx = new A();
      [660, 880, 1320].forEach((f, k) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
        const t = ctx.currentTime + k * 0.35;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
        o.start(t); o.stop(t + 0.32);
      });
      env.kiosk.toast('소리 세 번이 났으면 정상이에요. 안 들리면 스피커·음량·윈도우 소리 장치를 확인해 주세요.');
    } catch (e) { env.kiosk.toast('소리를 낼 수 없어요: ' + e.message); }
  }
  function kioskTest(env) {
    const k = env.kiosk, root = k.root || document.querySelector('.kk');
    const rect = root ? root.getBoundingClientRect() : { width: 0, height: 0 };
    const prefs = (root && root.dataset) || {};
    return h('div', { class: 'kk-stack' },
      card(label('화면·입력'),
        h('div', { class: 'kka-actions' },
          btn('터치 테스트', () => touchTest(env), 'secondary'),
          btn('화면 색 테스트', () => colorTest(env), 'secondary'),
          btn('소리 테스트', () => soundTest(env), 'secondary'))),
      card(label('화면 정보'), dl([
        ['창 크기', `${global.innerWidth} × ${global.innerHeight}`], ['화면 해상도', `${screen.width} × ${screen.height}`], ['배율 (DPR)', global.devicePixelRatio],
        ['키오스크 화면', `${Math.round(rect.width)} × ${Math.round(rect.height)} (설계 1080 × 1920)`],
        ['큰 글씨 · 낮은 화면 · 고대비', `${prefs.text || 'normal'} · ${prefs.low || 'off'} · ${prefs.contrast || 'normal'}`],
        ['시각', new Date().toLocaleString('ko-KR')],
      ])),
      card(label('메뉴 열어 보기'), help('엔지니어 설정을 닫고 그 메뉴를 바로 열어요.'),
        h('div', { class: 'kka-actions' }, k.services.map((s) => btn(
          s.label + (s.hidden ? ' (꺼짐)' : ''),
          () => {
            if (s.hidden) return env.render();
            env.finish();
            setTimeout(() => k.open(s.id), 50);
          }, 'ghost', { disabled: s.hidden })))),
      card(label('글자판 시험'), help('아래 칸을 누르면 관리자·엔지니어 설정에서 쓰는 글자판이 떠요 (한글·영문·숫자/기호).'),
        h('input', { class: 'kka-input', type: 'text', placeholder: '여기를 눌러 글자판 시험', 'aria-label': '글자판 시험' })));
  }

  /* ---- 3. 업데이트 (관리 서버의 배포 버전) -------------------------------- */
  function update(env) {
    const info = load(env, 'appInfo', () => env.store.info());
    const rel = env.state.releases;
    const fetchList = () => { env.state.releases = { loading: true }; env.render(); env.store.eng('releases').then((v) => { env.state.releases = { ok: true, v }; env.render(); }, (e) => { env.state.releases = { ok: false, e }; env.render(); }); };
    const cur = info && info.ok ? info.v : {};
    const install = async (r) => {
      const isApp = r.kind === 'app';
      const ok = await ask(env, { title: `${isApp ? '앱' : '화면'} ${r.version}을(를) 설치할까요?`, message: isApp ? '내려받은 뒤 앱이 꺼졌다가 새 버전으로 다시 켜져요 (30초쯤).' : '내려받은 뒤 엔지니어 설정을 닫고 처음 화면으로 돌아가면 새 화면이 적용돼요.', okLabel: '설치' });
      if (!ok) return;
      const res = await run(env, () => env.store.eng('install', { id: r.id }, 600000), isApp ? '앱을 내려받는 중' : '화면을 내려받는 중');
      if (res) { env.kiosk.toast(res.message || '설치를 시작했어요.'); delete env.state.appInfo; fetchList(); }
    };
    return h('div', { class: 'kk-stack' },
      card(label('지금 버전'), info === null ? help('불러오는 중…') : dl([['앱 버전', cur.version], ['화면 버전', cur.webVersion], ['관리 서버', cur.server], ['마지막 서버 연결', cur.lastSync]])),
      h('div', { class: 'kka-actions' },
        btn([icon('refresh'), '새 버전 확인'], fetchList, 'primary'),
        btn('지금 서버와 맞추기', () => run(env, () => env.store.eng('syncNow'), '서버와 맞추는 중', '서버와 바로 주고받았어요 (광고·설정·업데이트·보낼 기록).'), 'secondary'),
        btn('기본 화면으로 되돌리기', async () => {
          if (await ask(env, { title: '앱에 들어 있던 기본 화면으로 되돌릴까요?', message: '서버에서 받은 화면 버전을 쓰지 않고, 앱을 설치할 때 들어 있던 화면을 써요. 화면이 새로 고쳐져요.', okLabel: '되돌리기' }))
            run(env, () => env.store.eng('resetWeb'), '되돌리는 중', '기본 화면으로 되돌렸어요. 처음 화면으로 돌아가면 적용돼요.');
        }, 'ghost')),
      !rel ? help('\'새 버전 확인\'을 누르면 관리 서버에 올라간 모든 배포 버전을 불러와요. 예전 버전으로 되돌릴 때도 여기서 골라 설치해요.')
        : rel.loading ? help('불러오는 중…') : !rel.ok ? errBox(rel.e)
          : !rel.v.length ? h('div', { class: 'kka-empty' }, '관리 서버에 올라간 배포 버전이 없어요. 엔지니어 포털에서 올려 주세요.')
            : rel.v.map((r) => {
              const now = (r.kind === 'web' ? cur.webVersion : cur.version) === r.version;
              return h('div', { class: 'kka-card kka-refund' },
                h('strong', null, `${r.kind === 'app' ? '앱' : '화면'} ${r.version}`),
                h('span', null, now ? pill('지금 사용 중', 'done') : null, r.deployed ? pill('배포됨', 'processing') : null),
                h('p', null, [fmtDate(r.createdAt), fmtSize(r.size), r.notes].filter(Boolean).join(' · ')),
                h('div', { class: 'kka-actions', style: 'grid-column: 1 / -1' }, btn(now ? '다시 설치' : '설치', () => install(r), now ? 'ghost' : 'secondary')));
            }));
  }

  /* ---- 4. 엔지니어 파일 (엔지니어 포털에서 올린 파일) --------------------- */
  const CATS = { driver: '드라이버', installer: '설치 파일', firmware: '펌웨어', config: '설정', doc: '문서', etc: '기타' };
  function files(env) {
    const st = load(env, 'files', () => env.store.eng('files'));
    const refresh = () => reload(env, 'files');
    const v = st && st.ok ? st.v : null;
    const one = (f) => h('div', { class: 'kka-card kka-refund' },
      h('strong', null, f.name || f.fileName),
      h('span', null, pill(CATS[f.category] || '기타', 'received'), f.local && f.local.exists ? pill(f.local.ok ? '받음' : '다시 받아야 함', f.local.ok ? 'done' : 'rejected') : null),
      h('p', null, [f.fileName, fmtSize(f.size), fmtDate(f.uploadedAt), f.notes].filter(Boolean).join(' · ')),
      h('div', { class: 'kka-actions', style: 'grid-column: 1 / -1' },
        btn(f.local && f.local.exists ? '다시 받기' : '내려받기', async () => {
          const r = await run(env, () => env.store.eng('download', { id: f.id }, 1800000), `${f.fileName} 내려받는 중`);
          if (r) { env.kiosk.toast(`받았어요: ${r.path}`); refresh(); }
        }, 'secondary'),
        f.local && f.local.exists ? btn('열기', async () => {
          if (await ask(env, { title: `${f.fileName}을(를) 열까요?`, message: '설치 파일이면 윈도우 설치 창이 키오스크 화면 뒤에 뜰 수 있어요. 설치가 끝나면 앱을 다시 시작해 주세요.', okLabel: '열기' }))
            run(env, () => env.store.eng('openFile', { file: f.local.file }), '여는 중', '열었어요.');
        }, 'ghost') : null,
        f.local && f.local.exists ? btn('지우기', async () => {
          if (await ask(env, { title: '이 PC에서 지울까요?', message: '엔지니어 포털의 파일은 그대로 있어요.', okLabel: '지우기' }))
            { await run(env, () => env.store.eng('deleteFile', { file: f.local.file }), '지우는 중', '지웠어요.'); refresh(); }
        }, 'danger') : null));
    return h('div', { class: 'kk-stack' },
      h('div', { class: 'kka-actions' }, btn([icon('refresh'), '목록 새로고침'], refresh, 'primary'), btn('파일 폴더 열기', () => run(env, () => env.store.eng('openFolder', { which: 'files' }), '여는 중'), 'ghost')),
      st === null ? help('불러오는 중…') : !st.ok ? errBox(st.e)
        : [help(`내려받는 곳: ${v.folder || '-'}`), v.files.length ? v.files.map(one) : h('div', { class: 'kka-empty' }, '엔지니어 포털에 올린 파일이 없어요.')]);
  }

  /* ---- 5. 앱 동작 (appsettings.json) ------------------------------------- */
  const APP_FIELDS = [
    ['kiosk', '전체 화면 (창 닫기 막기)', 'toggle', '끄면 일반 창으로 떠요. 설치·점검할 때만 끄세요.'],
    ['topMost', '항상 맨 위', 'toggle', '다른 창이 키오스크 화면을 가리지 않게 해요.'],
    ['hideCursor', '마우스 커서 숨기기', 'toggle', '터치 전용 키오스크면 켜 두세요.'],
    ['keepScreenOn', '화면 꺼짐·절전 막기', 'toggle', ''],
    ['devTools', '개발자 도구 허용', 'toggle', '점검용. 운영 중에는 꺼 두세요.'],
    ['dailyReloadHour', '매일 화면 새로고침 시각', 'hour', '메모리를 정리하려고 매일 이 시각에 화면을 새로 불러요.'],
    ['startPage', '시작 페이지', 'text', '보통 kiosk.html'],
  ];
  function appSettings(env) {
    const st = load(env, 'appSet', () => env.store.eng('appSettings'));
    if (st === null) return help('불러오는 중…');
    if (!st.ok) return errBox(st.e);
    const v = env.state.appSetEdit = env.state.appSetEdit || Object.assign({}, st.v);
    const set = (k, x) => { v[k] = x; env.render(); };
    const dirty = JSON.stringify(v) !== JSON.stringify(st.v);
    return h('div', { class: 'kk-stack' },
      card(APP_FIELDS.map(([k, name, type, tip]) => type === 'toggle'
        ? h('div', { class: 'kka-toggle' }, h('div', { class: 'kka-field' }, label(name), tip ? help(tip) : null),
          h('button', { class: 'kka-switch', role: 'switch', 'aria-checked': String(!!v[k]), 'aria-label': name, onclick: () => set(k, !v[k]) }))
        : type === 'hour'
          ? h('div', { class: 'kka-field' }, label(name), h('div', { class: 'kka-seg' }, [-1, 1, 2, 3, 4, 5, 6].map((x) =>
            h('button', { role: 'radio', 'aria-pressed': String(v[k] === x), 'aria-checked': String(v[k] === x), onclick: () => set(k, x) }, x < 0 ? '끔' : `${x}시`))), help(tip))
          : h('label', { class: 'kka-field' }, label(name), h('input', { class: 'kka-input', type: 'text', value: v[k] || '', 'aria-label': name, 'data-kbd-mode': 'en', oninput: (e) => { v[k] = e.target.value; } }), help(tip)))),
      help('이 값들은 실행 파일 옆 appsettings.json 에 저장되고, 앱을 다시 시작해야 적용돼요. 명령줄 --dev 로 켰을 때는 창 모드가 우선이에요.'),
      h('div', { class: 'kka-actions' },
        btn('되돌리기', () => { env.state.appSetEdit = Object.assign({}, st.v); env.render(); }, 'ghost', { disabled: !dirty }),
        btn('저장하고 앱 다시 시작', async () => {
          if (!(await ask(env, { title: '저장하고 앱을 다시 시작할까요?', message: '10초쯤 화면이 꺼졌다 켜져요.', okLabel: '다시 시작' }))) return;
          const r = await run(env, () => env.store.eng('saveAppSettings', v), '저장하는 중');
          if (r) run(env, () => env.store.eng('power', { action: 'appRestart' }), '앱을 다시 시작하는 중');
        }, 'primary')));
  }

  /* ---- 6. 로그 ------------------------------------------------------------ */
  function logs(env) {
    const lf = load(env, 'logFiles', () => env.store.eng('logFiles'));
    if (lf === null) return help('불러오는 중…');
    if (!lf.ok) return errBox(lf.e);
    const st = env.state.log = env.state.log || { file: (lf.v[0] || {}).name, only: false, text: null };
    if (st.text === null && st.file) { st.text = ''; env.store.eng('logs', { file: st.file, lines: 400 }).then((r) => { st.text = r.text || '(비어 있어요)'; env.render(); }, (e) => { st.text = '불러오지 못했어요: ' + e.message; env.render(); }); }
    const lines = (st.text || '').split('\n').filter((l) => !st.only || /WARN|ERROR|경고|오류|실패/.test(l));
    return h('div', { class: 'kk-stack' },
      h('div', { class: 'kka-seg' }, lf.v.slice(0, 7).map((f) => h('button', { role: 'radio', 'aria-pressed': String(st.file === f.name), 'aria-checked': String(st.file === f.name), onclick: () => { st.file = f.name; st.text = null; env.render(); } }, `${f.name} (${fmtSize(f.size)})`))),
      h('div', { class: 'kka-actions' },
        btn([icon('refresh'), '새로고침'], () => { st.text = null; delete env.state.logFiles; env.render(); }, 'secondary'),
        btn(st.only ? '전체 보기' : '경고·오류만', () => { st.only = !st.only; env.render(); }, 'ghost'),
        btn('로그 폴더 열기', () => run(env, () => env.store.eng('openFolder', { which: 'logs' }), '여는 중'), 'ghost')),
      h('pre', { class: 'kke-log' }, st.text === '' ? '불러오는 중…' : lines.slice(-400).join('\n')));
  }

  /* ---- 7. 데이터 · 설정 ---------------------------------------------------- */
  function data(env) {
    const q = load(env, 'queues', () => env.store.eng('queues'));
    const v = q && q.ok ? q.v : {};
    const masked = JSON.stringify(env.saved, null, 2);
    return h('div', { class: 'kk-stack' },
      card(label('보낼 기록'), q === null ? help('불러오는 중…') : !q.ok ? errBox(q.e) : dl([
        ['환불 신청', `${v.refunds ? v.refunds.total : '-'}건 · 서버로 아직 안 간 것 ${v.refunds ? v.refunds.unsent : '-'}건`],
        ['콤마 방명록', v.guestbook?.unreadable ? '접수 중지 · 방명록 파일 복구 후 앱을 다시 시작하세요' : `${v.guestbook ? v.guestbook.total : '-'}건 · 서버로 아직 안 간 것 ${v.guestbook ? v.guestbook.unsent : '-'}건`],
        ['카드 결제 기록', `${v.payments ? v.payments.total : '-'}건 (승인 ${v.payments ? v.payments.approved : '-'}건)`],
        ['광고', `${v.ads == null ? '-' : v.ads}개 저장됨`], ['설정 revision', env.saved.revision], ['관리 서버', v.server], ['데이터 폴더', v.dataDir],
      ]),
      h('div', { class: 'kka-actions' },
        btn('지금 서버로 보내기', async () => { await run(env, () => env.store.eng('syncNow'), '서버와 맞추는 중', '보냈어요. 몇 초 뒤 숫자가 바뀌어요.'); setTimeout(() => reload(env, 'queues'), 3000); }, 'secondary'),
        btn([icon('refresh'), '새로고침'], () => reload(env, 'queues'), 'ghost'),
        btn('데이터 폴더 열기', () => run(env, () => env.store.eng('openFolder', { which: 'data' }), '여는 중'), 'ghost'))),
      card(label('기존 Gymus에서 전환'),
        help('이 PC에서 Gymus.ini를 선택해 통합플랫폼 키, 프린터, 회원증 리더와 NICE 가상 단말기 설정을 가져옵니다. 기기 위치와 배치도는 유지되고 플랫폼 저장은 꺼집니다.'),
        btn('NVCAT.dll만 지정하기', async () => {
          if (!await ask(env, { title: '원본 DLL 방식으로 바꿀까요?', message: '이 PC에서 기존 NVCAT.dll을 선택합니다. 플랫폼 저장과 문화비 결제는 꺼집니다. 단말기 설정은 바뀌지 않습니다.', okLabel: '파일 선택' })) return;
          const result = await run(env, () => env.store.eng('selectNiceDll', {}, 600000), '파일 확인 중');
          if (result?.settings) { env.R.apply(result.settings); env.finish(); }
        }, 'secondary'),
        btn('Gymus.ini 가져오기', async () => {
          const result = await run(env, () => env.store.eng('importGymus', {}, 600000), '설정 확인 중');
          if (result?.settings) { env.R.apply(result.settings); env.finish(); }
        }, 'secondary')),
      card(label('이 키오스크 설정 (비밀값 가림)'), h('pre', { class: 'kke-log kke-log--short' }, masked),
        h('div', { class: 'kka-actions' },
          btn('설정 파일로 내보내기', () => run(env, () => env.store.eng('exportSettings'), '내보내는 중', (r) => `저장했어요: ${r.path}`), 'secondary'),
          btn('화면 캐시 지우기', async () => {
            if (await ask(env, { title: '화면 캐시를 지울까요?', message: '화면 파일·사진을 다시 불러와요. 설정과 기록은 그대로예요.', okLabel: '지우기' }))
              run(env, () => env.store.eng('clearCache'), '지우는 중', '지웠어요. 화면을 새로 불러와요.');
          }, 'ghost'),
          btn('설정 초기화', async () => {
            if (!(await ask(env, { title: '설정을 처음 값으로 되돌릴까요?', message: '키오스크 ID·관리 서버 주소·비밀값(기기 인증 키·API 키·관리자 PIN)은 그대로 두고 나머지를 처음 값으로 바꿔요. 되돌릴 수 없어요.', okLabel: '초기화' }))) return;
            const r = await run(env, () => env.store.eng('resetSettings'), '초기화하는 중', '처음 값으로 되돌렸어요.');
            if (r && r.settings) { env.R.apply(r.settings); env.finish(); }
          }, 'danger'))));
  }

  /* ---- 8. 시스템 · 전원 ------------------------------------------------------ */
  function system(env) {
    const st = load(env, 'sysInfo', () => env.store.eng('info'));
    const v = st && st.ok ? st.v : {};
    const power = async (action, title, message, okLabel) => {
      if (await ask(env, { title, message, okLabel })) run(env, () => env.store.eng('power', { action }), '처리하는 중');
    };
    return h('div', { class: 'kk-stack' },
      card(label('이 PC'), st === null ? help('불러오는 중…') : !st.ok ? errBox(st.e) : dl([
        ['앱 · 화면 버전', `${v.app || '-'} · ${v.web || '-'}`], ['PC 이름', v.machine], ['윈도우', v.os], ['.NET · WebView2', `${v.dotnet || '-'} · ${v.webview || '-'}`],
        ['켜진 지', v.uptime], ['앱 실행', v.started], ['IP 주소', (v.network || []).map((n) => `${n.name} ${n.ip}${n.mac ? ` (${n.mac})` : ''}`).join(' / ')],
        ['화면', v.screen], ['메모리', v.memory], ['디스크 남은 공간', v.disk], ['데이터 폴더', v.dataDir], ['로그 폴더', v.logDir], ['실행 폴더', v.baseDir],
      ]), h('div', { class: 'kka-actions' }, btn([icon('refresh'), '새로고침'], () => reload(env, 'sysInfo'), 'ghost'))),
      card(label('앱'), h('div', { class: 'kka-actions' },
        btn('화면 새로고침', () => env.store.reload(), 'ghost'),
        btn('앱 다시 시작', () => power('appRestart', '앱을 다시 시작할까요?', '10초쯤 화면이 꺼졌다 켜져요.', '다시 시작'), 'secondary'),
        btn('앱 종료', () => power('appQuit', '앱을 종료할까요?', '키오스크 화면이 꺼지고 윈도우 바탕화면이 보여요. 다시 켜려면 바탕화면의 MapoKiosk 를 실행해요.', '종료'), 'danger'))),
      card(label('PC 전원'), help('현장 점검용이에요. 운영 중 다른 사람이 쓰고 있지 않은지 확인해 주세요.'), h('div', { class: 'kka-actions' },
        btn('PC 다시 시작', () => power('pcRestart', 'PC를 다시 시작할까요?', '10초 뒤 윈도우가 다시 시작돼요. 키오스크 앱은 시작 프로그램으로 다시 켜져요.', '다시 시작'), 'secondary'),
        btn('PC 끄기', () => power('pcShutdown', 'PC를 끌까요?', '10초 뒤 PC가 꺼져요. 다시 켜려면 전원 버튼을 눌러야 해요.', '끄기'), 'danger'))));
  }

  KK.admin = KK.admin || {};
  KK.admin.engineerSections = [
    { id: 'eDiag', tool: true, eng: true, icon: 'refresh', title: '기기 점검', desc: '서버·회원 시스템·결제기·주차관제·프린터·직원 호출·리더를 한곳에서 점검해요. 저장하기 전 지금 입력한 값으로 시험해요.', render: diag },
    { id: 'eTest', tool: true, eng: true, icon: 'grid', title: '키오스크 기능 테스트', desc: '터치·화면 색·소리·글자판을 시험하고, 메뉴를 바로 열어 끝까지 해 볼 수 있어요.', render: kioskTest },
    { id: 'eUpdate', tool: true, eng: true, icon: 'arrowDown', title: '업데이트', desc: '관리 서버(엔지니어 포털)에 올라간 배포 버전을 불러와 골라 설치해요. 예전 버전으로 되돌릴 수도 있어요.', render: update },
    { id: 'eFiles', tool: true, eng: true, icon: 'memo', title: '엔지니어 파일', desc: '엔지니어 포털에 올린 드라이버·설치 파일·펌웨어·설정·문서를 이 PC로 내려받아요.', render: files },
    { id: 'eApp', tool: true, eng: true, icon: 'gear', title: '앱 동작', desc: '전체 화면·항상 위·커서·절전·개발자 도구·매일 새로고침처럼 앱 자체의 동작이에요 (appsettings.json).', render: appSettings },
    { id: 'eLogs', tool: true, eng: true, icon: 'clock', title: '로그', desc: '앱이 남긴 기록이에요. 날마다 파일이 하나씩 생겨요.', render: logs },
    { id: 'eData', tool: true, eng: true, icon: 'receipt', title: '데이터 · 설정', desc: '서버로 보낼 기록, 이 키오스크 설정 내보내기·초기화, 화면 캐시예요.', render: data },
    { id: 'eSystem', tool: true, eng: true, icon: 'shield', title: '시스템 · 전원', desc: 'PC·네트워크·화면 정보와 앱·PC 전원이에요.', render: system },
  ];
})(window);
