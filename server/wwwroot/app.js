// ==========================================================================
//  시립마포청소년센터 키오스크 관리 웹
//  빌드 과정 없이 브라우저가 바로 읽는 ES 모듈. 외부 라이브러리를 쓰지 않아요.
//  서버 API 규약: CONTRACT.md
// ==========================================================================

import { qrEncode, qrSvg, qrDrawCanvas } from './qrcode.js';

/* ---------- DOM 도우미 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const enc = encodeURIComponent;
const pad = (n) => String(n).padStart(2, '0');
let uidSeq = 0;
const nextId = (p = 'f') => `${p}-${++uidSeq}`;

/** 요소 만들기. 사용자 데이터는 늘 텍스트 노드로 넣어서 HTML로 해석되지 않게 함 */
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
  kiosk: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 6.5h7v6h-7z"/><path d="M10 17.5h4"/>',
  camera: '<path d="M9 5l1-2h4l1 2h4a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z"/><circle cx="12" cy="12" r="4"/>',
  ads: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="m21 15.5-5-5L6 19"/>',
  update: '<path d="M12 3.5v11"/><path d="m7.5 10 4.5 4.5 4.5-4.5"/><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/>',
  refund: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  pay: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M6.5 15h4"/>',
  bell: '<path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  logout: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="m9 16-4-4 4-4"/><path d="M5 12h10"/>',
  reload: '<path d="M20 12a8 8 0 1 1-2.35-5.65"/><path d="M20 4v4.5h-4.5"/>',
  power: '<path d="M12 3v8"/><path d="M6.4 7.4a8 8 0 1 0 11.2 0"/>',
  sync: '<path d="M4.5 10a8 8 0 0 1 13.9-3.6L20 8"/><path d="M20 3.5V8h-4.5"/><path d="M19.5 14a8 8 0 0 1-13.9 3.6L4 16"/><path d="M4 20.5V16h4.5"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v5.5M14 11v5.5"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  upload: '<path d="M12 15.5V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4 16.5V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.6v.1"/>',
  alert: '<path d="M10.3 4.2 2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4.5"/><path d="M12 17.4v.1"/>',
  copy: '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>',
  volume: '<path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6"/><path d="M19 6.5a8 8 0 0 1 0 11"/>',
  send: '<path d="M4 12 20 4l-4 16-4-6.5z"/><path d="m12 13.5 8-9.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5"/><path d="m16 7 3 3"/><path d="m14 9 2 2"/>',
  server: '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/><path d="M7.5 7.5h.1M7.5 16.5h.1"/>',
  folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z"/>',
  inbox: '<path d="M3.5 13.5h5l1.5 3h4l1.5-3h5"/><path d="M5.5 5h13l2 8.5V19h-17v-5.5z"/>',
  book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15.5H6.5A1.5 1.5 0 0 0 5 20z"/><path d="M5 20a1.5 1.5 0 0 0 1.5 1.5H19"/><path d="M9 7.5h6M9 11h4"/>',
  sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
  download: '<path d="M12 4v11.5"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>',
};
function icon(name) {
  const span = document.createElement('span');
  span.className = 'ico';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;
  return span;
}

/* ---------- 이름표 ---------- */
const SCREEN_LABEL = { home: '처음 화면', step: '이용 중', result: '완료 화면', admin: '관리자 화면' };
const DEVICES = [['printer', '프린터'], ['card', '카드기'], ['parking', '주차']];
const DEVICE_STATE = {
  paperLow: ['용지 부족', 'warn'], paperEmpty: ['용지 소진', 'error'],
  paperUnknown: ['용지 확인 불가', 'warn'], unchecked: ['용지 감지 꺼짐', 'off'],
  ok: ['정상', 'ok'], off: ['사용 안 함', 'off'], error: ['오류', 'error'] };
/** 키오스크 메뉴 6개 (CONTRACT.md 3장). 광고 "연결 메뉴"에 고를 수 있는 것 */
const MENUS = [
  ['retake', '재수강 신청'],
  ['refund', '환불 신청'],
  ['mcard', '모바일카드 발급'],
  ['parking', '주차 등록'],
  ['comma', '콤마 · 활동실'],
  ['facility', '시설 안내'],
];
/** 예전 메뉴 id — 지난 기록의 이름만 보여 줌 (room은 comma 안으로 들어감) */
const LEGACY_MENUS = [['room', '활동실 대여']];
const MENU_LABEL = Object.fromEntries([...MENUS, ...LEGACY_MENUS]);
const menuLabel = (id) => (id ? MENU_LABEL[id] || id : '없음');
const REFUND_STATUS = { received: ['접수', 'primary'], processing: ['처리 중', 'warn'], done: ['환불 완료', 'success'], rejected: ['반려', 'danger'] };
const COMMAND_LABEL = { reload: '화면 새로고침', restart: '앱 재시작', syncAds: '광고 바로 받기' };
const KIND_LABEL = { web: '화면(web)', app: '앱(app)' };
const AD_RATIO = 1080 / 490;

/* ---------- 시각·숫자 ---------- */
let clockOffset = 0; // 서버 시계 - 이 PC 시계 (ms)
const serverNow = () => Date.now() + clockOffset;
const parseTime = (iso) => { if (!iso) return null; const t = Date.parse(iso); return Number.isNaN(t) ? null : t; };
const WEEKDAYS = '일월화수목금토';

function fmtDateTime(iso) {
  const t = parseTime(iso);
  if (t == null) return '-';
  const d = new Date(t);
  const y = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}. ` : '';
  return `${y}${d.getMonth() + 1}. ${d.getDate()}. (${WEEKDAYS[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDate(iso) {
  const t = parseTime(iso);
  if (t == null) return '-';
  const d = new Date(t);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
}
function fmtTime(iso) {
  const t = parseTime(iso);
  if (t == null) return '-';
  const d = new Date(t);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function isToday(iso) {
  const t = parseTime(iso);
  if (t == null) return false;
  return new Date(t).toDateString() === new Date().toDateString();
}
function agoText(iso) {
  const t = parseTime(iso);
  if (t == null) return '접속 기록 없음';
  const s = Math.max(0, Math.round((serverNow() - t) / 1000));
  if (s < 5) return '방금 전';
  if (s < 60) return `${s}초 전`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const hr = Math.floor(m / 60);
  if (hr < 24) return `${hr}시간 전`;
  return `${Math.floor(hr / 24)}일 전`;
}
function fmtUptime(sec) {
  if (sec == null || Number.isNaN(Number(sec))) return '-';
  const d = Math.floor(sec / 86400), hr = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  if (d) return `${d}일 ${hr}시간`;
  if (hr) return `${hr}시간 ${m}분`;
  return `${m}분`;
}
function fmtBytes(n) {
  if (!n && n !== 0) return '-';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)}GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)}MB`;
  if (n >= 1024) return `${Math.round(n / 1024)}KB`;
  return `${n}B`;
}
const fmtWon = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;
const isOnline = (k) => { const t = parseTime(k.lastSeen); return t != null && serverNow() - t <= 90_000; };

function isoToDateInput(iso) {
  const t = parseTime(iso);
  if (t == null) return '';
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function toIsoLocal(d) {
  const off = -d.getTimezoneOffset();
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off >= 0 ? '+' : '-'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
function dateInputToIso(v, endOfDay) {
  if (!v) return null;
  const [y, m, d] = v.split('-').map(Number);
  return toIsoLocal(endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d, 0, 0, 0));
}
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
function merge(target, src) {
  for (const [k, v] of Object.entries(src || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') merge(target[k], v);
    else target[k] = v;
  }
  return target;
}
function getPath(o, path) { return path.split('.').reduce((x, p) => (x == null ? x : x[p]), o); }
function setPath(o, path, v) {
  const parts = path.split('.');
  let cur = o;
  for (const p of parts.slice(0, -1)) cur = cur[p] && typeof cur[p] === 'object' ? cur[p] : (cur[p] = {});
  cur[parts.at(-1)] = v;
}
function upsert(list, item, { front = false, key = 'id' } = {}) {
  const i = list.findIndex((x) => x[key] === item[key]);
  if (i >= 0) list[i] = { ...list[i], ...item };
  else if (front) list.unshift(item);
  else list.push(item);
}

/* ---------- 서버 API ---------- */
class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}
function noteServerClock(res) {
  const t = parseTime(res.headers.get('Date'));
  if (t == null) return;
  const diff = t - Date.now();
  clockOffset = Math.abs(diff) > 2000 ? diff : 0; // Date 헤더는 초 단위라 작은 차이는 무시
}
async function api(method, path, body, { quiet = false } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('관리 서버에 연결하지 못했어요. 서버가 켜져 있는지, 네트워크가 연결됐는지 확인해 주세요.', 0);
  }
  noteServerClock(res);
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { /* JSON이 아님 */ } }
  if (res.ok) return data;
  if (!quiet && res.status === 401) sessionLost();
  if (!quiet && res.status === 403 && data?.mustChangePassword) renderPasswordChange();
  throw new ApiError(data?.error || `요청을 처리하지 못했어요. (${res.status})`, res.status, data);
}
/** 올리는 정도를 보여 주려고 XHR 사용 */
function upload(path, formData, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', path);
    xhr.upload.addEventListener('progress', (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total); });
    xhr.addEventListener('load', () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* 무시 */ }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      if (xhr.status === 401) sessionLost();
      reject(new ApiError(data?.error || (xhr.status === 413 ? '파일이 너무 커요.' : `올리지 못했어요. (${xhr.status})`), xhr.status, data));
    });
    xhr.addEventListener('error', () => reject(new ApiError('올리는 중에 연결이 끊겼어요. 파일 크기와 네트워크를 확인해 주세요.', 0)));
    xhr.send(formData);
  });
}

/* ---------- 상태 ---------- */
const state = {
  kiosks: [],
  calls: [],
  serverInfo: null,
};
const maxUploadMB = () => state.serverInfo?.maxUploadMB || 300;
const isLocalHost = () => ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
/** 키오스크에 넣을 서버 주소: 현재 접속 주소 */
const kioskServerAddress = () => location.origin;

/* ---------- 작은 부품 ---------- */
function pill(text, tone = 'neutral', dot = true) {
  return h('span', { class: `pill pill-${tone}` }, dot ? h('span', { class: 'pill-dot', 'aria-hidden': 'true' }) : null, text);
}
function btn(label, { kind = 'secondary', size = '', icon: ic, onClick, type = 'button', fk, attrs } = {}) {
  return h('button', { class: `btn btn-${kind}${size ? ` btn-${size}` : ''}`, type, onclick: onClick, 'data-fk': fk, ...attrs },
    ic ? icon(ic) : null, h('span', null, label));
}
function iconBtn(ic, label, onClick, { fk, disabled } = {}) {
  return h('button', { class: 'icon-btn', type: 'button', 'aria-label': label, title: label, onclick: onClick, 'data-fk': fk, disabled }, icon(ic));
}
function callout(tone, content, ic) {
  const cls = tone && tone !== 'info' ? ` callout-${tone}` : '';
  return h('div', { class: `callout${cls}` }, icon(ic || (tone === 'warn' || tone === 'danger' ? 'alert' : 'info')), h('div', null, content));
}
function pageHead(title, desc, ...actions) {
  return h('header', { class: 'page-head' },
    h('div', null, h('h1', null, title), desc ? h('p', null, desc) : null),
    actions.length ? h('div', { class: 'page-actions' }, actions) : null);
}
function section(title, desc, ...kids) {
  const id = nextId('sec');
  return h('section', { class: 'section', 'aria-labelledby': id },
    h('div', { class: 'section-head' }, h('h2', { id }, title), desc ? h('p', null, desc) : null), kids);
}
function emptyState(ic, title, text, action) {
  return h('div', { class: 'empty' }, h('div', { class: 'empty-ico' }, icon(ic)), h('h3', null, title), text ? h('p', null, text) : null, action || null);
}
function pageError(err, retry) {
  return h('div', { class: 'card page-error', role: 'alert' },
    h('div', { class: 'empty-ico' }, icon('alert')), h('h3', null, '불러오지 못했어요'), h('p', { class: 'muted' }, err.message),
    btn('다시 시도', { icon: 'reload', onClick: retry }));
}
function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  if (busy && !button.querySelector('[data-busy]')) button.prepend(h('span', { class: 'spinner', 'data-busy': '', 'aria-hidden': 'true' }));
  if (!busy) button.querySelector('[data-busy]')?.remove();
}
function replaceKeepFocus(oldEl, newEl) {
  const a = document.activeElement;
  const key = a && oldEl.contains(a) ? a.getAttribute('data-fk') : null;
  oldEl.replaceWith(newEl);
  if (key) newEl.querySelector(`[data-fk="${CSS.escape(key)}"]`)?.focus();
}
function focusKey(root, ...keys) {
  for (const k of keys) {
    const el = root.querySelector(`[data-fk="${CSS.escape(k)}"]`);
    if (el && !el.disabled) { el.focus(); return; }
  }
}

/* ---------- 폼 부품 ---------- */
function field(label, control, { hint, required, span } = {}) {
  if (!control.id) control.id = nextId();
  const hintEl = hint ? h('p', { class: 'hint', id: `${control.id}-hint` }, hint) : null;
  if (hintEl) control.setAttribute('aria-describedby', hintEl.id);
  return h('div', { class: `field${span ? ' span2' : ''}` },
    h('label', { for: control.id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
    control, hintEl);
}
const input = (attrs = {}) => h('input', { class: 'input', type: 'text', ...attrs });
const textarea = (value, attrs = {}) => h('textarea', { class: 'textarea', ...attrs, value });
function select(options, value, attrs = {}) {
  return h('select', { class: 'select', ...attrs, value: value ?? '' }, options.map(([v, label]) => h('option', { value: v }, label)));
}
function switchBox(label, checked, attrs = {}) {
  const el = h('input', { type: 'checkbox', role: 'switch', checked: !!checked, ...attrs });
  return { el: h('label', { class: 'switch' }, el, h('span', { class: 'switch-track', 'aria-hidden': 'true' }), h('span', null, label)), input: el };
}
function fieldset(legend, ...kids) {
  return h('fieldset', { class: 'fieldset' }, h('legend', null, legend), kids);
}
function radios(name, options, value) {
  return h('div', { class: 'choice-list', role: 'radiogroup' }, options.map(([v, label]) =>
    h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: v, checked: v === value }), h('span', null, label))));
}
/** 키오스크 고르기: 전체 / 고른 것만 */
function targetsPicker(selected, { legend = '대상 키오스크', allLabel = '전체 키오스크', someLabel = '고른 키오스크만' } = {}) {
  const name = nextId('tg');
  const all = h('input', { type: 'radio', name, value: 'all', checked: selected.length === 0 });
  const some = h('input', { type: 'radio', name, value: 'some', checked: selected.length > 0 });
  const ids = [...new Set([...state.kiosks.map((k) => k.kioskId), ...selected])];
  const boxes = ids.map((id) => {
    const k = state.kiosks.find((x) => x.kioskId === id);
    return { id, el: h('input', { type: 'checkbox', value: id, checked: selected.includes(id) }), name: k ? k.name || id : '(목록에 없음)' };
  });
  const grid = boxes.length
    ? h('div', { class: 'check-grid' }, boxes.map((b) => h('label', { class: 'choice' }, b.el, h('span', null, b.name, h('small', null, b.id)))))
    : h('p', { class: 'hint' }, '아직 연결된 키오스크가 없어요. 키오스크가 한 번 접속하면 고를 수 있어요.');
  const sync = () => { grid.hidden = !some.checked; };
  all.addEventListener('change', sync);
  some.addEventListener('change', sync);
  sync();
  const el = h('fieldset', { class: 'fieldset' }, h('legend', null, legend),
    h('div', { class: 'choice-list' }, h('label', { class: 'choice' }, all, h('span', null, allLabel)), h('label', { class: 'choice' }, some, h('span', null, someLabel))),
    h('div', { style: 'margin-top:8px' }, grid));
  return {
    el,
    value() {
      if (all.checked) return [];
      const v = boxes.filter((b) => b.el.checked).map((b) => b.id);
      if (!v.length) throw new Error('키오스크를 하나 이상 골라 주세요.');
      return v;
    },
  };
}
function progressBar() {
  const fill = h('span');
  const el = h('div', { class: 'progress', role: 'progressbar', 'aria-label': '올리는 중', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', hidden: true }, fill);
  return {
    el,
    set(r) { el.hidden = false; const p = Math.round(r * 100); fill.style.width = `${p}%`; el.setAttribute('aria-valuenow', String(p)); },
    hide() { el.hidden = true; },
  };
}
function dropZone(inputEl, title, sub) {
  const zone = h('label', { class: 'drop' }, inputEl, icon('upload'), h('strong', null, title), h('span', { 'data-sub': '' }, sub));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    if (e.dataTransfer?.files?.length) {
      inputEl.files = e.dataTransfer.files;
      inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });
  return zone;
}

/* ---------- 알림(토스트) ---------- */
const TOAST_ICON = { success: 'check', error: 'alert', warn: 'bell', info: 'info' };
function toast(message, tone = 'success', action) {
  const box = $('#toasts');
  if (!box) return;
  const el = h('div', { class: `toast toast-${tone}`, role: tone === 'error' ? 'alert' : null },
    icon(TOAST_ICON[tone] || 'info'), h('span', null, message),
    action ? h('a', { href: action.href, onclick: () => el.remove() }, action.label) : null,
    h('button', { class: 'toast-x', type: 'button', 'aria-label': '알림 닫기', onclick: () => el.remove() }, icon('x')));
  box.append(el);
  // 대화 상자가 열려 있어도 위에 보이도록 다시 띄움
  if (typeof box.showPopover === 'function') {
    try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch { /* 무시 */ }
  }
  const ms = tone === 'error' ? 7000 : tone === 'warn' ? 10000 : 4000;
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
}

/* ---------- 대화 상자 ---------- */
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
/** 지우기 같은 되돌릴 수 없는 일 전에 묻기 (브라우저 confirm 대신) */
function confirmDialog({ title, message, confirmText = '확인', tone = 'danger' }) {
  return new Promise((resolve) => {
    // 버튼을 누르면 바로 답함 (close 이벤트는 화면을 그릴 때 늦게 올 수 있음). Esc·닫기 단추는 close 이벤트로 '아니요'.
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const cancel = h('button', { class: 'btn btn-secondary', type: 'button', autofocus: true }, '취소');
    const yes = h('button', { class: `btn btn-${tone}`, type: 'button' }, confirmText);
    const dlg = openDialog({ title, content: h('p', { class: 'confirm-msg' }, message), footer: [cancel, yes], size: 'dlg-sm', onClose: () => finish(false) });
    cancel.addEventListener('click', () => { finish(false); dlg.close(); });
    yes.addEventListener('click', () => { finish(true); dlg.close(); });
  });
}
function formDialog({ title, desc, body, submitText = '저장', size = '', onSubmit, onClose, footNote }) {
  const formId = nextId('form');
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const form = h('form', { id: formId, class: 'form' }, body, err);
  const submit = h('button', { class: 'btn btn-primary', type: 'submit', form: formId }, submitText);
  const cancel = h('button', { class: 'btn btn-secondary', type: 'button' }, '취소');
  const dlg = openDialog({ title, desc, content: form, footer: [footNote ? h('span', { class: 'grow' }, footNote) : null, cancel, submit], size, onClose });
  cancel.addEventListener('click', () => dlg.close());
  const setError = (m) => { err.textContent = m || ''; err.hidden = !m; if (m) err.scrollIntoView({ block: 'nearest' }); };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    setError('');
    setBusy(submit, true);
    cancel.disabled = true;
    try {
      const keepOpen = await onSubmit({ form, dlg, setError });
      if (keepOpen !== true) dlg.close();
    } catch (ex) {
      setError(ex.message || '저장하지 못했어요.');
    } finally {
      if (dlg.open) { setBusy(submit, false); cancel.disabled = false; }
    }
  });
  return { dlg, form };
}

/* ---------- 소리 · 브라우저 알림 ---------- */
let audioCtx = null;
function unlockAudio() {
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  } catch { /* 소리를 못 내도 다른 기능은 동작 */ }
}
// 브라우저는 사용자가 한 번 누른 뒤에만 소리를 허용함
window.addEventListener('pointerdown', unlockAudio, { capture: true, passive: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

function beep() {
  if (!audioCtx || audioCtx.state !== 'running') return false;
  const t0 = audioCtx.currentTime + 0.02;
  [[988, 0], [784, 0.2], [988, 0.4]].forEach(([freq, dt]) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + dt);
    gain.gain.exponentialRampToValueAtTime(0.28, t0 + dt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.17);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0 + dt);
    osc.stop(t0 + dt + 0.19);
  });
  return true;
}
const notifySupported = () => 'Notification' in window && window.isSecureContext;
function showSystemNotification(c) {
  if (!notifySupported() || Notification.permission !== 'granted') return;
  try {
    const n = new Notification(`직원 호출 · ${c.kioskName || c.kioskId}`, {
      body: [c.location, c.service ? menuLabel(c.service) : null, c.message].filter(Boolean).join(' · '),
      tag: c.id,
      requireInteraction: true,
    });
    n.onclick = () => { window.focus(); location.hash = '#/staff-calls'; n.close(); };
  } catch { /* 무시 */ }
}

/* ==========================================================================
   로그인 · 비밀번호 변경
   ========================================================================== */
const logoImg = (cls) => h('img', { class: cls, src: 'mapo-logo.png', alt: '시립마포청소년센터' });

function authFrame(...cardKids) {
  return h('div', { class: 'auth' }, h('div', null,
    h('div', { class: 'card auth-card' }, logoImg('auth-logo'), cardKids),
    h('p', { class: 'auth-foot' }, '시립마포청소년센터 키오스크 관리 · 센터 안 네트워크에서 써요')));
}

function renderLogin(message) {
  stopApp();
  const pw = input({ type: 'password', name: 'password', autocomplete: 'current-password', required: true });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: !message }, message || '');
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, '로그인');
  const form = h('form', { class: 'form' }, field('관리 비밀번호', pw), err, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    setBusy(submit, true);
    try {
      const r = await api('POST', '/api/auth/login', { password: pw.value }, { quiet: true });
      if (r?.mustChangePassword) renderPasswordChange({ current: pw.value });
      else startApp();
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
      setBusy(submit, false);
      pw.select();
    }
  });
  $('#app').replaceChildren(authFrame(h('h1', null, '키오스크 운영자 콘솔'), h('p', null, '관리 비밀번호를 입력해 주세요.'), form));
  document.title = '로그인 · 키오스크 관리';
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
    field('새 비밀번호 확인', again, { required: true }),
    err, submit);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (next.value !== again.value) { err.textContent = '새 비밀번호 두 칸이 서로 달라요.'; err.hidden = false; again.focus(); return; }
    setBusy(submit, true);
    try {
      await api('POST', '/api/auth/password', { current: current ?? cur.value, next: next.value }, { quiet: true });
      await startApp();
      toast('비밀번호를 바꿨어요. 다음부터 새 비밀번호로 로그인해요.');
    } catch (ex) {
      if (ex.status === 401) return renderLogin('로그인이 풀렸어요. 처음 비밀번호로 다시 로그인해 주세요.');
      err.textContent = ex.message;
      err.hidden = false;
      setBusy(submit, false);
    }
  });
  $('#app').replaceChildren(authFrame(
    h('h1', null, '비밀번호를 바꿔 주세요'),
    h('p', null, '처음 비밀번호로 로그인했어요. 안전을 위해 새 비밀번호를 정해야 다음으로 넘어갈 수 있어요.'),
    form,
    h('p', { class: 'auth-alt' }, h('button', { class: 'btn btn-ghost btn-sm', type: 'button', onclick: logout }, '로그아웃'))));
  document.title = '비밀번호 변경 · 키오스크 관리';
  (cur || next).focus();
}

let lostShown = false;
function sessionLost() {
  if (lostShown) return;
  lostShown = true;
  renderLogin('로그인이 풀렸어요. 다시 로그인해 주세요.');
}

async function logout() {
  try { await api('POST', '/api/auth/logout', undefined, { quiet: true }); } catch { /* 이미 로그아웃 */ }
  renderLogin();
}

/* ==========================================================================
   틀 · 화면 이동
   ========================================================================== */
const ROUTES = {
  kiosks: { title: '키오스크', icon: 'kiosk', render: pageKiosks },
  ads: { title: '광고', icon: 'ads', render: pageAds },
  map: { title: '배치도 관리', icon: 'kiosk', render: pageWayfinding },
  spaces: { title: '공간 운영', icon: 'clock', render: pageSpaces },
  photos: { title: '공간 사진', icon: 'camera', render: pageRoomPhotos },
  updates: { title: '온라인 업데이트', icon: 'update', render: pageUpdates },
  payments: { title: '결제 현황', icon: 'pay', render: pagePayments },
  refunds: { title: '환불 신청', icon: 'refund', render: pageRefunds },
  guestbook: { title: '콤마 방명록', icon: 'book', render: pageGuestbook },
  'staff-calls': { title: '직원 호출', icon: 'bell', render: pageCalls },
  settings: { title: '설정', icon: 'settings', render: pageSettings },
};
let page = null;

function renderShell() {
  const nav = h('nav', { class: 'nav', 'aria-label': '메뉴' }, Object.entries(ROUTES).map(([key, r]) =>
    h('a', { href: `#/${key}`, 'data-route': key }, icon(r.icon), h('span', null, r.title),
      key === 'staff-calls' ? h('span', { class: 'nav-badge', id: 'nav-badge', hidden: true }) : null)));
  const sidebar = h('aside', { class: 'sidebar', id: 'sidebar' },
    h('a', { class: 'brand', href: '#/kiosks', 'aria-label': '시립마포청소년센터 키오스크 관리 — 처음으로' }, logoImg('brand-logo'), h('span', { class: 'brand-sub' }, '키오스크 운영자 콘솔')),
    nav,
    h('div', { class: 'sidebar-foot' },
      h('div', { class: 'live', id: 'live', 'data-state': 'connecting' }, h('span', { class: 'live-dot', 'aria-hidden': 'true' }), h('span', { id: 'live-text' }, '실시간 연결 중…')),
      btn('로그아웃', { kind: 'ghost', icon: 'logout', onClick: logout })));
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
  const topbar = h('header', { class: 'topbar' }, menuBtn, logoImg('brand-logo'),
    h('a', { class: 'icon-btn plain topbar-bell', href: '#/staff-calls', 'aria-label': '직원 호출' }, icon('bell'), h('span', { class: 'count-badge', id: 'top-badge', hidden: true })));
  const shell = h('div', { class: 'shell', id: 'shell' },
    sidebar,
    h('div', { class: 'scrim', onclick: () => toggleNav(false) }),
    h('div', { class: 'content' }, topbar, h('main', { id: 'main', tabindex: '-1' })));
  $('#app').replaceChildren(shell);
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

function updateTitle() {
  const n = state.calls.filter((c) => !c.ackAt).length;
  const name = page ? ROUTES[page.name]?.title : '';
  document.title = `${n ? `(${n}) ` : ''}${name ? `${name} · ` : ''}키오스크 관리`;
}
function updateBadge() {
  const n = state.calls.filter((c) => !c.ackAt).length;
  for (const id of ['nav-badge', 'top-badge']) {
    const b = document.getElementById(id);
    if (!b) continue;
    b.hidden = n === 0;
    b.replaceChildren(h('span', { class: 'sr' }, '확인 전 '), n > 99 ? '99+' : String(n), h('span', { class: 'sr' }, '건'));
  }
  updateTitle();
}

function stopPage() {
  if (!page) return;
  for (const fn of page.cleanup) { try { fn(); } catch { /* 무시 */ } }
  page = null;
}
function route() {
  const main = $('#main');
  if (!main) return;
  const key = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0];
  const name = ROUTES[key] ? key : 'kiosks';
  stopPage();
  const ctx = { name, cleanup: [], onEvent: null, refresh: null, alive: () => page === ctx };
  page = ctx;
  for (const a of $$('.nav a')) {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  toggleNav(false);
  updateTitle();
  main.replaceChildren(h('div', { class: 'loading', role: 'status' }, h('span', { class: 'spinner', 'aria-hidden': 'true' }), '불러오는 중이에요…'));
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  Promise.resolve()
    .then(() => ROUTES[name].render(main, ctx))
    .catch((err) => {
      if (!ctx.alive() || err.status === 401 || err.data?.mustChangePassword) return;
      main.replaceChildren(h('div', { class: 'page' }, pageError(err, route)));
    });
}

/* ---------- 실시간 이벤트 (SSE) ---------- */
const sse = { es: null, retry: null, wasDown: false };
function setLive(s) {
  const el = $('#live');
  if (!el) return;
  el.dataset.state = s;
  $('#live-text').textContent = s === 'on' ? '실시간 연결됨' : s === 'off' ? '연결이 끊겨 다시 잇는 중이에요' : '실시간 연결 중…';
}
function connectEvents() {
  closeEvents();
  const es = new EventSource('/api/events');
  sse.es = es;
  setLive('connecting');
  es.addEventListener('open', () => {
    setLive('on');
    if (sse.wasDown) { sse.wasDown = false; resync(); }
  });
  es.addEventListener('error', () => {
    if (sse.es !== es) return;
    setLive('off');
    sse.wasDown = true;
    if (es.readyState === EventSource.CLOSED) { sse.es = null; scheduleReconnect(); }
  });
  for (const type of ['staffCall', 'staffCallAck', 'kioskStatus', 'refund', 'guestbook', 'payment']) {
    es.addEventListener(type, (e) => {
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      onServerEvent(type, data);
    });
  }
}
function closeEvents() {
  clearTimeout(sse.retry);
  if (sse.es) { sse.es.close(); sse.es = null; }
}
function scheduleReconnect() {
  clearTimeout(sse.retry);
  sse.retry = setTimeout(async () => {
    try {
      const me = await api('GET', '/api/auth/me');
      if (me?.mustChangePassword) renderPasswordChange();
      else connectEvents();
    } catch (e) {
      if (e.status !== 401 && e.status !== 403) scheduleReconnect();
    }
  }, 5000);
}
/** 연결이 끊긴 동안 놓친 것 다시 받기 */
async function resync() {
  await loadCalls();
  try { await page?.refresh?.(); } catch { /* 다음 이벤트 때 다시 */ }
}
function onServerEvent(type, data) {
  if (type === 'staffCall') {
    const isNew = !state.calls.some((c) => c.id === data.id);
    upsert(state.calls, data, { front: true });
    updateBadge();
    if (isNew && !data.ackAt) alertStaffCall(data);
  } else if (type === 'staffCallAck') {
    const c = state.calls.find((x) => x.id === data.id);
    if (c) Object.assign(c, { ackBy: data.ackBy, ackAt: data.ackAt });
    updateBadge();
  } else if (type === 'kioskStatus') {
    upsert(state.kiosks, data, { key: 'kioskId' });
  } else if (type === 'refund') {
    if (data.updatedAt === data.receivedAt) {
      toast(`새 환불 신청이 들어왔어요 · ${data.kioskName || data.kioskId} · ${fmtWon(data.amount)}`, 'info',
        page?.name === 'refunds' ? null : { href: '#/refunds', label: '보기' });
    }
  }
  page?.onEvent?.(type, data);
}
function alertStaffCall(c) {
  beep();
  showSystemNotification(c);
  const where = `${c.kioskName || c.kioskId}${c.location ? ` (${c.location})` : ''}`;
  toast(`직원 호출 · ${where}${c.service ? ` · ${menuLabel(c.service)}` : ''}`, 'warn',
    page?.name === 'staff-calls' ? null : { href: '#/staff-calls', label: '보기' });
}
async function loadCalls() {
  try {
    state.calls = await api('GET', '/api/staff-calls');
    updateBadge();
  } catch { /* 배지는 다음에 */ }
}
async function loadServerInfo() {
  try { state.serverInfo = await api('GET', '/api/server-info'); } catch { /* 기본값 사용 */ }
}

function stopApp() {
  closeEvents();
  stopPage();
  for (const d of $$('dialog[open]')) d.close();
}
let hashBound = false;
async function startApp() {
  lostShown = false;
  renderShell();
  if (!hashBound) { window.addEventListener('hashchange', route); hashBound = true; }
  if (!location.hash || location.hash === '#') history.replaceState(null, '', '#/kiosks');
  connectEvents();
  loadServerInfo();
  await loadCalls();
  route();
}

/* ==========================================================================
   키오스크
   ========================================================================== */
const DEFAULT_SETTINGS = {
  revision: 0,
  kiosk: { id: '', name: '', location: '' },
  server: { url: '', deviceKey: '' },
  screen: { idleSeconds: 90, resultSeconds: 15, adminPin: '' },
  printer: { enabled: true, paperCheck: true, connection: 'driver', name: '', port: 'COM1', baud: 115200, feedLines: 4, paperWidth: 80, footer: '시립마포청소년센터', logo: true, business: { name: '시립마포청소년센터', number: '105-82-16725', ceo: '하중래', address: '서울 마포구 월드컵로 212 (성산동 370)', tel: '02-3153-5900' } },
  menus: { retake: true, refund: true, mcard: true, parking: true, comma: true, facility: true },
  member: { mode: 'off', apiUrl: '', apiKey: '', platform: { url: 'http://platform.youth.seoul.kr', basePath: '/be.asp/ty.youth', centerId: '116', apiKey: '', userId: 'KIOSK', ip: '', write: false, autoCancel: false, cancelUrl: '', cancelKey: '', postJson: false, tokenMinutes: 30, limitRetake: false, retakeFrom: 1, retakeTo: 31, spaceComma: '90000000878', spaceRental: '90000000879', spaceGroup: '90000000880' } },
  groupDb: { mode: 'off', apiUrl: '', apiKey: '' },
  guardian: { enabled: true, underAge: 15 },
  comma: { maxAge: 24 }, // survey는 editableSettings에서 채움
  staffQr: { codes: [] },
  access: { reasons: ['교실 공사중', '대관중', '사용중지', '시설 점검', '행사 준비'], blocks: [] },
  memberCard: { mode: 'off', input: 'keyboard', port: 'COM2', baud: 9600 },
  card: {
    mode: 'off', agentUrl: 'http://127.0.0.1:8090', van: 'KICC', vanOther: '', terminalId: '',
    readerPort: 'COM5', readerBaud: 9600, vatPolicy: 'server', signatureMode: 'screen',
    cultureSplit: false, cultureTerminalId: '', clearCultureTerminalId: false, cultureTerminalRegistered: false,
    localCard: false, localTerminalId: '', clearLocalTerminalId: false, localTerminalRegistered: false,
    seoulPay: {enabled:false, merchant:'', dealType:'', port:8091, paired:false},
    zeroPayReader: 'agent', zeroPay: {enabled:false, merchant:'', dealType:'', port:8092, paired:false}
  },
  // 예전 목적별 freeMinutes는 기본값에 넣지 않음 (있으면 그대로 두고 화면에만 안 보임)
  parking: { mode: 'off', apiUrl: '', apiKey: '', memberMinutes: 120, showImage: true, feeText: '무료 시간이 지나면 10분마다 500원이 붙어요.' },
  staffCall: { enabled: true, url: '', message: '키오스크에서 직원을 호출했어요' },
};
/** card.van 코드와 화면 이름 (CONTRACT.md 2장) */
const VANS = [
  ['KICC', '한국정보통신(KICC)'], ['NICE', 'NICE정보통신'], ['KIS', 'KIS정보통신'], ['KSNET', 'KSNET'],
  ['SMARTRO', '스마트로'], ['KOCES', '코세스(KOCES)'], ['JTNET', 'JTNet'], ['DAOU', '다우데이타'], ['ETC', '기타'],
];
/** 꺼 둔 메뉴 이름들 (키가 없으면 켜진 것) */
const offMenus = (settings) => MENUS.filter(([id]) => settings?.menus?.[id] === false).map(([, label]) => label);

/* ---------- 콤마 설문 ---------- */
const SURVEY_TYPES = [['single', '하나 고르기'], ['multi', '여러 개 고르기'], ['text', '직접 쓰기']];
const SURVEY_MAX_Q = 10;
const SURVEY_MAX_OPTIONS = 12;
/** 구글 폼 시절 설문 (설정에 설문이 없을 때) */
const DEFAULT_SURVEY = [
  { id: 'want', title: '콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?', type: 'multi', options: ['혼자쉬기', '친구랑 수다', '보드게임', '오락기기', '음악듣기', '공부/자기계발'], etc: true, optional: true },
  { id: 'wish', title: '콤마에 있었으면 하는 시설이나 물품은?', type: 'single', options: ['빈백/소파', '조용한 자리', '보드게임 더', '감성조명'], etc: true, optional: true },
  { id: 'day', title: '콤마DAY에서 뭐 하고 싶나요?', type: 'single', options: ['만들기', '힐링/쉬기', '게임/대회', '친구랑 활동'], etc: true, optional: true },
  { id: 'rental', title: '오늘 빌릴 보드게임이 있나요?', type: 'text', options: [], etc: false, optional: true },
];
DEFAULT_SETTINGS.comma.survey = clone(DEFAULT_SURVEY);
/** 키오스크의 지금 설문 (설정에 없으면 기본 설문) */
function surveyOf(kioskId) {
  const s = state.kiosks.find((k) => k.kioskId === kioskId)?.settings?.comma?.survey;
  return Array.isArray(s) ? s : DEFAULT_SURVEY;
}

/** 편집할 수 있게 다듬은 설정: 기본값 채우기 + 이름·위치 + 예전 자유 입력 VAN사 값 맞추기 */
function editableSettings(k) {
  const base = merge(clone(DEFAULT_SETTINGS), clone(k.settings) || {});
  if (!Array.isArray(base.comma?.survey)) base.comma = { ...(base.comma || {}), survey: clone(DEFAULT_SURVEY) };
  if (!base.kiosk.name) base.kiosk.name = k.name || '';
  if (!base.kiosk.location) base.kiosk.location = k.location || '';
  // 예전 자유 입력 VAN사 값 → 정해진 목록 (목록에 없으면 기타 + 그 이름)
  if (!VANS.some(([code]) => code === base.card.van)) {
    const old = String(base.card.van || '').trim();
    const byName = VANS.find(([code, label]) => old && (code.toLowerCase() === old.toLowerCase() || label === old));
    if (byName) base.card.van = byName[0];
    else if (old) { base.card.vanOther = base.card.vanOther || old; base.card.van = 'ETC'; }
    else base.card.van = 'KICC';
  }
  base.kiosk.id = k.kioskId;
  base.server = { ...base.server, deviceKey: '' }; // 서버 연결 정보는 바꾸지 않음
  return base;
}

async function pageKiosks(main, ctx) {
  const stats = h('div', { class: 'stats' });
  const grid = h('div', { class: 'kgrid' });
  const body = h('div');
  const view = h('div', { class: 'page' },
    pageHead('키오스크', '센터에 설치된 키오스크 상태를 실시간으로 보여 줘요.', btn('새로고침', { icon: 'reload', onClick: () => load(true).catch((e) => toast(e.message, 'error')) })),
    body);

  async function load(manual) {
    const list = await api('GET', '/api/kiosks');
    if (!ctx.alive()) return;
    state.kiosks = list;
    draw();
    if (manual) toast('목록을 새로 불러왔어요.', 'info');
  }
  function drawStats() {
    const total = state.kiosks.length;
    const on = state.kiosks.filter(isOnline).length;
    const err = state.kiosks.filter((k) => Object.values(k.devices || {}).some(v => ['error', 'paperLow', 'paperEmpty'].includes(v))).length;
    stats.replaceChildren(
      h('div', { class: 'card stat' }, h('b', null, total), h('span', null, '전체 키오스크')),
      h('div', { class: 'card stat' }, h('b', null, on), h('span', null, '온라인')),
      h('div', { class: `card stat${total - on ? ' is-warn' : ''}` }, h('b', null, total - on), h('span', null, '오프라인')),
      h('div', { class: `card stat${err ? ' is-danger' : ''}` }, h('b', null, err), h('span', null, '장치 확인 필요')));
  }
  function draw() {
    if (!state.kiosks.length) {
      const origin = kioskServerAddress();
      body.replaceChildren(emptyState('kiosk', '아직 연결된 키오스크가 없어요',
        `키오스크 앱 설정에 서버 주소(${origin})와 DeviceKey를 넣으면 30초 안에 여기에 나타나요.`,
        btn('설정에서 서버 주소 보기', { icon: 'server', onClick: () => { location.hash = '#/settings'; } })));
      return;
    }
    drawStats();
    grid.replaceChildren(...state.kiosks.map(kioskCard));
    if (!body.contains(grid)) body.replaceChildren(stats, grid);
  }
  function tick() {
    for (const k of state.kiosks) {
      const card = grid.querySelector(`[data-id="${CSS.escape(k.kioskId)}"]`);
      if (!card) continue;
      if (String(isOnline(k)) !== card.dataset.online) replaceKeepFocus(card, kioskCard(k));
      else card.querySelector('[data-ago]').textContent = `${agoText(k.lastSeen)} 접속`;
    }
    if (state.kiosks.length) drawStats();
  }

  ctx.refresh = () => load(false);
  ctx.onEvent = (type, data) => {
    if (type !== 'kioskStatus' && type !== 'kioskRemoved') return;
    const k = state.kiosks.find((x) => x.kioskId === data.kioskId);
    const card = grid.querySelector(`[data-id="${CSS.escape(data.kioskId)}"]`);
    if (k && card && body.contains(grid)) { replaceKeepFocus(card, kioskCard(k)); drawStats(); }
    else draw();
  };
  const timer = setInterval(tick, 5000);
  ctx.cleanup.push(() => clearInterval(timer));

  await load(false);
  if (!ctx.alive()) return;
  main.replaceChildren(view);
}

function signatureReport(k) {
  const card = k.settings?.card;
  const mode = card?.signatureMode ?? (card?.zeroPay?.enabled && card.zeroPayReader === 'pad' ? 'pad' : 'screen');
  const want = mode === 'pad' ? '서명패드' : '화면 서명';
  const state = k.devices?.signature;
  const label = new Map([
    ['screen','화면 서명 설정 확인'], ['pad','서명패드 설정 확인'], ['pending','적용 대기'],
    ['setup','NICE 환경설정 확인'], ['conflict','제로페이 스캐너 확인'], ['access','설정 폴더 권한 확인'],
    ['noPort','패드 포트 확인'], ['size','해상도·배율 확인'], ['layout','서명창 설정 확인'],
    ['missing','NICE 설치 확인'], ['check','기기 점검 필요'], ['off','기기 설정 꺼짐']
  ]).get(state) || '기기 응답 대기';
  return mode === state && !k.settingsPending ? label : want + ' 요청 · ' + label;
}

function kioskCard(k) {
  const online = isOnline(k);
  const dev = k.devices || {};
  const fk = (a) => `${k.kioskId}:${a}`;
  const screen = SCREEN_LABEL[k.screen] || k.screen || '-';
  return h('article', { class: `card kcard${online ? '' : ' is-offline'}`, 'data-id': k.kioskId, 'data-online': String(online), 'aria-label': `${k.name || k.kioskId} 키오스크` },
    h('div', { class: 'kcard-head' },
      h('div', { class: 'kcard-title' }, h('h2', null, k.name || k.kioskId), h('p', null, `${k.location || '위치 미입력'} · ${k.kioskId}`)),
      h('div', { class: 'kcard-status' },
        pill(online ? '온라인' : '오프라인', online ? 'success' : 'neutral'),
        h('span', { class: 'kcard-seen', 'data-ago': '' }, `${agoText(k.lastSeen)} 접속`))),
    h('dl', { class: 'kv' },
      h('dt', null, '현재 화면'), h('dd', null, online ? screen : `${screen} (마지막 상태)`),
      h('dt', null, '앱 버전'), h('dd', { class: 'mono' }, k.appVersion || '-'),
      h('dt', null, '화면 버전'), h('dd', { class: 'mono' }, k.webVersion || '-'),
      ...(['niceDll','niceVcat'].includes(k.settings?.card?.mode)
        ? [h('dt', null, online ? '서명 설정' : '마지막 서명 설정'), h('dd', null, signatureReport(k))] : []),
      h('dt', null, '켜진 시간'), h('dd', null, online ? fmtUptime(k.uptimeSec) : '-')),
    h('div', { class: 'chips', role: 'list', 'aria-label': '장치 상태' }, DEVICES.map(([key, name]) => {
      const [label, tone] = DEVICE_STATE[dev[key]] || ['알 수 없음', 'off'];
      return h('span', { class: `chip chip-${tone}`, role: 'listitem' }, name, h('b', null, label));
    })),
    offMenus(k.settings).length ? h('p', { class: 'kcard-menus' }, h('span', null, '꺼진 메뉴: '), offMenus(k.settings).join(', ')) : null,
    k.settingsPending ? h('p', { class: 'kcard-note' }, icon('clock'), '바꾼 설정을 다음 접속 때 키오스크에 전달해요.') : null,
    h('div', { class: 'kcard-actions' },
      btn('설정 편집', { size: 'sm', icon: 'edit', fk: fk('settings'), onClick: () => editKioskSettings(k.kioskId) }),
      btn('화면 새로고침', { size: 'sm', icon: 'reload', fk: fk('reload'), onClick: () => sendCommand(k.kioskId, 'reload') }),
      btn('앱 재시작', { size: 'sm', icon: 'power', fk: fk('restart'), onClick: () => sendCommand(k.kioskId, 'restart') }),
      btn('광고 바로 받기', { size: 'sm', icon: 'sync', fk: fk('sync'), onClick: () => sendCommand(k.kioskId, 'syncAds') }),
      h('span', { class: 'spacer' }),
      btn('목록에서 삭제', { size: 'sm', kind: 'danger-ghost', icon: 'trash', fk: fk('delete'), onClick: () => deleteKiosk(k.kioskId) })));
}

async function sendCommand(id, type) {
  const k = state.kiosks.find((x) => x.kioskId === id);
  if (!k) return;
  if (type === 'restart') {
    const ok = await confirmDialog({
      title: '키오스크 앱을 다시 시작할까요?',
      message: `${k.name || id}의 앱을 껐다가 다시 켜요. 이용 중인 사람이 있으면 처음 화면으로 돌아가요.`,
      confirmText: '다시 시작',
      tone: 'primary',
    });
    if (!ok) return;
  }
  try {
    await api('POST', `/api/kiosks/${enc(id)}/commands`, { type });
    toast(`${COMMAND_LABEL[type]} 명령을 보냈어요. ${isOnline(k) ? '30초 안에 실행돼요.' : '키오스크가 다시 연결되면 실행돼요.'}`);
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function deleteKiosk(id) {
  const k = state.kiosks.find((x) => x.kioskId === id);
  if (!k) return;
  const ok = await confirmDialog({
    title: '목록에서 삭제할까요?',
    message: `${k.name || id}(${id})을(를) 목록에서 지워요. 서버에 저장한 이 키오스크의 설정과 보내지 않은 명령도 함께 지워져요. 키오스크가 다시 접속하면 목록에 다시 나타나요.`,
    confirmText: '삭제',
  });
  if (!ok) return;
  try {
    await api('DELETE', `/api/kiosks/${enc(id)}`);
    state.kiosks = state.kiosks.filter((x) => x.kioskId !== id);
    page?.onEvent?.('kioskRemoved', { kioskId: id });
    toast('목록에서 지웠어요.');
  } catch (e) {
    toast(e.message, 'error');
  }
}

/**
 * 콤마 설문 편집기: 문항 목록(제목·종류·보기·기타·건너뛰기·id), 순서 바꾸기, 삭제, 미리보기,
 * "다른 키오스크에도 같은 설문 적용". value()는 검사 후 설문 배열을 돌려주고, 틀리면 Error.
 */
function surveyEditor(initial, kioskId) {
  const TYPE_LABEL = Object.fromEntries(SURVEY_TYPES);
  let qs = (Array.isArray(initial) ? initial : []).map((q) => ({
    id: String(q.id || ''),
    title: String(q.title || ''),
    type: TYPE_LABEL[q.type] ? q.type : 'single',
    options: Array.isArray(q.options) ? q.options.map(String) : [],
    etc: !!q.etc,
    optional: !!q.optional,
  }));
  const listEl = h('ol', { class: 'sv-list' });
  const previewEl = h('ol', { class: 'sv-preview' });
  const countEl = h('span', { class: 'hint' });
  const addBtn = btn('문항 추가', { size: 'sm', icon: 'plus', onClick: () => {
    if (qs.length >= SURVEY_MAX_Q) return;
    qs.push({ id: '', title: '', type: 'single', options: [], etc: false, optional: true });
    renderList({ focusTitle: qs.length - 1 });
  } });
  const applyBtn = btn('다른 키오스크에도 같은 설문 적용', { size: 'sm', icon: 'copy', onClick: applyToOthers });

  function renderList({ focusTitle, focusKey: fk } = {}) {
    listEl.replaceChildren(...qs.map(qCard));
    if (!qs.length) listEl.replaceChildren(h('li', { class: 'sv-empty' }, '문항이 없어요. 콤마에 들어올 때 설문 없이 바로 넘어가요.'));
    addBtn.disabled = qs.length >= SURVEY_MAX_Q;
    countEl.textContent = `${qs.length} / ${SURVEY_MAX_Q}문항`;
    renderPreview();
    if (focusTitle != null) listEl.children[focusTitle]?.querySelector('[data-role="title"]')?.focus();
    if (fk) focusKey(listEl, ...[].concat(fk));
  }
  function qCard(q, i) {
    const n = i + 1;
    const title = input({ value: q.title, maxlength: 200, placeholder: '예: 오늘 콤마에서 뭐 하고 싶나요?', 'data-role': 'title' });
    title.addEventListener('input', () => { q.title = title.value; renderPreview(); });
    const type = select(SURVEY_TYPES, q.type);
    const idIn = input({ value: q.id, maxlength: 32, placeholder: `비우면 q${n}`, class: 'input mono', spellcheck: 'false', autocomplete: 'off' });
    idIn.addEventListener('input', () => { q.id = idIn.value.trim().toLowerCase(); });
    const opts = textarea(q.options.join('\n'), { rows: 4, placeholder: '한 줄에 보기 하나씩' });
    opts.addEventListener('input', () => { q.options = opts.value.split('\n').map((s) => s.trim()).filter(Boolean); renderPreview(); });
    const optsField = field(`보기 (한 줄에 하나, ${SURVEY_MAX_OPTIONS}개까지)`, opts, { span: true });
    const etc = switchBox("'기타' 보기 추가 (직접 쓰기)", q.etc);
    etc.input.addEventListener('change', () => { q.etc = etc.input.checked; renderPreview(); });
    const optional = switchBox('건너뛸 수 있음', q.optional);
    optional.input.addEventListener('change', () => { q.optional = optional.input.checked; renderPreview(); });
    const syncType = () => { const isText = q.type === 'text'; optsField.hidden = isText; etc.el.hidden = isText; };
    type.addEventListener('change', () => { q.type = type.value; syncType(); renderPreview(); });
    syncType();
    return h('li', { class: 'sv-q' },
      h('div', { class: 'sv-q-head' },
        h('b', null, `문항 ${n}`),
        h('div', { class: 'sv-q-ctrl' },
          iconBtn('up', `문항 ${n} 위로`, () => move(i, -1), { fk: `sv-up-${n}`, disabled: i === 0 }),
          iconBtn('down', `문항 ${n} 아래로`, () => move(i, 1), { fk: `sv-down-${n}`, disabled: i === qs.length - 1 }),
          iconBtn('trash', `문항 ${n} 삭제`, () => remove(i), { fk: `sv-del-${n}` }))),
      h('div', { class: 'grid2' },
        field('제목', title, { span: true }),
        field('종류', type),
        field('id', idIn, { hint: '영문 소문자·숫자·_. 답을 모을 때 쓰니 한 번 정하면 바꾸지 마세요.' }),
        optsField),
      h('div', { class: 'sv-switches' }, etc.el, optional.el));
  }
  function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= qs.length) return;
    [qs[i], qs[j]] = [qs[j], qs[i]];
    renderList({ focusKey: [dir < 0 ? `sv-up-${j + 1}` : `sv-down-${j + 1}`, dir < 0 ? `sv-down-${j + 1}` : `sv-up-${j + 1}`] });
  }
  async function remove(i) {
    const q = qs[i];
    const ok = await confirmDialog({
      title: '문항을 삭제할까요?',
      message: `${i + 1}번 문항 '${q.title || '(제목 없음)'}'을(를) 지워요. 저장하기 전에는 키오스크에 바뀌지 않아요. 이미 받은 답은 방명록에 그대로 남아요.`,
      confirmText: '삭제',
    });
    if (!ok) return;
    qs.splice(i, 1);
    renderList({ focusKey: 'sv-add' });
    addBtn.focus();
  }
  function renderPreview() {
    if (!qs.length) { previewEl.replaceChildren(h('li', { class: 'muted' }, '설문 없이 바로 넘어가요.')); return; }
    previewEl.replaceChildren(...qs.map((q) => h('li', null,
      h('p', { class: 'sv-p-title' }, q.title.trim() || h('span', { class: 'muted' }, '(제목 없음)')),
      h('p', { class: 'sv-p-meta' }, `${TYPE_LABEL[q.type]}${q.optional ? ' · 건너뛸 수 있음' : ' · 꼭 답해야 함'}`),
      q.type === 'text'
        ? h('div', { class: 'sv-p-text' }, '직접 쓰는 칸')
        : h('div', { class: 'sv-chips' },
          q.options.length ? q.options.map((o) => h('span', { class: 'sv-chip' }, o)) : h('span', { class: 'muted' }, '보기가 없어요'),
          q.etc ? h('span', { class: 'sv-chip sv-chip-etc' }, '기타 (직접 쓰기)') : null))));
  }
  /** 검사하고 설문 배열로. 비어 있는 id는 자리 번호로(q1, q2…) 채움 */
  function value() {
    if (qs.length > SURVEY_MAX_Q) throw new Error(`콤마 설문 문항은 ${SURVEY_MAX_Q}개까지 만들 수 있어요.`);
    const used = new Set(qs.map((q) => q.id).filter(Boolean));
    const seen = new Set();
    const out = qs.map((q, i) => {
      const n = i + 1;
      let id = q.id.trim().toLowerCase();
      if (!id) { let k = n; while (used.has(`q${k}`)) k++; id = `q${k}`; used.add(id); q.id = id; }
      if (!/^[a-z0-9_]{1,32}$/.test(id)) throw new Error(`콤마 설문 ${n}번 문항의 id는 영문 소문자·숫자·_ 로 써 주세요.`);
      if (seen.has(id)) throw new Error(`콤마 설문 ${n}번 문항의 id '${id}'가 다른 문항과 겹쳐요.`);
      seen.add(id);
      const title = q.title.trim();
      if (!title) throw new Error(`콤마 설문 ${n}번 문항의 제목을 입력해 주세요.`);
      const isText = q.type === 'text';
      const options = isText ? [] : q.options;
      if (!isText && options.length < 2) throw new Error(`콤마 설문 ${n}번 문항은 보기가 2개 이상 있어야 해요.`);
      if (options.length > SURVEY_MAX_OPTIONS) throw new Error(`콤마 설문 ${n}번 문항의 보기는 ${SURVEY_MAX_OPTIONS}개까지예요.`);
      if (options.some((o) => o.length > 100)) throw new Error(`콤마 설문 ${n}번 문항에 100자가 넘는 보기가 있어요.`);
      return { id, title, type: q.type, options, etc: isText ? false : q.etc, optional: q.optional };
    });
    return out;
  }
  async function applyToOthers() {
    let survey;
    try { survey = value(); renderList(); } catch (e) { toast(e.message, 'error'); return; }
    const others = state.kiosks.filter((x) => x.kioskId !== kioskId);
    if (!others.length) { toast('다른 키오스크가 없어요.', 'info'); return; }
    const names = others.map((o) => o.name || o.kioskId).join(', ');
    const ok = await confirmDialog({
      title: '다른 키오스크에도 같은 설문을 적용할까요?',
      message: `지금 편집 중인 설문(${survey.length}문항)으로 다른 키오스크 ${others.length}대(${names})의 설문을 바꿔요. 그 키오스크들은 다음 접속 때 바뀌어요. 이 키오스크는 아래 '저장'을 눌러야 저장돼요.`,
      confirmText: '적용',
      tone: 'primary',
    });
    if (!ok) return;
    setBusy(applyBtn, true);
    const failed = [];
    let done = 0;
    for (const o of others) {
      const full = editableSettings(o);
      full.comma = { ...(full.comma || {}), survey: clone(survey) };
      if (full.card.van !== 'ETC') full.card.vanOther = '';
      try {
        const saved = await api('PUT', `/api/kiosks/${enc(o.kioskId)}/settings`, full);
        upsert(state.kiosks, saved, { key: 'kioskId' });
        page?.onEvent?.('kioskStatus', saved);
        done++;
      } catch (e) {
        failed.push(`${o.name || o.kioskId}: ${e.message}`);
      }
    }
    setBusy(applyBtn, false);
    if (failed.length) toast(`${done}대에 적용했어요. ${failed.length}대는 못 했어요 — ${failed.join(' / ')}`, 'error');
    else toast(`다른 키오스크 ${done}대에 같은 설문을 적용했어요. 다음 접속 때 바뀌어요.`);
  }

  addBtn.setAttribute('data-fk', 'sv-add');
  renderList();
  const el = fieldset('콤마 설문',
    h('p', { class: 'hint' }, '콤마에 들어올 때 한 화면에 한 문항씩 물어봐요. 답은 방명록과 구글 시트에 문항 제목 열로 들어가요. 제목을 바꾸면 시트에 새 열이 생겨요.'),
    listEl,
    h('div', { class: 'sv-actions' }, addBtn, countEl, h('span', { class: 'spacer' }), applyBtn),
    h('div', { class: 'sv-preview-box' }, h('p', { class: 'label' }, '키오스크에서 이렇게 보여요'), previewEl));
  return { el, value };
}

/* ---------- 다른 키오스크에 설정 일부 똑같이 넣기 (설문·이용 제한·직원 QR) ---------- */
/** 받침에 맞춰 을/를 붙이기 (한글이 아니면 '을(를)') */
function withObj(word) {
  const c = word.charCodeAt(word.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return `${word}을(를)`;
  return `${word}${(c - 0xac00) % 28 ? '을' : '를'}`;
}

async function applyToOtherKiosks(kioskId, { what, detail, patch, button }) {
  const others = state.kiosks.filter((x) => x.kioskId !== kioskId);
  if (!others.length) { toast('다른 키오스크가 없어요.', 'info'); return; }
  const names = others.map((o) => o.name || o.kioskId).join(', ');
  const ok = await confirmDialog({
    title: `다른 키오스크에도 같은 ${withObj(what)} 적용할까요?`,
    message: `다른 키오스크 ${others.length}대(${names})의 ${withObj(what)} 지금 편집 중인 내용${detail ? `(${detail})` : ''}으로 바꿔요. 그 키오스크들은 다음 접속 때 바뀌어요. 이 키오스크는 아래 '저장'을 눌러야 저장돼요.`,
    confirmText: '적용',
    tone: 'primary',
  });
  if (!ok) return;
  setBusy(button, true);
  const failed = [];
  let done = 0;
  for (const o of others) {
    const full = editableSettings(o);
    patch(full);
    if (full.card.van !== 'ETC') full.card.vanOther = '';
    try {
      const saved = await api('PUT', `/api/kiosks/${enc(o.kioskId)}/settings`, full);
      upsert(state.kiosks, saved, { key: 'kioskId' });
      page?.onEvent?.('kioskStatus', saved);
      done++;
    } catch (e) {
      failed.push(`${o.name || o.kioskId}: ${e.message}`);
    }
  }
  setBusy(button, false);
  if (failed.length) toast(`${done}대에 적용했어요. ${failed.length}대는 못 했어요 — ${failed.join(' / ')}`, 'error');
  else toast(`다른 키오스크 ${done}대에 같은 ${withObj(what)} 적용했어요. 다음 접속 때 바뀌어요.`);
}

/* ---------- 콤마·활동실 이용 제한 ---------- */
/** 키오스크 현지 시각 yyyy-MM-ddTHH:mm */
const localMinute = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function fmtLocalMinute(s) {
  if (!s) return '';
  const [date, time] = s.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const yr = y !== new Date().getFullYear() ? `${y}. ` : '';
  return `${yr}${m}. ${d}. (${WEEKDAYS[new Date(y, m - 1, d).getDay()]}) ${time}`;
}
const blockEnded = (b, now = localMinute()) => !!b.to && b.to <= now;
const blockTarget = (b) => (b.target === 'room' ? `활동실 · ${b.roomName || b.roomId}` : '콤마 전체');
function blockRange(b) {
  const from = fmtLocalMinute(b.from);
  if (!b.to) return `${from}부터 다시 풀 때까지`;
  return b.to.slice(0, 10) === b.from.slice(0, 10) ? `${from} – ${b.to.slice(11)}` : `${from} – ${fmtLocalMinute(b.to)}`;
}
const newId = (prefix) => `${prefix}-${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0')}`;

function accessEditor(initial, kioskId) {
  let reasons = (Array.isArray(initial?.reasons) ? initial.reasons : DEFAULT_SETTINGS.access.reasons).map(String);
  let blocks = (Array.isArray(initial?.blocks) ? initial.blocks : []).map((b) => ({ ...b }));
  const reasonList = h('ul', { class: 'ac-reasons' });
  const reasonInput = input({ maxlength: 20, placeholder: '예: 프로그램 진행 중', 'aria-label': '새 사유' });
  const reasonAdd = btn('사유 추가', { size: 'sm', icon: 'plus', onClick: addReason });
  reasonInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addReason(); } });
  const reasonCount = h('span', { class: 'hint' });
  const blockList = h('div');
  const addBlockBtn = btn('제한 추가', { size: 'sm', icon: 'plus', onClick: () => editBlock(null) });
  const applyBtn = btn('다른 키오스크에도 같은 제한 적용', { size: 'sm', icon: 'copy', onClick: () => {
    let v;
    try { v = value(); } catch (e) { toast(e.message, 'error'); return; }
    applyToOtherKiosks(kioskId, { what: '이용 제한', detail: `사유 ${v.reasons.length}개 · 제한 ${v.blocks.length}개`, button: applyBtn, patch: (full) => { full.access = clone(v); } });
  } });

  function addReason() {
    const v = reasonInput.value.trim();
    if (!v) { reasonInput.focus(); return; }
    if (reasons.includes(v)) { toast('이미 있는 사유예요.', 'info'); return; }
    if (reasons.length >= 20) { toast('사유는 20개까지 만들 수 있어요.', 'error'); return; }
    reasons.push(v);
    reasonInput.value = '';
    renderReasons();
    reasonInput.focus();
  }
  function renderReasons() {
    reasonList.replaceChildren(...reasons.map((r, i) => {
      const inp = input({ value: r, maxlength: 20, 'aria-label': `사유 ${i + 1}` });
      inp.addEventListener('input', () => { reasons[i] = inp.value; });
      return h('li', null, inp, iconBtn('trash', `사유 '${r}' 삭제`, async () => {
        const ok = await confirmDialog({ title: '사유를 삭제할까요?', message: `'${reasons[i]}' 사유를 목록에서 지워요. 이미 이 사유로 막아 둔 제한은 그대로 남아요.`, confirmText: '삭제' });
        if (!ok) return;
        reasons.splice(i, 1);
        renderReasons();
        reasonInput.focus();
      }));
    }));
    if (!reasons.length) reasonList.replaceChildren(h('li', { class: 'muted' }, '사유가 없어요. 제한을 만들려면 사유를 하나 이상 넣어 주세요.'));
    reasonCount.textContent = `${reasons.length} / 20개`;
    reasonAdd.disabled = reasons.length >= 20;
  }
  function renderBlocks() {
    const now = localMinute();
    const visible = blocks.filter((b) => !blockEnded(b, now)).sort((a, b) => a.from.localeCompare(b.from));
    if (!visible.length) {
      blockList.replaceChildren(h('p', { class: 'ac-empty' }, '막아 둔 시간이 없어요. 콤마와 활동실을 모두 이용할 수 있어요.'));
      return;
    }
    blockList.replaceChildren(h('ul', { class: 'ac-blocks' }, visible.map((b) => {
      const active = b.from <= now;
      return h('li', null,
        h('div', { class: 'ac-b-main' },
          h('div', { class: 'ac-b-title' }, pill(active ? '막는 중' : '예정', active ? 'danger' : 'primary'), h('b', null, blockTarget(b))),
          h('p', null, blockRange(b)),
          h('p', { class: 'muted' }, `사유: ${b.reason || '-'} · 막은 사람: ${b.by || '-'}`)),
        h('div', { class: 'ac-b-ctrl' },
          btn('편집', { size: 'sm', icon: 'edit', onClick: () => editBlock(b) }),
          btn('풀기', { size: 'sm', kind: 'danger-ghost', icon: 'trash', onClick: async () => {
            const ok = await confirmDialog({ title: '이용 제한을 풀까요?', message: `${blockTarget(b)} · ${blockRange(b)} 제한을 풀어요. 아래 '저장'을 누르면 키오스크에 반영돼요.`, confirmText: '풀기' });
            if (!ok) return;
            blocks = blocks.filter((x) => x !== b);
            renderBlocks();
          } })));
    })));
  }
  /** 제한 추가·편집 (대상, 시작·끝, 기한 없음, 사유) */
  function editBlock(orig) {
    const reasonNow = reasons.map((r) => r.trim()).filter(Boolean);
    if (!reasonNow.length) { toast('먼저 사유를 하나 이상 넣어 주세요.', 'error'); reasonInput.focus(); return; }
    const b = orig ? { ...orig } : { target: 'comma', roomId: '', roomName: '', from: localMinute(), to: '', reason: reasonNow[0] };
    if (!orig) {
      const end = new Date(); end.setHours(end.getHours() + 2);
      b.to = localMinute(end);
    }
    const name = nextId('tgt');
    const targetRadios = radios(name, [['comma', '콤마 전체'], ['room', '활동실']], b.target);
    // 이 키오스크·다른 키오스크의 제한에서 본 활동실 목록
    const rooms = new Map();
    [...blocks, ...state.kiosks.flatMap((k) => k.settings?.access?.blocks || [])]
      .filter((x) => x.target === 'room' && x.roomId).forEach((x) => { if (!rooms.has(x.roomId)) rooms.set(x.roomId, x.roomName || ''); });
    const listId = nextId('rooms');
    const roomId = input({ value: b.roomId || '', maxlength: 64, list: listId, placeholder: '예: room-1', autocomplete: 'off', spellcheck: 'false' });
    const roomName = input({ value: b.roomName || '', maxlength: 40, placeholder: '예: 활동실 1' });
    roomId.addEventListener('change', () => { if (!roomName.value && rooms.get(roomId.value)) roomName.value = rooms.get(roomId.value); });
    const roomBox = h('div', { class: 'grid2' },
      field('활동실 id', roomId, { hint: rooms.size ? '전에 쓴 활동실을 고를 수 있어요.' : '키오스크 활동실 예약 화면의 활동실 id예요.' }),
      field('활동실 이름', roomName),
      h('datalist', { id: listId }, [...rooms].map(([id, nm]) => h('option', { value: id }, nm || id))));
    const fromDate = input({ type: 'date', value: b.from.slice(0, 10), required: true });
    const fromTime = input({ type: 'time', value: b.from.slice(11, 16), required: true, step: 60 });
    const toDate = input({ type: 'date', value: (b.to || '').slice(0, 10) });
    const toTime = input({ type: 'time', value: (b.to || '').slice(11, 16), step: 60 });
    const noEnd = switchBox('기한 없음 (다시 풀 때까지)', !b.to);
    const reasonOpts = reasonNow.includes(b.reason) || !b.reason ? reasonNow : [...reasonNow, b.reason];
    const reasonSel = select(reasonOpts.map((r) => [r, r]), b.reason || reasonNow[0]);
    const sync = () => {
      const isRoom = targetRadios.querySelector('input:checked')?.value === 'room';
      roomBox.hidden = !isRoom;
      roomId.required = isRoom;
      toDate.disabled = toTime.disabled = noEnd.input.checked;
      toDate.required = toTime.required = !noEnd.input.checked;
    };
    targetRadios.addEventListener('change', sync);
    noEnd.input.addEventListener('change', sync);
    sync();
    formDialog({
      title: orig ? '이용 제한 편집' : '이용 제한 추가',
      desc: '막아 둔 동안 콤마 입장을 받지 않거나, 활동실 그 시간 칸을 예약할 수 없게 해요. 시각은 키오스크 시각이에요.',
      submitText: orig ? '바꾸기' : '추가',
      body: [
        fieldset('대상', targetRadios, h('div', { style: 'margin-top:10px' }, roomBox)),
        fieldset('시간',
          h('div', { class: 'grid2' }, field('시작 날짜', fromDate), field('시작 시각', fromTime), field('끝 날짜', toDate), field('끝 시각', toTime)),
          h('div', { style: 'margin-top:10px' }, noEnd.el)),
        field('사유', reasonSel),
      ],
      onSubmit: async () => {
        const target = targetRadios.querySelector('input:checked')?.value || 'comma';
        const from = `${fromDate.value}T${fromTime.value.slice(0, 5)}`;
        const to = noEnd.input.checked ? '' : `${toDate.value}T${toTime.value.slice(0, 5)}`;
        if (target === 'room' && !roomId.value.trim()) throw new Error('활동실 id를 넣어 주세요.');
        if (to && to <= from) throw new Error('끝 시각이 시작 시각보다 늦어야 해요.');
        if (to && to <= localMinute()) throw new Error('끝 시각이 이미 지났어요.');
        const next = {
          id: orig?.id || newId('BLK'),
          target,
          roomId: target === 'room' ? roomId.value.trim() : '',
          roomName: target === 'room' ? (roomName.value.trim() || roomId.value.trim()) : '',
          from, to,
          reason: reasonSel.value,
          by: orig?.by || '관리 웹',
          createdAt: orig?.createdAt || toIsoLocal(new Date()),
        };
        blocks = orig ? blocks.map((x) => (x === orig ? next : x)) : [...blocks, next];
        renderBlocks();
      },
    });
  }
  /** 사유(빈 칸 빼고 겹친 것 하나로) + 끝나지 않은 제한 */
  function value() {
    const clean = [...new Set(reasons.map((r) => r.trim()).filter(Boolean))];
    if (clean.length > 20) throw new Error('이용 제한 사유는 20개까지 만들 수 있어요.');
    const long = clean.find((r) => r.length > 20);
    if (long) throw new Error(`이용 제한 사유 '${long}'이(가) 20자를 넘어요.`);
    const now = localMinute();
    return { reasons: clean, blocks: blocks.filter((b) => !blockEnded(b, now)).map((b) => ({ ...b })) };
  }

  renderReasons();
  renderBlocks();
  const el = fieldset('이용 제한 (콤마·활동실)',
    h('p', { class: 'hint' }, '막아 둔 동안 콤마 입장을 받지 않고(처음 화면 콤마 칸에 사유가 보여요), 활동실은 그 시간 칸을 사유와 함께 막아 예약할 수 없어요. 끝난 제한은 저장할 때 지워져요.'),
    h('p', { class: 'label', style: 'margin:12px 0 6px' }, '사유 목록'),
    reasonList,
    h('div', { class: 'ac-add' }, reasonInput, reasonAdd, reasonCount),
    h('p', { class: 'label', style: 'margin:16px 0 6px' }, '막아 둔 시간'),
    blockList,
    h('div', { class: 'sv-actions' }, addBlockBtn, h('span', { class: 'spacer' }), applyBtn));
  return { el, value };
}

/* ---------- 직원 QR ---------- */
/** 새 QR을 한 번만 보여 주는 인쇄용 화면 */
function showStaffQr(code, entry) {
  const qr = qrEncode(code, 'M');
  const art = h('div', { class: 'qr-art', html: qrSvg(qr, { label: `${entry.name} 직원 QR` }) });
  const savePng = btn('PNG로 저장', { icon: 'download', onClick: () => {
    const canvas = qrDrawCanvas(qr, document.createElement('canvas'), { scale: 12 });
    canvas.toBlob((blob) => {
      if (!blob) { toast('이미지를 만들지 못했어요.', 'error'); return; }
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: `직원QR-${entry.name}.png` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, 'image/png');
  } });
  const printBtn = btn('인쇄', { kind: 'primary', icon: 'send', onClick: () => window.print() });
  // 닫으면 화면에서 QR을 바로 지움 (닫기 단추는 바로, Esc·✕는 close 이벤트로)
  const cleanup = () => { document.body.classList.remove('print-qr'); art.replaceChildren(); };
  const closeBtn = btn('닫기', { onClick: () => { cleanup(); dlg.close(); } });
  document.body.classList.add('print-qr');
  const dlg = openDialog({
    title: '새 직원 QR',
    size: 'dlg-sm qr-dlg',
    content: h('div', { class: 'qr-sheet' },
      h('p', { class: 'qr-org' }, '시립마포청소년센터 키오스크 · 직원 QR'),
      art,
      h('p', { class: 'qr-name' }, entry.name),
      h('p', { class: 'qr-meta' }, `만든 날 ${fmtDateTime(entry.createdAt)}`),
      callout('warn', '이 QR은 다시 볼 수 없어요. 출력하거나 저장해 두세요.')),
    footer: [savePng, closeBtn, printBtn],
    onClose: cleanup,
  });
}

function staffQrEditor(initial, kioskId) {
  let codes = (Array.isArray(initial?.codes) ? initial.codes : []).map((c) => ({ ...c }));
  const listEl = h('div');
  const createBtn = btn('새 직원 QR 만들기', { size: 'sm', kind: 'primary', icon: 'plus', onClick: create });
  const applyBtn = btn('다른 키오스크에도 같은 직원 QR 적용', { size: 'sm', icon: 'copy', onClick: () => {
    const v = value();
    applyToOtherKiosks(kioskId, { what: '직원 QR 목록', detail: `${v.length}개`, button: applyBtn, patch: (full) => { full.staffQr = { codes: clone(v) }; } });
  } });

  function render() {
    if (!codes.length) {
      listEl.replaceChildren(h('p', { class: 'ac-empty' }, '등록된 직원 QR이 없어요. 직원 QR이 있으면 PIN 대신 관리자 화면에 들어가고, 주차 직접 등록과 이용 제한을 할 수 있어요.'));
      return;
    }
    listEl.replaceChildren(h('ul', { class: 'qr-list' }, codes.map((c) => {
      const sw = switchBox('사용', c.enabled !== false, { 'aria-label': `${c.name} 직원 QR 사용` });
      sw.input.addEventListener('change', () => { c.enabled = sw.input.checked; });
      return h('li', null,
        h('div', null, h('b', null, c.name), h('p', { class: 'muted' }, `${fmtDateTime(c.createdAt)} · `, h('span', { class: 'mono', title: c.hash }, `${String(c.hash || '').slice(0, 8)}…`))),
        h('div', { class: 'ac-b-ctrl' }, sw.el, iconBtn('trash', `${c.name} 직원 QR 삭제`, async () => {
          const ok = await confirmDialog({ title: '직원 QR을 삭제할까요?', message: `${c.name}의 직원 QR을 이 키오스크에서 지워요. 아래 '저장'을 누르면 그 QR로는 이 키오스크를 쓸 수 없어요.`, confirmText: '삭제' });
          if (!ok) return;
          codes = codes.filter((x) => x !== c);
          render();
          createBtn.focus();
        })));
    })));
  }
  function create() {
    const nameIn = input({ maxlength: 20, required: true, placeholder: '예: 홍길동', autocomplete: 'off' });
    const all = switchBox('모든 키오스크에 등록', true);
    formDialog({
      title: '새 직원 QR 만들기',
      desc: '관리 서버가 무작위 QR을 만들고, 키오스크에는 그 QR의 SHA-256 값만 저장해요. QR은 만든 직후 한 번만 보여 드려요.',
      submitText: '만들기',
      body: [field('직원 이름', nameIn, { required: true, hint: '1–20자. 키오스크의 막은 사람·등록한 사람에 이 이름이 남아요.' }), all.el,
        h('p', { class: 'hint' }, '새 QR은 만들자마자 키오스크에 저장돼요. 켜기·끄기와 삭제는 아래 설정의 \'저장\'을 눌러야 반영돼요.')],
      onSubmit: async () => {
        const name = nameIn.value.trim();
        if (!name) throw new Error('직원 이름을 넣어 주세요.');
        const r = await api('POST', `/api/kiosks/${enc(kioskId)}/staff-qr`, { name, allKiosks: all.input.checked });
        if (!codes.some((c) => c.id === r.entry.id)) codes.push({ ...r.entry });
        render();
        const skipped = r.skipped?.length ? ` (${r.skipped.length}대는 못 넣었어요)` : '';
        toast(`${name} 직원 QR을 키오스크 ${r.applied.length}대에 등록했어요.${skipped}`);
        setTimeout(() => showStaffQr(r.code, r.entry), 0); // 만든 QR을 한 번 보여 주기
      },
    });
  }
  /** 정해진 다섯 값만 */
  const value = () => codes.map(({ id, name, hash, createdAt, enabled }) => ({ id, name, hash, createdAt, enabled: enabled !== false }));

  render();
  const el = fieldset('직원 QR',
    h('p', { class: 'hint' }, '직원 QR로 키오스크 관리자 화면에 PIN 없이 들어가고, 주차 차량 직접 등록과 콤마·활동실 이용 제한을 할 수 있어요. QR 내용은 저장하지 않고 SHA-256 값만 둬요.'),
    listEl,
    h('div', { class: 'sv-actions' }, createBtn, h('span', { class: 'spacer' }), applyBtn));
  return { el, value };
}

function editKioskSettings(id) {
  const k = state.kiosks.find((x) => x.kioskId === id);
  if (!k) return;
  const base = editableSettings(k);
  if (!k.settings?.card?.signatureMode && base.card.zeroPay.enabled && base.card.zeroPayReader === 'pad') base.card.signatureMode = 'pad';

  const txt = (name, attrs = {}) => input({ name, value: getPath(base, name) ?? '', ...attrs });
  const num = (name, attrs = {}) => input({ name, type: 'number', inputmode: 'numeric', 'data-type': 'num', required: true, value: getPath(base, name) ?? 0, ...attrs });
  const secret = (name, attrs = {}) => input({ name, type: 'password', autocomplete: 'new-password', placeholder: '바꿀 때만 입력', value: '', ...attrs });
  const sel = (name, options, attrs = {}) => select(options, String(getPath(base, name) ?? ''), { name, ...attrs });

  const printerOn = switchBox('프린터 사용', getPath(base, 'printer.enabled'), { name: 'printer.enabled' });
  const paperCheck = switchBox('용지 부족·소진 감지', getPath(base, 'printer.paperCheck') !== false, { name: 'printer.paperCheck' });
  const printerLogo = switchBox('영수증 맨 위에 센터 로고 찍기 (흑백)', getPath(base, 'printer.logo') !== false, { name: 'printer.logo' });
  const printerFields = [txt('printer.name', { placeholder: '비우면 윈도우 기본 프린터' }), sel('printer.paperWidth', [['58', '58mm'], ['80', '80mm']], { 'data-type': 'num' }), txt('printer.footer', { maxlength: 100 }),
    // 영수증 위 사업장 정보 (통합플랫폼 연동이면 플랫폼에 등록된 사업장 정보를 먼저 씀)
    txt('printer.business.name', { maxlength: 100 }), txt('printer.business.number', { maxlength: 20, placeholder: '000-00-00000' }), txt('printer.business.ceo', { maxlength: 50 }),
    txt('printer.business.address', { maxlength: 100 }), txt('printer.business.tel', { maxlength: 30 })];
  // 연결: 윈도우 프린터 · 시리얼(COM) — 기존 키오스크의 영수증 프린터는 COM1 · 115200
  const printerConn = sel('printer.connection', [['driver', '윈도우 프린터'], ['serial', '시리얼(COM) 포트']]);
  const printerSerial = [txt('printer.port', { placeholder: 'COM1', pattern: 'COM[0-9]{1,3}', maxlength: 6 }), sel('printer.baud', [['9600', '9600'], ['19200', '19200'], ['38400', '38400'], ['57600', '57600'], ['115200', '115200']], { 'data-type': 'num' }), num('printer.feedLines', { min: 0, max: 20 })];
  const printerSerialRow = h('div', { class: 'grid2', style: 'margin-top:12px' }, field('프린터 포트', printerSerial[0]), field('통신 속도 (bps)', printerSerial[1]), field('자르기 전에 올릴 줄 수', printerSerial[2]));
  const cardMode = sel('card.mode', [['niceDll', 'NICE 원본 DLL (32비트)'], ['niceVcat', 'NICE VCAT (HTTP)'], ['agent', '결제 에이전트'], ['off', '사용 안 함']]);
  const niceHint = h('p', { class:'hint' });
  const split = switchBox('문화비 전용 승인 · 분리 결제', base.card.cultureSplit === true, { name:'card.cultureSplit' });
  const cultureId = secret('card.cultureTerminalId', { maxlength:10, pattern:'[A-Za-z0-9]{10}', placeholder:'영문·숫자 10자리' });
  const clearId = switchBox('기기 등록 번호 삭제', base.card.clearCultureTerminalId === true, {name:'card.clearCultureTerminalId'});
  const signatureMode = sel('card.signatureMode', [['screen','화면 서명'],['pad','서명패드']]);
  const signatureArt = h('img', {src:'/signature.png', alt:'화면 서명창 미리보기', width:200, height:170});
  const signatureNote = h('p', {class:'hint', 'aria-live':'polite'});
  const signatureSection = h('div', {class:'signature-setting'},
    h('div', null, field('서명 방식', signatureMode), signatureNote,
      h('p', {class:'hint'}, '저장 후 키오스크 목록에서 기기의 서명 설정을 확인하세요.')),
    signatureArt);
  const niceFields = h('div', { class: 'grid2', style: 'grid-column: 1 / -1' },
    field('NICE 부가세', sel('card.vatPolicy', [['server', '플랫폼 금액만 사용'], ['item', '누락 시 강좌별 내세 계산']]), { hint: '기관과 VAN사가 확인한 방식만 선택하세요.' }),
    niceHint,
    signatureSection,
    field('문화비 전용 단말기 번호', cultureId, {hint:(base.card.cultureTerminalRegistered ? '기기에 등록됨. ' : '') + '통합플랫폼 번호가 비어 있을 때 사용합니다. 비워 두면 기존 번호를 유지합니다.'}),
    clearId.el,
    split.el, h('p', { class: 'hint' }, '전용 단말기와 플랫폼의 복수 승인 저장을 확인한 뒤 켜세요. 분리 결제는 일시불로 진행합니다.'),
    field('VCAT 담당 포트', txt('card.readerPort', { pattern:'COM[1-9][0-9]{0,2}' }), { hint:'VCAT에 설정된 실제 포트를 기록합니다.' }),
    field('VCAT 통신 속도', sel('card.readerBaud', [9600,19200,38400,57600,115200].map(n=>[String(n),String(n)]), {'data-type':'num'})));
  const localCard = switchBox('지역화폐 카드', base.card.localCard, { name:'card.localCard' });
  const localId = secret('card.localTerminalId', {maxlength:10, pattern:'[A-Za-z0-9]{10}', placeholder:'전용 번호가 있으면 입력'});
  const clearLocal = switchBox('지역화폐 전용 번호 삭제', base.card.clearLocalTerminalId === true, {name:'card.clearLocalTerminalId'});
  const localFields = h('div', {class:'grid2', style:'margin-top:14px'},
    field('지역화폐 카드 단말기 번호', localId, {hint:base.card.localTerminalRegistered ? '등록됨. 비워 두면 유지합니다.' : '전용 번호가 없으면 일반 단말기를 사용합니다.'}),
    clearLocal.el);
  const providers = [['seoulPay','서울Pay+'], ['zeroPay','제로페이']].map(([id,label]) => {
    const prefix = 'card.' + id + '.';
    const toggle = switchBox(label + ' 모바일 상품권', base.card[id].enabled, {name:prefix+'enabled'});
    const dealType = txt(prefix+'dealType', {maxlength:12, pattern:'[A-Z0-9]{1,12}', placeholder:'짐어스 확인 후 입력'});
    const merchant = txt(prefix+'merchant', {maxlength:40, pattern:'[A-Za-z0-9_\\-]{1,40}', placeholder:'계약한 가맹점 ID'});
    const source = id === 'zeroPay' ? sel('card.zeroPayReader', [['agent', '외부 결제 에이전트'], ['reader', 'NICE DLL · 리더기'], ['pad', 'NICE DLL · 서명패드']]) : null;
    const port = num(prefix+'port', {min:1024, max:65535});
    const fields = h('div', {class:'grid2', style:'margin-top:12px'},
      source ? field('제로페이 승인·취소 방식', source, {span:true, hint:'DLL 방식은 기존 NICE 장치로 결제 코드를 읽습니다. 별도 짐어스 수납 연결이 확인되어야 합니다.'}) : null,
      field(label+' 가맹점 ID', merchant), field('로컬 에이전트 포트', port, {hint:'키오스크 PC의 127.0.0.1로만 연결합니다.'}),
      field('통합플랫폼 수납 구분', dealType, {span:true, hint:'짐어스 전표의 승인 구분을 입력하세요. 비워 두면 방문객에게 이 수단이 표시되지 않습니다.'}));
    const row = h('div', {style:'margin-top:16px'}, toggle.el,
      h('p', {class:'hint'}, base.card[id].paired ? '기기 연결 키 등록됨. 결제 전에 스캐너와 수납 연결을 확인합니다.' : '키오스크 관리자에서 이 서비스의 연결 키를 등록하고 연결을 확인하세요.'), fields);
    return {id, toggle, merchant, dealType, port, fields, row, source};
  });
  const regional = fieldset('지역화폐', localCard.el,
    h('p', {class:'hint'}, 'NICE로 수납 가능한 가맹점만 켜세요. 카드 종류는 자동 판별하지 않습니다.'), localFields,
    ...providers.map(p=>p.row), h('p', {class:'hint'}, '지역화폐는 일시불로 결제합니다. 문화비가 포함된 강좌에는 표시하지 않습니다.'));
  const vanSel = sel('card.van', VANS);
  const vanOther = txt('card.vanOther', { maxlength: 50, placeholder: 'VAN사 이름' });
  const vanOtherField = field('기타 VAN사 이름', vanOther);
  const cardFields = [txt('card.agentUrl', { placeholder: 'http://127.0.0.1:8090' }), vanSel, txt('card.terminalId'), vanOther];
  const agentFields = h('div', { class:'grid2', style:'grid-column: 1 / -1' },
    field('에이전트 주소', cardFields[0]), field('VAN사', vanSel),
    field('단말기 번호', cardFields[2]), vanOtherField);
  const limitRetake = switchBox('이 기기에서 표시 기간 더 좁히기', base.member.platform.limitRetake, { name: 'member.platform.limitRetake' });
  const retakeDays = h('div', { class: 'grid2', style: 'margin-top:12px' },
    field('매월 시작일', num('member.platform.retakeFrom', { min: 1, max: 31 })),
    field('매월 종료일', num('member.platform.retakeTo', { min: 1, max: 31 })));
  const syncRetake = () => { retakeDays.hidden = !limitRetake.input.checked; };
  limitRetake.input.addEventListener('change', syncRetake);
  syncRetake();
  const menuSwitches = MENUS.map(([id, label]) => switchBox(label, getPath(base, `menus.${id}`) !== false, { name: `menus.${id}` }));
  const memberMode = sel('member.mode', [['platform', '통합플랫폼 (기존 키오스크와 같은 DB)'], ['api', '회원관리 API'], ['off', '사용 안 함']]);
  const memberFields = [txt('member.apiUrl', { placeholder: 'https://' }), secret('member.apiKey')];
  // 서울시 청소년시설 통합플랫폼(짐어스) — 기존 키오스크 Gymus.ini [SERVER] 값과 같음
  const pf = {
    url: txt('member.platform.url', { placeholder: 'http://platform.youth.seoul.kr' }),
    basePath: txt('member.platform.basePath', { placeholder: '/be.asp/ty.youth' }),
    centerId: txt('member.platform.centerId', { inputmode: 'numeric', pattern: '[0-9]{1,6}', maxlength: 6 }),
    apiKey: secret('member.platform.apiKey'),
    cancelUrl: txt('member.platform.cancelUrl', { placeholder: 'https://', maxlength: 500 }),
    cancelKey: secret('member.platform.cancelKey'),
    comma: txt('member.platform.spaceComma', { inputmode: 'numeric', pattern: '[0-9]{1,20}' }),
    rental: txt('member.platform.spaceRental', { inputmode: 'numeric', pattern: '[0-9]{1,20}' }),
    group: txt('member.platform.spaceGroup', { inputmode: 'numeric', pattern: '[0-9]{1,20}' }),
  };
  const pfWrite = switchBox('통합플랫폼에 저장 (결제·환불 신청·입장 기록)', getPath(base, 'member.platform.write') === true, { name: 'member.platform.write' });
  const autoCancel = switchBox('카드 취소 시 수강등록 자동 취소', getPath(base, 'member.platform.autoCancel') === true, { name: 'member.platform.autoCancel' });
  const cancelFields = h('div', { class:'grid2', style:'margin-top:12px' },
    field('수강 취소 전용 HTTPS 주소', pf.cancelUrl, { hint:'센터에서 연동한 수강 취소 서버의 전체 주소를 입력하세요.' }),
    field('수강 취소 전용 인증 키', pf.cancelKey, { hint: (k.settings?.cancelConfigured ? '기기에 키 등록됨. ' : '') + '플랫폼 로그인 키와 별개입니다. 주소나 센터 변경 시 다시 입력하세요.' }));
  const pfBox = h('div', null,
    h('div', { class: 'grid2', style: 'margin-top:12px' },
      field('통합플랫폼 주소', pf.url), field('API 경로', pf.basePath), field('센터 ID', pf.centerId, { hint: '시립마포청소년센터 116' }),
      field('API 키 (새 값만)', pf.apiKey, { hint: (k.settings?.platformConfigured === true ? '기기에 키 등록됨. ' : '키 등록 여부를 기기에서 확인하세요. ') + '기존 키는 해당 PC의 엔지니어 설정에서 Gymus.ini로 가져옵니다. 주소나 센터를 바꾸면 키를 다시 등록하세요.' })),
    h('div', { style: 'margin-top:12px' }, pfWrite.el),
    h('div', { style: 'margin-top:12px' }, autoCancel.el), cancelFields,
    h('p', {class:'hint'}, '자동 취소에는 플랫폼 저장과 전용 연동 서버가 필요합니다. 분리결제는 두 승인 모두 취소된 뒤 수강 취소를 요청합니다.'),
    h('p', { class: 'hint' }, '끄면 회원·강좌·공지만 읽고 카드 결제는 숨겨요(안내데스크 문의). 업체(짐어스)와 저장 형식을 확인한 뒤 켜 주세요. 연결 확인은 키오스크 엔지니어 설정 > 회원 정보 연동에서 해요.'),
    h('div', { class: 'grid2', style: 'margin-top:12px' },
      field('자유공간 상품 코드 · 콤마', pf.comma), field('공간대여(링키·동행나루)', pf.rental), field('청소년활동단', pf.group)));
  const groupMode = sel('groupDb.mode', [['api', '활동단 DB API'], ['off', '사용 안 함']]);
  const groupFields = [txt('groupDb.apiUrl', { placeholder: 'https://' }), secret('groupDb.apiKey')];
  const guardOn = switchBox('보호자 연락처 받기', getPath(base, 'guardian.enabled') !== false, { name: 'guardian.enabled' });
  const guardAge = num('guardian.underAge', { min: 1, max: 24 });
  const maxAge = num('comma.maxAge', { min: 9, max: 29 });
  const maxAgeHint = h('p', { class: 'hint', id: nextId('max-age-hint') });
  maxAge.setAttribute('aria-describedby', maxAgeHint.id);
  const guardHint = h('p', { class: 'hint', id: nextId('guard-hint') });
  guardAge.setAttribute('aria-describedby', guardHint.id);
  const surveyEd = surveyEditor(base.comma.survey, k.kioskId);
  const accessEd = accessEditor(base.access, k.kioskId);
  const staffEd = staffQrEditor(base.staffQr, k.kioskId);
  const cardReaderMode = sel('memberCard.mode', [['reader', '카드 리더'], ['off', '사용 안 함 (휴대폰 번호로만 확인)']]);
  const cardReaderInput = sel('memberCard.input', [['keyboard', '키보드 입력식 USB 리더'], ['serial', '시리얼(COM) 리더'], ['app', '리더기 SDK']]);
  const cardReaderInputField = field('리더 입력 방식', cardReaderInput, { hint: 'USB 리더가 카드 번호를 키보드처럼 입력하면 "키보드 입력식"을 골라요. 기존 키오스크의 바코드 리더는 시리얼(COM2 · 9600)이에요.' });
  const cardReaderSerial = [txt('memberCard.port', { placeholder: 'COM2', pattern: 'COM[0-9]{1,3}', maxlength: 6 }), sel('memberCard.baud', [['9600', '9600'], ['19200', '19200'], ['38400', '38400'], ['57600', '57600'], ['115200', '115200']], { 'data-type': 'num' })];
  const cardReaderSerialFields = [field('리더 포트', cardReaderSerial[0]), field('통신 속도 (bps)', cardReaderSerial[1])];
  const parkMode = sel('parking.mode', [['api', '주차관제 API'], ['off', '사용 안 함']]);
  const parkFields = [txt('parking.apiUrl', { placeholder: 'https://' }), secret('parking.apiKey')];
  const parkImageHint = h('p', { class: 'hint', id: nextId('park-img-hint') }, '주차관제 시스템이 입차 사진을 주면 차량 고르기·주차 완료 화면에 함께 보여요.');
  const parkImage = switchBox('입차 사진 보여 주기', getPath(base, 'parking.showImage') !== false, { name: 'parking.showImage', 'aria-describedby': parkImageHint.id });
  const staffOn = switchBox('직원 호출 사용', getPath(base, 'staffCall.enabled'), { name: 'staffCall.enabled' });
  const staffFields = [txt('staffCall.url', { placeholder: '비우면 관리 서버' }), txt('staffCall.message', { maxlength: 100 })];

  const sync = () => {
    printerFields.forEach((el) => { el.disabled = !printerOn.input.checked; });
    paperCheck.input.disabled = !printerOn.input.checked;
    printerLogo.input.disabled = !printerOn.input.checked;
    printerConn.disabled = !printerOn.input.checked;
    printerFields[0].disabled = !printerOn.input.checked || printerConn.value === 'serial';
    printerSerialRow.hidden = printerConn.value !== 'serial';
    printerSerial.forEach((el) => { el.disabled = !printerOn.input.checked || printerConn.value !== 'serial'; });
    pfBox.hidden = memberMode.value !== 'platform';
    Object.values(pf).forEach((el) => { el.disabled = memberMode.value !== 'platform'; });
    pfWrite.input.disabled = memberMode.value !== 'platform';
    autoCancel.input.disabled = memberMode.value !== 'platform';
    cancelFields.hidden = !autoCancel.input.checked;
    niceFields.hidden = !['niceVcat','niceDll'].includes(cardMode.value);
    niceHint.textContent = cardMode.value === 'niceDll' ? '기존 COM 설정을 그대로 사용합니다. 원본 NVCAT.dll은 기기에서 지정하세요.' : '해당 PC의 VCAT에서 HTTP 9188을 확인하세요.';
    agentFields.hidden = cardMode.value !== 'agent';
    if (!niceFields.hidden) vanSel.value = 'NICE';
    niceFields.querySelectorAll('select,input').forEach(el => { el.disabled = niceFields.hidden; });
    regional.hidden = niceFields.hidden;
    localFields.hidden = !localCard.input.checked;
    localId.disabled = niceFields.hidden || localFields.hidden || clearLocal.input.checked;
    for (const p of providers) {
      p.fields.hidden = !p.toggle.input.checked;
      p.merchant.disabled = p.dealType.disabled = p.port.disabled = niceFields.hidden || p.fields.hidden;
      p.merchant.required = !p.merchant.disabled;
      if (p.source) {
        p.source.disabled = p.merchant.disabled;
        p.source.setCustomValidity(!p.source.disabled && cardMode.value !== 'niceDll' && p.source.value !== 'agent'
          ? '제로페이 직접 연결은 카드 결제기에서 NICE 원본 DLL을 선택하세요.' : '');
      }
    }
    signatureArt.hidden = signatureMode.value !== 'screen';
    const conflict = !niceFields.hidden && !signatureArt.hidden && providers.some(p => p.toggle.input.checked && p.source?.value === 'pad');
    const notice = '제로페이가 서명패드로 코드를 읽습니다. 서명패드를 선택하거나 지역화폐에서 스캐너를 변경하세요.';
    signatureMode.setCustomValidity(conflict ? notice : '');
    signatureNote.classList.toggle('is-conflict', conflict);
    signatureNote.textContent = conflict ? notice : signatureArt.hidden
      ? 'NICE에 등록된 서명패드를 사용합니다. 패드의 포트와 통신 속도를 먼저 확인하세요.'
      : 'NICE가 서명을 요청하면 이 기기의 터치스크린에 서명창이 열립니다.';
    cultureId.disabled = niceFields.hidden || clearId.input.checked;
    cardFields.forEach((el) => { el.disabled = cardMode.value !== 'agent'; });
    vanOtherField.hidden = vanSel.value !== 'ETC';
    vanOther.required = vanSel.value === 'ETC' && cardMode.value === 'agent';
    parkFields.forEach((el) => { el.disabled = parkMode.value !== 'api'; });
    memberFields.forEach((el) => { el.disabled = memberMode.value !== 'api'; });
    groupFields.forEach((el) => { el.disabled = groupMode.value !== 'api'; });
    guardAge.disabled = !guardOn.input.checked;
    guardHint.textContent = `만 ${guardAge.value || '__'}세 미만이면 콤마 회원가입 때 보호자 연락처를 받아요.`;
    const m = Number(maxAge.value);
    maxAgeHint.textContent = m ? `만 ${m}세까지 가입·입장할 수 있어요. 만 ${m + 1}세부터는 새로 가입할 수 없고, 기존 회원도 콤마에 들어갈 수 없어요(활동실 대여는 그대로).` : '9–29 사이 숫자를 넣어 주세요.';
    cardReaderInputField.hidden = cardReaderMode.value !== 'reader';
    cardReaderSerialFields.forEach((f) => { f.hidden = cardReaderMode.value !== 'reader' || cardReaderInput.value !== 'serial'; });
    cardReaderSerial.forEach((el) => { el.disabled = cardReaderMode.value !== 'reader' || cardReaderInput.value !== 'serial'; });
    staffFields.forEach((el) => { el.disabled = !staffOn.input.checked; });
  };
  [autoCancel.input, printerOn.input, printerConn, cardMode, signatureMode, clearId.input, clearLocal.input, localCard.input, ...providers.map(p=>p.toggle.input), ...providers.map(p=>p.source).filter(Boolean), vanSel, parkMode, memberMode, groupMode, guardOn.input, cardReaderMode, cardReaderInput, staffOn.input].forEach((el) => el.addEventListener('change', sync));
  guardAge.addEventListener('input', sync);
  maxAge.addEventListener('input', sync);
  sync();

  /** 회원관리 시스템·활동단 회원 DB 연결 확인 (서버가 GET {API 주소}/health) */
  const connTest = (kind, urlEl, keyEl) => {
    const out = h('span', { class: 'conn-out', role: 'status' });
    const b = btn('연결 확인', { size: 'sm', icon: 'check', onClick: async () => {
      setBusy(b, true);
      out.className = 'conn-out';
      out.textContent = '확인하는 중이에요… (10초까지)';
      try {
        const r = await api('POST', `/api/kiosks/${enc(k.kioskId)}/test-connection`, { kind, apiUrl: urlEl.value.trim(), apiKey: keyEl.value.trim() });
        out.className = `conn-out ${r.ok ? 'is-ok' : 'is-error'}`;
        out.textContent = `${r.message}${r.status ? ` (HTTP ${r.status} · ${r.ms}ms)` : ''}${r.keySource === 'none' ? ' · 인증 키 없이 확인했어요' : ''}`;
      } catch (e) {
        out.className = 'conn-out is-error';
        out.textContent = e.message;
      } finally {
        setBusy(b, false);
      }
    } });
    return h('div', null,
      h('div', { class: 'conn-row' }, b, out),
      h('p', { class: 'hint', style: 'margin-top:6px' }, '관리 서버가 {API 주소}/health 를 불러 봐요. 인증 키 칸이 비어 있으면 아직 키오스크에 전달하지 않은 새 키만 써요. 키오스크에 전달한 키는 서버에 남기지 않아요.'));
  };
  const group = (title, desc) => h('div', { class: 'dlg-group' }, h('h3', null, title), desc ? h('p', null, desc) : null);
  const copyMemberBtn = btn('회원 연동·회원가입 설정을 다른 키오스크에도 적용', { size: 'sm', icon: 'copy', onClick: () => {
    const top = Number(maxAge.value);
    if (!(top >= 9 && top <= 29)) { toast('콤마 이용 나이는 만 9–29세로 넣어 주세요.', 'error'); maxAge.focus(); return; }
    const age = Number(guardAge.value);
    if (!(age >= 1 && age <= 24)) { toast('보호자 연락처 나이 기준은 1–24세로 넣어 주세요.', 'error'); guardAge.focus(); return; }
    const v = {
      member: { mode: memberMode.value, apiUrl: memberFields[0].value.trim(), apiKey: memberFields[1].value.trim() },
      platform: { url: pf.url.value.trim(), basePath: pf.basePath.value.trim(), centerId: pf.centerId.value.trim(), apiKey: pf.apiKey.value.trim(), write: pfWrite.input.checked,
        spaceComma: pf.comma.value.trim(), spaceRental: pf.rental.value.trim(), spaceGroup: pf.group.value.trim() },
      groupDb: { mode: groupMode.value, apiUrl: groupFields[0].value.trim(), apiKey: groupFields[1].value.trim() },
      guardian: { enabled: guardOn.input.checked, underAge: age },
    };
    applyToOtherKiosks(k.kioskId, { what: '회원 연동·회원가입 설정', button: copyMemberBtn, patch: (full) => {
      full.comma = { ...(full.comma || {}), maxAge: top };
      full.member = { ...full.member, ...v.member, platform: { ...((full.member || {}).platform || {}), ...v.platform } };
      full.groupDb = { ...full.groupDb, ...v.groupDb };
      full.guardian = { ...full.guardian, ...v.guardian };
    } });
  } });

  const body = [
    callout('plain', `저장하면 키오스크가 다음 접속 때(30초 안) 받아서 적용해요. 키오스크 ID(${k.kioskId})와 서버 연결 정보는 여기서 바꾸지 않아요.`),
    group('기본'),
    fieldset('기본 정보', h('div', { class: 'grid2' },
      field('키오스크 이름', txt('kiosk.name', { required: true, maxlength: 60 }), { required: true }),
      field('설치 위치', txt('kiosk.location', { placeholder: '예: 1층 로비', maxlength: 60 })))),
    fieldset('화면', h('div', { class: 'grid2' },
      field('무입력 복귀 시간(초)', num('screen.idleSeconds', { min: 20, max: 600 }), { hint: '아무도 누르지 않으면 이 시간 뒤에 처음 화면으로 돌아가요.' }),
      field('완료 화면 표시 시간(초)', num('screen.resultSeconds', { min: 3, max: 60 })),
      field('관리자 PIN (새 값만)', secret('screen.adminPin', { inputmode: 'numeric', pattern: '[0-9]{4}', maxlength: 4, title: '숫자 4자리' }), { hint: '숫자 4자리. 비워 두면 지금 PIN을 그대로 써요.' }))),
    fieldset('메뉴 켜기/끄기',
      h('div', { class: 'menu-switches' }, menuSwitches.map((s) => s.el)),
      h('p', { class: 'hint', style: 'margin-top:8px' }, '끈 메뉴는 처음 화면에서 빠지고 나머지 메뉴가 칸을 채워요.')),

    fieldset('재수강 신청 표시 기간',
      h('p', { class: 'hint' }, '통합플랫폼의 재접수 기간을 자동 적용해요. 기간 밖이거나 일정을 확인하지 못하면 재수강 메뉴만 숨겨요.'),
      limitRetake.el, retakeDays,
      h('p', { class: 'hint' }, '제한을 켜면 두 기간이 겹치는 날만 표시해요. 시작일이 종료일보다 크면 다음 달 종료일까지예요.')),
    group('콤마·회원', '회원관리 시스템 연동, 콤마 회원가입, 설문, 이용 제한, 직원 QR은 키오스크 관리자 화면이 아니라 여기서 정해요.'),
    fieldset('회원관리 시스템 연동', h('div', { class: 'grid2' },
      field('연동 방식', memberMode, { hint: '사용 안 함: 휴대폰 번호로 회원을 찾지 않아요.' }),
      field('API 주소', memberFields[0], { hint: '회원관리 API일 때만 써요.' }),
      field('API 인증 키 (새 값만)', memberFields[1], { hint: '비워 두면 지금 키를 그대로 써요.', span: true })),
    pfBox,
    connTest('member', memberFields[0], memberFields[1])),
    fieldset('활동단 회원 DB', h('div', { class: 'grid2' },
      field('연동 방식', groupMode, { hint: '활동단 회원증 확인과 소속 활동단을 이 DB에서 찾아요.' }),
      field('API 주소', groupFields[0], { hint: '활동단 DB API일 때만 써요.' }),
      field('API 인증 키 (새 값만)', groupFields[1], { hint: '비워 두면 지금 키를 그대로 써요.', span: true })),
    connTest('groupDb', groupFields[0], groupFields[1])),
    fieldset('콤마 이용 나이 · 보호자 연락처',
      h('div', { class: 'grid2' },
        h('div', { class: 'field' },
          h('label', { for: maxAge.id || (maxAge.id = nextId()) }, '콤마 이용 나이 (만 __세까지)'),
          maxAge, maxAgeHint)),
      h('div', { style: 'margin-top:14px' }, guardOn.el),
      h('div', { class: 'grid2', style: 'margin-top:12px' },
        h('div', { class: 'field' },
          h('label', { for: guardAge.id || (guardAge.id = nextId()) }, '보호자 연락처 나이 기준 (만 __세 미만)'),
          guardAge, guardHint))),
    h('div', { class: 'sv-actions' }, h('span', { class: 'spacer' }), copyMemberBtn),
    surveyEd.el,
    accessEd.el,
    staffEd.el,

    group('기기·결제·주차'),
    fieldset('영수증 프린터', printerOn.el, h('div', { class: 'grid2', style: 'margin-top:12px' },
      field('연결', printerConn, { hint: '기존 키오스크의 영수증 프린터는 시리얼(COM1 · 115200)이에요.' }),
      field('프린터 이름', printerFields[0]),
      field('용지 폭', printerFields[1]),
      field('영수증 아래 문구', printerFields[2], { span: true }),
      field('영수증 · 상호', printerFields[3]), field('영수증 · 사업자번호', printerFields[4]), field('영수증 · 대표자', printerFields[5]), field('영수증 · 전화', printerFields[7]),
      field('영수증 · 주소', printerFields[6], { span: true, hint: '통합플랫폼 연동이면 플랫폼에 등록된 사업장 정보를 먼저 써요.' })),
      h('div', { style: 'margin-top:12px' }, paperCheck.el),
      h('p', { class:'hint' }, '30초마다, 출력 직전에 확인합니다. 용지가 소진되면 출력만 보류합니다. 센서 미지원 기기는 확인 불가로 표시됩니다.'),
      h('div', { style: 'margin-top:12px' }, printerLogo.el),
      printerSerialRow),
    fieldset('회원증 연동 (활동단 회원증 · 콤마 간편패스)', h('div', { class: 'grid2' },
      field('연동 방식', cardReaderMode),
      cardReaderInputField, ...cardReaderSerialFields)),
    fieldset('카드 결제기', h('div', { class: 'grid2' },
      field('연결 방식', cardMode), niceFields, agentFields)),
    regional,
    fieldset('주차 연동', h('div', { class: 'grid2' },
      field('연동 방식', parkMode),
      field('API 주소', parkFields[0], { hint: '주차관제 API일 때만 써요.' }),
      field('인증 키 (새 값만)', parkFields[1], { hint: '비워 두면 지금 키를 그대로 써요.', span: true })),
    h('div', { class: 'grid2', style: 'margin-top:14px' },
      field('회원 차량 무료 시간(분)', num('parking.memberMinutes', { min: 0, max: 1440 }), { hint: '회원증으로 확인한 차량은 이 시간만큼 무료예요.' }),
      field('요금 안내 문구', txt('parking.feeText', { maxlength: 200 }))),
    h('div', { class: 'field', style: 'margin-top:14px' }, parkImage.el, parkImageHint)),
    fieldset('직원 호출', staffOn.el, h('div', { class: 'grid2', style: 'margin-top:12px' },
      field('보낼 주소', staffFields[0], { hint: '비우면 이 관리 서버로 보내요.' }),
      field('호출 문구', staffFields[1]))),
  ];

  formDialog({
    title: `${k.name || k.kioskId} 설정`,
    desc: `${k.kioskId} · ${k.location || '위치 미입력'}`,
    size: 'dlg-lg',
    body,
    footNote: '비밀값(PIN·인증 키)은 화면에 보이지 않아요.',
    onSubmit: async ({ form }) => {
      const out = clone(base);
      for (const el of form.elements) {
        if (!el.name) continue;
        let v;
        if (el.type === 'checkbox') v = el.checked;
        else if (el.dataset.type === 'num') v = Number(el.value);
        else v = el.value.trim();
        setPath(out, el.name, v);
      }
      if (localId.disabled) out.card.localTerminalId = '';
      if (out.card.clearCultureTerminalId || niceFields.hidden) out.card.cultureTerminalId = '';
      if (niceFields.hidden) out.card.localCard = false;
      for (const p of providers) {
        if (p.merchant.disabled) out.card[p.id] = {...base.card[p.id], enabled:false};
        delete out.card[p.id].key;
      }
      if (out.card.zeroPay.enabled && cardMode.value !== 'niceDll' && out.card.zeroPayReader !== 'agent') {
        toast('카드 결제기를 NICE 원본 DLL 방식으로 설정해 주세요.', 'error');
        return;
      }
      delete out.wayfinding;
      out.kiosk.id = k.kioskId;
      out.server = { ...clone(base.server), deviceKey: '' }; // 서버 연결 정보는 바꾸지 않음
      if (out.card.van !== 'ETC') out.card.vanOther = '';
      out.comma = { ...(out.comma || {}), survey: surveyEd.value() }; // 틀리면 오류 문장을 보여 주고 저장 안 함
      out.access = accessEd.value(); // 끝난 제한은 여기서 빠짐
      out.staffQr = { ...(out.staffQr || {}), codes: staffEd.value() };
      const saved = await api('PUT', `/api/kiosks/${enc(k.kioskId)}/settings`, out);
      upsert(state.kiosks, saved, { key: 'kioskId' });
      page?.onEvent?.('kioskStatus', saved);
      toast('설정을 저장했어요. 키오스크가 다음 접속 때 적용해요.');
    },
  });
}

/* ==========================================================================
   광고
   ========================================================================== */
let previewKiosk = '';

function adStatus(a) {
  if (!a.enabled) return ['꺼짐', 'neutral'];
  const now = serverNow();
  if (a.startAt && parseTime(a.startAt) > now) return ['게시 예정', 'primary'];
  if (a.endAt && parseTime(a.endAt) < now) return ['게시 끝남', 'warn'];
  return ['사용 중', 'success'];
}
const isLiveAd = (a) => adStatus(a)[0] === '사용 중';
const ratioDiffers = (w, hgt) => !!(w && hgt) && Math.abs(w / hgt - AD_RATIO) / AD_RATIO > 0.02;
function periodText(a) {
  if (!a.startAt && !a.endAt) return '항상';
  return `${a.startAt ? fmtDate(a.startAt) : '처음부터'} – ${a.endAt ? fmtDate(a.endAt) : '계속'}`;
}
function targetsText(targets) {
  if (!targets?.length) return '전체 키오스크';
  const names = targets.map((id) => state.kiosks.find((k) => k.kioskId === id)?.name || id);
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} 외 ${names.length - 2}대` : names.join(', ');
}
function adMedia(a, { autoplay = false, decorative = false } = {}) {
  if (a.type === 'video') {
    const v = h('video', { src: a.url, playsinline: true, preload: 'metadata', loop: autoplay, autoplay, 'aria-label': decorative ? null : a.alt, 'aria-hidden': decorative ? 'true' : null });
    v.muted = true;
    return v;
  }
  return h('img', { src: a.url, alt: decorative ? '' : a.alt, loading: 'lazy', decoding: 'async' });
}
function sizeNotes(w, hgt, file) {
  const out = [h('p', null, h('b', null, '권장 크기 1080×490'), ' · 이 파일: ', w && hgt ? `${w}×${hgt}` : '크기를 읽지 못했어요', file ? ` · ${fmtBytes(file.size)}` : '')];
  if (ratioDiffers(w, hgt)) {
    out.push(callout('warn', `비율이 권장 크기와 달라요. 잘리지 않고 ${w / hgt > AD_RATIO ? '위아래' : '양옆'}에 빈 공간이 생긴 채로 보여요.`));
  } else if (w && w < 1080) {
    out.push(callout('warn', '가로가 1080px보다 작아서 키오스크에서 흐릿하게 보일 수 있어요.'));
  }
  return out;
}
function readMediaSize(file) {
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    if (file.type.startsWith('video/')) {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.onloadedmetadata = () => resolve({ w: v.videoWidth, h: v.videoHeight, url });
      v.onerror = () => resolve({ w: 0, h: 0, url });
      v.src = url;
    } else {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight, url });
      img.onerror = () => resolve({ w: 0, h: 0, url });
      img.src = url;
    }
  });
}

/** 업로드·편집이 같이 쓰는 광고 입력 칸 */
function adFields(ad) {
  const alt = input({ name: 'alt', required: true, maxlength: 300, value: ad?.alt || '', placeholder: '예: 11월 신규 프로그램 접수 안내' });
  const menuOptions = MENUS.map(([id, label]) => [id, `${label} (${id})`]);
  // 예전 메뉴로 연결된 광고는 편집할 때 값이 몰래 바뀌지 않도록 그 항목을 남겨 둠
  if (ad?.action && !MENUS.some(([id]) => id === ad.action)) menuOptions.push([ad.action, `${menuLabel(ad.action)} (${ad.action}) · 예전 메뉴`]);
  const action = select([['', '없음'], ...menuOptions], ad?.action || '', { name: 'action' });
  const duration = input({ name: 'duration', type: 'number', inputmode: 'numeric', min: 3, max: 120, required: true, value: ad?.duration ?? 8 });
  const start = input({ name: 'startAt', type: 'date', value: isoToDateInput(ad?.startAt) });
  const end = input({ name: 'endAt', type: 'date', value: isoToDateInput(ad?.endAt) });
  const enabled = switchBox('키오스크에 보이기', ad ? ad.enabled : true);
  const targets = targetsPicker(ad?.targets || []);
  return {
    els: [
      field('설명 문구', alt, { required: true, hint: '화면 읽기 기능과 관리 목록에 쓰여요. 광고 내용을 한 문장으로 적어 주세요.' }),
      h('div', { class: 'grid2' },
        field('연결 메뉴', action, { hint: '광고를 누르면 열리는 메뉴예요.' }),
        field('노출 시간(초)', duration, { hint: '3–120초' }),
        field('게시 시작', start, { hint: '비우면 바로 보여요.' }),
        field('게시 끝', end, { hint: '비우면 계속 보여요. 그날 밤 23:59까지 보여요.' })),
      targets.el,
      enabled.el,
    ],
    read() {
      if (start.value && end.value && end.value < start.value) throw new Error('게시 끝 날짜가 시작 날짜보다 빨라요.');
      return {
        alt: alt.value.trim(),
        action: action.value || null,
        duration: Number(duration.value),
        startAt: dateInputToIso(start.value, false),
        endAt: dateInputToIso(end.value, true),
        enabled: enabled.input.checked,
        targets: targets.value(),
      };
    },
  };
}

async function pageAds(main, ctx) {
  let ads = [];
  let stopPreview = () => {};
  ctx.cleanup.push(() => stopPreview());
  const previewBox = h('div');
  const listBox = h('div');
  const view = h('div', { class: 'page' },
    pageHead('광고', '키오스크 위쪽에 차례로 보이는 광고예요. 권장 크기는 1080×490이고, 자르지 않고 원래 비율 그대로 보여요.',
      btn('광고 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadAd(load) })),
    previewBox,
    section('광고 순서', '위에 있을수록 먼저 보여요. 화살표로 순서를 바꿔요.', listBox));

  async function load() {
    const [a, k] = await Promise.all([api('GET', '/api/ads'), api('GET', '/api/kiosks')]);
    if (!ctx.alive()) return;
    ads = a;
    state.kiosks = k;
    draw();
  }
  function draw(...focusKeys) {
    stopPreview();
    const p = adPreview(ads);
    stopPreview = p.stop;
    previewBox.replaceChildren(p.el);
    listBox.replaceChildren(ads.length
      ? h('ol', { class: 'ad-list' }, ads.map(adRow))
      : emptyState('ads', '광고가 없어요', '광고를 올리면 키오스크 위쪽 1080×490 영역에 차례로 보여요.',
        btn('광고 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadAd(load) })));
    if (focusKeys.length) focusKey(listBox, ...focusKeys);
  }
  function adRow(a, i) {
    const [stText, stTone] = adStatus(a);
    const sw = switchBox('사용', a.enabled, { 'data-fk': `en-${a.id}`, 'aria-label': `${a.alt} 사용` });
    sw.input.addEventListener('change', () => toggle(a, sw.input));
    return h('li', { class: `card ad-row${a.enabled ? '' : ' is-off'}` },
      h('span', { class: 'ad-order' }, h('span', { class: 'sr' }, '순서 '), i + 1),
      h('div', { class: 'ad-frame' }, adMedia(a, { decorative: true })),
      h('div', { class: 'ad-info' },
        h('h3', null, a.alt || '(설명 없음)'),
        h('div', { class: 'ad-meta' },
          pill(stText, stTone),
          h('span', null, a.type === 'video' ? '영상' : '이미지', ' ', h('b', null, a.width && a.height ? `${a.width}×${a.height}` : '크기 모름')),
          ratioDiffers(a.width, a.height) ? pill('비율 다름 · 여백 생김', 'warn', false) : null,
          h('span', null, '연결 메뉴 ', h('b', null, menuLabel(a.action))),
          h('span', null, '노출 ', h('b', null, `${a.duration}초`)),
          h('span', null, '기간 ', h('b', null, periodText(a))),
          h('span', null, '대상 ', h('b', null, targetsText(a.targets))))),
      h('div', { class: 'ad-ctrl' },
        iconBtn('up', `${a.alt} 위로`, () => move(i, -1), { fk: `up-${a.id}`, disabled: i === 0 }),
        iconBtn('down', `${a.alt} 아래로`, () => move(i, 1), { fk: `down-${a.id}`, disabled: i === ads.length - 1 }),
        sw.el,
        btn('편집', { size: 'sm', icon: 'edit', fk: `edit-${a.id}`, onClick: () => editAd(a) }),
        btn('삭제', { size: 'sm', kind: 'danger-ghost', icon: 'trash', fk: `del-${a.id}`, onClick: () => removeAd(a) })));
  }
  async function move(i, dir) {
    const j = i + dir;
    if (j < 0 || j >= ads.length) return;
    const ids = ads.map((a) => a.id);
    const id = ids[i];
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try {
      ads = await api('PUT', '/api/ads/order', { ids });
      draw(dir < 0 ? `up-${id}` : `down-${id}`, dir < 0 ? `down-${id}` : `up-${id}`);
      toast('순서를 바꿨어요.');
    } catch (e) { toast(e.message, 'error'); }
  }
  async function toggle(a, el) {
    const enabled = el.checked;
    try {
      const u = await api('PUT', `/api/ads/${enc(a.id)}`, { enabled });
      upsert(ads, u);
      draw(`en-${a.id}`);
      toast(enabled ? '광고를 켰어요.' : '광고를 껐어요.');
    } catch (e) {
      el.checked = !enabled;
      toast(e.message, 'error');
    }
  }
  async function removeAd(a) {
    const ok = await confirmDialog({ title: '광고를 삭제할까요?', message: `'${a.alt}' 광고와 파일을 지워요. 되돌릴 수 없어요.`, confirmText: '삭제' });
    if (!ok) return;
    try {
      await api('DELETE', `/api/ads/${enc(a.id)}`);
      ads = ads.filter((x) => x.id !== a.id);
      draw();
      toast('광고를 지웠어요.');
    } catch (e) { toast(e.message, 'error'); }
  }
  function editAd(a) {
    const f = adFields(a);
    formDialog({
      title: '광고 편집',
      size: 'dlg-lg',
      body: [h('div', { class: 'ad-frame', style: 'max-width:440px' }, adMedia(a, { decorative: true })), h('div', { class: 'size-note' }, sizeNotes(a.width, a.height)), ...f.els],
      onSubmit: async () => {
        const u = await api('PUT', `/api/ads/${enc(a.id)}`, f.read());
        upsert(ads, u);
        draw(`edit-${a.id}`);
        toast('광고를 저장했어요.');
      },
    });
  }

  ctx.refresh = load;
  await load();
  if (!ctx.alive()) return;
  main.replaceChildren(view);
}

/** 지금 보이는 광고를 키오스크와 같은 비율로 돌려 보여 줌 */
function adPreview(ads) {
  if (previewKiosk && !state.kiosks.some((k) => k.kioskId === previewKiosk)) previewKiosk = '';
  const frame = h('div', { class: 'ad-frame' });
  const cap = h('p', { class: 'preview-cap', 'aria-live': 'off' });
  const meta = h('p', { class: 'preview-meta' });
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' });
  const kioskSel = select([['', '모든 광고 (대상 상관없이)'], ...state.kiosks.map((k) => [k.kioskId, `${k.name || k.kioskId} (${k.kioskId})`])], previewKiosk, { 'aria-label': '미리 볼 키오스크' });
  let list = [];
  let i = 0;
  let timer = null;
  let paused = false;
  const pauseBtn = btn('일시정지', { size: 'sm', icon: 'pause' });
  const setPauseLabel = () => { pauseBtn.replaceChildren(icon(paused ? 'play' : 'pause'), h('span', null, paused ? '재생' : '일시정지')); };
  pauseBtn.addEventListener('click', () => { paused = !paused; setPauseLabel(); show(); });

  function compute() {
    list = ads.filter((a) => isLiveAd(a) && (!previewKiosk || !a.targets?.length || a.targets.includes(previewKiosk)));
    i = 0;
  }
  function show() {
    clearTimeout(timer);
    if (!list.length) {
      frame.replaceChildren(h('div', { class: 'frame-empty' }, '지금 키오스크에 보이는 광고가 없어요'));
      cap.textContent = '보이는 광고 없음';
      meta.textContent = '광고를 켜거나 게시 기간을 확인해 주세요.';
      dots.replaceChildren();
      pauseBtn.hidden = true;
      return;
    }
    const a = list[i % list.length];
    const total = list.reduce((s, x) => s + (x.duration || 0), 0);
    frame.replaceChildren(adMedia(a, { autoplay: true }));
    cap.textContent = a.alt;
    meta.textContent = `${(i % list.length) + 1} / ${list.length} · ${a.duration}초 · 연결 메뉴: ${menuLabel(a.action)} · 한 바퀴 ${total}초`;
    dots.replaceChildren(...list.map((_, j) => h('span', { class: j === i % list.length ? 'on' : null })));
    pauseBtn.hidden = list.length < 2;
    if (!paused && list.length > 1) timer = setTimeout(() => { i = (i + 1) % list.length; show(); }, Math.max(2, a.duration) * 1000);
  }
  kioskSel.addEventListener('change', () => { previewKiosk = kioskSel.value; compute(); show(); });

  const el = h('section', { class: 'card preview', 'aria-label': '광고 미리보기' },
    frame,
    h('div', { class: 'preview-info' },
      h('h2', null, '미리보기'),
      h('p', { class: 'preview-meta' }, '키오스크와 같은 1080:490 비율로, 지금 게시 중인 광고를 차례로 보여 줘요.'),
      kioskSel, cap, meta,
      h('div', { class: 'preview-ctrl' }, dots, pauseBtn)));
  compute();
  show();
  return { el, stop: () => clearTimeout(timer) };
}

function uploadAd(onDone) {
  let objectUrl = null;
  let size = { w: 0, h: 0 };
  const maxMB = maxUploadMB();
  const fileInput = h('input', { type: 'file', name: 'file', required: true, accept: 'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm' });
  const zone = dropZone(fileInput, '이미지나 영상 파일을 고르거나 여기에 끌어다 놓으세요', `JPG · PNG · GIF · WebP · MP4 · WebM, 최대 ${maxMB}MB`);
  const preview = h('div', { class: 'upload-preview', hidden: true });
  const notes = h('div', { class: 'size-note' }, h('p', { class: 'hint' }, '권장 크기 1080×490. 비율이 달라도 자르지 않고 여백을 두고 보여요.'));
  const bar = progressBar();
  const f = adFields(null);

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    zone.querySelector('[data-sub]').textContent = file.name;
    size = await readMediaSize(file);
    objectUrl = size.url;
    const media = file.type.startsWith('video/')
      ? Object.assign(h('video', { src: objectUrl, playsinline: true, autoplay: true, loop: true }), { muted: true })
      : h('img', { src: objectUrl, alt: '' });
    preview.replaceChildren(h('div', { class: 'ad-frame', style: 'max-width:440px' }, media));
    preview.hidden = false;
    notes.replaceChildren(...sizeNotes(size.w, size.h, file));
  });

  formDialog({
    title: '광고 올리기',
    size: 'dlg-lg',
    submitText: '올리기',
    body: [zone, preview, notes, bar.el, ...f.els],
    onClose: () => { if (objectUrl) URL.revokeObjectURL(objectUrl); },
    onSubmit: async () => {
      const file = fileInput.files[0];
      if (!file) throw new Error('올릴 파일을 골라 주세요.');
      if (file.size > maxMB * 1024 * 1024) throw new Error(`파일이 너무 커요. ${maxMB}MB 이하로 올려 주세요.`);
      const v = f.read();
      const fd = new FormData();
      fd.append('file', file);
      fd.append('alt', v.alt);
      fd.append('action', v.action || '');
      fd.append('duration', String(v.duration));
      fd.append('startAt', v.startAt || '');
      fd.append('endAt', v.endAt || '');
      fd.append('enabled', v.enabled ? 'true' : 'false');
      fd.append('targets', v.targets.join(','));
      if (size.w && size.h) { fd.append('width', String(size.w)); fd.append('height', String(size.h)); }
      try {
        await upload('/api/ads', fd, (r) => bar.set(r));
      } finally {
        bar.hide();
      }
      toast('광고를 올렸어요. 키오스크가 다음 접속 때 받아 가요.');
      await onDone?.();
    },
  });
}

/* ==========================================================================
   공간 사진
   ========================================================================== */
async function roomThumbnail(file) {
  if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12 * 1024 * 1024)
    throw new Error('12MB 이하의 JPG, PNG 또는 WebP 사진을 선택하세요.');
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    try { await img.decode(); } catch { throw new Error('사진을 열 수 없습니다. 다른 파일을 선택하세요.'); }
    const canvas = document.createElement('canvas');
    // Prefer enough detail for the kiosk viewer while keeping the existing 96 KiB cache limit.
    for (const edge of [1152, 960, 640]) {
      const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d', {alpha:false});
      ctx.fillStyle = '#fff';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (const quality of [0.87, 0.78, 0.70, 0.60, 0.50]) {
        const encoded = canvas.toDataURL('image/jpeg',quality);
        if (encoded.startsWith('data:image/jpeg;base64,') && encoded.length < 128 * 1024) return encoded;
      }
    }
    throw new Error('사진을 줄이지 못했습니다. 더 작은 사진을 선택하세요.');
  } finally { URL.revokeObjectURL(src); }
}

async function pageSpaces(main, ctx) {
  const url = '/api/room-guide';
  const guide = window.NarooGuide;
  const floors = window.NarooMap.configuredFloors();
  const rooms = floors.flatMap(f => f.rooms.filter(r => !r.restricted && !(r.exitIndex >= 0)).map(r => {
    const same = f.rooms.filter(v => v.name === r.name);
    return { f, r, id:r.photoKey, label:f.id + ' ' + r.name + (same.length > 1 ? ' ' + (same.indexOf(r)+1) : '') };
  }));
  let [data, devices] = await Promise.all([api('GET',url), api('GET','/api/kiosks')]);
  if (!ctx.alive()) return;
  const floor = select([['','전체 층'],...floors.map(f => [f.id,f.id+' · '+f.name])],'1F',{'aria-label':'운영 정보 층'});
  const query = input({type:'search',placeholder:'공간명 검색','aria-label':'운영 정보 공간명'});
  const count = h('strong',{role:'status'});
  const rows = h('div',{class:'card space-list'});
  const banner = h('div',{class:'space-summary'});
  const sources = h('section',{class:'card space-sync','aria-label':'자동 연동 상태'});
  const stateLabel = {off:'조회 키 미등록',key:'조회 키 확인 필요',offline:'연결 끊김',format:'시간표 형식 확인 필요'};
  let generation=0, online=true;
  function connect() {
    const { revision, state } = data.sync;
    const key = input({type:'password',maxlength:256,autocomplete:'new-password',spellcheck:'false'});
    const remove = switchBox('현재 연결 해제',false);
    remove.input.onchange=()=>{ key.disabled=remove.input.checked; key.value=''; };
    formDialog({title:'공간예약시스템 연결',desc:'한 번 연결하면 모든 키오스크에 시간표와 이용 상태가 적용됩니다.',
      body:[
        h('p',null,'공간예약시스템 관리자 화면의 API · 웹훅에서 키오스크용 조회 권한(read)만 선택해 키를 발급하세요.'),
        field(state==='off'?'조회 키':'새 조회 키',key,{hint:'관리 서버 PC의 localhost 또는 HTTPS에서 등록하세요. 저장한 키는 다시 표시되지 않습니다.'}),
        state!=='off'?remove.el:null,
        h('p',{class:'hint'},'Open Schedule에 등록된 공간별 휴일과 이용 제한이 함께 반영됩니다.')],
      submitText:'연결 설정 저장',
      onClose:()=>{key.value='';},
      onSubmit:async()=>{
        const disconnect=remove.input.checked;
        if (!disconnect && !key.value.trim()) throw new Error('조회 키를 입력하세요.');
        await api('PUT','/api/room-sources',disconnect?{revision,action:'disconnect'}:{revision,key:key.value.trim()});
        key.value='';
        await ctx.refresh();
        toast(disconnect?'공간예약시스템 연결을 해제했습니다.':'오늘 시간표를 연결했습니다.');
      }});
  }
  async function save(path, body) {
    const saved = await api('PUT',url+path,body);
    generation++;
    data = {...data,...saved};
    if (ctx.alive()) { draw(); toast('공간 운영 정보를 저장했습니다.'); }
  }
  function settings() {
    const version = data.version;
    const mobile = input({type:'url',value:data.mobileUrl,maxlength:112,placeholder:'https://…/guide/'});
    const outage = switchBox('엘리베이터 운행 중지',data.liftOut);
    formDialog({title:'모바일 길찾기와 엘리베이터',body:[
      field('모바일 지도 HTTPS 주소',mobile,{hint:'휴대폰에서 열리는 공개 지도 주소만 입력하세요. 비워 두면 QR로 경로 요약을 전달합니다.'}),
      h('p',{class:'hint'},'설치본의 wwwroot/guide 폴더만 공개하세요. 운영자 콘솔 주소나 인증 정보는 입력하지 마세요.'),
      outage.el,h('p',{class:'hint'},'운행 중지 시 층간 무장애 안내를 중단하고 일반 경로에서 계단을 사용합니다.')],
      onSubmit:()=>save('',{version,mobileUrl:mobile.value.trim(),liftOut:outage.input.checked})});
  }
  function edit({f,r,id,label}) {
    const version = data.version;
    const p = data.rooms[id] || {};
    const linked = data.automatic?.[id];
    const current = guide.profile(data,id);
    const today = guide.describe(current,guide.clock(serverNow()),null,online,false);
    const summary = input({maxlength:100,value:p.summary,placeholder:'공개할 이용 방법 및 안내'});
    const equipment = input({maxlength:80,value:p.equipment,placeholder:'보유 시설과 기자재'});
    const capacity = input({type:'number',min:1,max:9999,value:p.capacity || ''});
    const open = input({type:'time',value:p.open}), close = input({type:'time',value:p.close});
    const status = select([['auto','일정과 운영 시간에 따라 자동'],...(linked?[]:[['busy','이용 중']]),['maintenance','점검 중'],['closed','이용 중지']],current?.status || 'auto');
    const booking = input({value:p.bookingId,maxlength:64,pattern:'[a-zA-Z0-9_\\-]+'});
    const schedule = h('div',{class:'space-events'});
    const items = new Map();
    function append(e = {}) {
      const date = input({type:'date',required:true,value:e.date || guide.clock().date,'aria-label':'일정 날짜'});
      const start = input({type:'time',required:true,value:e.start,'aria-label':'시작 시각'});
      const end = input({type:'time',required:true,value:e.end,'aria-label':'종료 시각'});
      const title = input({value:e.title,required:true,maxlength:40,placeholder:'공개용 제목','aria-label':'일정 제목'});
      const type = select([['class','수업'],['rental','대관'],['event','행사'],['maintenance','점검'],['closed','휴관']],e.type || 'class',{'aria-label':'일정 유형'});
      const line = h('div',{class:'space-event'},date,start,end,type,title,
        btn('삭제',{size:'sm',onClick:()=>{items.delete(line);line.remove();}}));
      items.set(line,()=>({date:date.value,start:start.value,end:end.value,title:title.value.trim(),type:type.value}));
      schedule.append(line);
      if (!e.date) date.focus();
    }
    if (!linked) (p.events || []).forEach(append);
    const choices = new Map();
    for (const device of devices) {
      const here = window.NarooMap.settings(device.settings?.wayfinding);
      const key = guide.key(here);
      if (choices.has(key)) continue;
      const journey = window.NarooWalk.route(floors,here,f,r,'accessible');
      if (!guide.candidate(journey)) continue;
      const check = input({type:'checkbox',class:'',checked:p.approved?.includes(key)});
      const name = here.floor + ' (' + here.point.join(', ') + ')';
      const preview = h('div',{class:'space-legs'},journey.legs.map(leg=>h('div',null,
        h('strong',null,leg.floor.id+' · '+leg.target.name),guide.diagram(leg))));
      choices.set(key,{check,el:h('div',{class:'space-check'},
        h('details',null,h('summary',null,name+' 경로 보기'),preview),
        h('label',null,check,' '+name+' 출발 경로 현장 확인 완료'))});
    }
    formDialog({title:label,desc:linked?'시간표와 이용 상태는 자동으로 갱신됩니다. 점검이나 이용 중지만 별도로 지정할 수 있습니다.':'저장한 공간 정보는 모든 기기에 적용됩니다.',size:'dlg-lg',
      body:[
        h('div',{class:'grid2'},field('운영 상태',status),field('수용 인원',capacity),
          linked?null:[field('매일 운영 시작',open),field('매일 운영 종료',close)],
          field('공간 설명',summary,{span:true}),field('보유 시설',equipment,{span:!!linked}),
          linked?null:field('예약실 ID',booking,{hint:'기존 활동실 예약 시스템과 연결할 때만 입력하세요.'})),
        linked ? [
          h('div',{class:'dlg-group'},h('h3',null,'오늘 일정'),pill('자동 연동','primary',false)),
          today.missing || !online ? h('p',null,'일부 운영 정보를 확인할 수 없습니다.') : null,
          today.timeline.map(e=>h('p',null,e.start+' – '+e.end+'　'+e.title)),
          !today.missing && online && !today.timeline.length ? h('p',null,'오늘 일정이 없습니다.') : null
        ] : [h('div',{class:'dlg-group'},h('h3',null,'공개 일정'),btn('일정 추가',{icon:'plus',size:'sm',onClick:()=>append()})),
        h('p',{class:'hint'},'한국 시간 기준입니다. 방문객이 볼 수 있는 프로그램명만 입력하고 개인 이름이나 연락처는 제외하세요.'),schedule],
        h('div',{class:'dlg-group'},h('h3',null,'무장애 길찾기')),
        h('p',{class:'hint'},'각 경로를 열어 문턱, 통로 폭, 경사, 엘리베이터를 현장에서 확인한 뒤 출발 위치별로 체크하세요. 확인을 취소하려면 체크를 해제하세요.'),
        choices.size ? [...choices.values()].map(c=>c.el) : h('p',{class:'hint'},'확인할 수 있는 키오스크 출발 경로가 없습니다.')],
      submitText:'운영 정보 저장',onSubmit:()=>save('/'+id,{version,room:{
        summary:summary.value.trim(),equipment:equipment.value.trim(),capacity:Number(capacity.value),
        open:open.value,close:close.value,status:status.value,bookingId:booking.value.trim(),
        events:linked?(p.events || []):[...items.values()].map(fn=>fn()),approved:[...choices].filter(([,c])=>c.check.checked).map(([k])=>k)
      }})});
  }
  function draw() {
    const today = guide.clock(serverNow());
    const sync = data.sync;
    const active = sync.state === 'ready' || sync.state === 'partial';
    const stamp = guide.clock(Date.parse(sync.checkedAt)).time;
    sources.replaceChildren(
      h('div',null,h('strong',null,'공간예약시스템'),
        pill(!online?'새로고침 필요':active?sync.count+' / '+sync.total+'곳 연결':stateLabel[sync.state],
          online && sync.state==='ready'?'success':'warn',false),
        h('small',null,!online?'관리 서버에 다시 연결해 주세요.':active?'정규 수업 · 예약 · 이용 제한　'+stamp+' 조회':
          sync.state==='off'?'조회 키 하나로 전체 공간의 일정을 불러옵니다.':'연결을 확인하세요. 30초 후 다시 조회합니다.')),
      h('div',null,h('strong',null,'Open Schedule'),pill('읽기 전용','primary',false),
        h('small',null,'정규 시간표와 담당자가 승인한 예약을 반영합니다.')),
      btn(sync.state==='off'?'자동 연동 설정':'연결 관리',{onClick:connect,icon:'settings'}));
    const hits = rooms.filter(r=>(!floor.value || r.f.id===floor.value) && r.label.includes(query.value.trim()));
    count.textContent = hits.length+'곳';
    banner.replaceChildren(h('strong',null,today.date+' · 한국 시간'),pill(data.mobileUrl?'모바일 지도 연결':'QR 경로 요약','primary',false),
      pill(data.liftOut?'엘리베이터 운행 중지':'엘리베이터 운행 설정',data.liftOut?'warn':'neutral',false));
    rows.replaceChildren(...hits.map(item=>{
      const p=guide.profile(data,item.id);
      const info=guide.describe(p,today,null,online,false);
      const status=p?.bookingId && info.status==='예약 확인 필요' ? '기기에서 예약 조회' : info.status;
      const next=info.timeline.find(e=>e.end>today.time);
      return h('article',{class:'space-row','aria-label':item.label},
        h('div',null,h('strong',null,item.label),h('small',null,p?.automatic?'자동 연동 · '+p.open+' – '+p.close:p?.open?p.open+' – '+p.close:'운영 시간 미등록')),
        pill(status,info.tone==='open'?'success':info.tone==='stop'?'warn':'neutral',false),
        h('div',null,!online || info.missing?'연동 확인 필요':'오늘 일정 '+info.timeline.length+'건',h('small',null,next?next.start+' '+next.title:info.missing || !online?'':'남은 공개 일정 없음')),
        btn('운영 정보',{icon:'edit',size:'sm',onClick:()=>edit(item)}));
    }));
    if (!hits.length) rows.append(h('p',{class:'photo-empty'},'조건에 맞는 공간이 없습니다.'));
  }
  ctx.refresh=async(full=true)=>{
    const seq=++generation;
    try {
      const result=await Promise.all([api('GET',url),full?api('GET','/api/kiosks'):devices]);
      if (!ctx.alive() || seq!==generation) return;
      [data,devices]=result;
      online=true;
      draw();
    } catch (e) {
      if (ctx.alive() && seq===generation) { online=false; draw(); }
      throw e;
    }
  };
  const timer=setInterval(()=>ctx.refresh(false).catch(()=>{}),30000);
  ctx.cleanup.push(()=>clearInterval(timer));
  floor.onchange=query.oninput=draw;
  draw();
  main.replaceChildren(h('div',{class:'page'},
    pageHead('공간 운영','오늘 일정과 이용 상태를 30초마다 확인합니다.',
      btn('새로고침',{icon:'reload',onClick:()=>ctx.refresh().catch(e=>toast(e.message,'error'))}),
      btn('길찾기 설정',{kind:'primary',icon:'settings',onClick:settings})),
    sources,banner,h('div',{class:'photo-filters'},floor,query,count),rows));
}

async function pageRoomPhotos(main, ctx) {
  const url = '/api/room-photos';
  let data = await api('GET', url);
  if (!ctx.alive()) return;
  const floors = window.NarooMap.floors;
  const rooms = floors.flatMap(f => f.rooms.filter(r => !r.restricted).map(r => {
    const same = f.rooms.filter(t => t.name === r.name);
    const label = r.name + (same.length > 1 ? ' ' + (same.indexOf(r) + 1) : '');
    return { ...r, floor:f.id, label };
  }));
  const floor = select([['','전체 층'], ...floors.map(f => [f.id, f.id + ' · ' + f.name])], '1F', {'aria-label':'사진 관리 층'});
  const search = input({type:'search', placeholder:'공간명 검색', 'aria-label':'사진 관리 공간명'});
  const state = select([['','모든 상태'],['shown','사진 있음'],['empty','사진 없음']], '', {'aria-label':'사진 표시 상태'});
  const total = h('span',{class:'muted',role:'status'});
  const list = h('div',{class:'card photo-rows'});
  const refresh = btn('새로고침',{icon:'reload',onClick:()=>ctx.refresh().catch(e=>toast(e.message,'error'))});
  const back = btn('배치도 관리',{icon:'kiosk',onClick:()=>{location.hash='/map';}});
  const view = h('div',{class:'page'},
    pageHead('공간 사진','시설 안내 목록에 표시할 사진을 관리합니다. 저장한 사진은 모든 키오스크에 적용됩니다.',refresh,back),
    h('div',{class:'photo-filters'},floor,search,state,total),list);
  function source(room) {
    const key = room.photoKey;
    const hash = data.photos[key];
    if (hash === undefined) return room.photo;
    return hash ? url + '/' + key + '/' + hash : '';
  }
  function preview(label,src) {
    return h('div',{class:'photo-view'},src
      ? h('img',{src, alt:label+' 사진'}) : h('span',null,'사진 없음'));
  }
  async function save(room, action, version, image) {
    data = await api('PUT',url + '/' + room.photoKey,{action,version,image});
    if (!ctx.alive()) return;
    draw();
    toast(room.label + ' 사진 설정을 저장했습니다. 각 기기가 처음 화면에서 동기화합니다.');
  }
  function edit(room) {
    const version = data.version;
    const file = input({type:'file',accept:'image/jpeg,image/png,image/webp',required:true});
    const shot = preview(room.label,source(room));
    const caption = h('p',{class:'hint'},'목록에서는 사진 중앙이 보입니다. 방문객이 사진을 누르면 전체가 보입니다.');
    let image, run=0;
    file.onchange = async () => {
      const current = ++run;
      image = null;
      caption.textContent = '미리보기 준비 중…';
      try {
        const encoded = await roomThumbnail(file.files[0]);
        if (current !== run) return;
        image = encoded;
        shot.replaceChildren(h('img',{src:image,alt:'새 사진 미리보기'}));
        caption.textContent = '사진을 저장하면 전체 키오스크에 반영됩니다.';
      } catch(e) {
        if (current === run) { caption.textContent=e.message; file.value=''; shot.replaceChildren(...preview(room.label,source(room)).childNodes); }
      }
    };
    formDialog({title:room.floor + ' · ' + room.label,desc:'방문객 얼굴이나 개인정보가 없는 공간 사진을 선택하세요.',
      body:[h('div',{class:'photo-sample'},h('strong',null,room.label),shot),caption,
        field('사진 파일',file,{hint:'JPG, PNG, WebP · 12MB 이하. 축소한 사진만 서버로 전송합니다.',required:true})],
      submitText:'사진 저장',
      onSubmit:async()=>{
        if (!image) throw new Error('사진 미리보기를 확인한 후 저장하세요.');
        await save(room,'upload',version,image.split(',')[1]);
      }});
  }
  async function change(room,action,label) {
    const version = data.version;
    const text = action === 'hide' ? '모든 기기에 이름만 표시합니다. 등록한 사진은 삭제됩니다.' :
      room.photo ? '등록한 사진을 지우고 센터 기본 사진으로 되돌립니다.' : '등록한 사진을 삭제하고 공간명만 표시합니다.';
    if (!await confirmDialog({title:room.floor + ' ' + room.label + ' · ' + label,message:text,confirmText:label})) return;
    try { await save(room,action,version); } catch (e) { toast(e.message,'error'); }
  }
  function draw() {
    const normalize = s => s.toLowerCase().replace(/\s/g,'');
    const hits = rooms.filter(r => (!floor.value || r.floor === floor.value) &&
      normalize(r.label).includes(normalize(search.value)) &&
      (!state.value || !!source(r) === (state.value === 'shown')));
    total.textContent = hits.length + '곳 중 ' + hits.filter(source).length + '곳에 사진 표시';
    const rows = hits.map(r => {
      const src = source(r);
      const custom = Object.hasOwn(data.photos, r.photoKey);
      const hide = !!src && r.photo;
      const restore = custom && r.photo;
      const reset = restore ? '기본 사진 복원' : '사진 삭제';
      const title = src ? '사진 변경' : '사진 등록';
      return h('article',{class:'photo-row','aria-label':r.floor+' '+r.label},
        h('div',{class:'photo-title'}, h('span',{class:'muted'},r.floor), h('strong',null,r.label),
          pill(src ? custom ? '직접 등록' : '센터 기본' : custom ? '숨김' : '미등록', src ? custom ? 'success' : 'primary' : 'neutral', false)),
        preview(r.label,src),
        h('div',{class:'photo-actions'},
          btn(title,{icon:src?'edit':'upload',size:'sm',onClick:()=>edit(r)}),
          hide ? btn('사진 숨기기',{size:'sm',onClick:()=>change(r,'hide','사진 숨기기')}) : null,
          custom ? btn(reset,{size:'sm',onClick:()=>change(r,'reset',reset)}) : null));
    });
    list.replaceChildren(...(rows.length ? rows : [h('p',{class:'photo-empty'},'조건에 맞는 공간이 없습니다.')]));
  }
  ctx.refresh = async () => { data = await api('GET',url); if (ctx.alive()) draw(); };
  floor.onchange=state.onchange=search.oninput=draw;
  draw();
  main.replaceChildren(view);
}

/* 배치도 관리 */
async function pageWayfinding(main, ctx) {
  const maps = window.NarooMap;
  const [list, initial] = await Promise.all([api('GET', '/api/kiosks'), api('GET', '/api/exit-plan')]);
  if (!ctx.alive()) return;
  let shared = initial,
    device = list[0],
    model,
    raw,
    entries,
    exit = 0,
    mode = 'view',
    common = !device,
    needsPosition = false,
    dirty = false,
    busy = false;
  const view = h(
    'div',
    { class: 'page' },
    pageHead('배치도 관리', '기기별로 현재 위치를 정하고, 출구 정보는 모든 키오스크에 함께 적용합니다.'),
  );
  const bar = h('div', { class: 'way-bar' }),
    panel = h('div', { class: 'way-grid' }),
    sync = h('section', { class: 'card way-sync' });
  view.append(bar, panel, sync);
  main.replaceChildren(view);
  const name = (k) => (k.name || k.kioskId) + ' · ' + k.kioskId;
  function status() {
    sync.replaceChildren(
      h(
        'div',
        { class: 'way-title' },
        h('h2', null, '출구 동기화'),
        pill(shared.version ? '공통 버전 ' + shared.version : '원본 도면', 'neutral', false),
      ),
      list.length
        ? h(
            'div',
            { class: 'way-devices' },
            list.map((k) => {
              const version = k.settings?.wayfinding?.shared?.version || 0;
              const stale = version !== shared.version;
              return h(
                'div',
                null,
                h('span', null, name(k)),
                pill(
                  !k.online ? '오프라인' : stale ? '다시 불러오기' : k.settingsPending ? '수신 대기' : '설정 수신',
                  !k.online ? 'neutral' : stale || k.settingsPending ? 'warn' : 'success',
                ),
              );
            }),
          )
        : h('p', { class: 'hint' }, '등록된 기기가 없습니다. 앞으로 연결되는 기기에도 공통 출구가 적용됩니다.'),
    );
  }
  function accept(k) {
    const current = list.find((x) => x.kioskId === k.kioskId);
    if (current) Object.assign(current, k);
    else list.push(k);
    upsert(state.kiosks, k, { key: 'kioskId' });
  }
  ctx.onEvent = (type, data) => {
    if (type !== 'kioskStatus') return;
    const count = list.length;
    accept(data);
    status();
    if (list.length !== count) drawBar();
  };
  function loadFloor(id) {
    raw = maps.floors.find((f) => f.id === id);
    entries = clone(maps.applyExits(raw, shared.floors[id]).entries);
    exit = 0;
    mode = 'view';
  }
  function loadDevice(k) {
    device = k;
    dirty = false;
    needsPosition = false;
    model = k ? clone(maps.settings(k.settings?.wayfinding)) : null;
    if (model) delete model.shared;
    loadFloor(model?.floor || '1F');
  }
  async function discard() {
    return (
      !busy &&
      (!dirty ||
        (await confirmDialog({
          title: '변경 내용을 취소할까요?',
          message: '아직 저장하지 않은 변경 내용이 사라집니다.',
          confirmText: '변경 취소',
        })))
    );
  }
  function drawBar() {
    const tab = (label, next) =>
      btn(label, {
        kind: common === next ? 'primary' : 'secondary',
        attrs: { disabled: !next && !list.length },
        onClick: async () => {
          if (next === common || !(await discard())) return;
          common = next;
          loadDevice(device || list[0]);
          draw();
        },
      });
    const selector = select(
      list.map((k) => [k.kioskId, name(k)]),
      device?.kioskId,
      {
        'aria-label': '키오스크 선택',
        onchange: async (e) => {
          const k = list.find((k) => k.kioskId === e.target.value);
          if (!k || !(await discard())) {
            e.target.value = device.kioskId;
            return;
          }
          loadDevice(k);
          draw();
        },
      },
    );
    bar.replaceChildren(
      tab('기기별 위치 · 경로', false),
      tab('공통 출구 편집', true),
      common ? h('span', { class: 'hint' }, '모든 기기 · ' + list.length + '대') : selector,
    );
  }
  function locate(i) {
    exit = i;
    mode = common ? 'view' : 'path';
    draw();
  }
  function edit(next) {
    mode = mode === next ? 'view' : next;
    draw();
  }
  function changeDoor(point) {
    const chosen = raw.raw.doors
      .map(([x, y], i) => ({ i, d: Math.hypot(x - point[0], y - point[1]) }))
      .sort((a, b) => a.d - b.d)[0];
    if (chosen.d > 65) return toast('주황색으로 표시된 출입문 중심을 눌러 주세요.');
    if (entries.some((e, i) => i !== exit && e.door === chosen.i)) return toast('이미 등록된 출구입니다.');
    entries[exit].door = chosen.i;
    dirty = true;
    mode = 'view';
    draw();
  }
  async function saveCommon() {
    if (busy) return;
    const label = entries[exit].label.trim();
    if (!label) return toast('출구 이름을 입력하세요.');
    const invalid = entries.findIndex((e) => !e.label.trim());
    if (invalid >= 0) {
      locate(invalid);
      return toast('출구 이름을 확인하세요.');
    }
    if (
      !(await confirmDialog({
        title: '모든 키오스크에 출구를 적용할까요?',
        message:
          raw.id +
          '의 출구 정보가 현재 ' +
          list.length +
          '대와 이후 연결되는 기기에 반영됩니다. 각 기기의 현재 위치는 유지하며 변경된 출구의 경로 확인은 해제합니다.',
        confirmText: '전체 기기에 적용',
      }))
    )
      return;
    busy = true;
    panel.inert = bar.inert = true;
    try {
      const result = await api('PUT', '/api/exit-plan', {
        version: shared.version,
        floor: raw.id,
        exits: entries.map((e) => ({ ...e, label: e.label.trim() })),
      });
      shared = result.plan;
      result.kiosks.forEach(accept);
      dirty = false;
      mode = 'view';
      entries = clone(shared.floors[raw.id]);
      draw();
      status();
      toast('출구 정보를 저장했습니다. 각 기기가 다음 연결 시 받습니다.');
    } catch (e) {
      toast(e.message);
    } finally {
      busy = false;
      panel.inert = bar.inert = false;
    }
  }
  async function saveDevice() {
    if (busy || !device) return;
    if (needsPosition || !maps.validPoint(model.point, raw)) return toast('도면에서 실제 설치 위치를 선택하세요.');
    const currentFloor = maps.applyExits(raw, entries);
    for (const [i, r] of model.routes.entries()) {
      if (!maps.clearPath(currentFloor, model, i)) r.verified = false;
    }
    if (
      !(await confirmDialog({
        title: '배치도를 적용할까요?',
        message:
          name(device) +
          ' · ' +
          raw.id +
          '에 현장 확인한 경로 ' +
          model.routes.filter((r) => r.verified).length +
          '개를 반영합니다. 다른 기기의 설정은 유지됩니다.',
        confirmText: '저장하고 적용',
      }))
    )
      return;
    busy = true;
    panel.inert = bar.inert = true;
    try {
      const saved = await api('PUT', '/api/kiosks/' + enc(device.kioskId) + '/settings', {
        expectedExitVersion: shared.version,
        wayfinding: model,
        kiosk: {
          location:
            device.settings?.wayfinding?.floor === raw.id
              ? device.settings?.kiosk?.location || device.location || raw.id + ' ' + raw.name
              : raw.id + ' ' + raw.name,
        },
      });
      accept(saved);
      dirty = false;
      mode = 'view';
      draw();
      status();
      toast('기기별 위치와 경로를 저장했습니다.');
    } catch (e) {
      toast(e.message);
    } finally {
      busy = false;
      panel.inert = bar.inert = false;
    }
  }
  function draw() {
    drawBar();
    const f = maps.applyExits(raw, entries);
    const map = maps.plan(f, null, () => {}, false);
    const route = common ? null : model.routes[exit];
    const empty = !route?.via.length;
    const layer = common ? '' : mode === 'route' || mode === 'path' ? 'edit' : 'review';
    maps.annotate(map, f, common ? null : model, layer === 'review' ? -1 : exit, locate, layer);
    map.querySelectorAll('.fg-room').forEach((el) => {
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
    });
    if (mode === 'door') {
      map.classList.add('pick-door');
      raw.raw.doors.forEach(([x, y], i) => {
        if (entries.some((e) => e.door === i)) return;
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        for (const [key, value] of Object.entries({
          cx: x,
          cy: y,
          r: 20,
          tabindex: 0,
          role: 'button',
          'aria-label': '문 ' + (i + 1),
          class: 'way-door',
          'data-door': i,
        }))
          dot.setAttribute(key, value);
        dot.onkeydown = (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            changeDoor([x, y]);
          }
        };
        map.append(dot);
      });
    }
    map.onclick = (e) => {
      if (!['door', 'pin', 'route'].includes(mode)) return;
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(map.getScreenCTM().inverse());
      const point = [Math.round(p.x), Math.round(p.y)];
      if (mode === 'door') return changeDoor(point);
      if (!maps.validPoint(point, f)) return toast('도면 안쪽 지점을 선택하세요.');
      if (mode === 'pin') {
        model.point = point;
        needsPosition = false;
        model.routes.forEach((r) => (r.verified = false));
        mode = 'view';
      } else if (route.via.length < 40) {
        route.via.push(point);
        route.verified = false;
      } else return toast('경유점은 최대 40개입니다.');
      dirty = true;
      draw();
    };
    const floorTabs = h(
      'div',
      { class: 'way-buttons' },
      maps.floors.map((b) =>
        btn(b.id, {
          kind: b.id === raw.id ? 'primary' : 'secondary',
          onClick: async () => {
            if (b.id === raw.id) return;
            if (common) {
              if (!(await discard())) return;
              dirty = false;
              loadFloor(b.id);
            } else {
              if (
                !(await confirmDialog({
                  title: '설치 층 변경',
                  message: '현재 위치와 경유점을 다시 설정합니다. 저장하기 전까지 기기에 반영되지 않습니다.',
                  confirmText: '층 변경',
                }))
              )
                return;
              loadFloor(b.id);
              model = {
                revision: maps.revision,
                floor: b.id,
                point: [Math.round(b.box[0] + b.box[2] / 2), Math.round(b.box[1] + b.box[3] / 2)],
                routes: b.exits.map(() => ({ via: [] })),
              };
              dirty = true;
              needsPosition = true;
              mode = 'pin';
            }
            draw();
          },
        }),
      ),
    );
    const choices = h(
      'div',
      { class: 'way-buttons' },
      entries.map((e, i) =>
        btn('출구 ' + (i + 1) + (!common && maps.confirmed(f, model, i) ? ' ✓' : ''), {
          kind: i === exit ? 'primary' : 'secondary',
          onClick: () => locate(i),
        }),
      ),
    );
    const controls = h(
      'section',
      { class: 'card way-tools' },
      h('h2', null, common ? '공통 출구 · 층 선택' : '설치 위치'),
      floorTabs,
    );
    const entry = entries[exit];
    let note, summary, tag;
    if (common) {
      const title = input({
        value: entry.label,
        maxlength: 16,
        'aria-label': '출구 이름',
        oninput: (e) => {
          entry.label = e.target.value;
          dirty = true;
        },
      });
      const kind = select(
        [
          ['emergency', '비상구'],
          ['exit', '일반 출구'],
        ],
        entry.kind,
        {
          'aria-label': '출구 종류',
          onchange: (e) => {
            entry.kind = e.target.value;
            dirty = true;
            draw();
          },
        },
      );
      const angle = select(
        maps.directions.map((v, i) => [
          i,
          v + ' ' + ['오른쪽', '오른쪽 아래', '아래', '왼쪽 아래', '왼쪽', '왼쪽 위', '위', '오른쪽 위'][i],
        ]),
        entry.direction,
        {
          'aria-label': '나가는 방향',
          onchange: (e) => {
            entry.direction = Number(e.target.value);
            dirty = true;
            draw();
          },
        },
      );
      controls.append(
        choices,
        field('출구 이름', title),
        h('div', { class: 'way-pair' }, field('종류', kind), field('나가는 방향', angle)),
        btn(mode === 'door' ? '위치 선택 취소' : '출구 위치 변경', {
          kind: mode === 'door' ? 'primary' : 'secondary',
          onClick: () => edit('door'),
        }),
        btn('이 층 원본 복원', {
          onClick: () => {
            entries = maps.originalExits(raw);
            dirty = true;
            mode = 'view';
            draw();
          },
        }),
        h(
          'p',
          { class: 'hint' },
          '실제 출입문과 나가는 방향을 확인한 후 적용하세요. 현재 위치는 기기마다 따로 관리합니다.',
        ),
        btn('모든 기기에 동기화', { kind: 'primary', icon: 'send', onClick: saveCommon }),
      );
      note =
        mode === 'door' ? '주황색 원을 눌러 새 출입문을 선택하세요.' : '초록색은 비상구, 파란색은 일반 출구입니다.';
      summary =
        maps.exitName(f, exit) +
        ' · ' +
        entry.label +
        '  ' +
        maps.directions[entry.direction] +
        '  ( ' +
        f.exits[exit].join(', ') +
        ' )';
      tag = pill('전체 기기 공통', 'success');
    } else {
      const clear = maps.clearPath(f, model, exit);
      const verify = h('input', {
        type: 'checkbox',
        disabled: !clear,
        checked: clear && route.verified === true,
        onchange: (e) => {
          route.verified = e.target.checked;
          dirty = true;
          mode = 'path';
          draw();
        },
      });
      const setVia = (points) => {
        route.via = points;
        route.verified = false;
        dirty = true;
        mode = 'path';
        draw();
      };
      controls.append(
        h('p', { class: 'sub' }, '현재 위치  ·  ' + model.point.join(', ')),
        btn(mode === 'pin' ? '위치 선택 취소' : '현재 위치 변경', {
          kind: mode === 'pin' ? 'primary' : 'secondary',
          onClick: () => edit('pin'),
        }),
        h('h2', null, '출구별 경로 · ' + entry.label),
        choices,
        h(
          'div',
          { class: 'way-buttons' },
          btn('복도 따라 연결', {
            kind: 'primary',
            onClick: () => {
              const via = maps.corridorVia(f, model, exit);
              if (!via) return toast('도면에서 이어지는 복도를 찾지 못했습니다. 경유점을 직접 지정하세요.');
              setVia(via);
            },
          }),
          btn('경유점 초기화', { attrs: { disabled: empty }, onClick: () => setVia([]) }),
          btn(mode === 'route' ? '그리기 완료' : '경유점 추가', {
            kind: mode === 'route' ? 'primary' : 'secondary',
            onClick: () => edit('route'),
          }),
          btn('한 점 지우기', { attrs: { disabled: empty }, onClick: () => setVia(route.via.slice(0, -1)) }),
        ),
        h('div', { class: 'way-review' }, h('label', null, verify, ' 출구 ' + (exit + 1) + '까지 현장 동선 확인 완료')),
        h(
          'p',
          { class: 'hint' },
          !clear
            ? '벽이나 도면 경계, 겹친 점, 출구 진입 방향을 확인하세요. 경유점을 조정하면 다시 검사합니다.'
            : '도면상 연결된 경로입니다. 현장에서 대조한 경로만 확인해 주세요. 변경한 경로는 다시 확인해야 합니다.',
        ),
        btn('기기에 적용', { kind: 'primary', icon: 'send', attrs: {disabled: needsPosition}, onClick: saveDevice }),
      );
      note =
        mode === 'pin'
          ? '지도에서 설치한 지점을 누르세요.'
          : mode === 'route'
            ? '이동 순서대로 복도가 꺾이는 점을 누르세요.'
            : layer === 'edit'
              ? '선택한 출구의 경로를 편집합니다. 빨간 구간은 방문객에게 표시되지 않습니다.'
              : '복도와 출입문을 따르는 경로 초안입니다. 출구를 선택해 경유점을 확인하세요.';
      summary = layer === 'edit'
        ? '현재 위치 → ' + (empty ? '' : '경유점 ' + route.via.length + '곳 → ') + maps.exitName(f, exit)
        : '출구 ' + f.exits.length + '곳 중 현장 확인 ' + f.exits.filter((_,i) => maps.confirmed(f,model,i)).length + '곳';
      tag = layer !== 'edit' ? pill('전체 경로 미리보기', 'neutral')
        : pill(clear && route.verified ? '현장 확인' : '미확인 · 미리보기', clear && route.verified ? 'success' : 'warn');
    }
    panel.replaceChildren(
      h(
        'section',
        { class: 'card way-plan' },
        h('div', { class: 'way-title' }, h('h2', null, raw.id + ' · ' + raw.name), tag),
        h('p', null, note),
        map,
        h(
          'div',
          { class: 'way-title' },
          h('span', { class: 'sub' }, summary + (dirty ? ' · 저장 전' : '')),
          !common
            ? btn(layer === 'edit' ? '전체 경로 보기' : '선택 경로 보기', {
                size: 'sm',
                onClick: () => {
                  mode = layer === 'edit' ? 'all' : 'path';
                  draw();
                },
              })
            : null,
        ),
      ),
      controls,
    );
  }
  loadDevice(device);
  draw();
  status();
}

async function pageUpdates(main, ctx) {
  let releases = [];
  const statusBox = h('div');
  const listBox = h('div');
  const view = h('div', { class: 'page' },
    pageHead('온라인 업데이트', '선택한 기기에 새 버전을 전달하고 적용 결과를 확인합니다.',
      btn('새 버전 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadRelease(load) })),
    callout('info', ['화면(web) zip은 키오스크 앱 폴더의 ', h('code', null, 'windows\\pack-web.ps1'), '을 실행하면 만들어져요. ',
      '앱 ZIP에는 단일 파일로 게시한 ', h('code', null, 'MapoKiosk.exe'), '만 넣으세요. ', h('code', null, 'appsettings.json'), '은 넣지 않아요.']),
    section('키오스크별 적용 상태', '키오스크가 배포 버전을 받아 적용하면 "적용됨"으로 바뀌어요.', statusBox),
    section('올린 버전', '올리기만 해서는 전달되지 않아요. 배포를 눌러야 키오스크가 받아 가요.', listBox));

  async function load() {
    const [r, k] = await Promise.all([api('GET', '/api/releases'), api('GET', '/api/kiosks')]);
    if (!ctx.alive()) return;
    releases = r;
    state.kiosks = k;
    draw();
  }
  function latestFor(kioskId, kind) {
    const id = kioskId.toLowerCase();
    return releases.filter(r=>r.kind===kind && r.deployed).flatMap(r=>
      (r.rollouts?.length ? r.rollouts : [{seq:0,targets:r.targets}])
      .filter(a=>!a.targets || a.targets.some(v=>v.toLowerCase()===id)).map(a=>({...r,seq:a.seq})))
      .sort((a,b)=>b.seq-a.seq || parseTime(b.deployedAt)-parseTime(a.deployedAt))[0];
  }
  function versionCells(k, kind) {
    const cur = kind === 'web' ? k.webVersion : k.appVersion;
    const t = latestFor(k.kioskId, kind);
    if (!t) return [h('td', { class: 'mono' }, cur || '-'), h('td', { class: 'muted' }, '-'), h('td', null, pill('배포 없음', 'neutral'))];
    const applied = t.version === cur;
    const report = k.updateStatus?.id===t.id && k.updateStatus.generation===t.seq ? k.updateStatus : null;
    const status = applied ? pill('적용됨','success') : t.paused ? pill('중지됨','neutral') :
      !isOnline(k) ? pill('오프라인','warn') : report?.state==='failed' ?
        [pill('적용 실패','danger'),h('span',{class:'sub'},report.message)] :
        pill(report?.message || (k.screen==='home'?'전달 대기':'이용 종료 대기'),'warn');
    return [
      h('td', { class: 'mono' }, cur || '-'),
      h('td', { class: 'mono' }, t.version),
      h('td', null, status),
    ];
  }
  function drawStatus() {
    if (!state.kiosks.length) {
      statusBox.replaceChildren(emptyState('kiosk', '연결된 키오스크가 없어요', '키오스크가 관리 서버에 접속하면 여기에서 버전을 볼 수 있어요.'));
      return;
    }
    statusBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '키오스크별 버전 적용 상태'),
      h('thead', null,
        h('tr', null, h('th', { rowspan: 2, scope: 'col' }, '키오스크'), h('th', { colspan: 3, scope: 'colgroup' }, '화면(web)'), h('th', { colspan: 3, scope: 'colgroup' }, '앱(app)')),
        h('tr', null, ['현재 버전', '배포 버전', '상태', '현재 버전', '배포 버전', '상태'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, state.kiosks.map((k) => h('tr', null,
        h('td', null, k.name || k.kioskId, h('span', { class: 'sub' }, `${k.kioskId} · ${isOnline(k) ? '온라인' : '오프라인'}`)),
        versionCells(k, 'web'),
        versionCells(k, 'app')))))));
  }
  function deployText(r) {
    if (r.paused) return pill('중지됨','warn');
    if (!r.deployed) return pill('배포 안 함', 'neutral');
    const who = r.targets ? targetsText(r.targets) : '모든 키오스크';
    return [pill(who, 'primary', false), h('span', { class: 'sub' }, fmtDateTime(r.deployedAt))];
  }
  function drawList() {
    if (!releases.length) {
      listBox.replaceChildren(emptyState('update', '올린 버전이 없어요', '새 버전 zip을 올린 뒤 배포하면 이용이 끝난 기기부터 적용됩니다.',
        btn('새 버전 올리기', { kind: 'primary', icon: 'upload', onClick: () => uploadRelease(load) })));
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
        h('td', null, deployText(r)),
        h('td', { class: 'act' }, btn(r.deployed?'다시 배포':'배포', { size: 'sm', icon: 'send', onClick: () => deployDialog(r) }),
          r.deployed && !r.paused ? btn('중지',{size:'sm',onClick:async()=>{
            if(!await confirmDialog({title:r.version+' 배포 중지',message:'새 전달을 중지합니다. 이미 받은 기기에는 영향을 주지 않습니다.',confirmText:'배포 중지'}))return;
            try {await api('POST','/api/releases/'+enc(r.id)+'/pause',{});await load();} catch(e){toast(e.message);}
          }}):null)))))));
  }
  function draw() { drawStatus(); drawList(); }

  function deployDialog(r) {
    const picker = targetsPicker(r.deployed && r.targets ? r.targets : [], { legend: '어느 키오스크에 배포할까요?', allLabel: '모든 키오스크', someLabel: '고른 키오스크만' });
    const note = r.deployed
      ? callout('plain','선택한 기기에서 이 버전으로 변경합니다. 이전 버전을 선택하면 해당 버전으로 돌아갑니다. 중지했던 버전은 기존 대상에 대한 전달도 재개됩니다.')
      : null;
    formDialog({
      title: `${KIND_LABEL[r.kind] || r.kind} ${r.version} 배포`,
      desc: '다음 연결부터 전달하며 처음 화면에서만 적용합니다.',
      submitText: '배포하기',
      body: [picker.el, note],
      onSubmit: async () => {
        const ids = picker.value();
        await api('POST', `/api/releases/${enc(r.id)}/deploy`, { kioskIds: ids.length ? ids : null });
        toast(`${r.version} 버전을 배포했어요. 기기별 적용 상태를 확인하세요.`);
        await load();
      },
    });
  }

  ctx.refresh = load;
  ctx.onEvent = (type) => { if (type === 'kioskStatus') drawStatus(); };
  await load();
  if (!ctx.alive()) return;
  main.replaceChildren(view);
}

function uploadRelease(onDone) {
  const maxMB = maxUploadMB();
  const kindName = nextId('kind');
  const kind = radios(kindName, [['web', '화면(web)'], ['app', '앱(app)']], 'web');
  const version = input({ name: 'version', required: true, maxlength: 64, placeholder: '예: 2026.11.20-1', autocomplete: 'off' });
  const notes = textarea('', { name: 'notes', maxlength: 500, placeholder: '예: 환불 화면 문구 수정' });
  const fileInput = h('input', { type: 'file', name: 'file', required: true, accept: '.zip,application/zip,application/x-zip-compressed' });
  const zone = dropZone(fileInput, 'zip 파일을 고르거나 여기에 끌어다 놓으세요', `최대 ${maxMB}MB`);
  const bar = progressBar();
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (file) zone.querySelector('[data-sub]').textContent = `${file.name} · ${fmtBytes(file.size)}`;
  });
  formDialog({
    title: '새 버전 올리기',
    desc: '올린 뒤 목록에서 배포를 눌러야 키오스크에 전달돼요.',
    submitText: '올리기',
    body: [
      fieldset('종류', kind, h('p', { class: 'hint', style: 'margin-top:6px' }, '화면(web): zip 맨 위에 kiosk.html. 앱(app): zip 맨 위에 MapoKiosk.exe.')),
      h('div', { class: 'grid2' }, field('버전', version, { required: true, hint: '키오스크가 알려 주는 버전과 같은 모양으로 적어 주세요.' }), field('메모', notes)),
      zone, bar.el,
    ],
    onSubmit: async ({ form }) => {
      const file = fileInput.files[0];
      if (!file) throw new Error('올릴 zip 파일을 골라 주세요.');
      if (!/\.zip$/i.test(file.name)) throw new Error('zip 파일만 올릴 수 있어요.');
      if (file.size > maxMB * 1024 * 1024) throw new Error(`파일이 너무 커요. ${maxMB}MB 이하로 올려 주세요.`);
      const fd = new FormData();
      fd.append('file', file);
      fd.append('kind', form.querySelector(`input[name="${kindName}"]:checked`)?.value || 'web');
      fd.append('version', version.value.trim());
      fd.append('notes', notes.value.trim());
      try {
        await upload('/api/releases', fd, (r) => bar.set(r));
      } finally {
        bar.hide();
      }
      toast('새 버전을 올렸어요. 배포를 눌러야 키오스크에 전달돼요.');
      await onDone?.();
    },
  });
}

/* ==========================================================================
   환불 신청
   ========================================================================== */
const memberText = (m) => (typeof m === 'string' ? m : m?.masked || m?.name || '-');
const memberId = (m) => (m && typeof m === 'object' ? m.id : null);
const programText = (p) => (typeof p === 'string' ? p : p?.name || '-');
const programTerm = (p) => (p && typeof p === 'object' ? p.term : null);

/* ==========================================================================
   결제 현황 — 키오스크 카드 결제·취소 기록 (키오스크가 보내 줌)
   ========================================================================== */
const PAY_STATUS = { approved: ['결제됨', 'ok'], cancelled: ['취소됨', 'neutral'] };
async function pagePayments(main, ctx) {
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = new Date();
  const fromEl = input({ type: 'date', value: ymd(new Date(today.getFullYear(), today.getMonth(), 1)), 'aria-label': '시작일', style: 'width:auto' });
  const toEl = input({ type: 'date', value: ymd(today), 'aria-label': '종료일', style: 'width:auto' });
  let list = [];
  let filter = 'all';
  const sum = h('div', { class: 'grid2', style: 'margin-top:16px' });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '상태로 거르기', style: 'margin-top:16px' });
  const box = h('div', { style: 'margin-top:16px' });
  const reload = btn('조회', { size: 'sm', icon: 'check', onClick: () => load() });
  const view = h('div', { class: 'page' },
    pageHead('결제 현황', '카드와 모바일 상품권의 승인·취소 내역입니다. 결제 취소는 해당 키오스크의 관리자 화면에서 진행하세요.'),
    h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, fromEl, h('span', null, '~'), toEl, reload),
    sum, seg, box);

  async function load() {
    const r = await api('GET', `/api/payments?from=${enc(fromEl.value)}&to=${enc(toEl.value)}`);
    if (!ctx.alive()) return;
    list = r;
    draw();
  }
  const unconfirmed = (p) => p.status === 'approved' && p.platform && p.platformSaved === false;
  const needPlatformCancel = (p) => p.status === 'cancelled' && p.platform && p.memberSync !== 'done';
  const registrationStatus = (p) => ({
    done:'수강 취소 완료', pending:'수강 취소 응답 확인 중', waiting:'나머지 승인 취소 대기',
    unconfirmed:'수강 취소 미확인 · 짐어스 대조 필요'
  })[p.memberSync] || '짐어스 관리 프로그램에서 등록 취소';
  function draw() {
    const live = list;
    const ok = live.filter((p) => p.status === 'approved'), cx = live.filter((p) => p.status === 'cancelled');
    const total = (a) => a.reduce((s, p) => s + (p.amount || 0), 0);
    sum.replaceChildren(
      h('div', { class: 'card', style: 'padding:16px' }, h('div', { class: 'sub' }, '결제 (취소 뺀 것)'), h('b', { style: 'font-size:22px' }, fmtWon(total(ok))), h('span', { class: 'sub' }, `${ok.length}건`)),
      h('div', { class: 'card', style: 'padding:16px' }, h('div', { class: 'sub' }, '취소'), h('b', { style: 'font-size:22px' }, fmtWon(total(cx))), h('span', { class: 'sub' }, `${cx.length}건`)));
    const counts = { all: list.length, approved: list.filter((p) => p.status === 'approved').length, cancelled: list.filter((p) => p.status === 'cancelled').length, unconfirmed: list.filter(unconfirmed).length, platform: list.filter(needPlatformCancel).length };
    seg.replaceChildren(...[['all', '전체'], ['approved', '결제됨'], ['cancelled', '취소됨'], ['unconfirmed', '수납 미확인'], ['platform', '통합플랫폼 취소 필요']].map(([k, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; draw(); } }, label, h('span', { class: 'n' }, counts[k] || 0))));
    const rows = filter === 'all' ? list : filter === 'unconfirmed' ? list.filter(unconfirmed) : filter === 'platform' ? list.filter(needPlatformCancel) : list.filter((p) => p.status === filter);
    if (!rows.length) { box.replaceChildren(emptyState('pay', '결제가 없어요', '고른 기간·상태에 해당하는 결제가 없어요.')); return; }
    box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '결제 목록'),
      h('thead', null, h('tr', null, ['승인 시각', '키오스크', '회원', '내용', '금액', '승인번호 · 거래번호', '상태'].map((t, i) => h('th', { scope: 'col', class: i === 4 ? 'num' : null }, t)))),
      h('tbody', null, rows.map((p) => {
        const [label, tone] = p.cancelPending ? ['취소 상태 확인 필요', 'warn'] : PAY_STATUS[p.status] || [p.status, 'neutral'];
        return h('tr', null,
          h('td', { class: 'nowrap' }, fmtDateTime(p.approvedAt || p.receivedAt), p.cancelledAt ? h('span', { class: 'sub' }, `취소 ${fmtDateTime(p.cancelledAt)}`) : null),
          h('td', null, p.kioskName || p.kioskId, p.kioskName ? h('span', { class: 'sub' }, p.kioskId) : null),
          h('td', null, p.memberName || '-', p.memberId ? h('span', { class: 'sub mono' }, p.memberId) : null),
          h('td', null, p.item || '-', h('span', { class: 'sub' }, [p.method, p.cardName, p.installment > 1 ? `할부 ${p.installment}개월` : '일시불'].filter(Boolean).join(' · '))),
          h('td', { class: 'num' }, h('b', null, fmtWon(p.amount))),
          h('td', { class: 'mono' }, p.approvalNo || '-', p.receiptNo ? h('span', { class: 'sub' }, `${p.platform ? '거래' : '접수'} ${p.receiptNo}`) : null),
          h('td', null, pill(label, tone),
            unconfirmed(p) ? h('span', { class: 'sub' }, '통합플랫폼 수납 미확인 · 재결제 금지') :
              p.status === 'approved' && p.platform && p.platformSaved === true ? h('span', {class:'sub'}, '통합플랫폼 수납 확인') : null,
            p.platform && p.status === 'cancelled' ? h('span', { class: 'sub' }, registrationStatus(p)) : p.memberSync === 'failed' ? h('span', { class: 'sub' }, '회원 시스템 반영 실패') : null));
      })))));
  }
  ctx.refresh = load;
  ctx.onEvent = (type) => { if (type === 'payment') load(); };
  await load();
  if (!ctx.alive()) return;
  main.replaceChildren(view);
}

async function pageRefunds(main, ctx) {
  let list = [];
  let filter = 'all';
  let flashId = null;
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '상태로 거르기' });
  const box = h('div', { style: 'margin-top:16px' });
  const view = h('div', { class: 'page' },
    pageHead('환불 신청', '키오스크에서 접수한 환불 신청이에요. 처리하면서 상태를 바꾸면 키오스크에서도 볼 수 있어요.'),
    seg, box);

  async function load() {
    const r = await api('GET', '/api/refunds');
    if (!ctx.alive()) return;
    list = r;
    draw();
  }
  function draw() {
    const counts = { all: list.length };
    for (const r of list) counts[r.status] = (counts[r.status] || 0) + 1;
    seg.replaceChildren(...[['all', '전체'], ...Object.entries(REFUND_STATUS).map(([k, [l]]) => [k, l])].map(([k, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; draw(); seg.querySelector('[aria-pressed="true"]')?.focus(); } },
        label, h('span', { class: 'n' }, counts[k] || 0))));
    const rows = filter === 'all' ? list : list.filter((r) => r.status === filter);
    if (!rows.length) {
      box.replaceChildren(list.length
        ? emptyState('refund', `'${REFUND_STATUS[filter]?.[0] || filter}' 상태인 신청이 없어요`, '다른 상태를 골라 보세요.')
        : emptyState('refund', '환불 신청이 없어요', '키오스크에서 환불을 신청하면 여기에 바로 나타나요.'));
      return;
    }
    box.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('caption', { class: 'sr' }, '환불 신청 목록'),
      h('thead', null, h('tr', null, ['접수 시각', '키오스크', '회원', '프로그램', '금액', '사유 · 환불 계좌', '상태', ''].map((t, i) => h('th', { scope: 'col', class: i === 4 ? 'num' : null }, t)))),
      h('tbody', null, rows.map((r) => {
        const [label, tone] = REFUND_STATUS[r.status] || [r.status, 'neutral'];
        return h('tr', { 'data-id': r.id, class: r.id === flashId ? 'is-new' : null },
          h('td', { class: 'nowrap' }, fmtDateTime(r.receivedAt || r.createdAt), r.receiptNo ? h('span', { class: 'sub mono' }, r.receiptNo) : null),
          h('td', null, r.kioskName || r.kioskId, r.kioskName ? h('span', { class: 'sub' }, r.kioskId) : null),
          h('td', null, memberText(r.member), memberId(r.member) ? h('span', { class: 'sub mono' }, memberId(r.member)) : null),
          h('td', null, programText(r.program), programTerm(r.program) ? h('span', { class: 'sub' }, programTerm(r.program)) : null),
          h('td', { class: 'num' }, h('b', null, fmtWon(r.amount || r.fee)), r.amount && r.fee ? h('span', { class: 'sub' }, `수강료 ${fmtWon(r.fee)}`) : null, r.rule ? h('span', { class: 'sub' }, r.rule) : null),
          h('td', null, r.reason || '-', refundAccount(r) ? h('span', { class: 'sub' }, refundAccount(r)) : r.paidBy ? h('span', { class: 'sub' }, r.paidBy) : null),
          h('td', null, pill(label, tone), r.memo ? h('span', { class: 'sub' }, r.memo) : null),
          h('td', { class: 'act' }, btn('처리', { size: 'sm', icon: 'edit', fk: `rf-${r.id}`, onClick: () => process(r.id) })));
      })))));
    flashId = null;
  }
  /** 계좌 환불 신청: 은행 · 계좌 뒤 4자리 · 예금주 (통합플랫폼에 저장한 건은 계좌 전체를 보내지 않음) */
  function refundAccount(r) {
    if (!r.bank) return '';
    return [r.bank, r.accountLast4 ? `••••${r.accountLast4}` : '', r.holder].filter(Boolean).join(' · ');
  }
  function process(id) {
    const r = list.find((x) => x.id === id);
    if (!r) return;
    const name = nextId('st');
    const memo = textarea(r.memo || '', { maxlength: 500, placeholder: '예: 11/15 카드 결제 취소 완료' });
    const dl = h('dl', { class: 'kv', style: 'margin-bottom:4px' },
      h('dt', null, '접수 번호'), h('dd', { class: 'mono' }, r.receiptNo || r.localId),
      h('dt', null, '접수 시각'), h('dd', null, fmtDateTime(r.receivedAt || r.createdAt)),
      h('dt', null, '키오스크'), h('dd', null, r.kioskName || r.kioskId),
      h('dt', null, '회원'), h('dd', null, memberText(r.member), memberId(r.member) ? ` (${memberId(r.member)})` : ''),
      h('dt', null, '프로그램'), h('dd', null, programText(r.program), programTerm(r.program) ? ` · ${programTerm(r.program)}` : ''),
      h('dt', null, r.amount ? '환불 예정 금액' : '결제 금액'), h('dd', null, h('b', null, fmtWon(r.amount || r.fee)), r.amount && r.fee ? ` (수강료 ${fmtWon(r.fee)}${r.rule ? ` · ${r.rule}` : ''})` : ''),
      r.paidBy ? [h('dt', null, '결제 수단'), h('dd', null, r.paidBy)] : null,
      refundAccount(r) ? [h('dt', null, '환불 계좌'), h('dd', null, refundAccount(r), r.account ? h('span', { class: 'mono' }, ` (${r.account})`) : null)] : null,
      r.platform != null ? [h('dt', null, '통합플랫폼'), h('dd', null, r.platform ? '플랫폼에 저장됨 (짐어스에서 처리)' : '저장 안 됨 — 이 화면의 계좌로 처리')] : null,
      h('dt', null, '사유'), h('dd', null, r.reason || '-'));
    formDialog({
      title: '환불 신청 처리',
      body: [dl, fieldset('상태', radios(name, Object.entries(REFUND_STATUS).map(([k, [l]]) => [k, l]), r.status)),
        field('메모', memo, { hint: '키오스크의 신청 조회 화면에 함께 보일 수 있어요.' })],
      onSubmit: async ({ form }) => {
        const status = form.querySelector(`input[name="${name}"]:checked`)?.value || r.status;
        const u = await api('PUT', `/api/refunds/${enc(r.id)}`, { status, memo: memo.value.trim() });
        upsert(list, u);
        draw();
        focusKey(box, `rf-${r.id}`);
        toast(`상태를 '${REFUND_STATUS[status][0]}'${status === 'processing' ? '으로' : '로'} 바꿨어요.`);
      },
    });
  }

  ctx.refresh = load;
  ctx.onEvent = (type, data) => {
    if (type !== 'refund') return;
    if (!list.some((r) => r.id === data.id)) flashId = data.id;
    upsert(list, data, { front: true });
    draw();
  };
  await load();
  if (!ctx.alive()) return;
  main.replaceChildren(view);
}

/* ==========================================================================
   콤마 방명록 · 구글 스프레드시트
   ========================================================================== */
const dateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const GB_PRESETS = [['today', '오늘'], ['week', '이번 주'], ['month', '이번 달'], ['year', '최근 1년']];
function presetRange(key) {
  const now = new Date();
  const today = dateStr(now);
  if (key === 'week') { const d = new Date(now); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [dateStr(d), today]; }
  if (key === 'month') return [dateStr(new Date(now.getFullYear(), now.getMonth(), 1)), today];
  if (key === 'year') { const d = new Date(now); d.setFullYear(d.getFullYear() - 1); return [dateStr(d), today]; }
  return [today, today];
}
/** 키오스크가 보낸 값(배열·글·참거짓)을 읽기 쉬운 글로 */
function gbText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(gbText).filter(Boolean).join(', ');
  if (typeof v === 'boolean') return v ? '예' : '아니요';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
function gbKiosk(e) { return e.kioskName && e.kioskName !== e.kioskId ? e.kioskName : e.kioskId; }
/** 고정 열과 이름이 같은 문항 제목은 겹치지 않게 (서버 CSV·시트와 같은 규칙) */
const GB_FIXED = ['타임스탬프', '이름', '성별', '나이', '생년월일', '연락처', '보호자 연락처', '개인정보 동의', '키오스크', '확인 방법', '방명록 ID'];
const gbSafeTitle = (t) => (GB_FIXED.includes(t) ? `${t} (설문)` : t);
/**
 * 방명록 답 → (문항 제목 열, 칸). 그 키오스크의 지금 설문으로 id → 제목을 찾고, 없으면 기본 설문 제목, 그것도 없으면 id.
 * answers가 없는 예전 방명록은 want·wish·day·rental을 씀. 서버의 CSV·시트 열 만들기와 같은 규칙.
 */
function gbAnswerTable(list) {
  const titles = [];
  const seen = new Set();
  const cells = list.map((e) => {
    const survey = surveyOf(e.kioskId);
    const answers = e.answers && typeof e.answers === 'object' && !Array.isArray(e.answers)
      ? Object.entries(e.answers)
      : [['want', e.want], ['wish', e.wish], ['day', e.day], ['rental', e.rental]];
    const map = new Map();
    const put = (title, text) => {
      if (!seen.has(title)) { seen.add(title); titles.push(title); }
      const prev = map.get(title);
      map.set(title, prev ? (text ? `${prev}, ${text}` : prev) : text);
    };
    for (const q of survey) put(gbSafeTitle(q.title || q.id), gbText(answers.find(([id]) => id === q.id)?.[1]));
    for (const [id, v] of answers) {
      if (survey.some((q) => q.id === id)) continue;
      const text = gbText(v);
      if (text) put(gbSafeTitle(DEFAULT_SURVEY.find((q) => q.id === id)?.title || id), text);
    }
    return map;
  });
  return { titles, cells };
}
function gbVia(e) {
  if (e.via === 'card') return e.cardType === 'group' ? '회원증 (활동단)' : e.cardType === 'comma' ? '회원증 (콤마 간편)' : '회원증';
  if (e.via === 'phone') return '전화번호';
  return e.via || '';
}
/** 64가지 문자 × 32자 = 192비트 무작위 토큰 (http 주소에서도 쓸 수 있는 crypto.getRandomValues) */
function newToken() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => abc[b & 63]).join('');
}
const TOKEN_LINE = /^const TOKEN = '.*';$/m;
let appsScriptCache = null;
async function loadAppsScript() {
  if (appsScriptCache) return appsScriptCache;
  const res = await fetch('google-sheets/Code.gs', { cache: 'no-store' });
  if (!res.ok) throw new Error('Apps Script 코드를 불러오지 못했어요.');
  appsScriptCache = await res.text();
  return appsScriptCache;
}
function sheetsState(st) {
  if (!st) return ['불러오는 중', 'neutral'];
  if (!st.webAppUrl || !st.hasToken) return ['연결 안 됨', 'neutral'];
  if (!st.enabled) return ['꺼짐', 'neutral'];
  if (st.lastError) return ['오류', 'danger'];
  if (st.pending > 0) return [`보낼 것 ${st.pending}건`, 'warn'];
  return ['사용 중', 'success'];
}

async function pageGuestbook(main, ctx) {
  let [from, to] = presetRange('today');
  let preset = 'today';
  let list = [];
  let status = null;
  let flashId = null;

  const fromIn = input({ type: 'date', value: from, required: true });
  const toIn = input({ type: 'date', value: to, required: true });
  const presetSeg = h('div', { class: 'seg', role: 'group', 'aria-label': '빠른 기간' });
  const countEl = h('p', { class: 'gb-count', role: 'status' });
  const csvLink = h('a', { class: 'btn btn-secondary', download: '' }, icon('download'), h('span', null, 'CSV 내려받기'));
  const syncBox = h('section', { class: 'card sync-card', 'aria-label': '구글 스프레드시트 자동 전송' });
  const tableBox = h('div');
  const filterForm = h('form', { class: 'card gb-filter' },
    h('div', { class: 'gb-dates' },
      field('시작 날짜', fromIn), h('span', { class: 'gb-tilde', 'aria-hidden': 'true' }, '~'), field('끝 날짜', toIn),
      h('button', { class: 'btn btn-primary', type: 'submit' }, '조회')),
    presetSeg,
    h('div', { class: 'gb-right' }, countEl, csvLink));
  filterForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (fromIn.value > toIn.value) { toast('끝 날짜가 시작 날짜보다 빨라요.', 'error'); toIn.focus(); return; }
    from = fromIn.value; to = toIn.value; preset = null;
    drawPresets();
    load().catch((ex) => toast(ex.message, 'error'));
  });

  const view = h('div', { class: 'page' },
    pageHead('콤마 방명록', '키오스크에서 남긴 청소년자유공간 콤마 방명록이에요. 동의서의 보유기간에 맞춰 1년이 지나면 자동으로 지워져요.'),
    syncBox, filterForm, tableBox);

  function drawPresets() {
    presetSeg.replaceChildren(...GB_PRESETS.map(([k, label]) => h('button', {
      type: 'button', 'aria-pressed': String(preset === k),
      onclick: () => {
        preset = k;
        [from, to] = presetRange(k);
        fromIn.value = from; toIn.value = to;
        drawPresets();
        load().catch((ex) => toast(ex.message, 'error'));
      },
    }, label)));
  }
  const inRange = (e) => { const d = isoToDateInput(e.createdAt); return d >= from && d <= to; };

  async function load() {
    // 키오스크별 설문(문항 id → 제목)도 함께 읽음
    const [r, kiosks] = await Promise.all([api('GET', `/api/guestbook?from=${enc(from)}&to=${enc(to)}`), api('GET', '/api/kiosks').catch(() => null)]);
    if (!ctx.alive()) return;
    list = r;
    if (kiosks) state.kiosks = kiosks;
    drawTable();
  }
  async function loadStatus() {
    try {
      const prevPending = status?.pending;
      status = await api('GET', '/api/integrations/google-sheets');
      if (!ctx.alive()) return;
      drawSync();
      // 뒤에서 보내기가 끝났으면 줄마다 붙은 '시트 대기' 표시도 새로
      if (prevPending != null && status.pending < prevPending && list.some((e) => !e.syncedAt)) await load();
    } catch { /* 다음에 다시 */ }
  }
  function drawTable() {
    countEl.replaceChildren(h('b', null, `${list.length}건`), ` · ${from === to ? fmtDate(`${from}T00:00:00`) : `${fmtDate(`${from}T00:00:00`)} – ${fmtDate(`${to}T00:00:00`)}`}`);
    csvLink.setAttribute('href', `/api/guestbook.csv?from=${enc(from)}&to=${enc(to)}`);
    if (!list.length) {
      tableBox.replaceChildren(emptyState('book', '이 기간에 남긴 방명록이 없어요', '키오스크의 "콤마 · 활동실" 메뉴에서 방명록을 남기면 여기에 바로 나타나요. 다른 기간을 골라 볼 수도 있어요.'));
      return;
    }
    const showSync = status?.enabled;
    const { titles, cells } = gbAnswerTable(list);
    tableBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', { class: 'table gb-table' },
      h('caption', { class: 'sr' }, '콤마 방명록 목록'),
      h('thead', null, h('tr', null,
        ['타임스탬프', '이름', '성별', '나이', '연락처', '보호자 연락처'].map((t, i) => h('th', { scope: 'col', class: i === 3 ? 'num' : null }, t)),
        titles.map((t) => h('th', { scope: 'col', class: 'q', title: t }, t)),
        h('th', { scope: 'col' }, '키오스크'))),
      h('tbody', null, list.map((e, i) => h('tr', { 'data-id': e.id, class: e.id === flashId ? 'is-new' : null },
        h('td', { class: 'nowrap' }, fmtDateTime(e.createdAt),
          showSync && !e.syncedAt ? h('span', { class: 'sub' }, pill('시트 대기', 'warn', false)) : null),
        h('td', { class: 'nowrap' }, e.name || '-', e.birth ? h('span', { class: 'sub mono' }, e.birth) : null),
        h('td', { class: 'nowrap' }, e.gender || '-'),
        h('td', { class: 'num' }, e.age ?? '-'),
        h('td', { class: 'nowrap mono' }, e.phone || '-', gbVia(e) ? h('span', { class: 'sub' }, gbVia(e)) : null),
        h('td', { class: 'nowrap mono' }, e.guardianPhone || '-'),
        titles.map((t) => h('td', { class: 'q' }, cells[i].get(t) || '-')),
        h('td', null, gbKiosk(e), e.kioskName && e.kioskName !== e.kioskId ? h('span', { class: 'sub' }, e.kioskId) : null)))))));
    flashId = null;
  }
  function drawSync() {
    const [label, tone] = sheetsState(status);
    const st = status || {};
    const facts = h('dl', { class: 'sync-facts' },
      h('div', null, h('dt', null, '마지막 전송'), h('dd', null, st.lastSyncAt ? `${fmtDateTime(st.lastSyncAt)} (${agoText(st.lastSyncAt)})` : '아직 없음')),
      h('div', null, h('dt', null, '대기'), h('dd', null, `${st.pending ?? 0}건`)),
      st.nextRetryAt ? h('div', null, h('dt', null, '다시 보낼 때'), h('dd', null, fmtTime(st.nextRetryAt))) : null);
    const syncBtn = btn('지금 보내기', { kind: 'primary', size: 'sm', icon: 'send', onClick: syncNow });
    if (!st.enabled) syncBtn.disabled = true;
    syncBox.replaceChildren();
    add(syncBox, [ // add()는 null을 건너뜀 (replaceChildren은 null을 "null" 글자로 넣음)
      h('div', { class: 'sync-head' },
        h('div', { class: 'sync-title' }, h('span', { class: 'sync-ico' }, icon('sheet')),
          h('div', null, h('h2', null, '구글 스프레드시트 자동 전송'),
            h('p', { class: 'muted' }, st.enabled ? '새 방명록을 30초 안에 시트로 보내요.' : '켜면 새 방명록을 구글 스프레드시트에 자동으로 한 줄씩 붙여요.'))),
        pill(label, tone)),
      facts,
      st.lastError ? callout('danger', ['마지막 오류: ', st.lastError, st.lastErrorAt ? ` (${fmtDateTime(st.lastErrorAt)})` : '']) : null,
      h('div', { class: 'page-actions' },
        syncBtn,
        btn('연결 설정', { size: 'sm', icon: 'settings', onClick: () => sheetsDialog(status, async () => { await loadStatus(); drawTable(); }) }))]);
  }
  async function syncNow(e) {
    const b = e.currentTarget;
    setBusy(b, true);
    try {
      const r = await api('POST', '/api/integrations/google-sheets/sync');
      toast(r.message, r.ok ? 'success' : 'error');
    } catch (ex) {
      toast(ex.message, 'error');
    }
    await loadStatus();
    await load().catch(() => {});
  }

  ctx.refresh = async () => { await Promise.all([load(), loadStatus()]); };
  ctx.onEvent = (type, data) => {
    if (type !== 'guestbook') return;
    if (status) status = { ...status, pending: (status.pending || 0) + (data.syncedAt ? 0 : 1) };
    if (inRange(data) && !list.some((x) => x.id === data.id)) {
      list.unshift(data);
      flashId = data.id;
      drawTable();
    }
    drawSync();
  };
  const timer = setInterval(loadStatus, 10_000);
  ctx.cleanup.push(() => clearInterval(timer));

  drawPresets();
  await Promise.all([load(), loadStatus()]);
  if (!ctx.alive()) return;
  drawSync();
  drawTable();
  main.replaceChildren(view);
}

/** 구글 스프레드시트 연결 설정 (설치 순서 + Apps Script 코드 + 주소·토큰) */
async function sheetsDialog(st, onSaved) {
  st = st || {};
  let code = '';
  try { code = await loadAppsScript(); } catch (e) { code = `// ${e.message}`; }
  let token = '';
  const codeEl = h('code', null, code);
  const codeView = () => (token ? code.replace(TOKEN_LINE, `const TOKEN = '${token}';`) : code);
  const copyCode = btn('코드 복사', { size: 'sm', icon: 'copy', onClick: async () => toast(await copyText(codeView()) ? (token ? '새 토큰이 들어간 코드를 복사했어요.' : '코드를 복사했어요. TOKEN 줄을 꼭 바꿔 주세요.') : '복사하지 못했어요. 코드를 직접 골라 복사해 주세요.', 'info') });

  const enabled = switchBox('구글 스프레드시트로 자동 전송', st.enabled);
  const url = input({ type: 'url', value: st.webAppUrl || '', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', spellcheck: 'false' });
  const tokenIn = input({ type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: st.hasToken ? '저장되어 있어요 · 바꿀 때만 입력' : "'토큰 새로 만들기'를 눌러 주세요" });
  const tokenNote = h('div', { hidden: true });
  const genBtn = btn('토큰 새로 만들기', { size: 'sm', icon: 'key', onClick: () => {
    token = newToken();
    tokenIn.type = 'text';
    tokenIn.value = token;
    codeEl.textContent = codeView();
    tokenNote.hidden = false;
    tokenNote.replaceChildren(callout('warn', [
      '새 토큰을 만들었어요. 저장하면 다시 볼 수 없어요. ',
      'Apps Script 코드의 TOKEN에 이 값을 넣어야 해요. 위 코드에는 이미 들어가 있으니 "코드 복사"로 다시 붙여 넣고 새 버전으로 배포해 주세요.',
      h('div', { style: 'margin-top:8px' }, btn('토큰만 복사', { size: 'sm', icon: 'copy', onClick: async () => toast(await copyText(token) ? '토큰을 복사했어요.' : '복사하지 못했어요.', 'info') })),
    ]));
  } });
  tokenIn.addEventListener('input', () => {
    const v = tokenIn.value.trim();
    token = /^[A-Za-z0-9_-]{12,200}$/.test(v) ? v : '';
    codeEl.textContent = codeView();
  });
  const testOut = h('p', { class: 'test-out', role: 'status', hidden: true });
  const testBtn = btn('저장하고 시험 한 줄 보내기', { size: 'sm', icon: 'send' });

  const values = () => ({ enabled: enabled.input.checked, webAppUrl: url.value.trim(), token: tokenIn.value.trim() });
  async function save() {
    const saved = await api('PUT', '/api/integrations/google-sheets', values());
    if (tokenIn.value) { tokenIn.value = ''; tokenIn.type = 'password'; tokenIn.placeholder = '저장되어 있어요 · 바꿀 때만 입력'; }
    return saved;
  }
  testBtn.addEventListener('click', async () => {
    testOut.hidden = false;
    testOut.className = 'test-out';
    testOut.textContent = '보내는 중이에요…';
    setBusy(testBtn, true);
    try {
      await save();
      const r = await api('POST', '/api/integrations/google-sheets/test');
      testOut.className = `test-out ${r.ok ? 'is-ok' : 'is-error'}`;
      testOut.textContent = r.message;
      await onSaved?.();
    } catch (ex) {
      testOut.className = 'test-out is-error';
      testOut.textContent = ex.message;
    } finally {
      setBusy(testBtn, false);
    }
  });

  const steps = h('ol', { class: 'steps' },
    h('li', null, '구글 드라이브에서 새 ', h('b', null, '스프레드시트'), '를 만들어요. (예: 콤마 방명록 2026)'),
    h('li', null, '메뉴에서 ', h('b', null, '확장 프로그램 > Apps Script'), '를 열어요.'),
    h('li', null, '원래 있던 코드를 모두 지우고 아래 코드를 붙여 넣어요.'),
    h('li', null, '코드 맨 위의 ', h('code', null, 'TOKEN'), ' 값을 아래 보안 토큰과 똑같이 바꾸고 저장해요. "토큰 새로 만들기"를 누르면 코드에 자동으로 들어가요.'),
    h('li', null, h('b', null, '배포 > 새 배포'), ' > 유형: ', h('b', null, '웹 앱'), ', 다음 사용자 인증 정보로 실행: ', h('b', null, '나'), ', 액세스 권한: ', h('b', null, '모든 사용자'), ' → 배포. 처음에는 권한 승인 창에서 허용해요.'),
    h('li', null, '나온 ', h('b', null, '웹 앱 URL'), '(…/exec)을 아래 웹 앱 주소에 붙여 넣고, 자동 전송을 켜고 저장해요.'),
    h('li', null, '"저장하고 시험 한 줄 보내기"로 시트에 줄이 붙는지 확인해요.'));

  formDialog({
    title: '구글 스프레드시트 연결',
    desc: '구글 Apps Script 웹 앱으로 방명록을 시트에 붙여요. 구글 클라우드 설정은 필요 없어요.',
    size: 'dlg-lg',
    body: [
      fieldset('설치 순서', steps,
        h('p', { class: 'hint' }, '코드를 고친 뒤에는 배포 > 배포 관리 > 수정 > 버전: 새 버전으로 다시 배포해야 반영돼요.'),
        callout('warn', '전에 붙여 넣은 코드가 있다면 아래 새 코드(버전 2)로 바꾸고 새 버전으로 다시 배포해 주세요. 새 코드는 열 이름으로 맞춰 쓰기 때문에 설문 문항이 바뀌어도 줄이 어긋나지 않아요. 예전 코드로는 보내지 않고 오류로 알려 드려요.')),
      fieldset('Apps Script 코드',
        h('div', { class: 'code-head' }, h('span', { class: 'hint' }, 'server\\google-sheets\\Code.gs 와 같은 코드예요.'), copyCode),
        h('pre', { class: 'code-block', tabindex: '0', 'aria-label': 'Apps Script 코드' }, codeEl)),
      fieldset('연결',
        enabled.el,
        h('div', { class: 'form', style: 'margin-top:12px' },
          field('웹 앱 주소', url, { hint: 'https://script.google.com/macros/s/…/exec 모양이에요.' }),
          h('div', { class: 'field' },
            h('label', { for: tokenIn.id || (tokenIn.id = nextId()) }, '보안 토큰 (새 값만)'),
            h('div', { class: 'input-row' }, tokenIn, genBtn),
            h('p', { class: 'hint' }, '서버에만 저장되고 이 화면에 다시 보이지 않아요. 영문·숫자·-·_ 12자 이상.')),
          tokenNote,
          h('div', { class: 'test-row' }, testBtn, testOut))),
    ],
    onSubmit: async () => {
      if (enabled.input.checked && !url.value.trim()) throw new Error('웹 앱 주소를 넣어 주세요.');
      await save();
      toast(enabled.input.checked ? '구글 스프레드시트 연결을 저장했어요. 밀린 방명록을 곧 보내요.' : '구글 스프레드시트 연결을 저장했어요. 자동 전송은 꺼져 있어요.');
      await onSaved?.();
    },
  });
}

/* ==========================================================================
   직원 호출
   ========================================================================== */
async function pageCalls(main, ctx) {
  const notifyBox = h('section', { class: 'card notify-card', 'aria-label': '알림 받기' });
  const listBox = h('div');
  const view = h('div', { class: 'page' },
    pageHead('직원 호출', '키오스크에서 직원을 부르면 바로 여기에 떠요. 도와드린 뒤 "확인 처리"를 눌러 주세요.'),
    notifyBox, listBox);

  function notifyState() {
    if (!notifySupported()) {
      return ['이 주소(http)에서는 브라우저 알림을 쓸 수 없어요. 이 페이지를 열어 두면 소리로 알려 드려요. 사무실 PC에는 직원 알림 앱을 쓰거나, 서버 PC에서 http://localhost:5300 으로 열어 주세요.', false];
    }
    if (Notification.permission === 'granted') return ['이 PC에서 브라우저 알림을 받고 있어요. 소리도 함께 울려요.', false];
    if (Notification.permission === 'denied') return ['브라우저에서 알림을 막아 두었어요. 주소창 왼쪽의 사이트 정보 아이콘에서 알림을 허용해 주세요.', false];
    return ['브라우저 알림이 꺼져 있어요. 켜 두면 다른 창을 보고 있어도 알려 드려요.', true];
  }
  function drawNotify() {
    const [text, canAsk] = notifyState();
    notifyBox.replaceChildren(
      h('div', { class: 'state' }, icon('bell'), h('span', null, text)),
      h('div', { class: 'page-actions' },
        btn('소리 들어 보기', { icon: 'volume', onClick: () => { unlockAudio(); setTimeout(() => { if (!beep()) toast('소리를 낼 수 없어요. 브라우저 소리 설정을 확인해 주세요.', 'error'); }, 60); } }),
        btn('이 PC에서 알림 받기', { kind: canAsk ? 'primary' : 'secondary', icon: 'bell', onClick: askPermission })));
  }
  async function askPermission() {
    unlockAudio();
    if (!notifySupported()) { toast('이 주소에서는 브라우저 알림을 쓸 수 없어요. 소리 알림은 이 페이지가 열려 있으면 울려요.', 'info'); return; }
    if (Notification.permission === 'granted') { toast('이미 알림을 받고 있어요.', 'info'); return; }
    try {
      const p = await Notification.requestPermission();
      toast(p === 'granted' ? '이 PC에서 알림을 받아요.' : '알림을 허용하지 않았어요.', p === 'granted' ? 'success' : 'info');
    } catch { toast('알림 권한을 요청하지 못했어요.', 'error'); }
    drawNotify();
  }
  function timeSub(iso) { return isToday(iso) ? agoText(iso) : fmtDate(iso); }
  function callItem(c) {
    const open = !c.ackAt;
    return h('li', { class: `card call${open ? ' is-open' : ''}`, 'data-id': c.id },
      h('div', { class: 'call-time' }, h('strong', null, fmtTime(c.createdAt)), h('span', { 'data-ago': c.createdAt }, timeSub(c.createdAt))),
      h('div', { class: 'call-main' },
        h('h3', null, c.kioskName || c.kioskId, c.location ? h('span', { class: 'muted' }, ` · ${c.location}`) : null),
        h('p', null, c.message || '직원 호출'),
        h('div', { class: 'meta' },
          c.service ? pill(`메뉴: ${menuLabel(c.service)}`, 'primary', false) : null,
          c.screen ? pill(`화면: ${SCREEN_LABEL[c.screen] || c.screen}`, 'neutral', false) : null)),
      h('div', { class: 'call-side' }, open
        ? [pill('확인 전', 'warn'), btn('확인 처리', { kind: 'primary', size: 'sm', icon: 'check', fk: `ack-${c.id}`, onClick: (e) => ack(c.id, e.currentTarget) })]
        : [pill('확인함', 'success'), h('span', { class: 'who' }, `${c.ackBy || '-'} · ${fmtTime(c.ackAt)}`)]));
  }
  function draw() {
    if (!state.calls.length) {
      listBox.replaceChildren(emptyState('bell', '직원 호출이 없어요', '키오스크에서 "직원 호출"을 누르면 여기에 바로 떠요.'));
      return;
    }
    const open = state.calls.filter((c) => !c.ackAt).length;
    listBox.replaceChildren(
      h('div', { class: 'section-head' }, h('h2', null, '최근 호출'), h('p', null, open ? `확인 전 ${open}건` : '모두 확인했어요')),
      h('ul', { class: 'calls' }, state.calls.map(callItem)));
  }
  async function ack(id, button) {
    setBusy(button, true);
    try {
      const c = await api('POST', `/api/staff-calls/${enc(id)}/ack`, { by: '관리 웹' });
      upsert(state.calls, c);
      updateBadge();
      draw();
      toast(c.ackBy === '관리 웹' ? '확인 처리했어요.' : `${c.ackBy}님이 이미 확인했어요.`);
    } catch (e) {
      setBusy(button, false);
      toast(e.message, 'error');
    }
  }

  ctx.refresh = async () => { await loadCalls(); if (ctx.alive()) draw(); };
  ctx.onEvent = (type) => { if (type === 'staffCall' || type === 'staffCallAck') draw(); };
  const timer = setInterval(() => {
    for (const el of $$('[data-ago]', listBox)) el.textContent = timeSub(el.getAttribute('data-ago'));
  }, 5000);
  ctx.cleanup.push(() => clearInterval(timer));

  await loadCalls();
  if (!ctx.alive()) return;
  drawNotify();
  draw();
  main.replaceChildren(view);
}

/* ==========================================================================
   설정
   ========================================================================== */
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* 아래 방법으로 */ }
  const ta = h('textarea', { class: 'sr', readonly: true });
  ta.value = text;
  document.body.append(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

async function pageSettings(main, ctx) {
  await loadServerInfo();
  if (!ctx.alive()) return;
  const info = state.serverInfo || {};
  const isLocal = isLocalHost();
  const addr = location.origin;

  const addrCard = h('section', { class: 'card card-pad' },
    h('h2', null, '서버 주소'),
    h('p', { class: 'muted' }, '키오스크 앱과 직원 알림 앱의 서버 주소 칸에 이 주소를 넣어 주세요.'),
    h('div', { class: 'addr' }, h('span', { class: 'code' }, addr),
      btn('복사', { size: 'sm', icon: 'copy', onClick: async () => toast(await copyText(addr) ? '주소를 복사했어요.' : '복사하지 못했어요. 직접 골라 복사해 주세요.', 'info') })),
    isLocal ? callout('warn','이 주소는 관리 서버 PC에서만 사용할 수 있습니다. 다른 기기에는 HTTPS로 연결되는 관리 서버 주소를 입력하세요.') : null);

  const keyCard = h('section', { class: 'card card-pad' },
    h('h2', null, '기기 인증 키 (DeviceKey)'),
    h('p', null, 'DeviceKey는 관리 서버 폴더의 ', h('span', { class: 'code' }, 'appsettings.json'), '에 있어요. 키오스크와 직원 알림 앱은 이 값을 알아야 서버에 연결할 수 있어요.'),
    h('p', { class: 'muted' }, '바꾼 뒤에는 관리 서버를 다시 시작하고, 모든 키오스크와 직원 알림 앱에도 같은 값을 넣어 주세요. 보안을 위해 이 화면에는 값을 보여 주지 않아요.'),
    info.deviceKeyIsDefault ? callout('danger', '24자 이상의 새 기기 인증 키를 설정해 주세요.') : callout('plain', '기기 인증 키가 설정되어 있어요.', 'check'));

  const cur = input({ type: 'password', autocomplete: 'current-password', required: true });
  const next = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8, maxlength: 128 });
  const again = input({ type: 'password', autocomplete: 'new-password', required: true, minlength: 8, maxlength: 128 });
  const err = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit' }, '비밀번호 바꾸기');
  const pwForm = h('form', { class: 'form' },
    field('지금 비밀번호', cur, { required: true }),
    field('새 비밀번호', next, { required: true, hint: '8자 이상' }),
    field('새 비밀번호 확인', again, { required: true }),
    err, h('div', null, submit));
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    if (next.value !== again.value) { err.textContent = '새 비밀번호 두 칸이 서로 달라요.'; err.hidden = false; again.focus(); return; }
    setBusy(submit, true);
    try {
      await api('POST', '/api/auth/password', { current: cur.value, next: next.value });
      pwForm.reset();
      toast('비밀번호를 바꿨어요. 다른 PC에서 로그인한 곳은 로그아웃돼요.');
    } catch (ex) {
      err.textContent = ex.message;
      err.hidden = false;
    } finally {
      setBusy(submit, false);
    }
  });
  const pwCard = h('section', { class: 'card card-pad' }, h('h2', null, '관리 웹 비밀번호 변경'), pwForm);

  const dataCard = h('section', { class: 'card card-pad' },
    h('h2', null, '데이터 백업'),
    h('p', null, '키오스크 목록, 광고, 환불 신청, 콤마 방명록, 직원 호출, 올린 버전, 연동 설정, 비밀번호는 모두 data 폴더에 있어요. 이 폴더를 통째로 복사하면 백업돼요.'),
    h('p', { class: 'hint' }, '콤마 방명록은 동의서의 보유기간에 맞춰 1년이 지나면 자동으로 지워져요.'),
    h('div', { class: 'addr' }, h('span', { class: 'code', style: 'font-size:14px' }, info.dataFolder || 'data')),
    h('p', { class: 'hint' }, `관리 서버 ${info.version || ''} · 한 번에 올릴 수 있는 파일 크기 ${maxUploadMB()}MB`));

  main.replaceChildren(h('div', { class: 'page' },
    pageHead('설정', '관리 서버 연결 정보와 관리 웹 비밀번호를 다뤄요.'),
    h('div', { class: 'settings-grid' }, h('div', { style: 'display:flex;flex-direction:column;gap:16px' }, addrCard, keyCard), h('div', { style: 'display:flex;flex-direction:column;gap:16px' }, pwCard, dataCard))));
}

/* ==========================================================================
   시작
   ========================================================================== */
async function boot() {
  try {
    const me = await api('GET', '/api/auth/me', undefined, { quiet: true });
    if (me?.mustChangePassword) renderPasswordChange();
    else await startApp();
  } catch (e) {
    if (e.status === 401) { renderLogin(); return; }
    $('#app').replaceChildren(h('div', { class: 'auth' }, h('div', { class: 'card auth-card' },
      logoImg('auth-logo'), h('h1', null, '관리 서버에 연결하지 못했어요'), h('p', null, e.message),
      btn('다시 시도', { kind: 'primary', icon: 'reload', onClick: boot }))));
  }
}
boot();
