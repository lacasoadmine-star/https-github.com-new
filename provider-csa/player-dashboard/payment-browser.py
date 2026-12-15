"""Mobile payment regression using a synthetic browser-local player and no outbound writes."""
from playwright.sync_api import sync_playwright
import shutil, os
from pathlib import Path
out=Path(os.getenv('QA_DIR','/tmp/mobile-pay'))
out.mkdir(exist_ok=True)
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=shutil.which('chromium'))
    t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
    errors=[]
    t.on('pageerror',lambda e:errors.append(str(e)[:90]))
    def route(r):
        if r.request.method!='GET':return r.abort()
        path=r.request.url.split('?')[0]
        if path.endswith('/api/me'):
            return r.fulfill(json=dict(id='fixture',role='player',status='active',name='Example',public_id='100001',username='example',balance=0,currency='ETB'))
        if '/api/' in path and '/api/csa/lobby' not in path:return r.fulfill(json=[])
        r.continue_()
    t.route('**/*',route)
    t.set_default_timeout(12000)
    t.goto('https://superwinn.net/'+os.getenv('ENTRY',''),wait_until='commit',timeout=45000)
    t.locator('.bottom-nav button').first.wait_for()
    if not os.getenv('ENTRY'):t.locator('.bottom-nav button').nth(2).click()
    t.locator('html[data-sw-dashboard]').wait_for(state='attached')
    t.locator('.payment-choice').first.click()
    field=t.locator('textarea[name=sms]')
    field.wait_for()
    for width in (320,360,390,430):
        t.set_viewport_size({'width':width,'height':760})
        t.evaluate('scrollTo(0,0)')
        t.wait_for_timeout(300)
        assert not t.locator('.sw-payment-title').is_visible()
        t.screenshot(path=out/f'payment-{width}.png')
        assert t.evaluate('document.documentElement.scrollWidth<=innerWidth')
        for el in ['textarea[name=sms]','input[name=amount]','.sms-paste','form button.green']:
            node=t.locator('.nextwin-sms-deposit '+el)
            node.scroll_into_view_if_needed()
            assert node.evaluate('''n=>{const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.right-20,r.top+r.height/2))}'''),(width,el)
    t.evaluate("Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>window.value}})")
    for sample in ['Top Winners 503 Sports','https://untrusted.invalid/receipt/ABC12345','Transaction number is ABC12345. 124.25 ETB']:
        t.evaluate('v=>window.value=v',sample)
        t.locator('.sms-paste').click()
        assert field.input_value()==(sample if '124.25' in sample else '')
    assert t.locator('[name=amount]').input_value()=='124.25'
    assert not errors,errors
    print('Passed four widths, overlap, receipt validation, and amount extraction')
    b.close()
