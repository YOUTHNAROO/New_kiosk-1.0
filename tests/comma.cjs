// Exercise the deployed Apps Script with an in-memory spreadsheet. Never reach Google or send applicant data.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const token = require('node:crypto').randomBytes(32).toString('hex');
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
