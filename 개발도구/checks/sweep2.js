const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const keys = (s) => [...s].forEach((k) => [...document.querySelectorAll('.kk-key')].find((b) => b.textContent === k).click());
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 8000); await wait(120); };
const demo = (i) => [...document.querySelectorAll('.kk-demo .kk-btn')][i].click();
const yes = async () => { await until(() => q('.kk-modal'), 3000); [...document.querySelectorAll('.kk-modal .kk-btn')].find(x => x.classList.contains('kk-btn--primary')).click(); };
const state = () => {
  const sec = q('.kk-step, .kk-result');
  if (!sec) return 'none';
  const body = sec.classList.contains('kk-result') ? sec : sec.querySelector('.kk-step__body');
  const list = body.classList.contains('kk-step__body--list');
  const over = body.scrollHeight - body.clientHeight;
  const lvl = sec.classList.contains('is-overflow') ? 'SCROLL ' + over : 'ok';
  return list ? 'list' : lvl;
};
const out = {};
const rec = async (n) => { await wait(200); const s = state(); if (s !== 'ok' && s !== 'list') out[n + ' «' + title().slice(0, 18) + '»'] = s; };
const guard = async (name, fn) => { try { await fn(); } catch (e) { out[name + '-ERR'] = title() + ' :: ' + e.message; } kiosk.home(); await wait(150); };
let PH = '66660000';
async function run(t) {
  PH = String(6000 + Math.floor(Math.random() * 3999)) + '0000';
  await guard(t + 'park', async () => {
    kiosk.open('parking'); await rec(t + 'park-id'); demo(1); await until(() => title().startsWith('입차'), 8000); await rec(t + 'park-miss');
    keys('1234'); await go(); await until(() => q('.kk-option'), 5000); await rec(t + 'park-choice'); q('.kk-option').click(); await go(); await until(() => q('.kk-result__title'), 6000); await rec(t + 'park-result');
  });
  await guard(t + 'group', async () => {
    kiosk.open('comma'); await rec(t + 'comma-id'); demo(0); await until(() => title().includes('활동단으로'), 8000); await rec(t + 'group-pick');
    q('.kk-option').click(); await go(); await rec(t + 'use');
  });
  await guard(t + 'exist', async () => {
    kiosk.open('comma'); await wait(200); keys('55551234'); btn().click(); await yes(); await until(() => title().startsWith('간편'), 8000); await rec(t + 'pin-verify');
    keys('123456'); await go(); await rec(t + 'my-info');
    for (let i = 0; i < 8 && title() !== '콤마에 입장할까요?'; i++) { await go(); await rec(t + 'survey' + i); }
    await rec(t + 'enter');
  });
  await guard(t + 'signup', async () => {
    kiosk.open('comma'); await wait(200); keys(PH); btn().click(); await yes(); await until(() => title().startsWith('처음'), 8000); await rec(t + 'name');
    ['ㄴ', 'ㅏ'].forEach(k => [...document.querySelectorAll('.kk-kbd__key')].find((b) => b.textContent === k).click());
    await go(); await rec(t + 'gender'); q('.kk-option').click(); await go(); await rec(t + 'age');
    [...document.querySelectorAll('.kk-option')].find(o => o.textContent.includes('10')).click(); await go(); await rec(t + 'birth');
    keys('20160101'); await go(); await rec(t + 'guardian'); keys('12341234'); await wait(150); await go(); await rec(t + 'signup-review');
    await go(); await rec(t + 'consent'); q('.kk-agree').click(); await go(); await rec(t + 'pass');
    q('.kk-option').click(); await go(); await rec(t + 'pin-set'); keys('583920'); btn().click(); await wait(250); await rec(t + 'pin-set2'); keys('583920'); await go();
    for (let i = 0; i < 8 && title() !== '콤마에 입장할까요?'; i++) await go();
    btn().click(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'signup-result');
  });
}
kiosk.setPref('idle', false);
await run('');
kiosk.setPref('low', 'on'); await run('low:'); kiosk.setPref('low', 'off');
kiosk.setPref('text', 'large'); await run('big:'); kiosk.setPref('text', 'normal');
kiosk.setPref('idle', true);
return Object.keys(out).length ? out : 'ALL OK (no scroll on non-list screens)';
