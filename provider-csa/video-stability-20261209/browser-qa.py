"""Chromium observes POST/redirect/GET, reload and Back against isolated workerd."""
import asyncio, json, os, ssl, subprocess, urllib.request
from pathlib import Path
from playwright.async_api import async_playwright

HERE=Path(__file__).resolve().parent

async def main():
    proc=subprocess.Popen(['node',str(HERE/'browser-fixture-server.mjs')],stdout=subprocess.PIPE,text=True,env=os.environ.copy())
    try:
        config=json.loads(proc.stdout.readline()); base='https://127.0.0.1:'+str(config['port']); origin=config['origin']
        async with async_playwright() as p:
            executable=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None)
            browser=await p.chromium.launch(executable_path=executable,headless=True,args=['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP superwinn.net 127.0.0.1,MAP api.casinosoftwareaggregator.com 127.0.0.1,MAP * ~NOTFOUND'])
            context=await browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,ignore_https_errors=True)
            await context.add_cookies([{'name':'sw_session','value':'a'*64,'url':origin,'secure':True,'httpOnly':True}])
            page=await context.new_page(); documents=[];errors=[];responses=[]
            page.on('request',lambda r: documents.append({'method':r.method,'path':r.url.split('?')[0]}) if r.is_navigation_request() and r.frame==page.main_frame else None)
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.on('response',lambda r:responses.append({'status':r.status,'url':r.url}))
            await page.goto(origin+'/',wait_until='domcontentloaded')
            await page.get_by_role('button',name='Play fixture').click()
            try:
                await page.frame_locator('iframe').locator('#isolated-frame').wait_for(timeout=10000)
            except Exception:
                print(json.dumps({'diagnosticUrl':page.url,'documents':documents,'responses':responses,'errors':errors,'html':(await page.content())[:1800]}))
                raise
            assert page.url==origin+'/games/csa_fixture'
            await page.reload(wait_until='domcontentloaded')
            await page.frame_locator('iframe').locator('#isolated-frame').wait_for()
            await page.go_back(wait_until='domcontentloaded')
            await page.get_by_role('heading',name='Isolated browser fixture').wait_for()
            await page.go_forward(wait_until='domcontentloaded')
            # Back intentionally ends this grant. Forward must never replay its
            # original form POST or revive a closed native wallet session.
            assert 'ERR_CACHE_MISS' not in await page.content()
            assert 'Confirm Form Resubmission' not in await page.content()
            counts=await asyncio.to_thread(lambda:json.load(urllib.request.urlopen(base+'/counts',context=ssl._create_unverified_context())))
            assert counts=={'providerPosts':1,'creates':1,'opens':1,'moneyWrites':0},counts
            assert len([d for d in documents if d['method']=='POST'])==1,documents
            assert not errors,errors
            out={'fixtureOnly':True,'browser':'installed Chromium','viewport':390,'documents':documents,'counts':counts,'formResubmission':False,'pageErrors':errors,'productionAccountsCreated':0,'productionWagers':0}
            (HERE/'evidence').mkdir(exist_ok=True)
            (HERE/'evidence/browser-prg.json').write_text(json.dumps(out,indent=2)+'\n')
            print(json.dumps(out))
            await browser.close()
    finally:
        proc.terminate()
        try:proc.wait(timeout=15)
        except subprocess.TimeoutExpired:proc.kill();proc.wait()

asyncio.run(main())
