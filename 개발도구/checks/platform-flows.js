const q = (s) => document.querySelector(s), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await wait(60); } return null; };
const title = () => ((q('.kk-step__title') || q('.kk-result__title') || {}).textContent || '').trim();
const keys = (s) => [...s].forEach((k) => [...document.querySelectorAll('.kk-key')].find((b) => b.textContent === k).click());
const btn = () => q('.kk-actions .kk-btn--primary');
const go = async () => { const t0 = title(); btn().click(); await until(() => title() !== t0, 15000); await wait(250); };
const opt = (txt) => [...document.querySelectorAll('.kk-option')].find((o) => o.textContent.includes(txt));
const rows = () => [...document.querySelectorAll('.kk-summary__row')].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
const opts = () => [...document.querySelectorAll('.kk-option')].map((o) => o.textContent.replace(/\s+/g, ' ').trim().slice(0, 70) + (o.getAttribute('aria-disabled') === 'true' ? ' [막힘]' : ''));
const toast = () => { const t = q('.kk-toast'); return t ? t.textContent : ''; };
const tab = (txt) => [...document.querySelectorAll('.kk-tab')].find((t) => t.textContent.includes(txt)).click();
const card = (id) => { for (const ch of id) document.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true })); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); };
const out = {};
kiosk.setPref('idle', false);
try {
  out.homeNotice = (q('.kk-home .kk-notice') || {}).textContent;
  /* 1. 재수강: 휴대폰 → 강좌 2개 → 3개월 → 카드 → 할부 2개월 → 결제 */
  kiosk.home(); await wait(200); kiosk.open('retake'); await wait(400);
  tab('휴대폰'); await wait(100); keys('12345678'); await go();
  await until(() => opt('아침06A'), 6000); out.r_list = opts();
  opt('아침06A').click(); opt('저녁요가').click(); await wait(100); await go();
  opt('3개월').click(); await go(); out.r_pay = title(); out.r_payOpts = opts();
  opt('신용').click(); await go(); out.r_inst = title();
  opt('2개월').click(); await go(); out.r_rows = rows();
  await go(); await until(() => q('.kk-result__title'), 20000); out.r_result = title(); out.r_resRows = rows(); out.r_toast = toast();
  /* 2. 환불: 회원번호 → 목록 → 수영 → 사유 → 은행 → 예금주 → 계좌 → 동의 → 신청 */
  kiosk.home(); await wait(200); kiosk.open('refund'); await wait(400);
  tab('회원번호'); await wait(100); keys('00000001'); await go();
  await until(() => opt('수영'), 6000); out.f_list = opts();
  opt('수영').click(); await go(); await until(() => opt('개인사유'), 4000); opt('개인사유').click(); await go();
  await until(() => opt('국민'), 4000); opt('국민').click(); await go(); await go();
  keys('110123456789'); await go(); out.f_rows = rows();
  const ag = q('.kk-agree input, .kk-agree, [role=checkbox]'); if (ag) ag.click(); await wait(150);
  await go(); await until(() => q('.kk-result__title'), 10000); out.f_result = title(); out.f_toast = toast();
  /* 3. 콤마: 한 번호에 두 명 → 이서준 → 공간 고르기 → 콤마 */
  kiosk.home(); await wait(200); kiosk.open('comma'); await wait(400);
  keys('12343333'); btn().click(); await wait(300);
  const yes = await until(() => [...document.querySelectorAll('.kk-modal .kk-btn--primary')][0], 3000); if (yes) yes.click();
  await until(() => q('.kk-modal .kk-option'), 6000); out.c_pick = [...document.querySelectorAll('.kk-modal .kk-option')].map((o) => o.textContent);
  [...document.querySelectorAll('.kk-modal .kk-option')].find((o) => o.textContent.includes('이*준')).click();
  await until(() => title().includes('무엇을'), 6000); out.c_use = title(); out.c_useOpts = opts();
  opt('콤마 이용').click(); await go(); out.c_next = title();
  // 설문은 건너뛰기(선택 질문)로 입장까지
  for (let i = 0; i < 8 && !title().includes('입장할까요'); i++) { await go(); }
  out.c_review = rows(); await go(); await until(() => q('.kk-result__title'), 10000); out.c_result = title(); out.c_resRows = rows();
  /* 4. 회원카드(키보드 입력식 리더) → 공간대여 → 동의 → 입장 기록 */
  kiosk.home(); await wait(200); kiosk.open('comma'); await wait(500);
  card('CARD-0001'); await until(() => title().includes('무엇을'), 8000); out.k_use = title();
  opt('공간대여').click(); await go(); out.k_consent = title();
  const ag2 = q('.kk-agree input, .kk-agree, [role=checkbox]'); if (ag2) ag2.click(); await wait(150);
  await go(); await until(() => q('.kk-result__title'), 10000); out.k_result = title(); out.k_resRows = rows();
} catch (e) { out.ERR = title() + ' :: ' + e.message + ' / ' + toast(); }
kiosk.home(); kiosk.setPref('idle', true);
return out;
