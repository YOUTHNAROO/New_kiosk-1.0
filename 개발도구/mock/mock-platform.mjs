// 시험용 통합플랫폼 (기존 키오스크 로그의 응답 모양 그대로, 가짜 회원) — node mock-platform.mjs [port]
import http from 'node:http';
const PORT = Number(process.argv[2] || 5410);
const BASE = '/be.asp/ty.youth/api/kiosk_golf.pc/';
const log = [];
const ok = (data) => Object.assign({ Result: { ResultCode: 0, ResultMsg: 'null' } }, data || {});
const today = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`; };
const seq = {};
const members = {
  '00000001': { Member_Code: '00000001', Member_Name: '김하늘', Sex: 'F', Birth_Date: '20110318', Cellular: '01012345678', Discount_Name: '일반', Add_Discount_Name: '없음', House_Area_Gubun: '1' },
  '00000002': { Member_Code: '00000002', Member_Name: '이서준', Sex: 'M', Birth_Date: '20120905', Cellular: '01012343333', Discount_Name: '청소년', Add_Discount_Name: '없음', House_Area_Gubun: '1' },
  '00000003': { Member_Code: '00000003', Member_Name: '박다온', Sex: 'F', Birth_Date: '20100101', Cellular: '01012343333', Discount_Name: '일반', Add_Discount_Name: '없음', House_Area_Gubun: '2' },
  '00000004': { Member_Code: '00000004', Member_Name: '최어른', Sex: 'M', Birth_Date: '19990101', Cellular: '01055552525', Discount_Name: '일반', Add_Discount_Name: '없음', House_Area_Gubun: '1' },
};
const cards = { 'CARD-0001': '00000001', 'CARD-0002': '00000002' };
const nextMonth = () => { const d = new Date(); const s = new Date(d.getFullYear(), d.getMonth() + 1, 1), e = new Date(d.getFullYear(), d.getMonth() + 2, 0); const f = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`; return [f(s), f(e)]; };
const courses = (code) => { const [s, e] = nextMonth(); return [
  { Event_Name: '수영', Event_Code: '002', Sales_Division: '003', Sales_Code: '20000000011', Kiosk_Display_Text: '아침06A-중급(월수금06시)', Start_Date: s, End_Date: e, Week_Name: '월수금', Start_Time: '0600', End_Time: '0650', Receive_Amount: 61600, Org_Sale_Amount: 61600, Trs_No: '202610200001', Trs_Seq: '1', Location_Code: '', Locker_No: '', Unit_Price: '61600', Discount_Code: '00001', Discount_Amount: '0', Add_Discount_Code: '00001', Add_Discount_Amount: '0', Vat_Yn: 'Y', Month_Qty: '01', Sales_Item_Name: '수영 아침06A 중급', Target_Code: '006', Discount_Name: '일반', Linked_Trs_No: '', Linked_Trs_Seq: '0', Deduct_Price: '0' },
  { Event_Name: '요가', Event_Code: '011', Sales_Division: '003', Sales_Code: '20000000022', Kiosk_Display_Text: '저녁요가(화목19시)', Start_Date: s, End_Date: e, Week_Name: '화목', Start_Time: '1900', End_Time: '1950', Receive_Amount: 40000, Org_Sale_Amount: 40000, Trs_No: '202610200002', Trs_Seq: '1', Location_Code: '', Locker_No: '', Unit_Price: '40000', Discount_Code: '00001', Discount_Amount: '0', Add_Discount_Code: '00001', Add_Discount_Amount: '0', Vat_Yn: 'N', Month_Qty: '01', Sales_Item_Name: '저녁요가', Target_Code: '006', Discount_Name: '일반', Linked_Trs_No: '', Linked_Trs_Seq: '0', Deduct_Price: '0' },
]; };
const current = () => [
  { Center_ID: '116', Sales_Division: '003', Trs_No: '202610200001', Trs_Seq: '1', Event_Code: '002', Sales_Code: '20000000011', Sales_Item_Name: '수영 아침06A 중급', Start_Date: '20261101', End_Date: '20261130', Month_Qty: '1', Receive_Amount: '61600', Week_Name: '월수금', Start_Time: '0600', Refund_Request_Yn: 'N' },
  { Center_ID: '116', Sales_Division: '003', Trs_No: today() + '0009', Trs_Seq: '1', Event_Code: '011', Sales_Code: '20000000022', Sales_Item_Name: '저녁요가', Start_Date: '20261201', End_Date: '20261231', Month_Qty: '1', Receive_Amount: '40000', Week_Name: '화목', Start_Time: '1900', Refund_Request_Yn: 'N' },
  { Center_ID: '116', Sales_Division: '003', Trs_No: '202610010003', Trs_Seq: '1', Event_Code: '005', Sales_Code: '20000000033', Sales_Item_Name: '탁구 초급', Start_Date: '20261101', End_Date: '20261130', Month_Qty: '1', Receive_Amount: '30000', Week_Name: '토', Start_Time: '1000', Refund_Request_Yn: 'Y' },
];
const state = { holiday: 0, notices: [{ Content: '12월 재등록은 11월 20일부터 25일까지예요.' }, { Content: '11월 30일(일)은 시설 점검으로 수영장을 쉬어요.' }] };

function body(req) { return new Promise((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s)); }); }
const send = (res, o, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(o)); };

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/_log') return send(res, log);
  if (u.pathname === '/_state') { Object.assign(state, JSON.parse((await body(req)) || '{}')); return send(res, state); }
  if (!u.pathname.startsWith(BASE)) return send(res, { error: 'not found' }, 404);
  const path = u.pathname.slice(BASE.length);
  const q = Object.fromEntries(u.searchParams);
  const raw = req.method === 'POST' ? await body(req) : '';
  const ctype = req.headers['content-type'] || '';
  const b = !raw ? {} : ctype.includes('json') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
  log.push({ at: new Date().toISOString(), method: req.method, path, q, body: b, ctype: ctype.split(';')[0], auth: req.headers.authorization ? 'Bearer' : '' });
  if (path === 'login/p') {
    if (b.api_key !== 'TEST-KEY') return send(res, { Result: { ResultCode: -1, ResultMsg: 'api_key 오류' } });
    return send(res, ok({ ResultData: [{ Token: 'test.token.value', Center_ID: '116', DB_Name: 'dGVzdA==', DB_IP: 'MTI3LjAuMC4x' }] }));
  }
  if (!req.headers.authorization) return send(res, { message: 'no token' }, 401);
  const p = path.replace(/^global\//, '');
  switch (p) {
    case 'system_setting': return send(res, ok({ ResultData1: [{ Van_Gubun: '04', Terminal_ID1: 'TEST000001', Deduct_Use_Yn: 'Y', receipt_cut: '10' }] }));
    case 'center/name': return send(res, ok({ ResultData1: [{ Corp_Name: '시험 청소년센터' }] }));
    case 'repayment_term': return send(res, ok({ ResultData1: [{ Rerequisition_start_day: '1', Rerequisition_end_day: '31', Kiosk_New_Start_Date: null, Kiosk_New_End_Date: null }] }));
    case 'center_holiday_check': return send(res, ok({ ResultData1: [{ cnt: String(state.holiday) }] }));
    case 'search_notice': return send(res, ok({ ResultData1: state.notices }));
    case 'membercard_info': return send(res, ok({ ResultData1: cards[q.as_Member_Card_No] ? [{ member_code: cards[q.as_Member_Card_No] }] : [] }));
    case 'member_search_phone':
    case 'freespace_member_search_phone': {
      const list = Object.values(members).filter((m) => m.Cellular === q.as_phone).map((m) => ({ Member_Code: m.Member_Code, Member_Name: m.Member_Name, Sex: m.Sex, Birth_Date: m.Birth_Date, Phone_Masked: m.Cellular.slice(0, 3) + '-****-' + m.Cellular.slice(-4) }));
      return send(res, ok({ ResultData1: list }));
    }
    case 'member_info': { const m = members[q.as_Member_Code]; return send(res, Object.assign({ sql: 'SELECT ... (서버가 SQL을 함께 보냄)' }, ok({ ResultData1: m ? [m] : [] }))); }
    case 'repayment_member_valid_list': return send(res, ok({ ResultData1: q.as_member_code === '00000004' ? [] : courses(q.as_member_code) }));
    case 'repayment_recalc': {
      const list = JSON.parse(q.repayment_recalc).repayment_recalc;
      return send(res, ok({ ResultData1: list.map((x) => { const months = Number(x.as_month_qty); const amt = Number(x.as_unit_price) * months; const dc = months >= 3 ? Math.round(amt * 0.05) : 0;
        return { Member_Code: q.as_member_code, Sales_Code: x.as_sales_code, Unit_Price: x.as_unit_price, Discount_Code: dc ? '00007' : '00001', Discount_Amount: dc, Receive_Amount: amt - dc, Start_Date: x.as_start_date, End_Date: x.as_end_date, Month_Qty: x.as_month_qty, Add_Discount_Code: '00001', Add_Discount_Amount: 0, Deduct_Amount: 0 }; }) }));
    }
    case 'trs_no': { seq[q.as_Date] = (seq[q.as_Date] || 0) + 1; return send(res, ok({ ResultData1: [{ State: seq[q.as_Date] }] })); }
    case 'Insert_Save_Data_Multi': case 'approval_insert': case 'Update_Save_Data': case 'wf_day_save_insert_new_v2': case 'refund_request_save_data': return send(res, ok());
    case 'jjim_cancel': case 'kiosk_member_cancel': return send(res, ok());
    case 'company_info': return send(res, ok({ ResultData1: [{ ls_Corp_Name: '시험 청소년센터', ls_president: '시험대표', ls_Corp_Code: '000-00-00000', ls_address: '서울특별시 시험구 시험로 1', ls_Telephone: '02-000-0000' }] }));
    case 'CF_Receipt_Print': return send(res, ok({ ResultData1: [{ trs_no: q.as_trs_no, print_desc1: '아침06A-중급(월수금06시)', print_desc2: '2026-12-01 ~ 2027-02-28', qty: '1', receive_amount: '175560', supply_amount: '159600', vat_amount: '15960', discount_amount: '9240', add_discount_amount: '0' }, { trs_no: q.as_trs_no, print_desc1: '저녁요가(화목19시)', print_desc2: '2026-12-01 ~ 2027-02-28', qty: '1', receive_amount: '114000', supply_amount: '114000', vat_amount: '0', discount_amount: '6000', add_discount_amount: '0' }] }));
    case 'Member_Current_List': return send(res, ok({ ResultData1: current(), ResultData2: [{ Cnt: 0 }] }));
    case 'Refund_Reason_List': return send(res, ok({ ResultData1: [['01', '개인사유'], ['02', '감면혜택'], ['03', '서비스불만족'], ['04', '결제방법변경'], ['99', '기타']].map(([c, n]) => ({ Detail_Code: c, Detail_Name: n })) }));
    case 'common_code_list': return send(res, ok({ ResultData1: [['07', '국민은행'], ['19', '우리은행'], ['88', '신한은행'], ['81', '하나은행'], ['15', '농협중앙회']].map(([c, n]) => ({ Detail_Code: c, Detail_Name: n })) }));
    case 'freespace_get_product': return send(res, ok({ ResultData1: [{ Sales_Division: '025', Event_Code: '005', Class_Code: '055', Sales_Code: q.as_sales_code, Item_Name: { '90000000878': '청소년자유공간(콤마)', '90000000879': '청소년 공간대여', '90000000880': '청소년 활동단' }[q.as_sales_code] || '자유공간', Unit_Price: '0' }] }));
    case 'wf_freespace_enter_insert': return send(res, ok({ ResultData1: [{ Enter_No: String(5700 + log.length) }] }));
    default: return send(res, { Result: { ResultCode: -9, ResultMsg: '알 수 없는 API: ' + p } });
  }
}).listen(PORT, '127.0.0.1', () => console.log('mock platform on', PORT));
