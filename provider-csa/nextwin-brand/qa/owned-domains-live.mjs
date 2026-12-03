// Published owned-domain guest smoke; never signs in or launches a game.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=new URL('../evidence/',import.meta.url),out=new URL('owned-domains/',root);await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const results=[];
async function guest(origin,width){
 const context=await browser.newContext({viewport:{width,height:900},isMobile:width<700,hasTouch:width<700});
 const page=await context.newPage(),errors=[],blockedWrites=[];page.on('pageerror',error=>errors.push(error.message));
 await context.route('**/*',route=>{const request=route.request();if(request.method()!=='GET'){blockedWrites.push({method:request.method(),path:new URL(request.url()).pathname});return route.abort();}return route.continue();});
 const response=await page.goto(origin+'/',{waitUntil:'domcontentloaded'});assert.equal(response.status(),200);assert.equal(new URL(page.url()).origin,origin);
 return{context,page,errors,blockedWrites};
}
try{
 for(const width of [390,1280]){
  const origin='https://superwinn.net',f=await guest(origin,width),{page}=f;
  await page.locator('.site-brand').filter({hasText:'superwinn.net'}).waitFor();await page.locator('#zplay-live-catalog .csa-feature-card').first().waitFor();await page.waitForTimeout(700);
  const shell=await page.evaluate(()=>({url:location.href,title:document.title,brand:document.querySelector('.site-brand').textContent,cashback:document.querySelector('.cashback').textContent,logo:getComputedStyle(document.querySelector('.site-brand')).backgroundImage,theme:getComputedStyle(document.querySelector('#zplay-live-catalog')).backgroundImage,overflow:document.documentElement.scrollWidth>innerWidth,styles:[...document.querySelectorAll('link[rel="stylesheet"]')].map(link=>link.getAttribute('href')),scripts:[...document.querySelectorAll('script[src]')].map(script=>script.getAttribute('src'))}));
  assert.equal(shell.title,'superwinn.net');assert.equal(shell.brand,'superwinn.net');assert.ok(shell.cashback.includes('superwinn.net'));assert.equal(shell.logo,'none');assert.equal(shell.overflow,false);assert.ok(shell.theme.includes('gradient'));assert.ok(shell.styles.some(path=>path.includes('/csa-assets-r3/nextwin-player.css')));assert.ok(shell.scripts.some(path=>path.includes('/csa-assets-r3/nextwin-player.mjs')));
  await page.screenshot({path:new URL('player-'+width+'.png',out).pathname,fullPage:false});
  await page.locator('#zplay-live-catalog .csa-feature-card').first().click();const sheet=page.locator('#zplay-game-detail-sheet[open]');await sheet.waitFor();const href=await sheet.locator('a').filter({hasText:/play/i}).getAttribute('href');assert.ok(/^\/games\/csa_[a-z0-9_-]+\/?$/.test(href),href);
  await page.screenshot({path:new URL('detail-'+width+'.png',out).pathname,fullPage:false});await sheet.locator('.restored-sheet-close').click();await page.getByRole('button',{name:'Login',exact:true}).click();await page.locator('input[type="password"]').waitFor();assert.equal(new URL(page.url()).origin,origin);
  assert.deepEqual(f.errors,[]);assert.ok(f.blockedWrites.every(request=>request.path==='/_player/presence'));
  results.push({portal:'player',width,...shell,originalDetails:true,originalPlayHref:href,originalLoginOpens:true,blockedWrites:f.blockedWrites,errors:f.errors});await f.context.close();
 }
 {
  const origin='https://agentsystem.superwinn.net',f=await guest(origin,390),{page}=f;
  await page.locator('input[type="password"]').waitFor();
  const shell=await page.evaluate(()=>({url:location.href,title:document.title,text:document.body.innerText,background:getComputedStyle(document.body).backgroundColor,backgroundImage:getComputedStyle(document.body).backgroundImage,overflow:document.documentElement.scrollWidth>innerWidth,inputs:[...document.querySelectorAll('input')].map(input=>({type:input.type,name:input.name,placeholder:input.placeholder})),playerTheme:document.documentElement.classList.contains('nextwin-player')}));
  assert.ok(shell.text.toLowerCase().includes('superwinn.net'),shell.text);assert.equal(shell.playerTheme,false);assert.equal(shell.overflow,false);assert.ok(shell.inputs.some(input=>input.type==='password'));assert.ok(shell.inputs.some(input=>input.type==='text'||input.type==='tel'));assert.deepEqual(f.errors,[]);assert.deepEqual(f.blockedWrites,[]);
  await page.screenshot({path:new URL('agent-390.png',out).pathname,fullPage:false});results.push({portal:'agent',width:390,...shell,blockedWrites:f.blockedWrites,errors:f.errors});await f.context.close();
 }
 const report={passed:true,publishedAssets:true,productionWrites:0,authenticatedActions:0,results};await writeFile(new URL('owned-domains-live.json',root),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();}
