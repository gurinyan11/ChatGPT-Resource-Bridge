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
 import json, time
 import shutil
 addon=pathlib.Path(tmp)/'instrumented'
 shutil.copytree(pathlib.Path(os.environ.get("RB_TEST_EXT",P/'extension')),addon)
 # Only the test copy mirrors the closed shadow button text to a fixture attribute.
 content=addon/'content.js'
 content.write_text(content.read_text().replace("button.disabled =", "host.setAttribute('data-test',button.textContent); button.disabled ="))
 # Firefox's own tab API opens the popup in a background test tab.
 manifest=json.loads((addon/'manifest.json').read_text())
 manifest['web_accessible_resources']=[{'resources':['settings-test.html'],'matches':['https://chatgpt.com/*']}]
 # Playwright cannot operate Firefox's native permission prompt. Stub only
 # that dialog's decision in this temporary copy, not the production ZIP.
 access=addon/'access.js'
 access.write_text("let simulated;\n"+access.read_text().replace('await browser.permissions.getAll()', '(simulated ?? await browser.permissions.getAll())'))
 (addon/'permission-test.js').write_text('''
 const simulate = on => browser.runtime.sendMessage({type:"simulate",on});
 ''')
 settingsPage=(addon/'popup.html').read_text().replace('<script defer src="popup.js">','<script defer src="permission-test.js"></script><script defer src="settings-test.js">')
 (addon/'settings-test.html').write_text(settingsPage)
 (addon/'settings-test.js').write_text((addon/'popup.js').read_text().replace('browser.permissions.request(permission)','simulate(true)').replace('browser.permissions.remove(permission)','simulate(false)'))

 manifest['background']['scripts'].append('testbg.js')
 manifest['content_scripts'][0]['js'].append('trigger.js')
 (addon/'manifest.json').write_text(json.dumps(manifest))
 (addon/'testbg.js').write_text('''
 browser.runtime.onMessage.addListener((msg,sender)=>{
   if (msg.type==='simulate'){
    simulated={data_collection:msg.on ? ["websiteContent"] : []};
    return syncConsent();
   }
   if (msg.test === 'open') browser.tabs.create({url:browser.runtime.getURL('popup.html')+'?source='+sender.tab.id,active:false});
 });
 ''')
 (addon/'trigger.js').write_text('''
 window.addEventListener('rb-grant',()=>{
   const f=document.createElement('iframe');
   f.src=browser.runtime.getURL('settings-test.html');
   f.style.cssText='position:fixed;left:0;top:0;width:380px;height:250px;z-index:999';
   document.body.append(f);
 });
 window.addEventListener('rb-test',()=>browser.runtime.sendMessage({test:'open'}));
 browser.runtime.onMessage.addListener(msg=>{
   if (msg.test === 'report') document.documentElement.dataset.report=msg.value;
 });
 ''')
 popupfile=addon/'popup.html'
 popupfile.write_text(popupfile.read_text().replace('</body>','<script src="driver.js"></script></body>'))
 (addon/'driver.js').write_text('''
 const source=Number(new URL(location.href).searchParams.get('source'));
 const output=document.getElementById('result');
 const box=document.getElementById('show');
 const report=value=>browser.tabs.sendMessage(source,{test:'report',value});
 const start=Date.now();
 const t=setInterval(()=>{
  if(output.innerText.includes("残75%")){
   clearInterval(t);
   report(document.getElementById('outcome').textContent);
   return;
  }
  if(output.innerText.includes("残100%") || Date.now()-start>4000){
   clearInterval(t);
   report(output.innerText);
   box.click();
   setTimeout(()=>box.click(),1500);
  }
 },150);
 ''')
 res=subprocess.check_output(['node','--input-type=module','-e',installer,REMOTE.as_uri(),str(port),str(addon)],text=True,timeout=15)
 print('Installed',b.browser.version,res)
 page=b.pages[0]
 calls=[]
 state={'used':48,'mode':'ok','delta':2700}
 def mock(route):
  r=route.request
  path=r.url.removeprefix('https://chatgpt.com')
  calls.append((r.method,path))
  if path in ['/c/test','/settings']:
   route.fulfill(content_type='text/html',body="""<!DOCTYPE html><html lang="ja"><meta charset="utf-8"><body style="background:black;color:white;margin:0">
   <div style="position:fixed;bottom:0;left:10px;right:10px">
   <form style="padding:20px;background:#252525;border-radius:24px"><div contenteditable="true" id="prompt-textarea">試験中</div><button>送信</button></form></div></body></html>""")
  elif path=='/api/auth/session':
   route.fulfill(json={'accessToken':'TEST-ONLY','account':{'id':'test-account'}})
  elif path=='/backend-api/wham/usage':
   assert r.headers.get('authorization')=='Bearer TEST-ONLY'
   assert r.headers.get('chatgpt-account-id')=='test-account'
   if state['mode']=='bad':
    route.fulfill(status=500,body='test-only')
   else:
    route.fulfill(json={'plan_type':'plus','rate_limit':{
     'primary_window':{'limit_window_seconds':18000,'used_percent':state['used'],'reset_after_seconds':state['delta']},
     'secondary_window':{'limit_window_seconds':604800,'used_percent':19,'reset_at':int(time.time())+100000}},
     'additional_rate_limits':[{'rate_limit':{'primary_window':{'limit_window_seconds':18000,'used_percent':98}}}]})
  else:route.abort()
 page.route('**/*',mock)
 page.goto('https://chatgpt.com/c/test')
 host=page.locator('#fxgpt-resource-bridge')
 host.wait_for()
 page.wait_for_timeout(450)
 def label():
  return host.get_attribute('data-test') or ''
 print(label(),calls)
 assert '残52%' in label() and 'あと45分' in label() and '残81%' in label()
 state['mode']='bad'
 host.tap()
 page.wait_for_timeout(450)
 print(label())
 assert '取得不能' in label() and '52%' not in label()
 state.update(mode='ok',used=80,delta=2)
 host.tap()
 page.wait_for_timeout(400)
 assert '残20%' in label()
 state.update(used=0,delta=17000)
 page.wait_for_timeout(2200)
 assert '残100%' in label()
 page.evaluate("document.querySelector('form').outerHTML=document.querySelector('form').outerHTML; document.querySelector('#fxgpt-resource-bridge').remove()")
 host.wait_for()
 assert host.count()==1 and page.locator('#prompt-textarea').text_content()=='試験中'
 assert all(m=='GET' and p in ['/favicon.ico','/c/test','/api/auth/session','/backend-api/wham/usage'] for m,p in calls),calls
 print('PASS: login, quota, touch, invalidation, rollover, SPA, composer and requests')
 page.evaluate("window.dispatchEvent(new Event('rb-test'))")
 page.wait_for_function('document.documentElement.dataset.report',timeout=10000) 
 details=page.evaluate('document.documentElement.dataset.report')
 print(details)
 assert '残100%' in details and '追加枠 1' in details and '残2%' in details and '残81%' in details
 assert 'TEST-ONLY' not in details and 'test-account' not in details
 host.wait_for(state='detached')
 host.wait_for()
 print('PASS: popup, extra quotas, display OFF/ON')
 js=page.evaluate
 js('''() => {
   const form=document.querySelector("form");
   form.querySelector('button').dataset.testid="send-button";
   window.sent=[];
   form.addEventListener("submit",e=>{
    e.preventDefault();
    const ed=document.querySelector('#prompt-textarea');
    sent.push(window.pmText ? pmText() : (ed.value ?? ed.innerText));
   });
 }''')
 send=page.locator('[data-testid="send-button"]')
 send.tap()
 assert js('sent.join("")')=='試験中'
 js("window.dispatchEvent(new Event('rb-grant'))")
 page.wait_for_timeout(500)
 settings=page.frame_locator('iframe')
 grant=settings.locator('#attach')
 grant.wait_for()
 print('ready',grant.is_enabled())
 grant.check()
 page.bring_to_front()
 page.wait_for_timeout(650)
 print('consent:',settings.locator('#consent').inner_text(),grant.is_checked(),label())
 assert '付加ON' in label()
 send.tap()
 print('text:',js('sent.at(-1)'))
 assert js('sent.length')==2 and js('sent.at(-1)').startswith('試験中\n\n[Resource Bridge: 5時間枠残100%')
 send.tap()
 assert js('sent.length')==3 and js('sent.at(-1)')==js('sent.at(-2)')
 print('PASS: opt-in, trusted click and submit, retry without duplicate')
 js("document.querySelector('#prompt-textarea').textContent='   '")
 send.tap()
 assert not js('sent.at(-1)').strip()
 js("document.querySelector('#prompt-textarea').outerHTML='<textarea id=prompt-textarea>日本語の質問</textarea>'")
 ed=page.locator('#prompt-textarea')
 ed.focus()
 page.keyboard.press('Shift+Enter')
 assert 'Resource Bridge' not in ed.input_value()
 js("document.querySelector('#prompt-textarea').dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}))")
 send.tap()
 assert 'Resource Bridge' not in js('sent.at(-1)')
 js("document.querySelector('#prompt-textarea').dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}))")
 state['mode']='bad'
 host.tap()
 page.wait_for_timeout(400)
 ed.fill('日本語の質問')
 send.tap()
 assert js('sent.at(-1)')=='日本語の質問\n\n[Resource Bridge: 残量取得不能]'
 state.update(mode='ok',used=25)
 host.tap()
 page.wait_for_timeout(400)
 send.tap()
 assert js('sent.at(-1)').startswith('日本語の質問\n\n[Resource Bridge: 5時間枠残75%') and '不能' not in js('sent.at(-1)')
 ed.fill('Enterの送信テスト')
 js('''document.querySelector('#prompt-textarea').addEventListener('keydown', e => {
 if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); e.target.form.requestSubmit(); }
 })''')
 before=js('sent.length')
 page.keyboard.press('Enter')
 assert js('sent.length')==before+1 and js('sent.at(-1)').startswith('Enterの送信テスト\n\n[Resource Bridge:')
 ed.fill('停止操作')
 js('''const stop=document.createElement("button");
 stop.type="button";stop.dataset.testid="stop-button";stop.id="composer-submit-button";
 stop.textContent="停止";document.querySelector("form").append(stop);''')
 page.locator('[data-testid="stop-button"]').tap()
 assert ed.input_value()=='停止操作' and js('sent.length')==before+1
 print('PASS: Enter via form submit, stop button')
 settings.locator('#show').uncheck()
 page.bring_to_front()
 host.wait_for(state='detached')
 print('PASS: blank, textarea, composition, newline, failure, re-fetch')
 js("document.querySelector('#prompt-textarea').outerHTML='<div id=prompt-textarea>先頭の文章</div>'")
 bundle=pathlib.Path(tmp)/'pm-bundle.js'
 env=dict(os.environ,NODE_PATH=str(EXTPATH.parent))
 subprocess.run([str(EXTPATH.parent/'.bin/esbuild'),str(P/'tests/pm-entry.js'),'--bundle','--outfile='+str(bundle)],check=True,env=env)
 page.add_script_tag(path=str(bundle))
 js("usePM()")
 ed.focus()
 page.keyboard.press('Control+a')
 send.tap()
 print('ProseMirror submission',js('sent.at(-1)'))
 assert js('sent.at(-1)').startswith('先頭の文章\n続きの文章\n\n[Resource Bridge: 5時間枠残75%')
 assert js('sent.at(-1)').count('[Resource Bridge:')==1
 assert '週間枠残81%' in js('sent.at(-1)')
 # Mobile-like button handling. Read PM state at pointerup or a click
 # before the form's submit event. Keep the actual display OFF.
 js('''() => {
   document.querySelector('[data-testid="stop-button"]').remove();
   const btn=document.querySelector('[data-testid="send-button"]');
   btn.type="button";
   btn.id="composer-submit-button";
   btn.innerHTML='<svg width="32" height="24"><rect width="32" height="24"/></svg>';
   window.capture=[];
   btn.addEventListener("pointerup",()=>capture.push(pmText()));
   btn.addEventListener("click",()=>capture.push(pmText()));
 }''')
 def newDraft():
  js('''() => {
   document.querySelector('#prompt-textarea').outerHTML='<div id="prompt-textarea">テスト用の文章です。</div>';
   usePM();
  }''')
  ed.focus()
 arrow=page.locator('#composer-submit-button rect')
 newDraft()
 arrow.tap()
 js('''document.getElementById('composer-submit-button').removeAttribute('data-testid')''')
 newDraft()
 arrow.tap()
 flags=js('capture.map(s=>s.includes("[Resource Bridge:"))')
 print('Mobile: normal pointerup/click, id-only pointerup/click',flags)
 assert flags==[True]*4
 assert js('capture.every(s=>s.split("[Resource Bridge:").length===2)')
 js('''document.getElementById('composer-submit-button').dataset.testid='send-button' ''')
 newDraft()
 box=arrow.bounding_box()
 page.mouse.move(box['x']+10,box['y']+10)
 page.mouse.down()
 page.mouse.move(12,360)
 page.mouse.up()
 page.wait_for_timeout(850)
 print('after cancel',js('document.querySelector("#prompt-textarea").outerHTML'))
 assert js('pmText()')=='テスト用の文章です。\n続きの文章',js('pmText()')
 print('PASS: cancelled pointer restores draft')
 js("delete document.documentElement.dataset.report; window.dispatchEvent(new Event('rb-test'))")
 page.wait_for_function('document.documentElement.dataset.report',timeout=10000)
 diagnostic=js('document.documentElement.dataset.report')
 assert 'タップ取消・付加を解除' in diagnostic,diagnostic
 print('PASS: last outcome in popup')
 js('''const btn=document.getElementById('composer-submit-button');btn.replaceWith(btn.cloneNode(true));document.getElementById('composer-submit-button').type="submit" ''')
 grant.uncheck()
 page.bring_to_front()
 page.wait_for_timeout(350)
 js("window.pmText=null;document.querySelector('#prompt-textarea').outerHTML='<textarea id=prompt-textarea>解除後</textarea>'")
 send.tap()
 assert js('sent.at(-1)')=='解除後'
 print('PASS: ProseMirror state, selection intact, hidden bar, permission revoked')
 b.close()
