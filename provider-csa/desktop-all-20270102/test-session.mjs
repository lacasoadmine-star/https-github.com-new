import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
const [dir,raw,mode]=process.argv.slice(2);
const mod=k=>import(dir+'/'+k+'.mjs');
const {installCsa}=await mod('worker');
const {launchDevice,checkLaunch}=await mod('etb-session');
const {playShell}=await mod('play-shell');
const {gameDto}=await mod('catalogue');
const source=JSON.parse(read(raw));
const mobile=new Request('https://superwinn.net/',{headers:{'user-agent':'Android Mobile'}});
const desktop=new Request('https://superwinn.net/',{headers:{'user-agent':'Windows NT 10.0','sec-ch-ua-mobile':'?0'}});
const origin='https://superwinn.net',canonical='zplay_'+'3'.repeat(48);
let checked=0,mobileCount=0;
for(const g of source){
 assert.equal(launchDevice(g,desktop,'mobile'),'desktop');
 assert.equal(launchDevice(g,mobile,'desktop'),'desktop');
 if(g.mobile)mobileCount++;
 const game=gameDto(g);
 assert(game.cover&&game.portrait&&game.providerGameId===g.game_id);
 checked++;
}
const original=globalThis.fetch;
let launches=0,requests=0,subject,patch={},walletPatch={},observed=[];
const handler=installCsa({fetch:async()=>Response.json({authenticated:true})});
const key='12345678-1111-1111-aaaa-1234567890ab';
const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_SECRET:'testing-only',CSA_KEY_ID:'fixture',
 SSG_OFFICIAL_REFERENCES:{get:async()=>({games:source})},
 CSA_WALLET:{handle:async req=>{
   const b=await req.json();requests++;
   if(b.action==='create'){subject=b.game_id;return Response.json({id:key})}
   if(b.action==='heartbeat')return Response.json({active:true,expires:Date.now()+500000});
   assert.equal(b.action,'open');assert.equal(b.id,key);
   return Response.json({account_player_id:canonical,player_id:'internal',game_id:subject,email:'fixture@example.org',phone:'+10000000000',currency:'ETB',...walletPatch});
 }}};
globalThis.fetch=async(u,init)=>{
 const path=new URL(u).pathname;
 if(path==='/v1/account')return Response.json({wallet_url:origin+'/api/csa/wallet',status:'active',credit:1});
 assert.equal(path,'/v1/sessions');assert.equal(init.method,'POST');
 const d=JSON.parse(init.body);
 assert.equal(d.player_id,canonical);assert.equal(d.currency,'ETB');assert.equal(d.device,'desktop');assert.equal(d.game_id,subject);
 assert(!('balance' in d));observed.push(d.device);launches++;
 return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/test-session',session_id:'test-session',player_id:d.player_id,demo:false,currency:'ETB',...patch});
};
const login='sw_session='+'1'.repeat(64),headers={origin,cookie:login,'content-type':'application/x-www-form-urlencoded',accept:'application/json','x-superwin-play':'inline-v1'};
const go=(id,device)=>handler.fetch(new Request(origin+'/games/csa_'+id,{method:'POST',headers:{...headers,'user-agent':device},body:'mode=real'}),env,{});
try{
 for(const id of ['69877','x2d95704a31638fb']){
  for(const ua of ['Android Mobile','Windows NT 10.0']){
   const r=await go(id,ua);assert.equal(r.status,200);
   assert.equal((await r.json()).path,'/games/csa_'+id);assert.match(r.headers.get('set-cookie'),/HttpOnly/);
   assert.equal(observed.at(-1),'desktop');
  }
 }
 assert.equal(launches,4);
 for(const [ua,hint] of [['Mozilla/5.0 (iPhone; CPU iPhone OS 18_1)','?1'],['iPad','?0'],['Android','?1'],['Linux','?0']]){
  const r=await handler.fetch(new Request(origin+'/games/csa_69877',{method:'POST',headers:{...headers,'user-agent':ua,'sec-ch-ua-mobile':hint},body:'mode=real'}),env,{});
  assert.equal(r.status,200);assert.equal(observed.at(-1),'desktop');
 }
 const api=await handler.fetch(new Request(origin+'/api/csa/launch',{method:'POST',headers:{origin,cookie:login,'content-type':'application/json','sec-ch-ua-mobile':'?1','user-agent':'Android'},body:JSON.stringify({game_id:subject,mode:'real',device:'mobile',play_id:key})}),env,{});
 assert.equal(api.status,200);assert.equal(observed.at(-1),'desktop');
 const valid={session_id:'session',game_id:'69877',currency:'ETB',player_id:canonical,demo:false,launch_url:'https://api.casinosoftwareaggregator.com/play/session'};
 for(const p of [{currency:'USD'},{demo:true},{player_id:'wrong'},{game_id:'other'},{launch_url:valid.launch_url+'?currency=USD'},{launch_url:valid.launch_url+'?demo=true'},{launch_url:'https://api.casinosoftwareaggregator.com/demo/123'},...(mode==='strict'?[{currency:undefined},{player_id:undefined},{demo:undefined}]:[])]){
  patch=p;
  const r=await go('69877','Android');assert.notEqual(r.status,200);assert(!r.headers.has('set-cookie'));
 }
 patch={};walletPatch={currency:'USD'};
 const before=launches;assert.notEqual((await go('69877','Android')).status,200);assert.equal(launches,before);
 const doc=await playShell({url:valid.launch_url,id:key,title:'test',serverChecked:true}).text();
 assert(doc.includes('short-game-url.mjs')&&doc.includes('etb-fit-20270102-r1'));
 const css=await handler.fetch(new Request(origin+'/csa-assets-r3/play-session.css?v=etb-fit-20270102-r1'),env,{});
 assert.equal(css.status,200);assert.match(await css.text(),/safe-area-inset-bottom/);
 console.log(JSON.stringify({checked,mobileCount,desktop:checked,launches,requests,passed:true}));
}finally{globalThis.fetch=original}

// Only the exact archived id can furnish historical art and the original title.
if(mode==='strict'){
 const {winnerLabels}=await mod('directory');
 const {providerLaunchReadiness}=await mod('provider-launch-check');
 const archive=Array.from({length:11913},(_,i)=>({game_id:'archive'+i,name:'Historical game '+i,studio:'fixture',category:'slots',mobile:true,images:{}}));
 let gets=0;
 const kv={get:async()=>{gets++;return {games:archive}}};
 const snap={games:source};
 const current={game_id:'69877'};
 assert.equal((await winnerLabels(snap,kv,[current])).size,0);assert.equal(gets,0);
 const match=await winnerLabels(snap,kv,[current,{game_id:'archive6'},{game_id:'archive6'},{game_id:'missing'}]);
 assert.equal(gets,1);assert.equal(match.size,1);
 assert.equal(match.get('archive6').name,'Historical game 6');
 assert(!source.find(s=>s.game_id==='archive6'));
 const ready=async(verdict,account)=>{
  let calls=0;
  const target={PLAYER_ORIGIN:origin,REQUEST_GUARD:{getByName:()=>({providerPlayReadiness:async()=>verdict})}};
  const result=await providerLaunchReadiness(target,origin,{slot:0,read:async()=>{calls++; return account}});
  return [calls,result.ready];
 };
 const active={status:'active',wallet_url:origin+'/api/csa/wallet',credit:1};
 const retry={ready:false,transient:true,reason:'WALLET_CONNECTION_PENDING'};
 assert.deepEqual(await ready(retry,active),[1,true]);
 for(const p of [{status:'disabled'},{wallet_url:origin+'/other'},{credit:0}]){
   assert.deepEqual(await ready(retry,{...active,...p}),[1,false]);
 }
 assert.deepEqual(await ready({ready:false,reason:'PROVIDER_CREDIT_REQUIRED'},active),[0,false]);
 assert.deepEqual(await ready({ready:false,reason:'WALLET_CONNECTION_PENDING'},active),[0,false]);
 console.log('Historical labels and provider registration fail-closed checks passed');
}

// The request isn't dispatched until the complete guard has succeeded.
if(mode==='strict'){
 const {gameAdmission}=await mod('worker');
 const {revision,dragRevision}=await mod('video-assets');
 for(const [path,method,first,next,calls] of [
  ['/games/csa_69877','POST',503,204,2],['/api/csa/play-session','POST',503,403,2],
  ['/api/csa/lobby','GET',503,503,2],['/games/csa_69877','POST',429,204,1],
  ['/games/csa_69877','POST',403,204,1],['/api/csa/wallet','POST',503,204,1],
  ['/api/csa/launch','POST',503,204,1],['/api/csa/play-session','POST',204,503,1]
 ]){
  const req=new Request(origin+path,{method,...method==='POST'?{body:'fixture'}:{}});
  let count=0;
  const response=await gameAdmission(async r=>{assert.equal(r,req);return new Response(null,{status:++count===1?first:next});},req,{},path);
  assert.equal(count,calls);assert.equal(response.status,calls===1?first:next);assert(!req.bodyUsed);
 }
 const files=await mod('assets');
 for(const [k,marker] of [['dashboard-r3.css','sw-play-wait'],['dashboard-live.mjs','settleAfterScroll'],['catalogue-controls.mjs',revision],['catalogue-play.mjs','sheetControls'],['dashboard-catalogue.mjs',revision]]){
  const assetUrl=origin+'/csa-assets-r3/'+k+'?v=';
  const read=async version=>handler.fetch(new Request(assetUrl+version),env,{}).then(r=>r.text());
  if(k==='catalogue-play.mjs'){
   const drag=await read(dragRevision);
   assert(drag.includes("g.sheet.style.setProperty('translate'"));
   assert(!((await read(revision)).includes("g.sheet.style.setProperty('translate'")));
  }
  assert.equal(await read('prior'),files.assets[k].body);assert((await read(revision)).includes(marker));
 }
 console.log('Player assets, cache isolation and admission checks passed');
}
