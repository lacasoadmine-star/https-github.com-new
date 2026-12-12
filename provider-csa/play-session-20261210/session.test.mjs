import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {createGameHeartbeat} from '../game-session/heartbeat.mjs';
import {playFixture,origin,auth,gamePath} from '../video-stability-20261209/play-fixture.mjs';

const script=(await readFile(new URL('session-monitor.mjs',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
function browser(responses,presence=()=>new Response(null,{status:204})){
  const events={},timers=new Map(),calls=[],presenceCalls=[];
  const element={hidden:true,addEventListener(){},removeAttribute(){},setAttribute(){}};
  const frame={contentWindow:{},removed:false,remove(){this.removed=true;}};
  const status={...element},resume={...element},clock={now:0};
  const window={addEventListener:(key,fn)=>events[key]=fn};
  const document={hidden:false,body:{dataset:{playId:'test-grant'}},querySelector:()=>frame,
    getElementById:id=>({connection:status,'retry-play':resume,exit:element})[id],
    addEventListener:(key,fn)=>events[key]=fn};
  let seq=0;
  runInNewContext(script,{createGameHeartbeat,installGameBack(){},window,document,location:{origin},performance:{now:()=>clock.now},
    setTimeout(fn){timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id),AbortSignal,
    fetch:async(url,options)=>{
      if(url==='/_player/presence'){presenceCalls.push(options);return presence();}
      calls.push(JSON.parse(options.body));return responses.shift();
    }});
  return{events,frame,status,resume,timers,calls,clock,presenceCalls};
}
test('a final denial unloads the studio frame and stops focus/online and timer retries',async()=>{
  for(const status of [401,403,410,200]){
    const ui=browser([Response.json(status===200?{active:false}:{error:'PLAYER_BLOCKED'},{status})]);
    await setImmediate();assert(ui.frame.removed);assert.equal(ui.resume.hidden,false);assert.equal(ui.timers.size,0);
    for(const key of ['online','focus','pageshow','visibilitychange'])ui.events[key]();
    assert.equal(ui.calls.length,1);
  }
});
test('temporary service failure retains the game and resumes the original session on recovery',async()=>{
  const ui=browser([Response.json({error:'WALLET_UNAVAILABLE'},{status:503}),Response.json({active:true})]);
  await setImmediate();assert(!ui.frame.removed);assert.equal(ui.timers.size,1);assert(ui.resume.hidden);
  ui.clock.now=30001;ui.events.online();await setImmediate();assert(!ui.frame.removed);assert(ui.status.hidden);
  assert.deepEqual(ui.calls.map(r=>[r.action,r.id]),[['heartbeat','test-grant'],['heartbeat','test-grant']]);
});
test('an authorized hour stays on the same game through transient presence and wallet replies',async()=>{
  const responses=Array.from({length:121},(_,i)=>i===60
    ?Response.json({error:'WALLET_UNAVAILABLE'},{status:503}):Response.json({active:true}));
  let attempts=0;
  const ui=browser(responses,()=>new Response(null,++attempts===8
    ?{status:503,headers:{'X-Zplay-Session':'expired'}}:{status:204}));
  await setImmediate();
  for(let second=30;second<=3600;second+=30){
    ui.clock.now=second*1000;
    ui.events.online();
    await setImmediate();
    assert(!ui.frame.removed);assert(ui.status.hidden);assert(ui.resume.hidden);
  }
  assert.equal(ui.calls.length,121);
  assert(ui.calls.every(call=>call.id==='test-grant'&&call.action==='heartbeat'));
  assert(ui.presenceCalls.length>59&&ui.presenceCalls.length<65);
  assert(ui.presenceCalls.every(call=>call.credentials==='same-origin'&&call.cache==='no-store'));
});
test('guest Play reaches existing login for the exact game without studio account or wallet health calls',async()=>{
  const f=await playFixture({guest:true});
  try{
    const r=await f.runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:'mode=real'});
    assert.equal(r.status,303);assert.equal(new URL(r.headers.get('location')).searchParams.get('return_to'),gamePath);
    assert(!f.calls.some(c=>['/v1/account','/health','/v1/sessions','/api/csa/play-session'].includes(c.path)));
  }finally{await f.runtime.dispose();}
});

test('a cold account readiness shard shares one upstream read between distinct signed-in launches',async()=>{
  let reads=0;
  const f=await playFixture({coordinated:true,accountReply:async()=>{
    reads++;
    await new Promise(resolve=>setTimeout(resolve,60));
    return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  }});
  try{
    const replies=await Promise.all(Array.from({length:32},(_,i)=>{
      const login=(i+1).toString(16).padStart(63,'0')+'a';
      return f.runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',headers:{
        origin,cookie:'sw_session='+login,'content-type':'application/x-www-form-urlencoded',
      },body:'mode=real'});
    }));
    assert(replies.every(r=>r.status===303&&r.headers.get('location')===origin+gamePath));
    assert.equal(reads,1);
    assert.equal(f.grants.size,32);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,32);
  }finally{await f.runtime.dispose();}
});

test('shared readiness rejects a provider account with a changed wallet address before opening any grant',async()=>{
  const f=await playFixture({coordinated:true,accountReply:()=>Response.json({
    status:'active',credit:202,wallet_url:'https://invalid.example/api/csa/wallet',
  })});
  try{
    assert.equal((await f.play()).status,503);
    assert.equal(f.grants.size,0);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,0);
  }finally{await f.runtime.dispose();}
});

test('a transient or malformed lease response never reports an expired session or repeats the provider launch',async()=>{
  let reply;
  const f=await playFixture({heartbeatReply:()=>reply.clone()});
  try{
    const start=await f.play();
    assert.match(start.headers.get('server-timing'),/^etb-launch;dur=\d+, studio-session;dur=\d+$/);
    const cookie=auth+'; '+start.headers.getSetCookie().map(h=>h.split(';')[0]).join('; ');
    reply=Response.json({active:true,expires:Date.now()+3600000});
    const verified=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie,accept:'text/html'},redirect:'manual'});
    assert.equal(verified.status,200);
    assert.match(await verified.text(),/data-session-checked="true"/);
    for(const [upstream,data,want] of [[503,{},503],[200,{},503],[200,{active:false},410]]){
      reply=Response.json(data,{status:upstream});
      const r=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie,accept:'text/html'},redirect:'manual'});
      assert.equal(r.status,want);
      const html=await r.text();
      assert.doesNotMatch(html,/Game unavailable|Game connection paused|<iframe/);
      if(want===410){
        assert.match(html,/<form method="post" action="\/games\/csa_fixture"/);
        assert.match(r.headers.get('set-cookie'),/^__Host-sw_play_grant_v2_.*Max-Age=0/);
      }else{
        assert.match(html,/<a href="\/games\/csa_fixture" class="play-retry">Retry/);
        assert.equal(r.headers.get('set-cookie'),null);
      }
    }
    assert.equal(f.calls.filter(c=>c.action==='create').length,1);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
  }finally{await f.runtime.dispose();}
});

test('a failed supplemental wallet health probe cannot block an authorised same-game reopen',async()=>{
  let reads=0;
  const f=await playFixture({
    healthReply:()=>Response.json({walletReady:false},{status:503}),
    accountReply:()=>++reads===1?new Response('gateway',{status:502}):Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'})
  });
  try{
    const a=await f.play();assert.equal(a.status,303);assert.equal(new URL(a.headers.get('location')).pathname,gamePath);
    const current=[...f.grants.keys()][0];
    f.grants.get(current).state='ended';
    const b=await f.play();assert.equal(b.status,303);assert.equal(new URL(b.headers.get('location')).pathname,gamePath);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,2);
    assert.equal(f.calls.filter(c=>c.path==='/health').length,0);
    assert.equal(f.calls.filter(c=>c.action==='open').length,2);
  }finally{await f.runtime.dispose();}
});

test('a changed provider callback address cannot start a game or create a wallet grant',async()=>{
  const f=await playFixture({accountReply:()=>Response.json({status:'active',credit:202,wallet_url:origin+'/wrong-wallet'})});
  try{
    const r=await f.play();assert.equal(r.status,503);assert.equal(r.headers.get('set-cookie'),null);
    assert.match(await r.text(),/<form method="post" action="\/games\/csa_fixture"/);
    assert(!f.calls.some(c=>c.action==='create'||c.path==='/v1/sessions'));
  }finally{await f.runtime.dispose();}
});

test('a slow provider precheck for one signed-in browser does not hold another launch',async()=>{
  let begun,unblock;
  const started=new Promise(resolve=>{begun=resolve;});
  const slow=new Promise(resolve=>{unblock=resolve;});
  let reads=0;
  const account=()=>Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  const f=await playFixture({accountReply:()=>++reads===1?(begun(),slow):account()});
  const first=f.play();
  let timer;
  try{
    await started;
    const second=f.runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',
      headers:{origin,cookie:'sw_session='+'b'.repeat(64),'content-type':'application/x-www-form-urlencoded'},body:'mode=real'});
    const response=await Promise.race([second,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Launch shared another player precheck')),2500);})]);
    assert.equal(response.status,303);
    unblock(account());
    assert.equal((await first).status,303);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,2);
  }finally{clearTimeout(timer);unblock(account());await first.catch(()=>{});await f.runtime.dispose();}
});

test('a brief heartbeat failure retries the same grant in place without creating another game',async()=>{
  let read=0;
  const f=await playFixture({heartbeatReply:()=>++read===1?Response.json({error:'TEMPORARY'},{status:503}):Response.json({active:true,expires:Date.now()+3600000})});
  try{
    const launched=await f.play();
    const cookie=auth+'; '+launched.headers.getSetCookie().map(h=>h.split(';')[0]).join('; ');
    const response=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie,accept:'text/html'}});
    assert.equal(response.status,200);assert.match(await response.text(),/<iframe/);
    assert.equal(f.calls.filter(c=>c.action==='heartbeat').length,2);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
  }finally{await f.runtime.dispose();}
});

test('old game bookmarks retain the original game ID without minting a session on GET',async()=>{
  const f=await playFixture();try{
    const r=await f.runtime.dispatchFetch(origin+gamePath,{redirect:'manual',headers:{accept:'text/html'}});
    assert.equal(r.status,200);assert.equal(r.headers.get('location'),null);
    assert.match(await r.text(),/<form class="play" action="\/games\/csa_fixture" method="post">/);
    assert.equal(f.calls.filter(c=>c.action==='create'||c.path==='/v1/sessions').length,0);
  }finally{await f.runtime.dispose();}
});

test('a cached FUN form goes to the same title for explicit ETB Play without opening a session',async()=>{
  const f=await playFixture({demoGame:true});
  try{
    const submit=(source,cookie)=>f.runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',
      headers:{origin:source,cookie,'content-type':'application/x-www-form-urlencoded'},body:'mode=demo'});
    assert.equal((await submit('https://example.test',auth)).status,403);
    for(const cookie of ['',auth]){
      const response=await submit(origin,cookie);
      assert.equal(response.status,200);assert.equal(response.headers.get('set-cookie'),null);
      assert.equal(response.headers.get('location'),null);
      const html=await response.text();
      assert.equal((html.match(/name="mode" value="real"/g)||[]).length,1);assert.doesNotMatch(html,/Play demo|<iframe/i);
    }
    assert.equal(f.calls.length,0);assert.equal(f.grants.size,0);
  }finally{await f.runtime.dispose();}
});

test('ETB launch rejects a provider FUN reply or a different player before rendering a studio',async()=>{
  for(const sessionResult of [{demo:true},{currency:'FUN'},{player_id:'another-player'}]){
    const f=await playFixture({demoGame:true,sessionResult});
    try{
      const response=await f.play();
      assert.equal(response.status,502);assert.equal(response.headers.get('set-cookie'),null);
      assert.doesNotMatch(await response.text(),/<iframe/);
      assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
    }finally{await f.runtime.dispose();}
  }
});
test('top-level official studio exits go straight to Games while an iframe can signal only its owning game',async()=>{
 const f=await playFixture();try{
  const href=origin+'/api/csa/play-exit?id=11111111-1111-4111-8111-111111111111&game_id=fixture';
  const visit=dest=>f.runtime.dispatchFetch(href,{redirect:'manual',headers:{'sec-fetch-dest':dest,accept:'text/html'}});
  const top=await visit('document');assert.equal(top.status,303);assert.equal(top.headers.get('location'),origin+'/?view=games');
  const frame=await visit('iframe');assert.equal(frame.status,200);const html=await frame.text();
  assert.match(html,/data-play-id="11111111-1111-4111-8111-111111111111"/);assert.doesNotMatch(html,/The game returned to the lobby/);
  assert.equal(f.calls.length,0);
 }finally{await f.runtime.dispose();}
});

test('old full catalogue and export URLs are closed while the Games lobby and Play remain available',async()=>{
 const f=await playFixture({demoGame:true,withArchive:true});try{
  const paths=[
    '/csa-assets-r3/catalogue-directory.html','/csa-assets-r3/catalogue-directory.html?format=csv',
    '/csa-assets-r3/catalogue-directory.html?id=fixture','/csa-assets-r3/catalogue-demo.html',
    '/csa-assets-r2/catalogue-directory.html','/api/csa/dashboard-catalog',
  ];
  for(const path of paths){
    for(const method of ['GET','HEAD']){
      const response=await f.runtime.dispatchFetch(origin+path,{method,redirect:'manual'});
      assert.equal(response.status,404,path);
      assert.equal(response.headers.get('location'),null);
      assert.equal(response.headers.get('cache-control'),'no-store');
      assert.equal(await response.text(),'');
    }
  }
  const read=async path=>(await f.runtime.dispatchFetch(origin+path)).json();
  const [page,account]=await Promise.all([read('/api/csa/lobby?q=fixture'),read('/api/csa/games')]);
  assert.equal(page.overallTotal,1);
  assert.equal(account.total,1);assert.equal(account.games[0].demo,false);
  assert.equal(page.games[0].providerGameId,'fixture');
  assert.equal(page.games[0].playPath,gamePath);assert.equal(page.games[0].demo,false);
  assert.deepEqual((await read('/api/csa/lobby?q=definitely-retired')).games,[]);
  const play=await f.runtime.dispatchFetch(origin+gamePath,{headers:{accept:'text/html'},redirect:'manual'});
  assert.equal(play.status,200);assert.match(await play.text(),/Play · ETB/);
 }finally{await f.runtime.dispose();}
});

test('provider launches keep the same account ID across games and logins, with a new private grant per launch',async()=>{
 const same='zplay_'+'2'.repeat(48),other='zplay_'+'3'.repeat(48);
 const f=await playFixture({
  extraGames:[{game_id:'fixture-two',name:'Second fixture',studio:'smartsoft',category:'slots',images:{}}],
  accountIdentity:login=>login==='c'.repeat(64)?other:same,
 });
 try{
  for(const [game,token] of [['fixture','a'],['fixture-two','b'],['fixture','c']]){
   const r=await f.runtime.dispatchFetch(origin+'/games/csa_'+game,{method:'POST',redirect:'manual',
    headers:{origin,cookie:'sw_session='+token.repeat(64),'content-type':'application/x-www-form-urlencoded'},body:'mode=real'});
   assert.equal(r.status,303);
   assert.equal(new URL(r.headers.get('location')).pathname,'/games/csa_'+game);
   assert.doesNotMatch(r.headers.get('location'),/zplay_|nw_s_/);
  }
  assert.deepEqual(f.launches.map(p=>p.player_id),[same,same,other]);
  assert.equal(new Set(f.launches.map(p=>new URL(p.return_url).searchParams.get('id'))).size,3);
 }finally{await f.runtime.dispose();}
});

test('the dashboard no longer serves the removed internal activity report',async()=>{
 const f=await playFixture();
 try{
  const r=await f.runtime.dispatchFetch(origin+'/api/csa/activity?period=day',{headers:{cookie:auth}});
  assert.equal(r.status,404);
  assert.deepEqual(await r.json(),{error:'NOT_FOUND'});
 }finally{await f.runtime.dispose();}
});
