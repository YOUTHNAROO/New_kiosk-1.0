// 사본 전용 발행 파일을 준비한다. Google API를 호출하거나 웹 앱을 배포하지 않는다.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');

function buildCopy(original, copy, token) {
  const bookId = /^[a-zA-Z0-9_-]{32,128}$/;
  if (![original, copy].every(x => typeof x === 'string' && bookId.test(x)) || original === copy)
    throw Error('원본과 검증 사본의 서로 다른 시트 ID를 지정하세요.');
  if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{64}$/.test(token))
    throw Error('사본 전용 키 형식을 확인하세요.');
  const digest = crypto.createHash('sha256').update(token).digest('hex');
  const source = fs.readFileSync(path.join(root,'server/google-sheets/Code.gs'),'utf8').replace(/\r\n/g,'\n');
  const start = source.indexOf('const SCRIPT_VERSION = 3;');
  const config = source.indexOf('function config_()');
  const rest = source.indexOf('function sourceOk_');
  const check = 'data.token !== config.token';
  if (start < 0 || config <= start || rest <= config || source.split(check).length !== 2)
    throw Error('Apps Script 원본 구조가 바뀌었습니다. 출력 전 코드를 대조하세요.');
  const script = `// 사본 전용 배포 · 원본 폼과 응답 시트에 접근하지 않습니다.
// 새 토큰의 SHA-256 값만 보관합니다. 응답 행과 키는 로그에 남기지 않습니다.
function verifyCopy() {
  const ss = SpreadsheetApp.openById(config_().id);
  if (!ready_(ss)) throw Error('사본의 문항 또는 통합 수식을 확인하세요.');
  return 'OK';
}

${source.slice(start,config)}
function config_() {
  return {id:'${copy}'};
}

function authorizedCopy_(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{64}$/.test(token)) return false;
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token, Utilities.Charset.UTF_8);
  const value = bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
  return value === '${digest}';
}

${source.slice(rest).replace(check,'!authorizedCopy_(data.token)')}`;
  if (script.includes(token) || script.includes(original) || script.includes('config.token') ||
      script.split(copy).length !== 2 || script.includes('PropertiesService'))
    throw Error('대상 파일과 키를 확인하세요.');
  return {script, manifest:{
    timeZone:'Asia/Seoul', dependencies:{}, exceptionLogging:'NONE', runtimeVersion:'V8',
    oauthScopes:['https://www.googleapis.com/auth/spreadsheets'],
    webapp:{access:'ANYONE_ANONYMOUS', executeAs:'USER_DEPLOYING'}
  }};
}

if (require.main === module) {
  const target = process.argv[2];
  if (!target) throw Error('저장소 밖의 새 비공개 폴더 경로를 지정하세요.');
  const parent = fs.realpathSync(path.dirname(path.resolve(target)));
  const dir = path.join(parent, path.basename(path.resolve(target)));
  const relative = path.relative(root,dir);
  if (!(relative.startsWith('..' + path.sep) || path.isAbsolute(relative)))
    throw Error('시트 ID와 키는 코드 저장소에 둘 수 없습니다.');
  const token = crypto.randomBytes(48).toString('base64url');
  const {script,manifest} = buildCopy(process.env.COMMA_ORIGINAL_ID,process.env.COMMA_COPY_ID,token);
  fs.mkdirSync(dir,{mode:0o700});
  const project = path.join(dir,'project');
  fs.mkdirSync(project,{mode:0o700});
  const save = (file,text) => fs.writeFileSync(file,text,{flag:'wx',mode:0o600});
  save(path.join(dir,'comma-copy.key'),token);
  save(path.join(project,'Code.gs'),script);
  save(path.join(project,'appsscript.json'),JSON.stringify(manifest,null,2)+'\n');
  console.log('사본용 파일을 준비했습니다. project 안의 파일 두 개만 검토 후 배포하세요. 키 파일은 로컬에 보관하세요.');
}
module.exports = {buildCopy};
