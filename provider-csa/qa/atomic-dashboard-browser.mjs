// Real browser -> real Express -> disposable PostgreSQL. No mocked API responses.
import {chromium}from'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import pg from'../server/node_modules/pg/lib/index.js';import{readFile,writeFile,mkdir}from'node:fs/promises';
import{createHash}from'node:crypto';import{spawn}from'node:child_process';import assert from'node:assert/strict';
const db='postgres://postgres:csa-local-test-only@127.0.0.1:55432/browser_qa',localOrigin='http://127.0.0.1:58419',origin='https://play.superwinn.net';
assert(db.endsWith('@127.0.0.1:55432/browser_qa'));
const admin=new pg.Pool({connectionString:db.replace('/browser_qa','/postgres')});if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='browser_qa'")).rowCount)await admin.query('CREATE DATABASE browser_qa');await admin.end();
const pool=new pg.Pool({connectionString:db});await pool.query('DROP SCHEMA IF EXISTS sw_local CASCADE;DROP SCHEMA IF EXISTS sw_csa CASCADE;DROP SCHEMA IF EXISTS sw_rebuild CASCADE');
for(const file of['canonical-bootstrap.sql','migration.sql','local-bootstrap.sql','local-schema.sql'])await pool.query(await readFile(new URL('../server/'+file,import.meta.url),'utf8'));
await pool.query("INSERT INTO sw_rebuild.users(id,role,status,username,parent_id) VALUES('browser-player','player','active','browser-player','browser-agent'),('browser-agent','agent','active','browser-agent',NULL),('browser-owner','owner','active','browser-owner',NULL),('house','system','active','house',NULL),('escrow','system','active','escrow',NULL)");
await pool.query("INSERT INTO sw_rebuild.wallets(id,balance) VALUES('browser-player',1000000),('browser-agent',0),('browser-owner',0),('house',1000000000),('escrow',0);INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor) VALUES('browser-fixture-deposit','browser-agent','browser-player',50000,'agent_transfer','browser-agent');INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES('browser-fixture-deposit','browser-agent',-50000),('browser-fixture-deposit','browser-player',50000);INSERT INTO sw_rebuild.agent_payment_settings VALUES('browser-agent','{\"mode\":\"epos\",\"epos_enabled\":true,\"min_amount\":20000,\"max_amount\":100000000}')");
const tokens={player:'a'.repeat(64),agent:'b'.repeat(64),owner:'c'.repeat(64)};
for(const[who,token]of Object.entries(tokens))await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),'browser-'+who,Date.now()+3600000]);
const child=spawn(process.execPath,['start.mjs'],{cwd:new URL('../server/',import.meta.url),env:{...process.env,DATABASE_URL:db,CSA_KEY_ID:'browser-fixture-account',CSA_SECRET:'browser-fixture-hmac-secret-0123456789',PLAYER_ORIGIN:'https://play.superwinn.net',PORT:'58419'},stdio:'ignore'});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']}),rows=[],out='/workspace/recovery/atomic-browser';await mkdir(out,{recursive:true});
async function forward(context,beforeForward){await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();if(beforeForward)await beforeForward(u.pathname);const headers=await req.allHeaders();delete headers.host;const response=await fetch(localOrigin+u.pathname+u.search,{method:req.method(),headers,body:['GET','HEAD'].includes(req.method())?undefined:req.postDataBuffer()});await route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});});}
// Hold the real reporting request to reproduce slow analytics independently of settlement.
async function checkFastSpins(page,gate){
 const before=Number((await pool.query("SELECT count(*) FROM sw_local.rounds WHERE user_id='browser-player'")).rows[0].count);
 let releaseMetrics,notifyMetrics;
 const held=new Promise(resolve=>{releaseMetrics=resolve;});
 const metricsRequested=new Promise(resolve=>{notifyMetrics=resolve;});
 gate.current=async path=>{
   if(path!=='/api/local/metrics')return;
   gate.current=null;
   notifyMetrics();
   await held;
 };
 const button=page.getByRole('button',{name:'Play local game',exact:true});
 const spinResponse=()=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/local/spin');
 try{
   const first=spinResponse();
   await button.click();
   const firstResult=await (await first).json();
   assert.equal(firstResult.status,'COMPLETED');
   await metricsRequested;
   assert(await button.isEnabled(),'The next spin must be available while metrics are pending');
   const second=spinResponse();
   await page.locator('#spin').evaluate(form=>{form.requestSubmit();form.requestSubmit();});
   const secondResult=await (await second).json();
   assert.equal(secondResult.status,'COMPLETED');
   assert.notEqual(secondResult.roundId,firstResult.roundId);
   await page.waitForFunction(()=>document.querySelector('#spinResult').innerText.includes('Balance after round')&&!document.querySelector('#spin button').disabled);
   const after=Number((await pool.query("SELECT count(*) FROM sw_local.rounds WHERE user_id='browser-player'")).rows[0].count);
   assert.equal(after,before+2);
 }finally{releaseMetrics();}
 await page.waitForFunction(expected=>Array.from(document.querySelectorAll('#metrics dt')).some(dt=>dt.textContent==='Completed rounds'&&Number(dt.nextElementSibling.textContent)===expected),before+2);
}
try{
 let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(localOrigin+'/health')).ok;}catch{}if(ready)break;await new Promise(r=>setTimeout(r,100));}assert(ready);
 for(const width of[320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700});await context.addCookies([{name:'sw_session',value:tokens.player,url:origin}]);const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  // Transparent test transport: preserve the true browser Origin/cookie and forward every request to actual local HTTP. No API response is fabricated.
  const gate={current:null};await forward(context,path=>gate.current?.(path));
  await page.goto(origin+'/operations');await page.getByText('Completed rounds',{exact:true}).waitFor();
  const soundEvents=[];
  const cdp=await context.newCDPSession(page);
  await cdp.send('WebAudio.enable');
  cdp.on('WebAudio.audioNodeCreated',({node})=>{if(node.nodeType==='Oscillator')soundEvents.push(node.nodeId);});
  await page.locator('#spinSound').check();
  await checkFastSpins(page,gate);
  assert.equal(soundEvents.length,2,'Each settled spin should trigger its selected sound once');
  await cdp.detach();
  const playerBalance=(await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='browser-player'")).rows[0].balance;
  await page.locator('#withdraw input[name=amount]').fill('200');await page.getByRole('button',{name:'Request withdrawal',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#withdrawResult').innerText.includes('PENDING'));
  const ticket=(await pool.query("SELECT * FROM sw_local.withdrawals WHERE status='PENDING' ORDER BY created_at DESC LIMIT 1")).rows[0];assert(ticket);assert.equal(await page.getByRole('button',{name:'Request withdrawal',exact:true}).isDisabled(),true);
  const code=(await page.locator('#withdrawResult').innerText()).match(/Code ([A-F0-9]{12})/)[1];
  const agent=await browser.newContext({viewport:{width,height:900}});await agent.addCookies([{name:'sw_session',value:tokens.agent,url:origin}]);const ap=await agent.newPage();await forward(agent);
  await ap.goto(origin+'/operations');await ap.locator('#settle input[name=id]').fill(ticket.id);await ap.locator('#settle input[name=code]').fill(code);await ap.locator('#settle input[name=paid]').check();await ap.getByRole('button',{name:'Confirm payment and close',exact:true}).click();await ap.waitForFunction(()=>document.querySelector('#settleResult').innerText.includes('SETTLED'));
  await page.getByRole('button',{name:'Check status',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#withdrawResult').innerText.includes('SETTLED'));assert.equal(await page.getByRole('button',{name:'Request withdrawal',exact:true}).isDisabled(),false);
  assert.equal((await pool.query("SELECT status FROM sw_local.withdrawals WHERE id=$1",[ticket.id])).rows[0].status,'SETTLED');assert.equal((await pool.query("SELECT balance FROM sw_rebuild.wallets WHERE id='browser-player'")).rows[0].balance,(BigInt(playerBalance)-20000n).toString());
  await page.getByRole('button',{name:'Run dry simulation',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#simulationResult').innerText.includes('Zero ledger writes'));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.deepEqual(errors,[]);await page.screenshot({path:out+'/operations-'+width+'.png',fullPage:true});
  rows.push({width,actualHttpAndPostgres:true,oneClickLocalSpin:true,settledAudioCues:true,nextSpinAvailableWhileMetricsPending:true,duplicateSubmitSuppressed:true,metricsCaughtUp:true,reservedWithdrawal:true,agentConfirmedSettlement:true,requestButtonPreventsDuplicateIntent:true,explicitDrySimulation:true,noPageErrors:true});await context.close();await agent.close();
 }
 const context=await browser.newContext({viewport:{width:1280,height:900}});await context.addCookies([{name:'sw_session',value:tokens.owner,url:origin}]);const page=await context.newPage();await forward(context);await page.goto(origin+'/operations');await page.locator('#official summary').click();await page.getByText('Official provider · observed financial movements',{exact:true}).waitFor();await page.locator('#period').selectOption('month');await page.getByText('Official provider · observed financial movements',{exact:true}).waitFor();await page.screenshot({path:out+'/overview-owner.png',fullPage:true});await context.close();
 const nativeSource=await readFile('/workspace/recovery/overview-component-native.private.mjs','utf8');
 for(const width of[390,1280]){
  const nc=await browser.newContext({viewport:{width,height:900}});await nc.addCookies([{name:'sw_session',value:tokens.owner,url:origin}]);await forward(nc);
  await nc.route('**/native-owner-qa',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/native-owner-app.mjs"></script>'}));
  await nc.route('**/native-owner-app.mjs',route=>route.fulfill({contentType:'text/javascript',body:nativeSource}));
  const np=await nc.newPage(),ne=[];np.on('pageerror',e=>ne.push(e.message));await np.goto(origin+'/native-owner-qa');await np.getByRole('heading',{name:'Official provider',exact:true}).waitFor();await np.getByRole('heading',{name:'Actual local rounds',exact:true}).waitFor();await np.getByRole('button',{name:'Monthly',exact:true}).click();await np.getByRole('heading',{name:'Official provider',exact:true}).waitFor();assert.deepEqual(ne,[]);await np.screenshot({path:out+'/native-owner-'+width+'.png',fullPage:true});rows.push({width,nativeReactRenderer:true,realOverviewPostgres:true,monthlyButton:true,noPageErrors:true});await nc.close();
 }
 if(process.argv.includes('--measure-spins')){
  const {measureLocalSpins}=await import('./measure-local-spins.mjs');
  const measurements=await measureLocalSpins(pool,new URL(localOrigin).port,tokens.player);
  await writeFile(new URL('../server/evidence/spin-distribution-qa.json',import.meta.url),JSON.stringify(measurements,null,2)+'\n');
  console.log(JSON.stringify(measurements));
 }
 const report={at:new Date().toISOString(),passed:true,realLocalHttp:true,realPostgres:true,noMockApiResponses:true,productionMoneyMutations:0,rows};await writeFile(new URL('../server/evidence/atomic-browser-qa.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await browser.close();child.kill('SIGTERM');await pool.end();}
