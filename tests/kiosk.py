from playwright.sync_api import sync_playwright,expect
from pathlib import Path
import os,json
out=Path(os.environ['KIOSK_TEST_DIR'])
with sync_playwright() as p:
 b=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),headless=True)
 page=b.new_page(viewport={'width':1080,'height':1920},has_touch=True)
 page.set_default_timeout(32000)
 errors=[]
 page.on('pageerror',lambda e:(print(e.message[:120]),errors.append(e.message)))
 page.on('console',lambda m:errors.append(m.text[:120]) if m.type=='error' else None)
 def start(mode=False):
  page.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
  if mode=='all':
   # Only the test context supplies approval fixtures. No release package contains them.
   page.evaluate('''()=>{const s=NarooMap.defaults();s.routes.forEach(r=>r.verified=true);KioskKit.settings.wayfinding=s}''')
  elif mode:page.evaluate('data=>KioskKit.settings.wayfinding=data',json.loads((out/('shared.json' if mode=='shared' else 'route.json')).read_text()))
  expect(page.locator('.kk-tile[data-desk=true]')).to_have_count(4)
  assert set(page.locator('.kk-tile[data-service]').evaluate_all("els=>els.map(e=>e.dataset.service)")) == {'facility','refund','mcard','parking','comma'}
  if mode=='all':snap('home')
  page.locator('[data-service="facility"].kk-tile').tap()
  page.wait_for_timeout(1750)
 def snap(n):
  page.wait_for_timeout(250)
  page.screenshot(path=out/(n+'.png'))
 def tap(n): page.get_by_label(n,exact=True).first.tap()
 # Send status events to the same native bridge as the Windows host.
 signing=b.new_page(viewport={'width':1080,'height':1920},has_touch=True)
 signing.on('pageerror',lambda e:errors.append(e.message))
 signing.add_init_script("""window.chrome=window.chrome||{};window.chrome.webview={
    addEventListener:(_,f)=>window.receive=f,
    postMessage:({id,cmd})=>window.receive({data:{id,ok:true,result:cmd==='ads.get'?[]:{}}})
 };""")
 signing.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 signing.evaluate("()=>{kiosk.busy(new Promise(resolve=>window.doneSigning=resolve))}")
 status=signing.locator('.kk-loading')
 expect(status).to_be_visible()
 for mode,notice in [('screen','화면에 서명'),('pad','서명패드'),('setup','단말기 안내')]:
  signing.evaluate("signature=>receive({data:{event:'payment.progress',data:{amount:66000,signature,method:'card'}}})",mode)
  expect(status).to_contain_text(notice)
  if mode=='setup': assert '서명' not in status.inner_text()
 signing.evaluate("()=>receive({data:{event:'payment.progress',data:{amount:66000,signature:'screen',method:'zeroPay'}}})")
 expect(status).to_contain_text('바코드')
 assert '서명' not in status.inner_text()
 signing.evaluate('()=>doneSigning()')
 expect(status).to_have_count(0)
 # Override one packaged photo and hide another via the real JS bridge.
 signing.evaluate("""()=>receive({data:{event:'roomPhotos.changed',data:{
    'v2-1F-9':'assets/room-desk.jpg','v2-1F-11':''}}})""")
 signing.locator('.kk-tile[data-service=facility]').tap()
 thumbs=signing.locator('.fg-room-photo')
 expect(thumbs).to_have_count(1)
 expect(thumbs).to_have_attribute('src','assets/room-desk.jpg')
 expect(signing.locator('.fg-rooms .fg-room-main')).to_have_count(2)
 expect(signing.locator('.fg-photo-open')).to_have_count(1)
 thumbs.tap()
 preview=signing.get_by_role('dialog',name='1층 청소년자유공간(콤마) 사진')
 expect(preview.locator('img')).to_have_attribute('src','assets/room-desk.jpg')
 expect(signing.locator('.fg-walk')).to_have_count(0)
 preview.get_by_role('button',name='닫기').tap()
 # The same override and hidden room must apply to physical taps on the 3D floor.
 signing.wait_for_timeout(1100)
 signing.touchscreen.tap(530,750)
 expect(preview.locator('img')).to_have_attribute('src','assets/room-desk.jpg')
 expect(preview.get_by_role('button',name='닫기')).to_be_focused()
 signing.keyboard.press('Escape')
 expect(preview).to_have_count(0)
 signing.touchscreen.tap(772,705)
 expect(signing.locator('.fg-walk-head')).to_contain_text('멀티미디어실')
 expect(signing.locator('.fg-photo-dialog')).to_have_count(0)
 signing.get_by_label('길찾기 종료',exact=True).tap()
 thumbs.tap()
 preview.get_by_role('button',name='길찾기').tap()
 expect(preview).to_have_count(0)
 expect(signing.locator('.fg-walk-head')).to_contain_text('콤마')
 signing.close()
 print('Screen, pad, unknown device and QR payment instructions OK')
 # Isolated bridge responses exercise the actual menu rendering. No test mode in the visitor app.
 page.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 page.evaluate('''() => {
   KioskKit.native.available = true;
   window.periodTest = (visible, open, startDay, limit=60, card='agent') => {
     KioskKit.native.call = async cmd => {
       if(cmd !== 'platform.info') return {};
       if(visible === null) throw new Error('offline');
       return {retake:{visible,open,startDay,endDay:25,validSeconds:limit},holiday:false,serverTime:'2026-10-21T12:00:00',notices:[]};
     };
     KioskRuntime.apply({platformConfigured:true,member:{mode:'platform',platform:{write:true}},card:{mode:card}});
   };
 }''')
 menu=page.locator('.kk-tile[data-service=retake]')
 fixed=page.locator('.kk-ad img[src$="ad-enroll.jpg"]')
 page.evaluate("periodTest(true,true,20)")
 expect(menu).to_have_count(1)
 expect(page.locator('.kk-tile')).to_have_count(6)
 expect(menu).to_contain_text('재접수 중')
 expect(fixed).to_have_count(1)
 snap('retake-window')
 page.evaluate("periodTest(true,true,20,60,'niceVcat')")
 expect(menu).to_contain_text('재접수 중')
 page.keyboard.press('ArrowDown')
 expect(page.locator('.kk-tile:focus')).to_have_count(1)
 initial=page.locator('.kk-tile:focus').get_attribute('data-service')
 page.keyboard.press('ArrowDown')
 assert page.locator('.kk-tile:focus').get_attribute('data-service')!=initial
 page.evaluate("periodTest(true,true,20,60,'niceDll')")
 expect(menu).to_contain_text('재접수 중')
 page.evaluate('''() => {
   kiosk.open('retake',{payment:{id:'card',title:'신용·체크카드'}, months:{id:1}, programs:[{id:'course'}],
     quote:{items:[{name:'수영 강습', amount:66000, months:1}],total:66000,
       paymentPlan:{regular:33000,culture:33000,vat:6000,exempt:0,cultureVat:3000,cultureExempt:0}}});
   const {service,ctx}=kiosk.state;
   ctx.member={name:'검증 회원',id:'TEST'};
   if(!service.steps.find(x=>x.field==='installment').skipIf(ctx)) throw new Error('split installments');
   kiosk._goto(service.steps.findIndex(x=>x.type==='review'));
 }''')
 expect(page.get_by_text('일반 결제',exact=True)).to_be_visible()
 expect(page.get_by_text('문화비 결제',exact=True)).to_be_visible()
 expect(page.get_by_text('포함된 부가세',exact=True)).to_be_visible()
 expect(page.get_by_text('두 건 결제하고 신청',exact=True)).to_be_visible()
 snap('split-review')
 page.evaluate('''() => {
   const {service,ctx}=kiosk.state;
   ctx.data.receipt={receiptNo:'TEST',saved:false,partial:true,paymentUnknown:true};
   kiosk._goto(service.steps.findIndex(x=>x.type==='result'));
 }''')
 expect(page.get_by_text('승인 확인 필요',exact=True)).to_be_visible()
 assert '결제 완료' not in page.locator('.kk-result').inner_text()
 page.evaluate("kiosk.home()")
 page.evaluate("""() => {
   const card=KioskKit.settings.card;
   kiosk.open('retake',{months:{id:1},programs:[{id:'course'}],installment:{id:3,title:'3개월'},
     quote:{items:[{name:'수영 강습', amount:66000,months:1}],total:66000,
       paymentPlan:{regular:66000,culture:0,vat:6000},paymentMethods:['card','local','seoulPay','zeroPay']}});
   const {service,ctx}=kiosk.state;
   ctx.member={name:'검증 회원',id:'TEST',source:'platform'};
   const pay=service.steps.find(x=>x.field==='payment');
   if(pay.options(ctx).length!==1) throw new Error('default opt-in');
   card.localCard=card.seoulPay.enabled=card.zeroPay.enabled=true;
   ctx.data.quote.paymentMethods=['card','local'];
   if(pay.options(ctx).length!==2) throw new Error('unavailable voucher');
   ctx.data.quote.paymentMethods.push('seoulPay');
   if(pay.options(ctx).some(x=>x.id==='zeroPay')) throw new Error('unavailable ZeroPay');
   ctx.data.quote.paymentMethods.push('zeroPay');
   ctx.data.quote.paymentPlan.culture=33000;
   if(pay.options(ctx).length!==1) throw new Error('culture mismatch');
   ctx.data.quote.paymentPlan.culture=0;
   kiosk._goto(service.steps.indexOf(pay));
 }""")
 expect(page.locator('.kk-option')).to_have_count(4)
 snap('regional')
 page.get_by_text('제로페이',exact=True).tap()
 page.get_by_text('다음',exact=True).last.tap()
 expect(page.get_by_text('제로페이 결제 화면을 준비해 주세요',exact=True)).to_be_visible()
 assert '3개월' not in page.locator('body').inner_text()
 snap('voucher')
 page.evaluate("""async () => {
    const {service,ctx}=kiosk.state;
    const review=service.steps.find(x=>x.type==='review');
    for(const id of ['seoulPay','zeroPay','local']) {
      ctx.data.payment={id};
      if(!service.steps.find(x=>x.field==='installment').skipIf(ctx)) throw new Error('regional installments');
      let args;
      await review.onNext(ctx, {reEnroll:async x=>{args=x;return {}}});
      if(args.installment || args.payment.id!==id) throw new Error('stale payment');
      const old=KioskKit.native.call;
      try {
        let sent;
        KioskKit.native.call=async (cmd,x)=>{if(cmd==='platform.retakePay') sent=x;return {}};
        await ctx.adapter.reEnroll(args);
        if(sent?.paymentMethod!==id || sent.installment!==0 || sent.expectedTotal!==66000 || 'methodTitle' in sent) throw new Error('method dispatch');
      } finally {KioskKit.native.call=old;}
    }
    kiosk.home();
 }""")
 print('Regional method discovery, culture exclusion, mobile review and installment reset OK')
 print('Split amount, VAT, payment warning and partial receipt UI OK')
 print('VCAT retake visibility and keypad navigation OK')
 page.evaluate("periodTest(true,false,21)")
 expect(menu).to_contain_text('접수 시간 안내')
 expect(fixed).to_have_count(0)
 page.evaluate("periodTest(false,false,20)")
 expect(page.locator('.kk-tile')).to_have_count(5)
 expect(menu).to_have_count(0)
 page.evaluate("periodTest(null,false,20)")
 expect(menu).to_have_count(0)
 assert set(page.locator('.kk-tile').evaluate_all("els=>els.map(e=>e.dataset.service)")) == {'facility','refund','mcard','parking','comma'}
 print('Automatic five/six menu layout, date banner, offline and closed hours OK')
 page.evaluate("""() => KioskKit.admin.page(kiosk,{
    payments:async()=>window.verified ? [] : [{id:'QA',status:'approved',amount:12000,platform:true,paymentMethod:'seoulPay',platformSaved:false,canVerifyVoucher:true}],
    getSettings:async()=>({card:{mode:'niceDll',van:'NICE'}}),
    saveSettings:async s=>{
      window.savedCard=structuredClone(s.card);
      return {ok:true,settings:{card:{cultureTerminalRegistered:true,localTerminalRegistered:true,seoulPay:{paired:true},zeroPay:{paired:true}}}};
    }, logout:()=>{}
  }, null, null, 'admin')""")
 def input_admin(name,val):
  page.locator('#kka-card-'+name).evaluate("(e,s)=>{e.value=s;e.dispatchEvent(new Event('input',{bubbles:true}))}",val)
 page.locator('.kka-nav').get_by_text('카드 결제기',exact=True).tap()
 expect(page.get_by_role('radio',name='화면 서명',exact=True)).to_have_attribute('aria-checked','true')
 expect(page.get_by_role('button',name='서명 설정 확인',exact=True)).to_be_visible()
 page.get_by_role('radio',name='서명패드',exact=True).tap()
 input_admin('cultureTerminalId','TESTTEST02')
 page.locator('.kka-nav').get_by_text('지역화폐',exact=True).tap()
 page.get_by_role('switch',name='지역화폐 카드',exact=True).tap()
 input_admin('localTerminalId','TESTTEST03')
 for name in ['서울Pay+','제로페이']:
  page.get_by_role('switch',name=name,exact=True).tap()
 for name in ['seoulPay','zeroPay']:
  input_admin(name+'-dealType','TESTA' if name=='seoulPay' else 'TESTB')
  input_admin(name+'-merchant','test-point-'+name)
  input_admin(name+'-key','a'*64)
 page.get_by_role('radio',name='NICE 서명패드',exact=True).tap()
 page.locator('.kka-foot').get_by_text('저장',exact=True).tap()
 expect(page.locator('#kka-card-zeroPay-key')).to_have_value('',timeout=3000)
 assert page.evaluate("savedCard.cultureTerminalId==='TESTTEST02' && savedCard.localTerminalId==='TESTTEST03' && savedCard.zeroPay.key.length===64 && savedCard.localCard && savedCard.seoulPay.enabled && savedCard.seoulPay.dealType==='TESTA' && savedCard.zeroPay.dealType==='TESTB' && savedCard.zeroPayReader==='pad' && savedCard.signatureMode==='pad'")
 page.locator('.kka-nav').get_by_text('카드 결제기',exact=True).tap()
 expect(page.locator('#kka-card-cultureTerminalId')).to_have_value('')
 expect(page.get_by_role('switch',name='기기 등록 번호 삭제')).to_be_visible()
 page.evaluate("""() => {
   window.oldNative = KioskKit.native;
   KioskKit.native = {available:true,call:async (op,data)=> {
     window.verified=[op,data]; return {message:'수납 내역 일치'};
   }};
 }""")
 page.locator('.kka-nav').get_by_text('결제 내역',exact=True).tap()
 page.get_by_text('수납 전표 재조회',exact=True).tap(timeout=4000)
 expect(page.get_by_text('수납 전표 재조회',exact=True)).to_have_count(0)
 assert page.evaluate("window.verified")==['payment.verifyVoucher',{'id':'QA'}]
 page.evaluate('() => { KioskKit.native=window.oldNative; }')
 print('Authenticated settings, TID masking, voucher pairing and receipt recheck OK')
 start('all')
 snap('floor')
 expect(page.locator('.fg-3d')).to_have_count(1)
 expect(page.locator('.fg-here:visible')).to_have_count(1)
 expect(page.locator('.fg-exit-btn:visible')).to_have_count(4)
 print('3D',page.evaluate('YOUTH_FLOORS.map(f=>f.rooms.length)'))
 # Reference kiosk coordinates for the Comma lounge and adjacent seminar room.
 page.touchscreen.tap(530,750)
 mapPhoto=page.locator('.fg-photo-dialog')
 expect(mapPhoto.locator('img')).to_have_attribute('src','assets/room-comma.jpg')
 mapPhoto.locator('img').tap()
 page.keyboard.press('Escape')
 expect(mapPhoto).to_have_count(0)
 expect(page.locator('.fg-stage')).to_be_focused()
 page.touchscreen.tap(488,630)
 expect(page.locator('.fg-walk-head')).to_contain_text('세미나실')
 expect(mapPhoto).to_have_count(0)
 tap('길찾기 종료')
 print('3D map room image, close, hidden image, device override and direct route OK')
 tap('전체 층')
 page.wait_for_timeout(1200)
 snap('stack')
 expect(page.locator('.fg-level:visible')).to_have_count(5)
 page.locator('.fg-level').nth(2).tap();page.wait_for_timeout(970)
 assert '1F' in page.locator('.fg-detail').inner_text()
 tag=page.locator('.fg-exit-btn').first
 x=tag.bounding_box()['x']
 page.mouse.move(600,790);page.mouse.down();page.mouse.move(475,812,steps=4);page.mouse.up()
 page.wait_for_timeout(300)
 assert tag.bounding_box()['x']!=x
 tap('처음 각도');page.wait_for_timeout(970)
 page.evaluate("window.initialCanvas=document.querySelector('.fg-3d')")
 tap('비상구 안내');page.wait_for_timeout(930)
 expect(page.locator('.fg-map')).to_have_count(0)
 expect(page.locator('.fg-outward i')).to_have_count(8)
 assert page.locator('.fg-outward i').first.evaluate('el=>el.getAnimations().length>0')
 def routes():
  assert page.evaluate("initialCanvas===document.querySelector('.fg-3d')")
  tracks=page.locator('.fg-route .track')
  expect(tracks).to_have_count(4)
  assert tracks.evaluate_all("a=>a.every(e=>e.points.length>=4)&&new Set(a.map(e=>e.getAttribute('points').split(' ')[0])).size===1")
  assert not page.locator('.fg-lines line').count()
  return page.locator('.fg-route[data-exit="2"] .track').evaluate('el=>el.getTotalLength()')
 routes()
 expect(page.locator('.fg-route animateMotion')).to_have_count(4)
 runner=page.locator('.fg-route[data-exit="2"] .fg-runner')
 def light():return runner.evaluate('e=>[e.getCTM().e,e.getCTM().f]')
 before=light();page.wait_for_timeout(420)
 assert before!=light()
 snap('approved-fixture')
 tap('비상구 2')
 expect(page.locator('.fg-exit-btn.selected[aria-label="비상구 2"]')).to_have_count(1)
 expect(page.locator('.fg-route.selected[data-exit="1"]')).to_have_count(1)
 snap('exit')
 base=routes()
 tap('확대');page.wait_for_timeout(300)
 assert routes()>base
 tap('축소');page.wait_for_timeout(300)
 cdp=page.context.new_cdp_session(page)
 def pinch(start,end):
  for i in range(9):
   dx=start+(end-start)*i/8
   points=[dict(x=540+s*dx,y=755,id=j+1) for j,s in enumerate([-1,1])]
   cdp.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',touchPoints=points))
  cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
  page.wait_for_timeout(350)
 before=routes()
 pinch(60,105)
 zoomed=routes()
 pinch(105,60)
 after=routes()
 print('two-finger zoom',before,zoomed,after)
 assert zoomed>before*1.15 and after<zoomed*.9
 # Start on a sign and the canvas together. A drag must pan without selecting that sign.
 el=page.get_by_label('비상구 1',exact=True).first.bounding_box()
 x,y=el['x']+el['width']/2, el['y']+el['height']/2
 def coords():return page.locator('.fg-route[data-exit="2"] .track').evaluate("e=>[e.points[0].x,e.points[e.points.length-1].x]")
 left,right=coords()
 for i in range(9):
  pts=[dict(x=x+offset+i*7,y=y,id=j+1) for j,offset in enumerate([0,-145])]
  cdp.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',touchPoints=pts))
 cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
 page.wait_for_timeout(400)
 a,c=coords()
 assert abs(a-left)>15 and abs((c-a)-(right-left))<3,(left,right,a,c)
 assert '비상구 2' in page.locator('.fg-detail').inner_text()
 print('pan across sign and canvas OK')
 tap('처음 각도');page.wait_for_timeout(920)
 tap('안내 닫기')
 print('rotation, zoom, stack, simultaneous corridor paths OK')
 for fl,exits in zip(['1F','B2','B1','2F','3F'],[4,1,3,3,1]):
  if fl!='1F':
   tap(fl);page.wait_for_timeout(1050)
  expect(page.locator('.fg-exit-btn')).to_have_count(exits)
  for i in range(exits):
   page.locator('.fg-exit-btn').nth(i).tap()
   assert '비상구 '+str(i+1) in page.locator('.fg-detail').inner_text()
   expect(page.locator('.fg-route')).to_have_count((4 if fl=='1F' else 0))
  expect(page.locator('.fg-here:visible')).to_have_count(int(fl=='1F'))
 print('all exits OK')
 tap('현재 층 안내')
 expect(page.locator('.fg-route')).to_have_count(4)
 tap('안내 닫기')
 expect(page.locator('.fg-rooms .fg-room-main')).to_have_count(2)
 photos=page.locator('.fg-rooms img')
 expect(photos).to_have_count(2)
 photos.evaluate_all('imgs=>Promise.all(imgs.map(i=>i.decode()))')
 assert photos.evaluate_all('imgs=>imgs.every(i=>i.naturalWidth>0 && i.x>i.closest(".fg-room-row").querySelector(".fg-room-main span").getBoundingClientRect().right)')
 assert page.locator('.fg-room-row').first.bounding_box()['width']>940
 assert page.locator('.fg-rooms .fg-room-main').first.get_attribute('aria-label')=='청소년자유공간(콤마)'
 assert page.locator('.fg-pages b').inner_text()=='1 / 14'
 def fits():
  overflow=page.evaluate('''()=>[...document.querySelectorAll('.kk-step__body,.fg-detail,.fg-title,.fg-tray,.fg-tray button,.fg-sheet,.fg-sheet button,.fg-controls,.fg-quick,.fg-pager,.fg-rooms,.fg-walk-panel,.fg-direction,.fg-itinerary,.fg-walk-head')].filter(e=>e.offsetWidth&& (e.scrollWidth>e.clientWidth+2 || e.scrollHeight>e.clientHeight+2)).map(e=>[e.className,e.textContent.slice(0,25),e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])''')
  assert not overflow,overflow
 fits()
 # The right-hand photo is independent of the room's route button.
 preview=page.locator('.fg-photo-dialog')
 opener=page.get_by_role('button',name='청소년자유공간(콤마) 사진 크게 보기')
 photos.first.tap()
 expect(preview).to_be_visible()
 expect(page.locator('.fg-walk')).to_have_count(0)
 large=preview.locator('img')
 large.evaluate('i=>i.decode()')
 assert large.evaluate("i=>i.naturalWidth>=i.clientWidth && i.clientWidth>900 && getComputedStyle(i).objectFit==='contain'")
 close=preview.get_by_role('button',name='닫기')
 expect(close).to_be_focused()
 page.keyboard.press('Tab')
 expect(preview.get_by_role('button',name='길찾기')).to_be_focused()
 page.keyboard.press('Tab')
 expect(close).to_be_focused()
 snap('photo-viewer')
 close.tap()
 expect(preview).to_have_count(0)
 expect(opener).to_be_focused()
 # Swipe changes pages without selecting the room below the finger.
 box=page.locator('.fg-rooms').bounding_box()
 for i in range(10):
  pts=[dict(x=box['x']+box['width']*.81-i*60,y=box['y']+box['height']/4,id=1)]
  cdp.send('Input.dispatchTouchEvent',dict(type='touchMove' if i else 'touchStart',touchPoints=pts))
 cdp.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
 page.wait_for_timeout(200)
 assert page.locator('.fg-pages b').inner_text()=='2 / 14'
 tap('목록 펼치기')
 expect(page.locator('.fg-rooms .fg-room-main')).to_have_count(8)
 assert page.locator('.fg-pages b').inner_text()=='1 / 4'
 expect(preview).to_have_count(0)
 fits();snap('expanded')
 photos.last.tap()
 expect(preview).to_be_visible()
 page.keyboard.press('Escape')
 expect(preview).to_have_count(0)
 expect(page.locator('.fg[data-expanded=true]')).to_be_visible()
 assert page.locator('.fg-pages b').inner_text()=='1 / 4'
 tap('지도 보기')
 assert page.locator('.fg-pages b').inner_text()=='2 / 14'
 expect(page.locator('.fg-3d')).to_be_visible()
 assert not page.locator('.fg-cancel').count()
 tap('이전 목록')
 tap('화장실 바로 찾기');page.wait_for_timeout(620)
 expect(page.locator('.fg-match')).to_have_count(2)
 expect(page.locator('.fg-rooms .fg-room-main')).to_have_count(2)
 snap('amenity')
 page.locator('.fg-match').first.tap()
 assert '화장실' in page.locator('.fg-detail').inner_text()
 expect(page.locator('.fg-match')).to_have_count(0)
 tap('내 위치')
 tap('엘리베이터 바로 찾기')
 page.wait_for_timeout(650);snap('selected');fits()
 assert '엘리베이터' in page.locator('.fg-detail').inner_text()
 tap('전체 보기');tap('선택 해제')
 tap('공간 검색')
 def write_keys(chars):
  for ch in chars:page.locator('.fg-sheet .kk-kbd').get_by_text(ch,exact=True).first.tap()
 write_keys('ㅅㅇㅈ')
 expect(page.locator('.fg-hits button')).to_have_count(4)
 fits();snap('search')
 tap('B2 검색')
 expect(page.locator('.fg-hits button')).to_have_count(2)
 tap('B2 수영장')
 page.wait_for_timeout(740)
 assert '수영장' in page.locator('.fg-walk-head').inner_text()
 assert '지하 1층' in page.locator('.fg-direction').inner_text()
 tap('도착 층 경로')
 assert '수영장 입구' in page.locator('.fg-detail').inner_text()
 tap('수영장 내부 위치')
 assert '수영장' in page.locator('.fg-detail').inner_text()
 tap('전체 보기');tap('선택 확대')
 tap('내 위치')
 expect(page.locator('.fg-tabs [aria-pressed=true]')).to_have_attribute('aria-label','1F')
 tap('공간 검색')
 query=page.get_by_label('공간명 또는 초성')
 write_keys('ㅇㅔㄹㅂㅔ')
 expect(query).to_have_value('엘베')
 expect(page.locator('.fg-hits button')).to_have_count(5)
 query.fill('EPS')
 expect(page.locator('.fg-empty')).to_be_visible()
 expect(page.locator('.fg-results')).to_contain_text('0곳')
 query.fill('찾을수없는공간');tap('검색 초기화')
 expect(query).to_have_value('')
 query.fill('비상구')
 assert '12곳' in page.locator('.fg-results').inner_text()
 tap('2F 검색')
 expect(page.locator('.fg-hits button')).to_have_count(3)
 tap('1F 검색')
 expect(page.locator('.fg-hits button')).to_have_count(4)
 page.locator('.fg-hits button').first.tap()
 expect(page.locator('.fg-route')).to_have_count(4)
 tap('안내 닫기')
 print('touch swipe, numbered amenities, initials, aliases, floor scope, exit search and recenter OK')
 # Regular directions must never use the emergency route state or the installation pin on a different floor.
 tap('내 위치')
 tap('다음 목록');tap('세미나실')
 page.wait_for_timeout(860)
 expect(page.locator('.fg-walk .track')).to_have_count(1)
 assert page.locator('.fg-walk .track').evaluate('e=>e.points.length')==4
 expect(page.locator('.fg-walk animateMotion')).to_have_count(1)
 expect(page.locator('.fg-route[data-exit]')).to_have_count(0)
 expect(page.locator('.fg-walk .fg-arrive')).to_have_count(1)
 expect(page.locator('.fg-modes')).to_have_count(0)
 fits();snap('walk')
 tap('경로 다시 보기');tap('길찾기 종료')
 expect(page.locator('.fg-walk')).to_have_count(0)
 tap('2F');tap('열린공연 나루')
 page.wait_for_timeout(900)
 assert '엘리베이터' in page.locator('.fg-detail').inner_text()
 assert '2층' in page.locator('.fg-direction').inner_text()
 expect(page.locator('.fg-walk-panel.playing')).to_have_count(1)
 tap('확대')
 expect(page.locator('.fg-walk-panel.playing')).to_have_count(0)
 tap('출발 층 경로')
 page.wait_for_timeout(880)
 fits();snap('depart')
 expect(page.locator('.fg-walk-panel')).to_have_attribute('data-step','1',timeout=9000)
 page.wait_for_timeout(960)
 expect(page.locator('.fg-boarding:visible')).to_have_count(1)
 expect(page.locator('.fg-walk .track')).to_have_count(1)
 assert '열린공연 나루' in page.locator('.fg-detail').inner_text()
 assert '현재 위치' not in page.locator('.fg-here').inner_text()
 fits();snap('arrive')
 lift=page.locator('.fg-walk .track').get_attribute('points')
 tap('계단 이용')
 page.wait_for_timeout(950)
 assert '계단' in page.locator('.fg-detail').inner_text()
 fits();snap('stairs')
 tap('도착 층 경로')
 page.wait_for_timeout(870)
 assert page.locator('.fg-walk .track').get_attribute('points')!=lift
 tap('비상구 안내')
 expect(page.locator('.fg-walk')).to_have_count(0)
 expect(page.locator('.fg-route[data-exit]')).to_have_count(4)
 tap('안내 닫기')
 print('same floor, animated segments, elevator, stairs, pause, replay and escape handoff OK')
 for mode in ['low','text','contrast']:page.locator('[data-pref="'+mode+'"]').tap()
 tap('1F');tap('목록 펼치기');fits()
 photos.first.tap()
 expect(preview).to_be_visible()
 assert preview.evaluate('d=>d.getBoundingClientRect().bottom<=innerHeight && d.scrollHeight<=d.clientHeight+1')
 page.touchscreen.tap(20,300)
 expect(preview).to_have_count(0)
 expect(opener).to_be_focused()
 tap('다음 목록');fits()
 tap('지도 보기')
 assert page.locator('.fg-pages b').inner_text()=='5 / 14'
 # Exercise every room in the directory with all three preferences enabled.
 visited=0
 for fid in ['1F','B1','B2','2F','3F']:
  tap(fid)
  while True:
   fits()
   assert 'EPS' not in page.locator('.fg-rooms').inner_text()
   visited+=page.locator('.fg-rooms .fg-room-main').count()
   if page.get_by_label('다음 목록',exact=True).is_disabled():break
   tap('다음 목록')
 assert visited==82,visited
 tap('전체 층');fits()
 tap('1F');tap('공간 검색');fits()
 page.get_by_label('공간명 또는 초성').fill('스튜디오')
 page.locator('.fg-hits button').first.tap();fits()
 tap('도착 층 경로');fits()
 assert '파란' not in page.locator('.fg-direction').inner_text()
 tap('내 위치');page.wait_for_timeout(940);tap('비상구 안내');snap('low');fits()
 print('82 public directory entries, combined low, large type and contrast layouts OK')
 expect(page.locator('.fg-3d')).to_have_count(1)
 start(True)
 tap('비상구 안내')
 expect(page.locator('.fg-route')).to_have_count(2)
 assert page.locator('.fg-route .track').first.get_attribute('points').count(' ')>=3
 snap('route')
 tap('비상구 2 선택')
 expect(page.locator('.fg-route[data-exit="1"]')).to_have_count(0)
 expect(page.locator('.fg-route')).to_have_count(2)
 assert '확인되지' in page.locator('.fg-exit-title').inner_text()
 tap('전체 경로')
 print('approved and unapproved paths OK')
 page.emulate_media(reduced_motion='reduce')
 start('shared')
 tap('출구 2')
 assert '로비 출구' in page.locator('.fg-detail').inner_text()
 tap('공간 검색')
 page.get_by_label('공간명 또는 초성').fill('로비 출구')
 expect(page.locator('.fg-hits button')).to_have_count(1)
 page.locator('.fg-hits button').first.tap()
 expect(page.locator('.fg-route')).to_have_count(2)
 expect(page.locator('animateMotion')).to_have_count(0)
 assert page.locator('.fg-outward i').first.evaluate('el=>getComputedStyle(el).animationName')=='none'
 assert not errors,errors
 tap('안내 닫기')
 tap('3F');tap('체육관')
 expect(page.locator('.fg-walk-panel.playing')).to_have_count(0)
 tap('도착 층 경로')
 expect(page.locator('.fg-walk .track')).to_have_count(1)
 expect(page.locator('animateMotion')).to_have_count(0)
 print('shared update and reduced motion OK')
 page.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 # Direct file access must never expose an unconfirmed path.
 page.locator('.kk-tile[data-service=facility]').tap()
 page.locator('.fg-here:visible').wait_for()
 tap('비상구 안내')
 expect(page.locator('.fg-exit-btn:visible')).to_have_count(4)
 expect(page.locator('.fg-route')).to_have_count(0)
 assert '확인되지' in page.locator('.fg-exit-title').inner_text()
 snap('routes')
 page.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 page.evaluate('KioskKit.native.available=true')
 page.locator('[data-service="facility"].kk-tile').tap()
 page.locator('.fg-here:visible').wait_for()
 tap('비상구 안내')
 assert '확인되지' in page.locator('.fg-exit-title').inner_text()
 assert page.locator('.fg-route').count()==0
 print('live unit without approval shows exit locations only OK')
 page.add_init_script("HTMLCanvasElement.prototype.getContext=()=>null")
 page.goto(Path('kiosk.html').resolve().as_uri(),wait_until='networkidle')
 page.locator('.kk-tile[data-desk="true"]').first.tap()
 expect(page.locator('.kk-modal')).to_have_count(1)
 page.locator('.kk-modal button').last.tap()
 page.locator('.fg-map').wait_for()
 assert '안내데스크' in page.locator('.fg-detail').inner_text()
 expect(page.locator('.fg-room[aria-pressed=true]')).to_have_count(1)
 expect(page.locator('.fg-map .fg-walk .track')).to_have_count(1)
 tap('3F')
 gym=page.locator('.fg-map .fg-room[aria-label="체육관"]')
 gym.tap()
 expect(mapPhoto.locator('img')).to_have_attribute('src','assets/room-gym.jpg')
 mapPhoto.get_by_role('button',name='길찾기').tap()
 expect(page.locator('.fg-walk-head')).to_contain_text('체육관')
 tap('계단 이용');tap('도착 층 경로')
 expect(page.locator('.fg-map .fg-walk .fg-transfer-origin')).to_have_count(1)
 assert not errors,errors
 tap('길찾기 종료');tap('3F')
 restricted=page.locator('.fg-map .fg-restricted')
 expect(restricted).to_have_count(1)
 expect(restricted.locator('text')).to_have_count(0)
 assert restricted.get_attribute('role') is None and restricted.get_attribute('tabindex') is None
 assert restricted.evaluate("e=>getComputedStyle(e.querySelector('polygon')).fill")=='rgb(134, 134, 134)'
 print('desk and 2D fallback OK')
 b.close()
