"""Read-only navigation checks with the retained native frontend and local fixtures."""
import asyncio,base64,gzip,json,threading,os
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
from playwright.async_api import async_playwright

HERE=Path(__file__).resolve().parent
NATIVE=gzip.decompress(base64.b64decode((HERE/'../core-owner-spin-20261210/baseline/agent-before-workspace.js.gz.b64').read_text())).decode()
CLIENT=(HERE/'client.mjs').read_text()+'\nwindow.navigationController=installVideoNavigation();'
MOCK="""
window.requests=[];window.scrollCalls=[];
const originalScroll=window.scrollTo.bind(window);window.scrollTo=(...args)=>{window.scrollCalls.push(args);originalScroll(...args);};
window.fetch=async(input,init={})=>{const path=new URL(typeof input==='string'?input:input.url,location.href).pathname;const method=init.method||'GET';requests.push({path,method});if(method!=='GET')throw Error('Unexpected write');let data=[];let status=200;
if(path==='/api/config')data={portal:'player',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false},payment_methods:[]};
else if(path==='/api/me'){data={error:'Login required'};status=401;}
else if(path==='/api/sync')data={revision:'fixture'};
else if(path==='/api/notification-preferences')data={muted:false};
else if(path==='/api/history')data={ledger:[],rounds:[],deposits:[],withdrawals:[]};
return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});};
"""
LOBBY="""<!doctype html><html><head></head><body data-portal-view="games"><main id="zplay-live-catalog"><button data-csa-view="all" aria-selected="true">ALL GAMES</button><button data-csa-view="mine" aria-selected="false">MY GAMES</button><button data-catalog-filter="all" aria-pressed="true">All</button><button data-catalog-filter="featured" aria-pressed="false">Most Popular</button><nav class="csa-studio-rail"><button data-csa-studio="all" aria-pressed="true">All studios</button><button data-csa-studio="smartsoft" aria-pressed="false">SmartSoft</button></nav><select aria-label="Game type"><option value="all">All</option><option value="slots">Slots</option></select><input type="search" aria-label="Search games or studios"><div data-csa-grid data-csa-loaded="48"></div><button data-catalog-more>Load more games</button><a id="play" href="/games/csa_fixture">Play</a></main><nav class="bottom-nav"><button>GAMES</button></nav><div style="height:3000px"></div><script>
window.requests=[];window.scrollCalls=[];const originalScroll=window.scrollTo.bind(window);window.scrollTo=(...args)=>{scrollCalls.push(args);originalScroll(...args);};
const root=document.querySelector('main');for(const attr of ['data-csa-view','data-catalog-filter','data-csa-studio'])for(const b of root.querySelectorAll('['+attr+']'))b.onclick=()=>{for(const n of root.querySelectorAll('['+attr+']'))n.setAttribute(attr==='data-csa-view'?'aria-selected':'aria-pressed',String(n===b));root.setAttribute('aria-busy','true');setTimeout(()=>root.setAttribute('aria-busy','false'),10);};
for(const control of root.querySelectorAll('select,input'))control.addEventListener(control.tagName==='SELECT'?'change':'input',()=>{root.setAttribute('aria-busy','true');setTimeout(()=>root.setAttribute('aria-busy','false'),10);});
root.querySelector('[data-catalog-more]').onclick=()=>{root.querySelector('[data-csa-grid]').dataset.csaLoaded=String(Number(root.querySelector('[data-csa-grid]').dataset.csaLoaded)+48);};
</script><script type="module" src="/client.mjs"></script></body></html>"""

class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  path=self.path.split('?')[0]
  if path=='/native.js':body=NATIVE;kind='application/javascript'
  elif path=='/client.mjs':body=CLIENT;kind='application/javascript'
  elif path=='/lobby':body=LOBBY;kind='text/html'
  elif path=='/games/csa_fixture':body='<a href="/">Return to lobby</a>';kind='text/html'
  else:body='<!doctype html><html><head><script>'+MOCK+'</script></head><body><div id="root"></div><script src="/native.js"></script><script type="module" src="/client.mjs"></script></body></html>';kind='text/html'
  encoded=body.encode();self.send_response(200);self.send_header('Content-Type',kind);self.send_header('Content-Length',str(len(encoded)));self.end_headers();self.wfile.write(encoded)
 def log_message(self,*args):pass

async def main():
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);threading.Thread(target=server.serve_forever,daemon=True).start();origin='http://127.0.0.1:'+str(server.server_port)
 checks=[]
 try:
  async with async_playwright() as p:
   browser=await p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),headless=True,args=['--no-sandbox'])
   for width in [360,390,430,1280]:
    context=await browser.new_context(viewport={'width':width,'height':844},is_mobile=width<700,has_touch=width<700)
    errors=[];context.on('page',lambda page:page.on('pageerror',lambda error:errors.append(str(error))))
    page=await context.new_page();await page.goto(origin+'/?view=games');await page.get_by_role('button',name='Open menu',exact=True).wait_for()
    await page.get_by_role('button',name='Open menu',exact=True).click();await page.get_by_role('button',name='BONUSES',exact=True).wait_for();await page.go_back();await page.get_by_role('button',name='BONUSES',exact=True).wait_for(state='hidden');checks.append({'width':width,'check':'Back closes native menu'})
    await page.get_by_role('button',name='Open menu',exact=True).click();await page.get_by_role('button',name='BONUSES',exact=True).click();await page.get_by_role('heading',name='Bonuses',exact=True).wait_for();await page.go_back();await page.get_by_role('heading',name='Bonuses',exact=True).wait_for(state='hidden');assert page.url.startswith(origin+'/');checks.append({'width':width,'check':'Back from native Bonuses returns to lobby'})
    await page.go_forward();await page.get_by_role('heading',name='Bonuses',exact=True).wait_for();checks.append({'width':width,'check':'Forward returns to native Bonuses'})
    assert await page.evaluate("requests.every(r=>r.method==='GET')")
    # Return state contains public filters only. Use a root URL to exercise the same mount path.
    await page.evaluate("sessionStorage.setItem('superwin:lobby-return:v1',JSON.stringify({at:Date.now(),state:{version:1,view:'games',x:0,y:600,lobby:{view:'all',filter:'featured',studio:'smartsoft',category:'slots',query:'Multi Hot',loaded:96,studioScroll:0}}}));")
    await page.route('**/',lambda route:route.fulfill(status=200,content_type='text/html',body=LOBBY));await page.goto(origin+'/');await page.wait_for_function("document.querySelector('input[type=search]').value==='Multi Hot' && document.querySelector('[data-csa-grid]').dataset.csaLoaded==='96'")
    assert await page.locator('[data-catalog-filter=featured]').get_attribute('aria-pressed')=='true';assert await page.locator('[data-csa-studio=smartsoft]').get_attribute('aria-pressed')=='true';assert await page.locator('select').input_value()=='slots'
    await page.wait_for_function('scrollY===600');assert await page.evaluate("sessionStorage.getItem('superwin:lobby-return:v1')===null");checks.append({'width':width,'check':'Return restores filters, query, loaded page and scroll without opening a game'})
    assert not errors,errors;await context.close()
   await browser.close()
  (HERE/'evidence').mkdir(exist_ok=True);(HERE/'evidence/browser.json').write_text(json.dumps({'checks':checks,'pageErrors':[],'productionWrites':0},indent=2)+'\n');print(json.dumps({'passed':len(checks),'widths':[360,390,430,1280],'productionWrites':0}))
 finally:server.shutdown()

asyncio.run(main())
