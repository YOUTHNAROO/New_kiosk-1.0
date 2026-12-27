// ==========================================================================
//  시립마포청소년센터 키오스크 — 엔지니어 포털 (/engineer)
//  설치·유지보수 업체용. 관리 웹과 따로 로그인하고, 관리 웹과 같은 app.css를 씀.
//  화면: 파일(드라이버·설치 파일 등) · 배포 버전 · 키오스크 상태(읽기 전용). 규약: CONTRACT.md 7장
// ==========================================================================

/* ---------- 작은 부품 (관리 웹 app.js와 같은 모양) ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const enc = encodeURIComponent;
const pad = (n) => String(n).padStart(2, '0');
let uidSeq = 0;
const nextId = (p = 'e') => `${p}-${++uidSeq}`;

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  let value;
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v; // 고정된 SVG 아이콘에만 씀
      else if (k === 'value') value = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  add(el, kids);
  if (value !== undefined) el.value = value;
  return el;
}
function add(el, kids) {
  for (const k of [kids].flat(Infinity)) {
    if (k == null || k === false || k === true) continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}
const ICONS = {
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  update: '<path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/>',
  kiosk: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 6.5h7v6h-7z"/><path d="M10 17.5h4"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="m9 16-4-4 4-4"/><path d="M5 12h10"/>',
  upload: '<path d="M12 15.5V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/>',
  download: '<path d="M12 4v11.5"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
  send: '<path d="M4 12 20 4l-4 16-4-6.5z"/><path d="m12 13.5 8-9.5"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v4.5h-4.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.1"/>',
  alert: '<path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5"/><path d="M12 17.4v.1"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3l-2.4 2.4-2.6-.4-.4-2.6z"/>',
  log: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
};
function icon(name) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}
const pill = (text, tone = 'neutral', dot = true) => h('span', { class: `pill pill-${tone}` }, dot ? h('span', { class: 'pill-dot', 'aria-hidden': 'true' }) : null, text);
function btn(label, { kind = 'secondary', size = '', icon: ic, onClick, type = 'button', attrs } = {}) {
  return h('button', { class: `btn btn-${kind}${size ? ` btn-${size}` : ''}`, type, onclick: onClick, ...attrs }, ic ? icon(ic) : null, h('span', null, label));
}
function callout(tone, content) {
  return h('div', { class: `callout${tone && tone !== 'info' ? ` callout-${tone}` : ''}` }, icon(tone === 'warn' || tone === 'danger' ? 'alert' : 'info'), h('div', null, content));
}
const pageHead = (title, desc, ...actions) => h('header', { class: 'page-head' },
  h('div', null, h('h1', null, title), desc ? h('p', null, desc) : null), actions.length ? h('div', { class: 'page-actions' }, actions) : null);
function section(title, desc, ...kids) {
  const id = nextId('sec');
  return h('section', { class: 'section', 'aria-labelledby': id }, h('div', { class: 'section-head' }, h('h2', { id }, title), desc ? h('p', null, desc) : null), kids);
}
const emptyState = (ic, title, text, action) => h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, icon(ic)), h('h3', null, title), text ? h('p', null, text) : null, action || null);
function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  if (busy && !button.querySelector('[data-busy]')) button.prepend(h('span', { class: 'spinner', 'data-busy': '', 'aria-hidden': 'true' }));
  if (!busy) button.querySelector('[data-busy]')?.remove();
}
function field(label, control, { hint, required, span } = {}) {
  if (!control.id) control.id = nextId();
  const hintEl = hint ? h('p', { class: 'hint', id: `${control.id}-hint` }, hint) : null;
  if (hintEl) control.setAttribute('aria-describedby', hintEl.id);
  return h('div', { class: `field${span ? ' span2' : ''}` },
    h('label', { for: control.id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null), control, hintEl);
}
const input = (attrs = {}) => h('input', { class: 'input', type: 'text', ...attrs });
const textarea = (value, attrs = {}) => h('textarea', { class: 'textarea', ...attrs, value });
const select = (options, value, attrs = {}) => h('select', { class: 'select', ...attrs, value: value ?? '' }, options.map(([v, l]) => h('option', { value: v }, l)));
const fieldset = (legend, ...kids) => h('fieldset', { class: 'fieldset' }, h('legend', null, legend), kids);
function radios(name, options, value) {
  return h('div', { class: 'choice-list', role: 'radiogroup' }, options.map(([v, label]) =>
    h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: v, checked: v === value }), h('span', null, label))));
}
function progressBar() {
  const fill = h('span');
  const el = h('div', { class: 'progress', role: 'progressbar', 'aria-label': '올리는 중', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', hidden: true }, fill);
  return { el, set(r) { el.hidden = false; const p = Math.round(r * 100); fill.style.width = `${p}%`; el.setAttribute('aria-valuenow', String(p)); }, hide() { el.hidden = true; } };
}
function dropZone(inputEl, title, sub) {
  const zone = h('label', { class: 'drop' }, inputEl, icon('upload'), h('strong', null, title), h('span', { 'data-sub': '' }, sub));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    if (e.dataTransfer?.files?.length) { inputEl.files = e.dataTransfer.files; inputEl.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  return zone;
}

/* ---------- 시각·크기 ---------- */
const WEEKDAYS = '일월화수목금토';
const parseTime = (iso) => { if (!iso) return null; const t = Date.parse(iso); return Number.isNaN(t) ? null : t; };
function fmtDateTime(iso) {
  const t = parseTime(iso);
  if (t == null) return '-';
  const d = new Date(t);
  const y = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}. ` : '';
  return `${y}${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function agoText(iso) {
  const t = parseTime(iso);
  if (t == null) return '접속 기록 없음';
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 5) return '방금 전';
  if (s < 60) return `${s}초 전`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const hr = Math.floor(m / 60);
  return hr < 24 ? `${hr}시간 전` : `${Math.floor(hr / 24)}일 전`;
}
function fmtBytes(n) {
  if (!n && n !== 0) return '-';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(2)}GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)}MB`;
  if (n >= 1024) return `${Math.round(n / 1024)}KB`;
  return `${n}B`;
}
const isOnline = (k) => { const t = parseTime(k.lastSeen); return t != null && Date.now() - t <= 90_000; };

/* ---------- 이름표 ---------- */
const CATEGORIES = [['driver', '드라이버'], ['installer', '설치 파일'], ['firmware', '펌웨어'], ['config', '설정'], ['doc', '문서'], ['etc', '기타']];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const KIND_LABEL = { web: '화면(web)', app: '앱(app)' };
const SCREEN_LABEL = { home: '처음 화면', step: '이용 중', result: '완료 화면', admin: '관리자 화면' };
const DEVICES = [['printer', '프린터'], ['card', '카드기'], ['parking', '주차']];
const DEVICE_STATE = {
  paperLow: ['용지 부족', 'warn'], paperEmpty: ['용지 소진', 'error'],
  paperUnknown: ['용지 확인 불가', 'warn'], unchecked: ['용지 감지 꺼짐', 'off'],
  ok: ['정상', 'ok'], off: ['사용 안 함', 'off'], error: ['오류', 'error'] };
const MAX_FILE = 1024 ** 3;

/* ---------- 서버 ---------- */
class ApiError extends Error { constructor(message, status, data) { super(message); this.status = status; this.data = data; } }
async function api(method, path, body, { quiet = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('관리 서버에 연결하지 못했어요. 서버가 켜져 있는지 확인해 주세요.', 0);
  }
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { /* JSON 아님 */ } }
  if (res.ok) return data;
  if (!quiet && res.status === 401) renderLogin('로그인이 풀렸어요. 다시 로그인해 주세요.');
  if (!quiet && res.status === 403 && data?.mustChangePassword) renderPasswordChange();
  throw new ApiError(data?.error || `요청을 처리하지 못했어요. (${res.status})`, res.status, data);
}
function upload(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.upload.addEventListener('progress', (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); });
    xhr.addEventListener('load', () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* 무시 */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      if (xhr.status === 401) renderLogin('로그인이 풀렸어요. 다시 로그인해 주세요.');
      reject(new ApiError(data?.error || (xhr.status === 413 ? '파일이 너무 커요.' : `올리지 못했어요. (${xhr.status})`), xhr.status, data));
    });
    xhr.addEventListener('error', () => reject(new ApiError('올리는 중에 연결이 끊겼어요. 파일 크기와 네트워크를 확인해 주세요.', 0)));
    xhr.send(formData);
  });
}

/* ---------- 알림·대화 상자 ---------- */
function toast(message, tone = 'success') {
  const box = $('#toasts');
  if (!box) return;
  const el = h('div', { class: `toast toast-${tone}`, role: tone === 'error' ? 'alert' : null },
    icon(tone === 'error' ? 'alert' : tone === 'info' ? 'info' : 'check'), h('span', null, message),
    h('button', { class: 'toast-x', type: 'button', 'aria-label': '알림 닫기', onclick: () => el.remove() }, icon('x')));
  box.append(el);
  if (typeof box.showPopover === 'function') { try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* 무시 */ } }
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, tone === 'error' ? 7000 : 4000);
}
function openDialog({ title, desc, content, footer, size = '', onClose }) {
  const titleId = nextId('dlg');
  const dlg = h('dialog', { class: `dlg ${size}`, 'aria-labelledby': titleId },
    h('header', { class: 'dlg-head' },
      h('div', null, h('h2', { id: titleId }, title), desc ? h('p', { class: 'dlg-desc' }, desc) : null),
      h('button', { class: 'icon-btn plain', type: 'button', 'aria-label': '닫기', onclick: () => dlg.close() }, icon('x'))),
    h('div', { class: 'dlg-body' }, content),
    footer ? h('footer', { class: 'dlg-foot' }, footer) : null);
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}
function confirmDialog({ title, message, confirmText = '확인', tone = 'danger' }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const cancel = h('button', { class: 'btn btn-secondary', type: 'button', autofocus: true }, '취소');
    const yes = h('button', { class: `btn btn-${tone}`, type: 'button' }, confirmText);
    const dlg = openDialog({ title, content: h('p', { class: 'confirm-msg' }, message), footer: [cancel, yes], size: 'dlg-sm', onClose: () => finish(false) });
    cancel.addEventListener('click', () => { finish(false); dlg.close(); });
    yes.addEventListener('click', () => { finish(true); dlg.close(); });
  });
}
function formDialog({ title, desc, body, submitText = '저장', size = '', onSubmit }) {
  const formId = nextId('form');
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', { id: formId, class: 'form' }, body, err);
  const submit = h('button', { class: 'btn btn-primary', type: 'submit', form: formId }, submitText);
  const cancel = h('button', { class: 'btn btn-secondary', type: 'button' }, '취소');
  const dlg = openDialog({ title, desc, content: form, footer: [cancel, submit], size });
  cancel.addEventListener('click', () => dlg.close());
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    setBusy(submit, true);
    cancel.disabled = true;
    try {
      await onSubmit({ form });
      dlg.close();
    } catch (ex) {
      err.textContent = ex.message || '저장하지 못했어요.';
      err.hidden = false;
    } finally {
      if (dlg.open) { setBusy(submit, false); cancel.disabled = false; }
    }
  });
  return dlg;
}

/** 키오스크 고르기 (전체 / 고른 것만) */
function targetsPicker(kiosks, selected, { legend = '대상 키오스크', allLabel = '모든 키오스크', someLabel = '고른 키오스크만' } = {}) {
  const name = nextId('tg');
  const all = h('input', { type: 'radio', name, value: 'all', checked: selected.length === 0 });
  const some = h('input', { type: 'radio', name, value: 'some', checked: selected.length > 0 });
  const ids = [...new Set([...kiosks.map((k) => k.kioskId), ...selected])];
  const boxes = ids.map((id) => {
    const k = kiosks.find((x) => x.kioskId === id);
    return { id, el: h('input', { type: 'checkbox', value: id, checked: selected.includes(id) }), name: k ? k.name || id : '(목록에 없음)' };
  });
  const grid = boxes.length
    ? h('div', { class: 'check-grid' }, boxes.map((b) => h('label', { class: 'choice' }, b.el, h('span', null, b.name, h('small', null, b.id)))))
    : h('p', { class: 'hint' }, '아직 연결된 키오스크가 없어요.');
  const sync = () => { grid.hidden = !some.checked; };
  all.addEventListener('change', sync);
  some.addEventListener('change', sync);
  sync();
  return {
    el: h('fieldset', { class: 'fieldset' }, h('legend', null, legend),
      h('div', { class: 'choice-list' }, h('label', { class: 'choice' }, all, h('span', null, allLabel)), h('label', { class: 'choice' }, some, h('span', null, someLabel))),
      h('div', { style: 'margin-top:8px' }, grid)),
    value() {
      if (all.checked) return [];
      const v = boxes.filter((b) => b.el.checked).map((b) => b.id);
      if (!v.length) throw new Error('키오스크를 하나 이상 골라 주세요.');
      return v;
    },
  };
}
const targetsText = (kiosks, targets) => (!targets?.length ? '모든 키오스크'
  : targets.map((id) => kiosks.find((k) => k.kioskId === id)?.name || id).join(', '));

/* ==========================================================================
   로그인 · 비밀번호 변경
   ========================================================================== */
const logoImg = (cls) => h('img', { class: cls, src: '/mapo-logo.png', alt: '시립마포청소년센터' });
function authFrame(...kids) {
  return h('div', { class: 'auth' }, h('div', null,
    h('div', { class: 'card auth-card' }, logoImg('auth-logo'), kids),
    h('p', { class: 'auth-foot' }, '시립마포청소년센터 키오스크 · 설치·유지보수 업체용')));
}
function stopApp() {
  stopPage();
  for (const d of $$('dialog[open]')) d.close();
}
function renderLogin(message) {
  stopApp();
  const pw = input({ type: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: !message }, message || '');
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, '로그인');
  const form = h('form', { class: 'form' }, field('엔지니어 비밀번호', pw), err, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    setBusy(submit, true);
    try {
      const r = await api('POST', '/api/engineer/login', { password: pw.value }, { quiet: true });
      if (r?.mustChangePassword) renderPasswordChange({ current: pw.value });
      else startApp();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      setBusy(submit, false);
      pw.select();
    }
  });
  $('#app').replaceChildren(authFrame(h('h1', null, '엔지니어 포털'), h('p', null, '관리 웹과 다른 엔지니어 비밀번호로 로그인해요.'), form));
  document.title = '로그인 · 엔지니어 포털';
  pw.focus();
}
function renderPasswordChange({ current } = {}) {
  stopApp();
  const cur = current ? null : input({ type: 'password', autocomplete: 'current-password', required: true });
  const next = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8, maxlength: 128 });
  const again = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8, maxlength: 128 });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, '바꾸고 시작하기');
  const form = h('form', { class: 'form' },
    cur ? field('지금 비밀번호', cur, { required: true }) : null,
    field('새 비밀번호', next, { required: true, hint: '8자 이상. 처음 비밀번호와 다르게 정해 주세요.' }),
    field('새 비밀번호 확인', again, { required: true }), err, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (next.value !== again.value) { err.textContent = '새 비밀번호 두 칸이 서로 달라요.'; err.hidden = false; again.focus(); return; }
    setBusy(submit, true);
    try {
      await api('POST', '/api/engineer/password', { current: current ?? cur.value, next: next.value }, { quiet: true });
      startApp();
      toast('엔지니어 비밀번호를 바꿨어요.');
    } catch (ex) {
      if (ex.status === 401) return renderLogin('로그인이 풀렸어요. 처음 비밀번호로 다시 로그인해 주세요.');
      err.textContent = ex.message;
      err.hidden = false;
      setBusy(submit, false);
    }
  });
  $('#app').replaceChildren(authFrame(h('h1', null, '비밀번호를 바꿔 주세요'),
    h('p', null, '처음 비밀번호로 로그인했어요. 안전을 위해 새 비밀번호를 정해야 다음으로 넘어갈 수 있어요.'), form,
    h('p', { class: 'auth-alt' }, h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: logout }, '로그아웃'))));
  document.title = '비밀번호 변경 · 엔지니어 포털';
  (cur || next).focus();
}
async function logout() {
  try { await api('POST', '/api/engineer/logout', undefined, { quiet: true }); } catch { /* 이미 로그아웃 */ }
  renderLogin();
}

/* ==========================================================================
   틀 · 화면 이동
   ========================================================================== */
const ROUTES = {
  files: { title: '파일', icon: 'file', render: pageFiles },
  releases: { title: '배포 버전', icon: 'update', render: pageReleases },
  kiosks: { title: '키오스크 상태', icon: 'kiosk', render: pageKiosks },
  logs: { title: '로그', icon: 'log', render: pageLogs },
};
let page = null;
function stopPage() {
  if (!page) return;
  for (const fn of page.cleanup) { try { fn(); } catch { /* 무시 */ } }
  page = null;
}
function renderShell() {
  const nav = h('nav', { class: 'nav', 'aria-label': '메뉴' }, Object.entries(ROUTES).map(([key, r]) =>
    h('a', { href: `#/${key}`, 'data-route': key }, icon(r.icon), h('span', null, r.title))));
  const sidebar = h('aside', { class: 'sidebar', id: 'sidebar' },
    h('a', { class: 'brand', href: '#/files', 'aria-label': '엔지니어 포털 — 처음으로' }, logoImg('brand-logo'), h('span', { class: 'brand-sub' }, '엔지니어 포털')),
    nav,
    h('div', { class: 'sidebar-foot' }, btn('로그아웃', { kind: 'ghost', icon: 'logout', onClick: logout })));
  // 현재 메뉴를 다시 누르면 hashchange가 발생하지 않는다.
  sidebar.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#/"]');
    if (link?.hash === location.hash && $('#shell')?.classList.contains('nav-open')) {
      e.preventDefault();
      toggleNav(false);
      $('#main')?.focus({ preventScroll: true });
    }
  });
  const menuBtn = h('button', { class: 'icon-btn plain', type: 'button', id: 'menu-btn', 'aria-label': '메뉴 열기', 'aria-controls': 'sidebar', 'aria-expanded': 'false', onclick: () => toggleNav() }, icon('menu'));
  $('#app').replaceChildren(h('div', { class: 'shell', id: 'shell' },
    sidebar,
    h('div', { class: 'scrim', onclick: () => toggleNav(false) }),
    h('div', { class: 'content' }, h('header', { class: 'topbar' }, menuBtn, logoImg('brand-logo')), h('main', { id: 'main', tabindex: '-1' }))));
}
function toggleNav(open) {
  const shell = $('#shell');
  if (!shell) return;
  const next = open ?? !shell.classList.contains('nav-open');
  shell.classList.toggle('nav-open', next);
  $('#menu-btn')?.setAttribute('aria-expanded', String(next));
  if (next) $('.nav a')?.focus();
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#shell')?.classList.contains('nav-open')) { toggleNav(false); $('#menu-btn')?.focus(); }
});
function route() {
  const main = $('#main');
  if (!main) return;
  const key = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  const name = ROUTES[key] ? key : 'files';
  stopPage();
  const ctx = { name, cleanup: [], alive: () => page === ctx };
  page = ctx;
  for (const a of $$('.nav a')) {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  toggleNav(false);
  document.title = `${ROUTES[name].title} · 엔지니어 포털`;
  main.replaceChildren(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), '불러오는 중이에요…'));
  main.focus({ preventScroll: true });
  Promise.resolve().then(() => ROUTES[name].render(main, ctx)).catch((err) => {
    if (!ctx.alive() || err.status === 401 || err.data?.mustChangePassword) return;
    main.replaceChildren(h('div', { class: 'page' }, h('div', { class: 'card page-error', role: 'alert' },
      h('div', { class: 'empty-ico' }, icon('alert')), h('h3', null, '불러오지 못했어요'), h('p', { class: 'muted' }, err.message),
      btn('다시 시도', { icon: 'reload', onClick: route }))));
  });
}
let hashBound = false;
function startApp() {
  renderShell();
  if (!hashBound) { window.addEventListener('hashchange', route); hashBound = true; }
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/files');
  route();
}

/* ==========================================================================
   파일 (드라이버·설치 파일·펌웨어 등) — 키오스크 엔지니어 설정에서 내려받음
   ========================================================================== */
async function pageFiles(main, ctx) {
  let files = [];
  let kiosks = [];
  const listBox = h('div');
  const view = h('div', { class: 'page' },
    pageHead('파일', '드라이버·설치 파일·펌웨어 등을 올려 두면 키오스크의 엔지니어 설정에서 내려받아요. 파일 하나에 1GB까지.',
      btn('파일 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadDialog() })),
    listBox);

  async function load() {
    [files, kiosks] = await Promise.all([api('GET', '/api/engineer/files'), api('GET', '/api/engineer/kiosks')]);
    if (ctx.alive()) draw();
  }
  function draw() {
    if (!files.length) {
      listBox.replaceChildren(emptyState('file', '올린 파일이 없어요', '프린터 드라이버나 카드 결제 에이전트 설치 파일 같은 것을 올려 두면 키오스크에서 바로 내려받을 수 있어요.',
        btn('파일 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadDialog() })));
      return;
    }
    listBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '올린 파일 목록'),
      h('thead', null, h('tr', null, ['이름', '분류', '크기', 'SHA-256', '대상', '올린 시각', ''].map((t, i) => h('th', { scope: 'col', class: i === 2 ? 'num' : null }, t)))),
      h('tbody', null, files.map((f) => h('tr', null,
        h('td', null, h('b', null, f.name), h('span', { class: 'sub mono' }, f.fileName), f.notes ? h('span', { class: 'sub' }, f.notes) : null),
        h('td', null, pill(CATEGORY_LABEL[f.category] || f.category, 'primary', false)),
        h('td', { class: 'num' }, fmtBytes(f.size)),
        h('td', null, h('span', { class: 'mono', title: f.sha256 }, `${f.sha256.slice(0, 12)}…`)),
        h('td', null, targetsText(kiosks, f.targets)),
        h('td', { class: 'nowrap' }, fmtDateTime(f.uploadedAt), f.updatedAt ? h('span', { class: 'sub' }, `고침 ${fmtDateTime(f.updatedAt)}`) : null),
        h('td', { class: 'act' },
          h('a', { class: 'btn btn-secondary btn-sm', href: `/api/engineer/files/${enc(f.id)}/download`, download: f.fileName }, icon('download'), h('span', null, '내려받기')), ' ',
          btn('편집', { size: 'sm', icon: 'edit', onClick: () => editDialog(f) }), ' ',
          btn('삭제', { size: 'sm', kind: 'danger-ghost', icon: 'trash', onClick: () => remove(f) }))))))));
  }
  function metaFields(f) {
    const name = input({ value: f?.name || '', maxlength: 100, placeholder: '비우면 파일 이름', required: !!f });
    const category = select(CATEGORIES, f?.category || 'driver');
    const notes = textarea(f?.notes || '', { maxlength: 1000, placeholder: '예: 영수증 프린터 BK-T 계열용, 설치 후 다시 시작' });
    const targets = targetsPicker(kiosks, f?.targets || []);
    return {
      els: [h('div', { class: 'grid2' }, field('이름', name), field('분류', category)), field('메모', notes), targets.el],
      read: () => ({ name: name.value.trim(), category: category.value, notes: notes.value.trim(), targets: targets.value() }),
      name,
    };
  }
  function uploadDialog() {
    const fileInput = h('input', { type: 'file', required: true });
    const zone = dropZone(fileInput, '파일을 고르거나 여기에 끌어다 놓으세요', '1GB까지');
    const bar = progressBar();
    const meta = metaFields(null);
    fileInput.addEventListener('change', () => {
      const file = fileInput.files[0];
      if (!file) return;
      zone.querySelector('[data-sub]').textContent = `${file.name} · ${fmtBytes(file.size)}`;
      if (!meta.name.value) meta.name.value = file.name.replace(/\.[^.]+$/, '');
    });
    formDialog({
      title: '파일 올리기', desc: '올린 파일은 서버에 저장되고, 대상 키오스크의 엔지니어 설정 화면에 나타나요.', size: 'dlg-lg', submitText: '올리기',
      body: [zone, bar.el, ...meta.els],
      onSubmit: async () => {
        const file = fileInput.files[0];
        if (!file) throw new Error('올릴 파일을 골라 주세요.');
        if (file.size > MAX_FILE) throw new Error('파일은 1GB까지 올릴 수 있어요.');
        if (file.size === 0) throw new Error('빈 파일은 올릴 수 없어요.');
        const v = meta.read();
        const fd = new FormData();
        fd.append('name', v.name); fd.append('category', v.category); fd.append('notes', v.notes); fd.append('targets', v.targets.join(','));
        fd.append('file', file); // 파일은 맨 끝에 (서버가 이름·분류를 먼저 읽음)
        try { await upload('/api/engineer/files', fd, (r) => bar.set(r)); } finally { bar.hide(); }
        toast(`${file.name}을(를) 올렸어요.`);
        await load();
      },
    });
  }
  function editDialog(f) {
    const meta = metaFields(f);
    formDialog({
      title: '파일 정보 고치기', desc: `${f.fileName} · ${fmtBytes(f.size)}`, size: 'dlg-lg',
      body: meta.els,
      onSubmit: async () => {
        await api('PUT', `/api/engineer/files/${enc(f.id)}`, meta.read());
        toast('파일 정보를 저장했어요.');
        await load();
      },
    });
  }
  async function remove(f) {
    const ok = await confirmDialog({ title: '파일을 삭제할까요?', message: `'${f.name}'(${f.fileName})을(를) 서버에서 지워요. 키오스크 목록에서도 사라지고 되돌릴 수 없어요.`, confirmText: '삭제' });
    if (!ok) return;
    try {
      await api('DELETE', `/api/engineer/files/${enc(f.id)}`);
      toast('파일을 지웠어요.');
      await load();
    } catch (e) { toast(e.message, 'error'); }
  }

  await load();
  if (ctx.alive()) main.replaceChildren(view);
}

/* ==========================================================================
   배포 버전 (관리 웹의 업데이트와 같은 기능)
   ========================================================================== */
async function pageReleases(main, ctx) {
  let releases = [];
  let kiosks = [];
  const statusBox = h('div');
  const listBox = h('div');
  const view = h('div', { class: 'page' },
    pageHead('배포 버전', '키오스크 화면(web)과 앱(app)의 새 버전을 올리고 배포해요. 관리 웹의 업데이트와 같은 목록이에요.',
      btn('새 버전 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadRelease() })),
    callout('info', ['화면(web) zip은 ', h('code', null, 'windows\\pack-web.ps1'), '로 만들고 맨 위에 kiosk.html이 있어야 해요. 앱(app) zip은 맨 위에 MapoKiosk.exe가 있어야 하고 appsettings.json은 넣지 않아요.']),
    section('키오스크별 적용 상태', '키오스크가 배포 버전을 받아 적용하면 "적용됨"으로 바뀌어요.', statusBox),
    section('올린 버전', '배포를 눌러야 키오스크가 받아 가요. 키오스크 엔지니어 설정에서는 목록의 어느 버전이든 골라 설치할 수 있어요.', listBox));

  async function load() {
    [releases, kiosks] = await Promise.all([api('GET', '/api/engineer/releases'), api('GET', '/api/engineer/kiosks')]);
    if (ctx.alive()) { drawStatus(); drawList(); }
  }
  function latestFor(kioskId, kind) {
    const id = kioskId.toLowerCase();
    return releases.filter((r) => r.kind === kind && r.deployed && (!r.targets || r.targets.some((t) => t.toLowerCase() === id)))
      .sort((a, b) => (parseTime(b.deployedAt) - parseTime(a.deployedAt)) || (parseTime(b.createdAt) - parseTime(a.createdAt)))[0];
  }
  function cells(k, kind) {
    const cur = kind === 'web' ? k.webVersion : k.appVersion;
    const t = latestFor(k.kioskId, kind);
    if (!t) return [h('td', { class: 'mono' }, cur || '-'), h('td', { class: 'muted' }, '-'), h('td', null, pill('배포 없음', 'neutral'))];
    return [h('td', { class: 'mono' }, cur || '-'), h('td', { class: 'mono' }, t.version),
      h('td', null, t.version === cur ? pill('적용됨', 'success') : pill(isOnline(k) ? '대기 중' : '대기 중 · 오프라인', 'warn'))];
  }
  function drawStatus() {
    if (!kiosks.length) { statusBox.replaceChildren(emptyState('kiosk', '연결된 키오스크가 없어요', '키오스크가 관리 서버에 접속하면 여기에서 버전을 볼 수 있어요.')); return; }
    statusBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '키오스크별 버전 적용 상태'),
      h('thead', null,
        h('tr', null, h('th', { rowspan: 2, scope: 'col' }, '키오스크'), h('th', { colspan: 3, scope: 'colgroup' }, '화면(web)'), h('th', { colspan: 3, scope: 'colgroup' }, '앱(app)')),
        h('tr', null, ['현재 버전', '배포 버전', '상태', '현재 버전', '배포 버전', '상태'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, kiosks.map((k) => h('tr', null,
        h('td', null, k.name || k.kioskId, h('span', { class: 'sub' }, `${k.kioskId} · ${isOnline(k) ? '온라인' : '오프라인'}`)),
        cells(k, 'web'), cells(k, 'app')))))));
  }
  function drawList() {
    if (!releases.length) {
      listBox.replaceChildren(emptyState('update', '올린 버전이 없어요', '새 버전 zip을 올린 뒤 배포하면 키오스크가 30초 안에 받아서 적용해요.',
        btn('새 버전 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadRelease() })));
      return;
    }
    listBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '올린 버전 목록'),
      h('thead', null, h('tr', null, ['종류', '버전', '메모', '크기', 'SHA-256', '올린 시각', '배포', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, releases.map((r) => h('tr', null,
        h('td', null, pill(KIND_LABEL[r.kind] || r.kind, r.kind === 'web' ? 'primary' : 'neutral', false)),
        h('td', null, h('span', { class: 'mono' }, r.version), h('span', { class: 'sub' }, r.fileName)),
        h('td', null, r.notes || h('span', { class: 'muted' }, '-')),
        h('td', { class: 'num' }, fmtBytes(r.size)),
        h('td', null, h('span', { class: 'mono', title: r.sha256 }, `${r.sha256.slice(0, 12)}…`)),
        h('td', { class: 'nowrap' }, fmtDateTime(r.createdAt)),
        h('td', null, r.deployed ? [pill(targetsText(kiosks, r.targets), 'primary', false), h('span', { class: 'sub' }, fmtDateTime(r.deployedAt))] : pill('배포 안 함', 'neutral')),
        h('td', { class: 'act' }, btn('배포', { size: 'sm', icon: 'send', onClick: () => deployDialog(r) }))))))));
  }
  function deployDialog(r) {
    const picker = targetsPicker(kiosks, r.deployed && r.targets ? r.targets : [], { legend: '어느 키오스크에 배포할까요?' });
    formDialog({
      title: `${KIND_LABEL[r.kind] || r.kind} ${r.version} 배포`, desc: '배포하면 키오스크가 다음 접속 때(30초 안) 내려받아 적용해요.', submitText: '배포하기',
      body: [picker.el, r.deployed ? callout('plain', '이미 배포한 버전이에요. 다시 배포하면 이 버전이 가장 최근 배포가 돼요(예: 이전 버전으로 되돌리기).') : null],
      onSubmit: async () => {
        const ids = picker.value();
        await api('POST', `/api/engineer/releases/${enc(r.id)}/deploy`, { kioskIds: ids.length ? ids : null });
        toast(`${r.version} 버전을 배포했어요.`);
        await load();
      },
    });
  }
  function uploadRelease() {
    const kindName = nextId('kind');
    const version = input({ required: true, maxlength: 64, placeholder: '예: 2026.11.20-1', autocomplete: 'off' });
    const notes = textarea('', { maxlength: 500, placeholder: '예: 환불 화면 문구 수정' });
    const fileInput = h('input', { type: 'file', required: true, accept: '.zip,application/zip,application/x-zip-compressed' });
    const zone = dropZone(fileInput, 'zip 파일을 고르거나 여기에 끌어다 놓으세요', '');
    const bar = progressBar();
    fileInput.addEventListener('change', () => { const f = fileInput.files[0]; if (f) zone.querySelector('[data-sub]').textContent = `${f.name} · ${fmtBytes(f.size)}`; });
    formDialog({
      title: '새 버전 올리기', desc: '올린 뒤 목록에서 배포를 눌러야 키오스크에 전달돼요.', submitText: '올리기',
      body: [fieldset('종류', radios(kindName, [['web', '화면(web)'], ['app', '앱(app)']], 'web')),
        h('div', { class: 'grid2' }, field('버전', version, { required: true }), field('메모', notes)), zone, bar.el],
      onSubmit: async ({ form }) => {
        const file = fileInput.files[0];
        if (!file) throw new Error('올릴 zip 파일을 골라 주세요.');
        if (!/\.zip$/i.test(file.name)) throw new Error('zip 파일만 올릴 수 있어요.');
        const fd = new FormData();
        fd.append('file', file);
        fd.append('kind', form.querySelector(`input[name="${kindName}"]:checked`)?.value || 'web');
        fd.append('version', version.value.trim());
        fd.append('notes', notes.value.trim());
        try { await upload('/api/engineer/releases', fd, (x) => bar.set(x)); } finally { bar.hide(); }
        toast('새 버전을 올렸어요. 배포를 눌러야 키오스크에 전달돼요.');
        await load();
      },
    });
  }

  await load();
  if (ctx.alive()) main.replaceChildren(view);
}

/* ==========================================================================
   키오스크 상태 (읽기 전용)
   ========================================================================== */
async function pageKiosks(main, ctx) {
  let kiosks = [];
  const box = h('div');
  const view = h('div', { class: 'page' },
    pageHead('키오스크 상태', '키오스크별 앱·화면 버전, 마지막 연결, 기기 상태예요. 15초마다 새로 읽어요. 설정은 관리 웹에서 바꿔요.',
      btn('새로고침', { icon: 'reload', onClick: () => load().catch((e) => toast(e.message, 'error')) })),
    box);
  async function load() {
    kiosks = await api('GET', '/api/engineer/kiosks');
    if (ctx.alive()) draw();
  }
  function draw() {
    if (!kiosks.length) { box.replaceChildren(emptyState('kiosk', '연결된 키오스크가 없어요', '키오스크가 관리 서버에 접속하면 여기에 나타나요.')); return; }
    box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '키오스크 상태'),
      h('thead', null, h('tr', null, ['키오스크', '연결', '마지막 연결', '앱 버전', '화면 버전', '현재 화면', '기기'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, kiosks.map((k) => {
        const online = isOnline(k);
        return h('tr', null,
          h('td', null, h('b', null, k.name || k.kioskId), h('span', { class: 'sub' }, `${k.kioskId}${k.location ? ` · ${k.location}` : ''}`)),
          h('td', null, pill(online ? '온라인' : '오프라인', online ? 'success' : 'neutral')),
          h('td', { class: 'nowrap' }, agoText(k.lastSeen), h('span', { class: 'sub' }, fmtDateTime(k.lastSeen))),
          h('td', { class: 'mono' }, k.appVersion || '-'),
          h('td', { class: 'mono' }, k.webVersion || '-'),
          h('td', null, SCREEN_LABEL[k.screen] || k.screen || '-'),
          h('td', null, h('div', { class: 'chips' }, DEVICES.map(([key, label]) => {
            const [text, tone] = DEVICE_STATE[k.devices?.[key]] || ['알 수 없음', 'off'];
            return h('span', { class: `chip chip-${tone}` }, label, h('b', null, text));
          }))));
      })))));
  }
  const timer = setInterval(() => load().catch(() => {}), 15_000);
  ctx.cleanup.push(() => clearInterval(timer));
  await load();
  if (ctx.alive()) main.replaceChildren(view);
}

/* ==========================================================================
   로그 (키오스크 로그 · 서버 로그)
   ========================================================================== */
const WARN_LINE = /\b(WARN|WARNING|ERROR|ERR|FAIL|FAILED|FATAL|CRIT|EXCEPTION)\b|경고|오류|에러|실패/i;

/** 로그 글 보기: 고정폭, '경고·오류만' 거르기, 내려받기 링크 */
function logViewer() {
  const title = h('h3', { class: 'lv-title' }, '파일을 고르면 내용이 보여요');
  const meta = h('p', { class: 'hint' });
  const only = h('input', { type: 'checkbox' });
  const onlyLabel = h('label', { class: 'switch' }, only, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), h('span', null, '경고·오류만'));
  const dl = h('a', { class: 'btn btn-secondary btn-sm', hidden: true, download: '' }, icon('download'), h('span', null, '내려받기'));
  const pre = h('pre', { class: 'code-block lv-pre', tabindex: '0', 'aria-label': '로그 내용' });
  let lines = [];
  const render = () => {
    const shown = only.checked ? lines.filter((l) => WARN_LINE.test(l)) : lines;
    pre.textContent = shown.length ? shown.join('\n') : (lines.length ? '경고·오류 줄이 없어요.' : '');
    meta.textContent = lines.length ? `${shown.length.toLocaleString('ko-KR')}줄${only.checked ? ` (전체 ${lines.length.toLocaleString('ko-KR')}줄 중)` : ''}` : '';
    pre.scrollTop = pre.scrollHeight; // 마지막 줄이 보이게
  };
  only.addEventListener('change', render);
  return {
    el: h('div', { class: 'card card-pad lv' }, h('div', { class: 'lv-head' }, h('div', null, title, meta), h('div', { class: 'page-actions' }, onlyLabel, dl)), pre),
    async show(name, url, downloadUrl) {
      title.textContent = name;
      meta.textContent = '불러오는 중이에요…';
      pre.textContent = '';
      dl.hidden = false;
      dl.setAttribute('href', downloadUrl);
      const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (res.status === 401) { renderLogin('로그인이 풀렸어요. 다시 로그인해 주세요.'); return; }
      const text = await res.text();
      if (!res.ok) { let msg = text; try { msg = JSON.parse(text).error; } catch { /* 글 그대로 */ } meta.textContent = msg; lines = []; pre.textContent = ''; return; }
      lines = text.replace(/\r/g, '').split('\n');
      if (lines.at(-1) === '') lines.pop();
      render();
    },
    clear() { title.textContent = '파일을 고르면 내용이 보여요'; meta.textContent = ''; lines = []; pre.textContent = ''; dl.hidden = true; },
  };
}
function fileList(files, onPick, describe) {
  if (!files.length) return null;
  return h('ul', { class: 'lv-files', role: 'list' }, files.map((f) => h('li', null,
    h('button', { type: 'button', class: 'lv-file', onclick: (e) => { $$('.lv-file', e.currentTarget.closest('ul')).forEach((b) => b.removeAttribute('aria-current')); e.currentTarget.setAttribute('aria-current', 'true'); onPick(f); } },
      h('b', { class: 'mono' }, f.name), h('span', null, describe(f))))));
}

async function pageLogs(main, ctx) {
  let tab = 'kiosk';
  const tabs = h('div', { class: 'seg', role: 'tablist', 'aria-label': '로그 종류' });
  const body = h('div', { style: 'margin-top:16px' });
  const view = h('div', { class: 'page' },
    pageHead('로그', '키오스크 앱의 최근 로그를 가져오거나, 관리 서버 자신의 로그를 봐요.'), tabs, body);
  let kiosks = await api('GET', '/api/engineer/kiosks');
  if (!ctx.alive()) return;
  let pollTimer = null;
  const stopPoll = () => { clearTimeout(pollTimer); pollTimer = null; };
  ctx.cleanup.push(stopPoll);

  function drawTabs() {
    tabs.replaceChildren(...[['kiosk', '키오스크 로그'], ['server', '서버 로그']].map(([k, label]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(tab === k), 'aria-pressed': String(tab === k), onclick: () => { tab = k; stopPoll(); drawTabs(); draw(); } }, label)));
  }
  function draw() { if (tab === 'kiosk') drawKiosk(); else drawServer().catch((e) => toast(e.message, 'error')); }

  function drawKiosk() {
    if (!kiosks.length) { body.replaceChildren(emptyState('kiosk', '연결된 키오스크가 없어요', '키오스크가 관리 서버에 접속하면 로그를 가져올 수 있어요.')); return; }
    const pick = select(kiosks.map((k) => [k.kioskId, `${k.name || k.kioskId} (${k.kioskId})${isOnline(k) ? '' : ' · 오프라인'}`]), kiosks[0].kioskId);
    const status = h('p', { class: 'hint', role: 'status' });
    const listBox = h('div', { class: 'lv-list' });
    const viewer = logViewer();
    const fetchBtn = btn('로그 가져오기', { kind: 'primary', icon: 'download', onClick: requestLogs });
    async function loadList(highlightAfter) {
      const id = pick.value;
      const files = await api('GET', `/api/engineer/kiosks/${enc(id)}/logs`);
      const fresh = highlightAfter ? files.filter((f) => parseTime(f.receivedAt) >= highlightAfter) : files;
      listBox.replaceChildren(fileList(files, (f) => viewer.show(f.name, `/api/engineer/kiosks/${enc(id)}/logs/${enc(f.name)}`, `/api/engineer/kiosks/${enc(id)}/logs/${enc(f.name)}?download=1`),
        (f) => `${fmtBytes(f.size)} · 받은 시각 ${fmtDateTime(f.receivedAt)}${f.truncated ? ' · 앞부분 잘림(2MB까지)' : ''}`)
        || h('p', { class: 'ac-empty' }, '받은 로그가 없어요. "로그 가져오기"를 눌러 주세요. 받은 로그는 7일 동안 보관해요.'));
      return fresh.length;
    }
    async function requestLogs() {
      stopPoll();
      setBusy(fetchBtn, true);
      const id = pick.value;
      try {
        const r = await api('POST', `/api/engineer/kiosks/${enc(id)}/logs/request`);
        const since = parseTime(r.requestedAt) ?? Date.now();
        const started = Date.now();
        const tick = async () => {
          if (!ctx.alive() || pick.value !== id) return;
          const waited = Math.round((Date.now() - started) / 1000);
          let got = 0;
          try { got = await loadList(since); } catch { /* 다음에 다시 */ }
          if (got > 0) { status.textContent = `로그 ${got}개를 받았어요.`; setBusy(fetchBtn, false); toast('키오스크 로그를 받았어요.'); return; }
          if (waited >= 60) {
            status.textContent = '60초 동안 로그가 오지 않았어요. 키오스크가 켜져 있고 관리 서버에 연결됐는지 확인해 주세요. 명령은 남아 있어서 키오스크가 다시 연결되면 올라와요.';
            setBusy(fetchBtn, false);
            return;
          }
          status.textContent = `요청했어요. 키오스크가 다음 접속 때(30초 안) 올려요… ${waited}초`;
          pollTimer = setTimeout(tick, 5000);
        };
        status.textContent = '요청했어요. 키오스크가 다음 접속 때(30초 안) 올려요…';
        pollTimer = setTimeout(tick, 5000);
      } catch (e) {
        setBusy(fetchBtn, false);
        status.textContent = e.message;
      }
    }
    pick.addEventListener('change', () => { stopPoll(); setBusy(fetchBtn, false); status.textContent = ''; viewer.clear(); loadList().catch((e) => toast(e.message, 'error')); });
    body.replaceChildren(
      h('div', { class: 'card card-pad lv-bar' }, field('키오스크', pick), fetchBtn, status),
      h('div', { class: 'lv-grid' }, listBox, viewer.el));
    loadList().catch((e) => toast(e.message, 'error'));
  }

  async function drawServer() {
    const files = await api('GET', '/api/engineer/server-logs');
    if (!ctx.alive() || tab !== 'server') return;
    const viewer = logViewer();
    body.replaceChildren(
      callout('plain', '관리 서버의 중요한 기록(시작, 로그인 실패, 시트 전송 오류, 배포, 키오스크 연결 끊김·기기 오류 등)이에요. 날마다 파일 하나, 30일 보관. 파일마다 마지막 2000줄을 보여 줘요.'),
      h('div', { class: 'lv-grid', style: 'margin-top:12px' },
        fileList(files, (f) => viewer.show(f.name, `/api/engineer/server-logs/${enc(f.name)}`, `/api/engineer/server-logs/${enc(f.name)}?download=1`),
          (f) => `${fmtBytes(f.size)} · 마지막 기록 ${fmtDateTime(f.modified)}`) || h('p', { class: 'ac-empty' }, '서버 로그 파일이 아직 없어요.'),
        viewer.el));
  }

  drawTabs();
  draw();
  main.replaceChildren(view);
}

/* ==========================================================================
   시작
   ========================================================================== */
async function boot() {
  try {
    const me = await api('GET', '/api/engineer/me', undefined, { quiet: true });
    if (me?.mustChangePassword) renderPasswordChange();
    else startApp();
  } catch (e) {
    if (e.status === 401) { renderLogin(); return; }
    $('#app').replaceChildren(authFrame(h('h1', null, '관리 서버에 연결하지 못했어요'), h('p', null, e.message),
      btn('다시 시도', { kind: 'primary', icon: 'reload', onClick: boot })));
  }
}
boot();
