// 숫자키·화면 키보드가 있는 모든 단계: 키 높이·너비, 줄임 단계, 넘침 (보통 / 낮은 화면 / 큰 글씨 / 둘 다)
const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const INPUT = new Set(['identify', 'keypad', 'pin', 'verify', 'text']);
const init = { bank: { title: '국민', id: '004' }, enrollment: { title: '방송댄스' }, programs: [], member: { name: '김하늘' } };
const measure = () => {
  const sec = q('.kk-step'); if (!sec) return null;
  const body = sec.querySelector('.kk-step__body');
  const k = q('.kk-key:not(.kk-key--fn)'), b = q('.kk-kbd__key:not(.kk-kbd__key--fn)');
  const r = (el) => el ? Math.round(el.getBoundingClientRect().height) + 'x' + Math.round(el.getBoundingClientRect().width) : '';
  const fit = sec.classList.contains('is-overflow') ? 'SCROLL' + (body.scrollHeight - body.clientHeight) : sec.classList.contains('is-tighter') ? 'tighter' : sec.classList.contains('is-tight') ? 'tight' : '';
  return [k ? 'key ' + r(k) : '', b ? 'kbd ' + r(b) : '', fit].filter(Boolean).join(' ');
};
const rows = {};
async function run(mode) {
  for (const svc of kiosk.services) {
    svc.steps.forEach((st, i) => {});
    for (let i = 0; i < svc.steps.length; i++) {
      const st = svc.steps[i];
      if (!INPUT.has(st.type)) continue;
      try {
        kiosk.open(svc.id, init); await wait(80);
        kiosk.state.history = []; kiosk.state.ctx.member = { phoneInput: '12345678' }; kiosk._goto(i); await wait(st.type === 'verify' ? 1300 : 300);
        const tabs = [...document.querySelectorAll('.kk-tab')];
        const name = `${svc.id}#${i} ${st.type}${st.field ? ':' + st.field : ''}`;
        if (tabs.length) {
          for (const t of tabs) { t.click(); await wait(220); const m = measure(); if (m && /key|kbd/.test(m)) (rows[name + ' [' + t.textContent.trim() + ']'] ||= {})[mode] = m; }
        } else { const m = measure(); if (m && /key|kbd/.test(m)) (rows[name] ||= {})[mode] = m; }
      } catch (e) { (rows[`${svc.id}#${i}`] ||= {})[mode] = 'ERR ' + e.message; }
    }
  }
  kiosk.home(); await wait(100);
}
kiosk.setPref('idle', false);
await run('normal');
kiosk.setPref('low', 'on'); await run('low'); kiosk.setPref('low', 'off');
kiosk.setPref('text', 'large'); await run('big');
kiosk.setPref('low', 'on'); await run('low+big'); kiosk.setPref('low', 'off'); kiosk.setPref('text', 'normal');
kiosk.setPref('idle', true); kiosk.home();
return Object.entries(rows).map(([k, v]) => k + ' | ' + ['normal', 'low', 'big', 'low+big'].map((m) => v[m] || '-').join(' | ')).join('\n');
