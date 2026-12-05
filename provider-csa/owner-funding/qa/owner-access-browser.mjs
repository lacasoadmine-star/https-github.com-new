// Zero-charge presentation fixtures: actual current app, synthetic local API data.
import {readFile,writeFile} from 'node:fs/promises';import {createServer} from 'node:http';import assert from 'node:assert/strict';
import {patchAgentRoleUi,agentRoleCss} from '../agent-role-ui.mjs';import {agentMobileCss} from '../agent-finance-ui.mjs';
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const code=patchAgentRoleUi(await readFile('/tmp/nextwin-agent-current.js','utf8')),css=await readFile('/tmp/nextwin-agent-current.css','utf8');
const days=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];let role='agent',settingsWrites=0;
const account={id:'fixture-agent',public_id:100010,username:'fixture_agent',name:'Fixture Agent',role:'agent',status:'active',created_at:'2026-12-01T00:00:00Z',balance:1234500,credit_facility:{available:0,outstanding:0},permissions:{deposits:true,withdrawals:true}};
const actor=()=>role==='owner'?{...account,id:'fixture-owner',public_id:100002,username:'fixture_owner',name:'Fixture Owner',role:'owner'}:account;
const settings={mode:'epos',epos_enabled:true,min_amount:100,max_amount:100000,city:'Fixture city',address:'Fixture address',channels:[],translations:{},schedule:Object.fromEntries(days.map(day=>[day,{open:'08:00',close:'22:00'}]))};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://fixture.test').pathname;let body,status=200,type='application/json';
 if(path==='/'){type='text/html';body='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/app.mjs"></script></body></html>';}
 else if(path==='/app.mjs'){type='application/javascript';body=code;}
 else if(path==='/style.css'){type='text/css';body=css+'\n'+agentMobileCss+agentRoleCss;}
 else if(path==='/api/config')body={portal:'agent',games:[],telegram:{connected:false}};
 else if(path==='/api/me')body=actor();
 else if(path==='/api/users')body=[account];
 else if(path==='/api/operations'||path==='/api/history')body={deposits:[],withdrawals:[],rounds:[],transfers:[],ledger:[]};
 else if(path==='/api/sync')body={revision:'fixture-v1'};
 else if(path==='/api/account-detail')body={user:account,wallet:{balance:account.balance},parent:null,permissions:{},limits:{},ledger:[],sessions:[]};
 else if(path==='/api/account-payment-settings'){if(req.method==='POST'){settingsWrites++;for await(const chunk of req){};}body=settings;}
 else if(path==='/api/agent-operations')body={currency:'ETB',moneyUnit:'MINOR',permissions:{ownerControls:role==='owner'},wallet:{balance_minor:'1234500',capacity_minor:'0',outstanding_minor:'0',available_credit_minor:'0'},accounts:[],daily:[],policies:[],pendingMinor:'0',activeSince:'2026-12-01T00:00:00Z',transactions:[]};
 else body=[];
 res.writeHead(status,{'content-type':type,'cache-control':'no-store'});res.end(typeof body==='string'?body:JSON.stringify(body));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});const results=[];
try{
 for(role of ['agent','owner'])for(const width of [320,390,430,1280]){
  settingsWrites=0;const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base);await page.getByRole('button',{name:'Balance',exact:true}).waitFor();
  assert.equal(await page.locator('.create-button').count(),role==='owner'?1:0);
  await page.getByRole('button',{name:'Balance',exact:true}).click();await page.locator('.balance-summary').waitFor();
  const dialog=page.getByRole('dialog');const box=await dialog.boundingBox();assert(box.height<320,JSON.stringify({role,width,box}));assert.equal(await page.getByRole('heading',{name:'Daily commission'}).count(),0);
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await page.getByRole('button',{name:'Transactions',exact:true}).click();
  assert.equal(await page.getByRole('button',{name:'Give Credit',exact:true}).count(),role==='owner'?1:0);assert.equal(await page.getByRole('button',{name:'Pay Commission',exact:true}).count(),role==='owner'?1:0);
  await page.getByRole('button',{name:'Close dialog',exact:true}).click();
  await page.getByRole('button',{name:'Open menu',exact:true}).click();
  if(role==='agent')assert.doesNotMatch(await page.locator('.agent-navigation').innerText(),/Admin credit|Credit Lines|Commission Plans|Telegram Bot|Game overview|Game Reserve|Balance & commission|Permissions/);
  await page.getByRole('button',{name:'Close menu',exact:true}).click();
  await page.getByRole('button',{name:'View fixture_agent',exact:true}).click();
  await page.locator('.account-tabs').getByRole('button',{name:'Payments',exact:true}).click();
  if(role==='agent'){
   await page.getByRole('heading',{name:'Payment information',exact:true}).waitFor();assert.equal(await page.locator('.account-detail input,.account-detail select,.account-detail textarea').count(),0);assert.equal(await page.getByRole('button',{name:/Save|Edit/}).count(),0);
  }else{
   await page.getByRole('button',{name:'EPOS',exact:true}).click();await page.getByRole('button',{name:'All day · 00:00–23:59',exact:true}).click();
   for(const day of days){assert.equal(await page.getByLabel(day+' opening time',{exact:true}).inputValue(),'00:00');assert.equal(await page.getByLabel(day+' closing time',{exact:true}).inputValue(),'23:59');}
   assert.equal(settingsWrites,0);await page.getByRole('button',{name:'Save payment settings',exact:true}).click();await page.getByText('Payment settings saved',{exact:true}).waitFor();assert.equal(settingsWrites,1);
  }
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.deepEqual(errors,[]);
  results.push({role,width,balanceHeight:box.height,settingsWrites,overflow:false,pageErrors:errors});await context.close();
 }
 await writeFile(new URL('../../server/evidence/owner-access-browser-20261205.json',import.meta.url),JSON.stringify({scope:'Isolated presentation fixtures using current real application code; synthetic data only',results,productionFinancialMutations:0},null,2)+'\n');console.log(JSON.stringify({passed:true,cases:results.length,productionFinancialMutations:0}));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
