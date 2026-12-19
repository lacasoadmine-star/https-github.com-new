"""Loopback-only layout/touch checks. UI responses are isolated fixtures;
canonical PostgreSQL creation/idempotency are tested separately in creation.test.
"""
import asyncio,json,os,subprocess
from pathlib import Path
from playwright.async_api import async_playwright
ROOT=Path(__file__).resolve().parent
async def main():
 env={**os.environ,'SUPERWIN_CORE_BROWSER_QA':'1','SUPERWIN_AGENT_CREATION_UI_QA':'1'}
 proc=subprocess.Popen(['node',str(ROOT/'../owner-management-20261211/ui-server.mjs')],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
 try:
  origin='http://127.0.0.1:'+str(json.loads(proc.stdout.readline())['port']);checks=[]
  async with async_playwright()as pw:
   options={'headless':True,'args':['--no-sandbox','--disable-dev-shm-usage']}
   if env.get('SUPERWIN_CHROMIUM_EXECUTABLE'):options['executable_path']=env['SUPERWIN_CHROMIUM_EXECUTABLE']
   browser=await pw.chromium.launch(**options)
   try:
    for role in ['owner','master_agent','super_agent','agent']:
     for width in [320,390,430,1280]:
      context=await browser.new_context(viewport={'width':width,'height':900},is_mobile=width<700,has_touch=width<700)
      page=await context.new_page();errors=[];posts=[];page.on('pageerror',lambda e:errors.append(str(e)))
      async def network(route):
       assert route.request.url.startswith(origin+'/'),route.request.url
       if route.request.method=='POST':posts.append(route.request.url)
       await route.continue_()
      await page.route('**/*',network)
      await page.goto(origin+'/?role='+role,wait_until='domcontentloaded')
      await page.get_by_role('button',name='Create',exact=True).wait_for()
      if width<700:await page.get_by_role('button',name='Create',exact=True).tap()
      else:await page.get_by_role('button',name='Create',exact=True).click()
      await page.get_by_role('button',name='Agent',exact=True).click();form=page.locator('.aw-create-agent');await form.wait_for()
      await form.locator('[name=username]').fill('fixture_'+role+'_'+str(width));await form.locator('[name=name]').fill('Fixture Agent')
      await form.locator('[name=password]').fill('isolated-password-2026');await form.locator('[name=password_repeat]').fill('isolated-password-2026')
      await page.get_by_role('button',name='Create Agent',exact=True).click();await page.get_by_text('Agent created',exact=True).wait_for()
      assert len(posts)==1,posts
      await page.get_by_role('button',name='Done',exact=True).click();await page.locator('dialog[open]').wait_for(state='hidden')
      metrics=await page.evaluate('''()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,createWidth:document.querySelector('.aw-create-trigger').getBoundingClientRect().width,header:document.querySelector('.aw-header').getBoundingClientRect().width,roots:document.querySelectorAll('.aw-app').length})''')
      assert not metrics['overflow']and metrics['createWidth']>=80 and metrics['roots']==1,(role,width,metrics)
      assert not errors,errors
      checks.append({'role':role,'width':width,'createInsideExistingDashboard':True,'oneFixturePost':True,'pageErrors':errors,**metrics})
      await context.close()
    context=await browser.new_context(viewport={'width':390,'height':900},reduced_motion='reduce');page=await context.new_page()
    await page.goto(origin+'/?role=master_agent');await page.get_by_role('button',name='Create',exact=True).click();await page.get_by_role('button',name='Agent',exact=True).click()
    assert await page.locator('.aw-create-agent').is_visible()
    await page.get_by_role('button',name='Cancel',exact=True).click();await page.locator('dialog[open]').wait_for(state='hidden');await context.close()
   finally:await browser.close()
  print(json.dumps({'kind':'isolated Chromium UI fixtures','productionWrites':0,'checks':checks,'reducedMotionCancel':True}))
 finally:proc.terminate();proc.wait(timeout=10)
asyncio.run(main())
