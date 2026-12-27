// Shared by the visitor screen, the console and the standalone phone map.
(function (global) {
  'use strict';
  const types = { pending:'승인 대기', blocked:'이용 제한', booked:'예약 중', class: '수업 중', rental: '대관 중', event: '행사 중', maintenance: '점검 중', closed: '이용 중지', busy: '이용 중' };
  function clock(ms = Date.now()) {
    const local = new Date(ms + 9 * 3600000).toISOString();
    return { date: local.slice(0, 10), time: local.slice(11, 16) };
  }
  const at = (interval, time) => interval.start <= time && time < interval.end;
  const byStart = (a, b) => a.start.localeCompare(b.start);
  const validTime = (s) => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  function availability(raw, id, date) {
    if (!raw || raw.roomId !== id || raw.date !== date || raw.slotMinutes !== 30 ||
        !validTime(raw.open) || !validTime(raw.close) || raw.open >= raw.close ||
        !Array.isArray(raw.slots) || raw.slots.length > 48) return null;
    const slots = [];
    for (const s of raw.slots) {
      if (!s || !validTime(s.start) || !validTime(s.end) || s.start < raw.open || s.end > raw.close ||
          !['free','closed','booked'].includes(s.status) ||
          Date.parse(date + 'T' + s.end + 'Z') - Date.parse(date + 'T' + s.start + 'Z') !== 1800000) return null;
      slots.push({ start:s.start, end:s.end, status:s.status });
    }
    slots.sort(byStart);
    if (slots.some((s, i) => i && slots[i-1].end > s.start)) return null;
    return { date, open:raw.open, close:raw.close, slots };
  }
  function profile(data, key) {
    const saved = data?.rooms?.[key];
    const source = data?.automatic?.[key];
    if (!source && !saved) return null;
    const { date } = data.sync || {};
    if (!source) return { ...saved, sourceDate:date };
    // Keep editorial details and explicit maintenance stops. Never write imported
    // events back to the catalogue or double count a legacy reservation.
    const events = source.events.map(e => ({...e,
      title:source.parts>1 ? e.part+' · '+e.title : e.title}));
    return { ...saved, sourceDate:date, automatic:true, complete:source.complete,
      parts:source.parts, open:'09:00', close:'22:00', bookingId:'', events,
      status:['maintenance','closed'].includes(saved?.status) ? saved.status : 'auto' };
  }
  function progress(e,time) {
    if (time < e.start) return '예정';
    if (time >= e.end) return '종료';
    return ({pending:'대기',closed:'휴관',blocked:'제한',booked:'예약'})[e.type] || '진행 중';
  }
  function describe(p, now, live, connected, blocked) {
    const { date, time } = now;
    const validDay = !p?.sourceDate || p.sourceDate === date;
    const missing = !validDay || (p?.automatic && !p.complete);
    const events = (p?.events || []).filter((e) => e.date === date).sort(byStart);
    const current = events.find((e) => at(e,time));
    const book = p?.bookingId && live?.date === date ? live : null;
    const slot = book?.slots.find((s) => at(s,time));
    const rows = [...events];
    // An operator's public title replaces a generic booking on the same interval.
    for (const s of book?.slots || []) {
      if (s.status === 'free') continue;
      let start = s.start;
      for (const e of events) {
        if (e.end <= start || e.start >= s.end) continue;
        if (start < e.start) rows.push(reservation(start,e.start,s.status));
        start = e.end;
      }
      if (start < s.end) rows.push(reservation(start,s.end,s.status));
    }
    const timeline = [];
    for (const row of rows.sort(byStart)) {
      const last = timeline.at(-1);
      if (last?.reservation && last.end === row.start && last.type === row.type && row.reservation) last.end = row.end;
      else timeline.push({ ...row });
    }
    const hours = [p, book].filter(v => v?.open && v.close);
    const open = hours.map(v=>v.open).sort().at(-1);
    const close = hours.map(v=>v.close).sort()[0];
    const result = (status, tone) => ({ status, tone, timeline, open, close, missing:!!missing });
    if (blocked) return result('이용 제한','stop');
    if (!connected || !p) return result('확인 필요','quiet');
    if (p.status !== 'auto') return result(types[p.status], p.status === 'busy' ? 'busy' : 'stop');
    if (missing) return result('확인 필요','quiet');
    if (p.parts > 1 && current) {
      const active = events.filter(e => at(e,time));
      if (active.length < p.parts) {
        if (['closed','blocked'].includes(current.type)) return result('일부 이용 제한','stop');
        if (current.type === 'pending') return result('일부 승인 대기','quiet');
        return result(current.type === 'booked'?'일부 예약 중':'일부 이용 중','busy');
      }
      if (!active.every(e => e.type===current.type)) return result('이용 제한','stop');
    }
    if (current?.type === 'blocked') return result('이용 제한','stop');
    if (p.automatic && current?.type === 'closed') return result('휴관','stop');
    if (slot?.status === 'closed' || ['maintenance','closed'].includes(current?.type))
      return result(current?.type === 'maintenance' ? '점검 중' : '이용 중지','stop');
    if (current) return result(types[current.type],'busy');
    if (slot?.status === 'booked') return result('예약 중','busy');
    if (open && (time < open || time >= close)) return result('운영 시간 외','quiet');
    if (p.bookingId && !slot) return result('예약 확인 필요','quiet');
    return open ? result('이용 가능','open') : result('확인 필요','quiet');
  }
  function reservation(start,end,status) {
    return { start,end,reservation:true,type:status,title:status === 'closed' ? '이용 중지' : '활동실 예약' };
  }
  const key = (here) => [global.NarooMap.revision, here.floor, ...here.point].join('/');
  function candidate(journey) {
    return !!journey?.legs.length && !journey.viaPool && !journey.tip &&
      journey.kind !== 'stairs' && journey.room.name !== '계단' &&
      !(journey.room.exitIndex >= 0) && !journey.room.restricted && journey.room.raw.c !== 'tech';
  }
  function accessible(journey, here, data) {
    if (!candidate(journey)) return '이 공간은 계단 없는 전체 경로를 확인할 수 없어요.';
    if (!data?.rooms?.[journey.room.photoKey]?.approved?.includes(key(here)))
      return '이 위치에서 출발하는 무장애 경로는 현장 확인 전입니다.';
    if (journey.legs.length > 1 && data.liftOut) return '현재 엘리베이터 운행이 중지되었습니다.';
    return '';
  }
  function mobile(journey, here, url) {
    if (!journey.legs.length) return '';
    if (url) {
      const base = new URL(url);
      if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash || base.href.length > 112)
        throw new Error('모바일 지도 주소를 확인하세요.');
      base.hash = [key(here),journey.room.photoKey,journey.kind].join('/');
      return base.href;
    }
    const via = journey.kind === 'stairs' ? '계단' : '엘리베이터';
    return ['유스나루 · ' + journey.to.id + ' ' + journey.room.name, here.floor + ' 키오스크 출발',
      journey.legs.length > 1 ? via + ' → ' + journey.legs.at(-1).floor.id : '같은 층',
      journey.viaPool ? 'B1 수영장 입구에서 직원에게 문의' : journey.legs.at(-1).target.name + ' 입구'].join('\n');
  }
  function decode(hash) {
    const map = global.NarooMap;
    const match = /^#(\d+)\/(B[12]|[123]F)\/(\d{1,4})\/(\d{1,4})\/(v\d+-(?:B[12]|[123]F)-\d{1,2})\/(lift|stairs|accessible)$/.exec(hash);
    if (!match || +match[1] !== map.revision) return null;
    const floors = map.configuredFloors();
    const origin = floors.find((f) => f.id === match[2]);
    const here = { floor:origin.id, point:[+match[3],+match[4]] };
    if (!map.validPoint(here.point,origin)) return null;
    const to = floors.find((f) => f.rooms.some((r) => r.photoKey === match[5]));
    const room = to?.rooms.find((r) => r.photoKey === match[5]);
    if (!room || room.exitIndex >= 0 || room.restricted) return null;
    const j = global.NarooWalk.route(floors, here, to, room, match[6]);
    return j.legs.length && (j.kind !== 'accessible' || candidate(j)) ? j : null;
  }
  function diagram(leg) {
    const svg = global.NarooMap.plan(leg.floor,leg.target,()=>{},false);
    // This view is a static route, without kiosk controls or interactive room links.
    svg.querySelectorAll('[role="button"]').forEach(g => {
      g.removeAttribute('tabindex');
      g.removeAttribute('role');
    });
    const k = leg.floor.box[2]/750;
    global.NarooWalk.paint(svg,leg,undefined,k);
    const start = document.createElementNS(svg.namespaceURI,'circle');
    const [x,y] = leg.points[0];
    for (const [name,value] of Object.entries({cx:x,cy:y,r:11*k,fill:'#d51d45',stroke:'white','stroke-width':4*k}))
      start.setAttribute(name,value);
    svg.append(start);
    return svg;
  }
  global.NarooGuide = { diagram, clock, availability, profile, progress, describe, key, candidate, accessible, mobile, decode, types };
})(window);
