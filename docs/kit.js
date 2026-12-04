/* 디자인 킷 화면 (#kit) — 실제 kit CSS·단계 렌더러를 그대로 불러 미리보기를 만듭니다 */
(function (global) {
  'use strict';
  const D = (global.KioskDocs = global.KioskDocs || {});

  const CSS = `
.kit-prev { margin: 12px 0 8px; padding: 20px; border-radius: 16px; background: var(--stage); overflow-x: auto; }
.kit-prev > .kk { width: max-content; }
.kk.kit-scope { font-family: var(--font); font-size: 14px; line-height: 1.5; color: var(--fg); letter-spacing: normal; user-select: text; }
.sw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.sw { min-width: 0; padding: 10px; border-radius: 14px; background: var(--panel); border: 1px solid var(--line); }
.sw > span { display: block; height: 54px; border-radius: 9px; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .08); }
.sw b { display: block; margin-top: 8px; font-size: 13px; }
.sw code, .sw small { display: block; font-family: var(--mono); font-size: 11.5px; color: var(--muted); overflow-wrap: anywhere; }
.type-row { display: flex; align-items: baseline; gap: 16px; padding: 10px 0; border-bottom: 1px solid var(--line); min-width: 0; }
.type-row code { flex: none; width: 150px; font-family: var(--mono); font-size: 12px; color: var(--muted); }
.type-row span { min-width: 0; font-weight: 800; letter-spacing: -0.03em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ico-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 8px; }
.ico-grid div { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 12px 6px; border-radius: 12px; background: var(--panel); border: 1px solid var(--line); font-family: var(--mono); font-size: 11px; color: var(--muted); min-width: 0; overflow-wrap: anywhere; text-align: center; }
.ico-grid .kk-ico { width: 28px; height: 28px; color: var(--fg); }
.ico-grid .ill { width: 56px; height: 56px; }
.ico-grid .ill svg { width: 100%; height: 100%; }`;

  // rgb(…) 와 color(srgb 0–1 …) 둘 다 처리 (color-mix 결과는 후자로 나옴)
  const toHex = (c) => {
    const m = c.match(/\d*\.?\d+/g);
    if (!m) return c;
    const k = c.startsWith('color(') ? 255 : 1;
    return '#' + m.slice(0, 3).map((n) => Math.round(+n * k).toString(16).padStart(2, '0')).join('').toUpperCase();
  };

  D.kit = function (el, { kiosk, cfg }) {
    if (!document.getElementById('kit-css')) { const s = document.createElement('style'); s.id = 'kit-css'; s.textContent = CSS; document.head.append(s); }
    const { h, icon, ui, steps } = KioskKit;
    const brand = kiosk.root.style.getPropertyValue('--kk-brand') || '#2F55E4';
    const scope = (...kids) => h('div', { class: 'kk kk--inline kit-scope', '--kk-brand': brand }, kids);
    const prev = (zoom, width, ...kids) => h('div', { class: 'kit-prev' }, h('div', { class: 'kk kk--inline', style: `zoom:${zoom}; width:${width}px`, '--kk-brand': brand }, kids));
    const data = {};
    const api = { kiosk, adapter: {}, h, icon, val: KioskKit.val, get: (f) => data[f], set: (f, v) => { data[f] = v; }, setNextEnabled() {}, setNextLabel() {}, beforeNext() {}, next() {}, back() {}, home() {}, toast() {}, busy: (p) => p };
    const ctx = { data, member: { name: '김하늘', masked: '김*늘' }, service: cfg.services[0] };

    el.innerHTML = `
<p class="eyebrow">KioskKit · Design kit</p>
<h1>디자인 킷</h1>
<p class="lead">토큰 파일 하나와 컴포넌트 CSS 하나로 이루어져 있습니다. 브랜드 색만 바꾸면 버튼·선택 테두리·일러스트 톤이 함께 바뀌고, 다른 기관이나 다른 용도(도서관 대출, 행사 체크인 등)에도 같은 부품을 그대로 씁니다. 아래 미리보기는 실제 키오스크와 같은 코드로 그린 것입니다.</p>
<h2>색</h2><div id="kitColors"></div>
<h2>글자 크기</h2><p>1080×1920 캔버스 기준 px입니다. 3m 떨어진 곳에서 읽히는 질문(72)과 팔 길이에서 읽는 설명(28) 두 거리를 기준으로 잡았습니다. 큰 글씨 모드에서는 모두 약 1.15–1.2배.</p><div id="kitType"></div>
<h2>간격 · 모서리 · 터치</h2>
<div class="tbl"><table><thead><tr><th>토큰</th><th>값</th><th>쓰는 곳</th></tr></thead><tbody>
<tr><td><code>--kk-s1 … s7</code></td><td>8 · 16 · 24 · 32 · 48 · 64 · 96</td><td>8 배수 간격</td></tr>
<tr><td><code>--kk-r-sm / r / r-lg</code></td><td>20 · 32 · 44</td><td>키패드 · 버튼과 옵션 · 메뉴 타일</td></tr>
<tr><td><code>--kk-touch</code></td><td>120</td><td>주요 버튼 최소 높이 (키패드 118, 칩 96)</td></tr>
<tr><td><code>--kk-ad-h</code></td><td>490</td><td>상단 광고 높이 = 센터 배너 1080×490 원본 비율 (낮은 화면 모드에서 0)</td></tr>
<tr><td><code>--kk-logo-h</code></td><td>68</td><td>헤더 로고 높이. 너비는 로고 원본 비율로 자동</td></tr>
<tr><td><code>--kk-low-offset</code></td><td>0 → 520</td><td>낮은 화면 모드에서 조작부를 내리는 거리</td></tr>
</tbody></table></div>
<h2>컴포넌트</h2>
<h3>메뉴 타일 <code>.kk-tile</code></h3><div id="kitTiles"></div>
<h3>버튼 <code>.kk-btn</code> · 도움 칩 <code>.kk-chip</code></h3><div id="kitBtns"></div>
<h3>선택 목록 <code>.kk-option</code> — choice 단계</h3><div id="kitOpts"></div>
<h3>그리드 선택 <code>.kk-options--grid</code></h3><div id="kitGrid"></div>
<h3>숫자 키패드 <code>.kk-numpad</code> · 확인 카드 · 안내 · 동의</h3><div id="kitPad"></div>
<h3>완료 · 배지</h3><div id="kitResult"></div>
<h3>광고 텍스트 포스터 <code>.kk-poster</code></h3><div id="kitPoster"></div>
<h2>아이콘</h2><p>메뉴 일러스트는 <code>--ic-main</code> 색 하나로 톤이 바뀌고, UI 아이콘은 글자색을 따릅니다. <code>KioskKit.icons</code>에 SVG 문자열을 더하면 바로 쓸 수 있어요.</p><div id="kitIcons"></div>
<h2>파일 구성</h2>
<div class="tbl"><table><thead><tr><th>파일</th><th>역할</th></tr></thead><tbody>
<tr><td><code>kit/tokens.css</code></td><td>색·글자·간격·모서리 토큰, 큰 글씨/고대비/낮은 화면 모드</td></tr>
<tr><td><code>kit/components.css</code></td><td>화면 부품 (광고, 헤더, 타일, 단계, 버튼, 키패드, 옵션, 결과, 모달)</td></tr>
<tr><td><code>kit/icons.js</code></td><td>메뉴 일러스트 6종 + UI 아이콘 30여 종</td></tr>
<tr><td><code>kit/kiosk-core.js</code> · <code>kit/kiosk-steps.js</code></td><td>엔진과 기본 단계 타입 (API 탭 참고)</td></tr>
<tr><td><code>config/*.js</code></td><td>이 기관에만 해당하는 설정·목업 데이터·확장 단계</td></tr>
</tbody></table></div>`;

    /* 색 */
    const COLORS = [['--kk-primary', 'Primary', '주요 버튼·선택'], ['--kk-primary-soft', 'Primary soft', '배지·안내 바탕'], ['--kk-accent', 'Accent', '포커스·현재 층'],
      ['--kk-ink', 'Ink', '제목·본문'], ['--kk-ink-2', 'Ink 2', '보조 글자'], ['--kk-ink-3', 'Ink 3', '캡션'], ['--kk-line', 'Line', '테두리'], ['--kk-fill', 'Fill', '보조 버튼'],
      ['--kk-bg', 'Background', '화면 바탕'], ['--kk-surface', 'Surface', '카드'], ['--kk-success', 'Success', '완료'], ['--kk-warn', 'Warn', '주의'], ['--kk-danger', 'Danger', '마감·오류'],
      ['--kk-hue-1', 'Hue 1 · 환불', ''], ['--kk-hue-2', 'Hue 2 · 재수강', ''], ['--kk-hue-3', 'Hue 3 · 주차', ''], ['--kk-hue-4', 'Hue 4 · 시설', ''], ['--kk-hue-5', 'Hue 5 · 모바일카드', ''], ['--kk-hue-6', 'Hue 6 · 콤마', '']];
    const colorScope = scope(h('div', { class: 'sw-grid' }, COLORS.map(([v, n, use]) =>
      h('div', { class: 'sw' }, h('span', { style: `background:var(${v})`, 'data-var': v }), h('b', null, n), h('code', null, v), h('small', { 'data-hex': v }, use)))));
    el.querySelector('#kitColors').append(colorScope);
    requestAnimationFrame(() => colorScope.querySelectorAll('[data-var]').forEach((s) => {
      const small = s.parentElement.querySelector('small');
      small.textContent = toHex(getComputedStyle(s).backgroundColor) + (small.textContent ? ' · ' + small.textContent : '');
    }));

    /* 글자 */
    const TYPES = [['--kk-fs-display', 72, '무엇을 도와드릴까요?'], ['--kk-fs-h1', 60, '회원 확인을 해 주세요'], ['--kk-fs-tile', 50, '재수강 신청'], ['--kk-fs-lg', 40, '다음 · 방송댄스 기초'], ['--kk-fs-body', 34, '12월반 첫 수업은 12.1(화)이에요.'], ['--kk-fs-sm', 28, '12월반 재접수 기간은 11.20(금)–11.25(수)이에요.'], ['--kk-fs-xs', 24, 'RE-ENROLL · 4자리 남음']];
    el.querySelector('#kitType').append(scope(TYPES.map(([v, px, s]) => h('div', { class: 'type-row' }, h('code', null, `${v} · ${px}`), h('span', { style: `font-size:${Math.round(px * 0.5)}px; font-family: var(--kk-font)` }, s)))));

    /* 타일 */
    el.querySelector('#kitTiles').append(prev(0.4, 1400, h('div', { class: 'kk-grid', style: '--kk-cols:3; grid-auto-rows:270px' }, cfg.services.map((s) => kiosk._tile(s)))));

    /* 버튼 · 칩 */
    const chip = (ic, t, on) => h('button', { class: 'kk-chip', 'aria-pressed': String(!!on) }, icon(ic), t);
    el.querySelector('#kitBtns').append(prev(0.45, 1080,
      h('div', { style: 'display:flex; gap:24px; flex-wrap:wrap' },
        h('button', { class: 'kk-btn kk-btn--secondary' }, '이전'),
        h('button', { class: 'kk-btn kk-btn--primary', style: 'flex:0 0 420px' }, '다음', icon('arrowRight')),
        h('button', { class: 'kk-btn kk-btn--ghost' }, '카드 태그하기'),
        h('button', { class: 'kk-btn kk-btn--primary', disabled: true, style: 'flex:0 0 300px' }, '비활성')),
      h('div', { class: 'kk-util', style: 'margin-top:40px' }, chip('text', '큰 글씨', true), chip('lower', '낮은 화면'), chip('contrast', '고대비'), chip('bell', '직원 호출'))));

    /* 선택 목록 (choice 렌더러 그대로) */
    const retake = cfg.services[0].steps[1];
    const sample = [
      { id: 'a', name: '방송댄스 기초', prev: '11월반 수강 중', next: '12월반', when: '12.1(화)–12.31(목) · 화·목 16:00–17:30', fee: 30000, left: 4 },
      { id: 'b', name: '코딩으로 만드는 게임', prev: '11월반 수강 중', next: '12월반', when: '12.2(수)–12.30(수) · 수 15:00–17:00', fee: 0, left: 1 },
      { id: 'c', name: '우쿨렐레 앙상블', prev: '11월반 수강 중', next: '12월반', when: '12.3(목)–12.31(목) · 목 18:00–19:30', fee: 20000, left: 0 },
    ];
    data.program = sample[0];
    el.querySelector('#kitOpts').append(prev(0.45, 952, steps.choice.render(Object.assign({}, retake, { options: sample }), ctx, api)));

    const rooms = [
      { id: 'a', name: '댄스연습실 A', icon: 'users', desc: '3층 · 최대 20명', badge: { text: '오늘 8시간 비어 있음', tone: 'success' } },
      { id: 'b', name: '댄스연습실 B', icon: 'users', desc: '3층 · 최대 10명', badge: { text: '오늘 10시간 비어 있음', tone: 'success' } },
      { id: 'c', name: '밴드합주실', icon: 'mic', desc: '3층 · 최대 8명', badge: { text: '오늘 7시간 비어 있음', tone: 'success' } },
      { id: 'd', name: '녹음실', icon: 'mic', desc: '3층 · 최대 4명', badge: { text: '오늘 마감', tone: 'danger' }, disabled: true },
    ];
    data.room = rooms[0];
    el.querySelector('#kitGrid').append(prev(0.4, 952, steps.choice.render({ type: 'choice', field: 'room', layout: 'grid', options: rooms,
      view: (r) => ({ icon: r.icon, title: r.name, desc: r.desc, badge: r.badge, disabled: r.disabled }) }, ctx, api)));

    /* 키패드 + 확인 */
    el.querySelector('#kitPad').append(prev(0.4, 1960, h('div', { style: 'display:grid; grid-template-columns:952px 952px; gap:56px; align-items:start' },
      ui.numberPad({ value: '1234', length: 8, format: 'phone' }),
      h('div', { class: 'kk-stack' }, steps.review.render({
        rows: [['프로그램', '방송댄스 기초'], ['일정', '화·목 16:00–17:30'], ['수강료', '30,000원', { total: true }]],
        notice: { title: '재수강 안내', items: ['개강 전에 취소하면 수강료 전액을 돌려드려요.'] }, agree: '환불 규정을 확인했어요',
      }, ctx, api)))));

    /* 완료 + 배지 */
    el.querySelector('#kitResult').append(prev(0.4, 952,
      h('div', { class: 'kk-result', style: 'padding:24px 0 0; overflow:visible' },
        h('div', { class: 'kk-result__mark' }, icon('checkBold')),
        h('h2', { class: 'kk-result__title' }, '재수강 신청을 마쳤어요'),
        h('p', { class: 'kk-result__msg' }, '12월반 첫 수업은 12.1(화)이에요. 신청 내역을 알림톡으로 보냈어요.')),
      h('div', { style: 'display:flex; gap:16px; justify-content:center; margin-top:48px' },
        ui.badge({ text: '4자리 남음', tone: 'success' }), ui.badge({ text: '2자리 남음', tone: 'warn' }), ui.badge({ text: '마감', tone: 'danger' }), ui.badge({ text: '우선 접수', tone: 'primary' }), ui.badge('프로그램 중'))));

    /* 포스터 */
    el.querySelector('#kitPoster').append(prev(0.45, 1080, h('div', { class: 'kk-ad', style: '--kk-ad-h:490px; border-radius:24px' }, h('div', { class: 'kk-ad__slide is-on' }, KioskKit.poster(cfg.samplePosters[1])))));

    /* 아이콘 */
    const ILL = ['retake', 'refund', 'mobileCard', 'parking', 'facility', 'comma', 'room', 'brandMark'];
    const UI = Object.keys(KioskKit.icons).filter((k) => !ILL.includes(k) && k !== 'tagArt');
    el.querySelector('#kitIcons').append(scope(h('div', { class: 'ico-grid' },
      ILL.map((n) => h('div', null, h('span', { class: 'ill', html: KioskKit.icons[n] }), n)),
      UI.map((n) => h('div', null, icon(n), n)))));
  };
})(window);
