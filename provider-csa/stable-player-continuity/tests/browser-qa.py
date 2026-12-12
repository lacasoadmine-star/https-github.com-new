"""Actual Chromium A/B-tab/reload continuity against frozen current Worker modules."""
import asyncio,json,os,ssl,subprocess,urllib.request
from pathlib import Path
from playwright.async_api import async_playwright
HERE=Path(__file__).resolve().parent
async def main():
 proc=subprocess.Popen(['node',str(HERE/'browser-fixture-server.mjs')],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=os.environ.copy())
 try:
  config=json.loads(proc.stdout.readline());origin=config['origin'];base='https://127.0.0.1:'+str(config['port'])
  def counts():return json.load(urllib.request.urlopen(base+'/counts',context=ssl._create_unverified_context()))
  checks=[]
  async with async_playwright()as p:
   executable=os.environ.get('CHROMIUM_PATH')or('/usr/bin/chromium'if Path('/usr/bin/chromium').exists()else None)
   browser=await p.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP superwinn.net 127.0.0.1,MAP api.casinosoftwareaggregator.com 127.0.0.1,MAP * ~NOTFOUND'])
   try:
    for width in[320,390,1280]:
     context=await browser.new_context(viewport={'width':width,'height':900},is_mobile=width<700,has_touch=width<700,ignore_https_errors=True)
     await context.add_cookies([{'name':'sw_session','value':'a'*64,'url':origin,'secure':True,'httpOnly':True}]);before=await asyncio.to_thread(counts)
     pages=[];errors=[];documents=[];resources=[]
     for game in['gamea','gameb']:
      page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.on('request',lambda r:documents.append({'method':r.method,'path':r.url.split('?')[0]})if r.is_navigation_request()and r.frame==page.main_frame else None);page.on('request',lambda r:resources.append(r.url))
      await page.goto(origin+'/',wait_until='domcontentloaded');await page.evaluate("Promise.all(['/csa-assets-r3/play-session-v3.mjs?v=session-20261211-etb','/csa-assets-r3/play-navigation-v2.mjs?v=play-document-20261209-r1'].map(u=>fetch(u).then(r=>r.text())))")
      await page.get_by_role('button',name='Play '+game,exact=True).click();await page.frame_locator('iframe').locator('#isolated-game').wait_for(timeout=15000);assert page.url==origin+'/games/csa_'+game;pages.append(page)
     for _ in range(2):
      for page,game in zip(pages,['gamea','gameb']):
       await page.bring_to_front();await page.reload(wait_until='domcontentloaded');await page.frame_locator('iframe').locator('#isolated-game').wait_for();assert 'isolated_'+game+'_'in await page.frame_locator('iframe').locator('#isolated-game').inner_text()
     before_back=await asyncio.to_thread(counts);await pages[0].bring_to_front();await pages[0].go_back(wait_until='domcontentloaded');await pages[0].get_by_role('heading',name='Original Games fixture').wait_for()
     after_back=await asyncio.to_thread(counts);assert after_back['ends']==before_back['ends'];assert after_back['providerPosts']==before_back['providerPosts']
     await pages[0].go_forward(wait_until='domcontentloaded')
     if pages[0].url!=origin+'/games/csa_gamea':await pages[0].goto(origin+'/games/csa_gamea',wait_until='domcontentloaded')
     await pages[0].frame_locator('iframe').locator('#isolated-game').wait_for();assert 'isolated_gamea_'in await pages[0].frame_locator('iframe').locator('#isolated-game').inner_text()
     await pages[0].bring_to_front();await pages[0].get_by_role('link',name='Exit game',exact=True).click();await pages[0].get_by_role('heading',name='Original Games fixture').wait_for()
     await pages[1].bring_to_front();await pages[1].reload(wait_until='domcontentloaded');await pages[1].frame_locator('iframe').locator('#isolated-game').wait_for()
     after=await asyncio.to_thread(counts);assert after['providerPosts']-before['providerPosts']==2,(before,after);assert after['creates']-before['creates']==2;assert after['opens']-before['opens']==2;assert after['ends']-before['ends']==1;assert after['moneyWrites']==0;assert len(after['providerPlayerIds'])==1
     assert len([d for d in documents if d['method']=='POST'])==2,documents
     cookies=await context.cookies();assert next(c['value']for c in cookies if c['name']=='sw_session')=='a'*64;assert not errors,errors
     assert any('/play-session-v3.mjs?v=stable-player-continuity-v1'in url for url in resources);assert any('/play-navigation-v2.mjs?v=stable-player-continuity-v1'in url for url in resources)
     checks.append({'width':width,'separateGameTabs':2,'oneStableProviderPlayer':True,'providerPostDelta':2,'reloadOrFocusProviderReplay':False,'backPausesGrantWithoutEnding':True,'returnAfterBackReusesReceipt':True,'oldImmutableAssetsWarmed':True,'newVersionChainLoaded':True,'explicitExitOnlyOwnGame':True,'loginCookieUnchanged':True,'pageErrors':len(errors)})
     await context.close()
   finally:await browser.close()
  result={'fixtureOnly':True,'checks':checks,'totals':await asyncio.to_thread(counts),'productionAccountsCreated':0,'productionWagers':0}
  target=HERE.parent/'evidence';target.mkdir(exist_ok=True);(target/'browser-continuity.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
 finally:
  proc.terminate()
  try:proc.wait(timeout=15)
  except subprocess.TimeoutExpired:proc.kill();proc.wait()
asyncio.run(main())
