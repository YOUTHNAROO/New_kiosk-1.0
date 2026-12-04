/* ==========================================================================
   KioskKit · 한글 화면 키보드 + 'text' 단계
   두벌식 배열. 누른 자모를 순서대로 모아 두었다가 매번 글자로 조합합니다(compose).
   지우기는 마지막 자모 하나를 지워서 '한' → '하' → 'ㅎ' 처럼 자연스럽게 지워져요.

   { type: 'text', field: 'name', maxLength: 10, optional: false, placeholder: '…' }
   ========================================================================== */
(function (global) {
  'use strict';
  const KK = global.KioskKit;
  const { h, icon, val, registerStep } = KK;

  const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
  const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const V2 = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
  const J2 = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };
  const J2R = Object.fromEntries(Object.entries(J2).map(([k, v]) => [v, k]));
  const isVowel = (c) => JUNG.includes(c);
  const isCons = (c) => CHO.includes(c);
  const syl = (c, v, j) => String.fromCharCode(0xAC00 + (CHO.indexOf(c) * 21 + JUNG.indexOf(v)) * 28 + JONG.indexOf(j || ''));

  /** 자모 배열 → 한글 문자열 */
  function compose(keys) {
    let out = '', c = null, v = null, j = null;
    const flush = () => { out += c && v ? syl(c, v, j) : (c || '') + (v || ''); c = v = j = null; };
    for (const k of keys) {
      if (!isCons(k) && !isVowel(k)) { flush(); out += k; continue; } // 띄어쓰기 등
      if (isCons(k)) {
        if (c && v) {
          if (!j) { if (JONG.includes(k)) j = k; else { flush(); c = k; } }
          else if (J2[j + k]) j = J2[j + k];
          else { flush(); c = k; }
        } else { flush(); c = k; }
      } else if (c && !v) v = k;
      else if (c && v && !j) { if (V2[v + k]) v = V2[v + k]; else { flush(); v = k; } }
      else if (c && v && j) {
        // 받침 뒤에 모음이 오면 받침(겹받침이면 뒤쪽)을 다음 글자의 첫소리로 옮김: 각+ㅏ → 가가
        let next;
        if (J2R[j]) { const [a, b] = J2R[j]; j = a; next = b; } else { next = j; j = null; }
        flush(); c = next; v = k;
      } else if (v) { if (V2[v + k]) v = V2[v + k]; else { flush(); v = k; } }
      else v = k;
    }
    flush();
    return out;
  }

  const ROWS = [
    ['ㅂ', 'ㅈ', 'ㄷ', 'ㄱ', 'ㅅ', 'ㅛ', 'ㅕ', 'ㅑ', 'ㅐ', 'ㅔ'],
    ['ㅁ', 'ㄴ', 'ㅇ', 'ㄹ', 'ㅎ', 'ㅗ', 'ㅓ', 'ㅏ', 'ㅣ'],
    ['shift', 'ㅋ', 'ㅌ', 'ㅊ', 'ㅍ', 'ㅠ', 'ㅜ', 'ㅡ', 'del'],
  ];
  const SHIFT = { 'ㅂ': 'ㅃ', 'ㅈ': 'ㅉ', 'ㄷ': 'ㄸ', 'ㄱ': 'ㄲ', 'ㅅ': 'ㅆ', 'ㅐ': 'ㅒ', 'ㅔ': 'ㅖ' };

  function keyboard({ keys: start = [], maxLength = 20, placeholder = '', onChange } = {}) {
    let keys = start.slice(), shift = false;
    const disp = h('div', { class: 'kk-textdisp', 'aria-live': 'polite' });
    const board = h('div', { class: 'kk-kbd' });
    const changed = () => { paint(); if (onChange) onChange(compose(keys), keys.slice()); };
    const type = (ch) => { if (compose(keys.concat(ch)).length > maxLength) return; keys.push(ch); shift = false; changed(); };
    const key = (k) => {
      if (k === 'shift') return h('button', { class: 'kk-kbd__key kk-kbd__key--fn', 'aria-pressed': String(shift), onclick: () => { shift = !shift; paint(); } }, '쌍자음');
      if (k === 'del') return h('button', { class: 'kk-kbd__key kk-kbd__key--fn', 'aria-label': '한 글자 지우기', onclick: () => { keys.pop(); changed(); } }, icon('backspace'));
      const ch = shift && SHIFT[k] ? SHIFT[k] : k;
      return h('button', { class: 'kk-kbd__key', onclick: () => type(ch) }, ch);
    };
    function paint() {
      const text = compose(keys);
      KK.fill(disp, text ? [h('span', null, text), h('i', { class: 'kk-caret', 'aria-hidden': 'true' })]
        : [h('i', { class: 'kk-caret', 'aria-hidden': 'true' }), h('span', { class: 'kk-textdisp__ph' }, placeholder)]);
      KK.fill(board, [
        ROWS.map((row) => h('div', { class: 'kk-kbd__row' }, row.map(key))),
        h('div', { class: 'kk-kbd__row' },
          h('button', { class: 'kk-kbd__key kk-kbd__key--wide', onclick: () => type(' ') }, '띄어쓰기'),
          h('button', { class: 'kk-kbd__key kk-kbd__key--fn', onclick: () => { keys = []; changed(); } }, '전체삭제')),
      ]);
    }
    paint();
    return h('div', { class: 'kk-textinput' }, disp, board);
  }

  /* ---- text: 글자 입력 단계 ---------------------------------------------- */
  registerStep('text', {
    render(step, ctx, api) {
      const f = step.field;
      const min = step.minLength || (step.optional ? 0 : 1);
      const sync = (t) => {
        const filled = t.trim().length >= Math.max(min, 1);
        api.setNextEnabled(!!step.optional || t.trim().length >= min && filled);
        if (step.optional) api.setNextLabel(filled ? val(step.nextLabel, ctx) || '다음' : '건너뛰기');
      };
      sync(api.get(f) || '');
      return keyboard({
        keys: api.get(f + 'Keys') || [],
        maxLength: step.maxLength || 20,
        placeholder: val(step.placeholder, ctx) || '아래 글자판을 눌러 주세요',
        onChange: (t, keys) => { api.set(f, t.trim()); api.set(f + 'Keys', keys); sync(t); },
      });
    },
  });

  /* ---- 전체 글자판: 한글 · 영문 · 숫자/기호 (관리자·엔지니어 설정의 모든 글자 입력칸) ----
     fullKeyboard({ value, maxLength, multiline, mode: 'ko'|'en'|'sym', onChange(text) }) → 요소
     기존 글자는 한 글자씩 키로 보고, 새로 누른 자모는 이어서 조합해요. */
  const EN = [['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'], ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'], ['shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', 'del']];
  const SYM = [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['-', '_', '.', ',', ':', '/', '@', '#', '?', '!'], ['shift', '(', ')', '&', '=', '+', '*', '%', 'del']];
  const SYM2 = [['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'], ['~', '\'', '"', ';', '<', '>', '[', ']', '{', '}'], ['shift', '\\', '|', '^', '$', '`', '·', '…', 'del']];
  function fullKeyboard({ value = '', maxLength = 200, multiline = false, mode: startMode, onChange } = {}) {
    let keys = [...String(value)], shift = false;
    let mode = startMode || (/[가-힣]/.test(value) || !value ? 'ko' : 'en');
    const board = h('div', { class: 'kk-kbd kk-kbd--full' });
    const text = () => compose(keys);
    const changed = () => { paint(); if (onChange) onChange(text()); };
    const type = (ch) => { if (text().length >= maxLength) return; keys.push(ch); if (mode !== 'sym') shift = false; changed(); };
    const fn = (label, on, extra) => h('button', Object.assign({ class: 'kk-kbd__key kk-kbd__key--fn', onclick: on }, extra || {}), label);
    const key = (k) => {
      if (k === 'shift') return fn(mode === 'ko' ? '쌍자음' : mode === 'en' ? '대문자' : '기호 2', () => { shift = !shift; paint(); }, { 'aria-pressed': String(shift) });
      if (k === 'del') return fn(icon('backspace'), () => { keys.pop(); changed(); }, { 'aria-label': '한 글자 지우기' });
      const ch = mode === 'ko' ? (shift && SHIFT[k]) || k : mode === 'en' && shift ? k.toUpperCase() : k;
      return h('button', { class: 'kk-kbd__key', onclick: () => type(ch) }, ch);
    };
    function paint() {
      const rows = mode === 'ko' ? ROWS : mode === 'en' ? EN : shift ? SYM2 : SYM;
      KK.fill(board, [
        rows.map((row) => h('div', { class: 'kk-kbd__row' }, row.map(key))),
        h('div', { class: 'kk-kbd__row' },
          fn(mode === 'ko' ? 'ABC' : '한글', () => { mode = mode === 'ko' ? 'en' : 'ko'; shift = false; paint(); }),
          fn(mode === 'sym' ? (shift ? '기호 1' : '가나다') : '123·기호', () => { mode = mode === 'sym' ? 'ko' : 'sym'; shift = false; paint(); }),
          h('button', { class: 'kk-kbd__key kk-kbd__key--space', onclick: () => type(' ') }, '띄어쓰기'),
          multiline ? fn('줄바꿈', () => type('\n')) : null,
          fn('전체삭제', () => { keys = []; changed(); })),
      ]);
    }
    paint();
    return board;
  }

  KK.ui = Object.assign(KK.ui || {}, { keyboard, fullKeyboard });
  KK.hangul = { compose };
})(window);
