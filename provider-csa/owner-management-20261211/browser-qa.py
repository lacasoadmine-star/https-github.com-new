import asyncio,json,os,subprocess,time
from pathlib import Path
from playwright.async_api import async_playwright

ROOT=Path(__file__).resolve().parent
async def main():
 env={**os.environ,'SUPERWIN_CORE_BROWSER_QA':'1'}
 server=subprocess.Popen(['node',str(ROOT/'ui-server.mjs')],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 try:
  first=json.loads(server.stdout.readline());origin='http://127.0.0.1:'+str(first['port']);results=[];external=[]
  async with async_playwright()as pw:
   launch={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage']}
   if os.environ.get('SUPERWIN_CHROMIUM_EXECUTABLE'):launch['executable_path']=os.environ['SUPERWIN_CHROMIUM_EXECUTABLE']
   browser=await pw.chromium.launch(**launch)
   try:
    for role in ['guest','agent','owner']:
     for width in [320,390,430,1280]:
      context=await browser.new_context(viewport={'width':width,'height':900},is_mobile=width<700,has_touch=width<700)
      page=await context.new_page();page.set_default_timeout(10000);errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
      async def network(route):
       if route.request.url.startswith(origin+'/'):await route.continue_()
       else:external.append(route.request.url.split('?')[0]);await route.abort()
      await page.route('**/*',network)
      response=await page.goto(origin+'/?role='+role,wait_until='domcontentloaded')
      await page.wait_for_selector('.aw-login-page'if role=='guest'else'.aw-app')
      await page.wait_for_timeout(150)
      if role=='guest':
       assert await page.get_by_text('Welcome Back!',exact=True).count()==1
       assert await page.locator('input[type=password]').count()==1
       assert await page.locator('[data-management]').count()==0
      else:
       await page.locator('.aw-mobile-menu'if width<700 else '[aria-label="Expand navigation"]').click()
       count=await page.locator('[data-management]').count()
       assert count>0 if role=='owner'else count==0
       await page.locator('.aw-drawer-close'if width<700 else '[aria-label="Collapse navigation"]').click()
      views=['login']if role=='guest'else(['agents','payment-reviews','bet-history','requests']if role=='agent'else['agents','players','owner-center','owner-overview','owner-gateway','owner-audit','owner-activity','owner-accounts','owner-permissions','payment-reviews','bet-history','requests','history','transactions','performance'])
      for view in views:
       if view!='login':
        await page.evaluate('(view)=>location.hash="page="+view',view)
        await page.wait_for_timeout(180)
       metrics=await page.evaluate('''()=>({roots:document.querySelectorAll('#root').length,workspaces:document.querySelectorAll('.aw-app').length,logins:document.querySelectorAll('.aw-login-page').length,dialogs:document.querySelectorAll('dialog[open]').length,horizontalOverflow:document.documentElement.scrollWidth>innerWidth+1,undefinedText:/\\bundefined\\b/.test(document.body.innerText)})''')
       assert metrics['roots']==1 and not metrics['horizontalOverflow']and not metrics['undefinedText'],(role,width,view,metrics)
       assert metrics['workspaces']==(0 if role=='guest'else 1)
       assert not errors,(role,width,view,errors)
       results.append({'role':role,'width':width,'view':view,**metrics,'pageErrors':list(errors)})
       if width==390 and view in ['login','agents','owner-overview','owner-gateway','payment-reviews','owner-permissions','history','transactions','performance']:
        destination=Path(os.environ.get('SUPERWIN_CORE_SCREENSHOT_DIR','/tmp/superwin-core-browser'))
        destination.mkdir(parents=True,exist_ok=True);await page.screenshot(path=str(destination/(role+'-'+view+'.png')),full_page=True)
      if role=='owner':
       await page.evaluate('location.hash="page=transactions"')
       await page.get_by_role('button',name='Totals',exact=True).click()
       await page.get_by_text('631.00',exact=True).wait_for()
       await page.get_by_role('button',name='Date range',exact=True).click()
       await page.get_by_role('dialog',name='Date range').wait_for()
       await page.get_by_role('button',name='OK',exact=True).click()
       await page.get_by_role('button',name='Open fixture-transfer',exact=True).click()
       await page.get_by_text('View Transaction',exact=True).wait_for()
       await page.get_by_text('30.00',exact=False).wait_for()
       await page.get_by_role('dialog',name='View Transaction').get_by_role('button',name='Close',exact=True).click()
       await page.get_by_role('dialog',name='View Transaction').wait_for(state='hidden')
       await page.evaluate('location.hash="page=history"')
       await page.get_by_role('button',name='Open fixture-payment',exact=True).click()
       await page.get_by_text('Full View',exact=True).wait_for()
       await page.get_by_role('tab',name='EPOS Info',exact=True).click()
       await page.get_by_text('Fixture address',exact=True).wait_for()
       assert not errors,(width,errors)
      await context.close()
   finally:await browser.close()
  assert not external,{'unexpectedExternalRequests':external}
  import urllib.request
  with urllib.request.urlopen(origin+'/__health')as response:health=json.load(response)
  assert health['writes']==0,health
  evidence={'fixtureOnly':True,'checks':results,'viewChecks':len(results),'unexpectedExternalRequests':external,'writes':health['writes'],'productionFinancialWrites':0}
  (ROOT/'evidence').mkdir(exist_ok=True);(ROOT/'evidence/browser-layout.json').write_text(json.dumps(evidence,indent=2)+'\n')
  print(json.dumps({'viewChecks':len(results),'allLayoutsPassed':True,'unexpectedExternalRequests':len(external),'writes':health['writes']}))
 finally:
  server.terminate()
  try:server.wait(timeout=5)
  except subprocess.TimeoutExpired:server.kill();server.wait()

asyncio.run(main())
