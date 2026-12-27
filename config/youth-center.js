/* ==========================================================================
   청소년센터 키오스크 설정
   메뉴 6개 = services 배열 6칸. 메뉴를 더하거나 빼려면 이 배열만 고치면 됩니다.
   ========================================================================== */
(function (global) {
  'use strict';
  const pad2 = (n) => String(n).padStart(2, '0');
  const hhmm = (d) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const won = (n) => (n === 0 ? '무료' : n.toLocaleString('ko-KR') + '원');

  // 날짜·시간은 Windows 앱이 플랫폼 시각과 재접수 일정으로 계산한다.
  const ENROLL = { hours: '월–금 07:00–20:00 · 토 09:00–18:00' };
  function enrollCheck() {
    const info = global.KioskKit.platformInfo;
    const t = info?.retake;
    if (!t || !(performance.now() < info.expiresAt) || !t.visible) {
      return { visible: false, open: false, message: '재접수 일정을 확인할 수 없거나 기간이 지났어요. 안내데스크에 문의해 주세요.' };
    }
    const open = t.open === true;
    return { ...t, open, message: open ? '' : '접수 시간은 ' + ENROLL.hours + '예요.' };
  }

  const PAYMENTS = [
    { id: 'card', icon: 'card', title: '신용·체크카드', desc: '결제 안내가 나오면 카드를 넣어 주세요' },
    { id: 'local', icon: 'won', title: '지역화폐 카드', desc: '실물 카드로 결제해요 · 일시불' },
    { id: 'seoulPay', icon: 'qr', title: '서울Pay+', desc: '모바일 상품권 · 결제용 QR 또는 바코드' },
    { id: 'zeroPay', icon: 'qr', title: '제로페이', desc: '모바일 상품권 · 결제용 QR 또는 바코드' },
  ];
  const CHANNELS = [
    { id: 'kakao', icon: 'chat', title: '카카오 알림톡으로 받기', desc: '알림톡의 링크를 누르면 바로 저장돼요' },
    { id: 'sms', icon: 'mail', title: '문자 메시지로 받기', desc: '카카오톡을 쓰지 않는다면 문자로 받으세요' },
    { id: 'qr', icon: 'qr', title: 'QR 코드로 바로 받기', desc: '휴대폰 카메라로 화면의 QR을 찍어요' },
  ];
  const hours = (m) => [m >= 60 ? `${Math.floor(m / 60)}시간` : '', m % 60 ? `${m % 60}분` : ''].filter(Boolean).join(' ');
  const todayLabel = () => { const d = new Date(); return `${d.getMonth() + 1}.${d.getDate()}(${'일월화수목금토'[d.getDay()]})`; };
  /* 키오스크 관리자 화면에서 바꾼 설정 (KioskKit.settings) — 없으면 기본값 */
  const S = () => global.KioskKit.settings || {};

  /* 주차: 회원증으로 확인 → 등록 차량에 입차 기록이 있으면 바로 등록 (무료 시간은 관리자 화면 '주차 연동') */
  const PLATE_DESK = '차량 번호 변경은 1층 안내데스크에서 해 주세요.';
  const plateKey = (p) => String(p || '').replace(/\s/g, '');
  /* 주차관제 시스템이 입차 사진을 주면 함께 보여 줌 (관리자 화면 '주차 등록 > 입차 사진 보여 주기') */
  const showPhoto = () => (S().parking || {}).showImage !== false;

  const splitPayment = c => c.data.quote?.paymentPlan?.culture > 0 && c.data.quote.paymentPlan.regular > 0;
  const payments = (c) => {
    const {card} = S(), q = c.data.quote;
    if (!platformOn() || !platformWrite() || !['agent', 'niceVcat', 'niceDll'].includes(card.mode)) return [];
    return PAYMENTS.filter(p => q?.paymentMethods?.includes(p.id) && (p.id === 'card' ||
      (q.paymentPlan?.culture === 0 && card.mode !== 'agent' && (p.id === 'local' ? card.localCard : card[p.id]?.enabled))));
  };
  const mayInstall = c => c.data.payment?.id === 'card' && !splitPayment(c) && c.data.quote?.total >= 50000;
  const needsPayment = (c) => !!(c.data.payment && c.data.payment.id !== 'desk' && c.data.quote && c.data.quote.total > 0);
  /* 서울시 청소년시설 통합플랫폼(기존 짐어스 키오스크와 같은 DB) 연동 */
  const platformOn = () => (S().member || {}).mode === 'platform';
  const platformWrite = () => !!((S().member || {}).platform || {}).write;
  const platformMember = (c) => !!(c.member && c.member.source === 'platform');
  const MONTHS = [1, 3, 6, 12].map((m) => ({ id: m, title: `${m}개월` }));
  const INSTALLMENTS = [{ id: 0, title: '일시불' }].concat(Array.from({ length: 11 }, (_, i) => ({ id: i + 2, title: `${i + 2}개월` })));
  /* 환불 신청 유의사항 — 기존 키오스크 환불 화면의 규정 */
  const REFUND_RULES = [
    '결제 당일 취소는 1층 안내데스크에서만, 다음 날부터는 계좌 환불만 돼요.',
    '개강 전은 전액, 개강 후(개강 당일 포함)는 일자 기준 남은 기간만 돌려드려요. 생활체육은 수강료의 10%를 빼고, 평생학습은 기간의 1/2이 지나면 환불할 수 없어요.',
  ];
  const maskAccount = (v) => (v && v.length > 4 ? '•'.repeat(Math.min(v.length - 4, 8)) + v.slice(-4) : v || '');
  /** 환불 사유·은행 목록 (통합플랫폼 코드) — 한 번 받으면 다시 쓰기 */
  const refundCodes = (c) => (c.data._codes = c.data._codes || Promise.resolve(c.adapter.refundCodes()));

  /* 콤마 · 활동실 ------------------------------------------------------- */
  const USE_COMMA = { id: 'comma', icon: 'sofa', title: '콤마 이용', desc: '청소년자유공간 콤마에 들어가요. 오늘 방명록을 써요.' };
  const USE_ROOM = { id: 'room', icon: 'calendar', title: '활동실 대여', desc: '활동단 전용 · 오늘 쓸 활동실을 30분 단위로 최대 2시간 예약해요.' };
  /* 통합플랫폼 회원: 기존 키오스크 '자유공간이용'의 공간 (01 콤마 · 02 공간대여 · 03 청소년활동단) — 입장 기록만 남김 */
  const USE_RENTAL = { id: 'rental', space: '02', icon: 'users', title: '청소년 공간대여', desc: '링키·동행나루를 이용해요. 입장 기록을 남겨요.' };
  const USE_GROUPACT = { id: 'groupAct', space: '03', icon: 'users', title: '청소년활동단', desc: '활동단 활동으로 왔어요. 입장 기록을 남겨요.' };
  const spaceUse = (c) => !!(c.data.use && (c.data.use.id === 'rental' || c.data.use.id === 'groupAct'));
  const isGroupCard = (c) => !!(c.member && c.member.via === 'card' && c.member.cardType === 'group' && (c.member.groups || []).length);
  const groupOf = (c) => c.data.group || (c.member.groups || [])[0];
  const useIs = (c, id) => !!(c.data.use && c.data.use.id === id);
  const commaUse = (c) => useIs(c, 'comma');
  const guest = (c) => !!(c.member && c.member.guest);
  const viaPhone = (c) => !!(c.member && c.member.via === 'phone');
  const wroteToday = (c) => !!(c.member && c.member.guestbookToday);
  const asking = (c) => commaUse(c) && !wroteToday(c);          // 오늘 설문을 하는 경우 (하루 1인 1작성)
  const existing = (c) => commaUse(c) && viaPhone(c) && !guest(c) && !platformMember(c); // 휴대폰으로 온 기존 회원 → 간편비밀번호 · 내 정보
  const signup = (c) => commaUse(c) && guest(c);                   // 처음 온 번호 → 회원가입
  // 콤마 회원가입·간편비밀번호·모바일패스: 회원관리 API일 때만. 통합플랫폼에는 가입·간편비밀번호가 없어 방명록만
  const memberOn = () => S().member.mode === 'api';
  const hasEtc = (v) => (Array.isArray(v) ? v : v ? [v] : []).some((o) => o.id === '기타');
  const opts = (list) => list.map((t) => ({ id: t, title: t }));
  const GENDERS = opts(['남자', '여자']);
  /** 콤마 이용 나이 상한 (만 나이, 관리 웹에서 정함 · 기본 24) — 새로 가입하는 사람과 기존 회원 입장 모두 */
  const maxAge = () => { const n = Number((S().comma || {}).maxAge); return n >= 9 && n <= 29 ? n : 24; };
  // 9세 … 상한 + '상한+1세 이상' (고르면 가입할 수 없다고 안내)
  const ageOptions = () => { const m = maxAge(); return Array.from({ length: m - 8 }, (_, i) => ({ id: i + 9, title: `${String(i + 9).padStart(2, '0')}세` })).concat([{ id: m + 1, title: `${m + 1}세 이상` }]); };
  /** 있는 날짜인지 (오늘 이후는 X) */
  function realDate(v) {
    if (!/^\d{8}$/.test(v || '')) return false;
    const y = +v.slice(0, 4), m = +v.slice(4, 6), d = +v.slice(6, 8), dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d && y >= 1900 && dt <= new Date();
  }
  const validBirth = (v) => realDate(v) && +v.slice(0, 4) >= 1990;
  const ageFromBirth = (b) => { const n = new Date(), y = +b.slice(0, 4), m = +b.slice(4, 6), d = +b.slice(6, 8); return n.getFullYear() - y - (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d) ? 1 : 0); };
  const fmtPhone = (p) => (p && p.length === 11 ? `${p.slice(0, 3)}-${p.slice(3, 7)}-${p.slice(7)}` : p || '');
  const fmtBirth = (b) => (b && b.length === 8 ? `${b.slice(0, 4)}.${b.slice(4, 6)}.${b.slice(6)}` : b || '');
  const signupAge = (c) => (validBirth(c.data.birth) ? ageFromBirth(c.data.birth) : c.data.age ? c.data.age.id : 99);
  /** 만 N세 미만 신규 가입자면 보호자 연락처 (관리자 화면에서 켜고 끄고 나이 기준을 바꿈) */
  /** 기존 회원의 만 나이 — 생년월일이 있으면 그것으로, 없으면 회원 시스템이 준 나이, 둘 다 없으면 모름(null) */
  const memberAge = (c) => { const m = c.member || {}; if (realDate(m.birth)) return ageFromBirth(m.birth); const n = Number(m.age); return m.age != null && m.age !== '' && Number.isFinite(n) ? n : null; };
  /** 기존 회원(회원증·모바일패스·휴대폰)이 콤마 이용 나이를 넘었는지 (나이를 모르면 막지 않음) */
  const memberOverAge = (c) => { if (!c.member || guest(c) || isStaff(c)) return false; const a = memberAge(c); return a != null && a > maxAge(); };
  // 나이를 아직 안 골랐으면 넘지 않은 것으로 봄 (진행 표시가 모든 단계의 skipIf를 미리 계산함)
  const overAge = (c) => signup(c) && !!(c.data.age || validBirth(c.data.birth)) && signupAge(c) > maxAge();
  const needGuardian = (c) => { const g = S().guardian || {}; return signup(c) && g.enabled !== false && signupAge(c) < (Number(g.underAge) || 15); };
  const memberName = (c) => (signup(c) ? c.data.name : c.member.name);
  const memberMinutes = () => Number((S().parking || {}).memberMinutes) || 120;
  const feeText = () => (S().parking || {}).feeText || '무료 시간이 지나면 10분마다 500원이 붙어요.';

  /* 콤마 설문 — 관리자 화면에서 편집 (KioskKit.settings.comma.survey) */
  const DEFAULT_SURVEY = [
    { id: 'want', title: '콤마에서 시간을 보낼 때, 가장 하고 싶은 것은 무엇인가요?', type: 'multi', options: ['혼자쉬기', '친구랑 수다', '보드게임', '오락기기', '음악듣기', '공부/자기계발'], etc: true, optional: true },
    { id: 'wish', title: '콤마에 있었으면 하는 시설이나 물품은?', type: 'single', options: ['빈백/소파', '조용한 자리', '보드게임 더', '감성조명'], etc: true, optional: true },
    { id: 'day', title: '콤마DAY에서 뭐 하고 싶나요?', type: 'single', options: ['만들기', '힐링/쉬기', '게임/대회', '친구랑 활동'], etc: true, optional: true },
    { id: 'rental', title: '오늘 빌릴 보드게임이 있나요?', type: 'text', options: [], etc: false, optional: true },
  ];
  const survey = () => { const s = (S().comma || {}).survey; return Array.isArray(s) ? s : DEFAULT_SURVEY; };
  const qid = (q, i) => q.id || 'q' + (i + 1);
  const answer = (o, etc) => (!o ? null : o.id === '기타' ? `기타: ${etc || ''}`.trim() : o.id);
  function surveySteps() {
    const out = [];
    survey().forEach((q, i) => {
      const id = 'sv_' + qid(q, i), optional = q.optional !== false, label = `설문 ${i + 1}`;
      if (q.type === 'text') {
        out.push({ type: 'text', field: id, label, optional, maxLength: 30, skipIf: (c) => !asking(c), title: q.title, desc: optional ? '꼭 쓰지 않아도 돼요.' : '' });
        return;
      }
      const options = opts(q.options || []).concat(q.etc ? [{ id: '기타', title: '기타' }] : []);
      out.push({ type: 'choice', field: id, label, multiple: q.type === 'multi', optional, layout: 'chips', columns: 2, options, skipIf: (c) => !asking(c),
        title: q.title, desc: [q.type === 'multi' ? '여러 개 골라도 돼요.' : '', optional ? '꼭 고르지 않아도 돼요.' : ''].filter(Boolean).join(' ') });
      if (q.etc) out.push({ type: 'text', field: id + 'Etc', label, optional: true, hideProgress: true, maxLength: 20, title: `기타 — ${q.title}`, skipIf: (c) => !asking(c) || !hasEtc(c.data[id]) });
    });
    return out;
  }
  function surveyAnswers(c) {
    const out = {};
    survey().forEach((q, i) => {
      const k = qid(q, i), v = c.data['sv_' + k], etc = c.data['sv_' + k + 'Etc'];
      out[k] = q.type === 'text' ? v || '' : q.type === 'multi' ? (v || []).map((o) => answer(o, etc)) : answer(v, etc);
    });
    return out;
  }
  /** 방명록 한 줄 (CONTRACT.md 3장 POST /api/kiosk/guestbook) */
  const guestbookEntry = (c) => {
    const ans = surveyAnswers(c);
    return {
      key: c.member.key || c.member.phone, // 하루 1인 1작성 확인용 (서버로는 보내지 않음)
      name: memberName(c),
      gender: signup(c) ? c.data.gender.id : c.member.gender,
      age: signup(c) ? c.data.age.id : c.member.age,
      birth: signup(c) ? c.data.birth : c.member.birth,
      phone: c.member.phone || c.member.phoneMasked,
      guardianPhone: needGuardian(c) ? '010' + (c.data.guardian || '') : '',
      answers: ans, want: ans.want || [], wish: ans.wish || null, day: ans.day || null, rental: ans.rental || '',
      consent: true, memberId: c.data.newMemberId || c.member.id || null, via: c.member.via, cardType: c.member.cardType || null,
    };
  };
  const leftBadge = (p) => (p.left === 0 ? { text: '마감', tone: 'danger' } : { text: `${p.left}자리 남음`, tone: p.left <= 2 ? 'warn' : 'success' });
  const memberPurpose = () => ({ id: 'member', title: '회원', minutes: memberMinutes() });

  /* 직원 QR (관리자 화면 '직원 QR'에 등록) ------------------------------------
     주차: 차량 번호로 직접 등록 · 콤마·활동실: 정한 시간 동안 이용 막기 / 풀기 */
  const isStaff = (c) => !!(c.member && c.member.staff);
  const ACC = () => global.KioskKit.access;
  const STAFF_MINUTES = [60, 120, 180, 240, 480].map((m) => ({ id: m, title: hours(m) }));
  const COMMA_OPEN = '10:00', COMMA_CLOSE = '21:00';
  const commaBlock = () => (ACC() ? ACC().activeNow('comma') : null);
  const commaBlockNotice = () => { const b = commaBlock(); return b ? { tone: 'warn', text: `지금은 콤마를 이용할 수 없어요 · ${b.reason} · ${ACC().untilLabel(b)}` } : null; };
  const staffAct = (c, id) => isStaff(c) && !!c.data.staffAct && c.data.staffAct.id === id;
  const COMMA_T = { id: 'comma', icon: 'sofa', title: '콤마 전체', desc: '청소년자유공간 콤마 입장을 막아요' };
  const BLOCK_TIMES = [
    { id: 60, icon: 'clock', title: '지금부터 1시간' },
    { id: 120, icon: 'clock', title: '지금부터 2시간' },
    { id: 'today', icon: 'clock', title: '오늘 운영이 끝날 때까지' },
    { id: 'pick', icon: 'calendar', title: '시간 직접 고르기', desc: '오늘 시간표에서 시작·끝 시간을 골라요' },
    { id: 'open', icon: 'shield', title: '다시 풀 때까지', desc: '기한 없이 막아 둬요 (공사·사용중지 등)' },
  ];
  const atTime = (hm) => { const [x, y] = hm.split(':').map(Number); const d = new Date(); d.setHours(x, y, 0, 0); return d; };
  const blockCloseOf = async (c) => (c.data.blockTarget.id === 'comma' ? COMMA_CLOSE : (await c.adapter.roomSlots(c.data.blockTarget.id)).close);
  const blockDraft = (c) => ({ target: c.data.blockTarget.id === 'comma' ? 'comma' : 'room', roomId: c.data.blockTarget.id === 'comma' ? '' : c.data.blockTarget.id,
    roomName: c.data.blockTarget.id === 'comma' ? '' : c.data.blockTarget.title, from: ACC().localIso(c.data.range.from), to: c.data.range.to ? ACC().localIso(c.data.range.to) : '',
    reason: c.data.blockReason.id, by: c.member.name });

  /* 콤마 · 활동실 단계 — 설문이 바뀌면 다시 만듦 */
  const PASS_YES = { id: 'yes', icon: 'qr', title: '네, 받을게요' };
  const PASS_NO = { id: 'no', icon: 'close', title: '다음에 받을게요', desc: '1층 안내데스크에서도 받을 수 있어요.' };
  const viaLabel = (c) => (c.member.via === 'phone' ? '휴대폰 번호' : isGroupCard(c) ? '활동단 회원증' : '콤마 모바일패스');
  function buildCommaSteps() {
    const signupStep = (s) => Object.assign({ skipIf: (c) => !signup(c) }, s);
    return [
      {
        type: 'identify', layout: 'combined', allowUnknown: true, confirmPhone: true, staff: true, label: '확인',
        title: () => S().memberCard.mode === 'reader' ? '어떻게 확인할까요?' : '휴대폰 번호를 눌러 주세요',
        tagText: '회원증을 아래 리더기에 대 주세요',
        tagHint: '활동단 회원증 · 콤마 모바일패스 모두 돼요',
        notice: () => commaBlockNotice(),
        // 활동단 회원증이 아니면 '콤마 이용'만 → 고르는 화면 없이 바로 (직원 QR은 이용 막기·풀기)
        menu: 'MEMBER_FREESPACE',
        onNext: (c) => { c.data.use = isGroupCard(c) || isStaff(c) || platformMember(c) ? null : USE_COMMA; c.data.group = null; c.data.staffAct = null; },
      },
      {
        type: 'choice', field: 'group', label: '소속', skipIf: (c) => !isGroupCard(c) || c.member.groups.length < 2,
        title: (c) => `${c.member.name}님, 어느 활동단으로 왔나요?`,
        desc: '여러 활동단에 소속되어 있어요. 오늘 활동할 곳을 골라 주세요.',
        options: (c) => c.member.groups,
        view: (g) => ({ icon: 'users', title: g.name, desc: g.desc || '' }),
      },
      {
        type: 'choice', field: 'use', label: '이용', skipIf: (c) => !isGroupCard(c) && !platformMember(c),
        title: (c) => `${c.member.masked || c.member.name}님, 무엇을 할까요?`,
        desc: (c) => (isGroupCard(c) ? `${groupOf(c).name} 회원증으로 확인했어요.` : '이용할 공간을 골라 주세요.'),
        options: (c) => (isGroupCard(c) ? [USE_ROOM, USE_COMMA] : platformWrite() ? [USE_COMMA, USE_RENTAL, USE_GROUPACT] : [USE_COMMA]),
        view: (o, c) => { if (o.id === 'comma' && memberOverAge(c)) return { icon: o.icon, title: o.title, desc: `콤마는 만 ${maxAge()}세까지 이용할 수 있어요`, badge: { text: `만 ${maxAge()}세 초과`, tone: 'warn' }, disabled: true };
          const b = o.id === 'comma' && commaBlock(); return b ? { icon: o.icon, title: o.title, desc: `지금은 이용할 수 없어요 · ${ACC().untilLabel(b)}`, badge: { text: b.reason, tone: 'warn' }, disabled: true } : { icon: o.icon, title: o.title, desc: o.desc }; },
      },
      {
        // 콤마 이용 제한 중 (직원 QR · 관리자 화면에서 막아 둠)
        type: 'result', tone: 'info', skipIf: (c) => !commaUse(c) || !commaBlock(),
        title: '지금은 콤마를 이용할 수 없어요',
        message: () => { const b = commaBlock(); return `${b.reason} · ${ACC().untilLabel(b)} 이용할 수 없어요. 궁금한 점은 1층 안내데스크에 문의해 주세요.`; },
      },

      /* ---- 직원 QR: 이용 막기 · 풀기 ------------------------------------- */
      {
        type: 'choice', field: 'staffAct', label: '직원', skipIf: (c) => !isStaff(c),
        title: (c) => `${c.member.name}님, 무엇을 할까요?`,
        desc: '콤마나 활동실을 정한 시간 동안 막거나, 막아 둔 것을 풀 수 있어요.',
        options: () => { const n = ACC().blocks().length; return [
          { id: 'block', icon: 'shield', title: '이용 막기', desc: '공사·대관·사용중지 등으로 콤마나 활동실을 막아요' },
          { id: 'unblock', icon: 'refresh', title: '막아 둔 것 풀기', desc: n ? `지금 막아 둔 것 ${n}건` : '막아 둔 것이 없어요', disabled: !n }]; },
        view: (o) => ({ icon: o.icon, title: o.title, desc: o.desc, disabled: o.disabled }),
      },
      {
        type: 'choice', field: 'blockTarget', label: '대상', skipIf: (c) => !staffAct(c, 'block'),
        title: '어디를 막을까요?',
        options: (c) => c.adapter.listRooms().then((rs) => [COMMA_T].concat(rs.map((r) => ({ id: r.id, icon: r.icon, title: r.name, desc: `${r.floor} · 활동실`, blockedNow: r.blockedNow })))),
        view: (o) => ({ icon: o.icon, title: o.title, desc: o.desc, badge: o.blockedNow ? { text: o.blockedNow.reason, tone: 'warn' } : o.id === 'comma' && commaBlock() ? { text: commaBlock().reason, tone: 'warn' } : null }),
      },
      {
        type: 'choice', field: 'blockTime', label: '시간', skipIf: (c) => !staffAct(c, 'block'),
        title: (c) => `${c.data.blockTarget.title}, 언제까지 막을까요?`,
        options: BLOCK_TIMES, view: (o) => ({ icon: o.icon, title: o.title, desc: o.desc }),
        onNext: async (c) => {
          const id = c.data.blockTime.id, now = new Date(); now.setSeconds(0, 0);
          if (id === 'pick') return;
          const to = id === 'open' ? null : id === 'today' ? atTime(await blockCloseOf(c)) : new Date(now.getTime() + id * 60000);
          if (to && to <= now) throw new Error('오늘 운영 시간이 끝났어요. 다른 시간을 골라 주세요.');
          c.data.range = { from: now, to };
        },
      },
      {
        type: 'slots', field: 'blockSlot', label: '시간', unitMinutes: 30, maxSlots: 24, skipIf: (c) => !staffAct(c, 'block') || !c.data.blockTime || c.data.blockTime.id !== 'pick',
        title: (c) => `${c.data.blockTarget.title}, 막을 시간을 골라 주세요`,
        desc: '시작 시간을 누르고 옆 칸을 이어서 누르면 늘어나요.',
        freeText: '막을 수 있음', offText: '예약됨·막힘·지난 시간', maxMessage: '한 번에 12시간까지 고를 수 있어요.',
        source: (c) => (c.data.blockTarget.id === 'comma'
          ? { dateLabel: `오늘 ${todayLabel()}`, open: COMMA_OPEN, close: COMMA_CLOSE, booked: [], blocked: ACC().slotMap('comma', '', COMMA_OPEN, COMMA_CLOSE) }
          : c.adapter.roomSlots(c.data.blockTarget.id)),
        onNext: (c) => { c.data.range = { from: atTime(c.data.blockSlot.start), to: atTime(c.data.blockSlot.end) }; },
      },
      {
        type: 'choice', field: 'blockReason', label: '사유', layout: 'chips', columns: 2, skipIf: (c) => !staffAct(c, 'block'),
        title: '어떤 사유로 막을까요?', desc: '사유는 관리자 화면 \'이용 제한\'에서 더하거나 고칠 수 있어요.',
        options: () => ACC().reasons().map((r) => ({ id: r, title: r })),
      },
      {
        type: 'review', label: '확인', skipIf: (c) => !staffAct(c, 'block'),
        title: '이렇게 막을까요?',
        rows: (c) => { const d = blockDraft(c); return [['대상', c.data.blockTarget.title], ['시간', ACC().rangeLabel(d)], ['사유', d.reason], ['등록한 직원', d.by]]; },
        notice: (c) => (c.data.blockTarget.id === 'comma' ? '막아 둔 동안 키오스크에서 콤마 입장을 받지 않아요. 활동단 회원증의 활동실 대여는 그대로 돼요.'
          : '막아 둔 시간에는 이 활동실을 예약할 수 없어요. 이미 예약된 시간은 그대로 남으니 필요하면 예약 시스템에서 따로 취소해 주세요.'),
        nextLabel: '막기', busyLabel: '저장하는 중',
        onNext: async (c) => { await ACC().add(blockDraft(c)); },
      },
      {
        type: 'choice', field: 'unblockPick', label: '풀기', multiple: true, skipIf: (c) => !staffAct(c, 'unblock'),
        title: '풀 것을 골라 주세요', desc: '여러 개를 함께 골라도 돼요.',
        options: () => ACC().blocks(),
        empty: '막아 둔 것이 없어요.',
        view: (b) => ({ icon: b.target === 'comma' ? 'sofa' : 'calendar', title: ACC().targetLabel(b), desc: `${b.reason} · ${ACC().rangeLabel(b)}`, meta: [b.by ? `등록 ${b.by}` : ''] }),
        nextLabel: '풀기', busyLabel: '저장하는 중',
        onNext: async (c) => { const ids = (c.data.unblockPick || []).map((b) => b.id); await ACC().remove(ids); c.data.unblocked = ids.length; },
      },

      /* ---- 활동실 대여 (활동단 전용 · 당일만 · 30분 단위로 최대 2시간) ---- */
      {
        type: 'choice', field: 'room', label: '활동실', layout: 'grid', skipIf: (c) => !useIs(c, 'room'),
        title: (c) => `${groupOf(c).name}, 어느 활동실을 쓸까요?`,
        notice: { title: '당일 예약만 할 수 있어요', text: '오늘 쓸 시간만 예약할 수 있어요. 30분 단위로 최대 2시간까지 이어서 예약해요.' },
        options: (c) => c.adapter.listRooms(),
        view: (r) => ({ icon: r.icon, title: r.name, desc: `${r.floor} · 최대 ${r.capacity}명`, meta: [r.equipment],
          badge: r.blockedNow ? { text: `${r.blockedNow.reason} · ${r.blockedNow.until}`, tone: 'warn' }
            : r.freeSlots ? { text: `오늘 ${r.freeLabel} 비어 있음`, tone: 'success' } : { text: '오늘 마감', tone: 'danger' }, disabled: !r.freeSlots }),
      },
      {
        type: 'slots', field: 'slot', label: '시간', unitMinutes: 30, maxSlots: 4, skipIf: (c) => !useIs(c, 'room'),
        title: (c) => `${c.data.room.name}, 몇 시에 쓸까요?`,
        desc: '시작 시간을 누르고 옆 칸을 이어서 누르면 최대 2시간까지 늘어나요.',
        source: (c) => c.adapter.roomSlots(c.data.room.id),
      },
      {
        type: 'review', label: '확인', title: '예약 내용을 확인해 주세요', skipIf: (c) => !useIs(c, 'room'),
        rows: (c) => [['활동단', groupOf(c).name], ['예약한 사람', c.member.name], ['활동실', `${c.data.room.floor} ${c.data.room.name}`],
          ['날짜', `오늘 ${todayLabel()}`], ['시간', `${c.data.slot.start} – ${c.data.slot.end} (${hours(c.data.slot.minutes)})`, { total: true }]],
        notice: { title: '예약 안내', items: ['당일 예약만 할 수 있어요.', '30분 단위로 최대 2시간까지 이어서 예약할 수 있어요.', '예약을 바꾸거나 취소하려면 1층 안내데스크에 말씀해 주세요.'] },
        nextLabel: '예약하기', busyLabel: '예약하는 중',
        onNext: async (c, a) => { c.data.booking = await a.reserveRoom({ member: c.member, group: groupOf(c), room: c.data.room, slot: c.data.slot }); },
      },

      /* ---- 통합플랫폼 회원: 공간대여 · 청소년활동단 입장 기록 (기존 키오스크 '자유공간이용') ---- */
      {
        type: 'review', label: '동의', skipIf: (c) => !spaceUse(c),
        title: '이용 안내 및 개인정보 수집·이용 동의',
        rows: (c) => [['이용 공간', c.data.use.title], ['이름', c.member.masked || c.member.name], ['날짜', `오늘 ${todayLabel()}`],
          ['수집 항목', '이름, 전화번호, 이용 공간, 이용 일시'], ['수집 목적', '청소년 자유공간 이용 출석 확인 및 안전 관리'], ['보유 기간', '수집일로부터 1년']],
        notice: { tone: 'warn', text: '동의를 거부할 권리가 있으며, 동의하지 않으면 시설 이용이 제한될 수 있어요.' },
        agree: '위 개인정보 수집·이용에 동의해요', nextLabel: '동의하고 입장하기', busyLabel: '입장 기록을 남기는 중',
        onNext: async (c, a) => { c.data.spaceEntry = await a.commaEnter({ member: c.member, space: c.data.use.space }); },
      },

      /* ---- 이미 가입한 휴대폰 번호: 간편비밀번호 → 내 정보 ---------------- */
      {
        type: 'pin', mode: 'verify', label: '간편비밀번호', skipIf: (c) => !existing(c),
        title: '간편비밀번호 6자리를 눌러 주세요',
        desc: (c) => `${fmtPhone(c.member.phoneInput || c.member.phone)} 번호로 가입되어 있어요.`,
        check: (c, a, pin) => a.verifyMemberPin({ member: c.member, pin }),
      },
      {
        // 기존 회원이 콤마 이용 나이를 넘음 — 휴대폰은 간편비밀번호를 확인한 뒤, 회원증·모바일패스는 대자마자
        type: 'result', tone: 'info', skipIf: (c) => !commaUse(c) || !memberOverAge(c),
        title: () => `콤마는 만 ${maxAge()}세까지 이용할 수 있어요`,
        message: () => `만 ${maxAge()}세가 넘으면 콤마에 입장할 수 없어요. 궁금한 점은 1층 안내데스크에 문의해 주세요.`,
      },
      {
        type: 'review', label: '내 정보', skipIf: (c) => !existing(c) || wroteToday(c),  // 통합플랫폼 회원은 existing 이 아님
        title: '내 정보를 확인해 주세요',
        desc: '가입할 때 적은 정보예요. 바뀐 내용은 1층 안내데스크에 말해 주세요.',
        // 보호자 연락처는 이 화면에 보여 주지 않음
        rows: (c) => [['이름', c.member.name], ['성별', c.member.gender], ['나이', c.member.age != null ? `만 ${c.member.age}세` : '-'],
          ['생년월일', fmtBirth(c.member.birth)], ['연락처', fmtPhone(c.member.phone || c.member.phoneInput)]],
      },

      /* ---- 처음 온 휴대폰 번호: 회원가입 ---------------------------------- */
      signupStep({ type: 'text', field: 'name', label: '이름', maxLength: 10, title: '처음 왔군요! 이름을 써 주세요', desc: () => (memberOn() ? '콤마 회원으로 가입해요. 다음부터는 휴대폰 번호와 간편비밀번호로 바로 들어와요.' : '콤마 방명록이에요. 하루에 한 번만 써요.') }),
      signupStep({ type: 'choice', field: 'gender', label: '성별', layout: 'chips', columns: 2, title: '성별을 골라 주세요', options: GENDERS }),
      signupStep({ type: 'choice', field: 'age', label: '나이', layout: 'chips', columns: 4, title: '만 나이를 골라 주세요', desc: () => `콤마 회원가입은 만 9–${maxAge()}세 청소년만 할 수 있어요.`, options: () => ageOptions() }),
      {
        // 만 나이 상한을 넘으면 가입하지 않음 (나이 고르기에서 '○○세 이상'을 고른 경우)
        type: 'result', tone: 'info', skipIf: (c) => !overAge(c),
        title: () => `만 ${maxAge()}세까지 ${memberOn() ? '가입할' : '이용할'} 수 있어요`,
        message: () => `콤마 ${memberOn() ? '회원가입은' : '방명록은'} 만 9–${maxAge()}세 청소년만 할 수 있어요. 궁금한 점은 1층 안내데스크에 문의해 주세요.`,
      },
      signupStep({
        type: 'keypad', field: 'birth', length: 8, format: 'date', label: '생년월일',
        title: '생년월일 8자리를 눌러 주세요', desc: '예) 2011년 3월 18일 → 20110318',
        // 생년월일로 계산한 만 나이가 상한을 넘으면 다음으로 가지 않음 (잘못 누른 경우 고칠 수 있게 이 화면에서 알려 줌)
        validate: (v) => (!realDate(v) ? '생년월일을 다시 확인해 주세요. 예) 20110318'
          : ageFromBirth(v) > maxAge() ? `만 ${maxAge()}세가 넘으면 콤마 회원으로 가입할 수 없어요. 생년월일을 다시 확인해 주세요.` : null),
      }),
      {
        type: 'keypad', field: 'guardian', length: 8, format: 'phone', label: '보호자', skipIf: (c) => !needGuardian(c),
        title: '보호자(부모님) 휴대폰 번호를 눌러 주세요',
        desc: () => `만 ${Number((S().guardian || {}).underAge) || 15}세 미만은 보호자 연락처가 필요해요.`,
        validate: (v, c) => ('010' + v === c.member.phone ? '본인 번호가 아닌 보호자 번호를 눌러 주세요.' : null),
      },
      signupStep({
        type: 'review', label: '가입 정보', title: '가입 정보를 확인해 주세요', desc: '틀린 곳이 있으면 이전을 눌러 고쳐 주세요.',
        rows: (c) => [['이름', c.data.name], ['성별', c.data.gender.id], ['나이', `${c.data.age.id}세`], ['생년월일', fmtBirth(c.data.birth)], ['연락처', fmtPhone(c.member.phone)]],
      }),
      signupStep({
        type: 'review', label: '동의',
        // 동의서 원문 (콤마 동의서 이미지 그대로)
        title: '청소년자유공간 콤마 입장을 위한 개인정보 수집·이용동의서',
        desc: '청소년자유공간 입장을 위하여 아래와 같이 개인정보를 수집·이용합니다. 내용을 자세히 읽으신 후 동의 여부를 결정하여 주세요.',
        rows: () => [['항목', '이름, 성별, 나이, 생년월일, 연락처'],
          ['수집목적', '청소년자유공간 출입 청소년 관리, 안전관리, 청소년센터 내 운영되는 프로그램 홍보 등'],
          ['보유기간', '1년']],
        notice: { tone: 'warn', text: '※ 위의 개인정보 수집·이용에 대한 동의를 거부할 권리가 있습니다. 그러나 동의를 거부할 경우 청소년 자유공간 입장 제한을 받을 수 있습니다.' },
        agree: '위 내용을 읽었고 개인정보 수집·이용에 동의해요',
        nextLabel: (c) => (memberOn() ? '가입하기' : '다음'), busyLabel: '가입하는 중',
        onNext: async (c, a) => {
          if (overAge(c)) throw new Error(`만 ${maxAge()}세가 넘으면 콤마 회원으로 가입할 수 없어요.`);
          if (!memberOn() || c.data.newMemberId) return; // 회원 연동을 끈 경우 방명록만 남김
          const r = await a.registerMember({ name: c.data.name, gender: c.data.gender.id, age: c.data.age.id, birth: c.data.birth, phone: c.member.phone,
            guardianPhone: needGuardian(c) ? '010' + c.data.guardian : '', consent: true });
          c.data.newMemberId = r.id;
        },
      }),
      {
        type: 'choice', field: 'pass', label: '모바일패스', skipIf: (c) => !signup(c) || !memberOn(),
        title: '가입을 마쳤어요! 콤마 모바일패스도 받을까요?',
        desc: '모바일패스를 받으면 다음부터 휴대폰 화면을 리더기에 대기만 하면 돼요.',
        options: (c) => [Object.assign({}, PASS_YES, { desc: `${fmtPhone(c.member.phone)}(으)로 문자를 보내 드려요.` }), PASS_NO],
        view: (o) => ({ icon: o.icon, title: o.title, desc: o.desc }),
        busyLabel: '모바일패스를 보내는 중',
        onNext: async (c, a) => {
          if (c.data.pass.id !== 'yes' || c.data.passSent) return;
          c.data.passSent = await a.sendMobilePass({ memberId: c.data.newMemberId, phone: c.member.phone });
        },
      },
      {
        type: 'pin', mode: 'set', field: 'newPin', label: '간편비밀번호', skipIf: (c) => !signup(c) || !memberOn() || c.data.pinSet,
        title: '마지막으로 간편비밀번호 6자리를 만들어 주세요',
        desc: '다음부터 휴대폰 번호와 이 번호로 확인해요.',
        nextLabel: '만들기', busyLabel: '간편비밀번호를 저장하는 중',
        onNext: async (c, a) => {
          await a.setMemberPin({ memberId: c.data.newMemberId, pin: c.data.newPin });
          delete c.data.newPin; // 화면 기록에 남기지 않음
          c.data.pinSet = true;
        },
      },

      /* ---- 콤마 설문 (관리자 화면에서 편집) ---- */
      ...surveySteps(),

      {
        type: 'review', label: '입장', skipIf: (c) => !commaUse(c),
        title: '콤마에 입장할까요?',
        desc: (c) => (wroteToday(c) ? '오늘 작성한 방명록을 확인했어요.' : '방명록을 남기고 입장해요.'),
        rows: (c) => [['이름', memberName(c)], ['확인 방법', viaLabel(c)], ['날짜', `오늘 ${todayLabel()}`], ['운영 시간', '화–일 10:00–21:00']],
        nextLabel: '입장하기', busyLabel: (c) => (wroteToday(c) ? '입장 정보를 확인하는 중' : '방명록을 남기는 중'),
        onNext: async (c, a) => {
          if (!wroteToday(c) && !c.data.entry) {
            // A lost native acknowledgement must reuse the same application on retry.
            if (!c.data.commaSubmission) c.data.commaSubmission = {
              localId: 'CM-' + crypto.randomUUID(), createdAt: new Date().toISOString()
            };
            c.data.entry = await a.commaGuestbook({ ...guestbookEntry(c), ...c.data.commaSubmission });
          }
          if (platformMember(c) && platformWrite()) c.data.spaceEntry = await Promise.resolve(a.commaEnter({ member: c.member, space: '01' })).catch((e) => { console.warn('[콤마] 통합플랫폼 입장 기록 실패', e); return null; });
        },
      },

      /* ---- 완료 ---- */
      {
        type: 'result', skipIf: (c) => !staffAct(c, 'block'),
        title: (c) => `${c.data.blockTarget.title} 이용을 막았어요`,
        message: (c) => `${ACC().rangeLabel(blockDraft(c))} · ${c.data.blockReason.id}. 풀 때는 직원 QR을 다시 대거나 관리자 화면 '이용 제한'에서 지워 주세요.`,
      },
      {
        type: 'result', skipIf: (c) => !staffAct(c, 'unblock'),
        title: (c) => `${c.data.unblocked}건을 풀었어요`, message: '이제 다시 이용할 수 있어요.',
      },
      {
        type: 'result', skipIf: (c) => !spaceUse(c),
        title: (c) => `${c.member.masked || c.member.name}님, 입장이 완료되었어요`,
        message: (c) => `${c.data.use.title} 이용 기록을 남겼어요.`,
        rows: (c) => [['이용 공간', c.data.use.title], ['입장 번호', (c.data.spaceEntry && c.data.spaceEntry.enterNo) || '-'], ['입장 시각', hhmm(new Date())]],
      },
      {
        type: 'result', title: '활동실을 예약했어요', skipIf: (c) => !useIs(c, 'room'),
        message: (c) => `${c.data.room.floor} ${c.data.room.name} · 오늘 ${c.data.slot.start}부터 쓸 수 있어요.`,
        rows: (c) => [['예약번호', c.data.booking.reservationNo], ['활동단', groupOf(c).name], ['활동실', c.data.room.name], ['시간', `${c.data.slot.start} – ${c.data.slot.end} (${hours(c.data.slot.minutes)})`]],
      },
      {
        type: 'result', skipIf: (c) => !commaUse(c),
        title: (c) => (platformMember(c) && platformWrite() && !c.data.spaceEntry ? '입장 기록 확인이 필요해요' : wroteToday(c) ? '오늘 작성한 방명록을 확인했어요' : signup(c) && memberOn() ? '가입하고 콤마에 들어왔어요' : '콤마에 들어왔어요'),
        message: (c) => (platformMember(c) && platformWrite() && !c.data.spaceEntry ? '플랫폼 입장 기록을 확인하지 못했어요. 직원에게 문의해 주세요.' : wroteToday(c) ? '같은 날에는 방명록을 다시 작성할 필요가 없어요.'
          : c.data.passSent ? `모바일패스를 ${c.data.passSent.sentTo}(으)로 보냈어요. 다음부터는 휴대폰 화면을 리더기에 대 주세요.`
            : signup(c) && memberOn() ? '다음부터는 휴대폰 번호와 간편비밀번호로 들어와요. 편하게 쉬다 가요.' : '방명록을 남겼어요. 편하게 쉬다 가요.'),
        rows: (c) => [...(c.data.entry ? [['방명록 작성 시각', c.data.entry.at]] : []), ['운영 시간', '화–일 10:00–21:00']],
      },
    ];
  }
  let commaCache = { key: null, steps: null };
  function commaSteps() {
    const key = JSON.stringify(survey());
    if (commaCache.key !== key) commaCache = { key, steps: buildCommaSteps() };
    return commaCache.steps;
  }

  global.YOUTH_CENTER = {
    brand: { name: '시립마포청소년센터', logoSrc: 'assets/mapo-logo.png', place: '1층 로비' },
    theme: { primary: '#2F55E4' },
    home: {
      title: '무엇을 도와드릴까요?',
      subtitle: '원하는 메뉴를 눌러 주세요.',
    },
    idleSeconds: 90,
    resultSeconds: 15,
    adLabel: '센터 소식',
    adTag: false, // 배너 위에 '센터 소식' 표시를 얹지 않음

    /* 상단 광고: 센터 배너 원본 (1080 × 490). image · video · poster · html 지원.
       action 을 주면 배너를 눌렀을 때 해당 메뉴로 이동 */
    ads: [
      { type: 'image', src: 'assets/ad-enroll.jpg', alt: '온라인·오프라인 접수 운영. 재접수 매월 20일–25일, 신규접수 매월 26일–익월 7일, 접수 가능 시간 월–금 07–20시, 토 09–18시', action: 'retake', duration: 8 },
      { type: 'image', src: 'assets/ad-iaa.jpg', alt: '국제청소년성취포상제는 포기하지 않는 청소년의 도전을 응원합니다 (한국청소년활동진흥원)', duration: 8 },
      { type: 'image', src: 'assets/ad-seobuk.jpg', alt: '서북권 청소년종합지원센터 — 서울 서북권 청소년 통합성장·회복 지원 플랫폼', duration: 8 },
    ],
    services: [
      /* 1. 재수강 (기존 키오스크 '재등록(강좌)'과 같은 순서) ----------------------
         회원 확인(회원카드·휴대폰·회원번호) → 강좌 고르기(여러 개) → 개월 수 → 결제 방법 → 할부(5만 원 이상 카드)
         재접수 기간은 통합플랫폼의 repayment_term에서 확인 */
      {
        id: 'retake', label: '재수강 신청', sub: 'Re-enroll', icon: 'retake', color: 'var(--kk-hue-2)', title: '프로그램 재수강',
        checkOpen: enrollCheck,
        badge: () => enrollCheck().open ? '재접수 중' : '접수 시간 안내',
        steps: [
          {
            type: 'identify', methods: ['card', 'phone', 'memberNo'], menu: 'MEMBER_REG', label: '회원 확인', title: '회원 확인을 해 주세요', desc: '이번 달에 듣고 있는 프로그램을 불러올게요.',
            onNext: (c) => { const s = enrollCheck(); c.data.window = s; if (!s.open) throw new Error(s.message); },
          },
          {
            type: 'choice', id: 'program', field: 'programs', multiple: true, preselectSingle: true, label: '강좌',
            title: (c) => `${c.member.name}님, 이어서 들을 강좌를 골라 주세요`,
            desc: '여러 강좌를 함께 골라도 돼요. 지금 듣는 반에 자리를 먼저 맡아 둘 수 있어요.',
            options: (c) => c.adapter.listRetakeable(c.member.id),
            empty: '이어서 들을 수 있는 강좌가 없어요. 1층 안내데스크에 문의해 주세요.',
            view: (p) => ({ eyebrow: p.prev ? `${p.prev} → ${p.next}` : [p.event, p.period].filter(Boolean).join(' · '), title: p.name,
              meta: [p.when, p.discount ? `할인 ${p.discount}` : p.note], value: won(p.fee), badge: p.left != null ? leftBadge(p) : null, disabled: p.left === 0 }),
          },
          {
            type: 'choice', field: 'months', label: '개월 수', layout: 'chips', columns: 4,
            title: '몇 개월 등록할까요?', desc: (c) => ((c.data.programs || []).length > 1 ? '고른 강좌 모두 같은 개월 수로 등록해요.' : '개월 수에 따라 수강료가 다시 계산돼요.'),
            options: MONTHS, busyLabel: '수강료를 계산하는 중',
            onNext: async (c, a) => { c.data.quote = await a.quoteRetake({ member: c.member, programs: c.data.programs, months: c.data.months.id }); if (c.data.quote.total === 0) throw new Error('전액 감면 강좌는 1층 안내데스크에서 신청해 주세요.'); },
          },
          {
            type: 'choice', id: 'payment', field: 'payment', label: '결제 방법', title: '결제 방법을 골라 주세요',
            desc: c => '결제 금액 ' + won(c.data.quote.total) + (c.data.quote.paymentPlan?.culture > 0 ? ' · 문화비가 포함되어 카드로만 결제할 수 있어요.' : ''),
            skipIf: (c) => !c.data.quote || c.data.quote.total === 0,
            options: payments, view: (p) => ({ icon: p.icon, title: p.title, desc: p.desc }),
            empty: '지금은 키오스크에서 결제할 수 없어요. 1층 안내데스크로 와 주세요.',
          },
          {
            // 할부: 5만 원 이상 카드 결제 (기존 키오스크: 일시불·2–12개월)
            type: 'choice', field: 'installment', label: '할부', layout: 'chips', columns: 4,
            skipIf: (c) => !mayInstall(c),
            title: '할부 개월을 골라 주세요', desc: '체크카드·지역화폐는 일시불만 돼요.',
            options: INSTALLMENTS,
          },
          {
            type: 'review', label: '확인', title: '신청 내용을 확인해 주세요',
            rows: (c) => {
              const q = c.data.quote;
              return [['이름', c.member.name],
                ...q.items.map((x) => [x.name, `${x.months}개월 · ${won(x.amount)}`]),
                q.items.some((x) => x.discount || x.addDiscount) ? ['할인', won(q.items.reduce((s, x) => s + (x.discount || 0) + (x.addDiscount || 0), 0))] : null,
                c.data.payment ? ['결제 방법', c.data.payment.title + (mayInstall(c) && c.data.installment && c.data.installment.id > 1 ? ` · ${c.data.installment.title}` : '')] : null,
                splitPayment(c) ? ['일반 결제', won(q.paymentPlan.regular)] : null,
                q.paymentPlan?.culture > 0 ? ['문화비 결제', won(q.paymentPlan.culture)] : null,
                q.paymentPlan?.vat > 0 ? ['포함된 부가세', won(q.paymentPlan.vat)] : null,
                ['수강료', won(q.total), { total: true }]];
            },
            notice: (c) => ['seoulPay','zeroPay'].includes(c.data.payment?.id)
              ? { title: c.data.payment.title + ' 결제 화면을 준비해 주세요', items: ['상품권 앱에서 결제용 QR 또는 바코드를 여세요.', '아래 버튼을 누른 뒤 결제 단말기의 스캐너에 보여 주세요.'] }
              : splitPayment(c) ? { title: '카드 승인이 두 번 진행돼요', items: ['일반 금액과 문화비를 각각 일시불로 결제합니다. 두 번째 승인까지 단말기 안내를 따라 주세요.', '두 번째 결제가 거절되면 첫 번째 승인 취소를 요청합니다. 결과가 불확실하면 직원이 확인합니다.'] } : ({ title: '접수 안내', items: [enrollCheck().visible ? '통합플랫폼 재접수 매월 ' + enrollCheck().startDay + '일–' + enrollCheck().endDay + '일' : '접수 일정을 다시 확인해 주세요.', `접수 가능 시간 ${ENROLL.hours}`, '공휴일 일정에 따라 신청일이 바뀔 수 있어요.', '할인(감면)은 등록된 회원 정보로 적용돼요. 새로 받을 할인은 1층 안내데스크에서 확인해 주세요.'] }),
            nextLabel: (c) => (needsPayment(c) ? splitPayment(c) ? '두 건 결제하고 신청' : '결제하고 신청' : '신청하기'),
            busyLabel: (c) => ['seoulPay','zeroPay'].includes(c.data.payment?.id) ? '상품권 결제 단말기에 연결하고 있어요' : (needsPayment(c) ? '단말기에 카드를 꽂아 주세요' : '신청하는 중'),
            onNext: async (c, a) => {
              const status = enrollCheck(); if (!status.open) throw new Error(status.message);
              c.data.receipt = await a.reEnroll({ member: c.member, programs: c.data.programs, months: c.data.months.id, quote: c.data.quote,
                payment: c.data.payment, installment: mayInstall(c) && c.data.installment ? c.data.installment.id : 0 });
            },
          },
          {
            type: 'result', tone: 'info', title: (c) => c.data.receipt.reversed ? '첫 번째 승인을 취소했어요' : c.data.receipt.saved ? '재수강 신청을 마쳤어요' : '안내데스크에서 확인해 주세요',
            message: (c) => (c.data.receipt.reconcile ? '승인은 완료됐지만 플랫폼 전표를 확인하지 못했어요. 다시 결제하지 말고 직원에게 접수번호를 알려 주세요.' : c.data.receipt.reversed ? '두 번째 결제가 거절되어 신청이 완료되지 않았습니다.' : c.data.receipt.partial ? '일부 승인이 남아 있을 수 있어요. 다시 결제하지 말고 직원에게 접수번호를 알려 주세요.' : c.data.receipt.paymentUnknown ? '승인 여부를 확인할 수 없어요. 재결제하지 말고 직원에게 접수번호를 알려 주세요.' : !c.data.receipt.saved ? '등록 결과를 확인하지 못했어요. 다시 결제하지 마시고 직원에게 접수번호를 알려 주세요.' : c.data.receipt.printerStatus === 'paperEmpty' ? '등록이 완료됐어요. 용지가 없어 영수증은 안내데스크에서 받으세요. 다시 결제하지 마세요.' : c.data.receipt.printed ? '영수증을 챙겨 주세요.' : '영수증이 필요하시면 안내데스크에 문의해 주세요.'),
            rows: (c) => [['접수번호', c.data.receipt.receiptNo], ['강좌', c.data.quote.items.length > 1 ? `${c.data.quote.items[0].name} 외 ${c.data.quote.items.length - 1}건` : c.data.quote.items[0].name],
              ['결제', c.data.receipt.reversed ? '승인 취소됨' : c.data.receipt.partial || c.data.receipt.paymentUnknown ? '승인 확인 필요' : c.data.quote.total === 0 ? '무료' : `${won(c.data.quote.total)} 결제 완료`]],
          },
        ],
      },

      /* 2. 환불 (기존 키오스크 '환불신청'과 같은 방식 — 계좌로 환불 신청, 담당자 확인 뒤 입금) -------- */
      {
        id: 'refund', label: '환불 신청', sub: 'Refund', icon: 'refund', color: 'var(--kk-hue-1)', title: '프로그램 환불',
        steps: [
          { type: 'identify', methods: ['card', 'phone', 'memberNo'], menu: 'MEMBER_REFUND', label: '회원 확인', title: '회원 확인을 해 주세요', desc: '지금 듣고 있는 프로그램을 불러올게요.' },
          {
            type: 'choice', field: 'enrollment', label: '프로그램', title: '환불할 프로그램을 골라 주세요',
            desc: '결제한 다음 날부터 계좌로 환불을 신청할 수 있어요.',
            options: (c) => c.adapter.listEnrollments(c.member.id),
            empty: '환불을 신청할 수 있는 프로그램이 없어요.',
            view: (e) => ({ eyebrow: e.term || e.period, title: e.name, meta: [e.when, e.months > 1 ? `${e.months}개월` : ''], value: won(e.fee),
              badge: e.requested ? { text: '이미 신청함', tone: 'warn' } : e.paidToday ? { text: '결제 당일 · 안내데스크', tone: 'warn' } : e.fee === 0 ? { text: '무료', tone: 'warn' } : null,
              disabled: !!(e.requested || e.paidToday || e.fee === 0) }),
          },
          {
            type: 'choice', field: 'reason', label: '사유', layout: 'chips', columns: 2, title: '환불 사유를 골라 주세요', desc: '더 좋은 프로그램을 만드는 데 참고할게요.',
            options: (c) => refundCodes(c).then((r) => r.reasons),
          },
          {
            type: 'choice', field: 'bank', label: '은행', layout: 'chips', columns: 3, title: '환불받을 은행을 골라 주세요',
            options: (c) => refundCodes(c).then((r) => r.banks),
            onNext: (c) => { if (!c.data.holder) c.data.holder = c.member.name || ''; }, // 예금주 칸에 회원 이름을 미리 넣어 둠
          },
          { type: 'text', field: 'holder', label: '예금주', maxLength: 20, title: '예금주 이름을 써 주세요', desc: '통장에 적힌 이름이에요. 본인 명의가 아니면 안내데스크에서 신청해 주세요.' },
          { type: 'keypad', field: 'account', label: '계좌번호', length: 16, minLength: 8, title: '계좌번호를 눌러 주세요', desc: (c) => `${c.data.bank.title} · '-' 없이 숫자만 눌러 주세요.` },
          {
            type: 'review', label: '확인', title: '환불 신청 내용을 확인해 주세요',
            rows: (c) => { const e = c.data.enrollment; return [
              ['프로그램', e.name], ['결제 금액', won(e.fee)], ['사유', c.data.reason.title],
              ['환불 계좌', `${c.data.bank.title} ${maskAccount(c.data.account)} · ${c.data.holder}`]]; },
            notice: { title: '환불 신청 유의사항', items: REFUND_RULES },
            agree: '환불 규정을 확인했고 동의해요', nextLabel: '환불 신청', busyLabel: '환불을 신청하는 중',
            onNext: async (c, a) => {
              c.data.receipt = await a.requestRefund({ member: c.member, enrollment: c.data.enrollment, reason: c.data.reason, bank: c.data.bank, holder: c.data.holder, account: c.data.account });
              delete c.data.account; // 화면 기록에 남기지 않음
            },
          },
          {
            type: 'result', tone: 'info', title: '환불 신청을 접수했어요',
            message: '담당자가 환불 규정에 따라 금액을 확인한 뒤 적어 주신 계좌로 입금해 드려요.',
            rows: (c) => [['접수번호', c.data.receipt.receiptNo], ['프로그램', c.data.enrollment.name], ['환불 계좌', `${c.data.bank.title} · ${c.data.holder}`]],
          },
        ],
      },

      /* 3. 모바일 카드 발급 --------------------------------------------- */
      {
        id: 'mcard', label: '모바일카드 발급', sub: 'Mobile card', icon: 'mobileCard', color: 'var(--kk-hue-5)', title: '모바일 회원카드 발급',
        steps: [
          { type: 'identify', methods: ['phone'], label: '회원 확인', title: '휴대폰 번호를 눌러 주세요', desc: '회원으로 가입할 때 적은 번호를 입력해 주세요.' },
          { type: 'verify', label: '본인 인증', title: '문자로 받은 인증번호를 눌러 주세요', desc: '모바일 회원카드는 본인 휴대폰에만 발급해요. 3분 안에 입력해 주세요.' },
          { type: 'choice', field: 'channel', label: '받는 방법', title: '모바일 카드를 어떻게 받을까요?', options: CHANNELS, view: (o) => ({ icon: o.icon, title: o.title, desc: o.desc }) },
          {
            type: 'review', label: '확인', title: '발급 정보를 확인해 주세요',
            rows: (c) => [['이름', c.member.name], ['회원번호', c.member.id], ['구분', c.member.grade],
              ['받는 곳', c.data.channel.id === 'qr' ? '이 화면의 QR 코드' : c.member.phoneMasked]],
            notice: { title: '발급 전에 확인해 주세요', items: ['만 14세 미만은 보호자 동의 후 발급돼요. 보호자 휴대폰으로 동의 요청이 함께 가요.', '모바일 카드는 휴대폰 1대에만 저장돼요. 새로 발급하면 예전 카드는 쓸 수 없어요.'] },
            nextLabel: '발급하기', busyLabel: '모바일 카드를 만드는 중',
            onNext: async (c, a) => { c.data.issued = await a.issueMobileCard({ member: c.member, channel: c.data.channel, verificationToken: c.data.verified }); },
          },
          {
            type: 'result',
            title: (c) => (c.data.channel.id === 'qr' ? '휴대폰 카메라로 QR을 찍어 주세요' : '모바일 카드를 보냈어요'),
            message: (c) => (c.data.channel.id === 'qr' ? `QR은 ${c.data.issued.validMin}분 동안 쓸 수 있어요. 열린 화면에서 '카드 저장'을 누르세요.` : `${c.member.phoneMasked}(으)로 보낸 링크를 열면 회원카드가 저장돼요.`),
            qr: (c) => (c.data.channel.id === 'qr' ? c.data.issued.url : null),
          },
        ],
      },

      /* 4. 주차 등록 ----------------------------------------------------
         회원증을 대면 회원 정보에 등록된 차량의 입차 기록을 찾아 바로 무료 주차를 등록.
         등록 차량이 없거나 입차 기록이 없으면 차량 번호 뒤 4자리로 직접 찾기.
         무료 시간은 관리자 화면 '주차 연동 > 회원 무료 주차 시간' (기본 2시간) */
      {
        id: 'parking', label: '주차 등록', sub: 'Parking', icon: 'parking', color: 'var(--kk-hue-3)', title: '주차 등록',
        steps: [
          {
            type: 'identify', staff: true, label: '회원 확인', title: '회원 정보를 확인해 주세요',
            desc: '회원 정보에 등록된 차량이면 바로 주차가 등록돼요.',
            busyLabel: '입차 기록을 확인하는 중',
            onNext: async (c, a) => {
              Object.assign(c.data, { auto: false, miss: null, vehicle: null, parking: null, plate4: '', minutes: memberMinutes() });
              // 직원 QR: 차량 번호로 직접 등록 (무료 시간은 고름)
              if (isStaff(c)) { c.data.staffMin = STAFF_MINUTES.find((o) => o.id === memberMinutes()) || STAFF_MINUTES[1]; return; }
              const plate = String(c.member.vehicle || '').trim();
              if (!plate) return;
              const found = (await a.findVehicles(plateKey(plate).slice(-4))) || [];
              const v = found.find((x) => plateKey(x.plate) === plateKey(plate));
              if (!v) { c.data.miss = plate; return; }
              c.data.vehicle = v;
              c.data.parking = await a.registerParking({ vehicle: v, purpose: memberPurpose(), member: c.member });
              c.data.auto = true;
            },
          },
          {
            type: 'keypad', field: 'plate4', length: 4, label: '차량 번호', skipIf: (c) => c.data.auto,
            title: (c) => (isStaff(c) ? '등록할 차량 번호 뒤 4자리를 눌러 주세요' : c.data.miss ? '입차 기록이 없어요' : '차량 번호 뒤 4자리를 눌러 주세요'),
            desc: (c) => (isStaff(c) ? `직원 확인: ${c.member.name} · 입차한 차량을 찾아 무료 주차를 직접 등록해요.`
              : c.data.miss ? `등록된 차량 ${c.data.miss}은(는) 오늘 입차 기록이 없어요. 타고 온 차량 번호 뒤 4자리를 눌러 주세요.`
                : '회원 정보에 등록된 차량이 없어요. 예) 12가 3456 → 3456'),
            notice: (c) => (isStaff(c) ? null : { tone: 'info', text: PLATE_DESK }),
          },
          {
            type: 'choice', field: 'vehicle', label: '차량 선택', title: (c) => (isStaff(c) ? '등록할 차량을 골라 주세요' : '내 차를 골라 주세요'), skipIf: (c) => c.data.auto,
            options: (c) => c.adapter.findVehicles(c.data.plate4),
            empty: '입차 기록이 없어요. 번호를 다시 확인하거나 1층 안내데스크에 문의해 주세요.',
            view: (v) => ({ icon: 'parking', image: showPhoto() ? v.image : null, imageAlt: `${v.plate} 입차 사진`, title: v.plate, meta: [`입차 ${v.inAt}`, v.desc] }),
            nextLabel: (c) => (isStaff(c) ? '다음' : '등록하기'), busyLabel: '주차를 등록하는 중',
            onNext: async (c, a) => { if (!isStaff(c)) c.data.parking = await a.registerParking({ vehicle: c.data.vehicle, purpose: memberPurpose(), member: c.member }); },
          },
          {
            type: 'choice', field: 'staffMin', label: '무료 시간', layout: 'chips', columns: 3, skipIf: (c) => !isStaff(c),
            title: '무료 주차 시간을 골라 주세요', desc: (c) => `${c.data.vehicle.plate} · 입차 ${c.data.vehicle.inAt}`,
            options: STAFF_MINUTES,
            nextLabel: '등록하기', busyLabel: '주차를 등록하는 중',
            onNext: async (c, a) => {
              c.data.minutes = c.data.staffMin.id;
              c.data.parking = await a.registerParking({ vehicle: c.data.vehicle, purpose: { id: 'staff', title: `직원 등록 (${c.member.name})`, minutes: c.data.minutes }, member: c.member });
            },
          },
          {
            type: 'result', title: (c) => `${hours(c.data.minutes || memberMinutes())} 무료 주차가 등록되었어요`,
            message: (c) => `${c.data.vehicle.plate} 차량은 ${c.data.parking.until}까지 무료예요. ${feeText()}`,
            photo: (c) => (showPhoto() && c.data.vehicle.image ? { src: c.data.vehicle.image, caption: `입차 사진 · ${c.data.vehicle.inAt}`, alt: `${c.data.vehicle.plate} 입차 사진` } : null),
            rows: (c) => [['입차 시각', c.data.vehicle.inAt], ['무료 종료', c.data.parking.until, { total: true }]], // 차량 번호는 위 문장·사진에 있음
            notice: (c) => ({ tone: 'info', text: isStaff(c) ? `${c.member.name}(직원)이 등록했어요.` : PLATE_DESK }),
          },
        ],
      },

      /* 5. 시설 안내 (확장 단계 floorGuide 사용) ------------------------- */
      {
        id: 'facility', label: '시설 안내', sub: 'Facility guide', icon: 'facility', color: 'var(--kk-hue-4)', title: '시설 안내',
        steps: [
          { type: 'floorGuide' },
        ],
      },

      /* 6. 콤마 · 활동실 -------------------------------------------------
         한 화면에서 회원증 태그 또는 휴대폰 번호로 확인 (둘 중 하나).
         · 활동단 회원증 → (활동단이 여럿이면 소속 고르기) → '활동실 대여' · '콤마 이용'
         · 콤마 모바일패스 → 설문만 하고 입장
         · 휴대폰 번호 → "010-0000-0000 전화번호가 맞나요?" →
             이미 가입한 번호: 간편비밀번호 6자리 → 내 정보 확인 → 설문 → 입장
             처음 온 번호:    회원가입(이름·성별·나이·생년월일, 만 N세 미만은 보호자 연락처) → 동의
                              → 모바일패스 받기 → 간편비밀번호 만들기 → 설문 → 입장
         설문 질문은 관리자 화면 '콤마 설문'에서 바꿈 (하루 1인 1작성) */
      {
        id: 'comma', label: '콤마 · 활동실', sub: 'Youth space · Room', icon: 'comma', color: 'var(--kk-hue-6)', title: '콤마 · 활동실',
        badge: () => { const b = commaBlock(); return b ? `콤마 ${b.reason}` : null; },
        get steps() { return commaSteps(); },
      },
    ],

  };

  /* 처음 화면 메뉴 순서 (6개) */
  const ORDER = ['retake', 'refund', 'mcard', 'parking', 'comma', 'facility'];
  global.YOUTH_CENTER.services.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
})(window);
