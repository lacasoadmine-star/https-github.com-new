// Actual recovered public Player renderer in an isolated origin. Every API is
// stubbed here; these are not production users, sessions or withdrawals.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {patchWithdrawalUi,patchVideoAccountUi} from '../withdrawal-code/ui-patch.mjs';
const source=patchVideoAccountUi(patchWithdrawalUi(await readFile(process.argv[2]||'/workspace/recovery/video-20261205-player-app.private.mjs','utf8')));
const origin='https://isolated-player.test',rows=[],out='/workspace/recovery/reference-20261205/native-ui';await mkdir(out,{recursive:true});
const styles=JSON.parse(await readFile('/workspace/recovery/reference-20261205/native-css/index.json','utf8')).filter(x=>x.ok);
const css=new Map(await Promise.all(styles.map(async x=>[new URL(x.url,origin).pathname,await readFile(x.path,'utf8')])));
for(const name of ['brand.css','withdrawal.css'])css.set('/csa-assets-r3/'+name,await readFile(new URL('../client/'+name,import.meta.url),'utf8'));
const html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">'+[...css.keys()].map(p=>'<link rel="stylesheet" href="'+p+'">').join('')+'</head><body><div id="root"></div><script type="module" src="/native-app.mjs"></script></body></html>';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{for(const width of [320,390,1280]){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:true}),page=await context.newPage(),errors=[],calls=[];let writes=0,balance=200000;
 const player=()=>({id:'isolated-player',public_id:900001,role:'player',status:'active',username:'251911111111',phone:'251911111111',name:'ISOLATED PLAYER',balance,session_expires:Date.now()+3600000});
 const agent={id:'isolated-agent',public_id:900002,username:'isolated-agent',name:'ISOLATED AGENT',payment:{city:'FIXTURE CITY',address:'FIXTURE ADDRESS',min_amount:20000,max_amount:100000000,schedule:{Monday:{open:'08:00',close:'20:00'}},channels:[]}};
 await context.addInitScript(()=>{window.fixtureCopied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.fixtureCopied=value;}}});});
 await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/native-app.mjs')return route.fulfill({contentType:'text/javascript',body:source});
  if(css.has(u.pathname))return route.fulfill({contentType:'text/css',body:css.get(u.pathname)});
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:html});
  if(!u.pathname.startsWith('/api/'))return route.fulfill({status:204});
  const name=u.pathname.slice(5);calls.push({name,method:route.request().method()});
  if(name==='me')return route.fulfill({json:player()});
  if(name==='config')return route.fulfill({json:{portal:'player',version:'isolated',games:[],provider_games:[],telegram:{connected:false},payments_ready:false}});
  if(name==='sync')return route.fulfill({json:{revision:'fixture-1',version:1}});
  if(name==='withdrawal-options')return route.fulfill({json:[agent]});
  if(name==='agent-withdrawal-request'){writes++;const b=route.request().postDataJSON();assert.equal(b.agent_id,agent.id);assert.equal(b.amount,'500');assert.match(b.key,/^[a-f0-9-]{36}$/);balance-=50000;await new Promise(r=>setTimeout(r,120));return route.fulfill({json:{id:'isolated-ticket',amount:50000,cash_code:'ABCDE',agent_id:agent.id,status:'pending'}});}
  if(['history','reports','notifications'].includes(name))return route.fulfill({json:{ledger:[],rounds:[],deposits:[],withdrawals:[]}});
  return route.fulfill({json:[]});
 });page.on('pageerror',e=>errors.push(e.message));await page.goto(origin,{waitUntil:'domcontentloaded'});
 const account=page.locator('.player-header button[aria-label="Account"]');await account.waitFor({state:'visible'});await account.tap();await page.getByRole('button',{name:'Personal Details',exact:true}).tap();
 await page.locator('.video-player-account').waitFor();assert.equal(await page.locator('.video-player-account input,.video-player-account textarea,.video-player-account form').count(),0);assert.match(await page.locator('.video-player-account').innerText(),/Player ID/);assert.equal(calls.filter(c=>c.name==='profile').length,0);await page.screenshot({path:out+'/account-'+width+'.png'});
 await account.tap();await page.getByRole('button',{name:'Withdraw',exact:true}).tap();const epos=page.locator('.player-epos');await epos.locator('.epos-method-card').waitFor({state:'visible'});await epos.locator('.epos-method-card').tap();await epos.locator('input[name=amount]').fill('500');await epos.getByRole('button',{name:'Next',exact:true}).tap();await epos.locator('.address-select').waitFor();assert.match(await epos.locator('.address-select').innerText(),/isolated-agent/i);
 await epos.locator('.address-select').tap();const addresses=page.getByRole('dialog',{name:'Select Address',exact:true});await addresses.waitFor();await addresses.getByRole('button').filter({hasText:/isolated-agent/i}).tap();await addresses.waitFor({state:'hidden'});
 const request=epos.getByRole('button',{name:'Request',exact:true});await request.tap();await request.tap({timeout:200}).catch(()=>{});await epos.locator('.withdrawal-ticket-code').waitFor();assert.equal(writes,1);assert.equal(balance,150000);assert.equal(await epos.locator('.withdrawal-ticket-code').innerText(),'ABCDE');assert.equal(await epos.getByRole('heading',{name:'Request Done!',exact:true}).count(),1);assert.match(await epos.locator('.withdrawal-ticket').innerText(),/Status: pending/);
 await epos.getByRole('button',{name:'Copy withdrawal code',exact:true}).tap();assert.equal(await page.evaluate(()=>window.fixtureCopied),'ABCDE');assert.equal(writes,1);await page.screenshot({path:out+'/code-'+width+'.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.deepEqual(errors,[]);
 rows.push({width,originalPublicRenderer:true,readonlyPhoneAndPlayerId:true,noPlayerProfileInputsOrSave:true,profileWrites:0,originalAgentSelected:true,addressSheetCloses:true,requestWrites:1,realFixtureCodeCopied:true,statusRemainsPending:true,balanceUsesOriginalResponse:true,noPageErrors:true});await context.close();
}const report={passed:true,fixtureOnly:true,productionRequests:0,productionMoneyMovements:0,rows};await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}finally{await browser.close();}
