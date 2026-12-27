// 방문객용 보행선. 도면 revision 2의 문 중심과 복도 변곡점을 연결한다.
// 비상구 노선, 승인 상태, 문 방향은 읽거나 변경하지 않는다.
(function (global) {
  'use strict';
  const { walkable, source, validPoint, revision, trail } = global.NarooMap;
  const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const plans = new WeakMap();
  function layout(f) {
    if (plans.has(f)) return plans.get(f);
    const nodes = new Map(),
      edges = [],
      stops = new Map(),
      access = {};
    const node = (p) => {
      const loc = typeof p === 'number' ? f.raw.doors[p].slice(0, 2) : p;
      const key = loc.join(',');
      if (!nodes.has(key)) nodes.set(key, { p: loc, links: [] });
      return nodes.get(key);
    };
    function line(...via) {
      let prev;
      for (const p of via) {
        const cur = node(p);
        if (prev && prev !== cur) {
          if (!walkable(f, prev.p, cur.p)) throw Error('잘못된 복도 구간 ' + f.id + ' ' + prev.p + ' → ' + cur.p);
          prev.links.push(cur);
          cur.links.push(prev);
          edges.push([prev, cur]);
        }
        prev = cur;
      }
    }
    const stop = (name, p, tip = '', i = 0) => {
      const room = f.rooms.filter((r) => r.name === name)[i];
      if (!room) throw Error('도면과 다른 공간 ' + f.id + ' ' + name);
      stops.set(room, { node: node(p), tip, room });
    };
    // 각 층에서 엘리베이터에 붙은 주계단만 층간 이동에 사용한다.
    const core = (lift, stairs) => {
      stop('엘리베이터', lift);
      stop('계단', stairs);
      for (const [kind, label] of [
        ['lift', '엘리베이터'],
        ['stairs', '계단'],
      ])
        access[kind] = stops.get(f.rooms.find((r) => r.name === label));
    };
    // 직선 복도에 닿는 방문을 순서대로 연결한다. 숫자는 원본 doors의 인덱스다.
    const hall = (axis, positions, branches) => {
      const anchor = (n) => [n, axis];
      const xs = new Set(positions);
      for (const [name, id, note] of branches) {
        const x = f.raw.doors[id][0];
        xs.add(x);
        line(anchor(x), id);
        stop(name, id, note);
      }
      line(...[...xs].sort((a, b) => a - b).map(anchor));
    };
    if (f.id === '1F') {
      const lift = [1160, 707],
        desk = [1046, 670];
      core(lift, 7);
      line(16, [1089.6, 467], 10, [1090, 662.7], [1090, 670], [1090, 707], [1090, 796], [1090, 826], [1082, 826], 4);
      line(desk, [1090, 670]);
      line([1090, 707], [1152.3, 707], lift);
      line([1152.3, 707], 7);
      stop('안내데스크', desk);
      stop('정문', 2);
      line(2, [1089.6, 467], [1210, 467], [1210, 335], [1210, 244.4], [1210, 214], [1198, 214], 0);
      line([1210, 335], 19);
      line([1210, 244.4], 17);
      stop('동행나루', 19);
      stop('행복나루', 17);
      stop('링키실', 0);
      stop('방과후아카데미', 16);
      line(16, [1089.6, 339], [961.8, 339], 20);
      line([1089.6, 339], [1094.2, 339], 21);
      stop('신나루', 20, '방과후아카데미에서 안쪽 출입을 확인하세요.');
      stop('빛나루', 21, '방과후아카데미에서 안쪽 출입을 확인하세요.');
      line([1090, 662.7], [1223, 662.7], 8);
      line([1223, 662.7], 9);
      stop('화장실(여)', 8);
      stop('장애인 화장실(여)', 9);
      hall(
        796,
        [485, 1090],
        [
          ['나루지기실', 13],
          ['창의나루', 14],
          ['생각나루', 15],
          ['사랑나루', 25],
          ['키움나루', 26],
          ['상상나루', 11],
          ['세미나실', 12],
        ],
      );
      stop('사무실', [485, 796], '사무실 앞 복도까지 안내합니다.');
      line([1082, 826], [1082, 882], 3);
      stop('청소년자유공간(콤마)', 3);
      stop('후문', 4);
      line([1090, 826], [1192, 826], [1423.6, 826], [1428, 826], [1428, 822], [1428, 721], [1428, 610]);
      for (const [name, y, id] of [
        ['전화상담실', 822, 24],
        ['표현예술치료실', 721, 23],
        ['집단상담실', 610, 22],
      ]) {
        line([1428, y], id);
        stop(name, id);
      }
      line([1192, 826], 18);
      line([1423.6, 826], 6);
      stop('멀티미디어실', 18);
      stop('I WILL 사무실', 6);
    }
    if (f.id === '2F') {
      core(21, 14);
      line(14, [482.4, 409.5], [482.4, 475.3], [482.4, 597], [482.4, 760]);
      line(21, [482.4, 409.5]);
      hall(
        760,
        [482.4, 546],
        [
          ['화장실(남)', 13],
          ['장애인 화장실(남)', 11],
          ['상담실(미디어나루)', 9],
          ['조정실(영상편집실)', 19],
          ['방송나루', 20],
        ],
      );
      line([208.8, 760], 12);
      stop('화장실(여)', 12);
      line([482.4, 475.3], [668.2, 475.3], [1130, 475.3], 0);
      line([668.2, 475.3], 18);
      line([1130, 475.3], 15);
      stop('공조실', 18);
      stop('스튜디오 M / 스튜디오 H', 15);
      stop('열린공연 나루', 0);
      // 객석 중앙 통로와 무대 가장자리만 연결한다.
      line(0, [1445, 475.3], [1445, 202], [1490.4, 202], 2);
      line([1490.4, 202], [1617.5, 202], 3);
      line([1445, 475.3], [1445, 539], [1674, 539]);
      line([1445, 539], [1445, 876], [1604.3, 876], 6);
      for (const [name, p] of [
        ['무대', [1674, 539]],
        ['조정실', 2],
        ['준비실(분장실)', 3],
        ['다힘실', 6],
      ])
        stop(name, p, '공연장 안쪽은 직원 안내에 따라 이동하세요.');
      const oldGate = f.rooms.find((r) => r.exitIndex === -1);
      if (oldGate) {
        line([1445, 876], [1478.7, 876], 7);
        stop(oldGate.name, 7);
      }
    }
    if (f.id === '3F') {
      core(11, 5);
      line(5, [477.2, 405], [477.2, 408], [477.2, 508], [477.2, 763], [325.5, 763], [187, 763]);
      line(11, [477.2, 405]);
      line([477.2, 408], 0);
      line([477.2, 508], 1);
      line([187, 763], 2);
      line([187, 763], 3);
      line([325.5, 763], 4);
      stop('화장실(남)', 2);
      stop('화장실(여)', 3);
      stop('장애인 화장실(남)', 4);
      stop('체육관', 0);
      line(0, [763, 408], [763, 315.6], [763, 222], [763, 126], [763, 112], [1660, 112], [1660, 254.6], 6);
      line(1, [693, 508], [693, 929], [668, 929]);
      for (const [name, id] of [
        ['여자 휴게실', 10],
        ['기자재 창고', 9],
        ['남자 휴게실', 8],
      ]) {
        line([763, f.raw.doors[id][1]], id);
        stop(name, id, '체육관 가장자리 통로를 이용하세요.');
      }
      stop('사물함', [668, 929]);
      stop('창고 - 도구보관함', 6, '체육관 가장자리 통로를 이용하세요.');
    }
    if (f.id === 'B1') {
      const lift = [822, 296];
      core(lift, 6);
      line(6, [834, 296], [834, 362], [834, 696]);
      line(lift, [834, 296]);
      line([834, 362], [766, 362], [696.9, 362], 10);
      line([696.9, 362], 9);
      stop('화장실(여)', 9);
      stop('화장실(남)', 10);
      hall(
        696,
        [834, 958],
        [
          ['건강나루', 0],
          ['소리나루', 1],
          ['피아노나루', 2],
        ],
      );
      line([958, 696], [958, 624.4], [958, 468.1], 4);
      line([958, 624.4], 3, [1176, 624.4], [1291, 624.4], [1291, 634.7], 8);
      stop('생활체육팀 사무실', 4);
      stop('수영장 입구', 3);
      stop('수영장', 3, '수영장 입구까지 안내합니다. 입장 방법은 직원에게 확인하세요.');
      stop('계단', [1291, 624.4], '수영장 입구 안쪽 계단입니다.', 1);
      stop('탈의실(여)', 8, '수영장 입장 절차를 먼저 확인하세요.');
      for (const [name, i] of [
        ['샤워실(여)', 0],
        ['계단', 2],
      ])
        stop(name, 3, '수영장 입구까지 안내합니다. 내부 이동은 직원에게 확인하세요.', i);
    }
    if (f.id === 'B2') {
      core(7, 8);
      line(7, [549.7, 544.8], 8);
      line([549.7, 544.8], [549.7, 624], [544, 624], [210.2, 624], 10);
      line([544, 624], 2);
      stop('보조 탈의실', 2);
      stop('장애인용 화장실', 10);
      // 도면상 보조 탈의실 반대편은 비상구다. 해당 문을 일반 입구로 사용하지 않는다.
      stop('공조실', [544, 624], '설비실 출입문은 도면에 없습니다. 로비에서 직원에게 문의하세요.');
    }
    const graph = { nodes, edges, stops, access, joins: new Map() };
    plans.set(f, graph);
    return graph;
  }
  // 키오스크를 옮긴 경우 실제 좌표에서 보이는 복도의 가장 가까운 지점으로 합류한다.
  function join(f, graph, point) {
    if (!validPoint(point, f)) return null;
    const key = point.join(',');
    if (graph.joins.has(key)) return graph.joins.get(key);
    const nearest = graph.nodes.get(key);
    if (nearest) return [{ node: nearest, points: [point] }];
    const blocks = f.raw.rooms.filter((r) => r.c !== 'hall' && r.c !== 'gate').map(source.pts);
    const zone = ([x, y]) => blocks.some((poly) => source.inside(x, y, poly));
    function free(a, b) {
      if (!walkable(f, a, b)) return false;
      const n = Math.ceil(distance(a, b) / 4);
      for (let i = 1; i < n; i++) {
        if (zone([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
      }
      return true;
    }
    const candidates = [];
    for (const [a, b] of graph.edges) {
      const [x, y] = a.p,
        dx = b.p[0] - x,
        dy = b.p[1] - y;
      const t = Math.max(0, Math.min(1, ((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy)));
      const q = [x + dx * t, y + dy * t];
      const d = distance(point, q);
      if (d > 0.0001 && !free(point, q)) continue;
      for (const dest of [a, b]) {
        const points = [point];
        if (d > 0.0001) points.push(q);
        if (distance(q, dest.p) > 0.0001) points.push(dest.p);
        candidates.push({ node: dest, d, points });
      }
    }
    const best = Math.min(...candidates.map((c) => c.d));
    if (best < Infinity) {
      const entry = candidates.filter((c) => c.d === best);
      graph.joins.set(key, entry);
      return entry;
    }
    // 설치점이 실내라면 다른 방을 통과하지 않고 해당 실의 입구까지만 연결한다.
    for (const [room, { node, tip }] of graph.stops) {
      if (!tip && source.inside(...point, source.pts(room.raw)) && walkable(f, point, node.p))
        return [{ node, points: [point, node.p] }];
    }
    return null;
  }
  function compact(points) {
    const path = [];
    for (const p of points) {
      if (path.length && distance(path.at(-1), p) < 0.0001) continue;
      if (path.length > 1) {
        const a = path.at(-2),
          b = path.at(-1);
        if (Math.abs(distance(a, b) + distance(b, p) - distance(a, p)) < 1e-7) path.pop();
      }
      path.push(p);
    }
    return path;
  }
  function path(f, from, stop) {
    const graph = layout(f),
      starts = from.node ? [{ node: from.node, points: [from.node.p] }] : join(f, graph, from);
    if (!starts || !stop) return null;
    const queue = starts.map((s) => ({
      ...s,
      cost: s.points.slice(1).reduce((v, p, i) => v + distance(s.points[i], p), 0),
    }));
    const seen = new Set();
    while (queue.length) {
      queue.sort((a, b) => b.cost - a.cost);
      const { node, points, cost } = queue.pop();
      if (seen.has(node)) continue;
      if (node === stop.node) {
        const route = compact(points);
        return route.every((p, i) => !i || walkable(f, route[i - 1], p)) ? route : null;
      }
      seen.add(node);
      for (const next of node.links)
        if (!seen.has(next))
          queue.push({ node: next, points: [...points, next.p], cost: cost + distance(node.p, next.p) });
    }
    return null;
  }
  function route(floors, here, to, room, kind = 'lift') {
    const origin = floors.find((f) => f.id === here.floor);
    const result = { to, room, kind, legs: [], tip: '연결된 통로를 찾지 못했습니다. 안내데스크에 문의하세요.' };
    if (revision !== 2 || !origin || !to.rooms.includes(room) || room.restricted || !['lift', 'stairs', 'accessible'].includes(kind)) return result;
    const stepFree = kind === 'accessible';
    const transfer = stepFree ? 'lift' : kind;
    if (stepFree && (room.name === '계단' || room.raw.c === 'tech' || room.exitIndex >= 0)) return result;
    let end = to,
      stop = layout(to).stops.get(room);
    if (
      to.id === 'B2' &&
      !stop &&
      [
        '수영장',
        '수영장(유아)',
        '체온유지실',
        '계단',
        '의무실',
        '강사실',
        '탈의실(남)',
        '화장실',
        '샤워실(남)',
      ].includes(room.name)
    ) {
      end = floors.find((f) => f.id === 'B1');
      stop = layout(end).stops.get(end.rooms.find((r) => r.name === '수영장 입구'));
      result.viaPool = true;
    }
    if (!stop || (stepFree && (result.viaPool || stop.tip))) return result;
    const legs = [];
    let start = here.point;
    if (origin !== end) {
      const board = layout(origin).access[transfer];
      const first = path(origin, start, board);
      if (!first) return result;
      legs.push({ floor: origin, points: first, target: board.room });
      start = layout(end).access[transfer];
      result.direction = floors.indexOf(origin) < floors.indexOf(end) ? '올라가세요' : '내려가세요';
    }
    const last = path(end, start, stop);
    if (!last) return result;
    legs.push({ floor: end, points: last, target: stop.room, transfer: origin !== end });
    result.legs = legs;
    result.tip = result.viaPool ? 'B1 수영장 입구에서 B2 내부 이동 방법을 확인하세요.' : stop.tip;
    return result;
  }
  function paint(root, leg, project = (p) => p, scale = 1) {
    if (!leg) return;
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.classList.add('fg-walk');
    group.setAttribute('pointer-events', 'none');
    const points = leg.points.map(project);
    if (points.length > 1) trail(group, points, scale, true);
    const pin = (point, cls) => {
      const c = document.createElementNS(group.namespaceURI, 'circle');
      for (const [k, v] of Object.entries({ cx: point[0], cy: point[1], class: cls, r: 11 * scale }))
        c.setAttribute(k, v);
      group.append(c);
    };
    if (leg.transfer) pin(points[0], 'fg-transfer-origin');
    pin(points.at(-1), 'fg-arrive');
    root.append(group);
  }
  global.NarooWalk = { route, paint };
})(window);
