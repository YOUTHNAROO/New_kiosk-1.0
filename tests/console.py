from pathlib import Path
from playwright.sync_api import sync_playwright
from zipfile import ZipFile,ZIP_DEFLATED
import hashlib,tempfile,io,time,json,os,secrets
work=Path(os.environ["KIOSK_TEST_DIR"])
root=Path.cwd()
def webzip():
 buf=io.BytesIO()
 with ZipFile(buf,'w',compression=ZIP_DEFLATED) as z:
  z.write('kiosk.html')
  for d in ['config','kit','assets']:
   for f in Path(d).glob('*'):
    if f.is_file() and not f.name.startswith('.'):z.write(f)
 return buf.getvalue()
secret,key,pw=(os.environ[x] for x in ["Kiosk__AdminPassword","Kiosk__DeviceKey","KIOSK_TEST_NEXT"])
URL=os.environ['KIOSK_TEST_URL']
assert URL.startswith('http://127.0.0.1:')
with sync_playwright() as p:
 b=p.chromium.launch(channel=os.getenv('BROWSER_CHANNEL'),headless=True)
 c=b.new_context(base_url=URL,viewport={'width':1536,'height':1050})
 page=c.new_page()
 errors=[]
 page.on('pageerror',lambda e: errors.append(e.message))
 a=c.request
 assert a.get('/api/releases').status==401
 assert a.get('/api/exit-plan').status==401
 assert a.get('/api/room-photos').status==401
 assert a.post('/api/kiosk/heartbeat',data={'kioskId':'QA'}).status==401
 response=a.post('/api/auth/login',data={'password':pw})
 if not response.ok:
  assert a.post('/api/auth/login',data={'password':secret}).ok
  assert a.get('/api/releases').status==403
  assert a.post('/api/auth/password',data={'current':secret,'next':pw}).ok
 print('auth OK')
 def heartbeat(k='QA-1',web='bundled',status=None):
  r=a.post('/api/kiosk/heartbeat',headers={'X-Device-Key':key},data={'kioskId':k,'screen':'home','name':'검증 장치 '+k,'webVersion':web,'appVersion':'1.0.0','updateStatus':status,'settings':{'revision':0,'kiosk':{'id':k,'name':k,'location':'1층 로비'}}})
  assert r.ok,r.text()
  return r.json()
 heartbeat();heartbeat('QA-2')
 for invalid in [{'retakeFrom':0},{'retakeTo':32},{'limitRetake':1}]:
  assert a.put('/api/kiosks/QA-1/settings',data={'member':{'platform':invalid}}).status==400
 window={'limitRetake':True,'retakeFrom':26,'retakeTo':7}
 assert a.put('/api/kiosks/QA-1/settings',data={'member':{'platform':window}}).ok
 assert heartbeat()['settings']['member']['platform']['retakeTo']==7
 assert a.put('/api/kiosks/QA-1/settings',data={'printer':{'paperCheck':'off'}}).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={'member':{'platform':{'autoCancel':True,'cancelUrl':'http://example.invalid/cancel'}}}).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={'card':{'mode':'demo'}}).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={'wayfinding':{'revision':1,'floor':'1F','point':[0,0]}}).status==400
 def snap(n):
  page.wait_for_timeout(350)
  page.screenshot(path=work/(n+'.png'),full_page=True)
 page.goto('/#/kiosks',wait_until='domcontentloaded')
 page.locator('button[data-fk="QA-1:settings"]').click()
 toggle=page.get_by_text('이 기기에서 표시 기간 더 좁히기',exact=True)
 first=page.locator('input[name="member.platform.retakeFrom"]')
 assert first.input_value()=='26' and first.is_visible()
 assert page.locator('input[name="comma.maxAge"]').input_value()=='24'
 toggle.click()
 assert not first.is_visible()
 page.locator('[name="member.mode"]').select_option('platform')
 page.get_by_text('카드 취소 시 수강등록 자동 취소',exact=True).click()
 token=secrets.token_hex(20)
 page.locator('[name="member.platform.cancelUrl"]').fill('https://example.invalid/enroll/cancel')
 page.locator('[name="member.platform.cancelKey"]').fill(token)
 assert page.locator('[name="printer.paperCheck"]').is_checked()
 page.get_by_text('용지 부족·소진 감지',exact=True).click()
 sig=page.locator('[name="card.signatureMode"]')
 preview=page.get_by_alt_text('화면 서명창 미리보기')
 page.locator('[name="card.mode"]').select_option('niceVcat')
 assert sig.is_visible() and sig.input_value()=='screen' and preview.is_visible()
 reader = page.locator('[name="card.readerPort"]')
 assert reader.is_visible() and reader.input_value()=='COM5'
 assert not page.locator('[name="card.agentUrl"]').is_visible()
 page.locator('[name="card.mode"]').select_option('agent')
 assert page.locator('[name="card.agentUrl"]').is_visible() and not reader.is_visible() and not sig.is_visible()
 page.locator('[name="card.mode"]').select_option('niceDll')
 assert reader.is_visible() and page.get_by_text('기존 COM 설정',exact=False).is_visible()
 page.locator('[name="card.cultureSplit"]').evaluate("el => el.click()")
 page.locator('[name="card.cultureTerminalId"]').fill('TESTTEST02')
 page.locator('[name="card.localCard"]').evaluate("el => el.click()")
 page.locator('[name="card.localTerminalId"]').fill('TESTTEST03')
 for name in ['seoulPay','zeroPay']:
  page.locator(f'[name="card.{name}.enabled"]').evaluate("el => el.click()")
  page.locator(f'[name="card.{name}.dealType"]').fill('TESTA' if name=='seoulPay' else 'TESTB')
  page.locator(f'[name="card.{name}.merchant"]').fill('test-point-'+name)
 assert sig.input_value()=='screen' and preview.is_visible()
 assert preview.evaluate('img=>img.decode().then(()=>img.naturalWidth > 0)')
 page.locator('[name="card.zeroPayReader"]').select_option('pad')
 assert not sig.evaluate('el=>el.checkValidity()')
 sig.select_option('pad')
 assert sig.evaluate('el=>el.checkValidity()') and not preview.is_visible()
 assert page.locator('[name="card.seoulPay.port"]').input_value()=='8091'
 assert page.locator('[name="card.vatPolicy"]').input_value()=='server'
 assert page.locator('[name="card.van"]').input_value()=='NICE'
 page.locator('[name="screen.idleSeconds"]').fill('20')
 page.locator('[name="screen.resultSeconds"]').fill('3')
 with page.expect_response(lambda r:r.request.method=='PUT' and r.url.endswith('/QA-1/settings'),timeout=8000) as response:
  page.get_by_role('button',name='저장',exact=True).click()
 assert response.value.ok
 assert heartbeat()['settings']['member']['platform']['limitRetake'] is False
 saved=heartbeat()['settings']
 assert saved['printer']['paperCheck'] is False
 assert saved['member']['platform']['autoCancel'] and saved['member']['platform']['cancelKey']==token
 assert token not in response.value.text() and token not in a.get('/api/kiosks').text() and token not in str(heartbeat('QA-2'))
 assert saved['card']['mode']=='niceDll' and saved['card']['cultureSplit'] is True and saved['card']['van']=='NICE' and saved['card']['readerBaud']==9600
 assert saved['card']['zeroPayReader']=='pad' and saved['card']['signatureMode']=='pad'
 assert (heartbeat('QA-2').get('settings') or {}).get('card',{}).get('signatureMode')!='pad'
 assert saved['card']['seoulPay']['dealType']=='TESTA' and saved['card']['zeroPay']['dealType']=='TESTB'
 assert saved['card']['cultureTerminalId']=='TESTTEST02' and saved['card']['localCard'] and saved['card']['seoulPay']['enabled'] and saved['card']['zeroPay']['merchant']=='test-point-zeroPay'
 assert saved['card']['localTerminalId']=='TESTTEST03' and 'TESTTEST03' not in response.value.text()
 assert 'TESTTEST02' not in response.value.text() and 'TESTTEST02' not in a.get('/api/kiosks').text()
 assert 'TESTTEST02' not in str(heartbeat('QA-2'))
 assert a.put('/api/kiosks/QA-1/settings',data={'card':{'cultureTerminalId':''}}).ok
 assert heartbeat()['settings']['card']['cultureTerminalId']=='TESTTEST02'
 assert a.put('/api/kiosks/QA-1/settings',data={'card':{'clearCultureTerminalId':True}}).ok
 reset=heartbeat()['settings']['card']
 assert reset['localTerminalId']=='TESTTEST03'
 assert reset['clearCultureTerminalId'] and not reset['cultureTerminalId']
 assert saved['screen']['idleSeconds']==20 and saved['screen']['resultSeconds']==3
 for bad in [{'localTerminalId':'testtest02','cultureTerminalId':'TESTTEST02'},{'localTerminalId':'0000000000'},{'cultureTerminalId':'0000000000'},{'cultureTerminalId':'abc'},{'cultureTerminalId':'TESTTEST02','clearCultureTerminalId':True},
             {'signatureMode':'bogus'},{'signatureMode':None},{'signatureMode':'screen'},
             {'mode':'niceDll','van':'NICE','signatureMode':'screen','zeroPayReader':'pad','zeroPay':{'merchant':'test','enabled':True}},
             {'zeroPayReader':'bogus'},{'zeroPayReader':'reader','mode':'niceVcat','van':'NICE','zeroPay':{'enabled':True,'merchant':'test'}},
             {'seoulPay':{'dealType':'TEST'},'zeroPay':{'dealType':'TEST'}},{'seoulPay':{'dealType':1}},{'seoulPay':{'dealType':'D1'}},{'zeroPay':{'dealType':'ZC'}},{'zeroPay':{'dealType':'!' }},{'seoulPay':{'enabled':True}},{'zeroPay':{'port':80}},{'seoulPay':{'port':8081.2}},{'zeroPay':{'merchant':'//host'}},{'seoulPay':{'key':'local-only'}},{'localCard':1},{'cultureSplit':'yes'}, {'mode':'niceDll','van':'KICC'}, {'vatPolicy':'guess'}, {'readerPort':'COM0'}, {'mode':'niceVcat','van':'KICC'}]:
  assert a.put('/api/kiosks/QA-1/settings',data={'card':bad}).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={
    'memberCard':{'input':'serial','mode':'reader','port':'COM1'},
    'printer':{'enabled':True,'connection':'serial','port':'COM1'}}).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={'card':{'signatureMode':'screen','zeroPayReader':'reader'}}).ok
 assert heartbeat()['settings']['card']['signatureMode']=='screen'
 for state,notice in [('setup','화면 서명 요청 · NICE 환경설정 확인'),('screen','화면 서명 설정 확인')]:
  reported=heartbeat()['settings']
  assert a.post('/api/kiosk/heartbeat',headers={'X-Device-Key':key},data={'kioskId':'QA-1','settings':reported,'devices':{'signature':state}}).ok
  page.locator('article[data-id="QA-1"]').get_by_text(notice,exact=True).wait_for(timeout=6000)
 for code,label in [('paperLow','용지 부족'),('paperEmpty','용지 소진'),('paperUnknown','용지 확인 불가'),('ok','정상')]:
  assert a.post('/api/kiosk/heartbeat',headers={'X-Device-Key':key},data={'kioskId':'QA-1','devices':{'printer':code}}).ok
  page.locator('article[data-id="QA-1"] .chips').get_by_text(label,exact=True).first.wait_for(timeout=6000)
 print('Paper sensor display, enrollment cancellation settings and key isolation OK')
 print('Operator console NICE VCAT signature preview, selection, isolation, report and validation OK')
 print('Operator console period limitation and restore to platform default OK')
 # Shared room photos are isolated from exits, ads, and terminal settings.
 photos='/api/room-photos'
 device='/api/kiosk/room-photos'
 assert a.get(device).status==401
 hdr={'X-Device-Key':key}
 assert a.get(device,headers=hdr).json()=={'version':'0','photos':{}}
 page.goto('/#/photos',wait_until='domcontentloaded')
 scope=page.get_by_label('사진 관리 층',exact=True)
 scope.wait_for()
 assert page.locator('.photo-row').count()==27
 assert page.locator('.photo-row img').count()==5
 page.get_by_label('사진 표시 상태').select_option('shown')
 page.locator('.photo-row img').first.wait_for()
 page.evaluate("()=>Promise.all([...document.querySelectorAll('.photo-row img')].map(i=>i.decode()))")
 for close in page.locator('.toast-x').all(): close.click()
 snap('photo-admin')
 page.get_by_label('사진 표시 상태').select_option('')
 scope.select_option('')
 assert page.locator('.photo-row').count()==82
 assert page.locator('.photo-row img').count()==18
 assert page.locator('.photo-row').filter(has_text='EPS').count()==0
 page.set_viewport_size({'width':390,'height':844})
 assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
 page.set_viewport_size({'width':1536,'height':1050})
 scope.select_option('1F')
 for rid in ['v2-2F-5','v2-3F-6','v2-B1-5','v2-1F-50','v2-1F-04','v3-1F-4']:
  assert a.put(photos+'/'+rid,data={'version':'0','action':'hide'}).status==400
 rid='v2-1F-4'
 for bad in ['broken','QUJD','/9j/2Q==']:
  assert a.put(photos+'/'+rid,data={'version':'0','action':'upload','image':bad}).status==400
 # Exercise a viewer-sized image through the console and device cache API.
 row=page.get_by_role('article',name='1F 세미나실',exact=True)
 row.get_by_text('사진 등록',exact=True).click()
 page.get_by_label('사진 파일').set_input_files('assets/room-comma.jpg')
 preview=page.get_by_alt_text('새 사진 미리보기')
 preview.wait_for()
 preview.evaluate("img=>img.decode()")
 assert preview.evaluate("img=>900<img.naturalWidth && img.naturalWidth<=1152")
 page.get_by_role('button',name='사진 저장').click()
 row.get_by_text('직접 등록',exact=True).wait_for(timeout=5000)
 saved=a.get(device,headers=hdr).json()
 assert len(saved['photos'])==1
 assert saved['version']==heartbeat()['roomPhotoVersion']==heartbeat('QA-2')['roomPhotoVersion']
 address=device+'/'+rid+'/'+saved['photos'][rid]
 assert a.get(address).status==401
 raw=a.get(address,headers=hdr)
 assert len(raw.body())<=96*1024
 assert raw.headers['content-type']=='image/jpeg' and hashlib.sha256(raw.body()).hexdigest().upper()==saved['photos'][rid]
 assert a.put(photos+'/'+rid,data={'version':'0','action':'reset'}).status==409
 row.get_by_text('사진 삭제',exact=True).click()
 page.locator('dialog').get_by_text('사진 삭제',exact=True).click()
 row.get_by_text('미등록',exact=True).wait_for()
 assert a.get(address,headers=hdr).status==404
 row=page.get_by_role('article',name='1F 멀티미디어실',exact=True)
 row.get_by_text('사진 숨기기',exact=True).click()
 page.locator('dialog').get_by_text('사진 숨기기',exact=True).click()
 row.get_by_text('숨김',exact=True).wait_for()
 assert a.get(device,headers=hdr).json()['photos']=={'v2-1F-11':''}
 row.get_by_text('기본 사진 복원',exact=True).click()
 page.locator('dialog').get_by_text('기본 사진 복원',exact=True).click()
 row.get_by_text('센터 기본',exact=True).wait_for()
 assert a.get(device,headers=hdr).json()['photos']=={}
 print('Room photo management, authenticated sync, hide, delete and restore OK')
 page.goto('/#/map',wait_until='domcontentloaded')
 page.set_default_timeout(30000)
 page.locator('.way-plan .fg-map').wait_for()
 def click(label): page.get_by_text(label,exact=True).first.click()
 page.get_by_label('키오스크 선택').select_option('QA-1')
 snap('editor')
 assert page.locator('.fg-route').count()==4
 assert page.locator('.fg-route animateMotion').count()==4
 click('복도 따라 연결')
 assert page.locator('.fg-route.selected').count()==1
 page.locator('.way-review input').check()
 click('출구 2');click('경유점 초기화')
 assert page.locator('.way-review input').is_disabled()
 assert page.locator('.fg-route.invalid animateMotion').count()==0
 click('복도 따라 연결')
 assert page.locator('.way-review input').is_enabled()
 click('출구 4');click('복도 따라 연결')
 page.locator('.way-review input').check()
 click('기기에 적용')
 with page.expect_response(lambda r:r.request.method=='PUT' and r.url.endswith('/settings'),timeout=10000) as response:
  click('저장하고 적용')
 assert response.value.ok,(response.value.status,response.value.text()[:180])
 page.locator('dialog').wait_for(state='hidden')
 data=heartbeat()['settings']['wayfinding']
 assert [i for i,r in enumerate(data['routes']) if r.get('verified')]==[0,3]
 assert data['routes'][0]['via'][-1]==[1082,939]
 (work/'route.json').write_text(json.dumps(data))
 second=page.evaluate('NarooMap.defaults()')
 second['point']=[1080,700]
 assert a.put('/api/kiosks/QA-2/settings',data={'wayfinding':second}).ok
 click('공통 출구 편집')
 click('출구 2')
 page.get_by_label('출구 이름').fill('로비 출구')
 page.get_by_label('출구 종류').select_option('exit')
 page.get_by_label('나가는 방향').select_option('4')
 click('출구 위치 변경')
 page.locator('.way-door[data-door="2"]').click()
 with page.expect_response(lambda r:r.request.method=='PUT' and r.url.endswith('/exit-plan'),timeout=10000) as res:
  click('모든 기기에 동기화');click('전체 기기에 적용')
 assert res.value.ok,res.value.text()[:160]
 page.locator('dialog').wait_for(state='hidden')
 # Confirm one receipt while a second device is still waiting to reconnect.
 received=heartbeat()['settings']
 ack=a.post('/api/kiosk/heartbeat',headers={'X-Device-Key':key},
     data={'kioskId':'QA-1','name':'검증 장치 QA-1','screen':'home','settings':received})
 assert ack.ok and not ack.json().get('settings')
 k=next(k for k in a.get('/api/kiosks').json() if k['kioskId']=='QA-1')
 assert not k['settingsPending']
 page.wait_for_timeout(3700)
 snap('common')
 shared=a.get('/api/exit-plan').json()
 assert shared['version']==1
 exits=shared['floors']['1F']
 assert exits[1]==dict(label='로비 출구',door=2,direction=4,kind='exit'),exits
 for id,point in [('QA-1',data['point']),('QA-2',second['point']),('QA-3',data['point'])]:
  w=heartbeat(id)['settings']['wayfinding']
  assert w['point']==point and w['shared']==shared,w
  if id=='QA-1':
   assert w['routes'][0]['verified'] and w['routes'][3]['verified']
   (work/'shared.json').write_text(json.dumps(w))
 def sync(v,items):return a.put('/api/exit-plan',data=dict(floor='1F',version=v,exits=items))
 assert sync(0,exits).status==409
 assert sync(1,[exits[0]]*4).status==400
 assert a.put('/api/kiosks/QA-1/settings',data={'wayfinding':data,'expectedExitVersion':0}).status==409
 assert a.put('/api/kiosks/QA-1/settings',data={'wayfinding':data,'expectedExitVersion':1}).ok
 assert heartbeat()['settings']['wayfinding']['routes'][0]['verified']
 exits[0]['door']=0
 assert sync(1,exits).ok
 now=heartbeat()['settings']['wayfinding']
 assert not now['routes'][0]['verified'] and now['routes'][3]['verified']
 click('기기별 위치 · 경로')
 click('현재 위치 변경')
 page.locator('.fg-map').click(position={'x':420,'y':300})
 assert not page.locator('.way-review input').is_checked()
 print('shared exits, offline sync, isolated origins, conflicts, route approvals OK')
 def release(ver,blob):
  return a.post('/api/releases',multipart={'kind':'web','version':ver,'file':{'name':'web.zip','mimeType':'application/zip','buffer':blob}})
 def deploy(rel,ids):
  res=a.post('/api/releases/'+rel['id']+'/deploy',data={'kioskIds':ids})
  assert res.ok,res.text()
 version=str(int(time.time()))
 valid=webzip()
 assert release(version,b'bad').status==400
 bad=io.BytesIO()
 with ZipFile(bad,'w') as z:z.writestr('../test.txt','no')
 assert release(version,bad.getvalue()).status==400
 assert release('..',valid).status==400
 incomplete=io.BytesIO()
 with ZipFile(io.BytesIO(valid)) as src,ZipFile(incomplete,'w',compression=ZIP_DEFLATED) as dst:
  for name in src.namelist():
   if name!='config/walking.js':dst.writestr(name,src.read(name))
 assert release(version,incomplete.getvalue()).status==400
 r=release('1.0.'+version,valid)
 assert r.ok,r.text()
 v1=r.json()
 assert release(v1['version'],valid).status==409
 assert a.post('/api/releases/'+v1['id']+'/deploy',data={}).status==400
 deploy(v1,None)
 v2=release('1.1.'+version,valid).json()
 deploy(v2,None)
 deploy(v1,['QA-1'])
 u=heartbeat()['updates'][0]
 assert u['id']==v1['id'] and heartbeat('QA-2')['updates'][0]['id']==v2['id']
 assert hashlib.sha256(a.get(u['url'],headers={'X-Device-Key':key}).body()).hexdigest()==u['sha256']==hashlib.sha256(valid).hexdigest()
 assert heartbeat(web=v1['version'])['updates']==[]
 assert a.post('/api/releases/'+v1['id']+'/pause',data={}).ok
 assert heartbeat()['updates']==[]
 deploy(v1,['QA-1'])
 heartbeat(web=v1['version'])
 heartbeat('QA-2',v2['version'])
 page.goto('/#/updates',wait_until='domcontentloaded')
 page.get_by_text('적용됨').first.wait_for()
 page.wait_for_timeout(3700)
 snap('updates')
 # Verify the actual installation ZIP separately when available.
 package=os.environ.get('KIOSK_APP_PACKAGE')
 if package:
  payload=Path(package).read_bytes()
  res=a.post('/api/releases',multipart={'kind':'app','version':'1.6.4','file':{'name':'app.zip','mimeType':'application/zip','buffer':payload}},timeout=100000)
  assert res.ok, res.text()[:200]
  app=res.json()
  deploy(app,['QA-2'])
  assert not any(x['kind']=='app' for x in heartbeat()['updates'])
  assert any(x['kind']=='app' and x['sha256']==hashlib.sha256(payload).hexdigest() for x in heartbeat('QA-2')['updates'])
  print('Windows application ZIP and target selection OK')
 def sync_payment(status,saved,sync='manual'):
  assert a.post('/api/kiosk/payments',headers={'X-Device-Key':key},data={
   'kioskId':'QA-1','localId':'voucher','memberSync':sync,'platform':True,'platformSaved':saved,'method':'제로페이','memberId':'UNIT',
   'amount':12000,'status':status,'item':'검증 강좌','receiptNo':'RECEIPT-UNIT'
  }).ok
 sync_payment('approved',False)
 page.goto('/#/payments',wait_until='domcontentloaded')
 page.locator('button').filter(has_text='수납 미확인').click(timeout=5000)
 page.get_by_text('통합플랫폼 수납 미확인 · 재결제 금지',exact=True).wait_for(timeout=5000)
 assert page.locator('tbody tr').count()==1
 sync_payment('approved',True)
 page.reload()
 page.get_by_text('통합플랫폼 수납 확인',exact=True).wait_for(timeout=5000)
 page.locator('button').filter(has_text='수납 미확인').click()
 assert page.locator('tbody tr').count()==0
 sync_payment('cancelled',True)
 page.reload()
 page.locator('button').filter(has_text='통합플랫폼 취소 필요').click(timeout=5000)
 page.get_by_text('짐어스 관리 프로그램에서 등록 취소',exact=True).wait_for(timeout=5000)
 assert page.get_by_text('통합플랫폼 수납 확인',exact=True).count()==0
 for state,label in [('waiting','나머지 승인 취소 대기'),('unconfirmed','수강 취소 미확인 · 짐어스 대조 필요'),('done','수강 취소 완료')]:
  sync_payment('cancelled',True,state)
  page.reload()
  page.get_by_text(label,exact=True).wait_for(timeout=6000)
  page.locator('button').filter(has_text='통합플랫폼 취소 필요').click()
  assert page.locator('tbody tr').count()==(0 if state=='done' else 1)
 print('Operator member settlement, unconfirmed and outstanding cancellation categories OK')
 assert a.post('/api/gymus/enrollments/cancel',data={}).status==503
 page.goto('/#/guestbook')
 page.get_by_role('button',name='연결 설정',exact=True).click(timeout=6000)
 page.get_by_role('button',name='토큰 새로 만들기').click()
 assert page.get_by_role('button',name='저장하고 연결 확인').is_visible()
 assert 'COMMA_BOOK_ID' in page.locator('pre.code-block').inner_text()
 assert 'COMMA_TOKEN' in page.locator('pre.code-block').inner_text()
 assert a.put('/api/integrations/google-sheets',data={'enabled':True,'webAppUrl':'https://example.invalid/exec','token':secrets.token_hex(20)}).status==400
 print('Disabled integration, Apps Script v3 settings, no live test rows OK')
 assert not errors,errors
 print('zip, target isolation, pause, resume, SHA256 and apply status OK')
 b.close()
