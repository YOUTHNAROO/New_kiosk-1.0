// 원본이 바뀔 때 출입문, 좌표계 버전, 검토된 동선을 함께 확인한다.
const assert = require('node:assert/strict');
global.window = global;
require('../config/floors.js');
const map = NarooMap;
assert.deepEqual(
  map.floors.map((f) => [f.id, f.rooms.length, f.exits.length]),
  [
    ['B2', 14, 1],
    ['B1', 15, 3],
    ['1F', 27, 4],
    ['2F', 17, 3],
    ['3F', 12, 1],
  ],
);
for (const f of map.floors) {
  assert.deepEqual(f.walls.miss, []);
  for (const [x, y] of f.exits)
    assert.ok(f.walls.doors.some(({ a, b }) => Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - y) < 8));
}
const rooms = map.floors.flatMap(f => f.rooms);
assert.equal(rooms.filter(r => r.photo).length, 18);
assert.equal(rooms.filter(r => r.restricted).length, 3);
assert.equal(new Set(rooms.map(r => r.photoKey)).size, 85);
for (const r of rooms.filter(r => r.name === 'EPS')) {
  assert.ok(r.restricted);
  assert.equal(map.source.roomPaint(r.raw), '#868686');
}
const here = map.defaults();
const floor = map.floors.find((f) => f.id === here.floor);
for (let i = 0; i < 4; i++) {
  assert.ok(map.clearPath(floor, here, i));
  assert.equal(map.confirmed(floor, here, i), false);
  here.routes[i].verified = true;
  assert.ok(map.confirmed(floor, here, i));
  assert.equal(map.confirmed(map.floors[0], here, i), false);
}
assert.ok(!map.settings({ ...here, revision: 1 }).routes.some((r) => r.verified));
here.routes[0].via = [[630, 710]];
assert.ok(!map.confirmed(floor, here, 0));
console.log('5 floors, 85 rooms, 12 exits, revision check and wall intersections OK');
const original = require('../server/OriginalPlan.json');
assert.deepEqual(original.station, map.defaults());
for (const f of map.floors) {
  assert.equal(original.floors[f.id].doors, f.raw.doors.length);
  assert.deepEqual(original.floors[f.id].exits, map.originalExits(f));
  assert.deepEqual(map.applyExits(f).exits, f.exits);
}
// The named 2F gate follows its actual door, including when the operator moves or reorders signs.
const second = map.floors.find((f) => f.id === '2F');
const secondSigns = map.originalExits(second);
const gateRoom = (f) => f.rooms.find((r) => r.exitIndex !== undefined);
assert.equal(gateRoom(map.applyExits(second)).name, '비상구 3');
secondSigns[2].kind = 'exit';
secondSigns.reverse();
const reordered = map.applyExits(second, secondSigns);
assert.equal(gateRoom(reordered).name, '출구 1');
assert.equal(gateRoom(reordered).exitIndex, 0);
assert.ok(reordered.raw.rooms.includes(gateRoom(reordered).raw));
secondSigns[0].door = 0;
const moved = map.applyExits(second, secondSigns);
assert.equal(gateRoom(moved).exitIndex, -1);
assert.equal(gateRoom(moved).name, '출입 공간');
assert.ok(!moved.raw.rooms.some((r) => r.n === '비상구'));
assert.ok(second.raw.rooms.some((r) => r.n === '비상구'));
const direct = map.defaults();
for (const route of direct.routes) route.via = [];
assert.deepEqual(
  direct.routes.map((_, i) => map.clearPath(floor, direct, i)),
  [true, false, false, false],
);
const exits = map.originalExits(floor);
exits[1] = { door: 2, kind: 'exit', label: '로비 출구', direction: 4 };
const shared = { version: 1, floors: { '1F': exits } };
const updated = map.configuredFloors(shared).find((f) => f.id === '1F');
assert.deepEqual(updated.exits[1], floor.raw.doors[2].slice(0, 2));
assert.equal(map.exitName(updated, 1), '출구 2');
assert.equal(map.originalExits(floor)[1].door, 1);
assert.deepEqual(map.applyExits(floor, Array(4).fill(exits[0])).exits, floor.exits);
assert.equal(map.settings({ shared }).shared.version, 1);
console.log('Original plan, shared doors, corridor, wall and approach checks OK');

for (const point of [
  [1090, 670],
  [1080, 700],
  [756, 790],
  [1250, 455],
  [1100, 853],
]) {
  const h = { ...map.defaults(), point };
  for (let i = 0; i < 4; i++) {
    const via = map.corridorVia(floor, h, i);
    assert.ok(via && via.length > 0);
    h.routes[i] = { via };
    assert.ok(map.clearPath(floor, h, i));
    assert.equal(map.confirmed(floor, h, i), false);
  }
}
assert.equal(map.corridorVia(floor, { ...here, point: [1214, 708] }, 1), null);
const originalStation = map.defaults();
assert.deepEqual(originalStation.routes[1].via.slice(0, 2), originalStation.routes[2].via.slice(0, 2));
assert.ok(originalStation.routes[1].via.some(([x, y]) => x === 1031 && y === 467));
assert.ok(originalStation.routes[0].via.some(([x, y]) => x === 1082 && y === 939));
const reversed = map.originalExits(floor);
reversed[1].direction = 0;
assert.equal(map.clearPath(map.applyExits(floor, reversed), originalStation, 1), false);
console.log('5 kiosk positions, 20 draft paths, shared lobby, thresholds and reversed exit OK');
