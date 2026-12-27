"""프로젝트 루트에서 실행. 임시 데이터 폴더와 임의의 로컬 포트를 쓴다."""
import os,secrets,socket,subprocess,sys,tempfile,time,urllib.request
from pathlib import Path

root=Path(__file__).resolve().parents[1]
os.chdir(root)
subprocess.run(['node','tests/plan.cjs'],check=True)
subprocess.run(['node','tests/walking.cjs'],check=True)
subprocess.run(['node','tests/guide.cjs'],check=True)
subprocess.run(['node','tests/comma.cjs'],check=True)
subprocess.run(['dotnet','run','--project','tests/platform','-c','Release'],check=True)
subprocess.run(['dotnet','build','server','-c','Release'],check=True)
subprocess.run(['dotnet','run','--project','tests/cancellation','-c','Release'],check=True)
subprocess.run(['dotnet','run','--project','tests/schedule','-c','Release'],check=True)
with tempfile.TemporaryDirectory() as tmp:
 folder=Path(os.getenv('KIOSK_TEST_DIR') or tmp).resolve()
 folder.mkdir(parents=True,exist_ok=True)
 with socket.socket() as sock:
  sock.bind(('127.0.0.1',0))
  url=f'http://127.0.0.1:{sock.getsockname()[1]}'
 env=dict(os.environ,KIOSK_TEST_DIR=str(folder),KIOSK_TEST_URL=url,Kiosk__AdminPassword=secrets.token_hex(20),
          Kiosk__DeviceKey=secrets.token_hex(20),Kiosk__EngineerPassword=secrets.token_hex(20),KIOSK_TEST_NEXT=secrets.token_hex(20),Kiosk__DataFolder=tmp)
 app=subprocess.Popen(['dotnet','server/bin/Release/net10.0/MapoKiosk.Server.dll','--urls',url],
                      env=env,stdout=subprocess.DEVNULL)
 try:
  for _ in range(450):
   if app.poll() is not None:raise RuntimeError('서버 실행 실패')
   try:
    with urllib.request.urlopen(url,timeout=1):break
   except OSError:time.sleep(.2)
  else: raise RuntimeError('관리 서버 준비 시간 초과')
  for test in ['console','guide','kiosk','buttons']:
   subprocess.run([sys.executable,'-u',f'tests/{test}.py'],check=True,env=env)
 finally:
  app.terminate()
  app.wait(timeout=15)
