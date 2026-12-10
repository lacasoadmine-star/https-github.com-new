"""Real Chromium top-level navigation after a real mocked-provider502. No production network."""
import asyncio,json,os,ssl,subprocess,urllib.request
from pathlib import Path
from playwright.async_api import async_playwright
HERE=Path(__file__).resolve().parent
async def main():
 proc=subprocess.Popen(['node',str(HERE/'browser-fixture-server.mjs')],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=os.environ.copy())
 try:
  config=json.loads(proc.stdout.readline());origin=config['origin'];base='https://127.0.0.1:'+str(config['port'])
  def counts():return json.load(urllib.request.urlopen(base+'/counts',context=ssl._create_unverified_context()))
  results=[]
  async with async_playwright()as p:
   executable=os.environ.get('CHROMIUM_PATH')or('/usr/bin/chromium'if Path('/usr/bin/chromium').exists()else None)
   browser=await p.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP superwinn.net 127.0.0.1,MAP * ~NOTFOUND'])
   try:
    for width in[320,390,1280]:
     context=await browser.new_context(viewport={'width':width,'height':900},is_mobile=width<700,has_touch=width<700,ignore_https_errors=True)
     await context.add_cookies([{'name':'sw_session','value':'a'*64,'url':origin,'secure':True,'httpOnly':True}])
     page=await context.new_page();errors=[];documents=[]
     page.on('pageerror',lambda error:errors.append(str(error)))
     page.on('request',lambda r:documents.append({'method':r.method,'path':r.url.split('?')[0]})if r.is_navigation_request()and r.frame==page.main_frame else None)
     before=await asyncio.to_thread(counts);await page.goto(origin+'/',wait_until='domcontentloaded');await page.get_by_role('button',name='Play fixture').click()
     await page.locator('section[data-sw-launch-notice="1"]').wait_for();assert page.url==origin+'/?view=games',page.url
     metrics=await page.evaluate('''()=>({roots:document.querySelectorAll('#root').length,notices:document.querySelectorAll('section[data-sw-launch-notice="1"]').length,dialogs:document.querySelectorAll('dialog[open],iframe').length,overflow:document.documentElement.scrollWidth>innerWidth+1,position:getComputedStyle(document.querySelector('section[data-sw-launch-notice="1"]')).position,whiteFailure:document.body.innerText.includes('Game unavailable')})''')
     assert metrics=={'roots':1,'notices':1,'dialogs':0,'overflow':False,'position':'static','whiteFailure':False},metrics
     await page.get_by_role('button',name='Dismiss game message').click();assert await page.locator('section[data-sw-launch-notice="1"]').count()==0
     await page.reload(wait_until='domcontentloaded');assert await page.locator('section[data-sw-launch-notice="1"]').count()==0
     after=await asyncio.to_thread(counts);assert all(after[k]-before[k]==(0 if k=='moneyWrites'else 1)for k in before),(before,after)
     cookies=await context.cookies();assert next(c['value']for c in cookies if c['name']=='sw_session')=='a'*64;assert not any(c['name']=='__Host-sw_play_launch_notice'for c in cookies)
     assert len([d for d in documents if d['method']=='POST'])==1,documents;assert not errors,errors
     results.append({'width':width,**metrics,'oneProviderPost':True,'authCookieUnchanged':True,'noticeCleared':True,'reloadReplayedLaunch':False,'pageErrors':len(errors)})
     await context.close()
   finally:await browser.close()
  evidence={'fixtureOnly':True,'viewports':results,'productionAccountsCreated':0,'productionWagers':0,'counts':await asyncio.to_thread(counts)}
  (HERE/'evidence').mkdir(exist_ok=True);(HERE/'evidence/browser-recovery.json').write_text(json.dumps(evidence,indent=2)+'\n');print(json.dumps(evidence))
 finally:
  proc.terminate()
  try:proc.wait(timeout=15)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
asyncio.run(main())
