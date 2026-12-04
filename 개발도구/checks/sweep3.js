const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const keys = (s) => [...s].forEach((k) => [...document.querySelectorAll('.kk-key')].find((b) => b.textContent === k).click());
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 8000); await wait(150); };
const demo = (label) => [...document.querySelectorAll('.kk-demo .kk-btn')].find((b) => b.textContent === label).click();
const opt = async (txt) => { const o = await until(() => [...document.querySelectorAll('.kk-option')].find((x) => x.textContent.includes(txt)), 8000); if (!o) throw new Error('no option ' + txt); o.click(); await wait(80); };
const state = () => {
  const sec = q('.kk-step, .kk-result');
  if (!sec) return 'none';
  const body = sec.classList.contains('kk-result') ? sec : sec.querySelector('.kk-step__body');
  if (body.classList.contains('kk-step__body--list')) return 'list';
  return sec.classList.contains('is-overflow') ? 'SCROLL ' + (body.scrollHeight - body.clientHeight) : 'ok';
};
const out = {};
const rec = async (n) => { await wait(220); const s = state(); if (s !== 'ok' && s !== 'list') out[n + ' «' + title().slice(0, 16) + '»'] = s; };
const guard = async (name, fn) => { try { await fn(); } catch (e) { out[name + '-ERR'] = title() + ' :: ' + e.message; } kiosk.home(); await wait(150); };
async function run(t) {
  await KioskKit.access.update(() => []);
  await guard(t + 'park', async () => {
    kiosk.open('parking'); await rec(t + 'park-id'); demo('직원 QR'); await until(() => title().startsWith('등록할'), 8000); await rec(t + 'park-staff-keypad');
    keys('1234'); await go(); await until(() => q('.kk-option'), 6000); q('.kk-option').click(); await go(); await rec(t + 'park-staff-min');
    await go(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'park-staff-result');
  });
  await guard(t + 'block', async () => {
    kiosk.open('comma'); await rec(t + 'comma-id'); demo('직원 QR'); await until(() => title().includes('무엇을'), 8000); await rec(t + 'staff-act');
    await opt('이용 막기'); await go(); await opt('콤마 전체'); await go(); await rec(t + 'block-time');
    await opt('지금부터 2시간'); await go(); await rec(t + 'block-reason'); await opt('대관중'); await go(); await rec(t + 'block-review');
    btn().click(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'block-result');
  });
  await guard(t + 'blocked', async () => {
    kiosk.open('comma'); await rec(t + 'comma-id-notice'); demo('모바일패스'); await until(() => q('.kk-result__title'), 8000); await rec(t + 'comma-blocked-result');
  });
  await guard(t + 'unblock', async () => {
    kiosk.open('comma'); await wait(200); demo('직원 QR'); await until(() => title().includes('무엇을'), 8000);
    await opt('풀기'); await go(); await until(() => q('.kk-option'), 6000); document.querySelectorAll('.kk-option').forEach((o) => o.click());
    btn().click(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'unblock-result');
  });
}
kiosk.setPref('idle', false);
await run('');
kiosk.setPref('low', 'on'); await run('low:'); kiosk.setPref('low', 'off');
kiosk.setPref('text', 'large'); await run('big:'); kiosk.setPref('text', 'normal');
kiosk.setPref('idle', true);
await KioskKit.access.update(() => []);
return Object.keys(out).length ? out : 'ALL OK (no scroll on non-list screens)';
