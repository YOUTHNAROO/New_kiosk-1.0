// 유스나루_3D안내도.html의 모델, 카메라, 표지 및 이름표 코드를 키오스크용으로 통합.
// Three.js와 OrbitControls는 잠금 파일의 동일 버전을 로컬로 묶는다.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function create(stage, floors, actions) {
  const { C, roomPaint, WT, pts, mid, inside, wallsOf } = window.NarooMap.source;
  const FLOORS = floors.map((f) => ({ ...f.raw, entries: f.entries })).reverse();
  const gl = document.createElement('canvas'),
    ov = document.createElement('canvas'),
    overlay = document.createElement('div');
  gl.className = 'fg-3d';
  ov.className = 'fg-ink';
  overlay.className = 'fg-overlay';
  gl.setAttribute('aria-label', '입체 배치도. 한 손가락으로 회전하고 두 손가락으로 확대합니다.');
  ov.setAttribute('aria-hidden', 'true');
  const marker = document.createElement('div');
  marker.className = 'fg-here';
  marker.hidden = true;
  marker.textContent = '현재 위치';
  overlay.append(marker);
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  lines.classList.add('fg-lines');
  lines.setAttribute('aria-hidden', 'true');
  stage.replaceChildren(gl, ov, lines, overlay);
  let hits = [],
    config = null;
  const WH = 42,
    OX = 960,
    OZ = 540,
    FONT = '"Pretendard Variable",Pretendard,"Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif';
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  /* ---------- 도형 쌓기: 꼭짓점 색을 쓰는 한 덩어리 메시 ---------- */
  class Build {
    constructor() {
      this.p = [];
      this.n = [];
      this.c = [];
    }
    tri(a, b, c, n, col) {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
        w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
        k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (k[0] * n[0] + k[1] * n[1] + k[2] * n[2] < 0) [b, c] = [c, b];
      for (const q of [a, b, c]) {
        this.p.push(q[0] - OX, q[1], q[2] - OZ);
        this.n.push(...n);
        this.c.push(col.r, col.g, col.b);
      }
    }
    face(p, y, col) {
      const v = p.map((q) => new THREE.Vector2(q[0], q[1]));
      if (THREE.ShapeUtils.area(v) < 0) v.reverse();
      for (const t of THREE.ShapeUtils.triangulateShape(v, []))
        this.tri(...t.map((i) => [v[i].x, y, v[i].y]), [0, 1, 0], col);
    }
    prism(p, y0, y1, top, side) {
      top = col(top);
      side = side ? col(side) : top;
      this.face(p, y1, top);
      const A = THREE.ShapeUtils.area(p.map((q) => new THREE.Vector2(...q))) > 0 ? 1 : -1;
      p.forEach((a, i) => {
        const b = p[(i + 1) % p.length],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          n = [((b[1] - a[1]) / L) * A, 0, (-(b[0] - a[0]) / L) * A];
        this.tri([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], n, side);
        this.tri([a[0], y0, a[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], n, side);
      });
    }
    box(x1, z1, x2, z2, y0, y1, top, side) {
      this.prism(
        [
          [x1, z1],
          [x2, z1],
          [x2, z2],
          [x1, z2],
        ],
        y0,
        y1,
        top,
        side,
      );
    }
    bar(x1, z1, x2, z2, t, y0, y1, top, side) {
      const L = Math.hypot(x2 - x1, z2 - z1),
        nx = ((-(z2 - z1) / L) * t) / 2,
        nz = (((x2 - x1) / L) * t) / 2;
      this.prism(
        [
          [x1 + nx, z1 + nz],
          [x2 + nx, z2 + nz],
          [x2 - nx, z2 - nz],
          [x1 - nx, z1 - nz],
        ],
        y0,
        y1,
        top,
        side,
      );
    }
    arrow(x, z, dx, dz, L, c) {
      const nx = -dz,
        nz = dx,
        q = (a, b) => [x + dx * a + nx * b, z + dz * a + nz * b];
      this.prism(
        [q(0, -7), q(L - 22, -7), q(L - 22, -18), q(L, 0), q(L - 22, 18), q(L - 22, 7), q(0, 7)],
        1.2,
        4,
        c,
        '#0b7a3b',
      );
    }
    ring(cx, cz, rx, rz, t, y, c, a0 = 0, a1 = Math.PI * 2) {
      const N = 48;
      for (let i = 0; i < N; i++) {
        const p = a0 + ((a1 - a0) * i) / N,
          q = a0 + ((a1 - a0) * (i + 1)) / N;
        this.bar(
          cx + rx * Math.cos(p),
          cz + rz * Math.sin(p),
          cx + rx * Math.cos(q),
          cz + rz * Math.sin(q),
          t,
          y - 0.4,
          y,
          c,
        );
      }
    }
    mesh() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));
      m.castShadow = m.receiveShadow = true;
      return m;
    }
  }
  const cache = {},
    col = (h) => (h.isColor ? h : cache[h] || (cache[h] = new THREE.Color(h)));
  const grow = (p, d) => {
    const A = THREE.ShapeUtils.area(p.map((q) => new THREE.Vector2(...q))) > 0 ? 1 : -1,
      N = p.length,
      e = p.map((a, i) => {
        const b = p[(i + 1) % N],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]),
          n = [((b[1] - a[1]) / L) * A * d, (-(b[0] - a[0]) / L) * A * d];
        return [
          [a[0] + n[0], a[1] + n[1]],
          [b[0] + n[0], b[1] + n[1]],
        ];
      });
    return e.map((s, i) => {
      const r = e[(i + N - 1) % N],
        x1 = r[0][0],
        y1 = r[0][1],
        x2 = r[1][0],
        y2 = r[1][1],
        x3 = s[0][0],
        y3 = s[0][1],
        x4 = s[1][0],
        y4 = s[1][1],
        D = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      if (Math.abs(D) < 1e-3) return s[0];
      const a = x1 * y2 - y1 * x2,
        b = x3 * y4 - y3 * x4;
      return [(a * (x3 - x4) - (x1 - x2) * b) / D, (a * (y3 - y4) - (y1 - y2) * b) / D];
    });
  };

  const PROPS = {
    stairs(b, x1, z1, x2, z2, ax) {
      const L = ax === 'x' ? x2 - x1 : z2 - z1,
        n = Math.max(5, Math.round(L / 15));
      for (let i = 0; i < n; i++) {
        const s = (L * i) / n,
          e = (L * (i + 1)) / n,
          h = 3 + ((WH * 0.82 - 3) * (i + 1)) / n;
        ax === 'x'
          ? b.box(x1 + s, z1, x1 + e, z2, 1, h, i % 2 ? '#cfd5df' : '#dde2ea', '#b3bbc9')
          : b.box(x1, z2 - e, x2, z2 - s, 1, h, i % 2 ? '#cfd5df' : '#dde2ea', '#b3bbc9');
      }
    },
    pool(b, x1, z1, x2, z2, n) {
      b.box(x1 - 14, z1 - 14, x2 + 14, z2 + 14, 1, 5, '#ffffff', '#d5dfe8');
      b.box(x1, z1, x2, z2, 5, 5.6, '#2fa9e0');
      for (let i = 1; i < n; i++) {
        const z = z1 + ((z2 - z1) * i) / n;
        for (let x = x1 + 6, k = 0; x < x2 - 6; x += 24, k++)
          b.bar(x, z, Math.min(x + 24, x2 - 6), z, 4, 5.6, 8, k % 2 ? '#ffffff' : '#ff7d5c');
      }
      for (let i = 0; i < n; i++) {
        const z = z1 + ((z2 - z1) * (i + 0.5)) / n;
        b.bar(x1 + 26, z, x2 - 26, z, 5, 5.6, 6, '#1d86bd');
        b.box(x1 - 13, z - 14, x1 - 3, z + 14, 5, 15, '#f4f7fa', '#b9c6d3');
      }
    },
    kidpool(b) {
      const p = [],
        q = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2,
          r = 1 + 0.13 * Math.cos(2 * a - 0.5) + 0.07 * Math.cos(3 * a);
        p.push([830 + 158 * r * Math.cos(a), 868 + 76 * r * Math.sin(a)]);
        q.push([830 + 174 * r * Math.cos(a), 868 + 92 * r * Math.sin(a)]);
      }
      b.prism(q, 1, 5, '#ffffff', '#d5dfe8');
      b.prism(p, 5, 5.8, '#55c3ec');
    },
    cross(b, x1, z1, x2, z2) {
      b.bar(x1, z1, x2, z2, 3, 1, 2.4, '#7d8697');
      b.bar(x1, z2, x2, z1, 3, 1, 2.4, '#7d8697');
    },
    lockers(b, x1, z1, x2, z2) {
      for (let i = 0; i < 4; i++) {
        const s = (x2 - x1) / 4;
        b.box(x1 + s * i + 1, z1 + 18, x1 + s * (i + 1) - 1, z1 + 48, 1, 40, '#e8ecf2', '#8d97a8');
        b.box(x1 + s * i + 1, z2 - 48, x1 + s * (i + 1) - 1, z2 - 18, 1, 40, '#e8ecf2', '#8d97a8');
      }
    },
    court(b) {
      const w = '#ffffff',
        Y = 2.6,
        T = 5,
        L = (x1, z1, x2, z2) => b.bar(x1, z1, x2, z2, T, 1.2, Y, w);
      const x1 = 790,
        x2 = 1650,
        z1 = 309.6,
        z2 = 770.4,
        cx = 1220,
        cz = 540,
        M = 860 / 28,
        K = 5.8 * M,
        H = 2.45 * M,
        R = 1.8 * M;
      b.box(x1, z1, x2, z2, 1, 1.8, '#e6b46d');
      L(x1, z1, x2, z1);
      L(x1, z2, x2, z2);
      L(x1, z1, x1, z2);
      L(x2, z1, x2, z2);
      L(cx, z1, cx, z2);
      b.ring(cx, cz, R, R, T, Y, w);
      b.box(x1, cz - H, x1 + K, cz + H, 1, 2.1, '#5aa9dc');
      b.box(x2 - K, cz - H, x2, cz + H, 1, 2.1, '#5aa9dc');
      for (const [a, c] of [
        [x1, x1 + K],
        [x2 - K, x2],
      ]) {
        L(a, cz - H, c, cz - H);
        L(a, cz + H, c, cz + H);
        L(a, cz - H, a, cz + H);
        L(c, cz - H, c, cz + H);
      }
      b.ring(x1, cz, R, R, T, Y + 0.3, w, -Math.PI / 2, Math.PI / 2);
      b.ring(x2, cz, R, R, T, Y + 0.3, w, Math.PI / 2, Math.PI * 1.5);
      for (const [x, s] of [
        [x1 - 14, 1],
        [x2 + 14, -1],
      ]) {
        b.box(x - 4, cz - 4, x + 4, cz + 4, 1, 62, '#3b4560');
        b.box(x + s * 10 - 2, cz - 28, x + s * 10 + 2, cz + 28, 44, 80, '#ffffff', '#e8ecf2');
        b.ring(x + s * 23, cz, 10, 10, 3, 54, '#ff6a1f');
      }
    },
    theater(b) {
      b.box(1677.5, 195, 1786, 882.5, 1, 13, '#a98be8', '#6d53b5');
      for (let r = 0; r < 7; r++)
        for (let i = 0; i < 24; i++) {
          const z = 212 + i * 27.6;
          if (i === 11 || i === 12) continue;
          const x = 1470 + r * 28,
            y = 1 + (6 - r) * 1.6;
          b.box(x, z, x + 13, z + 20, 1, y + 7, '#9a86d6', '#7f6bbd');
          b.box(x - 4, z, x, z + 20, 1, y + 17, '#ab98e3', '#7f6bbd');
        }
    },
  };

  /* ---------- 층 만들기 ---------- */

  let renderer, scene, cam, ctl, sun;
  const G = {},
    state = { f: '1f', top: false, names: true, sel: null };
  function buildFloor(f) {
    const b = new Build(),
      w = wallsOf(f);
    b.prism(grow(f.slab, 16), -20, 0, C.hall, '#26345a');
    f.rooms.forEach((r, i) => r.nowall || b.prism(r.r ? pts(r) : r.p, 0, 1 + i * 0.02, roomPaint(r)));
    for (const s of w.seg) b.bar(s[0], s[1], s[2], s[3], WT, 0, WH, '#3d4a68', '#ffffff');
    for (const d of w.doors) {
      const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]),
        ux = (d.b[0] - d.a[0]) / L,
        uy = (d.b[1] - d.a[1]) / L;
      const mx = (d.a[0] + d.b[0]) / 2,
        my = (d.a[1] + d.b[1]) / 2,
        gate = f.exits.findIndex((e) => Math.hypot(e[0] - mx, e[1] - my) < 8),
        ex = gate >= 0,
        normal = ex && f.entries[gate].kind === 'exit';
      b.bar(...d.a, ...d.b, WT + 16, 0.8, 1.8, normal ? '#86c2ff' : ex ? '#6fd69a' : '#ffa066');
      b.bar(
        ...d.a,
        ...d.b,
        ex ? 5 : 4,
        1,
        WH * (ex ? 0.86 : 0.7),
        normal ? '#427bd5' : ex ? '#35c274' : '#ff9a5e',
        normal ? '#2356b2' : ex ? '#0f9d4c' : '#ff6a1f',
      );
      if (L > 60) {
        const m = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2];
        b.bar(
          m[0] - ux * 0.8,
          m[1] - uy * 0.8,
          m[0] + ux * 0.8,
          m[1] + uy * 0.8,
          ex ? 6 : 5,
          1,
          WH * (ex ? 0.86 : 0.7) + 0.4,
          normal ? '#16376f' : ex ? '#07602d' : '#b8420a',
        );
      }
    }
    const arrows = new Build();
    for (const [i, [x, y, dx, dy, o]] of f.exits.entries()) {
      const color = f.entries[i].kind === 'exit' ? '#2356b2' : '#12a150';
      o
        ? arrows.arrow(x + dx * 14, y + dy * 14, dx, dy, 52, color)
        : arrows.arrow(x - dx * 62, y - dy * 62, dx, dy, 48, color);
    }
    for (const [k, ...a] of f.props) PROPS[k](b, ...a);
    const g = new THREE.Group();
    g.add(b.mesh(), arrows.mesh());
    scene.add(g);
    G[f.id] = g;
  }
  const GAP = 540,
    cur = () => FLOORS.find((f) => f.id === state.f);

  /* ---------- 카메라 ---------- */
  const AZ = -0.3,
    EL = 0.93;
  const need = (f, y = 0) =>
    grow(f.slab, 16)
      .flatMap((p) => [
        [p[0] - OX, y - 20, p[1] - OZ],
        [p[0] - OX, y + WH, p[1] - OZ],
      ])
      .concat(
        state.f === 'all'
          ? []
          : (f.exits || [])
              .filter((e) => e[4])
              .flatMap((e) =>
                [-38, 38].flatMap((q) => [
                  [e[0] + e[2] * 105 - OX + q, 0, e[1] + e[3] * 105 - OZ - 30],
                  [e[0] + e[2] * 105 - OX + q, 0, e[1] + e[3] * 105 - OZ + 45],
                ]),
              ),
      );
  function aim(
    az,
    el,
    W = stage.clientWidth,
    H = stage.clientHeight,
    pad = state.f === 'all' ? { l: W > 620 ? 185 : 70, r: 20, t: 28, b: 34 } : { l: 28, r: 28, t: 38, b: 34 },
  ) {
    const P = state.f === 'all' ? FLOORS.flatMap((f, i) => need(f, (2 - i) * GAP)) : need(cur());
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)),
      r = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)),
      u = new THREE.Vector3().crossVectors(d, r);
    let a = 1e9,
      b = -1e9,
      c = 1e9,
      e = -1e9;
    for (const q of P) {
      const v = new THREE.Vector3(...q),
        x = v.dot(r),
        y = v.dot(u);
      a = Math.min(a, x);
      b = Math.max(b, x);
      c = Math.min(c, y);
      e = Math.max(e, y);
    }
    const z = Math.min((W - pad.l - pad.r) / (b - a), (H - pad.t - pad.b) / (e - c)),
      t = r
        .clone()
        .multiplyScalar((a + b) / 2 + (pad.r - pad.l) / 2 / z)
        .add(u.clone().multiplyScalar((c + e) / 2 + (pad.t - pad.b) / 2 / z));
    return { t, d, z };
  }
  function setCam({ t, d, z }) {
    ctl.target.copy(t);
    cam.position.copy(t).addScaledVector(d, 4000);
    cam.zoom = z;
    cam.updateProjectionMatrix();
    ctl.update();
  }
  let tw = 0;
  function go(to) {
    cancelAnimationFrame(tw);
    if (still || !go.ready) {
      go.ready = true;
      setCam(to);
      draw();
      return;
    }
    const f = { t: ctl.target.clone(), d: cam.position.clone().sub(ctl.target).normalize(), z: cam.zoom },
      s = performance.now();
    const step = (n) => {
      let k = Math.min(1, (n - s) / 420);
      k = 1 - (1 - k) ** 3;
      setCam({ t: f.t.clone().lerp(to.t, k), d: f.d.clone().lerp(to.d, k).normalize(), z: f.z * (to.z / f.z) ** k });
      draw();
      if (k < 1) tw = requestAnimationFrame(step);
    };
    tw = requestAnimationFrame(step);
  }
  const home = () => (state.f === 'all' ? aim(-0.46, 0.46) : state.top ? aim(0, 1.5698) : aim(AZ, EL));

  /* ---------- 이름표 ---------- */
  const I = {
    woman(c) {
      c.beginPath();
      c.arc(12, 4.3, 2.3, 0, 7);
      c.fill();
      c.fill(
        new Path2D('M12 7.4c-1.7 0-2.6.8-3 2.1L6.8 16.2h2.7V21.6h5v-5.4h2.7L15 9.5c-.4-1.300-1.300-2.100-3-2.100z'),
      );
    },
    man(c) {
      c.beginPath();
      c.arc(12, 4.3, 2.3, 0, 7);
      c.fill();
      c.fill(
        new Path2D('M8.700 7.500h6.600c1 0 1.500.6 1.500 1.500v6h-2v6.600H9.200V15h-2V9c0-.9.500-1.500 1.500-1.500z'),
      );
    },
    wheel(c) {
      c.beginPath();
      c.arc(10, 4, 2.1, 0, 7);
      c.fill();
      c.lineWidth = 2.1;
      c.lineCap = c.lineJoin = 'round';
      c.stroke(new Path2D('M10 7.500v6h5.200l2.300 5.500M10 10h4.300M7.300 11.300a5.200 5.200 0 1 0 7 6.600'));
    },
    ev(c) {
      c.lineWidth = 1.8;
      c.lineJoin = 'round';
      c.strokeRect(4.5, 3, 15, 18);
      c.fill(new Path2D('M8.600 6.500l3.400 0 3.400 0-3.400 0zM12 6l3.300 4.600H8.700zM12 18l-3.300-4.600h6.600z'));
    },
    stair(c) {
      c.lineWidth = 2.5;
      c.lineJoin = 'round';
      c.lineCap = 'round';
      c.stroke(new Path2D('M3.500 19.500h4.300v-4.500h4.300v-4.500h4.300V6h4.100'));
    },
  };

  function placeHit(i, cls, label, run, x, y) {
    let el = hits[i];
    if (!el) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = cls;
      el.setAttribute('aria-label', label);
      if (cls === 'fg-exit-btn') {
        const arrow = document.createElement('span');
        arrow.className = 'fg-outward';
        arrow.append(document.createElement('i'), document.createElement('i'));
        el.append(window.NarooMap.badge(), arrow);
        el.dataset.number = String(i + 1);
      } else el.textContent = label;
      // 포인터 탭은 아래에서 지도 제스처와 구분하고 키보드·보조기기 클릭은 그대로 받는다.
      el.onclick = (event) => {
        if (event.detail === 0) run();
      };
      hits.push(el);
      overlay.append(el);
    }
    el.style.left = x + 'px';
    el.style.top = y + 'px';
  }
  function signs(at, k, placed) {
    const floor = config.floor;
    const project = ([a, b]) => at(a, 5, b).map((px) => px / k);
    window.NarooMap.links(lines, floor, config.here, { mode: config.mode, index: config.exit, project });
    const leg = config.leg;
    window.NarooWalk.paint(lines, leg, project);
    if (leg) {
      // 선을 덮는 방 이름표를 피한다.
      const points = leg.points.map(project);
      for (let i = 1; i < points.length; i++) {
        const [a, b] = points[i - 1],
          [x, y] = points[i],
          n = Math.max(1, Math.ceil(Math.hypot(x - a, y - b) / 16));
        for (let j = 0; j <= n; j++) {
          const px = (a + ((x - a) * j) / n) * k,
            py = (b + ((y - b) * j) / n) * k;
          placed.push([px - 12 * k, py - 12 * k, px + 12 * k, py + 12 * k]);
        }
      }
    }
    cur().exits.forEach(([x, y, dx, dy, out], i) => {
      const [a, b] = project([x, y]);
      const [p, q] = project([x + dx * 90, y + dy * 90]);
      const theta = Math.atan2(q - b, p - a);
      const dist = out ? Math.min(86, Math.max(48, Math.hypot(p - a, q - b))) : 34;
      const cx = a + dist * Math.cos(theta),
        cy = b + dist * Math.sin(theta);
      placeHit(i, 'fg-exit-btn', window.NarooMap.exitName(floor, i), () => actions.exit(i), cx, cy);
      const el = hits[i];
      el.hidden = !!leg;
      if (leg) return;
      el.dataset.kind = floor.entries[i].kind;
      el.classList.toggle('selected', config.exit === i);
      el.style.setProperty('--out-angle', theta + 'rad');
      el.setAttribute('aria-pressed', String(config.exit === i));
      placed.push([(cx - 32) * k, (cy - 32) * k, (cx + 32) * k, (cy + 32) * k]);
    });
    marker.hidden = !leg?.transfer && config.here.floor !== cur().name;
    marker.classList.toggle('fg-boarding', !!leg?.transfer);
    marker.textContent = leg?.transfer ? '층 이동 후 출발' : '현재 위치';
    if (!marker.hidden) {
      const [a, b] = leg?.transfer ? leg.points[0] : config.here.point,
        [x, y] = at(a, 5, b);
      marker.style.left = x / k + 'px';
      marker.style.top = y / k + 'px';
      const pad = leg ? 82 : 52;
      placed.push([x - pad * k, y - (leg ? 81 : 64) * k, x + pad * k, y]);
    }
  }
  // 선택한 공간의 라벨은 지도의 투영 좌표를 따라간다. 출구와 현재 위치가 있는 방향은 피한다.
  function destination(c, W, H, k, at, placed, hit) {
    if (!state.sel || !config.active) return;
    const [mx, my] = mid(state.sel);
    const [sx, sy] = at(mx, 6, my);
    if (sx < 0 || sx > W || sy < 0 || sy > H) return;
    const name = config.active.name;
    const size = (config.large ? 33 : 29) * k;
    const shade = config.contrast ? '#ffe135' : '#174bd8';
    c.save();
    c.font = '800 ' + size + 'px ' + FONT;
    const width = Math.min(W - 36 * k, c.measureText(name).width + 46 * k),
      height = size + 26 * k;
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
    const choices = [
      [-0.5, -1],
      [0, -1],
      [-1, -1],
      [-0.5, 0],
      [0, 0],
      [-1, 0],
    ]
      .map(([rx, ry]) => {
        const left = clamp(sx + width * rx, 10 * k, W - width - 10 * k);
        const top = sy + ry * height + (ry === 0 ? 1 : -1) * 54 * k;
        return [left, top, left + width, top + height];
      })
      .filter((b) => b[1] >= 8 * k && b[3] <= H - 8 * k);
    const target = choices.find((b) => !hit(b)) || choices[0];
    if (!target) {
      c.restore();
      return;
    }
    placed.push(target);
    const [x, y] = target;
    const tx = clamp(sx, x + 18 * k, x + width - 18 * k);
    const ty = y + height / 2;
    for (const [color, t] of [
      ['white', 10],
      [shade, 5],
    ]) {
      c.lineWidth = t * k;
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(sx, sy);
      c.lineTo(tx, ty);
      c.stroke();
    }
    c.beginPath();
    c.arc(sx, sy, 13 * k, 0, 2 * Math.PI);
    c.fillStyle = shade;
    c.fill();
    c.strokeStyle = 'white';
    c.lineWidth = 4 * k;
    c.stroke();
    c.beginPath();
    c.roundRect(x, y, width, height, 16 * k);
    c.fill();
    c.lineWidth = 3 * k;
    c.stroke();
    c.fillStyle = config.contrast ? '#000' : 'white';
    c.fillText(name, x + width / 2, ty, width - 20 * k);
    c.restore();
  }
  function labels(c, W, H, k, box, dark) {
    const v = new THREE.Vector3(),
      S = cam.zoom * k,
      placed = [];
    const at = (x, y, z) => {
      v.set(x - OX, y, z - OZ).project(cam);
      return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];
    };
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const hit = (b) => placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);

    if (state.f === 'all') {
      marker.hidden = true;
      FLOORS.forEach((f, i) => {
        const p = at(OX, (2 - i) * GAP, OZ);
        const floor = floors.find((v) => v.raw.id === f.id);
        placeHit(
          i,
          'fg-level',
          floor.id + ' ' + floor.name,
          () => actions.floor(floor),
          stage.clientWidth * 0.105,
          p[1] / k,
        );
      });
      return;
    }
    signs(at, k, placed);
    destination(c, W, H, k, at, placed, hit);
    config.matches.forEach((r, i) => {
      const [a, b] = mid(r.raw),
        [x, y] = at(a, 10, b);
      const slot = config.floor.exits.length + i;
      placeHit(slot, 'fg-match', String(i + 1), () => actions.room(r), x / k, y / k);
      hits[slot].setAttribute('aria-label', '지도 ' + (i + 1) + '번 ' + r.name);
      placed.push([x - 29 * k, y - 29 * k, x + 29 * k, y + 29 * k]);
    });
    const f = cur(),
      order = [...f.rooms].sort((a, b) => (b.fs || 26) - (a.fs || 26));
    if (state.names)
      for (const r of order) {
        if (config.mode && r.c === 'gate') continue;
        if (!r.n || r.n === 'EPS' || r === state.sel || config.matches.some((t) => t.raw === r)) continue;
        const m = mid(r),
          [x, y] = at(m[0], r.lift || (r.ic ? WH * 0.4 : 10), m[1]);
        const u = S * (r.fs || (r.ic ? 18 : 26));
        const s = Math.max((config.large ? 22 : 18) * k, Math.min((config.large ? 32 : 26) * k, u * 1.25));
        const ls = r.ic && u < 11 * k ? [] : r.l || [r.n];
        const ib = r.ic ? Math.max(20 * k, Math.min(40 * k * (box || 1), S * (r.l && !r.l.length ? 33 : 42))) : 0;
        c.font = `700 ${s}px ${FONT}`;
        const tw = ls.length ? Math.max(...ls.map((t) => c.measureText(t).width)) : 0,
          lh = s * 1.18;
        const w = Math.max(tw + s * 0.8, ib * (r.ic?.length || 0) + (ib ? 4 * k : 0)),
          h = (ib ? ib + (ls.length ? s * 0.25 : 0) : 0) + ls.length * lh + (ls.length ? s * 0.4 : 0),
          b = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
        if (u < 9 * k && hit(b)) continue;
        if (hit([b[0] + w * 0.12, b[1] + h * 0.12, b[2] - w * 0.12, b[3] - h * 0.12])) continue;
        placed.push(b);
        let ty = b[1];
        if (r.ic) {
          r.ic.forEach((n, i) => {
            const ix = x - (ib * r.ic.length) / 2 + ib * i;
            c.fillStyle = '#26345a';
            c.beginPath();
            c.roundRect(ix + ib * 0.05, ty, ib * 0.9, ib * 0.9, ib * 0.2);
            c.fill();
            c.save();
            c.translate(ix + ib * 0.14, ty + ib * 0.09);
            c.scale((ib * 0.72) / 24, (ib * 0.72) / 24);
            c.fillStyle = c.strokeStyle = '#fff';
            I[n](c);
            c.restore();
          });
          ty += ib + (ls.length ? s * 0.05 : 0);
        }
        if (ls.length) {
          const ph = ls.length * lh + s * 0.4;
          c.fillStyle = '#ffffffed';
          c.beginPath();
          c.roundRect(x - tw / 2 - s * 0.4, ty, tw + s * 0.8, ph, s * 0.38);
          c.fill();
          c.fillStyle = '#16213d';
          ls.forEach((t, i) => c.fillText(t, x, ty + s * 0.24 + lh * (i + 0.5)));
        }
        if (r.sub && S * 17 > 15 * k && !config.mode) {
          const q = Math.min(S * 17, 17 * k * (box || 1));
          c.font = `500 ${q}px ${FONT}`;
          c.fillStyle = '#2b3a63';
          r.sub.forEach((t, i) => {
            const [x, y] = at(m[0] + 4, 2, m[1] + 62 + i * 37);
            c.fillText(t, x, y);
          });
        }
      }
    if (state.names)
      for (const [t, x0, z0, out] of f.texts || []) {
        const [x, y] = at(x0, 0, z0),
          s = Math.max(11 * k, Math.min(22 * k * (box || 1), S * 24));
        c.font = `600 ${s}px ${FONT}`;
        const w = c.measureText(t).width,
          b = [x - w / 2, y - s / 2, x + w / 2, y + s / 2];
        if (hit(b)) continue;
        placed.push(b);
        c.fillStyle = out && dark ? '#aab3cb' : '#5b6580';
        c.fillText(t, x, y);
      }
  }
  /* ---------- 그리기(움직일 때만) ---------- */
  let hi;
  function paintSel() {
    if (hi) {
      scene.remove(hi);
      hi.geometry.dispose();
      hi.material.dispose();
      hi = null;
    }
    if (state.sel && state.f !== 'all') {
      const b = new Build(),
        r = state.sel;
      b.prism(pts(r), 1, 3.2, config.contrast ? '#ffe135' : '#4175ff');
      hi = b.mesh();
      hi.castShadow = false;
      hi.material.transparent = true;
      hi.material.opacity = 0.75;
      scene.add(hi);
    }
  }
  function show() {
    FLOORS.forEach((f, i) => {
      G[f.id].children[1].visible = !config.leg;
      G[f.id].visible = state.f === 'all' || f.id === state.f;
      G[f.id].position.y = state.f === 'all' ? (2 - i) * GAP : 0;
    });
    const s = 1150,
      c = sun.shadow.camera;
    sun.castShadow = state.f !== 'all';
    c.left = c.bottom = -s;
    c.right = c.top = s;
    c.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }
  let q = 0;
  const isDark = () =>
    getComputedStyle(document.documentElement).colorScheme === 'dark' ||
    (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme:dark)').matches);
  function paint() {
    q = 0;
    const W = stage.clientWidth,
      H = stage.clientHeight,
      k = Math.min(2, devicePixelRatio || 1);
    if (!W || !H) return;
    renderer.render(scene, cam);
    const c = ov.getContext('2d');
    if (ov.width !== Math.round(W * k) || ov.height !== Math.round(H * k)) {
      ov.width = Math.round(W * k);
      ov.height = Math.round(H * k);
    }
    c.clearRect(0, 0, ov.width, ov.height);
    lines.replaceChildren();
    labels(c, ov.width, ov.height, k, 1, isDark());
  }
  const draw = () => {
    q || (q = requestAnimationFrame(paint));
  };
  function fit() {
    const W = stage.clientWidth,
      H = stage.clientHeight;
    if (!W || !H) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(W, H, false);
    cam.left = -W / 2;
    cam.right = W / 2;
    cam.top = H / 2;
    cam.bottom = -H / 2;
    cam.updateProjectionMatrix();
  }

  const context = gl.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2를 지원하지 않는 기기입니다.');
  renderer = new THREE.WebGLRenderer({ canvas: gl, context, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#dde2ee', 1.83));
  sun = new THREE.DirectionalLight('#ffffff', 1.86);
  sun.position.set(-1150, 1750, 1000);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 100;
  sun.shadow.camera.far = 6000;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 1.5;
  scene.add(sun, sun.target);
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 12000);
  ctl = new OrbitControls(cam, stage);
  ctl.touches.ONE = THREE.TOUCH.ROTATE;
  ctl.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  ctl.maxPolarAngle = 1.3;
  ctl.minZoom = 0.12;
  ctl.maxZoom = 4;
  ctl.zoomToCursor = true;
  ctl.addEventListener('change', draw);
  ctl.addEventListener('start', () => cancelAnimationFrame(tw));
  FLOORS.forEach(buildFloor);
  let dn = null;
  const pointers = new Set();
  // 표지 위에서 시작한 두 손가락도 같은 지도 조작으로 인식한다.
  const input = new AbortController();
  const onPointer = (name, listener) => stage.addEventListener(name, listener, { signal: input.signal });
  onPointer('pointerdown', (e) => {
    pointers.add(e.pointerId);
    dn =
      pointers.size === 1 && e.button === 0 ? { x: e.clientX, y: e.clientY, button: e.target.closest('button') } : null;
  });
  onPointer('pointermove', (e) => {
    if (dn && pointers.has(e.pointerId) && Math.hypot(e.clientX - dn.x, e.clientY - dn.y) > 6) dn = null;
  });
  onPointer('pointercancel', (e) => {
    pointers.delete(e.pointerId);
    dn = null;
  });
  onPointer('pointerup', (e) => {
    if (!pointers.delete(e.pointerId)) return;
    const down = dn;
    dn = null;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    if (down.button) {
      down.button.click();
      return;
    }
    const b = gl.getBoundingClientRect(),
      rc = new THREE.Raycaster();
    rc.setFromCamera({ x: ((e.clientX - b.x) / b.width) * 2 - 1, y: 1 - ((e.clientY - b.y) / b.height) * 2 }, cam);
    if (state.f === 'all') {
      const h = rc.intersectObjects(FLOORS.map((f) => G[f.id].children[0]))[0];
      if (h) actions.floor(floors.find((f) => G[f.raw.id].children[0] === h.object));
      return;
    }
    const p = rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
    if (!p) return;
    const x = p.x + OX,
      y = p.z + OZ;
    const r = [...config.floor.rooms].reverse().find((r) => inside(x, y, pts(r.raw)));
    const gate = config.leg ? -1 : config.floor.exits.findIndex(([a, b]) => Math.hypot(x - a, y - b) * cam.zoom < 24);
    if (gate >= 0) actions.exit(gate);
    else if (r && !r.restricted) actions.room(r);
  });
  function target() {
    const view = home();
    if (config.zoom && config.leg && state.sel) {
      // 출발점과 도착 문, 도중의 모든 코너와 선택한 공간의 중심을 같은 프레임에 담는다.
      const points = [...config.leg.points, mid(state.sel)];
      const x = points.map(([a, b]) => a * Math.cos(AZ) - b * Math.sin(AZ));
      const y = points.map(([a, b]) => a * Math.sin(AZ) + b * Math.cos(AZ));
      const u = (Math.min(...x) + Math.max(...x)) / 2,
        v = (Math.min(...y) + Math.max(...y)) / 2;
      view.t.set(u * Math.cos(AZ) + v * Math.sin(AZ) - OX, 0, -u * Math.sin(AZ) + v * Math.cos(AZ) - OZ);
      view.z = Math.min(
        ctl.maxZoom,
        2.65 * view.z,
        (stage.clientWidth - 262) / Math.max(1, Math.max(...x) - Math.min(...x)),
        (stage.clientHeight - 206) / Math.max(1, (Math.max(...y) - Math.min(...y)) * Math.sin(EL)),
      );
    } else if (config.zoom && state.sel) {
      const [x, y] = mid(state.sel);
      view.t.set(x - OX, 0, y - OZ);
      // 수영장·체육관은 면적이 넓다. 선택 후에도 건물 안에서의 위치를 볼 수 있도록 한다.
      const extent = pts(state.sel).map(([a, b]) => [
        Math.abs((a - x) * Math.cos(AZ) - (b - y) * Math.sin(AZ)),
        Math.abs((a - x) * Math.sin(AZ) + (b - y) * Math.cos(AZ)) * Math.sin(EL),
      ]);
      const limit = Math.min(
        (stage.clientWidth - 130) / (2 * Math.max(1, ...extent.map((p) => p[0]))),
        (stage.clientHeight - 138) / (2 * Math.max(1, ...extent.map((p) => p[1]))),
      );
      view.z = Math.max(view.z, Math.min(1.92 * view.z, limit, ctl.maxZoom));
    }
    return view;
  }
  const ro = new ResizeObserver(() => {
    fit();
    if (config && stage.clientWidth) {
      cancelAnimationFrame(tw);
      setCam(target());
      draw();
    }
  });
  fit();
  ro.observe(stage);
  function set(next, reset = false) {
    const change = !config || next.floor !== config.floor || config.all !== next.all;
    const move =
      change ||
      reset ||
      config.zoom !== next.zoom ||
      (next.zoom && config.active !== next.active) ||
      (!!next.mode && !config.mode);
    if (
      !change &&
      !next.all &&
      (next.matches.length !== config.matches.length || next.matches.some((r, i) => r !== config.matches[i]))
    ) {
      hits.splice(next.floor.exits.length).forEach((el) => el.remove());
    }
    config = next;
    state.f = next.all ? 'all' : next.floor.raw.id;
    state.sel = next.active?.raw || null;
    state.names = next.names;
    if (change) ctl.minZoom = Math.min(0.18, Math.max(0.06, target().z * 0.55));
    if (change) {
      hits.forEach((e) => e.remove());
      hits = [];
    }
    show();
    paintSel();
    if (move && stage.clientWidth) go(target());
    else draw();
  }
  return {
    set,
    scaleBy(factor) {
      cancelAnimationFrame(tw);
      cam.zoom = THREE.MathUtils.clamp(cam.zoom * factor, ctl.minZoom, ctl.maxZoom);
      cam.updateProjectionMatrix();
      ctl.update();
      draw();
    },
    dispose() {
      ro.disconnect();
      cancelAnimationFrame(tw);
      cancelAnimationFrame(q);
      input.abort();
      ctl.dispose();
      scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      gl.remove();
      ov.remove();
      lines.remove();
      overlay.remove();
    },
  };
}
