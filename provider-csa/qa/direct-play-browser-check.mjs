// Isolated native document-embed contract; no production credentials/wagers.
import https from 'node:https';
import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from '/opt/codex/runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
import {installCsa} from '../worker.mjs';
const origin='https://127.0.0.1:4183',cookie='sw_session=isolated-browser-fixture',games=['1','2','58059'].map(game_id=>({game_id,name:'Isolated '+game_id,studio:'fixture',category:'crash'}));
let sessions=[],auth=0,clientPosts=0;
const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://wallet.test',CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret',SSG_OFFICIAL_REFERENCES:{get:async()=>({games,studios:[]})}};
const app=installCsa({fetch:async request=>{auth++;assert.equal(request.headers.get('cookie'),cookie);return Response.json({authenticated:true});}}),saved=globalThis.fetch;
globalThis.fetch=async(input,options={})=>{const request=input instanceof Request?input:new Request(input,options),url=new URL(request.url);
 if(url.pathname==='/health')return Response.json({service:'superwin-csa-wallet',walletReady:true,currency:'ETB'});
 if(url.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
 if(url.pathname==='/api/csa/session'){assert.equal(request.headers.get('cookie'),cookie);assert.equal(request.headers.get('origin'),origin);assert.deepEqual(await request.json(),{});return Response.json({player_id:'original-browser-fixture',phone:'+251911000000'});}
 if(url.pathname==='/v1/sessions'){sessions.push(await request.json());return Response.json({launch_url:'https://api.casinosoftwareaggregator.com:4183/play/isolated-browser-fixture'});}
 throw Error('Unexpected isolated request');
};
const server=https.createServer({key:await readFile(new URL('fixture-key.pem',import.meta.url)),cert:await readFile(new URL('fixture-cert.pem',import.meta.url))},async(req,res)=>{try{
 const url=new URL(req.url,origin);let response;
 if(url.pathname==='/')response=new Response('<!doctype html><html><body>'+games.map(g=>'<a id="play-'+g.game_id+'" href="/games/csa_'+g.game_id+'">Play Now '+g.game_id+'</a>').join('<br>')+'</body></html>',{headers:{'content-type':'text/html'}});
 else if(url.pathname==='/play/isolated-browser-fixture')response=new Response('<!doctype html><html><body><h1 id="native">ISOLATED PROVIDER DESTINATION</h1></body></html>',{headers:{'content-type':'text/html'}});
 else if(url.pathname==='/favicon.ico')response=new Response(null,{status:204});
 else {if(req.method==='POST')clientPosts++;response=await app.fetch(new Request(url,{headers:req.headers}),env,{});}
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500);res.end(error.message);}});
await new Promise(resolve=>server.listen(4183,'127.0.0.1',resolve));
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP api.casinosoftwareaggregator.com 127.0.0.1']}),report={isolated:true,productionMoneyMovements:0,checks:[]};
try{for(const width of[390,1280])for(const game of games){sessions=[];auth=0;clientPosts=0;const context=await browser.newContext({viewport:{width,height:844},ignoreHTTPSErrors:true}),page=await context.newPage(),errors=[],requests=[];await context.addCookies([{name:'sw_session',value:'isolated-browser-fixture',url:origin}]);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>requests.push({path:new URL(r.url()).pathname,method:r.method()}));

 await page.goto(origin);await page.locator('#play-'+game.game_id).click();await page.frameLocator('#native-game').locator('#native').waitFor();assert.equal(page.url(),origin+'/games/csa_'+game.game_id);assert.equal(await page.locator('body').getAttribute('data-state'),'native');assert.equal(sessions.length,1);assert.equal(sessions[0].game_id,game.game_id);assert.equal(sessions[0].currency,'ETB');assert.equal(auth,1);assert.equal(clientPosts,0);assert.equal(await page.locator('iframe').count(),1);assert.equal(await page.locator('#loader').count(),0);assert.equal(context.pages().length,1);assert.deepEqual(errors,[]);assert.equal(requests.filter(r=>r.path==='/games/csa_'+game.game_id).length,1);await page.goBack({waitUntil:'domcontentloaded'});assert.equal(page.url(),origin+'/');assert.equal(sessions.length,1);report.checks.push({width,game:game.game_id,oneClick:true,sessions:1,browserLaunchPosts:0,sameTab:true,embedded:true,backToOriginal:true});await context.close();}
 report.passed=true;
}finally{globalThis.fetch=saved;await browser.close();await new Promise(resolve=>server.close(resolve));await writeFile('/workspace/recovery/direct-play-browser.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
