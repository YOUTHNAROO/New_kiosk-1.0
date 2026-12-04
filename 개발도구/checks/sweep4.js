const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const keys = (s) => [...s].forEach((k) => [...document.querySelectorAll('.kk-key')].find((b) => b.textContent === k).click());
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 10000); await wait(150); };
const opt = (txt) => [...document.querySelectorAll('.kk-option')].find((o) => o.textContent.includes(txt));
const tab = (txt) => [...document.querySelectorAll('.kk-tab')].find((t) => t.textContent.includes(txt)).click();
const state = () => {
  const sec = q('.kk-step, .kk-result');
  if (!sec) return 'none';
  const body = sec.classList.contains('kk-result') ? sec : sec.querySelector('.kk-step__body');
  const list = body.classList.contains('kk-step__body--list');
  const over = body.scrollHeight - body.clientHeight;
  return list ? 'list' : sec.classList.contains('is-overflow') ? 'SCROLL ' + over : 'ok';
};
const out = {};
const rec = async (n) => { await wait(200); const s = state(); if (s !== 'ok' && s !== 'list') out[n + ' «' + title().slice(0, 18) + '»'] = s; };
const guard = async (name, fn) => { try { await fn(); } catch (e) { out[name + '-ERR'] = title() + ' :: ' + e.message; } [...document.querySelectorAll('.kk-scrim')].forEach((x) => x.remove()); kiosk.home(); await wait(150); };
async function run(t) {
  await guard(t + 'retake', async () => {
    kiosk.open('retake'); await wait(300); tab('회원번호'); await rec(t + 'r-no'); keys('20240318'); await go();
    await until(() => opt('방송댄스'), 5000); await rec(t + 'r-list');
    opt('방송댄스').click(); opt('요리교실').click(); await go(); await rec(t + 'r-months');
    opt('12개월').click(); await go(); await rec(t + 'r-pay');
    opt('신용').click(); await go(); await rec(t + 'r-inst');
    opt('12개월').click(); await go(); await rec(t + 'r-review');
    await go(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'r-result');
  });
  await guard(t + 'refund', async () => {
    kiosk.open('refund'); await wait(300); tab('휴대폰'); keys('12343333'); btn().click();
    await until(() => q('.kk-modal .kk-option'), 5000); await wait(200);
    const m = q('.kk-modal'); if (m.scrollHeight > m.clientHeight + 2) out[t + 'pick-modal'] = 'SCROLL ' + (m.scrollHeight - m.clientHeight);
    q('.kk-modal .kk-option').click(); await until(() => opt('방송댄스'), 6000); await rec(t + 'f-list');
    opt('방송댄스').click(); await go(); await until(() => opt('개인사유'), 4000); await rec(t + 'f-reason');
    opt('개인사유').click(); await go(); await until(() => opt('국민'), 4000); await rec(t + 'f-bank');
    opt('국민').click(); await go(); await rec(t + 'f-holder'); await go(); await rec(t + 'f-account');
    keys('1101234567890123'); await wait(100); await rec(t + 'f-account16'); await go(); await rec(t + 'f-review');
    q('.kk-agree').click(); await go(); await until(() => q('.kk-result__title'), 8000); await rec(t + 'f-result');
  });
}
kiosk.setPref('idle', false);
await run('');
kiosk.setPref('low', 'on'); await run('low:'); kiosk.setPref('low', 'off');
kiosk.setPref('text', 'large'); await run('big:'); kiosk.setPref('text', 'normal');
kiosk.setPref('idle', true);
return Object.keys(out).length ? out : 'ALL OK (no scroll on non-list screens)';
