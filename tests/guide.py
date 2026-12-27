from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import json,os
out=Path(os.environ['KIOSK_TEST_DIR'])
with sync_playwright() as pw:
 b=pw.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),headless=True)
 ctx=b.new_context(base_url=os.environ['KIOSK_TEST_URL'],viewport={'width':1440,'height':1024})
 p=ctx.new_page()
 p.set_default_timeout(7000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(e.message))
 a=ctx.request
 url='/api/room-guide'
 device='/api/kiosk/room-guide'
 hdr={'X-Device-Key':os.environ['Kiosk__DeviceKey']}
 assert a.get(url).status==a.get(device).status==401
 assert a.put('/api/room-sources',data={}).status==401
 secret=os.environ['Kiosk__AdminPassword']
 password=os.environ['KIOSK_TEST_NEXT']
 if not a.post('/api/auth/login',data={'password':password}).ok:
  assert a.post('/api/auth/login',data={'password':secret}).ok
  assert a.post('/api/auth/password',data={'current':secret,'next':password}).ok
 assert a.post('/api/kiosk/heartbeat',headers=hdr,data={'kioskId':'GUIDE','screen':'home','name':'안내 기기'}).ok
 p.goto('/#/spaces')
 p.get_by_role('button',name='자동 연동 설정').click()
 expect(p.get_by_label('조회 키',exact=True)).to_have_attribute('type','password')
 p.get_by_label('조회 키',exact=True).fill('short')
 p.get_by_role('button',name='연결 설정 저장').click()
 expect(p.locator('.form-error').last).to_contain_text('조회 키')
 p.get_by_role('button',name='취소',exact=True).click()
 name='1F 청소년자유공간(콤마)'
 row=p.get_by_role('article',name=name,exact=True)
 row.get_by_text('운영 정보',exact=True).click()
 p.get_by_label('공간 설명',exact=True).fill('입구에서 이용 안내를 확인하세요.')
 p.get_by_label('매일 운영 시작').fill('09:00')
 p.get_by_label('매일 운영 종료').fill('21:00')
 p.get_by_label('수용 인원').fill('20')
 p.get_by_label('보유 시설').fill('테이블, 의자')
 p.get_by_label('예약실 ID').fill('test-1')
 p.get_by_text('일정 추가',exact=True).click()
 p.get_by_label('시작 시각').fill('13:00')
 p.get_by_label('종료 시각').fill('15:00')
 p.get_by_label('일정 제목').fill('청소년 창작 활동')
 p.locator('.space-check input').first.check()
 p.get_by_role('button',name='운영 정보 저장').click()
 expect(row).to_contain_text('오늘 일정 1건')
 p.wait_for_timeout(450)
 p.evaluate('window.scrollTo(0,0)')
 p.locator('.toast').first.wait_for(state='hidden',timeout=6000)
 p.screenshot(path=out/'spaces-admin.png',full_page=False)
 p.get_by_text('길찾기 설정',exact=True).click()
 p.get_by_label('모바일 지도 HTTPS 주소').fill('https://example.org/guide/')
 p.get_by_role('button',name='저장',exact=True).click()
 expect(p.locator('.space-summary')).to_contain_text('모바일 지도 연결')
 saved=a.get(url).json()
 version=saved['version']
 profile=saved['rooms']['v2-1F-9']
 assert profile['capacity']==20 and '2/1F/1090/670' in profile['approved']
 for bad in ['http://example.org/','https://user:password@example.org/','https://example.org/?a=1','https://127.0.0.1/']:
  assert a.put(url,data={'version':version,'mobileUrl':bad,'liftOut':False}).status==400
 for bad in ['v2-B1-5','v2-2F-5','v2-3F-6','v2-2F-12']:
  assert a.put(url+'/'+bad,data={'version':version,'room':profile}).status==400
 assert a.put(url+'/v2-1F-9',data={'version':'0','room':profile}).status==409
 assert a.put(url+'/v2-1F-9',data={'version':version,'room':dict(profile,events=profile['events']*2)}).status==400
 future=dict(profile['events'][0],date='2099-12-31')
 assert a.put(url+'/v2-3F-0',data={'version':version,'room':dict(profile,bookingId='',events=[future])}).ok
 catalog=a.get(device,headers=hdr).json()
 assert len(catalog['rooms']['v2-1F-9']['events'])==1
 assert not catalog['rooms']['v2-3F-0']['events']
 p.set_viewport_size({'width':390,'height':844})
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 print('Guide admin, access, date filter, duplicate, EPS, outage and revision checks OK')
 # Use a fresh isolated page, with a fixed time inside the registered class, for the native bridge.
 catalog['now']=profile['events'][0]['date']+'T13:30:00+09:00'
 screen=b.new_page(viewport={'width':1080,'height':1920},has_touch=True)
 screen.set_default_timeout(6500)
 screen.on('pageerror',lambda e:errors.append(e.message))
 screen.add_init_script('window.guideData='+json.dumps(catalog)+''';
  window.chrome=window.chrome||{};
  window.chrome.webview={addEventListener:(_,fn)=>window.receive=fn,postMessage:({id,cmd,args})=>{
    const result=cmd==='roomGuide.get'?guideData:cmd==='rooms.slots'?
      {roomId:args.roomId,date:args.date,open:'09:00',close:'21:00',slotMinutes:30,
       slots:[{start:'15:30',end:'16:00',status:'booked',member:'private'}]}:cmd==='ads.get'?[]:{};
    window.receive({data:{id,ok:true,result}});
  }}''')
 screen.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 def tap(text):screen.get_by_role('button',name=text,exact=True).first.tap()
 def snap(name):
  screen.wait_for_timeout(350)
  screen.screenshot(path=out/(name+'.png'))
 screen.locator('.kk-tile[data-service=facility]').tap()
 expect(screen.locator('.fg-room-info').first).to_contain_text('수업 중')
 screen.wait_for_timeout(950)
 tap('오늘의 공간 일정')
 expect(screen.locator('.fg-today')).to_contain_text('청소년 창작 활동')
 screen.locator('.fg-today button').first.tap()
 detail=screen.locator('.fg-info')
 for t in ['20명','테이블, 의자','청소년 창작 활동','활동실 예약','진행 중']:
  expect(detail).to_contain_text(t)
 assert 'private' not in detail.inner_text()
 assert screen.locator('.fg-photo-dialog').evaluate('el=>el.scrollHeight<=el.clientHeight+1')
 snap('room-info')
 tap('무장애 길찾기')
 expect(screen.locator('.fg-route-tools [aria-pressed=true]')).to_have_count(1)
 tap('길찾기 종료');tap('3F');tap('체육관');tap('무장애 길찾기')
 expect(screen.locator('.fg-route-tools [aria-pressed=true]')).to_have_count(1)
 screen.wait_for_timeout(950)
 snap('step-free')
 screen.evaluate("""()=>{const qr=KioskQR.qrEncode; KioskQR.qrEncode=(s)=>{window.payload=s;return qr(s)}}""")
 tap('모바일 길찾기')
 expect(screen.locator('.fg-mobile canvas')).to_be_visible()
 payload=screen.evaluate('payload')
 assert payload=='https://example.org/guide/#2/1F/1090/670/v2-3F-0/accessible',payload
 snap('mobile-qr')
 p.goto('/guide/#'+payload.split('#')[1])
 expect(p.locator('h1')).to_contain_text('체육관')
 expect(p.locator('.fg-walk')).to_have_count(1)
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.get_by_role('button',name='3F 도착').click()
 expect(p.locator('h2')).to_contain_text('엘리베이터')
 assert not p.locator('.fg-restricted text').count()
 p.screenshot(path=out/'phone-map.png',full_page=True)
 p.goto('/guide/#broken')
 expect(p.locator('h1')).to_contain_text('찾지 못했어요')
 screen.keyboard.press('Escape')
 tap('길찾기 종료')
 tap('1F')
 tap('멀티미디어실')
 tap('무장애 길찾기')
 expect(screen.locator('.fg-mobile')).to_contain_text('현장 확인 전')
 screen.keyboard.press('Escape')
 tap('길찾기 종료')
 tap('1F')
 for pref in ['text','low','contrast']:screen.locator('[data-pref="'+pref+'"]').tap()
 tap('청소년자유공간(콤마) 상세 정보')
 assert screen.locator('.fg-photo-dialog').evaluate('el=>el.scrollHeight<=el.clientHeight+1 && el.getBoundingClientRect().bottom<=innerHeight && [...el.querySelectorAll("button:enabled")].every(b=>b.scrollWidth<=b.clientWidth+1)')
 screen.keyboard.press('Escape')
 # Public v2 results only, no manually registered room or legacy slot fetch.
 today=saved['sync']['date']
 imported={'v2-1F-9':{'parts':2,'complete':True,'events':[
    {'date':today,'start':'13:00','end':'15:00','type':'booked','title':'코딩','part':'콤마 스튜디오'}]}}
 auto=dict(saved,rooms={},automatic=imported,sync=dict(saved['sync'],state='ready',count=23))
 assert catalog['sync'].get('revision') is None
 p.set_viewport_size({'width':1440,'height':1024})
 p.route('**/api/room-guide',lambda route:route.fulfill(json=auto))
 p.goto('/#/spaces')
 expect(row).to_contain_text('오늘 일정 1건')
 expect(p.locator('.space-sync')).to_contain_text('23 / 23곳 연결')
 row.get_by_text('운영 정보',exact=True).click()
 expect(p.locator('form').last).to_contain_text('콤마 스튜디오 · 코딩')
 expect(p.get_by_label('예약실 ID')).to_have_count(0)
 expect(p.get_by_text('일정 추가',exact=True)).to_have_count(0)
 screen.evaluate('data=>{guideData.rooms={};guideData.automatic=data}',imported)
 screen.get_by_role('button',name='처음으로',exact=True).first.tap()
 screen.locator('.kk-tile[data-service=facility]').tap()
 expect(screen.locator('[data-room-state="v2-1F-9"]')).to_have_text('일부 예약 중')
 tap('오늘의 공간 일정')
 expect(screen.locator('.fg-today')).to_contain_text('콤마 스튜디오 · 코딩')
 expect(screen.locator('.fg-today')).not_to_contain_text('청소년 창작 활동')
 print('Automatic schedule without profiles and read-only admin preview OK')
 assert not errors,errors
 print('Live room status, schedule, approved step-free path, QR handoff and mobile route OK')
 b.close()
