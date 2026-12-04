// Candidate intercepts only owned presentation modules. Live mode has no
// interception: the existing public Home, phone auth and guest Play are real.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {assets} from '../assets.mjs';
import {patchDashboardSource} from '../dashboard-patch.mjs';
import {patchWithdrawalUi,patchVideoAccountUi} from '../withdrawal-code/ui-patch.mjs';
const live=process.env.VIDEO_UI_LIVE==='1',out='/workspace/recovery/reference-20261205/'+(live?'live-after':'candidate');
await mkdir(out,{recursive:true});
const lobby=patchDashboardSource(await readFile('/workspace/recovery/csa-player-lobby.mjs','utf8'));
const native=patchVideoAccountUi(patchWithdrawalUi(await readFile('/workspace/recovery/video-20261205-player-app.private.mjs','utf8')));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox'],...(process.env.HTTPS_PROXY?{proxy:{server:process.env.HTTPS_PROXY}}:{})}),rows=[];let lastPage;
try{for(const site of (live?['https://nextwin.superwinn.net','https://play.superwinn.net','https://superwin-player.apdiy61.workers.dev']:['https://nextwin.superwinn.net']))for(const width of [390,1280]){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:true}),page=await context.newPage(),errors=[],navigations=[],writes=[];lastPage=page;
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{const u=new URL(r.url());if(u.origin===site){if(r.isNavigationRequest()&&r.frame()===page.mainFrame()&&u.pathname.startsWith('/games/'))navigations.push(u.pathname);if(r.method()==='POST'&&u.pathname.startsWith('/api/'))writes.push(u.pathname);}});
 if(!live)await context.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==site)return r.continue();
  if(u.pathname==='/'){const response=await r.fetch(),body=(await response.text()).replace(/dashboard-r3\.(mjs|css)\?v=[^"'<>]+/g,'dashboard-r3.$1?v=video-touch-20261205-r1').replace(/withdrawal\.css\?v=[^"'<>]+/g,'withdrawal.css?v=video-touch-20261205-r1');return r.fulfill({response,body});}
  if(u.pathname==='/zplay-player-20261119-play-now-r1/lobby.mjs')return r.fulfill({contentType:'text/javascript',body:lobby});
  if(u.pathname==='/zplay-player-20261119-play-now-r1/player-app.mjs')return r.fulfill({contentType:'text/javascript',body:native});
  if(u.pathname.startsWith('/csa-assets-r3/')){const a=assets[u.pathname.slice('/csa-assets-r3/'.length)];if(a)return r.fulfill({contentType:a.type,body:a.body});}return r.continue();
 });
 await page.goto(site+'/',{waitUntil:'domcontentloaded',timeout:60000});const home=page.locator('.csa-home-wallet');await home.waitFor();
 assert.equal(await page.locator('input[type=password]').count(),0);assert.equal(await page.title(),'Nextwin.bet');assert.equal(await page.locator('.csa-view-tabs').isVisible(),false);
 await page.locator('.register-button').tap();const form=page.locator('.dialog-register .auth-form');await form.waitFor();
 assert.equal(await form.locator('input[name=username]').getAttribute('inputmode'),'tel');assert.equal(await form.locator('input[type=password]').count(),2);assert.equal(await form.locator('input[type=email],input[name=address]').count(),0);
 await page.getByRole('button',{name:'Close dialog',exact:true}).tap();await form.waitFor({state:'hidden'});
 await home.getByRole('button',{name:'Withdraw',exact:true}).tap();await page.locator('.dialog-login input[type=password]').waitFor();assert.equal(await page.locator('input[type=email]').count(),0);await page.getByRole('button',{name:'Close dialog',exact:true}).tap();
 await page.locator('.bottom-nav button').filter({hasText:/^GAMES$/}).tap();await page.locator('.restored-game-card').first().waitFor();
 await page.locator('.bottom-nav button').filter({hasText:/Popular/}).tap();await page.waitForFunction(()=>document.querySelector('#zplay-live-catalog')?.getAttribute('data-card-layout')==='portrait');
 await page.locator('[data-csa-view=mine]').tap();await page.locator('.bottom-nav button').filter({hasText:/^Home$/}).tap();await home.waitFor();
 const play=page.locator('.csa-hero-slide:not([hidden]) .csa-hero-play');await play.waitFor();await play.scrollIntoViewIfNeeded();await page.evaluate(()=>document.activeElement?.blur());
 const path=await play.getAttribute('href');assert.match(path,/^\/games\/csa_\d+$/);const box=await play.boundingBox();assert.ok(box.height>=44);
 await page.screenshot({path:out+'/home-'+new URL(site).hostname+'-'+width+'.png'});
 const moduleUrls=await page.evaluate(()=>[...new Set(performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/\/csa-assets-r3\/dashboard-r3\.mjs\?/.test(n)))]);assert.equal(moduleUrls.length,1);
 await play.tap();await page.waitForURL(u=>u.searchParams.get('return_to')===path,{timeout:45000});await page.locator('.dialog-login input[type=password]').waitFor({timeout:45000});
 // The proxy/candidate fetch can consume the HTTP redirect before Chromium
 // emits its first game request; the same-origin return target is observable.
 assert.ok(navigations.length<=1);for(const observed of navigations)assert.equal(observed,path);assert.equal(new URL(page.url()).origin,site);assert.equal(new URL(page.url()).searchParams.get('return_to'),path);assert.equal(context.pages().length,1);assert.equal(await page.locator('iframe,input[type=email]').count(),0);assert.deepEqual(writes,[]);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);assert.deepEqual(errors,[]);
 rows.push({site,width,publicHome:true,NextwinTitle:true,phonePasswordRegistration:true,noEmailAddressFields:true,withdrawOpensOriginalGuestLogin:true,retainedGamesPopularAndMyGames:true,heroPlayTouchHeight:box.height,oneTapReturnPath:path,gameNavigationRequestsObserved:navigations.length,singleDashboardModule:true,sameTab:true,originalLoginPreservesReturnPath:true,browserApiWrites:0,noIframe:true,noPageErrors:true});await context.close();
 }
 const report={passed:true,actualLiveWithoutInterception:live,authenticatedProductionGameRenderingVerified:false,productionMoneyMovements:0,rows};await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){if(lastPage&&!lastPage.isClosed()){await lastPage.screenshot({path:out+'/failure.png'});console.log(JSON.stringify(await lastPage.evaluate(()=>({view:document.body.dataset.portalView,catalogue:document.querySelector('#zplay-live-catalog')?.dataset,nav:[...document.querySelectorAll('.bottom-nav button')].map(n=>({text:n.textContent,class:n.className})),scripts:[...document.scripts].map(n=>n.src).filter(s=>/lobby|csa-assets/.test(s))}))));}throw error;}finally{await browser.close();}
