const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const keys = (s) => [...s].forEach((k) => [...document.querySelectorAll('.kk-key')].find((b) => b.textContent === k).click());
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 15000); await wait(250); };
const opt = (txt) => [...document.querySelectorAll('.kk-option')].find((o) => o.textContent.includes(txt));
const opts = () => [...document.querySelectorAll('.kk-option')].map((o) => o.textContent.replace(/\s+/g, ' ').trim().slice(0, 40));
const tab = (txt) => [...document.querySelectorAll('.kk-tab')].find((t) => t.textContent.includes(txt)).click();
const out = {};
kiosk.setPref('idle', false);
// 저장 끔 → 카드 결제 숨김 (안내데스크만)
const s = await KioskKit.native.call('settings.get');
s.member.platform.write = false; await KioskKit.native.call('settings.save', s);
KioskKit.settings.member.platform.write = false;
try {
  kiosk.home(); await wait(200); kiosk.open('retake'); await wait(400);
  tab('회원번호'); keys('00000001'); await go(); await until(() => opt('아침06A'), 6000);
  opt('아침06A').click(); await go(); opt('1개월').click(); await go(); out.payOpts = opts();
  // 휴관일 · 공지
  await fetch('http://127.0.0.1:5410/_state', { method: 'POST', body: JSON.stringify({ holiday: 1 }) }).catch(() => {});
} catch (e) { out.ERR = title() + ' :: ' + e.message; }
kiosk.home(); await wait(200);
s.member.platform.write = true; await KioskKit.native.call('settings.save', s);
return out;
