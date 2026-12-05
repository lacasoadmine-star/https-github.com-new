import test from 'node:test';import assert from 'node:assert/strict';import {installCsa,retiredDashboardScript} from './worker.mjs';
const games=[{game_id:'1',name:'Alpha',studio:'one',category:'slots',demo:true},{game_id:'2',name:'Beta',studio:'two',category:'crash',demo:true}];
test('original Worker game navigation stays on its exact original URL; authentication and API requests remain delegated',async()=>{const f=setup();const response=await f.worker.fetch(new Request('https://superwin-player.apdiy61.workers.dev/games/csa_58059?session=original#play',{headers:{accept:'text/html'}}),f.env,{});assert.equal(response.status,200);assert.equal(response.headers.has('location'),false);assert.match(await response.text(),/Nextwin/);for(const path of ['/api/config','/api/auth/login']){const request=new Request('https://superwin-player.apdiy61.workers.dev'+path,{headers:{accept:'text/html'}});assert.equal((await f.worker.fetch(request,f.env,{})).status,203);assert.equal(f.calls.at(-1),request);}assert.equal((await f.worker.fetch(new Request('https://superwinn.net/games/csa_58059',{headers:{accept:'text/html'}}),f.env,{})).status,200);});
function setup(){const calls=[];const old={number:8,scheduled(){return this.number},fetch(r){calls.push(r);return new Response('old',{status:203});}};const env={PORTAL:'player',SSG_OFFICIAL_REFERENCES:{get:async()=>({games,studios:[{studio:'one',name:'One',games:1}]})}};return {worker:installCsa(old),env,calls};}
test('existing games/auth/accounts/API requests remain exactly delegated',async()=>{const f=setup();for(const p of ['/games/multi_hot_5_native','/games/foxy_hot_20_native','/api/slots/spin','/api/auth/login','/api/config']){const request=new Request('https://player.test'+p);const response=await f.worker.fetch(request,f.env,{});assert.equal(await response.text(),'old');assert.equal(f.calls.at(-1),request);}assert.equal(f.worker.scheduled(),8);});
test('catalog filters use actual provider IDs with bounded48-game pages',async()=>{const f=setup();for(const [query,n]of [['',2],['?studio=one',1],['?category=crash',1],['?q=Alpha',1],['?offset=48',0]]){const r=await f.worker.fetch(new Request('https://player.test/api/csa/games'+query),f.env,{});const j=await r.json();assert.equal(j.games.length,n);assert.equal(j.limit,48);assert.equal(j.currency,'ETB');}});
test('foreign-origin launch and malformed input cannot open any provider session',async()=>{const f=setup();let r=await f.worker.fetch(new Request('https://player.test/api/csa/launch',{method:'POST',headers:{origin:'https://other.test','content-type':'application/json'},body:'{}'}),f.env,{});assert.equal(r.status,403);r=await f.worker.fetch(new Request('https://player.test/api/csa/launch',{method:'POST',headers:{origin:'https://player.test','content-type':'application/json'},body:'{"game_id":"fake","mode":"real"}'}),f.env,{});assert.equal(r.status,404);});
test('demo launch requests are rejected before any original session, wallet or provider access',async()=>{const f=setup();const r=await f.worker.fetch(new Request('https://player.test/api/csa/launch',{method:'POST',headers:{origin:'https://player.test','content-type':'application/json'},body:'{"game_id":"1","mode":"demo"}'}),f.env,{});assert.equal(r.status,400);assert.deepEqual(await r.json(),{error:'REAL_PLAY_REQUIRED'});assert.equal(f.calls.length,0);});
test('direct Play authenticates the original account server-side before any wallet or provider access',async()=>{
 const saved=globalThis.fetch,probes=[];let externalCalls=0;
 try{
  globalThis.fetch=async()=>{externalCalls++;throw Error('Unexpected external call');};
  const f=setup(),worker=installCsa({fetch:request=>{probes.push(request);return Response.json({authenticated:false});}});
  const response=await worker.fetch(new Request('https://player.test/api/csa/launch',{method:'POST',headers:{origin:'https://player.test','content-type':'application/json',cookie:'sw_session=expired-fixture'},body:JSON.stringify({game_id:'1',mode:'real'})}),f.env,{});
  assert.equal(response.status,401);assert.deepEqual(await response.json(),{error:'PLAYER_LOGIN_REQUIRED'});
  assert.equal(probes.length,1);assert.equal(new URL(probes[0].url).pathname,'/api/machine-session');
  assert.equal(probes[0].headers.get('cookie'),'sw_session=expired-fixture');assert.equal(externalCalls,0);
 }finally{globalThis.fetch=saved;}
});
test('same-account real Play reads existing profile details and uses the canonical backend origin without a second profile flow',async()=>{
 const saved=globalThis.fetch,canonical='https://player.test',alias='https://alias.test',cookie='sw_session=fixture-cookie',profiles=[],studio=[];let missing=true,phoneOnly=false,rejectContact=false;
 try{
  const f=setup(),worker=installCsa({fetch:r=>{assert.equal(new URL(r.url).pathname,'/api/machine-session');assert.equal(r.headers.get('cookie'),cookie);return Response.json({authenticated:true});}});
  Object.assign(f.env,{PLAYER_ORIGIN:canonical,CSA_WALLET_ORIGIN:'https://wallet.test',CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret'});
  globalThis.fetch=async(input,options={})=>{const request=input instanceof Request?input:new Request(input,options),u=new URL(request.url);
   if(u.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:canonical+'/api/csa/wallet'});
   if(u.pathname==='/health')return Response.json({service:'superwin-csa-wallet',walletReady:true,currency:'ETB'});
   if(u.pathname==='/api/csa/session'){assert.equal(request.headers.get('cookie'),cookie);assert.equal(request.headers.get('origin'),canonical);profiles.push(await request.json());return missing?Response.json({error:'PLAYER_CONTACT_REQUIRED',profile:{email:'',phone:'+251911000000'},missing:['email']},{status:422}):Response.json({player_id:'fixture-player',email:phoneOnly?'':'actual-fixture@example.test',phone:'+251911000000',currency:'ETB'});}
   if(u.pathname==='/v1/sessions'){studio.push(await request.json());if(rejectContact)return Response.json({error:'EMAIL_REQUIRED'},{status:422});return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/fixture'});}
   throw Error('Unexpected fixture request');
  };
  const request=profile=>new Request(alias+'/api/csa/launch',{method:'POST',headers:{cookie,origin:alias,'content-type':'application/json'},body:JSON.stringify({game_id:'1',mode:'real',...(profile?{profile}:{})})});
  const blocked=await worker.fetch(request(),f.env,{});assert.equal(blocked.status,422);assert.deepEqual(await blocked.json(),{error:'PLAYER_CONTACT_REQUIRED',missing:['email']});assert.equal(studio.length,0);
  missing=false;const contact={email:'actual-fixture@example.test',phone:'+251911000000'},opened=await worker.fetch(request(),f.env,{});assert.equal(opened.status,200);assert.equal((await opened.json()).demo,false);assert.deepEqual(profiles,[{},{}]);assert.equal(studio[0].currency,'ETB');assert.equal(studio[0].email,contact.email);assert.equal(studio[0].player_id,'fixture-player');phoneOnly=true;const normalLogin=await worker.fetch(request(),f.env,{});assert.equal(normalLogin.status,200);assert.equal(Object.hasOwn(studio[1],'email'),false);assert.equal(studio[1].phone,contact.phone);assert.equal(studio[1].currency,'ETB');rejectContact=true;const upstream=await worker.fetch(request(),f.env,{});assert.equal(upstream.status,422);assert.deepEqual(await upstream.json(),{error:'EMAIL_REQUIRED'});
 }finally{globalThis.fetch=saved;}
});
test('provider game opens under its own Player game route with strict local code',async()=>{const f=setup();const r=await f.worker.fetch(new Request('https://player.test/games/csa_1'),f.env,{});assert.equal(r.status,200);assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);const html=await r.text();assert.match(html,/one-play-20261204-r2/);assert.doesNotMatch(html,/<iframe|<form/);});
test('retired standalone gallery returns to the existing All Games dashboard',async()=>{const f=setup();const r=await f.worker.fetch(new Request('https://player.test/provider-games/'),f.env,{});assert.equal(r.status,302);assert.equal(r.headers.get('location'),'https://player.test/?view=games');});
test('missing wallet origin fails without accepting an external debit',async()=>{const f=setup();const r=await f.worker.fetch(new Request('https://player.test/api/csa/wallet',{method:'POST',body:'{}'}),f.env,{});assert.deepEqual(await r.json(),{status:'ERROR'});assert.equal(f.calls.length,0);});
test('a login-gated or invalid backend callback is a protocol ERROR, never an invented successful ETB balance',async()=>{const saved=globalThis.fetch;try{const f=setup();f.env.CSA_WALLET_ORIGIN='https://wallet.test';for(const body of[{detail:'PLAYER_LOGIN_REQUIRED'},{status:'OK',balance:1.25},{status:'OK',balance:-10}]){globalThis.fetch=async()=>Response.json(body,{status:body.detail?401:200});const r=await f.worker.fetch(new Request('https://player.test/api/csa/wallet',{method:'POST',body:'{}'}),f.env,{});assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'ERROR'});}globalThis.fetch=async()=>Response.json({status:'OK',balance:12345});assert.deepEqual(await(await f.worker.fetch(new Request('https://player.test/api/csa/wallet',{method:'POST',body:'{}'}),f.env,{})).json(),{status:'OK',balance:12345});}finally{globalThis.fetch=saved;}});

test('only retired catalogue scripts are removed from the root; original account/login/wallet scripts are preserved',()=>{for(const p of ['/zplaybet-v232/gallery.js','/_zplay/requested82-pair/abc123/app.def456.mjs'])assert.equal(retiredDashboardScript(p),true);for(const p of ['/native-library/expansion/r1/lobby.mjs','/zplay-player-20261119-play-now-r1/player-app.mjs','/zplay-player-20261119-play-now-r1/lobby.mjs','/native-library/remaining20/20261110-construction-r15/auth-r18/sign-in.mjs','/api/auth/login','/api/csa/wallet','/zplaybet-v232/shell.js'])assert.equal(retiredDashboardScript(p),false);});

test('public Top Winners exposes only masked settled payouts joined to genuine catalogue games',async()=>{
 const saved=globalThis.fetch,f=setup();Object.assign(f.env,{CSA_SECRET:'fixture-winners-secret',CSA_WALLET_ORIGIN:'https://wallet.test'});let reads=0;
 try{
  globalThis.fetch=async request=>{reads++;assert.equal(request.method,'GET');assert.equal(request.headers.get('cookie'),null);assert.equal(request.headers.get('authorization'),null);assert.match(request.headers.get('x-sw-winners-proof'),/^[a-f0-9]{64}$/);const period=new URL(request.url).searchParams.get('period');return Response.json({currency:'ETB',period,winners:[{game_id:'1',player:'10****003',amount_minor:50025,played_at:'2026-12-03T10:00:00Z',email:'private@example.test',balance:999999},{game_id:'not-in-catalog',player:'10****003',amount_minor:90000,played_at:'2026-12-03T10:00:00Z'},{game_id:'1',player:'100003',amount_minor:50025,played_at:'2026-12-03T10:00:00Z'}]});};
  for(const period of['day','month']){const r=await f.worker.fetch(new Request('https://player.test/api/csa/winners?period='+period,{headers:{cookie:'sw_session=private-fixture'}}),f.env,{}),data=await r.json();assert.equal(r.status,200);assert.equal(data.winners.length,1);assert.equal(data.winners[0].game.accountPath,'/games/csa_1');assert.equal(data.winners[0].amount_minor,50025);assert.equal(data.period,period);assert.doesNotMatch(JSON.stringify(data),/email|balance|session|private@example/);}
  const before=reads;for(const query of['?period=year','?period=day&period=month','?period=day&account=other'])assert.equal((await f.worker.fetch(new Request('https://player.test/api/csa/winners'+query),f.env,{})).status,400);assert.equal(reads,before);assert.equal(f.calls.length,0);
  globalThis.fetch=async()=>Response.json({currency:'USD',period:'day',winners:[]});assert.equal((await f.worker.fetch(new Request('https://player.test/api/csa/winners?period=day'),f.env,{})).status,503);
 }finally{globalThis.fetch=saved;}
});

test('temporary session failures on Play stay retryable without a false sign-out',async()=>{
 const {env}=setup();
 for(const response of [new Response(null,{status:503}),new Response('unavailable',{status:200})]){
  const worker=installCsa({fetch:async()=>response});
  const result=await worker.fetch(new Request('https://player.test/api/csa/launch',{
   method:'POST',headers:{origin:'https://player.test','content-type':'application/json'},
   body:JSON.stringify({game_id:'1',mode:'real'})
  }),env,{});
  assert.equal(result.status,503);
  assert.deepEqual(await result.json(),{error:'PLAYER_SESSION_UNAVAILABLE'});
 }
});
