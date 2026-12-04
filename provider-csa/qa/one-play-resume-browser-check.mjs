// Browser input/state regression only. All accounts, login and destinations are
// explicit local fixtures; there is no production authentication or money.
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root='https://fixture.test',game='/games/csa_58059',rows=[];
const [resume,client,preferences]=await Promise.all(['play-resume.mjs','game.mjs','preferences.mjs'].map(n=>readFile(new URL('../client/'+n,import.meta.url),'utf8')));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
try{for(const width of [390,1280])for(const scenario of ['guest','owner','back']){
 const context=await browser.newContext({viewport:{width,height:844},hasTouch:true}),page=await context.newPage(),errors=[];let role=scenario==='owner'?'owner':null,prompts=0,posts=0,successes=0,gameGets=0;
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!==root)return route.abort();
  if(url.pathname==='/resume.mjs')return route.fulfill({contentType:'text/javascript',body:resume});
  if(url.pathname==='/game.mjs')return route.fulfill({contentType:'text/javascript',body:client});
  if(url.pathname==='/preferences.mjs')return route.fulfill({contentType:'text/javascript',body:preferences});
  if(url.pathname==='/api/machine-session')return route.fulfill({json:{authenticated:!!role}});
  if(url.pathname==='/api/me')return route.fulfill({json:{role,status:'active'}});
  if(url.pathname==='/api/csa/launch'){posts++;return route.fulfill({status:401,json:{error:'PLAYER_LOGIN_REQUIRED'}});}
  if(url.pathname==='/prompt'){prompts++;return route.fulfill({status:204});}
  if(url.pathname==='/login'){role='player';return route.fulfill({json:{ok:true}});}
  if(url.pathname===game){gameGets++;if(role==='player'){successes++;return route.fulfill({contentType:'text/html',body:'<h1 id="native">ISOLATED NATIVE DESTINATION</h1>'});}
   return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body data-state="loading"><strong id="title"></strong><p id="status"></p><button id="retry" hidden>Play</button><a id="signin" hidden>Sign in</a><script type="module" src="/game.mjs"></script></body></html>'});}
  return route.fulfill({contentType:'text/html',body:`<!doctype html><html><body><div class="header-actions"><button class="login-button" onclick="fetch('/prompt');document.querySelector('form').hidden=false">Login</button></div><form hidden onsubmit="event.preventDefault();fetch('/login',{method:'POST'}).then(()=>{document.querySelector('.login-button').remove();this.hidden=true})"><input name="phone" aria-label="Phone"><input name="password" type="password" aria-label="Password"><button>Login</button></form><a id="play" href="${game}">Play Now</a><script type="module">import{preparePlayLink}from'/preferences.mjs';preparePlayLink(document.querySelector('#play'));</script><script type="module" src="/resume.mjs"></script></body></html>`});
 });
 if(scenario==='guest'){
  await page.goto(root+game);await page.locator('input[type=password]').waitFor({state:'visible'});assert.equal(prompts,1);assert.equal(posts,1);assert.equal(new URL(page.url()).searchParams.get('return_to'),game);
  await page.getByLabel('Phone',{exact:true}).fill('ISOLATED PLAYER');await page.getByLabel('Password',{exact:true}).fill('fixture-only-password');await page.locator('form button').tap();await page.locator('#native').waitFor();assert.equal(successes,1);assert.equal(gameGets,2);assert.equal(context.pages().length,1);rows.push({width,case:'one Play → original login → same intended native game',prompts,successfulSessions:successes});
 }else if(scenario==='owner'){
  await page.goto(root+'/?return_to='+encodeURIComponent(game));await page.locator('input[type=password]').waitFor({state:'visible'});await page.waitForTimeout(1000);assert.equal(gameGets,0);assert.equal(successes,0);assert.equal(prompts,1);rows.push({width,case:'a non-Player account cannot cause an endless Play/login loop',gameGets});
 }else{
  await page.goto(root);await page.locator('#play').waitFor();await page.evaluate(()=>{const link=document.querySelector('#play');link.dataset.launching='1';link.setAttribute('aria-busy','true');window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});assert.equal(await page.locator('#play').getAttribute('data-launching'),null);assert.equal(await page.locator('#play').getAttribute('aria-busy'),null);rows.push({width,case:'Back restores a usable Play button immediately'});
 }
 assert.deepEqual(errors,[]);await context.close();
}const result={passed:true,fixtureOnly:true,productionRequests:0,productionMoneyMovements:0,rows};await writeFile('/workspace/recovery/one-play-resume-browser.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));}finally{await browser.close();}
