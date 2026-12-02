// Loopback-only browser fixture. No provider APIs, credentials or financial service.
import https from 'node:https';
import {readFile} from 'node:fs/promises';
import {assets} from '../assets.mjs';
import {installCsa} from '../worker.mjs';
const host='127.0.0.1',port=4180,origin=`https://${host}:${port}`;
const snapshot=JSON.parse(await readFile(new URL('../catalog-snapshot.json',import.meta.url),'utf8'));
const catalog={...snapshot,games:snapshot.games.map(g=>({...g,images:Object.fromEntries(Object.keys(g.images).map(shape=>[shape,origin+'/__qa/cover/'+encodeURIComponent(g.game_id)]))}))};
const state={error:null,delay:0,requests:[],launches:[]};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json'}});
const oldLobby='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Retained Player lobby fixture</title></head><body><main class="player-main"><section id="existing-games"><h1>Existing games</h1><article data-game-id="multi_hot_5_video"><a href="/games/multi_hot_5_video">Multi Hot 5</a></article><article data-game-id="foxy_hot_20_video"><a href="/games/foxy_hot_20_video">Foxy Hot 20</a></article><article data-game-id="habeshafortune5_native"><a href="/games/habeshafortune5_native">Habesha Fortune 5</a></article></section></main></body></html>';
// Minimal implementation of the exact HTMLRewriter append operation used by
// installCsa. This exercises the actual Worker branch with retained old HTML.
globalThis.HTMLRewriter=class{on(selector,handler){this.selector=selector;this.handler=handler;return this;}transform(response){const self=this;return new Response(new ReadableStream({async start(controller){let html=await response.text(),added='';self.handler.element({append(text){added+=text;}});html=html.replace('</'+self.selector+'>',added+'</'+self.selector+'>');controller.enqueue(new TextEncoder().encode(html));controller.close();}}),{status:response.status,headers:response.headers});}};
const worker=installCsa({async fetch(request){const path=new URL(request.url).pathname;if(path==='/')return new Response(oldLobby,{headers:{'content-type':'text/html; charset=utf-8'}});return new Response('Retained old route '+path,{status:200});}});
const env={PORTAL:'player',SSG_OFFICIAL_REFERENCES:{get:async key=>{if(key!=='csa/catalog-v1')throw Error('Unexpected fixture storage read');return catalog;}}};
const escaped=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const server=https.createServer({key:await readFile(new URL('./fixture-key.pem',import.meta.url)),cert:await readFile(new URL('./fixture-cert.pem',import.meta.url))},async(req,res)=>{
 try{const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks),url=new URL(req.url,origin);let response;
  if(url.pathname==='/__qa/state')response=json(state);
  else if(url.pathname==='/__qa/control'){const command=JSON.parse(body.toString()||'{}');state.error=command.error||null;state.delay=command.delay||0;response=json({ok:true});}
  else if(url.pathname.startsWith('/__qa/cover/')){const id=decodeURIComponent(url.pathname.split('/').at(-1)),game=catalog.games.find(g=>g.game_id===id);const color=Number(id)%2?'#184737':'#173d63';response=new Response(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="400" viewBox="0 0 540 400"><rect width="540" height="400" fill="${color}"/><circle cx="430" cy="70" r="170" fill="#ffffff08"/><path d="M0 350L540 60V400H0" fill="#00000018"/><text x="28" y="60" fill="#b5e4d0" font-family="Arial" font-size="18">ISOLATED COVER FIXTURE</text><text x="28" y="255" fill="white" font-family="Arial" font-size="29" font-weight="700">${escaped((game?.name||id).trim().slice(0,26))}</text><text x="28" y="300" fill="#acced1" font-family="Arial" font-size="20">${escaped(game?.studio_name||'Studio')}</text></svg>`,{headers:{'content-type':'image/svg+xml'}});}
  else if(url.pathname.startsWith('/__qa/game/'))response=new Response('<!doctype html><html><body style="background:#102c28;color:white;font:24px Arial;padding:40px"><h1>Isolated provider-demo fixture</h1><p>No provider account, game wager or wallet is connected.</p><button id="fixture-control">Test game control</button></body></html>',{headers:{'content-type':'text/html'}});
  else if(url.pathname==='/api/csa/launch'){
   const payload=JSON.parse(body.toString());state.launches.push({body:payload,cookiePresent:!!req.headers.cookie,origin:req.headers.origin,contentType:req.headers['content-type']});
   if(state.delay)await new Promise(resolve=>setTimeout(resolve,state.delay));
   const game=catalog.games.find(g=>g.game_id===payload.game_id);
   if(!game)response=json({error:'GAME_NOT_FOUND'},404);
   else if(state.error)response=json({error:state.error},state.error==='PLAYER_LOGIN_REQUIRED'?401:state.error==='INSUFFICIENT_CREDIT'?402:503);
   else response=json({launch_url:origin+'/__qa/game/'+game.game_id,demo:payload.mode==='demo',currency:'ETB'});
  }else{
   if(url.pathname==='/api/csa/games')state.requests.push({path:url.pathname,query:Object.fromEntries(url.searchParams),cookiePresent:!!req.headers.cookie});
   response=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,...(body.length?{body}:{} )}),env,{});
  }
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){res.writeHead(500,{'content-type':'application/json'});res.end(JSON.stringify({error:'FIXTURE_ERROR',message:error.message}));}
});
server.listen(port,host,()=>console.log(JSON.stringify({origin,games:catalog.games.length,studios:catalog.studios.length,liveProviderCalls:0,assetCount:Object.keys(assets).length})));
