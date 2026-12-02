// Marked local fixtures only. No account, provider, financial or production calls.
import pw from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js';
import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';
const browser=await pw.chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const report={at:new Date().toISOString(),checks:[],productionCalls:0,financialCalls:0};
async function check(name,fn){await fn();report.checks.push(name);}
try{
 for(const width of[390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width===390,hasTouch:true,ignoreHTTPSErrors:true});await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());const page=await context.newPage();let days=0;
  await page.route('**/api/csa/winners?period=day',async route=>{days++;await new Promise(r=>setTimeout(r,650));await route.continue().catch(()=>{});});
  await page.goto('https://127.0.0.1:4183');const winners=page.locator('.csa-winners');await page.waitForFunction(()=>document.querySelector('.csa-winner-card'));
  await check(width+': Monthly shows exact ETB amount, masked player, GMT+3 time and real game cover',async()=>{
   assert.equal(await winners.getByRole('tab',{name:'MONTHLY'}).getAttribute('aria-selected'),'true');assert.equal(await winners.locator('.csa-winner-amount').innerText(),'1 234 567.89 ETB');assert.equal(await winners.locator('.csa-winner-player').innerText(),'10****003');assert.match(await winners.locator('time').innerText(),/03\/12\/2026, 01:15:00/);assert.equal(await winners.locator('img').getAttribute('alt'),'JetX');const box=await winners.boundingBox();assert.ok(box.width<=width);
  });
  await check(width+': cached Monthly cancels a pending Daily response instead of mixing periods',async()=>{
   await winners.getByRole('tab',{name:'DAILY'}).tap();await page.waitForTimeout(100);await winners.getByRole('tab',{name:'MONTHLY'}).tap();await page.waitForTimeout(800);assert.equal(await winners.getAttribute('data-period'),'month');assert.equal(await winners.locator('.csa-winner-amount').innerText(),'1 234 567.89 ETB');
  });
  await check(width+': Daily and keyboard tabs update from the selected period',async()=>{
   await winners.getByRole('tab',{name:'DAILY'}).tap();await page.waitForFunction(()=>document.querySelector('.csa-winner-amount')?.textContent==='500.25 ETB');await winners.getByRole('tab',{name:'DAILY'}).focus();await page.keyboard.press('Home');assert.equal(await winners.getByRole('tab',{name:'MONTHLY'}).getAttribute('aria-selected'),'true');assert.equal(await winners.locator('.csa-winner-amount').innerText(),'1 234 567.89 ETB');assert.equal(days,2);
  });
  await check(width+': winner card opens the original detail with one original game Play route',async()=>{
   await winners.locator('.csa-winner-card').tap();const sheet=page.locator('#zplay-game-detail-sheet');await sheet.waitFor({state:'visible'});assert.equal(await sheet.locator('[data-sheet-launch]').count(),1);assert.match(await sheet.locator('[data-sheet-launch]').getAttribute('href'),/^\/games\/csa_/);assert.ok(await sheet.getByText('JetX',{exact:true}).count()>0);await sheet.locator('[data-sheet-close]').tap();
  });
  await winners.scrollIntoViewIfNeeded();await page.screenshot({path:new URL('./artifacts/winners-'+width+'.png',import.meta.url).pathname});await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:844},ignoreHTTPSErrors:true});const page=await context.newPage();await page.route('**/api/csa/winners?*',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"WINNERS_UNAVAILABLE"}'}));await page.goto('https://127.0.0.1:4183');await page.waitForFunction(()=>document.querySelector('.csa-winners')?.getAttribute('aria-busy')==='false');
 await check('failed winner feed never invents records, inserts error prose, or blocks the game catalogue',async()=>{assert.equal(await page.locator('.csa-winner-card').count(),0);assert.doesNotMatch(await page.locator('.csa-winners').innerText(),/unavailable|error|try again|123/);assert.ok(await page.locator('[data-catalog-game]').count()>0);});await context.close();report.passed=true;
}catch(e){report.passed=false;report.error=e.stack;process.exitCode=1;}
finally{await browser.close();await writeFile(new URL('./artifacts/winners-browser-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));}
