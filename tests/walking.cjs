const assert = require('node:assert/strict');
global.window = global;
require('../config/floors.js');
require('../config/walking.js');
const map = NarooMap;
const floors = map.configuredFloors();
const room = (f, name) => f.rooms.find((r) => r.name === name);
const origins = [
  ['B2', 536, 573],
  ['B1', 850, 685],
  ['1F', 1090, 670],
  ['1F', 1080, 700],
  ['1F', 756, 790],
  ['1F', 1250, 455],
  ['1F', 1100, 853],
  ['2F', 777, 505],
  ['3F', 465, 718],
];
let checked = 0;
for (const [floor, x, y] of origins) {
  const here = { floor, point: [x, y] };
  for (const to of floors)
    for (const r of to.rooms) {
      if (r.restricted) {
        assert.equal(r.name, 'EPS');
        assert.equal(NarooWalk.route(floors, here, to, r).legs.length, 0);
        continue;
      }
      if (r.exitIndex >= 0) continue;
      for (const kind of ['lift', 'stairs']) {
        const j = NarooWalk.route(floors, here, to, r, kind);
        const end = j.viaPool ? 'B1' : to.id;
        assert.equal(j.legs.length, end === floor ? 1 : 2);
        assert.equal(j.legs[0].floor.id, floor);
        assert.deepEqual(j.legs[0].points[0], here.point);
        assert.equal(j.legs.at(-1).floor.id, end);
        assert.equal(j.legs.at(-1).target, j.viaPool ? room(floors[1], '수영장 입구') : r);
        if (j.legs.length === 2) {
          const label = kind === 'lift' ? '엘리베이터' : '계단';
          const [first, last] = j.legs;
          assert.equal(first.target, room(first.floor, label));
          const endpoint = NarooWalk.route(
            floors,
            { floor: end, point: origins.find((o) => o[0] === end).slice(1) },
            last.floor,
            room(last.floor, label),
          );
          assert.deepEqual(last.points[0], endpoint.legs[0].points.at(-1));
          assert.equal(last.transfer, true);
        }
        for (const { floor: f, points } of j.legs) {
          for (let i = 1; i < points.length; i++) {
            assert.ok(map.walkable(f, points[i - 1], points[i]));
            if (f.id === 'B2') assert.ok(!points.some(([x, y]) => x === 599 && y === 737.5));
          }
        }
        checked++;
      }
    }
}
assert.equal(checked, 1458);
const ground = floors[2],
  upper = floors[3];
const here = map.defaults();
const initial = JSON.stringify(here);
assert.deepEqual(NarooWalk.route(floors, here, ground, room(ground, '세미나실')).legs[0].points, [
  [1090, 670],
  [1090, 796],
  [900.4, 796],
  [900.4, 759.5],
]);
assert.deepEqual(
  NarooWalk.route(floors, here, upper, room(upper, '열린공연 나루')).legs[1].points.at(-1),
  [1423.5, 475.3],
);
assert.equal(NarooWalk.route(floors, { floor: '1F', point: [0, 0] }, upper, room(upper, '무대')).legs.length, 0);
assert.equal(NarooWalk.route(floors, { floor: 'B2', point: [241, 170] }, upper, room(upper, '무대')).legs.length, 0);
assert.equal(NarooWalk.route(floors, here, upper, room(upper, '비상구 3')).legs.length, 0);
assert.equal(JSON.stringify(here), initial);
console.log(
  checked +
    ' ordinary routes checked for 9 installations / 81 destinations / lift and stairs, including partial approaches',
);
