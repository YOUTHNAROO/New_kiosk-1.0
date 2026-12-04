/**
 * 시립마포청소년센터 콤마 방명록 → 구글 스프레드시트 (코드 버전 2)
 *
 * 키오스크 관리 서버가 보낸 콤마 방명록을 이 스프레드시트의 "콤마 방명록" 시트에 한 줄씩 붙여요.
 * 1) 아래 TOKEN 값을 관리 웹(콤마 방명록 > 연결 설정)의 보안 토큰과 똑같이 바꿔요.
 * 2) 배포 > 새 배포 > 유형: 웹 앱, 다음 사용자 인증 정보로 실행: 나, 액세스 권한: 모든 사용자
 * 3) 나온 웹 앱 URL(…/exec)을 관리 웹에 붙여 넣어요.
 * 코드를 고친 뒤에는 배포 > 배포 관리 > 수정 > 버전: 새 버전으로 다시 배포해야 반영돼요.
 *
 * 열은 이름으로 맞춰요. 관리 웹에서 콤마 설문 문항이 늘면 그 제목의 열이 오른쪽 끝에 새로 생겨요.
 * 시트의 열 순서를 손으로 바꿔도 괜찮지만, 첫 줄의 열 이름은 바꾸지 마세요.
 */
const TOKEN = '여기에-보안-토큰을-붙여-넣으세요';
const SHEET_NAME = '콤마 방명록';
const PLACEHOLDER = '여기에-보안-토큰을-붙여-넣으세요';
const SCRIPT_VERSION = 2;
const ID_HEADER = '방명록 ID';
const TIME_HEADER = '타임스탬프';

/** 관리 서버가 방명록을 보낼 때: { token, header: [열 이름…], rows: [[…], …] } */
function doPost(e) {
  let data;
  try {
    data = JSON.parse(e && e.postData ? e.postData.contents : '');
  } catch (err) {
    return reply_({ ok: false, error: '요청 형식이 JSON이 아니에요.' });
  }
  if (!TOKEN || TOKEN === PLACEHOLDER) {
    return reply_({ ok: false, error: 'Apps Script 코드의 TOKEN을 관리 웹의 보안 토큰으로 바꾼 뒤 새 버전으로 다시 배포해 주세요.' });
  }
  if (!data || data.token !== TOKEN) {
    return reply_({ ok: false, error: '보안 토큰이 맞지 않아요. 관리 웹과 Apps Script의 TOKEN이 같은지 확인해 주세요.' });
  }
  const header = (Array.isArray(data.header) ? data.header : []).map(String);
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const idIndex = header.indexOf(ID_HEADER);
  if (!header.length || idIndex < 0) return reply_({ ok: false, error: '열 이름(header)에 "' + ID_HEADER + '"가 없어요.' });

  const lock = LockService.getScriptLock();
  lock.waitLock(30000); // 두 요청이 동시에 와도 줄이 섞이지 않게
  try {
    const sheet = getSheet_();

    // 1) 첫 줄 열 이름 맞추기 — 없는 열은 오른쪽 끝에 더함
    let names = [];
    if (sheet.getLastRow() > 0 && sheet.getLastColumn() > 0) {
      names = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
      while (names.length && names[names.length - 1] === '') names.pop();
    }
    const missing = header.filter(function (h) { return names.indexOf(h) < 0; });
    if (missing.length) {
      sheet.getRange(1, names.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
      names = names.concat(missing);
      sheet.setFrozenRows(1);
    }
    const width = names.length;
    const pos = header.map(function (h) { return names.indexOf(h); });

    // 2) '방명록 ID' 열에 이미 있는 줄은 건너뜀 (다시 보내도 겹치지 않게)
    const lastRow = sheet.getLastRow();
    const idCol = names.indexOf(ID_HEADER) + 1;
    const seen = {};
    if (lastRow > 1) {
      sheet.getRange(2, idCol, lastRow - 1, 1).getValues().forEach(function (r) { seen[String(r[0])] = true; });
    }
    const fresh = [];
    rows.forEach(function (r) {
      if (!Array.isArray(r)) return;
      const id = String(r[idIndex] === null || r[idIndex] === undefined ? '' : r[idIndex]);
      if (!id || seen[id]) return;
      seen[id] = true;
      const out = [];
      for (let i = 0; i < width; i++) out.push('');
      header.forEach(function (h, i) {
        const v = r[i];
        out[pos[i]] = v === null || v === undefined ? '' : v;
      });
      fresh.push(out);
    });

    // 3) 열 이름에 맞춰 한 번에 붙임
    if (fresh.length) {
      const start = lastRow + 1;
      const range = sheet.getRange(start, 1, fresh.length, width);
      range.setNumberFormat('@'); // 연락처·생년월일 앞의 0이 사라지지 않게 글자로
      const timeCol = names.indexOf(TIME_HEADER) + 1;
      if (timeCol > 0) {
        sheet.getRange(start, timeCol, fresh.length, 1).setNumberFormat('yyyy-mm-dd hh:mm:ss');
        fresh.forEach(function (row) {
          const d = new Date(row[timeCol - 1]); // 타임스탬프는 날짜로
          if (!isNaN(d.getTime())) row[timeCol - 1] = d;
        });
      }
      range.setValues(fresh);
    }
    return reply_({ ok: true, appended: fresh.length, skipped: rows.length - fresh.length, version: SCRIPT_VERSION });
  } finally {
    lock.releaseLock();
  }
}

/** 브라우저로 웹 앱 주소를 열었을 때, 그리고 관리 서버가 코드 버전을 확인할 때 */
function doGet() {
  return reply_({ ok: true, service: '콤마 방명록 받기', sheet: SHEET_NAME, version: SCRIPT_VERSION, ready: !!TOKEN && TOKEN !== PLACEHOLDER });
}

function getSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
