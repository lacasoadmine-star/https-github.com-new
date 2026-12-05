// Readiness and rejection only: never sends a valid financial callback or logs a
// provider key, Player cookie, launch token or private message body.
import{chromium}from'/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import{mkdir,writeFile}from'node:fs/promises';import assert from'node:assert/strict';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox'],proxy:{server:process.env.HTTPS_PROXY}}),rows=[];
try{
 for(const origin of['https://play.superwinn.net','https://nextwin.superwinn.net','https://superwin-player.apdiy61.workers.dev']){
  const context=await browser.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true}),page=await context.newPage();
  await page.goto(origin,{waitUntil:'domcontentloaded',timeout:45000});
  const row=await page.evaluate(async()=>{
   const checks=[];const read=async(path,method='GET',body)=>{const r=await fetch(path,{method,headers:body?{'content-type':'application/json'}:undefined,body,redirect:'error'});return{path,status:r.status,body:await r.json()};};
   for(const action of['debit','credit','rollback','cancel'])checks.push(await read('/api/wallet/callback/'+action,'POST','{}'));
   checks.push(await read('/api/csa/wallet','POST','{}'));
   for(const path of['/api/wallet/balance','/api/wallet/status','/api/csa/messages'])checks.push(await read(path));
   checks.push(await read('/api/slots/spin','POST','{}'));
   return{origin:location.origin,checks};
  });
  for(const check of row.checks){const expected=check.path==='/api/csa/wallet'?200:check.path==='/api/slots/spin'?410:401;assert.equal(check.status,expected,origin+check.path);assert.doesNotMatch(JSON.stringify(check.body),/signature|secret|connectionString|ledger_entries|balance_before|fingerprint|@players/);}
  rows.push(row);await context.close();
 }
 const context=await browser.newContext(),page=await context.newPage();const health=await page.goto('https://superwin-csa-wallet-runtime-staging.up.railway.app/health',{waitUntil:'domcontentloaded',timeout:30000});const body=await health.json();assert.equal(health.status(),200);assert.equal(body.walletReady,true);assert.equal(body.currency,'ETB');await context.close();
 const report={at:new Date().toISOString(),productionFinancialMutations:0,validProductionWagers:0,authenticatedNativeGameplayVerified:false,health:body,rows};
 await mkdir(new URL('../server/evidence/',import.meta.url),{recursive:true});await writeFile(new URL('../server/evidence/official-live.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,origins:rows.length,negativeChecks:rows.reduce((n,r)=>n+r.checks.length,0),walletReady:true,productionFinancialMutations:0}));
}catch(error){console.error(JSON.stringify({error:error.name,message:error.message?.split('\n')[0]}));process.exitCode=1;}finally{await browser.close();}
