const assert = require('node:assert/strict');
global.window = global;
require('../config/floors.js');
require('../config/walking.js');
require('../config/guide-data.js');
require('../kit/qrcode.js');
const guide = NarooGuide;
const date = '2026-05-05';
assert.deepEqual(guide.clock(Date.parse('2026-05-04T15:00:00Z')), {date,time:'00:00'});
const p = { open:'09:00',close:'20:00',status:'auto',events:[
  {date, start:'10:00',end:'11:00',type:'class',title:'A'},
  {date, start:'11:00',end:'12:00',type:'rental',title:'B'},
]};
const state = (time, opts={},live=null,online=true,lock=false) =>
  guide.describe({...p,...opts},{date,time},live,online,lock).status;
assert.equal(state('08:59'),'운영 시간 외');
assert.equal(state('09:00'),'이용 가능');
assert.equal(state('10:00'),'수업 중');
assert.equal(state('11:00'),'대관 중');
assert.equal(state('12:00'),'이용 가능');
assert.equal(state('20:00'),'운영 시간 외');
assert.equal(state('10:00',{status:'maintenance'}),'점검 중');
assert.equal(state('10:00',{},null,false),'확인 필요');
assert.equal(state('12:00',{},null,true,true),'이용 제한');
const payload = { roomId:'room',date,open:'09:00',close:'20:00',slotMinutes:30,slots:[
  {start:'12:00',end:'12:30',status:'booked',name:'private'},
  {start:'12:30',end:'13:00',status:'booked'},
  {start:'13:00',end:'13:30',status:'closed'},
  {start:'13:30',end:'14:00',status:'free'},
]};
const live = guide.availability(payload,'room',date), opts = {bookingId:'room'};
assert(!JSON.stringify(live).includes('private'));
assert(!guide.availability(payload,'other',date));
assert(!guide.availability({...payload,slots:[...payload.slots,payload.slots[0]]},'room',date));
assert.equal(state('12:00',opts,live),'예약 중');
assert.equal(state('13:00',opts,live),'이용 중지');
assert.equal(state('13:30',opts,live),'이용 가능');
assert.equal(state('14:00',opts,live),'예약 확인 필요');
assert.equal(state('13:30',opts,null),'예약 확인 필요');
const plan = guide.describe({...p,...opts},{date,time:'12:30'},live,true,false);
assert.equal(plan.timeline.length,4);
assert.equal(plan.timeline[2].end,'13:00');
const linked = {
  rooms:{a:{...p,bookingId:'legacy',status:'busy'}}, sync:{date},
  automatic:{a:{parts:1,complete:true,events:[
    {date,start:'09:00',end:'10:00',type:'class',title:'피아노'},
    {date,start:'10:00',end:'11:00',type:'blocked',title:'이용 제한'},
    {date,start:'11:00',end:'12:00',type:'pending',title:'승인 대기'},
    {date,start:'12:00',end:'13:00',type:'closed',title:'휴관'},
    {date,start:'13:00',end:'14:00',type:'booked',title:'농구'},
  ]}},
};
const auto = (time,day=date) => guide.describe(guide.profile(linked,'a'),{date:day,time},live,true,false);
for (const [time,expected] of Object.entries({'08:51':'운영 시간 외','09:00':'수업 중','10:00':'이용 제한',
  '11:00':'승인 대기','12:01':'휴관','13:10':'예약 중','14:00':'이용 가능','22:00':'운영 시간 외'}))
  assert.equal(auto(time).status,expected);
assert.equal(auto('10:00').timeline.length,5);
assert.equal(auto('14:00','2026-05-06').status,'확인 필요');
delete linked.rooms.a;
assert.equal(auto('09:30').status,'수업 중');
linked.automatic.a.parts=2;
assert.equal(auto('13:30').status,'일부 예약 중');
linked.automatic.a.complete=false;
assert.equal(auto('14:00').status,'확인 필요');
linked.rooms.a={status:'maintenance'};
assert.equal(auto('14:00').status,'점검 중');
const floors = NarooMap.configuredFloors(), here = NarooMap.defaults();
let checked=0;
for (const to of floors) for (const r of to.rooms) {
  for (const kind of ['lift','stairs','accessible']) {
    const j=NarooWalk.route(floors,here,to,r,kind);
    if (kind==='accessible' && (r.name==='계단'||r.restricted||r.raw.c==='tech')) assert.equal(j.legs.length,0);
    if (!j.legs.length || r.exitIndex >= 0) continue;
    if (kind==='accessible') {
      assert(!j.viaPool && !j.legs.some(l=>l.target.name==='계단'));
      if (j.legs.length>1) assert.equal(j.legs[0].target.name,'엘리베이터');
      const d={rooms:{[r.photoKey]:{approved:[guide.key(here)]}}};
      assert(guide.accessible(j,here,null));
      assert(!guide.accessible(j,here,d));
      assert(guide.accessible(j,{floor:'1F',point:[1080,700]},d));
      if(j.legs.length>1) assert(guide.accessible(j,here,{...d,liftOut:true}));
    }
    const target = guide.mobile(j,here,'https://example.org/guide/');
    KioskQR.qrEncode(target);
    KioskQR.qrEncode(guide.mobile(j,here,''));
    const copy=guide.decode(new URL(target).hash);
    assert.equal(copy.room.photoKey,r.photoKey);
    assert.deepEqual(copy.legs.map(l=>l.points),j.legs.map(l=>l.points));
    checked++;
  }
}
for (const hash of ['#1/1F/1090/670/v2-3F-0/lift','#2/1F/0/0/v2-3F-0/lift','#2/1F/1090/670/v2-3F-6/lift','#2/1F/1090/670/v2-B2-0/accessible'])
  assert.equal(guide.decode(hash),null);
console.log('KST, status, bookings, restrictions and '+checked+' mobile route round-trips OK');
