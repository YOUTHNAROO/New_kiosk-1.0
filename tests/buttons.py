"""결제·장비 연결 없이 버튼의 입력과 실제 화면 전환을 검사한다. tests/run.py에서 실행."""
import os
import secrets
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def check_choices(page):
    page.evaluate("""() => {
      KioskKit.native.available = true;
      KioskKit.native.call = async cmd => {
        switch (cmd) {
          case 'platform.info': return {retake:{visible:true,open:true,startDay:20,endDay:25,validSeconds:60},
            notices:[],serverTime:'2026-10-21T12:00:00'};
          case 'platform.find': return {id:'M',name:'시험',source:'platform'};
          case 'platform.enrollments': return [
            {id:'A',name:'당일',fee:100,paidToday:true},
            {id:'B',name:'접수',fee:100,requested:true},
            {id:'C',name:'무료',fee:0},
            {id:'D',name:'강좌',fee:100}
          ];
          case 'platform.retakeList': return window.courses;
          default: return {};
        }
      };
      KioskRuntime.apply({platformConfigured:true,member:{mode:'platform',platform:{write:true}},card:{mode:'niceDll'}});
    }""")
    next_button = page.locator('.kk-actions .kk-btn--primary')
    options = page.locator('.kk-option')

    def identify(service):
        tile = page.locator(f'.kk-tile[data-service="{service}"]')
        expect(tile).to_have_attribute('data-desk', 'false')
        tile.tap()
        page.get_by_text('회원번호', exact=True).tap()
        for digit in '4321':
            page.locator(f'.kk-key[aria-label="{digit}"]').tap()
        next_button.tap()
        expect(options.first).to_be_visible()

    def blocked(option):
        # aria-disabled만으로는 실제 키보드 입력을 막지 못한다.
        expect(option).to_have_js_property('disabled', True)
        option.evaluate("el => el.focus()")
        expect(option).not_to_be_focused()
        page.keyboard.press('Enter')
        expect(option).to_have_attribute('aria-checked', 'false')
        expect(next_button).to_be_disabled()

    identify('refund')
    expect(options).to_have_count(4)
    for i in range(3):
        blocked(options.nth(i))
    options.last.press('Enter')
    expect(options.last).to_have_attribute('aria-checked', 'true')
    expect(next_button).to_be_enabled()

    page.evaluate("() => { kiosk.home(); window.courses = [{id:'A',name:'마감',fee:100,left:0}]; }")
    identify('retake')
    blocked(options.first)
    # 복수 선택 후 뒤로 가면 마감되거나 사라진 항목을 버리고 새 금액을 사용한다.
    page.evaluate("""() => {
      kiosk.home();
      window.courses = ['A','B','C'].map(id => ({id,name:id,fee:100,left:1}));
    }""")
    identify('retake')
    for option in options.all():
        option.tap()
    next_button.tap()
    page.evaluate("""() => {
      window.courses = [{id:'A',name:'A',fee:100,left:0},{id:'B',name:'B',fee:200,left:1}];
    }""")
    back = page.locator('.kk-actions .kk-btn--secondary')
    back.tap()
    expect(options).to_have_count(2)
    expect(options.first).to_have_attribute('aria-checked', 'false')
    expect(options.last).to_have_attribute('aria-checked', 'true')
    assert page.evaluate('kiosk.state.ctx.data.programs.map(o=>[o.id,o.fee])') == [['B', 200]]
    next_button.tap()
    page.evaluate("window.courses = []")
    back.tap()
    expect(page.locator('.kk-options .kk-empty')).to_be_visible()
    expect(next_button).to_be_disabled()
    assert page.evaluate('kiosk.state.ctx.data.programs') == []


def check_exits(page):
    def tap(name):
        page.get_by_role('button', name=name, exact=True).first.tap()

    page.locator('.kk-tile[data-service=facility]').tap()
    tap('2F')
    target = page.locator('.fg-room-main[aria-label="비상구 3"]')
    for _ in range(5):
        tap('다음 목록')
    expect(target).to_be_visible()
    marker = page.locator('.fg-pages b')
    before = marker.inner_text()
    for expanded in (False, True):
        if expanded:
            tap('목록 펼치기')
        current = marker.inner_text()
        target.tap()
        expect(page.locator('.fg-exit-title')).to_contain_text('2F')
        page.locator('.fg-rooms button').first.tap()
        tap('안내 닫기')
        expect(marker).to_have_text(current)
        expect(target).to_be_visible()
        if expanded:
            tap('지도 보기')
            expect(marker).to_have_text(before)
    tap('비상구 안내')
    tap('현재 층 안내')
    tap('안내 닫기')
    expect(page.locator('.fg-tabs [aria-pressed=true]')).to_have_attribute('aria-label', '1F')
    assert marker.inner_text().split('/')[0].strip() == '1'


def check_overlay(page):
    page.evaluate("""() => KioskKit.admin.page(kiosk, {
        getSettings:async()=>({}),info:async()=>({}),logout:()=>{}
    }, null, null, 'engineer')""")
    page.locator('.kka-nav').get_by_text('키오스크 기능 테스트', exact=True).tap()
    # 재접수 기간이 확인되지 않으면 시험 메뉴도 열지 않는다.
    hidden = page.locator('.kka-main').get_by_role('button', name='재수강 신청 (꺼짐)', exact=True)
    expect(hidden).to_have_js_property('disabled', True)
    page.get_by_text('터치 테스트', exact=True).tap()
    expect(page.locator('.kke-overlay__bar button')).to_be_focused()
    expect(page.locator('.kka-body')).to_have_js_property('inert', True)
    cells = page.locator('.kke-touch__cell')
    expect(cells).to_have_count(60)
    for cell in cells.all():
        cell.tap()
    expect(page.locator('.kke-touch__cell.is-on')).to_have_count(60)
    page.locator('.kke-overlay__bar button').tap()
    page.get_by_text('화면 색 테스트', exact=True).tap()
    for number in range(1, 8):
        expect(page.locator('.kke-color__tag')).to_contain_text(f'({number}/7)')
        page.touchscreen.tap(540, 960)
    expect(page.locator('.kke-overlay')).to_have_count(0)
    expect(page.locator('.kka-nav [aria-current=page]')).to_contain_text('키오스크 기능 테스트')
    color = page.get_by_text('화면 색 테스트', exact=True)
    color.press('Enter')
    page.keyboard.press('Enter')
    expect(page.locator('.kke-color__tag')).to_contain_text('(2/7)')
    page.keyboard.press('Escape')
    expect(color).to_be_focused()
    # 로그아웃 시 검사창도 같이 사라져야 한다.
    page.clock.install()
    color.tap()
    page.clock.fast_forward(15 * 60 * 1000 + 1000)
    expect(page.locator('.kka, .kke-overlay')).to_have_count(0)



def check_paper_and_cancel(page):
    page.evaluate("""() => {
        window.requests = [];
        const row = {id:'T', item:'강좌', amount:1000, receiptNo:'UNIT', paymentMethod:'card',
            platform:true, platformSaved:true, status:'approved'};
        return KioskKit.admin.page(kiosk, {
            getSettings:async()=>({printer:{connection:'serial',enabled:true,paperCheck:true},
                member:{mode:'platform',platform:{autoCancel:true,write:true}}}),
            info:async()=>({}),logout:()=>{},payments:async()=>[row],
            test:async(target)=>{ requests.push(target); return {ok:false,message:'용지 부족'}; },
            cancelPayment:async id=>{
                requests.push('cancel:'+id); row.status='cancelled'; row.memberSync='unconfirmed';
                return {message:'확인 필요'};
            },
            resyncPayment:async id=>{
                requests.push('resync:'+id); row.memberSync='done'; return {message:'확인 완료'};
            }
        }, null, null, 'engineer');
    }""")
    nav = page.locator('.kka-nav')
    nav.get_by_text('프린터', exact=True).tap()
    paper = page.get_by_role('button', name='용지 상태 확인', exact=True)
    expect(paper).to_have_count(1)
    paper.tap()
    expect(page.locator('.kka-test')).to_contain_text(['용지 부족'])
    nav.get_by_text('결제 내역', exact=True).tap()
    page.get_by_role('button', name='결제 취소', exact=True).tap()
    expect(page.locator('.kk-modal')).to_contain_text('수강등록도 취소 요청')
    page.locator('.kk-modal button').last.tap()
    expect(page.locator('.kka-main')).to_contain_text('수강 취소 미확인')
    page.get_by_role('button', name='수강 취소 다시 요청').tap()
    page.locator('.kk-modal button').last.tap()
    expect(page.locator('.kka-main')).to_contain_text('수강 취소 완료')
    expect(page.get_by_role('button', name='수강 취소 다시 요청')).to_have_count(0)
    assert page.evaluate('requests') == ['paper','cancel:T','resync:T']


def check_mobile(browser):
    for prefix, path in [('/api/auth', '/#/kiosks'), ('/api/engineer', '/engineer/#/files')]:
        context = browser.new_context(base_url=os.environ['KIOSK_TEST_URL'], viewport={'width':390, 'height':844}, has_touch=True)
        # console.py에서 초기 관리자 비밀번호를 이미 변경했다.
        engineer = prefix == '/api/engineer'
        password = os.environ['Kiosk__EngineerPassword' if engineer else 'KIOSK_TEST_NEXT']
        request = context.request
        assert request.post(prefix + '/login', data={'password':password}).ok
        if engineer:
            assert request.post(prefix + '/password', data={'current':password, 'next':secrets.token_hex(20)}).ok
        page = context.new_page()
        page.goto(path)
        menu = page.locator('#menu-btn')
        menu.tap()
        expect(menu).to_have_attribute('aria-expanded', 'true')
        page.locator('nav a[aria-current=page]').tap()
        expect(menu).to_have_attribute('aria-expanded', 'false')
        expect(page.locator('#main')).to_be_focused()
        context.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'), headless=True)
    for test in (check_choices, check_exits, check_overlay, check_paper_and_cancel):
        page = browser.new_page(viewport={'width':1080,'height':1920}, has_touch=True, offline=True, reduced_motion='reduce')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(Path('kiosk.html').resolve().as_uri(), wait_until='networkidle')
        test(page)
        assert not errors, errors
        print(test.__name__, 'OK')
        page.close()
    check_mobile(browser)
    print('Mobile console and engineer menus OK')
    browser.close()
