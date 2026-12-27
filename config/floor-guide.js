(function (global) {
  'use strict';
  const { h, fill, registerStep, ui } = global.KioskKit;
  const { configuredFloors, settings, plan, annotate, confirmed, exitName, badge, source } = global.NarooMap;
  const button = (name, run, props, ...content) =>
    h('button', { type: 'button', 'aria-label': name, onclick: run, ...props }, content.length ? content : name);
  const paths = {
    calendar: 'M4 5h16v16H4ZM4 10h16M8 3v4M16 3v4M8 14h1M12 14h1M16 14h1M8 17h1M12 17h1',
    info: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 11v5M12 7.5v.2',
    access: 'M10 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4M10 7l1 7h6l3 6 2-1M11 10h5M6 11a6 6 0 1 0 9 6',
    phone: 'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2M10 5h4M11 19h2',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
    keys: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15.5h8',
    pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 0-6 0 3 3 0 1 0 6 0Z',
    target: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM12 1v4M12 19v4M1 12h4M19 12h4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    labels: 'M3 6q0-2 2-2h14q2 0 2 2v10q0 2-2 2h-7l-5 3v-3H5q-2 0-2-2ZM7 9h10M7 13h6',
    layers: 'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5',
    reset: 'M3 4v6h6M3.4 10A9 9 0 1 1 5 18',
    minus: 'M5 12h14',
    plus: 'M5 12h14M12 5v14',
    close: 'M5 5l14 14M5 19 19 5',
    back: 'M15 5l-7 7 7 7',
    next: 'M9 5l7 7-7 7',
    hand: 'M8 13V5a1.6 1.6 0 0 1 3.2 0v6-2a1.6 1.6 0 0 1 3.2 0v2-1a1.6 1.6 0 0 1 3.2 0v2a1.6 1.6 0 0 1 3.2 0v3q0 7-7 7h-1q-3 0-5-3l-4-5q-1-2 1-2l3 2M3 5h1M4 2l1 1M8 1v.4',
    desk: 'M15 5.2a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM6 14v-1q0-3 6-3t6 3v1M2 14h20M4 14v7h16v-7M10 17h4',
    wc: 'M12 3v18M5.8 6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 1 0 0 3.2ZM2.5 14V9q3.3-2 6.6 0v5M4.5 13v8M7 13v8M18 6a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 1 0 0 3.2ZM15 16l1.5-7q1.5-1.5 3 0l1.5 7ZM17 16v5M19 16v5',
    lift: 'M3 9h18v12H3ZM12 9v12M5 5l3-3 3 3M8 2v5M13 4l3 3 3-3M16 2v5',
    stairs: 'M2 20h5v-5h5v-5h5V5h5M3 10l7-7M4 3h6v6',
    expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  };
  function icon(key) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    for (const [k, v] of Object.entries({
      'aria-hidden': true,
      class: 'fg-icon',
      viewBox: '0 0 24 24',
      stroke: 'currentColor',
      fill: 'none',
      'stroke-width': 1.9,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }))
      node.setAttribute(k, v);
    const path = document.createElementNS(node.namespaceURI, 'path');
    path.setAttribute('d', paths[key]);
    node.append(path);
    return node;
  }
  const facilities = [
    ['desk', '안내데스크'],
    ['wc', '화장실'],
    ['lift', '엘리베이터'],
    ['stairs', '계단'],
  ];
  const normalize = (s) =>
    s
      .normalize('NFC')
      .toLowerCase()
      .replace(/[\s()·/\-]/g, '');
  const initial = (s) =>
    normalize(s).replace(
      /[가-힣]/g,
      (c) => 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'[Math.floor((c.charCodeAt(0) - 44032) / 588)],
    );
  const alias = {
    엘리베이터: 'EV 승강기 엘베 elevator',
    안내데스크: '안내실 안내소 접수처 인포메이션',
    '청소년자유공간(콤마)': '쉼터 청소년공간 활동실',
  };
  const priorities = [
    '청소년자유공간(콤마)',
    '멀티미디어실',
    '세미나실',
    '안내데스크',
    '나루지기실',
    '방과후아카데미',
    '수영장',
    '수영장(유아)',
    '건강나루',
    '소리나루',
    '피아노나루',
    '열린공연 나루',
    '다힘실',
    '체육관',
  ];
  function rooms(f) {
    const weight = (r) => (priorities.includes(r.name) ? priorities.indexOf(r.name) : r.raw.c === 'tech' ? 100 : 50);
    return f.rooms.filter((r) => !r.restricted).sort((a, b) => weight(a) - weight(b));
  }
  function roomLabel(f, r) {
    const same = f.rooms.filter((t) => t.name === r.name);
    return r.name + (same.length > 1 ? ' ' + (same.indexOf(r) + 1) : '');
  }
  function matches(item, q) {
    const t = normalize(q);
    if (!t) return true;
    return item.words.some((s) => normalize(s).includes(t) || (/^[ㄱ-ㅎ]+$/.test(t) && initial(s).includes(t)));
  }
  const roomColor = (r) => source.roomPaint(r.raw) || '#bac4db';
  function roomPhoto(r) {
    const photos = global.KioskKit.roomPhotos || {};
    return Object.hasOwn(photos, r.photoKey) ? photos[r.photoKey] : r.photo;
  }
  const floorLabel = (id) => (id[0] === 'B' ? '지하 ' + id.slice(1) + '층' : id.replace('F', '층'));
  const dot = (r) => h('i', { class: 'fg-dot', '--color': roomColor(r), 'aria-hidden': 'true' });

  registerStep('floorGuide', {
    hideActions: true,
    render(step, ctx, api) {
      const saved = global.KioskKit.settings.wayfinding;
      const here = settings(saved);
      const floors = configuredFloors(here.shared);
      const origin = floors.find((f) => f.id === here.floor);
      let floor = ctx.data.destination ? floors.find((f) => f.id === '1F') : origin;
      let active = floor.rooms.find((r) => !r.restricted && r.name === ctx.data.destination),
        mode = '',
        exit = -1,
        all = false,
        zoom = false,
        names = true,
        page = 0,
        scene = null,
        unavailable = !global.Naroo3D;
      let filter = '',
        sheet = null;
      let journey = null,
        leg = null,
        timer = 0;
      let expanded = false, anchor = 0, exitReturn = null;
      const pageSize = () => (filter ? 3 : expanded ? 8 : 2);
      const root = h('div', { class: 'fg' });
      const detail = h('div', { class: 'fg-detail', 'aria-live': 'polite' });
      const stage = h('div', { class: 'fg-stage', tabindex: '-1' });
      const tools = h('div', { class: 'fg-controls' });
      const tabs = h('nav', { class: 'fg-tabs', 'aria-label': '층 선택' });
      const find = h('div', { class: 'fg-find' });
      const quick = h('div', { class: 'fg-quick', role: 'group', 'aria-label': '편의시설 바로 찾기' });
      const pager = h('div', { class: 'fg-pager' });
      const list = h('div', { class: 'fg-rooms' });
      const board = h('div', { class: 'fg-board' }, detail, stage, tools);
      const tray = h('div', { class: 'fg-tray' }, tabs, find, quick, pager, list);
      root.append(board, tray);
      const walkPanel = h('section', { class: 'fg-walk-panel', 'aria-label': '길찾기' });
      tray.append(walkPanel);
      function pause() {
        clearTimeout(timer);
        timer = 0;
        walkPanel.classList.remove('playing');
      }
      stage.addEventListener('pointerdown', pause);
      stage.addEventListener('wheel', pause);
      tools.addEventListener('click', pause, true);
      detail.addEventListener('click', pause, true);
      function clear() {
        pause();
        journey = leg = null;
        mode = '';
        exitReturn = null;
        exit = -1;
        active = null;
        zoom = false;
        all = false;
        page = 0;
        expanded = false;
        filter = '';
      }
      function select(f) {
        clear();
        floor = f;
        names = true;
        draw(true);
        api.kiosk.emit('change', { service: 'facility', field: 'floor', value: f.id });
      }
      function showAll() {
        clear();
        all = true;
        draw(true);
      }
      function choose(r, f = floor, focus = false, kind = 'lift') {
        if (r.restricted) return;
        if (r.exitIndex >= 0) return showExit(r.exitIndex, f);
        clear();
        try {
          journey = global.NarooWalk.route(floors, here, f, r, kind);
          if (info.liftOut && journey.legs.length > 1 && kind === 'lift') {
            journey = global.NarooWalk.route(floors, here, f, r, 'stairs');
            api.toast('엘리베이터 운행 중지로 계단 경로를 표시합니다.');
          }
        } catch (error) {
          // 잘못된 도면으로 직선 안내를 만들지 않는다. 검색과 별도의 비상구 안내는 유지한다.
          console.warn('도면의 연결을 확인하세요.', error);
          journey = { to: f, room: r, kind, legs: [], tip: '경로를 표시할 수 없습니다. 안내데스크에 문의하세요.' };
        }
        startPart(0, focus, true);
      }
      function startPart(index, focus = true, play = false) {
        pause();
        leg = journey.legs[index] || null;
        floor = leg?.floor || journey.to;
        active = leg?.target || journey.room;
        zoom = focus || !!leg;
        names = true;
        draw(true);
        if (
          play &&
          index === 0 &&
          journey.legs.length === 2 &&
          !matchMedia('(prefers-reduced-motion:reduce)').matches
        ) {
          // 한 차례만 도착 층으로 넘어간다. 지도를 직접 조작하면 현재 단계에 머문다.
          walkPanel.classList.add('playing');
          timer = setTimeout(() => {
            if (journey && !sheet) startPart(1);
          }, 6500);
        }
      }
      function finishWalk() {
        const { to, room } = journey;
        clear();
        floor = to;
        page = Math.max(0, Math.floor(items().indexOf(room) / pageSize()));
        draw(true);
      }
      function navigate() {
        const { to, room, kind, legs, tip, direction, viaPool } = journey;
        const transfer = legs.length === 2,
          start = transfer && leg === legs[0];
        const via = kind === 'stairs' ? '계단' : '엘리베이터';
        const last = legs.at(-1);
        const title = to.id + ' ' + roomLabel(to, room);
        const atGoal = leg?.points.length === 1;
        const arrow = api.kiosk.prefs.contrast === 'high' ? '화살표' : '파란 화살표';
        const text = !leg
          ? tip
          : start
            ? (kind === 'stairs' ? '계단으로 ' : '엘리베이터로 ') +
              floorLabel(last.floor.id) +
              '까지 ' +
              direction +
              '.'
            : tip ||
              (atGoal
                ? '표시된 지점이 목적지입니다.'
                : leg.transfer
                  ? via + '에서 ' + arrow + '를 따라가세요.'
                  : '현재 위치에서 ' + arrow + '를 따라가세요.');
        const top = h(
          'div',
          { class: 'fg-walk-head' },
          icon('pin'),
          h('strong', null, title),
          button('길찾기 종료', finishWalk, { class: 'fg-walk-end' }, '길찾기 종료', icon('close')),
        );
        const actions = transfer
          ? h(
              'div',
              { class: 'fg-modes', role: 'group', 'aria-label': '층간 이동 방법' },
              [
                ['lift', '엘리베이터'],
                ['stairs', '계단'],
              ].map(([key, name]) =>
                button(
                  name + ' 이용',
                  () => choose(room, to, true, key),
                  { 'aria-pressed': String(key === kind), disabled:key === 'lift' && info.liftOut },
                  icon(key),
                  name,
                ),
              ),
            )
          : null;
        const steps = h(
          'div',
          { class: 'fg-itinerary' },
          legs.map((part, i) => {
            const from = i === 0;
            const title = from && transfer ? '출발 층 경로' : transfer ? '도착 층 경로' : '경로 다시 보기';
            return button(
              title,
              () => startPart(i, true, from),
              { 'aria-pressed': String(part === leg) },
              h('b', null, part.floor.id),
              h(
                'span',
                null,
                viaPool && transfer
                  ? from
                    ? '출발'
                    : '수영장 입구'
                  : from && transfer
                    ? '현재 위치 → ' + via
                    : transfer
                      ? via + ' → ' + (viaPool ? '수영장 입구' : '목적지')
                      : '현재 위치 → ' + (viaPool ? '수영장 입구' : '목적지'),
              ),
              icon(transfer ? 'next' : 'reset'),
            );
          }),
          viaPool
            ? button(
                '수영장 내부 위치',
                () => startPart(legs.length),
                { 'aria-pressed': String(!leg) },
                h('b', null, 'B2'),
                '내부 위치',
              )
            : null,
        );
        fill(walkPanel, [
          top,
          actions,
          legs.length ? h('div',{class:'fg-route-tools'},
            button('공간 상세 정보',e=>showPhoto(e.currentTarget,room,to,roomPhoto(room)),{},icon('info'),'공간 정보'),
            button('무장애 길찾기',e=>stepFree(e.currentTarget),{'aria-pressed':String(kind==='accessible')},
              icon('access'),kind==='accessible'?'무장애 안내 중':'무장애 길찾기'),
            button('모바일 길찾기',e=>showMobile(e.currentTarget),{},icon('phone'),'모바일 길찾기'),
          ) : null,
          h(
            'div',
            { class: 'fg-direction', 'aria-live': 'polite' },
            icon(start ? (kind === 'stairs' ? 'stairs' : 'lift') : leg ? 'target' : 'pin'),
            h('span', null, text),
          ),
          legs.length ? steps : null,
          !legs.length
            ? button('내 위치로 돌아가기', () => select(origin), { class: 'fg-walk-home' }, '내 위치로 돌아가기')
            : null,
        ]);
        walkPanel.dataset.transfer = String(transfer);
        walkPanel.dataset.pool = String(!!viaPool);
        walkPanel.dataset.step = String(legs.indexOf(leg));
      }
      function showExit(i, f = floor) {
        if ((all || journey) && i < 0) f = origin;
        // 출구를 바꿔 보는 동안에도 안내를 시작한 목록 위치를 보존한다.
        const previous = mode ? exitReturn : !all && !journey ? { floor, page, expanded, anchor, filter } : null;
        clear();
        exitReturn = previous;
        floor = f;
        exit = i;
        mode = 'paths';
        names = true;
        draw();
      }
      function closeGuide() {
        const previous = exitReturn;
        clear();
        if (previous?.floor === floor) ({ page, expanded, anchor, filter } = previous);
        draw(true);
      }
      function reset() {
        zoom = false;
        names = true;
        draw(true);
      }
      function items() {
        return rooms(floor).filter((r) => !filter || r.name.includes(filter));
      }
      function shortcut(name) {
        if (name === '안내데스크') {
          const f = floors.find((f) => f.id === '1F');
          choose(
            f.rooms.find((r) => r.name === name),
            f,
            true,
          );
          return;
        }
        const target = all ? origin : floor;
        const found = rooms(target).filter((r) => r.name.includes(name));
        if (found.length === 1) {
          choose(found[0], target, true);
          return;
        }
        const value = filter === name ? '' : name;
        clear();
        floor = target;
        filter = value;
        names = true;
        draw(true);
      }
      // The map and directory use the same operator overrides, including hidden photos.
      function pickRoom(r) {
        if (r.restricted) return;
        const src = roomPhoto(r);
        if (r.exitIndex >= 0 || (!src && !info.profile(r))) return choose(r, floor, !!filter);
        const from = stage.contains(document.activeElement) ? document.activeElement : stage;
        showPhoto(from, r, floor, src);
      }
      function map(resetCamera) {
        stage.dataset.guide = mode;
        if (!unavailable && !scene) {
          try {
            scene = Naroo3D.create(stage, floors, {
              floor: select,
              room: pickRoom,
              exit: (i) => showExit(i),
            });
          } catch (err) {
            console.warn('입체 지도를 시작할 수 없어 평면도를 표시합니다.', err);
            unavailable = true;
            all = false;
          }
        }
        if (unavailable) {
          const svg = plan(floor, active, pickRoom, zoom && !leg);
          annotate(svg, floor, here, exit, (i) => showExit(i), mode);
          global.NarooWalk.paint(svg, leg, undefined, floor.box[2] / 750);
          fill(stage, [svg]);
        } else {
          scene.set(
            {
              floor,
              all,
              active,
              zoom,
              here,
              names,
              mode,
              leg,
              exit,
              matches: filter ? items() : [],
              large: api.kiosk.prefs.text === 'large',
              contrast: api.kiosk.prefs.contrast === 'high',
            },
            resetCamera,
          );
        }
      }
      const exitTitle = (i) => exitName(floor, i) + ' · ' + floor.entries[i].label;
      function heading() {
        detail.removeAttribute('aria-description');
        const title = all
          ? '전체 층'
          : mode
            ? exit < 0
              ? '출구 · 비상구 안내'
              : exitTitle(exit)
            : active
              ? roomLabel(floor, active)
              : floor.name;
        detail.dataset.long = String(title.length > 10);
        const sub = all
          ? '층을 눌러 자세히 보세요'
          : mode
            ? ''
            : active
              ? journey
                ? !leg
                  ? '목적지 위치'
                  : leg.transfer
                    ? '도착 층 경로'
                    : journey.legs.length > 1
                      ? '출발 층 경로'
                      : '목적지 안내'
                : '선택한 공간'
              : filter
                ? filter + ' ' + items().length + '곳'
                : floor === origin
                  ? '지도에서 공간을 눌러 보세요'
                  : floorLabel(floor.id);
        fill(detail, [
          h(
            'div',
            { class: 'fg-title' },
            h('b', null, all ? '3D' : floor.id),
            h('div', null, h('strong', null, title), sub ? h('small', null, sub) : null),
          ),
          active
            ? button(
                zoom ? '전체 보기' : '선택 확대',
                () => {
                  zoom = !zoom;
                  draw();
                },
                { class: 'fg-focus' },
                icon(zoom ? 'reset' : 'expand'),
                zoom ? '전체 보기' : '선택 확대',
              )
            : null,
          active
            ? button('선택 해제', () => (journey ? finishWalk() : select(floor)), { class: 'fg-cancel' }, icon('close'))
            : null,
          button(
            '내 위치',
            () => select(origin),
            { class: 'fg-locate' },
            icon('target'),
            '내 위치',
            active ? null : h('b', null, here.floor),
          ),
        ]);
        fill(tools, [
          h(
            'span',
            { class: 'fg-hint' },
            icon('hand'),
            unavailable ? '지도나 목록에서 공간을 선택하세요' : '한 손가락 회전 · 두 손가락 확대',
          ),
          !unavailable && !all
            ? button(
                '이름표',
                () => {
                  names = !names;
                  draw();
                },
                { 'aria-pressed': String(names) },
                icon('labels'),
                '이름표',
              )
            : null,
          !unavailable ? button('처음 각도', reset, { class: 'fg-reset' }, icon('reset'), '초기화') : null,
          !unavailable
            ? h(
                'div',
                { class: 'fg-scale' },
                button('축소', () => scene.scaleBy(1 / 1.32), {}, icon('minus')),
                button('확대', () => scene.scaleBy(1.32), {}, icon('plus')),
              )
            : null,
        ]);
      }
      function draw(resetCamera = false) {
        root.dataset.expanded = String(expanded);
        map(resetCamera);
        if (!journey) fill(walkPanel, []);
        root.dataset.view = journey ? 'walking' : mode ? 'exit' : all ? 'stack' : filter ? 'filter' : 'rooms';
        heading();
        fill(tabs, [
          !unavailable
            ? button('전체 층', showAll, { 'aria-pressed': String(all) }, icon('layers'), h('span', null, '전체 층'))
            : null,
          floors.map((f) =>
            button(
              f.id,
              () => {
                const i = journey?.legs.findIndex((part) => part.floor === f);
                if (i >= 0) startPart(i);
                else if (journey?.viaPool && f === journey.to) startPart(journey.legs.length);
                else select(f);
              },
              { 'aria-pressed': String(!all && f === floor), 'data-here': String(f === origin) },
              h('strong', null, f.id),
              h('span', null, f.name),
            ),
          ),
        ]);
        fill(find, [
          button(
            '공간 검색',
            search,
            { class: 'fg-search-btn' },
            icon('search'),
            h('span', null, '공간명 또는 초성으로 검색'),
            icon('keys'),
          ),
          button(
            mode ? '안내 닫기' : '비상구 안내',
            () => (mode ? closeGuide() : showExit(-1)),
            { class: 'fg-key' },
            mode ? icon('close') : badge(),
            mode ? '안내 닫기' : '비상구 안내',
          ),
        ]);
        fill(
          quick,
          journey || mode || all
            ? []
            : facilities.map(([key, name]) =>
                button(
                  name + ' 바로 찾기',
                  () => shortcut(name),
                  { 'data-type': key, 'aria-pressed': String(filter === name || !!active?.name.includes(name)) },
                  icon(key),
                  name,
                ),
              ),
        );
        if (journey) {
          fill(list, []);
          fill(pager, []);
          navigate();
        } else if (mode) exits();
        else if (all) levels();
        else directory();
        api.fit();
      }
      function exits() {
        const same = floor === origin;
        const paths = floor.exits.filter((_, i) => confirmed(floor, here, i)).length;
        const hint = !same
          ? '현재 위치는 ' + here.floor + '입니다. 이 층은 출구 위치만 표시합니다.'
          : !paths || (exit >= 0 && !confirmed(floor, here, exit))
              ? '이동 경로가 확인되지 않았습니다. 현장 표지와 직원 안내를 따라 주세요.'
              : '녹색 경로가 현재 위치에서 출구까지 이어집니다. 현장 안내를 따라 주세요.';
        detail.setAttribute('aria-description', hint);
        const title = h(
          'div',
          { class: 'fg-exit-title' },
          h('strong', null, same ? '현재 위치에서 출구 찾기' : floor.id + ' 출구 위치'),
          h('span', null, hint),
        );
        fill(pager, [
          title,
          !same
            ? button('현재 층 안내', () => showExit(-1, origin), {}, here.floor + ' 안내')
            : exit >= 0
              ? button('전체 경로', () => showExit(-1))
              : null,
        ]);
        fill(
          list,
          floor.entries.map((entry, i) =>
            button(
              exitName(floor, i) + ' 선택',
              () => showExit(i),
              { 'aria-pressed': String(exit === i), 'data-kind': entry.kind },
              h('b', null, i + 1),
              h(
                'span',
                null,
                h(
                  'small',
                  null,
                  entry.kind === 'exit' ? '일반 출구' : '비상구',
                  confirmed(floor, here, i) ? ' · 경로 확인됨' : '',
                ),
                h('strong', null, entry.label),
              ),
              icon('next'),
            ),
          ),
        );
      }
      function levels() {
        fill(pager, [h('strong', null, '층별 주요 공간')]);
        fill(
          list,
          floors
            .slice()
            .reverse()
            .map((f) =>
              button(
                f.id + ' ' + f.name,
                () => select(f),
                {},
                h('b', null, f.id),
                h(
                  'span',
                  null,
                  rooms(f)
                    .filter((r) => !['util', 'tech', 'gate'].includes(r.raw.c))
                    .slice(0, 3)
                    .map((r) => r.name)
                    .join(' · '),
                ),
                icon('next'),
              ),
            ),
        );
      }
      const pageButtons = (idx, pages, go) =>
        h(
          'div',
          { class: 'fg-pages' },
          button('이전 목록', () => go(idx - 1), { disabled: idx === 0 }, icon('back')),
          h('b', { 'aria-live': 'polite' }, idx + 1, h('span', null, ' / ' + pages)),
          button('다음 목록', () => go(idx + 1), { disabled: idx + 1 >= pages }, icon('next')),
        );
      function turn(p) {
        page = Math.min(Math.max(0, p), Math.max(0, Math.ceil(items().length / pageSize()) - 1));
        directory();
      }
      function toggleDirectory() {
        if (!expanded) anchor = page * 2;
        else if (Math.floor(anchor / 8) !== page) anchor = page * 8;
        expanded = !expanded;
        page = Math.floor(anchor / pageSize());
        draw();
        pager.querySelector('.fg-size[aria-expanded]')?.focus({ preventScroll: true });
      }
      let refreshDialog = null;
      let closeDialog = null;
      const info = global.KioskKit.roomInfo.create(api, refreshGuide);
      const guide = global.NarooGuide;
      function paintState(el, r) {
        const value = info.info(r);
        el.textContent = value.p || value.tone !== 'quiet' ? value.status : '';
        el.dataset.tone = value.tone;
      }
      function refreshGuide() {
        list.querySelectorAll('[data-room-state]').forEach(el => {
          const room = floor.rooms.find(r => r.photoKey === el.dataset.roomState);
          if (room) paintState(el,room);
        });
        if (journey?.legs.length) {
          const blocked = journey.kind === 'accessible' && guide.accessible(journey,here,info.data);
          const outage = info.liftOut && journey.legs.length > 1 && journey.kind !== 'stairs';
          if (blocked || outage) {
            closeDialog?.(false);
            finishWalk();
            api.toast(blocked || '엘리베이터 운행이 중지되어 경로 안내를 종료했습니다.');
            return;
          }
          const lift = walkPanel.querySelector('[aria-label="엘리베이터 이용"]');
          if (lift) lift.disabled = info.liftOut;
        }
        refreshDialog?.();
      }
      // The 3D map opens on pointerup. Don't send the synthetic click to the new dialog.
      stage.addEventListener('touchend', (e) => {
        if (closeDialog && e.cancelable) e.preventDefault();
      }, { passive: false });
      function dialogFor(trigger, title, content, action, refresh) {
        if (closeDialog || sheet) return;
        pause();
        const { root, layer } = api.kiosk;
        const background = [...root.children].filter((el) => el !== layer && !el.inert);
        const close = button('닫기', () => closeDialog(), { class: 'kk-btn kk-btn--secondary' }, icon('close'), '닫기');
        const dialog = h('section', {
          class:'fg-photo-dialog',role:'dialog','aria-modal':'true','aria-label':title,
        },content,h('div',{class:'kk-modal__actions'},close,action));
        const overlay = h('div',{class:'kk-scrim fg-photo-overlay'},dialog);
        refreshDialog = refresh;
        closeDialog = (restoreFocus = true) => {
          overlay.remove();
          background.forEach((el) => { el.inert = false; });
          closeDialog = refreshDialog = null;
          if (restoreFocus) trigger.focus({ preventScroll:true });
        };
        dialog.onmousedown = (e) => {
          if (!e.target.closest('button')) e.preventDefault();
        };
        overlay.onclick = (e) => { if (e.target === overlay) closeDialog(); };
        overlay.onkeydown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            closeDialog();
          } else if (e.key === 'Tab') {
            e.preventDefault();
            const controls = [...dialog.querySelectorAll('button:enabled')];
            controls[(controls.indexOf(e.target)+(e.shiftKey ? -1 : 1)+controls.length)%controls.length].focus();
          } else if (e.key === 'PageDown' || e.key === 'PageUp') {
            e.preventDefault();
            dialog.querySelector('.fg-info')?.scrollBy(0,e.key === 'PageDown'?280:-280);
          }
        };
        background.forEach((el) => { el.inert = true; });
        layer.append(overlay);
        close.focus({ preventScroll:true });
      }
      function showPhoto(trigger, r, f, src) {
        const label = roomLabel(f,r);
        const detail = h('section',{class:'fg-info','aria-label':'공간 운영 정보'});
        const direct = button('무장애 길찾기',()=>{
          closeDialog(false);
          choose(r,f,true,'accessible');
          walkPanel.querySelector('button:enabled')?.focus({preventScroll:true});
        },{class:'kk-btn kk-btn--ghost'},icon('access'),'무장애 길찾기');
        const refresh = () => {
          info.render(detail,r);
          const approved = info.data?.rooms[r.photoKey]?.approved.includes(guide.key(here));
          const ready = approved && !guide.accessible(global.NarooWalk.route(floors,here,f,r,'accessible'),here,info.data);
          direct.hidden = direct.disabled = !ready;
        };
        refresh();
        const go = button('길찾기',()=>{
          closeDialog(false);
          choose(r,f);
          walkPanel.querySelector('button:enabled')?.focus({preventScroll:true});
        },{class:'kk-btn kk-btn--primary'},icon('pin'),'길찾기');
        dialogFor(trigger,floorLabel(f.id)+' '+label+(src?' 사진':' 상세 정보'),[
          h('h2',null,h('span',null,f.id),label),
          src ? h('img',{src,alt:label+' 사진',draggable:'false',
            onerror:(e)=>e.currentTarget.replaceWith(h('p',{role:'status'},'사진을 불러올 수 없습니다.'))}) : null,
          detail,
        ],[go,direct],refresh);
      }
      function showMobile(trigger) {
        const url = info.data?.mobileUrl;
        const name = journey.to.id + ' ' + roomLabel(journey.to,journey.room);
        const canvas = h('canvas',{role:'img','aria-label':'모바일 길찾기 QR 코드'});
        try {
          const payload = guide.mobile(journey,here,url);
          global.KioskQR.qrDrawCanvas(global.KioskQR.qrEncode(payload),canvas);
        } catch {
          api.toast('휴대폰 안내를 만들 수 없습니다. 안내데스크에 문의하세요.');
          return;
        }
        dialogFor(trigger,'모바일 길찾기',[
          h('h2',null,url?'모바일 길찾기':'휴대폰으로 경로 요약 받기'),
          h('div',{class:'fg-mobile'},h('strong',null,name),canvas,
            h('p',null,url?'휴대폰 카메라로 QR 코드를 스캔하면 층별 지도가 열립니다.':'휴대폰 카메라로 스캔하면 출발 층과 이동 방법을 글로 볼 수 있습니다.')),
        ]);
      }
      function stepFree(trigger) {
        const {to,room} = journey;
        const test = global.NarooWalk.route(floors,here,to,room,'accessible');
        const reason = guide.accessible(test,here,info.data);
        if (reason) {
          dialogFor(trigger,'무장애 길찾기',[h('h2',null,'무장애 길찾기'),
            h('div',{class:'fg-mobile'},h('strong',null,to.id+' '+roomLabel(to,room)),h('p',null,reason),
              h('p',null,'이동에 도움이 필요하면 안내데스크에 문의하세요.'))]);
          return;
        }
        choose(room,to,true,'accessible');
      }
      function daySchedule(trigger) {
        const f = floor;
        const body = h('section',{class:'fg-info fg-today'});
        let signature = '';
        function refresh() {
          const time = info.now();
          const rows = [];
          let missing = false;
          for (const r of rooms(f)) {
            if (!info.profile(r)) continue;
            const status = info.info(r);
            missing ||= status.missing;
            for (const event of status.timeline) rows.push({ r, event });
          }
          rows.sort((a,b)=>a.event.start.localeCompare(b.event.start));
          const next = JSON.stringify([time,missing,info.fresh(),rows.map(v=>[v.r.photoKey,v.event])]);
          if (signature === next) return;
          signature = next;
          const focus = document.activeElement?.dataset.slot;
          const scroll = body.scrollTop;
          fill(body,[
            h('p',null,time.date+' · '+(info.fresh() ? '일정을 누르면 공간 정보가 열립니다.' : '실시간 일정을 확인할 수 없습니다.')),
            missing ? h('p',null,'일부 운영 정보를 받지 못했어요. 안내데스크에서 확인해 주세요.') : null,
            ...rows.map(({r,event:e})=>{
              const active = e.start<=time.time && time.time<e.end;
              return button(roomLabel(f,r)+' '+e.start+' '+e.title,()=>{
                closeDialog(false);
                showPhoto(trigger,r,f,roomPhoto(r));
              },{class:'fg-time','data-active':String(active),'data-slot':r.photoKey+'-'+e.start+'-'+(e.part || '')},
              h('time',null,e.start+' – '+e.end),
              h('span',null,h('small',null,roomLabel(f,r)),e.title),
              h('b',null,guide.progress(e,time.time)),icon('next'));
            }),
            !rows.length && info.fresh() && !missing ? h('p',null,'이 층에 등록된 오늘 일정이 없습니다.') : null,
          ]);
          if (focus) (body.querySelector('[data-slot="'+focus+'"]') ||
            body.closest('[role=dialog]')?.querySelector('.kk-btn'))?.focus({preventScroll:true});
          body.scrollTop = scroll;
        }
        refresh();
        dialogFor(trigger,'오늘의 공간 일정',[h('h2',null,h('span',null,f.id),'오늘의 공간 일정'),body],null,refresh);
      }
      function roomRow(r, i) {
        const f = floor;
        const label = roomLabel(f, r);
        const main = button(
          label,
          () => choose(r, f, !!filter),
          { class: 'fg-room-main', 'aria-pressed': String(r === active) },
          filter && !unavailable ? h('b', null, i + 1) : dot(r),
          h('span', null, label),
          icon('next'),
        );
        if (filter) return main;
        const row = h('div', { class: 'fg-room-row' }, main);
        if (r.exitIndex >= 0) return row;
        const src = roomPhoto(r);
        const state = h('small', {class:'fg-state','data-room-state':r.photoKey});
        paintState(state,r);
        row.append(button(label+' 상세 정보',e=>showPhoto(e.currentTarget,r,f,src),
          {class:'fg-room-info','aria-haspopup':'dialog'},h('span',null,icon('info'),'상세 정보'),state));
        if (!src) return row;
        const open = button(
          label + ' 사진 크게 보기',
          () => showPhoto(open, r, f, src),
          { class: 'fg-photo-open', 'aria-haspopup': 'dialog' },
          h('img', { class: 'fg-room-photo', src, alt: label + ' 사진', draggable: 'false', onerror: () => open.remove() }),
          icon('expand'),
        );
        row.append(open);
        return row;
      }
      function directory() {
        const found = items(),
          count = pageSize(),
          pages = Math.ceil(found.length / count);
        fill(pager, [
          h('strong', null, floor.id + ' ' + (filter || '공간 목록')),
          h('span', null, found.length + '곳'),
          filter
            ? button(
                '전체 공간',
                () => {
                  filter = '';
                  page = 0;
                  draw();
                },
                { class: 'fg-show-all' },
                '전체 공간',
                icon('close'),
              )
            : null,
          !filter ? button('오늘의 공간 일정',e=>daySchedule(e.currentTarget),
            {class:'fg-size fg-day','aria-haspopup':'dialog'},icon('calendar'),'오늘 일정') : null,
          !filter && found.length > 2
            ? button(expanded ? '지도 보기' : '목록 펼치기', toggleDirectory,
                { class: 'fg-size', 'aria-expanded': String(expanded) },
                icon(expanded ? 'target' : 'expand'), expanded ? '지도 보기' : '목록 펼치기')
            : null,
          pages > 1 ? pageButtons(page, pages, turn) : null,
        ]);
        fill(list, found.slice(page * count, (page + 1) * count).map(roomRow));
      }
      let swipe = null,
        blockClick = false;
      list.addEventListener('pointerdown', (e) => {
        swipe = !all && !mode && !journey ? [e.clientX, e.clientY] : null;
        blockClick = false;
      });
      list.addEventListener('pointercancel', () => {
        swipe = null;
      });
      list.addEventListener('pointerup', (e) => {
        if (!swipe) return;
        const dx = e.clientX - swipe[0],
          dy = e.clientY - swipe[1];
        swipe = null;
        if (Math.abs(dx) > Math.max(36, list.getBoundingClientRect().width * 0.07, Math.abs(dy) * 1.45)) {
          blockClick = true;
          turn(page + (dx < 0 ? 1 : -1));
        }
      });
      list.addEventListener(
        'click',
        (e) => {
          if (blockClick && e.detail) {
            e.stopPropagation();
            blockClick = false;
          }
        },
        true,
      );

      function search() {
        if (sheet) return;
        pause();
        let scope = '',
          term = '',
          index = 0,
          keyboard;
        const from = document.activeElement;
        const order = [all ? origin : floor, ...floors.filter((f) => f !== (all ? origin : floor))];
        const data = order.flatMap((f) => [
          ...rooms(f)
            .filter((r) => !(r.exitIndex >= 0))
            .map((r) => ({
              f,
              r,
              name: roomLabel(f, r),
              words: [
                r.name,
                r.label,
                alias[r.name] || '',
                ...(r.raw.sub || []),
                r.name.includes('화장실') ? 'WC toilet' : '',
                r.name.includes('장애인') ? '휠체어 무장애' : '',
              ],
            })),
          ...f.entries.map((e, i) => ({
            f,
            exit: i,
            name: exitName(f, i) + ' · ' + e.label,
            words: [e.label, exitName(f, i), '출구', e.kind === 'emergency' ? '비상구' : '일반 출구'],
          })),
        ]);
        const input = h('input', {
          type: 'text',
          'aria-label': '공간명 또는 초성',
          maxlength: 24,
          autocomplete: 'off',
          inputmode: 'none',
          placeholder: '예) 수영장, ㅅㅇㅈ, 엘베',
        });
        const scopes = h('nav', { class: 'fg-scopes', 'aria-label': '검색 층' });
        const hits = h('div', { class: 'fg-hits' });
        const result = h('div', { class: 'fg-results' });
        const keyboardBox = h('div', { class: 'fg-type' });
        const close = () => {
          sheet?.remove();
          sheet = null;
          if (from?.isConnected && from !== document.body) from.focus({ preventScroll: true });
          else find.querySelector('button')?.focus({ preventScroll: true });
        };
        function pick(item) {
          close();
          if (item.r) choose(item.r, item.f, true);
          else showExit(item.exit, item.f);
          find.querySelector('button')?.focus({ preventScroll: true });
        }
        let found = [];
        function results() {
          found = data.filter((item) => (!scope || scope === item.f.id) && matches(item, term));
          const pages = Math.ceil(found.length / 8);
          fill(result, [
            h('strong', { 'aria-live': 'polite' }, (term ? '검색 결과 ' : '공간 및 출구 ') + found.length + '곳'),
            pages > 1
              ? pageButtons(index, pages, (i) => {
                  index = i;
                  results();
                })
              : null,
          ]);
          fill(
            hits,
            found.length
              ? found
                  .slice(index * 8, index * 8 + 8)
                  .map((item) =>
                    button(
                      item.f.id + ' ' + item.name,
                      () => pick(item),
                      {},
                      h('b', null, item.f.id),
                      h('span', null, item.name),
                      icon('next'),
                    ),
                  )
              : h(
                  'div',
                  { class: 'fg-empty' },
                  icon('search'),
                  h('strong', null, '검색 결과가 없어요'),
                  h('span', null, '다른 이름이나 초성으로 찾아보세요.'),
                  button('검색 초기화', clearSearch),
                ),
          );
        }
        function filters() {
          fill(
            scopes,
            ['', ...floors.map((f) => f.id)].map((id) =>
              button(
                (id || '전체') + ' 검색',
                () => {
                  scope = id;
                  index = 0;
                  filters();
                  results();
                },
                { 'aria-pressed': String(id === scope) },
                id || '전체 층',
              ),
            ),
          );
        }
        function update(value) {
          term = value;
          input.value = value;
          index = 0;
          results();
        }
        function type() {
          keyboard = ui.fullKeyboard({
            value: term,
            mode: /^[a-z]+$/i.test(term) ? 'en' : 'ko',
            maxLength: 24,
            onChange: update,
          });
          fill(keyboardBox, [keyboard]);
        }
        function clearSearch() {
          scope = '';
          filters();
          update('');
          type();
          input.focus({ preventScroll: true });
        }
        input.oninput = () => {
          update(input.value);
          type();
        };
        const field = h(
          'div',
          { class: 'fg-query' },
          icon('search'),
          input,
          button(
            '검색어 지우기',
            () => {
              update('');
              type();
              input.focus({ preventScroll: true });
            },
            {},
            icon('close'),
          ),
        );
        const dialog = h(
          'section',
          { class: 'fg-sheet', role: 'dialog', 'aria-label': '공간 검색', 'aria-modal': 'true' },
          h('header', null, h('strong', null, '어디를 찾으세요?'), button('닫기', close, {}, icon('close'), '닫기')),
          field,
          scopes,
          result,
          hits,
          keyboardBox,
        );
        sheet = h('div', { class: 'kk-scrim fg-scrim' }, dialog);
        sheet.onclick = (e) => {
          if (e.target === sheet) close();
        };
        sheet.onkeydown = (e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
          if (e.key === 'Enter' && e.target === input && !e.isComposing && found.length) {
            e.preventDefault();
            pick(found[0]);
          }
          if (e.key === 'Tab') {
            const focusable = [...dialog.querySelectorAll('input,button:not([disabled])')];
            if (e.shiftKey && e.target === focusable[0]) {
              e.preventDefault();
              focusable.at(-1).focus();
            } else if (!e.shiftKey && e.target === focusable.at(-1)) {
              e.preventDefault();
              focusable[0].focus();
            }
          }
        };
        api.kiosk.layer.append(sheet);
        filters();
        results();
        type();
        input.focus({ preventScroll: true });
      }
      const observer = new MutationObserver(() => draw());
      observer.observe(api.kiosk.root, { attributes: true, attributeFilter: ['data-contrast', 'data-text'] });
      api.onLeave(() => {
        pause();
        observer.disconnect();
        closeDialog?.(false);
        sheet?.remove();
        scene?.dispose();
      });
      info.poll();
      if (active) choose(active, floor, true);
      else draw();
      return root;
    },
  });
})(window);
