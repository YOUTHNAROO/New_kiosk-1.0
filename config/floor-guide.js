/* ==========================================================================
   확장 단계 예시: floorGuide (층별 시설 안내)
   KioskKit.registerStep 으로 기본 타입에 없는 화면을 직접 만드는 방법을 보여줍니다.
   평면도는 12칸 × 7줄 격자. 방마다 x, y(시작 칸)와 w, h(차지하는 칸 수)를 적습니다.
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const { h, icon } = KK;

  const CSS = `
.fg { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 28px; align-items: start; }
.fg-rail { display: flex; flex-direction: column; gap: 14px; }
.fg-floor { position: relative; height: 118px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; border-radius: 28px; background: var(--kk-surface); box-shadow: var(--kk-shadow); text-align: center !important; }
.fg-floor strong { font-size: 44px; font-weight: 900; line-height: 1; letter-spacing: -0.02em; }
.fg-floor span { font-size: 20px; font-weight: 600; color: var(--kk-ink-3); }
.fg-floor em { position: absolute; top: -10px; right: -12px; padding: 4px 10px; border-radius: 999px; background: var(--kk-accent); color: #161A2C; font-size: 18px; font-style: normal; font-weight: 800; }
.fg-floor[aria-selected="true"] { background: var(--kk-primary); color: var(--kk-on-primary); }
.fg-floor[aria-selected="true"] span { color: inherit; opacity: .85; }
.fg-main { min-width: 0; display: flex; flex-direction: column; gap: 24px; }
.fg-plan { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-template-rows: repeat(7, 54px); gap: 8px; padding: 16px; border-radius: var(--kk-r); background: var(--kk-fill); box-shadow: inset 0 0 0 3px var(--kk-line); }
.fg-room { display: flex; align-items: center; justify-content: center; padding: 8px; border-radius: 14px; background: var(--kk-surface); box-shadow: inset 0 0 0 2px var(--kk-line); color: var(--kk-ink-2); font-size: 24px; font-weight: 700; line-height: 1.25; text-align: center !important; word-break: keep-all; }
.fg-room[aria-pressed="true"] { background: var(--kk-primary); color: var(--kk-on-primary); box-shadow: none; }
.fg-core { display: grid; place-items: center; border-radius: 14px; background: repeating-linear-gradient(45deg, var(--kk-line) 0 8px, transparent 8px 16px); color: var(--kk-ink-3); font-size: 20px; font-weight: 700; text-align: center; }
.fg-here { z-index: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--kk-danger); font-size: 18px; font-weight: 800; white-space: nowrap; pointer-events: none; }
.fg-here .kk-ico { width: 46px; height: 46px; animation: kk-nudge 1.4s ease-in-out infinite; }
.fg-detail { display: flex; flex-direction: column; gap: 16px; padding: 36px 40px; border-radius: var(--kk-r); background: var(--kk-surface); box-shadow: var(--kk-shadow); }
.fg-detail h3 { margin: 0; display: flex; flex-wrap: wrap; align-items: center; gap: 16px; font-size: 46px; font-weight: 800; letter-spacing: -0.03em; }
.fg-detail p { margin: 0; font-size: 30px; line-height: 1.5; color: var(--kk-ink-2); }
.fg-detail dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 10px 28px; font-size: 30px; }
.fg-detail dt { color: var(--kk-ink-3); }
.fg-detail dd { margin: 0; font-weight: 700; }
.kk[data-contrast="high"] .fg-floor, .kk[data-contrast="high"] .fg-detail { box-shadow: inset 0 0 0 3px var(--kk-line); }
.kk[data-low="on"] .fg-floor { height: 92px; }
.kk[data-low="on"] .fg-plan { grid-template-rows: repeat(7, 42px); gap: 6px; padding: 12px; }
.kk[data-low="on"] .fg-room { font-size: 21px; }
.kk[data-low="on"] .fg-detail { padding: 24px 32px; gap: 10px; }
.kk[data-low="on"] .fg-detail p { display: none; }`;
  if (!document.getElementById('kk-floorguide-css')) document.head.append(h('style', { id: 'kk-floorguide-css' }, CSS));

  KK.registerStep('floorGuide', {
    hideActions: true,
    render(step, ctx, api) {
      const floors = step.floors || [];
      const here = step.here || {};
      const core = step.core || { x: 6, y: 5, w: 2, h: 3 };
      let fi = Math.max(0, floors.findIndex((f) => f.id === here.floor));
      let room = floors[fi].rooms[0];
      const rail = h('div', { class: 'fg-rail', role: 'tablist', 'aria-label': '층 선택' });
      const plan = h('div', { class: 'fg-plan', role: 'group', 'aria-label': '평면도' });
      const detail = h('div', { class: 'fg-detail', 'aria-live': 'polite' });
      const area = (r) => `grid-area:${r.y} / ${r.x} / span ${r.h || 1} / span ${r.w || 1}`;

      const draw = () => {
        const f = floors[fi];
        rail.replaceChildren(...floors.map((fl, i) => h('button', {
          class: 'fg-floor', role: 'tab', 'aria-selected': String(i === fi),
          onclick: () => { fi = i; room = floors[i].rooms[0]; draw(); api.kiosk.emit('change', { service: ctx.service.id, field: 'floor', value: fl.id }); },
        }, h('strong', null, fl.id), h('span', null, fl.name), fl.id === here.floor ? h('em', null, '현재 층') : null)));

        KK.fill(plan, [
          f.rooms.map((r) => h('button', { class: 'fg-room', style: area(r), 'aria-pressed': String(r === room), onclick: () => { room = r; draw(); } }, r.name)),
          h('div', { class: 'fg-core', style: area(core), 'aria-hidden': 'true' }, 'EV', h('br'), '계단'),
          f.id === here.floor ? h('div', { class: 'fg-here', style: area(here) }, icon('pin'), '지금 여기') : null]);

        const way = f.id === here.floor ? `지금 계신 ${f.id}에 있어요` : `엘리베이터를 타고 ${f.id}에서 내리세요`;
        KK.fill(detail, [
          h('h3', null, room.name, room.tag ? KK.ui.badge(room.tag) : null),
          room.desc ? h('p', null, room.desc) : null,
          h('dl', null,
            h('dt', null, '이용 시간'), h('dd', null, room.hours || '-'),
            h('dt', null, '가는 길'), h('dd', null, room.way || way))]);
      };
      draw();
      return h('div', { class: 'fg' }, rail, h('div', { class: 'fg-main' }, plan, detail));
    },
  });

  /* 시연용 층별 데이터 — 기관 실제 평면에 맞게 바꿔 쓰세요 */
  global.YOUTH_FLOORS = [
    { id: '4F', name: '체육·행사', rooms: [
      { name: '다목적강당', x: 1, y: 1, w: 7, h: 4, tag: { text: '대관', tone: 'primary' }, hours: '행사·대관 일정에 따라', desc: '공연, 발표회, 체육 행사를 여는 강당이에요. 대관은 안내데스크에 문의해 주세요.' },
      { name: '체력단련실', x: 9, y: 1, w: 4, h: 4, tag: { text: '자유 이용', tone: 'success' }, hours: '화–일 10:00–20:00', desc: '처음 이용할 때 안전교육(10분)을 받아야 해요.' },
      { name: '옥상정원', x: 1, y: 5, w: 4, h: 3, tag: '계절 개방', hours: '4월–10월 10:00–18:00', desc: '텃밭 동아리가 가꾸는 정원이에요.' },
      { name: '탁구장', x: 9, y: 5, w: 4, h: 3, tag: { text: '자유 이용', tone: 'success' }, hours: '화–일 10:00–21:00', desc: '탁구대 3대. 라켓은 안내데스크에서 빌릴 수 있어요.' },
    ] },
    { id: '3F', name: '문화·예술', rooms: [
      { name: '댄스연습실 A', x: 1, y: 1, w: 4, h: 4, tag: { text: '예약제', tone: 'warn' }, hours: '화–일 10:00–21:00', desc: '전신 거울과 음향 장비가 있어요. 1회 2시간까지 예약할 수 있어요.' },
      { name: '댄스연습실 B', x: 5, y: 1, w: 3, h: 4, tag: { text: '예약제', tone: 'warn' }, hours: '화–일 10:00–21:00', desc: '소규모 연습실이에요.' },
      { name: '밴드합주실', x: 9, y: 1, w: 4, h: 4, tag: { text: '예약제', tone: 'warn' }, hours: '화–일 13:00–21:00', desc: '드럼, 앰프, 키보드가 갖춰져 있어요.' },
      { name: '녹음실', x: 1, y: 5, w: 4, h: 3, tag: { text: '예약제', tone: 'warn' }, hours: '화–토 13:00–20:00', desc: '보컬·팟캐스트 녹음을 할 수 있어요.' },
      { name: '미디어실', x: 9, y: 5, w: 4, h: 3, tag: '프로그램 중', hours: '화–일 10:00–21:00', desc: '영상 편집 PC 8대가 있어요.' },
    ] },
    { id: '2F', name: '배움', rooms: [
      { name: '프로그램실 1', x: 1, y: 1, w: 4, h: 4, tag: '프로그램 중', hours: '프로그램 시간표 참고', desc: '강의형 프로그램이 열리는 교실이에요.' },
      { name: '프로그램실 2', x: 5, y: 1, w: 3, h: 4, tag: '프로그램 중', hours: '프로그램 시간표 참고', desc: '소그룹 활동실이에요.' },
      { name: '요리실', x: 9, y: 1, w: 4, h: 4, tag: '프로그램 중', hours: '프로그램 시간표 참고', desc: '조리대 6개가 있는 실습실이에요.' },
      { name: '창작공방', x: 1, y: 5, w: 4, h: 3, tag: { text: '자유 이용', tone: 'success' }, hours: '화–토 13:00–20:00', desc: '3D 프린터와 레이저 커터가 있는 메이커스페이스예요.' },
      { name: '청소년상담실', x: 9, y: 5, w: 4, h: 3, tag: { text: '예약제', tone: 'warn' }, hours: '평일 09:00–18:00', desc: '고민 상담은 비밀이 지켜져요. 방문이나 전화로 예약해 주세요.' },
    ] },
    { id: '1F', name: '로비·쉼', rooms: [
      { name: '청소년자유공간 콤마', x: 1, y: 1, w: 7, h: 4, tag: { text: '자유 이용', tone: 'success' }, hours: '화–일 10:00–21:00', desc: '9–24세 청소년 누구나 무료로 쉬고 노는 공간이에요. 들어갈 때 키오스크 \'콤마 · 활동실\'에서 방명록을 써 주세요.' },
      { name: '카페 쉼', x: 9, y: 1, w: 4, h: 4, tag: { text: '자유 이용', tone: 'success' }, hours: '화–일 11:00–19:00', desc: '청소년 바리스타 동아리가 운영해요.' },
      { name: '안내데스크', x: 1, y: 5, w: 3, h: 3, tag: '안내', hours: '화–일 09:00–21:00', desc: '프로그램 접수, 대관, 분실물을 도와드려요.' },
      { name: '수유실·화장실', x: 9, y: 5, w: 4, h: 3, hours: '상시', desc: '장애인 화장실은 엘리베이터 오른쪽에 있어요.' },
    ] },
    { id: 'B1', name: '주차', rooms: [
      { name: '주차장', x: 1, y: 1, w: 5, h: 7, tag: '28면', hours: '화–일 08:30–22:00', desc: '장애인 전용 2면. 무료 시간은 키오스크 \'주차 등록\'에서 적용하세요.' },
      { name: '자전거 보관소', x: 9, y: 1, w: 4, h: 4, tag: { text: '자유 이용', tone: 'success' }, hours: '상시', desc: '자물쇠는 직접 준비해 주세요.' },
      { name: '기계실', x: 9, y: 5, w: 4, h: 3, tag: { text: '관계자 외 출입금지', tone: 'danger' }, hours: '-', desc: '' },
    ] },
  ];
})(window);
