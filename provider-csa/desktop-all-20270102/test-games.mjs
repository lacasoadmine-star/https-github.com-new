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
const fixtureUrl=gameId=>'https://api.casinosoftwareaggregator.com/play/test-session?fixture='+gameId+'&ticket=sample%2Bvalue%3D';
globalThis.fetch=async(u,init)=>{
 const path=new URL(u).pathname;
 if(path==='/v1/account')return Response.json({wallet_url:origin+'/api/csa/wallet',status:'active',credit:1});
 assert.equal(path,'/v1/sessions');assert.equal(init.method,'POST');
 const d=JSON.parse(init.body);
 assert.equal(d.player_id,canonical);assert.equal(d.currency,'ETB');assert.equal(d.device,'desktop');assert.equal(d.game_id,subject);
 for(const field of ['balance','bet','bet_amount','stake','amount','default_bet'])assert(!Object.hasOwn(d,field));observed.push(d.device);launches++;
 return Response.json({launch_url:fixtureUrl(subject),session_id:'test-session',player_id:d.player_id,demo:false,currency:'ETB',...patch});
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
 if(mode==='strict'&&process.env.SW_CHECK_ALL_LAUNCHES==='1'){
  const origLog=console.info;
  const telemetry=new Map();
  console.info=(row)=>{
   if(row.event==='sw_etb_launch_contract'){
    assert.equal(row.code,'match_match_match_absent_session_clean_normal');
    assert(['69877','x2d95704a31638fb'].includes(row.gameId));
    assert.equal(row.gameId,subject);
    telemetry.set(row.gameId,(telemetry.get(row.gameId)||0)+1);
   }
  };
  const prior=launches;
  try{
   for(const game of source){
    for(const [ua,expected] of [['Android Mobile','desktop'],['Windows NT 10.0','desktop']]){
     const id=game.game_id;
     const launch=await go(id,ua);assert.equal(launch.status,200);
     assert.equal(observed.at(-1),expected);assert.equal(subject,id);
     const path=(await launch.json()).path;assert.equal(path,'/games/csa_'+id);
     const cookie=[login,...launch.headers.getSetCookie().map(s=>s.split(';')[0])].join('; ');
     const open=await handler.fetch(new Request(origin+path,{headers:{cookie,'user-agent':ua,accept:'text/html'}}),env,{});
     assert.equal(open.status,200);
     const doc=await open.text();
     const frames=[...doc.matchAll(/<iframe\b[^>]*\bsrc="([^"]+)"[^>]*>/g)];
     assert.equal(frames.length,1);
     assert.equal(frames[0][1].replaceAll('&amp;','&'),fixtureUrl(id));
     assert(frames[0][0].includes('allowfullscreen'));
     assert(doc.includes('play-session.css?v=etb-fit-20270102-r1'));
     assert(doc.includes('play-session.css?v=desktop-layout-20270102-r1'));
     assert(doc.includes('content="width=1024,viewport-fit=cover"'));
     assert(!/<(?:canvas|svg|img|video|style)\b|\b(?:srcdoc|style)=/.test(doc));
    }
   }
   assert.equal(launches-prior,2*source.length);assert.equal(telemetry.size,2);
   assert([...telemetry.values()].every(n=>n===2));
   console.log('Fixture launch and authenticated reload checks',JSON.stringify({ids:source.length,launches:launches-prior,reloads:source.length*2}));
  }finally{console.info=origLog}
 }

 } finally {globalThis.fetch=original}
