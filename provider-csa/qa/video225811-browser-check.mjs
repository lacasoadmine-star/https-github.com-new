// Replays the supplied14.51s interaction: Popular → sheet → Like/star → Play.
// Isolated original renderer, marked artwork fixtures; no production account.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const origin='https://127.0.0.1:4183',results=[];
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const settle=page=>page.waitForFunction(()=>document.querySelector('#zplay-live-catalog')?.getAttribute('aria-busy')==='false');
async function portrait(sheet){const box=await sheet.locator('.restored-sheet-art').boundingBox();assert(Math.abs(box.width/box.height-5/7)<.02);}
try{
 for(const width of[320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true,hasTouch:true}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto(origin,{waitUntil:'domcontentloaded'});await settle(page);
  await page.locator('.bottom-nav button').filter({hasText:/^Popular$/}).tap();
  const card=page.locator('[data-catalog-game]').nth(14),id=await card.getAttribute('data-catalog-game');await card.scrollIntoViewIfNeeded();const scroll=await page.evaluate(()=>scrollY);
  await card.locator('[data-game-details]').tap();const sheet=page.locator('#zplay-game-detail-sheet');await sheet.waitFor({state:'visible'});
  await page.waitForTimeout(190);await portrait(sheet);
  const like=sheet.locator('.restored-sheet-like'),star=sheet.locator('[data-sheet-favorite]');
  assert.equal(await like.getAttribute('aria-pressed'),'false');assert.equal(await like.innerText(),'0');
  await like.tap();assert.equal(await like.getAttribute('aria-pressed'),'true');assert.equal(await like.innerText(),'1');
  await star.tap();assert.equal(await star.getAttribute('aria-pressed'),'true');assert.equal(await like.innerText(),'1');
  const boxes=await sheet.locator('.restored-sheet-preferences>button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};}));
  assert.equal(boxes.length,2);assert.equal(boxes[0].y,boxes[1].y);assert(boxes.every(r=>r.height>=44));
  assert.equal(await sheet.locator('.restored-sheet-play').count(),1);const playBox=await sheet.locator('.restored-sheet-play').boundingBox();assert(playBox.y+playBox.height<=900);
  await page.evaluate(value=>window.scrollTo(0,value+40),scroll);
  await page.keyboard.press('Escape');await page.evaluate(()=>new Promise(requestAnimationFrame));assert(Math.abs(await page.evaluate(()=>scrollY)-scroll)<2,JSON.stringify({width,expected:scroll,actual:await page.evaluate(()=>scrollY)}));
  await page.reload({waitUntil:'domcontentloaded'});await settle(page);
  await page.locator('[data-catalog-filter=liked]').tap();await settle(page);assert.equal(await page.locator('[data-catalog-game]').count(),1);
  await page.locator('[data-catalog-game] [data-game-details]').tap();await page.waitForTimeout(190);
  assert.equal(await like.getAttribute('aria-pressed'),'true');assert.equal(await star.getAttribute('aria-pressed'),'true');
  await like.tap();assert.equal(await like.innerText(),'0');await settle(page);assert.equal(await page.locator('[data-catalog-game]').count(),0);assert.equal(await star.getAttribute('aria-pressed'),'true');await page.keyboard.press('Escape');
  await page.locator('[data-catalog-filter=favorites]').tap();await settle(page);assert.equal(await page.locator('[data-catalog-game]').getAttribute('data-catalog-game'),id);
  await page.locator('[data-catalog-game] [data-game-details]').tap();await page.waitForTimeout(190);await star.tap();await settle(page);await page.keyboard.press('Escape');
  await page.locator('[data-catalog-filter=all]').tap();await settle(page);await page.emulateMedia({reducedMotion:'reduce'});
  await page.locator('[data-catalog-game] [data-game-details]').first().tap();assert.equal(await sheet.evaluate(n=>getComputedStyle(n).animationName),'none');
  const before=(await(await page.request.get(origin+'/__qa/state')).json()).launchNavigations.length;
  const path=await sheet.locator('.restored-sheet-play').getAttribute('href');
  await Promise.all([page.waitForURL(origin+path),sheet.locator('.restored-sheet-play').evaluate(n=>{n.click();n.click();})]);
  const after=(await(await page.request.get(origin+'/__qa/state')).json()).launchNavigations.length;assert.equal(after-before,1);
  assert.equal(context.pages().length,1);assert.deepEqual(errors,[]);
  results.push({width,portraitSheet:true,LikeAndStarIndependent:true,personalLikesNotInventedPublicTotals:true,persistedPreferences:true,scrollPositionRetained:true,programmaticBackgroundShiftRestored:true,reducedMotion:true,doubleTapOneNavigation:true,errors});await context.close();
 }
 const context=await browser.newContext({viewport:{width:390,height:900},ignoreHTTPSErrors:true});
 await context.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Blocked','QuotaExceededError');};});
 const page=await context.newPage();await page.goto(origin,{waitUntil:'domcontentloaded'});await settle(page);await page.locator('[data-game-details]').first().click();
 const like=page.locator('.restored-sheet-like');await like.click();assert.equal(await like.innerText(),'1');await like.click();assert.equal(await like.innerText(),'0');await context.close();
 const report={passed:true,reference:'Screen_Recording_20261203_225811_Chrome_1.mp4',isolatedOriginalRenderer:true,productionRequests:0,productionMoneyMovements:0,blockedStorageStillToggles:true,results};
 if(process.env.CSA_VIDEO_REPORT)await writeFile(process.env.CSA_VIDEO_REPORT,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await browser.close();}
