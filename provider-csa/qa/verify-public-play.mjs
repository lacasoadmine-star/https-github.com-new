import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox'],proxy:{server:process.env.HTTPS_PROXY}});
try{
 const p=await b.newPage({viewport:{width:390,height:844},ignoreHTTPSErrors:true,hasTouch:true});
 const nav=[];p.on('response',r=>{if(r.request().isNavigationRequest()&&r.frame()===p.mainFrame()){const u=new URL(r.url());nav.push({path:u.pathname,status:r.status()});}});
 await p.goto('https://nextwin.superwinn.net/?view=games',{waitUntil:'domcontentloaded'});
 assert.equal(await p.getByRole('link',{name:'Support chat',exact:true}).first().getAttribute('href'),'https://t.me/Nextwinsupportofficail');
 await p.locator('[data-catalog-game]').first().waitFor({state:'attached'});
 assert.equal(await p.locator('.csa-local-game, #zplay-live-shortcut, a[href="/operations#local-game"]').count(),0);
 const search=p.locator('input[type=search]:visible').first();if(await search.count())await search.fill('Multihot5');
 const tile=p.getByRole('button',{name:/Multihot5/i}).first();
 if(!await p.locator('a[href="/games/csa_58069"]:visible').count()){
  if(await tile.isVisible())await tile.tap();else{
   const name=p.getByText('Multihot5',{exact:true}).filter({visible:true}).first();
   await name.waitFor({timeout:8000});await name.tap();
  }
 }
 const play=p.locator('a[href="/games/csa_58069"]:visible').first().or(p.getByRole('button',{name:/^Play(?: Now)?$/i}).first()).first();
 await play.waitFor({timeout:5000});const before=performance.now();await play.tap();await p.locator('input[type=password]:visible').first().waitFor({timeout:20000});
 assert.equal(new URL(p.url()).searchParams.get('return_to'),'/games/csa_58069');
 assert.equal(await p.locator('input[type=email]:visible, input[autocomplete="street-address"]:visible').count(),0);
 console.log(JSON.stringify({game:'Multihot5',playTaps:1,loginVisible:true,returnPath:'/games/csa_58069',elapsedToLoginMs:Math.round(performance.now()-before),navigation:nav}));
}finally{await b.close();}
