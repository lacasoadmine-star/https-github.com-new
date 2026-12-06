import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {release,updatePlayer} from './player-brand-session.mjs';

const [base,output] = process.argv.slice(2);
const names = ['worker.mjs','assets.mjs','play-shell.mjs','dashboard-patch.mjs'];
const original = Object.fromEntries(await Promise.all(names.map(async name=>[name,await readFile(join(base,name),'utf8')])));
const client = await readFile(new URL('./stay-connected.mjs',import.meta.url),'utf8');
const patched = updatePlayer(original,client);
await Promise.all(names.map(name=>writeFile(join(output,name),patched[name])));
const local = name=>pathToFileURL(resolve(output,name));
const [{installCsa},{assets},{playFailure,playShell}] = await Promise.all([
  import(local('worker.mjs')),import(local('assets.mjs')),import(local('play-shell.mjs')),
]);
const origin='https://nextwin.superwinn.net';
const id='01000000-0000-4000-8000-000000000001';

assert.match(assets['brand.css'].body,/content:'Superwinnbet'/);
assert.match(assets['brand.mjs'].body,/replace\(brandPattern,'Superwinnbet'\)/);
assert.match(assets['brand-promo.svg'].body,/>Superwinnbet<\/text>/);
assert.match(assets['brand-shell.mjs'].body,/aria-label','Superwinnbet'/);
assert.match(patched['dashboard-patch.mjs'],new RegExp('dashboard-r3\\.mjs\\?v='+release));
const shell = await playShell({id,title:'Multi Hot 10',url:'https://api.casinosoftwareaggregator.com/play/fixture'}).text();
assert.match(shell,/Multi Hot 10 · Superwinnbet/);
assert.ok(shell.includes('play-session.mjs?v='+release));
assert.match(await playFailure('PLAY_SESSION_EXPIRED',410).text(),/Resume game/);

const previous={async fetch(){return Response.json({authenticated:true});}};
const worker=installCsa(previous);
const actions=[];
const game='69877';
let gameBoundTo=game;
const env={
  PORTAL:'player',CSA_KEY_ID:'isolated_key',CSA_SECRET:'isolated-fixture-key',
  PLAYER_ORIGIN:origin,SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[{game_id:game,name:'Multi Hot 10'}]})},
  CSA_WALLET:{async handle(request) {
    if(new URL(request.url).pathname==='/health')return Response.json({service:'superwin-csa-wallet',walletReady:true,currency:'ETB'});
    assert.match(request.headers.get('cookie')||'',/fixture/);
    const data=await request.json();actions.push(data);
    if(data.action==='open')return Response.json({player_id:'fixture',game_id:gameBoundTo,phone:'+11111111',email:'fixture@example.test'});
    return Response.json({active:data.action==='heartbeat'});
  }},
};
const post=(path,body,headers={})=>worker.fetch(new Request(origin+path,{
  method:'POST',headers:{origin,'content-type':'application/json',cookie:'fixture=player',...headers},body:JSON.stringify(body),
}),env,{});
const action=(name,extra)=>post('/api/csa/play-session',{action:name,id},extra);
assert.equal((await action('end')).status,409);
assert.equal((await action('end-current')).status,400);
assert.equal((await action('end',{'x-play-exit':'explicit',origin:'https://other.example'})).status,403);
assert.deepEqual(actions,[]);
assert.equal((await action('heartbeat')).status,200);
const returned=await worker.fetch(new Request(origin+'/api/csa/play-exit?id='+id+'&game_id='+game),env,{});
assert.equal(returned.status,200);
assert.match(await returned.text(),/data-game-path="\/games\/csa_69877"/);
assert.equal(actions.length,1);
assert.equal((await action('end',{'x-play-exit':'explicit'})).status,200);
assert.deepEqual(actions.map(x=>x.action),['heartbeat','end']);

const originalFetch=globalThis.fetch;
globalThis.fetch=async url=>{
  if(new URL(url).pathname==='/v1/account')return Response.json({status:'active',wallet_url:origin+'/api/csa/wallet',credit:123});
  if(new URL(url).pathname==='/v1/sessions')throw Error('isolated provider disconnect');
  throw Error('Unexpected fixture network call');
};
try{
  const launch={game_id:game,play_id:id,mode:'real'};
  assert.equal((await post('/api/csa/launch',launch)).status,502);
  gameBoundTo='other';
  assert.equal((await post('/api/csa/launch',launch)).status,410);
  assert.deepEqual(actions.map(x=>x.action),['heartbeat','end','open','open']);
}finally{globalThis.fetch=originalFetch;}

function simulate() {
  const events={},calls=[],navigation=[];
  const status={hidden:true},resume={hidden:true},frame={inert:false,contentWindow:{}};
  const exit={href:origin+'/?view=games',addEventListener(name,fn){events[name]=fn;},setAttribute(){},removeAttribute(){}};
  let respond=()=>Response.json({active:true});
  const browser={
    AbortSignal,
    fetch:async (url,options)=>{calls.push([url,JSON.parse(options.body),options.headers]);return respond(JSON.parse(options.body));},
    location:{origin,replace:value=>navigation.push(value)},
    setInterval:fn=>{events.tick=fn;return 1;},
    clearInterval:()=>{},
    document:{body:{dataset:{playId:id}},hidden:false,getElementById:name=>({exit,connection:status,'retry-play':resume}[name]),
      querySelector:()=>frame,addEventListener(name,fn){events[name]=fn;}},
    window:{addEventListener(name,fn){events[name]=fn;}},
  };
  runInNewContext(assets['play-session.mjs'].body,browser);
  return {events,calls,navigation,frame,status,resume,browser,reply(fn){respond=fn;}};
}
const drain=()=>new Promise(resolve=>setImmediate(resolve));
const active=simulate();
await drain();
assert.equal(active.events.pagehide,undefined);
active.browser.document.hidden=true;
await active.events.tick();
assert.equal(active.calls.length,2);
active.browser.document.hidden=false;
active.events.visibilitychange();
await drain();
assert.equal(active.calls.length,3);
active.reply(()=>new Response(null,{status:503}));
await active.events.tick();
assert.equal(active.resume.hidden,true);
assert.equal(active.frame.inert,false);
active.events.message({origin,source:active.frame.contentWindow,data:{type:'nextwin.exit',id}});
assert.equal(active.resume.hidden,false);
assert.equal(active.frame.inert,true);
assert.deepEqual(active.navigation,[]);
assert.ok(active.calls.every(([,body])=>body.action==='heartbeat'));
await active.events.click({preventDefault(){}});
assert.deepEqual(active.navigation,[]);
assert.match(active.status.textContent,/could not close/);
active.reply(()=>Response.json({active:false}));
await active.events.click({preventDefault(){}});
assert.equal(active.calls.at(-1)[2]['x-play-exit'],'explicit');
assert.deepEqual(active.navigation,[origin+'/?view=games']);

const interrupted=simulate();
await drain();
interrupted.reply(()=>Response.json({error:'PLAY_SESSION_EXPIRED'},{status:410}));
await interrupted.events.tick();
assert.equal(interrupted.resume.hidden,false);
assert.deepEqual(interrupted.navigation,[]);
interrupted.reply(()=>Response.json({active:true}));
interrupted.events.online();
await drain();
assert.equal(interrupted.resume.hidden,true);
assert.equal(interrupted.frame.inert,false);
interrupted.reply(()=>Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401}));
await interrupted.events.tick();
assert.deepEqual(interrupted.navigation,[]);
assert.ok(interrupted.calls.every(([,body])=>body.action==='heartbeat'));
console.log('PASS: visible brand, source guards, browser continuity, scoped explicit exit, and provider failures preserve session state.');
