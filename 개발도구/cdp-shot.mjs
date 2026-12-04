// node cdp-shot.mjs out.png "<js to run first>"  — WebView2 화면을 PNG 로 저장
import fs from 'node:fs';
const [out, expr] = [process.argv[2], process.argv[3] || ''];
const list = await (await fetch('http://127.0.0.1:9229/json')).json();
const page = list.find((p) => p.type === 'page' && p.url.includes('kiosk.html'));
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let n = 0; const pending = new Map();
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } });
const call = (method, params) => new Promise((r) => { const id = ++n; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
if (expr) { const r = await call('Runtime.evaluate', { expression: `(async () => { ${expr} })()`, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log('EXC', JSON.stringify(r.result.exceptionDetails.exception?.description)); }
const s = await call('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
console.log('saved', out);
ws.close(); process.exit(0);
