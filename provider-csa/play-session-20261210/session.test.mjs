import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setImmediate} from 'node:timers/promises';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import {createGameHeartbeat} from '../game-session/heartbeat.mjs';
import {playFixture,origin,auth,gamePath} from '../video-stability-20261209/play-fixture.mjs';

const script=(await readFile(new URL('session-monitor.mjs',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
function browser(responses){
  const events={},timers=new Map(),calls=[];
  const element={hidden:true,addEventListener(){},removeAttribute(){},setAttribute(){}};
  const frame={contentWindow:{},removed:false,remove(){this.removed=true;}};
  const reconnect={...element,addEventListener(k,fn){events['reconnect-'+k]=fn;}};
  const status={...element},resume={...element},clock={now:0};
  const window={addEventListener:(key,fn)=>events[key]=fn};
  const document={hidden:false,body:{dataset:{playId:'test-grant'}},querySelector:()=>frame,
    getElementById:id=>({connection:status,'retry-play':resume,'reconnect-studio':reconnect,exit:element})[id],
    addEventListener:(key,fn)=>events[key]=fn};
  let seq=0;
  runInNewContext(script,{createGameHeartbeat,installGameBack(){},window,document,location:{origin},performance:{now:()=>clock.now},
    setTimeout(fn){timers.set(++seq,fn);return seq;},clearTimeout:id=>timers.delete(id),AbortSignal,
    fetch:async(_url,options)=>{calls.push(JSON.parse(options.body));return responses.shift();}});
  return{events,frame,status,resume,timers,calls,clock};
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
test('guest Play reaches existing login for the exact game without studio account or wallet health calls',async()=>{
  const f=await playFixture({guest:true});
  try{
    const r=await f.runtime.dispatchFetch(origin+gamePath,{method:'POST',redirect:'manual',headers:{origin,'content-type':'application/x-www-form-urlencoded'},body:'mode=real'});
    assert.equal(r.status,303);assert.equal(new URL(r.headers.get('location')).searchParams.get('return_to'),gamePath);
    assert(!f.calls.some(c=>['/v1/account','/health','/v1/sessions','/api/csa/play-session'].includes(c.path)));
  }finally{await f.runtime.dispose();}
});

test('a transient or malformed lease response never reports an expired session or repeats the provider launch',async()=>{
  let reply;
  const f=await playFixture({heartbeatReply:()=>reply});
  try{
    const start=await f.play();
    const cookie=auth+'; '+start.headers.getSetCookie().map(h=>h.split(';')[0]).join('; ');
    for(const [upstream,data,want] of [[503,{},503],[200,{},503],[200,{active:false},410]]){
      reply=Response.json(data,{status:upstream});
      const r=await f.runtime.dispatchFetch(origin+gamePath,{headers:{cookie,accept:'text/html'},redirect:'manual'});
      assert.equal(r.status,want);
      assert.equal((await r.text()).includes('Game connection paused'),want===410);
    }
    assert.equal(f.calls.filter(c=>c.action==='create').length,1);
    assert.equal(f.calls.filter(c=>c.path==='/v1/sessions').length,1);
  }finally{await f.runtime.dispose();}
});

test('old game bookmarks retain the original game ID without minting a session on GET',async()=>{
  const f=await playFixture();try{
    const r=await f.runtime.dispatchFetch(origin+gamePath,{redirect:'manual',headers:{accept:'text/html'}});
    const target=new URL(r.headers.get('location'));assert.equal(r.status,303);assert.equal(target.searchParams.get('id'),'fixture');
    const entry=await f.runtime.dispatchFetch(target.href);assert.equal(entry.status,200);assert.match(await entry.text(),/<form class="play" action="\/games\/csa_fixture" method="post">/);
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
      assert.equal(response.status,303);assert.equal(response.headers.get('set-cookie'),null);
      const url=new URL(response.headers.get('location'));
      assert.equal(url.searchParams.get('id'),'fixture');
      const html=await(await f.runtime.dispatchFetch(url.href)).text();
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

test('the dashboard uses all archived IDs while only the provider account can supply a paid launch',async()=>{
 const f=await playFixture({demoGame:true,withArchive:true});try{
  const read=async path=>(await f.runtime.dispatchFetch(origin+path)).json();
  const [batch,page,account]=await Promise.all([read('/api/csa/dashboard-catalog'),read('/api/csa/lobby?q=fixture'),read('/api/csa/games')]);
  assert.equal(batch.total,11913);assert.equal(batch.games.length,11913);assert.equal(page.overallTotal,11913);
  assert.equal(account.total,1);assert.equal(account.games[0].demo,false);
  for(const game of [batch.games[0],page.games[0]]){
    assert.equal(game.providerGameId,'fixture');assert.equal(game.playPath,gamePath);assert.equal(game.demo,false);
  }
  assert.equal(batch.games[1].status,'unavailable');assert.equal(batch.games[1].playPath,null);
  assert.equal(batch.games[1].accountPath,'/games/'+batch.games[1].id);
 }finally{await f.runtime.dispose();}
});

test('Reconnect keeps the same page and verified studio grant even on repeated taps',async()=>{
 const ui=browser([Response.json({active:true}),Response.json({active:true}),Response.json({}, {status:503})]);
 await setImmediate(); let reloads=0;
 Object.defineProperty(ui.frame,'src',{get(){return 'https://studio.example/play/existing';},set(url){assert.equal(url,'https://studio.example/play/existing');reloads++;}});
 await Promise.all([ui.events['reconnect-click'](),ui.events['reconnect-click']()]);
 assert.equal(reloads,1);
 await ui.events['reconnect-click']();
 assert.equal(reloads,1);assert.equal(ui.frame.removed,false);
 assert.deepEqual(ui.calls.map(r=>[r.action,r.id]),Array(3).fill(['heartbeat','test-grant']));
});
