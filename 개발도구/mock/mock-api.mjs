// 시험용 회원관리 · 활동단 회원 DB API (127.0.0.1:5390/member, /group)
import http from 'node:http';
const log = [];
const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' }); res.end(body == null ? '' : JSON.stringify(body)); };
const GROUP = {
  'G-ACTIVE': { id: 'M-1', name: '김하늘', gender: '여자', birth: '20110318', phone: '01012345678', status: 'active', vehicle: '12가 3456', pinHash: 'xx', guardianPhone: '01099990000',
    groups: [{ id: 'G-1', name: '댄스 동아리', status: 'active' }, { id: 'G-2', name: '밴드 동아리', status: 'active' }, { id: 'G-3', name: '졸업한 활동단', status: 'ended' }] },
  'G-EXPIRED': { id: 'M-2', name: '박민', status: 'active', expiresAt: '2020-01-01T00:00:00+09:00', groups: [{ id: 'G-1', name: '댄스 동아리' }] },
  'G-NOGROUP': { id: 'M-3', name: '최가', status: 'active', groups: [{ id: 'G-9', name: '끝난 활동단', status: 'ended' }] },
};
const MEMBER_CARDS = { 'C-PASS': { id: 'C-1', name: '이서준', gender: '남자', birth: '20120905', phone: '01024682468', status: 'active', cardType: 'comma' }, 'C-STOP': { id: 'C-2', name: '정지', status: 'suspended' } };
const PHONES = { '01011112222': { id: 'P-1', name: '한별', gender: '여자', birth: '20100101', phone: '01011112222', status: 'active', guardianPhone: '01077778888' }, '01055556666': { id: 'P-2', name: '휴면', status: 'dormant' } };
http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const u = new URL(req.url, 'http://x');
    const [, db, ...rest] = u.pathname.split('/');
    const path = '/' + rest.join('/');
    const key = req.headers['x-api-key'];
    log.push(`${req.method} /${db}${path}${u.search} key=${key ? 'yes' : 'no'} body=${body ? Object.keys(JSON.parse(body)).join(',') : ''}`);
    if (path === '/_log') return send(res, 200, log);
    if (key !== 'k-' + db) return send(res, 401, { message: 'bad key' });
    if (path === '/health') return send(res, 200, { ok: true });
    if (req.method === 'GET' && path.startsWith('/cards/')) {
      const id = decodeURIComponent(path.slice(7));
      const m = (db === 'group' ? GROUP : MEMBER_CARDS)[id];
      return m ? send(res, 200, m) : send(res, 404, { message: 'not found' });
    }
    if (req.method === 'GET' && path === '/members') {
      const m = PHONES[u.searchParams.get('phone')];
      return m ? send(res, 200, m) : send(res, 404, null);
    }
    if (req.method === 'POST' && path === '/members') { const b = JSON.parse(body); return b.phone ? send(res, 201, { id: 'NEW-1' }) : send(res, 400, { message: '휴대폰 번호가 없어요.' }); }
    let m;
    if ((m = path.match(/^\/members\/([^/]+)\/verify-pin$/)) && req.method === 'POST') return JSON.parse(body).pin === '123456' ? send(res, 200, { ok: true }) : send(res, 401, { message: '간편비밀번호가 맞지 않아요.' });
    if ((m = path.match(/^\/members\/([^/]+)\/pin$/)) && req.method === 'PUT') { res.writeHead(204); return res.end(); }
    if ((m = path.match(/^\/members\/([^/]+)\/mobile-pass$/)) && req.method === 'POST') return send(res, 200, { sentTo: '010-••••-' + JSON.parse(body).phone.slice(-4) });
    if (path === '/payments/cancel' && req.method === 'POST') { const b = JSON.parse(body); return b.approvalNo ? send(res, 200, { ok: true }) : send(res, 422, { message: '승인번호가 없어요.' }); }
    send(res, 404, { message: 'no route' });
  });
}).listen(5390, '127.0.0.1', () => console.log('mock api on 5390'));
