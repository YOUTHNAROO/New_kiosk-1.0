(function(global) {
  'use strict';
  const kit = global.KioskKit, guide = global.NarooGuide;
  const { h, fill } = kit;
  // Keep the current visitor session separate from future visits. Availability expires on errors.
  function create(api, update) {
    let data = null, offset = 0, closed = false, online = false, fetching = false;
    let date = '', last = '', lastPoll = 0;
    const live = new Map(), pending = new Set();
    const now = () => guide.clock(Date.now()+offset);
    const profile = r => guide.profile(data,r.photoKey);
    async function poll() {
      if (fetching || closed || !kit.native?.available) return;
      fetching = true;
      lastPoll = Date.now();
      try {
        const next = await kit.native.call('roomGuide.get',{},12000);
        if (!next?.rooms || !Number.isFinite(Date.parse(next.now))) throw new Error();
        if (closed) return;
        offset = Date.parse(next.now)-Date.now();
        date = now().date;
        data = next;
        online = true;
      } catch {
        date = now().date;
        online = false;
      } finally {
        fetching = false;
      }
      if (!closed) update();
    }
    function fresh() {
      return online && date === now().date && Date.now()-lastPoll < 65000;
    }
    function loadSlots(id, day) {
      if (!fresh() || !id || pending.has(id) || pending.size >= 3) return;
      const cached = live.get(id);
      if (cached?.date === day && Date.now()-cached.at < 30000) return;
      pending.add(id);
      kit.native.call('rooms.slots',{roomId:id,date:day},10000)
        .then(raw=>guide.availability(raw,id,day)).catch(()=>null).then(slots=>{
          pending.delete(id);
          if (closed) return;
          live.set(id,{date:day,at:Date.now(),slots});
          update();
        });
    }
    function info(r) {
      const p = profile(r);
      const time = now();
      const id = p?.bookingId;
      loadSlots(id,time.date);
      const cached = live.get(id);
      const slots = cached && Date.now()-cached.at < 45000 ? cached.slots : null;
      const restrictionId = data?.rooms[r.photoKey]?.bookingId;
      const blocked = (restrictionId && kit.access?.activeNow('room',restrictionId)) ||
        (p?.automatic && [r.name,r.photoKey].some(k => kit.access?.activeNow('room',k))) ||
        (r.photoKey === 'v2-1F-9' && kit.access?.activeNow('comma'));
      const state = guide.describe(p,time,slots,fresh(),blocked);
      return { ...state, p, time, stale:!!p && !fresh(), missing:state.missing || (!!id && !slots) };
    }
    function render(el, r) {
      const { p, time, status, tone, timeline, open, close, stale, missing } = info(r);
      const scroll = el.scrollTop;
      const details = [
        open && open<close ? [p?.automatic?'예약 시간':'운영 시간',open+' – '+close] : null,
        p?.capacity ? ['정원',p.capacity+'명'] : null,
        p?.equipment ? ['보유 시설',p.equipment] : null,
      ].filter(Boolean);
      const dateLabel = Number(time.date.slice(5,7))+'월 '+Number(time.date.slice(8))+'일';
      fill(el,[
        h('div',{class:'fg-info-heading'},h('strong',null,'공간 정보'),
          h('b',{class:'fg-state','data-tone':tone},status)),
        p?.summary ? h('p',null,p.summary) : null,
        details.length ? h('dl',null,details.map(([a,b])=>h('div',null,h('dt',null,a),h('dd',null,b)))) : null,
        h('div',{class:'fg-info-heading'},h('strong',null,'오늘의 공간 일정'),h('small',null,dateLabel)),
        stale ? h('p',null,'연결이 끊겨 마지막으로 받은 일정입니다.') :
          missing ? h('p',null,'일부 운영 정보를 받지 못했어요. 안내데스크에서 확인해 주세요.') : null,
        timeline.length ? timeline.map(e=>{
          const active = e.start <= time.time && time.time < e.end;
          return h('div',{class:'fg-time','data-active':String(active)},
            h('time',null,e.start+' – '+e.end),h('span',null,e.title),
            h('b',null,guide.progress(e,time.time)));
        }) : h('p',null, fresh() && p && !missing ? '오늘 등록된 공개 일정이 없습니다.' : '일정과 이용 문의는 안내데스크에서 도와드려요.'),
      ]);
      el.scrollTop = scroll;
    }
    const timer = setInterval(()=>{
      const n = now();
      if (n.date !== date || Date.now()-lastPoll>=30000) poll();
      if (last !== n.time) { last = n.time; update(); }
    },2000);
    api.onLeave(()=>{ closed=true;clearInterval(timer); });
    return {
      poll, info, render, now, fresh,
      get data() { return fresh() ? data : null; },
      get liftOut() { return data?.liftOut === true; },
      profile,
    };
  }
  kit.roomInfo = {create};
})(window);
