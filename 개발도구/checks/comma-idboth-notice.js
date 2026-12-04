const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 8000); await wait(150); };
const demo = (label) => [...document.querySelectorAll('.kk-demo .kk-btn')].find((b) => b.textContent === label).click();
const opt = async (txt) => { const o = await until(() => [...document.querySelectorAll('.kk-option')].find((x) => x.textContent.includes(txt)), 8000); o.click(); await wait(80); };
const sc = q('.kk').getBoundingClientRect().width / 1080;
const H = (el) => el ? Math.round(el.getBoundingClientRect().height / sc) : 0;
kiosk.setPref('idle', false);
await KioskKit.access.update(() => []);
kiosk.open('comma'); await wait(200); demo('직원 QR'); await until(() => title().includes('무엇을'), 8000);
await opt('이용 막기'); await go(); await opt('콤마 전체'); await go(); await opt('지금부터 2시간'); await go(); await opt('대관중'); await go(); btn().click(); await until(() => q('.kk-result__title'), 8000);
kiosk.home(); await wait(150);
const out = {};
for (const [m, low, big] of [['normal', 'off', 'normal'], ['low', 'on', 'normal'], ['big', 'off', 'large'], ['low+big', 'on', 'large']]) {
  kiosk.setPref('low', low); kiosk.setPref('text', big);
  for (const blocked of [true, false]) {
    if (!blocked) await KioskKit.access.update(() => []);
    kiosk.open('comma'); await wait(400);
    const sec = q('.kk-step'), body = sec.querySelector('.kk-step__body');
    out[m + (blocked ? ' notice' : '')] = { cls: sec.className.replace('kk-step', '').trim(), over: body.scrollHeight - body.clientHeight, client: body.clientHeight, title: H(q('.kk-step__title')), desc: H(q('.kk-step__desc')), notice: H(q('.kk-step__body .kk-notice')), card: H(q('.kk-idboth__card')), art: H(q('.kk-idboth__art')), demo: H(q('.kk-idboth .kk-demo')), or: H(q('.kk-idboth__or')), display: H(q('.kk-display')), keypad: H(q('.kk-keypad')) };
    kiosk.home(); await wait(100);
  }
  if (out[m + ' notice']) { /* re-block for next mode */ }
  kiosk.open('comma'); await wait(200); demo('직원 QR'); await until(() => title().includes('무엇을'), 8000);
  await opt('이용 막기'); await go(); await opt('콤마 전체'); await go(); await opt('지금부터 2시간'); await go(); await opt('대관중'); await go(); btn().click(); await until(() => q('.kk-result__title'), 8000);
  kiosk.home(); await wait(150);
}
await KioskKit.access.update(() => []);
kiosk.setPref('low', 'off'); kiosk.setPref('text', 'normal'); kiosk.home(); kiosk.setPref('idle', true);
return out;
