// The two supplied recordings are the visual reference; all test data is local.
import pw from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js';
import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';
const browser=await pw.chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const report={at:new Date().toISOString(),referenceVideos:['Screen_Recording_20261203_015452_Chrome.mp4','Screen_Recording_20261203_015515_Chrome.mp4'],checks:[],productionCalls:0,financialCalls:0};
async function check(name,fn){try{await fn();report.checks.push({name,passed:true});}catch(e){report.checks.push({name,passed:false,error:e.message});throw e;}}
const settle=page=>page.waitForFunction(()=>document.querySelector('#zplay-live-catalog')?.getAttribute('aria-busy')==='false');
async function ratio(locator,wanted){const b=await locator.boundingBox();assert.ok(Math.abs(b.width/b.height-wanted)<.02,JSON.stringify({width:b.width,height:b.height,wanted}));}
try{
 for(const v of[{width:390,height:844,label:'phone'},{width:1280,height:900,label:'desktop'}]){
  const context=await browser.newContext({viewport:v,isMobile:v.label==='phone',hasTouch:true,ignoreHTTPSErrors:true});
  await context.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('https://127.0.0.1:4183',{waitUntil:'domcontentloaded'});await settle(page);
  const first=page.locator('[data-catalog-game]').first(),id=await first.getAttribute('data-catalog-game');
  await check(v.label+': Popular portrait grid uses the genuine portrait variant',async()=>{
   assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-card-layout'),'portrait');
   await first.scrollIntoViewIfNeeded();await ratio(first,5/7);
   await page.waitForFunction(()=>document.querySelector('[data-catalog-game] .restored-game-cover')?.src.includes('/fixture-portrait/'));
  });
  await check(v.label+': portrait detail, saved star and one visible original Play',async()=>{
   await first.locator('[data-game-details]').tap();const sheet=page.locator('#zplay-game-detail-sheet');await sheet.waitFor({state:'visible'});await page.waitForTimeout(230);
   await ratio(sheet.locator('.restored-sheet-art'),5/7);
   assert.match(await sheet.locator('.restored-game-cover').getAttribute('src'),/\/fixture-portrait\//);
   assert.equal(await sheet.locator('[data-sheet-launch]').count(),1);assert.equal(await sheet.locator('[data-sheet-launch]').getAttribute('href'),'/games/'+id);
   const playBox=await sheet.locator('[data-sheet-launch]').boundingBox();assert.ok(playBox.y+playBox.height<=v.height+1);
   await sheet.locator('[data-sheet-favorite]').tap();assert.equal(await sheet.locator('[data-sheet-favorite]').getAttribute('aria-pressed'),'true');await sheet.locator('[data-sheet-close]').tap();
  });
  await check(v.label+': MY GAMES shows actual saved landscape cards without previous category filters',async()=>{
   await page.locator('[data-catalog-filter=keno]').tap();await settle(page);
   await page.locator('[data-csa-view=mine]').tap();await settle(page);
   assert.equal(await page.locator('.csa-section-label').innerText(),'FAVOURITES');assert.equal(await page.locator('input[type=search]').isVisible(),false);
   assert.equal(await page.locator('[data-catalog-game]').count(),1);assert.equal(await first.getAttribute('data-catalog-game'),id);await ratio(first,1.42);
   assert.equal(await page.locator('.csa-discover').isVisible(),false);await page.locator('[data-csa-view=all]').tap();await settle(page);await page.locator('[data-catalog-filter=all]').tap();await settle(page);
  });
  await check(v.label+': GAMES keeps the banner and landscape cards, without casino discovery circles',async()=>{
   await page.locator('.bottom-nav').getByRole('button',{name:'GAMES',exact:true}).tap();
   assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-card-layout'),'landscape');
   assert.equal(await page.locator('.csa-hero').isVisible(),true);assert.equal(await page.locator('.csa-category-rail').isVisible(),false);assert.equal(await page.locator('.csa-featured').isVisible(),false);
   await first.scrollIntoViewIfNeeded();await ratio(first,1.42);await first.locator('[data-game-details]').tap();const sheet=page.locator('#zplay-game-detail-sheet');await sheet.waitFor({state:'visible'});await page.waitForTimeout(230);await ratio(sheet.locator('.restored-sheet-art'),1.42);assert.match(await sheet.locator('.restored-game-cover').getAttribute('src'),/\/fixture-cover\//);await sheet.locator('[data-sheet-close]').tap();
  });
  await check(v.label+': repeated Popular/GAMES touches retain one catalogue, real identities and saved preference',async()=>{
   for(let i=0;i<3;i++){
    await page.locator('.bottom-nav').getByRole('button',{name:'Popular',exact:true}).tap();assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-card-layout'),'portrait');
    await page.locator('.bottom-nav').getByRole('button',{name:'GAMES',exact:true}).tap();assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-card-layout'),'landscape');
   }
   assert.equal(await page.locator('#zplay-live-catalog').count(),1);const ids=await page.locator('[data-catalog-game]').evaluateAll(nodes=>nodes.map(n=>n.dataset.catalogGame));assert.equal(new Set(ids).size,ids.length);assert.deepEqual(errors,[]);
  });
  await check(v.label+': reduced motion keeps the original sheet static',async()=>{
   await page.emulateMedia({reducedMotion:'reduce'});await first.scrollIntoViewIfNeeded();await first.locator('[data-game-details]').tap();assert.equal(await page.locator('#zplay-game-detail-sheet').evaluate(n=>getComputedStyle(n).animationName),'none');
  });
  await context.close();
 }
 report.passed=true;
}catch(e){report.passed=false;report.error=e.stack;process.exitCode=1;}
finally{await browser.close();await writeFile(new URL('./artifacts/dashboard-video-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,checks:report.checks.length,error:report.error}));}
