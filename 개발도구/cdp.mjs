// node cdp.mjs "<js 코드>" 또는 node cdp.mjs checks\sweep2.js
//   — 개발 모드(--dev, 9229)로 켠 키오스크 앱 화면에서 JS를 실행하고 결과를 출력 (Node 22 이상)
import fs from 'node:fs';
const arg = process.argv[2] || '';
const expr = arg.endsWith('.js') && fs.existsSync(arg) ? fs.readFileSync(arg, 'utf8') : arg;
const list = await (await fetch('http://127.0.0.1:9229/json')).json();
const page = list.find((p) => p.type === 'page' && p.url.includes('kiosk.html'));
if (!page) { console.log('NO PAGE', JSON.stringify(list.map((p) => p.url))); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true } }));
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id !== 1) return;
  const r = d.result;
  console.log(r.exceptionDetails ? 'EXCEPTION ' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails) : JSON.stringify(r.result.value, null, 1));
  ws.close();
  process.exit(0);
});
