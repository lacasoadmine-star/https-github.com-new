// Isolated existing renderer/catalogue. Native callbacks are counted locally;
// actual guest Sign in is separately checked on the existing live application.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const origin='https://127.0.0.1:'+Number(process.env.CSA_DASHBOARD_QA_PORT||4183);
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const rows=[],settle=page=>page.waitForFunction(()=>document.querySelector('#zplay-live-catalog')?.getAttribute('aria-busy')==='false');
try{
 for(const width of [320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:true,ignoreHTTPSErrors:true}),page=await context.newPage(),errors=[];
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await context.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
   document.body.dataset.portalView='home';window.nativeCalls={deposit:0,withdraw:0};
   const actions=document.createElement('div');actions.className='deposit-actions';actions.hidden=true;
   const withdraw=document.createElement('button');withdraw.textContent='Withdraw';withdraw.addEventListener('click',()=>window.nativeCalls.withdraw++);actions.append(withdraw);document.body.append(actions);
   for(const button of document.querySelectorAll('.bottom-nav button'))button.addEventListener('click',()=>{const label=button.textContent.trim().toLowerCase();if(label==='deposit'){window.nativeCalls.deposit++;return;}document.body.dataset.portalView=label==='home'?'home':'games';});
  }));
  page.on('pageerror',e=>errors.push(e.message));await page.goto(origin,{waitUntil:'domcontentloaded'});await settle(page);
  assert.equal(await page.locator('.csa-home-wallet').isVisible(),true);assert.equal(await page.locator('.csa-view-tabs').isVisible(),false);
  assert.equal(await page.locator('input[type=password]').count(),0);
  // An unconfigured Telegram link must stay absent, rather than point elsewhere.
  assert.equal(await page.locator('.csa-home-telegram').isVisible(),false);
  await page.locator('.csa-home-wallet button').filter({hasText:/^Deposit$/}).tap();
  await page.locator('.csa-home-wallet button').filter({hasText:/^Withdraw$/}).tap();
  assert.deepEqual(await page.evaluate(()=>window.nativeCalls),{deposit:1,withdraw:1});
  const hero=page.locator('.csa-hero');await hero.scrollIntoViewIfNeeded();const before=await page.locator('.csa-hero-slide:not([hidden])').getAttribute('data-csa-hero');
  await hero.dispatchEvent('pointerdown',{pointerType:'touch',clientX:250,bubbles:true});await hero.dispatchEvent('pointerup',{pointerType:'touch',clientX:80,bubbles:true});
  assert.notEqual(await page.locator('.csa-hero-slide:not([hidden])').getAttribute('data-csa-hero'),before);
  await page.locator('.csa-hero-slide:not([hidden])').tap();const sheet=page.locator('#zplay-game-detail-sheet');await sheet.waitFor({state:'visible'});
  assert.equal(await sheet.locator('[data-sheet-launch]').count(),1);assert.match(await sheet.locator('[data-sheet-launch]').getAttribute('href'),/^\/games\/csa_\d+$/);await sheet.locator('[data-sheet-close]').tap();
  const dot=await page.locator('.csa-hero-dots button').first().boundingBox();assert.ok(dot.width>=44&&dot.height>=44);
  // A pointer released outside the banner must not pause its timer forever.
  await hero.dispatchEvent('pointerdown',{pointerType:'mouse',clientX:120,bubbles:true});await page.locator('body').dispatchEvent('pointerup',{pointerType:'mouse',clientX:1,bubbles:true});
  const active=await page.locator('.csa-hero-slide:not([hidden])').getAttribute('data-csa-hero');await page.evaluate(()=>document.activeElement?.blur());
  await page.waitForFunction(prior=>document.querySelector('.csa-hero-slide:not([hidden])')?.dataset.csaHero!==prior,active,{timeout:9000});
  for(const [shortcut,wanted] of [['Slots','slots'],['Live Casino','live']]){
   await page.locator('.csa-home-nav button').filter({hasText:new RegExp('^'+shortcut+'$')}).tap();await settle(page);
   assert.equal(await page.locator('.csa-home-wallet').isVisible(),false);assert.equal(await page.locator('select[aria-label="Game type"]').inputValue(),wanted);
   await page.locator('.bottom-nav button').filter({hasText:/^Home$/}).tap();await settle(page);await page.locator('.csa-home-wallet').waitFor({state:'visible'});
  }
  await page.locator('.csa-home-nav button').filter({hasText:/^My Games$/}).tap();await settle(page);assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-saved-view'),'true');
  await page.locator('.bottom-nav button').filter({hasText:/^Home$/}).tap();await settle(page);assert.equal(await hero.isVisible(),true);
  await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.csa-hero-slide:not([hidden])').evaluate(n=>getComputedStyle(n).animationName),'none');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.deepEqual(errors,[]);
  rows.push({width,publicHome:true,nativeCallbacksExactlyOnce:true,noInventedPromotion:true,swipeThenFirstTap:true,releaseOutsideResumes:true,homeShortcutFilters:true,myGamesHomeRoundTrip:true,reducedMotion:true,noOverflowOrPageErrors:true});await context.close();
 }
 const report={passed:true,fixtureOnly:true,providerCalls:0,financialCalls:0,rows};await writeFile(process.env.CSA_ENTRY_HOME_REPORT||'/workspace/recovery/entry-home-browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
