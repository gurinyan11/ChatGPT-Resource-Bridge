"""Real temporary Firefox extension; all site requests use a local HTML fixture."""
from playwright.sync_api import sync_playwright
import os,pathlib,tempfile,subprocess,socket
P=pathlib.Path(__file__).resolve().parents[1]
EXTPATH=pathlib.Path(os.environ.get('WEB_EXT_MODULE',P/'node_modules/web-ext')).resolve()
REMOTE=EXTPATH/'lib/firefox/remote.js'
with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
 with socket.socket() as s:
  s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 prefs={'devtools.debugger.remote-enabled':True,'devtools.debugger.prompt-connection':False,'devtools.chrome.enabled':True,'devtools.debugger.force-local':True}
 b=pw.firefox.launch_persistent_context(tmp,args=['--start-debugger-server',str(port)],firefox_user_prefs=prefs,viewport={'width':400,'height':820},has_touch=True,color_scheme='dark')
 b.set_default_timeout(4800)
 installer="""const {connect}=await import(process.argv[1]); const remote=await connect(+process.argv[2]);
 try {const res=await remote.installTemporaryAddon(process.argv[3],false);
 const addon=await remote.getInstalledAddon(res.addon.id);console.log(addon.manifestURL);} finally {remote.disconnect()}"""
 import zipfile
 def install(path):
  subprocess.check_output(['node','--input-type=module','-e',installer,REMOTE.as_uri(),str(port),str(path)],text=True,timeout=15)
  page.wait_for_timeout(900)
 page=b.pages[0]
 calls=[]
 def mock(route):
  path=route.request.url.removeprefix('https://chatgpt.com')
  calls.append(path)
  if path=='/c/fixture':
   route.fulfill(content_type='text/html',body="""<!doctype html><html lang="ja"><meta charset="utf-8"><body style="background:black">
    <div id="meter">123456</div><form><div contenteditable="true" id="prompt-textarea">下書き</div></form></body></html>""")
  elif path=='/api/auth/session':
   route.fulfill(json={'accessToken':'TEST-ONLY','account':{'id':'test'}})
  elif path=='/backend-api/wham/usage':
   route.fulfill(json={'rate_limit':{'primary_window':{'limit_window_seconds':18000,'used_percent':30+calls.count(path),'reset_after_seconds':15000},
     'secondary_window':{'limit_window_seconds':604800,'used_percent':33}}})
  else:route.abort()
 page.route('**/*',mock)
 bars=page.locator('div#fxgpt-resource-bridge')
 def count(tag):
  print(tag,bars.count(),calls.count('/backend-api/wham/usage'))
  return bars.count()
 old=[]
 for tag in ('0.1.0','0.2.0'):
  dest=pathlib.Path(tmp)/tag
  with zipfile.ZipFile(pathlib.Path(os.environ.get('RB_ARCHIVES_DIR',P.parent))/f'ChatGPT-Resource-Bridge-v{tag}-AMO.zip') as z:
   z.extractall(dest)
  old.append(dest)
 install(old[0])
 page.goto('https://chatgpt.com/c/fixture')
 bars.wait_for()
 assert count('0.1.0')==1
 install(old[1])
 assert count('0.2.0')==2
 install(P/'extension')
 assert count('0.2.4')==1
 assert bars.get_attribute('data-rb-version')=='0.2.4'
 before=calls.count('/backend-api/wham/usage')
 bars.tap()
 page.wait_for_timeout(500)
 assert calls.count('/backend-api/wham/usage')==before+1
 assert page.locator('#meter').inner_text()=='123456'
 assert page.locator('#prompt-textarea').inner_text()=='下書き'
 install(P/'extension')
 assert count('0.2.4 reinstall')==1
 b.close()
