/* ==========================================================================
   KioskKit · Icons
   - 메뉴 일러스트(120×120): 색은 CSS 변수 --ic-main 하나로 바뀝니다 (.ic-* 클래스).
   - UI 아이콘(24×24): 선 아이콘, currentColor.
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = (global.KioskKit = global.KioskKit || {});

  const ui = (d, w) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2.2}" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ill = (d, vb) => `<svg viewBox="${vb || '0 0 120 120'}">${d}</svg>`;

  KK.icons = {
    /* ---- 메뉴 아이콘 (앱 아이콘 모양: 연한 바탕 타일 + 메뉴 색 그림) ----------
       색은 --ic-main 하나로 정해지고 바탕(.ic-bg)은 그 색을 연하게 섞은 색 */
    retake: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<rect x="24" y="26" width="58" height="66" rx="12" class="ic-w"/>' +
      '<path d="M24 38a12 12 0 0 1 12-12h34a12 12 0 0 1 12 12v6H24z" class="ic-m"/>' +
      '<rect x="35" y="56" width="30" height="6" rx="3" class="ic-l"/>' +
      '<rect x="35" y="68" width="20" height="6" rx="3" class="ic-l"/>' +
      '<circle cx="82" cy="82" r="22" class="ic-m" stroke="#fff" stroke-width="5"/>' +
      '<path d="M73.5 84a9 9 0 1 0 2.7-6.9" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>' +
      '<path d="M74.5 70.5v8h8" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'),
    refund: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<path d="M26 22h48v70l-6-4.5-6 4.5-6-4.5-6 4.5-6-4.5-6 4.5-6-4.5-6 4.5z" class="ic-w"/>' +
      '<rect x="36" y="36" width="28" height="6" rx="3" class="ic-l"/>' +
      '<rect x="36" y="48" width="20" height="6" rx="3" class="ic-l"/>' +
      '<circle cx="80" cy="80" r="22" class="ic-m" stroke="#fff" stroke-width="5"/>' +
      '<path d="M71 72l3.5 16 5.5-11 5.5 11L89 72M69.5 80h21" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
    mobileCard: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<rect x="28" y="18" width="46" height="84" rx="11" class="ic-k"/>' +
      '<rect x="33" y="26" width="36" height="66" rx="6" class="ic-w"/>' +
      '<rect x="39" y="34" width="10" height="10" rx="2" class="ic-l"/><rect x="53" y="34" width="10" height="10" rx="2" class="ic-l"/>' +
      '<g transform="rotate(-12 80 72)"><rect x="54" y="56" width="50" height="32" rx="7" class="ic-m" stroke="#fff" stroke-width="4"/>' +
      '<rect x="61" y="64" width="11" height="8" rx="2" fill="#fff" opacity=".9"/>' +
      '<rect x="61" y="78" width="26" height="4" rx="2" fill="#fff" opacity=".7"/></g>'),
    parking: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<rect x="80.5" y="50" width="5" height="46" rx="2.5" class="ic-l"/>' +
      '<rect x="66" y="18" width="34" height="34" rx="9" class="ic-m"/>' +
      '<path d="M78 44V27h7a5.5 5.5 0 0 1 0 11h-7" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path d="M18 80l6.5-15a8 8 0 0 1 7.3-4.8h26.4a8 8 0 0 1 7.3 4.8L72 80v12a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4z" class="ic-k"/>' +
      '<path d="M27 78l4.6-10.6a3 3 0 0 1 2.8-1.9h21.2a3 3 0 0 1 2.8 1.9L63 78z" class="ic-w"/>' +
      '<circle cx="28" cy="87" r="4" class="ic-m"/><circle cx="62" cy="87" r="4" class="ic-m"/>'),
    facility: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<path d="M18 46l26-9 32 9 26-9v54l-26 9-32-9-26 9z" class="ic-w"/>' +
      '<path d="M44 37v54M76 46v54" stroke="#E2E5EF" stroke-width="2.5"/>' +
      '<path d="M27 76h9M51 68h12M85 82h9" stroke="#C9CEDD" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M60 16a20 20 0 0 0-20 20c0 15 20 36 20 36s20-21 20-36a20 20 0 0 0-20-20z" class="ic-m" stroke="#fff" stroke-width="4"/>' +
      '<circle cx="60" cy="36" r="7.5" fill="#fff"/>'),
    comma: ill(
      '<rect x="4" y="4" width="112" height="112" rx="32" class="ic-bg"/>' +
      '<rect x="18" y="22" width="64" height="56" rx="20" class="ic-m"/>' +
      '<path d="M32 72l-5 17 18-12z" class="ic-m"/>' +
      '<circle cx="50" cy="44" r="9" fill="#fff"/>' +
      '<path d="M58.5 46c1 9-3.5 15-11 17.5" fill="none" stroke="#fff" stroke-width="6.5" stroke-linecap="round"/>' +
      '<circle cx="84" cy="82" r="19" class="ic-w ic-ms" stroke-width="5"/>' +
      '<path d="M84 73v10l6.5 4" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="ic-ms"/>'),

    room: ill(
      '<rect x="12" y="24" width="78" height="78" rx="12" class="ic-p"/>' +
      '<path d="M12 36a12 12 0 0 1 12-12h54a12 12 0 0 1 12 12v8H12z" class="ic-m"/>' +
      '<rect x="27" y="12" width="9" height="22" rx="4.5" class="ic-k"/><rect x="66" y="12" width="9" height="22" rx="4.5" class="ic-k"/>' +
      '<rect x="24" y="56" width="14" height="11" rx="3" class="ic-l"/><rect x="44" y="56" width="14" height="11" rx="3" class="ic-m"/><rect x="64" y="56" width="14" height="11" rx="3" class="ic-l"/>' +
      '<rect x="24" y="74" width="14" height="11" rx="3" class="ic-l"/><rect x="44" y="74" width="14" height="11" rx="3" class="ic-l"/>' +
      '<circle cx="86" cy="88" r="25" class="ic-s"/><circle cx="86" cy="88" r="19" fill="#fff"/>' +
      '<path d="M86 77v12l8 5" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" class="ic-ms"/>'),

    /* 카드 태그 안내 그림 */
    tagArt: ill(
      '<rect x="70" y="150" width="200" height="92" rx="22" class="ic-k"/>' +
      '<rect x="110" y="170" width="120" height="12" rx="6" fill="#4B5270"/>' +
      '<circle cx="170" cy="212" r="10" class="ic-m"/>' +
      '<g transform="rotate(-12 170 88)"><rect x="96" y="36" width="150" height="96" rx="14" class="ic-m"/>' +
      '<rect x="114" y="56" width="30" height="22" rx="5" fill="#fff" opacity=".85"/>' +
      '<rect x="114" y="102" width="80" height="10" rx="5" fill="#fff" opacity=".6"/></g>' +
      '<path d="M268 52a42 42 0 0 1 0 60M286 36a66 66 0 0 1 0 92" fill="none" stroke-width="9" stroke-linecap="round" class="ic-ms"/>',
      '0 0 340 260'),

    /* 기관 로고 자리 (새싹) — brand.logo 로 교체 */
    brandMark: ill(
      '<rect x="0" y="0" width="120" height="120" rx="32" class="ic-brand"/>' +
      '<path d="M60 96V58" stroke="#fff" stroke-width="10" stroke-linecap="round"/>' +
      '<path d="M60 62c0-16-12-28-30-28 0 17 12 28 30 28zM60 56c0-17 12-30 32-30 0 19-13 30-32 30z" fill="#fff"/>'),

    /* ---- UI 아이콘 -------------------------------------------------------- */
    back: ui('<path d="M15 5l-7 7 7 7"/>'),
    arrowRight: ui('<path d="M5 12h14M13 6l6 6-6 6"/>'),
    arrowDown: ui('<path d="M12 4v15M6 13l6 6 6-6"/>'),
    home: ui('<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>'),
    check: ui('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 3),
    checkBold: ui('<path d="M4.5 12.5l5 5L19.5 7"/>', 3.4),
    info: ui('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.2"/>'),
    alert: ui('<path d="M12 3.5l9 16.5H3z"/><path d="M12 10v4.5M12 17.3v.2"/>'),
    phone: ui('<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18h3"/>'),
    cardTag: ui('<rect x="2.5" y="6.5" width="13" height="10" rx="2"/><path d="M18.5 9a4.5 4.5 0 0 1 0 6M21 6.5a8 8 0 0 1 0 11"/>'),
    card: ui('<rect x="3" y="5.5" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>'),
    won: ui('<circle cx="12" cy="12" r="9"/><path d="M7.5 8.5l1.8 7L12 9.5l2.7 6 1.8-7M7 12.2h10"/>', 1.9),
    text: ui('<path d="M2.5 18.5l5-13 5 13M4.4 14h6.2M14.5 18.5l3.2-8 3.3 8M15.5 15.8h4.4"/>'),
    lower: ui('<path d="M12 3.5v11M7 10l5 5 5-5M4.5 20h15"/>'),
    contrast: ui('<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>'),
    bell: ui('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
    backspace: ui('<path d="M8 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8l-6-7z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/>', 2),
    clock: ui('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>'),
    pin: ui('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    chat: ui('<path d="M12 4c5 0 9 3.1 9 7s-4 7-9 7c-.9 0-1.8-.1-2.6-.3L5 20l1-3.6C4.2 15.1 3 13.2 3 11c0-3.9 4-7 9-7z"/>'),
    mail: ui('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/>'),
    qr: ui('<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 20.5h1.5M20.5 14v1.5"/>'),
    users: ui('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.6a6.5 6.5 0 0 1 3.5 5.4"/>'),
    sofa: ui('<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3"/><path d="M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3z"/><path d="M5 18v2M19 18v2"/>'),
    dice: ui('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><circle cx="8.5" cy="8.5" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="15.5" cy="15.5" r=".6" fill="currentColor"/>'),
    mic: ui('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
    book: ui('<path d="M3.5 5h6A2.5 2.5 0 0 1 12 7.5V20a2 2 0 0 0-2-2H3.5zM20.5 5h-6A2.5 2.5 0 0 0 12 7.5V20a2 2 0 0 1 2-2h6.5z"/>'),
    game: ui('<path d="M7 8h10a4 4 0 0 1 4 3.8l.5 4.3a2.5 2.5 0 0 1-4.4 1.8L15.5 16h-7l-1.6 1.9a2.5 2.5 0 0 1-4.4-1.8L3 11.8A4 4 0 0 1 7 8z"/><path d="M7.5 11v3M6 12.5h3M15.5 12h.01M17.5 13.6h.01"/>'),
    enter: ui('<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M13 8l4 4-4 4M17 12H7"/>'),
    exit: ui('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M9 8l-4 4 4 4M5 12h11"/>'),
    calendar: ui('<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    memo: ui('<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 9h7M8.5 13h7M8.5 17h4"/>'),
    grid: ui('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
    idcard: ui('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2.2"/><path d="M5.8 16.2a3.4 3.4 0 0 1 6.4 0M14.5 10h4M14.5 13.5h3"/>'),
    receipt: ui('<path d="M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>'),
    printer: ui('<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>'),
    car: ui('<path d="M5 16.5V12l2-5h10l2 5v4.5"/><path d="M3.5 16.5h17V19h-17zM7 12.5h.01M17 12.5h.01"/>'),
    gear: ui('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>'),
    shield: ui('<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>'),
    close: ui('<path d="M6 6l12 12M18 6L6 18"/>', 2.6),
    refresh: ui('<path d="M20 11.5a8 8 0 1 1-2.4-5.7M20 4v5h-5"/>'),
    star: ui('<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>'),
  };
})(window);
