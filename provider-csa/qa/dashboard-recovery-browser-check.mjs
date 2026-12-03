// Original dashboard/card/detail fixture. Public catalogue requests only.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const origin='https://127.0.0.1:4183',results=[];
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const settled=page=>page.waitForFunction(()=>document.querySelector('#zplay-live-catalog')?.getAttribute('aria-busy')==='false');
try{
 for(const width of[320,390,1280]){
  const context=await browser.newContext({viewport:{width,height:900},ignoreHTTPSErrors:true,hasTouch:true}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin,{waitUntil:'domcontentloaded'});await settled(page);
  assert.equal(await page.locator('[data-catalog-game]').count(),48);
  await page.route('**/api/csa/lobby?*',route=>new URL(route.request().url()).searchParams.has('q')?route.fulfill({status:503,body:'temporary'}):route.continue());
  await page.locator('.restored-catalog-search input').fill('unmatched-recovery-case');await settled(page);
  assert.equal(await page.locator('[data-catalog-game]').count(),0,'old query cards must never represent a failed new search');
  assert.equal(await page.locator('[data-catalog-retry]').isVisible(),true);
  assert.equal(await page.locator('[data-csa-network]').isHidden(),true);
  await page.getByRole('button',{name:'Clear search',exact:true}).tap();await settled(page);
  assert.equal(await page.locator('[data-catalog-game]').count(),48);
  assert.equal(await page.locator('.restored-catalog-search input').inputValue(),'');
  assert.equal(await page.locator('.restored-catalog-search input').evaluate(n=>n===document.activeElement),true);
  assert.equal(await page.getByRole('button',{name:'Clear search',exact:true}).count(),0);
  await page.unroute('**/api/csa/lobby?*');
  await page.locator('[data-catalog-game]').first().evaluate(n=>n.dataset.recoveryIdentity='retained');
  await page.route('**/api/csa/lobby?*',route=>route.fulfill({status:503,body:'temporary'}));
  await page.locator('[data-catalog-filter=all]').click();await settled(page);
  assert.equal(await page.locator('[data-recovery-identity=retained]').count(),1,'same-query cached games must keep their original DOM/focus');
  await page.unroute('**/api/csa/lobby?*');
  await page.getByRole('button',{name:'Game filters',exact:true}).click();await page.getByRole('combobox',{name:'Game type',exact:true}).focus();await page.keyboard.press('Escape');
  assert.equal(await page.locator('#csa-game-filters').isHidden(),true);assert.equal(await page.getByRole('button',{name:'Game filters',exact:true}).getAttribute('aria-expanded'),'false');
  assert.equal(await page.getByRole('button',{name:'Game filters',exact:true}).evaluate(n=>n===document.activeElement),true);
  // Original native menu callbacks must not run their disconnected sections.
  await page.evaluate(()=>{
   const drawer=document.createElement('aside');drawer.className='drawer';drawer.style.cssText='position:fixed;top:80px;left:10px;z-index:99';
   for(const name of['LIVE CASINO','VIRTUAL SPORT','Nextwin JETX']){const button=document.createElement('button');button.textContent=name;button.onclick=()=>{window.__disconnectedSectionCalled=true;};drawer.append(button);}
   for(const name of['DEPOSIT','WITHDRAW']){const button=document.createElement('button');button.textContent=name;button.onclick=()=>{window.__nativeFinancialMenu=(window.__nativeFinancialMenu||[]).concat(name);};drawer.append(button);}
   document.body.append(drawer);
   const nav=document.querySelector('.bottom-nav');for(const button of nav.querySelectorAll('button'))if(button.textContent==='GAMES')button.onclick=()=>{document.body.dataset.portalView='games';};
  });
  for(const[name,category]of[['LIVE CASINO','live'],['VIRTUAL SPORT','virtual']]){
   await page.locator('.drawer>button').filter({hasText:name}).click();await settled(page);
   assert.equal(await page.locator('.csa-category[aria-pressed=true]').getAttribute('data-csa-category'),category);
   const state=await(await page.request.get(origin+'/__qa/state')).json();assert.equal(state.queries.at(-1).category,category);
   assert.equal(await page.locator('[data-catalog-game]').count(),category==='live'?48:12);
  }
  await page.locator('.bottom-nav button').filter({hasText:/^GAMES$/}).click();await settled(page);
  assert.equal(await page.locator('.csa-category[aria-pressed=true]').count(),0);assert.equal(await page.locator('[data-catalog-game]').count(),48);
  assert.equal(await page.evaluate(()=>!!window.__disconnectedSectionCalled),false);
  for(const name of['DEPOSIT','WITHDRAW'])await page.locator('.drawer>button').filter({hasText:new RegExp('^'+name+'$')}).click();
  assert.deepEqual(await page.evaluate(()=>window.__nativeFinancialMenu),['DEPOSIT','WITHDRAW']);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await page.locator('.drawer>button').filter({hasText:'Nextwin JETX'}).click();await page.waitForURL(origin+'/games/csa_58059');
  assert.equal(context.pages().length,1);assert.deepEqual(errors,[]);
  results.push({width,failedNewSearchNeverShowsPreviousCards:true,clearSearchAndKeyboardFocus:true,sameQueryCachePreserved:true,filterEscape:true,liveAndVirtualMenusUseActualCatalogue:true,originalFinancialMenuCallbacks:true,JetxOneClickSameTab:true,pageErrors:errors});
  await context.close();
 }
 const report={passed:true,isolatedOriginalDashboardFixture:true,productionMoneyMovements:0,results};
 if(process.env.CSA_RECOVERY_REPORT)await writeFile(process.env.CSA_RECOVERY_REPORT,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report));
}finally{await browser.close();}
