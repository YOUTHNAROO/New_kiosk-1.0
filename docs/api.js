/* API 문서 화면 (#api) */
(function (global) {
  'use strict';
  const D = (global.KioskDocs = global.KioskDocs || {});
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const code = (s) => `<pre class="code"><code>${esc(s.trim())}</code></pre>`;
  const table = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const c = (s) => `<code>${esc(s)}</code>`;

  D.api = function (el) {
    el.innerHTML = `
<p class="eyebrow">KioskKit · API v0.1</p>
<h1>키오스크 API</h1>
<p class="lead">화면은 설정 객체로 정하고, 데이터는 어댑터 함수로 주고받습니다. 메뉴를 바꾸거나 다른 기관에 설치할 때 엔진 코드는 건드리지 않고 설정과 어댑터만 바꿉니다.</p>

<h2>빠른 시작</h2>
${code(`
<link rel="stylesheet" href="kit/tokens.css">
<link rel="stylesheet" href="kit/components.css">
<div id="kiosk"></div>

<script src="kit/icons.js"></script>
<script src="kit/kiosk-core.js"></script>
<script src="kit/kiosk-steps.js"></script>
<script>
  const kiosk = KioskKit.create({
    el: '#kiosk',
    brand: { name: '시립마포청소년센터', logoSrc: 'assets/mapo-logo.png', place: '1층 로비' },
    theme: { primary: '#2F55E4' },
    ads: [{ type: 'image', src: 'assets/ad-enroll.jpg', action: 'retake' }, { type: 'video', src: 'ads/winter.mp4' }],
    services: [ /* 메뉴 정의 */ ],
    adapter: myServerAdapter,          // 아래 '어댑터' 참고
  });
  // 실기기(1080×1920 전체 화면)에서는 fitTo 없이 그대로 씁니다.
  KioskKit.fitTo(kiosk, document.querySelector('#frame'));   // 미리보기용 축소
</script>`)}

<h2>create(options)</h2>
${table(['옵션', '기본값', '설명'], [
  [c('el'), '—', '키오스크를 그릴 요소 또는 선택자'],
  [c('brand'), '—', c('{ name, place, logoSrc, logo }') + ' — logoSrc는 로고 이미지 경로(원본 비율 유지, 높이는 ' + c('--kk-logo-h') + '), logo는 SVG 문자열'],
  [c('adTag'), c('true'), 'false면 배너 위 \'센터 소식\' 표시를 숨김'],
  [c('theme'), '—', c('{ primary, accent, font }') + ' — 언제든 ' + c('setTheme()') + '으로 변경'],
  [c('ads'), c('[]'), c("{ type: 'image'|'video'|'poster'|'html', src, duration, action }") + ' 배열. action = 누르면 열 메뉴 id'],
  [c('home'), '—', c('{ title, subtitle }')],
  [c('services'), c('[]'), '메뉴 정의 배열 (아래)'],
  [c('columns'), c('2'), '메뉴 열 수. 메뉴가 4개면 2, 9개면 3 권장'],
  [c('utilities'), "['text','low','contrast','staff']", '아래 도움 버튼. ' + c('{ icon, label, action(kiosk) }') + ' 로 직접 추가 가능'],
  [c('adapter'), c('{}'), '서버 연동 함수 묶음'],
  [c('idleSeconds'), c('90'), '무입력 자동 복귀 (마지막 10초 경고)'],
  [c('resultSeconds'), c('15'), '완료 화면에서 처음으로 돌아가기까지'],
])}

<h2>메뉴(service) 정의</h2>
${table(['필드', '설명'], [
  [c('id'), '고유 이름. ' + c("kiosk.open('parking')") + ' 처럼 씀'],
  [c('label') + ' / ' + c('sub'), '타일의 한글 이름 / 영문 보조 이름'],
  [c('icon'), c('KioskKit.icons') + ' 이름 또는 SVG 문자열'],
  [c('color'), '일러스트 색. ' + c('var(--kk-hue-3)') + ' 또는 HEX'],
  [c('badge'), '타일 오른쪽 위 배지. 함수를 넣으면 홈을 그릴 때마다 계산 (예: 20–25일엔 \'재접수 중\', 그 외엔 \'매월 20–25일\')'],
  [c('hidden'), 'true면 홈에서 숨김 (광고 action으로만 진입 등)'],
  [c('steps'), '단계 배열. 위에서부터 차례로 진행'],
])}

<h3>모든 단계에 쓰는 필드</h3>
<p>문자열 자리에는 함수 ${c('(ctx) => 값')}을 넣어도 됩니다. ${c('ctx.data')}에 고른 값이, ${c('ctx.member')}에 회원 정보가 쌓입니다.</p>
${table(['필드', '설명'], [
  [c('type'), '단계 타입 (아래 표)'],
  [c('label'), '진행 막대에 나오는 짧은 이름'],
  [c('title') + ' / ' + c('desc'), '단계 제목 / 설명'],
  [c('field'), '고른 값을 저장할 ' + c('ctx.data') + ' 키'],
  [c('skipIf(ctx)'), 'true면 건너뜀 (예: 무료 프로그램이면 결제 단계 생략)'],
  [c('onNext(ctx, adapter)'), '다음으로 넘어가기 전 실행. 로딩 표시가 자동으로 뜨고, ' + c('throw new Error(문구)') + ' 하면 그 문구가 안내로 뜸'],
  [c('nextLabel') + ' / ' + c('busyLabel'), '다음 버튼 문구 / 처리 중 문구'],
  [c('autoNext'), '고르거나 다 입력하면 바로 다음으로'],
  [c('hideActions'), '아래 이전·다음 버튼 숨김'],
])}

<h3>기본 단계 타입</h3>
${table(['type', '주요 필드', '쓰임'], [
  [c('identify'), c("methods: ['phone','card']") + ', ' + c('notFound'), '회원 확인. ' + c('adapter.findMember()') + ' 호출 후 ' + c('ctx.member') + ' 채움'],
  [c('keypad'), c('field, length, format, mask'), '숫자 입력 (차량번호, 인증번호, 좌석번호)'],
  [c('choice'), c("options, view(o), multiple, layout: 'list'|'grid', empty, notice"), '목록에서 고르기. options는 배열·함수·Promise 모두 가능. notice는 목록 위 안내'],
  [c('review'), c('rows(ctx), notice, agree'), '확인표 + 안내 + 동의 체크'],
  [c('content'), c('render(ctx, api)'), '자유 화면 (요소 또는 HTML 반환)'],
  [c('result'), c('title, message, rows, qr, tone'), '완료 화면. ' + c('complete') + ' 이벤트 발생, 자동 복귀'],
])}
<p>${c('choice')}의 ${c('view(o)')}는 ${c('{ title, desc, eyebrow, meta: [], value, badge: { text, tone }, icon, disabled }')}를 돌려주면 됩니다.</p>

<h2>인스턴스 메서드</h2>
${table(['메서드', '설명'], [
  [c('home()') + ' / ' + c('open(id, data?)'), '홈으로 / 메뉴 열기 (초기값 전달 가능)'],
  [c('next()') + ' / ' + c('back()') + ' / ' + c('cancel()'), '단계 이동. cancel은 확인 후 홈으로'],
  [c('setAds(ads)'), '광고 교체 (CMS에서 받아 와 주기적으로 갱신)'],
  [c('setTheme({ primary })'), '브랜드 색 변경'],
  [c("setPref('text'|'low'|'contrast'|'idle', 값)"), '접근성 모드 · 자동 복귀 켜고 끄기'],
  [c('addService(def, index?)') + ' / ' + c('removeService(id)'), '운영 중 메뉴 추가·제거 (기간 한정 메뉴)'],
  [c('toast(msg)') + ' / ' + c('confirm({...})') + ' / ' + c('busy(promise)'), '안내·확인창·로딩'],
  [c('on(type, fn)'), '이벤트 구독. 해제 함수를 돌려줌. ' + c("'*'") + '는 전체'],
  [c('destroy()'), '타이머·이벤트 정리'],
])}

<h2>이벤트</h2>
${table(['type', '데이터', '쓰임'], [
  [c('screen'), c('{ screen, service, step }'), '화면 전환 로그, 이용 통계'],
  [c('open') + ' · ' + c('step') + ' · ' + c('change'), c('{ service, step, field, value }'), '메뉴 진입·단계 완료·입력'],
  [c('complete'), c('{ service, data, member }'), '처리 완료 — 영수증 출력, 통계 전송'],
  [c('cancel') + ' · ' + c('timeout'), c('{ service }'), '중도 이탈 분석'],
  [c('error'), c('{ service, step, message }'), '서버 오류 모니터링'],
  [c('adclick') + ' · ' + c('staff') + ' · ' + c('pref'), '—', '광고 반응, 직원 호출 알림, 접근성 모드 사용률'],
])}
${code(`
kiosk.on('complete', ({ service, data }) => sendStats({ service, at: Date.now() }));
kiosk.on('staff', () => notifyDesk('1층 키오스크에서 직원 호출'));
`)}

<h2>어댑터 (서버 연동)</h2>
<p>엔진은 아래 함수 이름만 압니다. 시연에서는 ${c('config/mock-adapter.js')}가 가짜 데이터를 돌려주고, 운영 때는 같은 이름으로 기관 서버를 호출하면 됩니다. 함수는 모두 Promise를 돌려줍니다.</p>
${table(['함수', '받는 값', '돌려주는 값', '메뉴'], [
  [c('findMember'), c('{ phone } | { cardId }'), c('{ id, masked, age, phoneMasked, inComma } | null'), '공통'],
  [c('enrollCheck'), c('date?'), c('{ open, inWindow, inHours, message }') + ' — 재접수 기간(매월 20–25일)·접수 시간(월–금 07–20, 토 09–18)', '재수강'],
  [c('listRetakeable'), c('memberId'), '다음 달 반 목록 (잔여석·수강료)', '재수강'],
  [c('reEnroll'), c('{ member, program, payment }'), c('{ receiptNo }'), '재수강'],
  [c('listEnrollments'), c('memberId'), '수강 중 목록 + 환불 견적', '환불'],
  [c('requestRefund'), c('{ member, enrollment, reason }'), c('{ receiptNo, amount }'), '환불'],
  [c('issueMobileCard'), c('{ member, channel }'), c('{ url, validMin }'), '모바일카드'],
  [c('findVehicles'), c('last4'), c('[{ id, plate, inAt }]'), '주차'],
  [c('registerParking'), c('{ vehicle, purpose }'), c('{ until }'), '주차'],
  [c('commaStatus') + ' · ' + c('commaCheckIn') + ' · ' + c('commaCheckOut'), '—', '공간 현황 / 입실 / 퇴실 기록', '콤마'],
  [c('callStaff'), c('{ screen }'), '—', '직원 호출'],
])}
${code(`
const myServerAdapter = {
  async findMember({ phone, cardId }) {
    const r = await fetch('/api/kiosk/members/lookup', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, cardId }),
    });
    if (r.status === 404) return null;           // '일치하는 회원이 없어요' 안내가 뜸
    if (!r.ok) throw new Error('잠시 후 다시 시도해 주세요.');
    return r.json();
  },
  // …나머지 함수도 같은 방식
};
`)}

<h2>다른 용도로 쓰기</h2>
<h3>메뉴 하나 더하기 — 행사 체크인</h3>
${code(`
kiosk.addService({
  id: 'event', label: '행사 체크인', sub: 'Check-in', icon: 'star', color: 'var(--kk-hue-4)',
  steps: [
    { type: 'keypad', field: 'code', length: 6, label: '참가 번호',
      title: '문자로 받은 참가 번호 6자리를 눌러 주세요', autoNext: true },
    { type: 'review', label: '확인', title: '참가 정보를 확인해 주세요',
      rows: (c) => [['참가 번호', c.data.code], ['행사', '청소년 어울림 마당']],
      onNext: (c, a) => a.checkInEvent(c.data.code) },
    { type: 'result', title: '체크인했어요', message: '2층 프로그램실 1로 가 주세요.' },
  ],
});
`)}
<h3>새 단계 타입 만들기</h3>
<p>시설 안내의 층별 평면도(${c('floorGuide')})가 이렇게 만든 확장입니다. ${c('config/floor-guide.js')}를 참고하세요.</p>
${code(`
KioskKit.registerStep('seatMap', {
  render(step, ctx, api) {
    const { h } = api;
    api.setNextEnabled(false);
    return h('div', { class: 'my-seats' }, step.seats.map((s) =>
      h('button', { class: 'kk-key', onclick: () => { api.set('seat', s); api.setNextEnabled(true); } }, s)));
  },
});
`)}
<h3>다른 기관에 설치하기</h3>
<ol>
  <li>${c('config/youth-center.js')}를 복사해 ${c('brand')}, ${c('ads')}, ${c('services')}를 바꿉니다.</li>
  <li>${c('theme.primary')}에 기관 색을 넣습니다. 일러스트·버튼이 함께 바뀝니다.</li>
  <li>기관 서버에 맞는 어댑터를 만듭니다. 필요 없는 메뉴의 함수는 만들지 않아도 됩니다.</li>
</ol>`;
  };
})(window);
