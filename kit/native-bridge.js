/* ==========================================================================
   KioskKit · Native bridge
   윈도우 앱(WebView2) 안에서 실행될 때 C# 호스트와 주고받는 통로.
   브라우저에서 열면 available = false 이고, 화면은 그대로 동작합니다.

   KioskKit.native.call('payment.approve', { amount: 30000 })  → Promise
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = (global.KioskKit = global.KioskKit || {});
  const wv = global.chrome && global.chrome.webview;
  const pending = new Map();
  const listeners = new Set();
  let seq = 0;

  if (wv) {
    wv.addEventListener('message', (e) => {
      const m = e.data || {};
      if (m.id && pending.has(m.id)) {
        const p = pending.get(m.id);
        pending.delete(m.id);
        if (m.ok) p.resolve(m.result);
        else p.reject(new Error(m.error || '앱에서 오류가 났어요.'));
      } else if (m.event) {
        listeners.forEach((fn) => { try { fn(m.event, m.data); } catch (err) { console.error(err); } });
      }
    });
  }

  KK.native = {
    available: !!wv,
    /** C# 명령 호출. timeoutMs 안에 답이 없으면 실패 처리 */
    call(cmd, args = {}, timeoutMs = 30000) {
      if (!wv) return Promise.reject(new Error('윈도우 앱에서만 쓸 수 있는 기능이에요.'));
      const id = 'r' + ++seq;
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => { pending.delete(id); reject(new Error('기기 응답이 없어요. 직원을 불러 주세요.')); }, timeoutMs);
        pending.set(id, {
          resolve: (v) => { clearTimeout(t); resolve(v); },
          reject: (e) => { clearTimeout(t); reject(e); },
        });
        wv.postMessage({ id, cmd, args });
      });
    },
    /** C#에서 먼저 보내는 알림 구독 (예: 카드 리더 인식) */
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})(window);
