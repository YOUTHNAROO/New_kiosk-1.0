// 콤마 방명록 v3 · 프로젝트 설정 > 스크립트 속성에서 COMMA_BOOK_ID, COMMA_TOKEN을 설정합니다.
// 첫 설치 때 setupComma를 한 번 실행합니다. 폼 응답 탭은 읽기만 합니다.
const SCRIPT_VERSION = 3;
const SOURCE = '설문지 응답 시트1';
const INPUT = '콤마 키오스크';
const VIEW = '통합 방명록';
const FIELDS = ["타임스탬프","이름","성별","나이","생년월일","연락처","하고 싶은 활동","필요한 시설·물품","콤마DAY 희망 활동"];
const COLUMNS = FIELDS.concat(['방명록 ID','보드게임 대여']);
const SUMMARY = FIELDS.concat(['접수 경로']);
const FORMULA = "=LET(\n formRows,'설문지 응답 시트1'!A2:I,\n kioskRows,'콤마 키오스크'!A2:I,\n allRows,VSTACK(HSTACK(formRows,ARRAYFORMULA(IF(CHOOSECOLS(formRows,1)<>\"\",\"Google 폼\",\"\"))),HSTACK(kioskRows,ARRAYFORMULA(IF(CHOOSECOLS(kioskRows,1)<>\"\",\"키오스크\",\"\")))),\n IF(COUNTA('설문지 응답 시트1'!A2:A,'콤마 키오스크'!A2:A)=0,\"\",\n LET(visits,FILTER(allRows,CHOOSECOLS(allRows,1)<>\"\"),\n names,ARRAYFORMULA(REGEXREPLACE(TO_TEXT(CHOOSECOLS(visits,2)),\"\\s+\",\"\")),\n births,ARRAYFORMULA(REGEXREPLACE(TO_TEXT(CHOOSECOLS(visits,5)),\"[^0-9]\",\"\")),\n phones,ARRAYFORMULA(REGEXREPLACE(TO_TEXT(CHOOSECOLS(visits,6)),\"[^0-9]\",\"\")),\n keys,ARRAYFORMULA(IF(ISNUMBER(CHOOSECOLS(visits,1))*(LEN(names)>0)*(LEN(births)=8)*REGEXMATCH(phones,\"^010[0-9]{8}$\"),INT(CHOOSECOLS(visits,1))&\"|\"&names&\"|\"&births&\"|\"&phones,\"row-\"&SEQUENCE(ROWS(visits)))),\n uniqueRows,SORTN(HSTACK(visits,keys),9^9,2,11,TRUE),\n SORT(CHOOSECOLS(uniqueRows,1,2,3,4,5,6,7,8,9,10),1,FALSE))))";

function config_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('COMMA_BOOK_ID');
  const token = p.getProperty('COMMA_TOKEN');
  return id && token && /^[A-Za-z0-9_-]{32,200}$/.test(token) ? { id, token } : null;
}

function sourceOk_(ss) {
  const source = ss.getSheetByName(SOURCE);
  if (!source) return false;
  const labels = source.getRange(1,1,1,9).getDisplayValues()[0];
  return ['타임스탬프','이름','성별','나이','생년월일','연락처','콤마에서시간을','콤마에있었으면','콤마DAY'].every(
    (v,i) => labels[i].replace(/\s/g,'').indexOf(v) >= 0);
}

function exact_(sheet, labels) {
  return !!sheet && sheet.getRange(1,1,1,labels.length).getDisplayValues()[0].every((v,i) => v === labels[i]);
}

function setupComma() {
  const config = config_();
  if (!config) throw Error('스크립트 속성을 확인하세요.');
  const ss = SpreadsheetApp.openById(config.id);
  if (!sourceOk_(ss)) throw Error('콤마 폼의 9개 열을 확인하세요.');
  [[INPUT,COLUMNS,5000],[VIEW,SUMMARY,15000]].forEach(([name, labels, count]) => {
    let sheet = ss.getSheetByName(name);
    if (sheet && !exact_(sheet,labels)) throw Error('기존 시트의 열을 확인하세요.');
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1,1,1,labels.length).setValues([labels]).setFontWeight('bold').setBackground('#ebf0f5');
      sheet.setFrozenRows(1).setFrozenColumns(2);
      sheet.setColumnWidths(1,labels.length,165);
      sheet.setColumnWidths(7,3,240);
    }
    const max = sheet.getMaxRows();
    if (max < count) sheet.insertRowsAfter(max,count-max);
    sheet.getRange(2,1,sheet.getMaxRows()-1,1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    if (name === VIEW && sheet.getLastRow() === 1) sheet.getRange('A2').setFormula(FORMULA);
  });
  SpreadsheetApp.flush();
  if (!ready_(ss)) throw Error('통합 방명록 수식과 원본 열을 확인하세요.');
}

function ready_(ss) {
  const summary = ss.getSheetByName(VIEW);
  if (!sourceOk_(ss) || !exact_(ss.getSheetByName(INPUT),COLUMNS) || !exact_(summary,SUMMARY)) return false;
  const anchor = summary.getRange('A2');
  const formula = anchor.getFormula();
  return formula.includes(SOURCE) && formula.includes(INPUT) && !anchor.getDisplayValue().startsWith('#');
}

function reply_(body) {
  return ContentService.createTextOutput(JSON.stringify(Object.assign({version: SCRIPT_VERSION}, body)))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return reply_({ok:true, service:'comma-guestbook', ready:!!config_()});
}

function doPost(e) {
  let data;
  try { data = JSON.parse(e.postData.contents); }
  catch (err) { return reply_({ok:false,error:'요청을 확인하세요.'}); }
  const config = config_();
  if (!config || !data || data.token !== config.token)
    return reply_({ok:false,error:'연결 설정과 전용 토큰을 확인하세요.'});
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return reply_({ok:false,error:'다른 접수를 처리 중입니다.'});
  try {
    const ss = SpreadsheetApp.openById(config.id);
    if (!ready_(ss)) return reply_({ok:false,error:'연결된 시트의 문항과 통합 수식을 확인하세요.'});
    if (data.action === 'check') return reply_({ok:true,checked:true});
    if (data.action !== 'append' || JSON.stringify(data.header) !== JSON.stringify(COLUMNS) ||
        !Array.isArray(data.rows) || !data.rows.length || data.rows.length > 200)
      return reply_({ok:false,error:'전송 항목을 확인하세요.'});
    const sheet = ss.getSheetByName(INPUT);
    const last = sheet.getLastRow();
    const seen = new Set(last > 1 ? sheet.getRange(2,10,last-1,1).getDisplayValues().map(r => r[0]) : []);
    const fresh = [];
    for (const row of data.rows) {
      if (!Array.isArray(row) || row.length !== COLUMNS.length ||
          !row.every(x => typeof x === 'string' && x.length <= 2048) ||
          !/^[A-Za-z0-9-]{2,32}\/[A-Za-z0-9_-]{1,100}$/.test(row[9]) ||
          !/^\d{4}-\d{2}-\d{2}T/.test(row[0]) || !Number.isFinite(Date.parse(row[0])))
        return reply_({ok:false,error:'방명록 ID, 날짜, 답변을 확인하세요.'});
      if (seen.has(row[9])) continue;
      seen.add(row[9]);
      const values = row.map(s => /^[\s]*[=+@-]/.test(s) ? "'" + s : s);
      values[0] = new Date(row[0]);
      fresh.push(values);
    }
    if (fresh.length) {
      const more = last + fresh.length - sheet.getMaxRows();
      if (more > 0) sheet.insertRowsAfter(sheet.getMaxRows(),Math.max(more,500));
      const view = ss.getSheetByName(VIEW);
      const extra = ss.getSheetByName(SOURCE).getLastRow() + last + fresh.length - view.getMaxRows();
      if (extra > 0) view.insertRowsAfter(view.getMaxRows(),extra+1000);
      sheet.getRange(last+1,2,fresh.length,COLUMNS.length-1).setNumberFormat('@');
      sheet.getRange(last+1,1,fresh.length,1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
      sheet.getRange(last+1,1,fresh.length,COLUMNS.length).setValues(fresh);
      SpreadsheetApp.flush();
      const ids = sheet.getRange(last+1,10,fresh.length,1).getDisplayValues();
      if (!ids.every((r,i) => r[0] === fresh[i][9]) || !ready_(ss))
        return reply_({ok:false,error:'응답 저장 결과를 확인할 수 없습니다.'});
    }
    return reply_({ok:true,appended:fresh.length,skipped:data.rows.length-fresh.length,ids:data.rows.map(r => r[9])});
  } catch (err) {
    return reply_({ok:false,error:'시트 접근 권한 또는 저장 결과를 확인하세요.'});
  } finally { lock.releaseLock(); }
}
