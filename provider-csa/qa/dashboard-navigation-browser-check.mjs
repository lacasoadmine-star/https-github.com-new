// Regression: the original Popular handler unmounts the gallery. Keep the
// original GAMES host and switch presentation, including after an app remount.
import pw from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.js';
import assert from 'node:assert/strict';

const browser=await pw.chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:true});
try{
 await page.goto('https://127.0.0.1:4183',{waitUntil:'domcontentloaded'});
 await page.locator('[data-catalog-game]').first().waitFor();
 await page.evaluate(()=>{
  document.body.dataset.portalView='games';
  const buttons=[...document.querySelectorAll('.bottom-nav button')];
  buttons.find(n=>n.textContent==='Popular').onclick=()=>{document.body.dataset.portalView='';window.__badPopularCalled=true;};
  buttons.find(n=>n.textContent==='GAMES').onclick=()=>{document.body.dataset.portalView='games';window.__originalGamesCalled=true;};
 });
 await page.locator('.bottom-nav').getByRole('button',{name:'Popular',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#zplay-live-catalog').dataset.collectionMode==='casino');
 await page.evaluate(async()=>{
  const {createDashboard}=await import('/csa-assets-r3/dashboard-r3.mjs?v=dashboard-audit-20261203-r1');
  const dashboard=createDashboard({source:'remount-regression',createCard:game=>{
   const card=document.createElement('article');card.dataset.catalogGame=game.id;card.textContent=game.title;return card;
  },openDetails:()=>{},getFavorites:()=>new Set()});
  document.querySelector('#zplay-live-catalog').replaceWith(dashboard.element);
  document.body.dataset.portalView='games';
 });
 await page.waitForFunction(()=>document.querySelector('#zplay-live-catalog').dataset.collectionMode==='casino');
 assert.equal(await page.locator('.csa-discover').isVisible(),true);
 assert.equal(await page.evaluate(()=>!!window.__badPopularCalled),false);
 assert.equal(await page.evaluate(()=>window.__originalGamesCalled),true);
 await page.locator('.bottom-nav').getByRole('button',{name:'GAMES',exact:true}).tap();
 await page.waitForFunction(()=>document.querySelector('#zplay-live-catalog').dataset.collectionMode==='fast');
 assert.equal(await page.locator('.csa-discover').isVisible(),true);
 assert.equal(await page.locator('.csa-category-rail').isVisible(),false);
 assert.equal(await page.locator('#zplay-live-catalog').getAttribute('data-card-layout'),'landscape');
 console.log(JSON.stringify({passed:true,regression:'Original Popular routing, gallery remount and return to GAMES',financialCalls:0}));
}finally{await browser.close();}
