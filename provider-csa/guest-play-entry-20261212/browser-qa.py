import asyncio, json, os, sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

live='--live' in sys.argv
out=Path('/workspace/work/guest-play-live.json' if live else '/workspace/work/guest-play-candidate.json')
script=Path('/workspace/work/entry-play-candidate.mjs').read_text() if not live else None

async def main():
    report=[]
    async with async_playwright() as p:
        proxy=os.environ.get('HTTPS_PROXY') or os.environ.get('https_proxy')
        browser=await p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'],
                                        **({'proxy':{'server':proxy}} if proxy else {}))
        for width in (320,390,1280):
            for game in ('58069','58059'):
                context=await browser.new_context(viewport={'width':width,'height':900})
                if not live:
                    await context.route('**/csa-assets-r3/catalogue-directory.mjs*',
                                        lambda route: route.fulfill(status=200,content_type='application/javascript',body=script))
                page=await context.new_page()
                errors=[];posts=[]
                page.on('pageerror',lambda error:errors.append(str(error)))
                page.on('request',lambda request:posts.append(urlparse(request.url).path) if request.method=='POST' else None)
                response=await page.goto('https://superwinn.net/games/csa_'+game,wait_until='domcontentloaded',timeout=45000)
                await page.get_by_role('button',name='Play · ETB',exact=True).click()
                await page.locator('input[type=password]:visible').first.wait_for(timeout=25000)
                pending=await page.evaluate("JSON.parse(sessionStorage.getItem('nextwin:pending-play:v1')||'null')?.path")
                result={'width':width,'game':game,'documentStatus':response.status,'live':live,'assetInterception':not live,
                        'loginVisible':await page.locator('input[type=password]:visible').count()==1,
                        'emailInputs':await page.locator('input[type=email]:visible').count(),
                        'posts':posts,'pendingRoute':pending,'pageErrors':errors,
                        'documentWidth':await page.evaluate('document.documentElement.scrollWidth')}
                assert result['loginVisible'] and result['emailInputs']==0 and not errors, result
                assert pending=='/games/csa_'+game and [path for path in posts if path.startswith('/games/')]==['/games/csa_'+game],result
                assert not any(path.startswith('/api/csa/') for path in posts),result
                assert result['documentWidth']<=width,result
                report.append(result);out.write_text(json.dumps(report,indent=2));print(json.dumps(result),flush=True)
                await context.close()
        await browser.close()

asyncio.run(main())
