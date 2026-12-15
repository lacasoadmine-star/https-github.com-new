"""Exercise the actual Owner shell with browser-local fixture responses only."""
from playwright.sync_api import sync_playwright
import sys,shutil
from urllib.parse import urlsplit,parse_qs
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=shutil.which('chromium'))
 t=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block')
 t.set_default_timeout(9500)
 errors=[];writes=[]
 t.on('pageerror',lambda e:errors.append(str(e)[:100]))
 t.on('dialog',lambda d:d.accept())
 user=dict(id='fixture',username='owner',role='owner',name='Fixture',public_id=100001,status='active',balance='0',currency='ETB',permissions={})
 row=dict(id='self-deposit:00000000-0000-4000-8000-000000000000',transaction_id='self-deposit:00000000-0000-4000-8000-000000000000',player_external_id='100002',display_status='Auto-Credited',status='completed',kind='telebirr_deposit',amount='11100',currency='ETB',created_at='2026-12-14T08:00:00Z',payment_method='Telebirr')
 def handle(r):
  u=urlsplit(r.request.url)
  if r.request.method!='GET':
   if u.path=='/api/control-center':
    writes.append(r.request.post_data_json['operation'])
    return r.fulfill(json={'ok':True})
   return r.abort()
  if len(sys.argv)>1 and u.path.endswith('agent-reference-v2134.js'):return r.fulfill(path=sys.argv[1],content_type='application/javascript')
  if '/api/' not in u.path:return r.continue_()
  sec=parse_qs(u.query).get('section',[''])[0]
  if sec=='operations':return r.fulfill(json=dict(policy=dict(enabled=False,hour=100,day=100),games=[dict(game_id='Test',day_wins='11000',day_bets='10000',hour_wins='100',hour_bets='1100')],paused=0,telegramReady=True,targets=dict(channel='@channel',group='@group'),reserve='10000'))
  if sec=='cashback':return r.fulfill(json=dict(day='2026-12-14',rate=500,paid='0',due='0',pending=0,eligible=0,discrepancies=0))
  if sec=='controls':return r.fulfill(json=dict(owner=True,controls={},expenses=[],activity=[],telegram={},overview={},profit={}))
  return r.fulfill(json={'/api/config':dict(portal='agent',currency='ETB',games=[],site='Superwin',telegram={}),'/api/me':user,'/api/users':[user],'/api/operations':dict(deposits=[],withdrawals=[],rounds=[])}.get(u.path,dict(rows=[row],total='1',page=1,size=10,as_of=row['created_at'],totals={},currency='ETB')))
 t.route('**/*',handle)
 try:
  t.goto('https://agentsystem.superwinn.net/#page=owner-center',wait_until='commit',timeout=40000)
  t.locator('.sw-owner-ops summary').click()
  t.locator('.sw-owner-ops [name=amount]').fill('120')
  t.get_by_text('Add Reserve',exact=True).first.click()
  t.get_by_text('Reserve funded.',exact=True).wait_for()
  t.get_by_text('Save limits',exact=True).click()
  t.get_by_text('Launch limits saved.',exact=True).wait_for()
  t.locator('.sw-owner-ops textarea').fill('Local fixture')
  t.get_by_text('Send post',exact=True).click()
  t.get_by_text('Post sent.',exact=True).wait_for()
  assert writes==['reserve','limits','post']
  t.locator('.sw-owner-ops').screenshot(path='/tmp/ops-preview.png')
  for page in ['transactions','history']:
   t.evaluate('p=>location.hash="page="+p',page)
   t.wait_for_timeout(500)
   t.get_by_text('Auto-Credited',exact=True).first.wait_for()
   assert t.get_by_text('100002',exact=True).count()
   print('Verified',page,t.evaluate('document.documentElement.scrollWidth'),t.get_by_text(row['id'],exact=True).first.evaluate('n=>n.parentElement.outerHTML.slice(0,270)'))
  assert not errors,errors
  print('Passed Owner interface')
 finally:
  print(errors[:3])
  t.screenshot(path='/tmp/ops-test.png')
  b.close()
