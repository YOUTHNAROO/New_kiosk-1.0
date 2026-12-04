// Mock of a Google Apps Script web app for testing the server's Google Sheets push.
// Runs the real Code.gs in a VM with fake SpreadsheetApp/LockService/ContentService.
// POST /exec -> runs doPost, answers 302 to /echo?id=N (like script.googleusercontent.com); GET /echo -> JSON result.
// GET /control?mode=up|down|html changes behaviour; GET /state dumps the sheet; GET /log dumps requests.
import http from 'node:http';
import fs from 'node:fs';
import vm from 'node:vm';

const [, , codePath, portArg = '5320', token = 'MockToken_1234567890abc'] = process.argv;
const port = Number(portArg);
const src = fs.readFileSync(codePath, 'utf8').replace(/^const TOKEN = '.*';$/m, `const TOKEN = '${token}';`);

const sheets = {};
const stats = { setValuesCalls: 0 };
function makeSheet(name) {
  const cells = [];
  const formats = [];
  return {
    getName: () => name,
    getLastRow: () => cells.length,
    getLastColumn: () => cells.reduce((m, r) => Math.max(m, r ? r.length : 0), 0),
    setFrozenRows() {},
    getRange(r, c, nr = 1, nc = 1) {
      const range = {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push((cells[r - 1 + i] || [])[c - 1 + j] ?? ''); out.push(row); }
          return out;
        },
        setValues(v) {
          if (v.length !== nr || v.some((x) => x.length !== nc)) throw new Error('setValues size mismatch');
          for (let i = 0; i < nr; i++) { cells[r - 1 + i] = cells[r - 1 + i] || []; for (let j = 0; j < nc; j++) cells[r - 1 + i][c - 1 + j] = v[i][j]; }
          stats.setValuesCalls++;
          return range;
        },
        setNumberFormat(f) { formats.push({ r, c, nr, nc, f }); return range; },
        setFontWeight() { return range; },
      };
      return range;
    },
    _cells: cells,
    _formats: formats,
  };
}
const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet(n)) };
const context = {
  SpreadsheetApp: { getActiveSpreadsheet: () => ss },
  LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  ContentService: {
    MimeType: { JSON: 'application/json' },
    createTextOutput(s) { const o = { content: s, mime: 'text/plain', setMimeType(m) { o.mime = m; return o; } }; return o; },
  },
};
vm.createContext(context);
vm.runInContext(src, context);

let mode = 'up';
let seq = 0;
const results = new Map();
const log = [];

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  log.push(`${req.method} ${url.pathname}`);
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const send = (code, type, text, headers = {}) => { res.writeHead(code, { 'Content-Type': type, ...headers }); res.end(text); };
    if (url.pathname === '/control') {
      mode = url.searchParams.get('mode') || 'up';
      if (mode === 'seedold') { const sh = ss.insertSheet('콤마 방명록'); sh._cells.push(['타임스탬프','이름','성별','나이','생년월일','연락처','하고 싶은 것','있었으면 하는 시설·물품','콤마DAY','대여 물품','개인정보 동의','키오스크','확인 방법','방명록 ID']); sh._cells.push(['2026-11-01','예전 방문','','','','010','보드게임','','','','동의함','K','전화번호','OLD-1']); mode = 'up'; }
      return send(200, 'application/json', JSON.stringify({ mode }));
    }
    if (url.pathname === '/state') {
      const s = sheets['콤마 방명록'];
      return send(200, 'application/json; charset=utf-8', JSON.stringify({ rows: s ? s._cells : [], formats: s ? s._formats : [], stats }));
    }
    if (url.pathname === '/log') return send(200, 'application/json', JSON.stringify(log));
    if (url.pathname === '/exec' && req.method === 'POST') {
      if (mode === 'down') return send(503, 'text/plain', 'Service Unavailable');
      if (mode === 'html') return send(200, 'text/html; charset=utf-8', '<!doctype html><html><body>Google 로그인</body></html>');
      let out;
      try { out = context.doPost({ postData: { contents: body, type: req.headers['content-type'] } }); }
      catch (e) { out = { content: JSON.stringify({ ok: false, error: 'script threw: ' + e.message }), mime: 'application/json' }; }
      const id = ++seq;
      results.set(id, out);
      // Apps Script answers POST with 302 to a one-time result URL
      return send(302, 'text/html', '', { Location: `http://127.0.0.1:${port}/echo?id=${id}` });
    }
    if (url.pathname === '/echo' && req.method === 'GET') {
      const out = results.get(Number(url.searchParams.get('id')));
      if (!out) return send(404, 'text/plain', 'gone');
      return send(200, `${out.mime}; charset=utf-8`, out.content);
    }
    if (url.pathname === '/exec' && req.method === 'GET') {
      let out = context.doGet();
      if (mode === 'old') out = { content: JSON.stringify({ ok: true, service: 'old' }), mime: 'application/json' };
      const id = ++seq; results.set(id, out);
      return send(302, 'text/html', '', { Location: `http://127.0.0.1:${port}/echo?id=${id}` });
    }
    send(404, 'text/plain', 'not found');
  });
});
server.listen(port, '127.0.0.1', () => console.log(`mock apps script on ${port}`));
