// Exercise the deployed Apps Script with an in-memory spreadsheet. Never reach Google or send applicant data.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const token = process.env.COMMA_UNIT_KEY || require('node:crypto').randomBytes(32).toString('hex');
const raw = [['타임스탬프','이름','성별','나이','생년월일\n예시','연락처 ☎','🍀콤마에서 시간을 보낼 때','📒콤마에 있었으면','❤️콤마DAY에서']];
const sheet = (rows=[]) => ({
  rows, getLastRow:()=>rows.length, getMaxRows:()=>5000,
  setFrozenRows(){return this;},setFrozenColumns(){},setColumnWidths(){},insertRowsAfter(){},
  getRange(r,c,n,w){
    if (r === 'A2') return {
      setFormula:f=>{rows[1]=[f];}, getFormula:()=>rows[1][0], getDisplayValue:()=>''};
    return {
      setValues(values) { assert.equal(n,values.length);values.forEach((row,i)=>{
        assert.equal(row.length,w);assert.equal(c,1);rows[r-1+i]=row;});return this;},
      getDisplayValues:()=>rows.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+w).map(String)),
      setNumberFormat(){return this;},setFontWeight(){return this;},setBackground(){return this;}
    };
  }
});
const tabs = {'설문지 응답 시트1':sheet(raw)};
const book={getSheetByName:name=>tabs[name],insertSheet:name=>tabs[name]=sheet()};
let locked=false;
const api=vm.createContext({
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='COMMA_TOKEN'?token:'test'})},
  SpreadsheetApp:{openById:id=>{assert.equal(id,'test');return book;},flush(){}},
  LockService:{getScriptLock:()=>({tryLock:()=>!locked && (locked=true),releaseLock:()=>{locked=false;}})},
  ContentService:{MimeType:{JSON:1},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})}
});
vm.runInContext(fs.readFileSync('server/google-sheets/Code.gs','utf8'),api);
api.setupComma();api.setupComma();
const input=tabs['콤마 키오스크'].rows;
if (process.argv.includes('--pipe')) {
  require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
    const result = line === 'get' ? api.doGet() : api.doPost({postData:{contents:line}});
    process.stdout.write(JSON.stringify({result, rows:input.length-1}) + '\n');
  });
  return;
}
const header=input[0];
const post=body=>api.doPost({postData:{contents:JSON.stringify({token,action:'append',header,...body})}});
assert.equal(api.doGet().version,3);
assert.equal(post({action:'check'}).checked,true);
assert.equal(post({action:'check',token:'missing'}).ok,false);
assert.equal(input.length,1);
const row=['2026-12-27T10:01:00+09:00','=1+1','여','16','20100102','010-XXXX-XXXX','쉼, 놀이','','','QA-1/CM-01',''];
assert.equal(post({rows:[row,[]]}).ok,false);
assert.equal(input.length,1);
const result=post({rows:[row,row]});
assert.deepEqual([result.appended,result.skipped,result.ids.length],[1,1,2]);
assert.equal(input[1][1],"'=1+1");assert.equal(input[1][5],row[5]);
assert.equal(input[1][0].toISOString(),'2026-12-27T01:01:00.000Z');
assert.equal(post({rows:[row]}).appended,0);
assert.equal(input.length,2);
assert.equal(raw.length,1);
const original=raw[0][3];raw[0][3]='문항 변경';
assert.equal(post({action:'check'}).ok,false);
raw[0][3]=original;
assert.equal(locked,false);
assert.ok(tabs['통합 방명록'].rows[1][0].includes('SORTN'));
console.log('Comma: fixed columns, token, check without append, batch, retry, timestamp, escaped values, layout change OK');

// The separately generated verification deployment accepts only its own key and fixed copy.
function checkCopy() {
  const {buildCopy} = require('../개발도구/comma-copy.cjs');
  const crypto = require('node:crypto');
  const newId = () => crypto.randomBytes(32).toString('base64url');
  const source = newId(), clone = newId(), secret = crypto.randomBytes(48).toString('base64url');
  assert.throws(()=>buildCopy(source,source,secret));
  assert.throws(()=>buildCopy(source,"bad'copy",secret));
  assert.throws(()=>buildCopy(source,clone,''));
  const {script,manifest} = buildCopy(source,clone,secret);
  assert.ok(!script.includes(source) && !script.includes(secret));
  assert.deepEqual(manifest.oauthScopes,['https://www.googleapis.com/auth/spreadsheets']);
  let opens=0;
  const copy = vm.createContext({
    SpreadsheetApp:{openById:id=>{ assert.equal(id,clone); opens++; return book; },flush(){}},
    LockService:api.LockService, ContentService:api.ContentService,
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
      computeDigest:(alg,text)=>Array.from(new Int8Array(crypto.createHash(alg).update(text).digest()))}
  });
  vm.runInContext(script,copy);
  const send = (t,fields) => copy.doPost({postData:{contents:JSON.stringify({token:t,...fields})}});
  assert.equal(send('x'.repeat(64),{action:'check'}).ok,false);
  assert.equal(opens,0);
  assert.equal(copy.verifyCopy(),'OK');
  assert.equal(send(secret,{action:'check',id:source}).checked,true);
  const packet = {action:'append',header,rows:[row.map((x,i)=>i===9?'QA-2/CM-02':x)],id:source};
  assert.equal(send(secret,packet).appended,1);
  assert.equal(send(secret,packet).appended,0);
  assert.equal(input.length,3);
  assert.equal(raw.length,1);
  console.log('Comma copy: fixed destination, key check before read, form preserved, append and replay OK');
}
checkCopy();

// Drive the same review handler and WebView adapter the kiosk uses. Lose only the first acknowledgement.
async function checkClientRetry() {
  const packets = [];
  const native = {
    available:true, on(){},
    async call(command, body) {
      if (command === 'settings.get') return {server:{url:'https://localhost'}, serverConfigured:true};
      if (command !== 'guestbook.submit') return;
      packets.push(body);
      if (packets.length === 1) throw new Error('lost acknowledgement');
      return {ok:true};
    }
  };
  const page = vm.createContext({
    crypto:require('node:crypto').webcrypto, console, setInterval(){},
    KioskKit:{native,create:config=>({...config, on(){}, state:{screen:'home'}})}
  });
  page.window = page;
  for (const file of ['config/youth-center.js','kit/kiosk-runtime.js'])
    vm.runInContext(fs.readFileSync(file,'utf8'),page);
  const kiosk = await page.KioskRuntime.boot(page.YOUTH_CENTER);
  const step = kiosk.services.find(s=>s.id==='comma').steps.find(s=>s.type==='review' && s.label==='입장');
  const visit = () => ({data:{use:{id:'comma'}}, member:{name:'시험',key:'internal'}});
  const c = visit();
  const confirm = () => step.onNext(c,kiosk.adapter);
  await assert.rejects(confirm(),/lost acknowledgement/);
  await confirm();
  await confirm();
  assert.equal(packets.length,2);
  assert.match(packets[0].localId,/^CM-[a-f0-9-]{36}$/i);
  assert.equal(c.data.entry.no,packets[0].localId);
  assert.ok(Number.isFinite(Date.parse(packets[0].createdAt)));
  assert.equal('key' in packets[0],false);
  assert.deepEqual(packets[0],packets[1]);
  await step.onNext(visit(),kiosk.adapter);
  assert.notEqual(packets[2].localId,packets[0].localId);
  const known = visit();
  known.member.guestbookToday = true;
  await step.onNext(known,kiosk.adapter);
  assert.equal(packets.length,3);
  console.log('Comma: UI to native retry keeps request ID and timestamp, new visit and same-day checks OK');
}
checkClientRetry().catch(error=>{console.error(error);process.exitCode=1;});
