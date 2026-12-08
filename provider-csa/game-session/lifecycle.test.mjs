import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {createGameHeartbeat} from './heartbeat.mjs';
import {assets} from '../releases/etb-20261208/assets.mjs';
import {gameById} from '../releases/etb-20261208/catalogue.mjs';
import {observePlayResponse} from '../releases/etb-20261208/play-errors.mjs';
import {playShell,playFailure} from '../releases/etb-20261208/play-shell.mjs';
import {providerRequest} from '../releases/etb-20261208/api.mjs';
import {walletBackend} from '../releases/etb-20261208/wallet-backend.mjs';
const settle=async()=>{await new Promise(resolve=>setImmediate(resolve));await new Promise(resolve=>setImmediate(resolve));};
function fixture(reply=()=>Response.json({active:true})){
 let now=0,seq=0,back;const timers=new Map(),events={},requests=[],navigations=[];
 const listen=(name,fn)=>(events[name]??=[]).push(fn);
 const frame={inert:false,contentWindow:{},removed:false,remove(){this.removed=true;}};
 const element=()=>({hidden:true,textContent:'',addEventListener:listen,setAttribute(){},removeAttribute(){}});
 const exit={...element(),href:'https://superwinn.net/?view=games'},status=element(),resume=element();
 const document={hidden:false,body:{dataset:{playId:'11111111-1111-4111-8111-111111111111'}},getElementById:id=>({exit,connection:status,'retry-play':resume})[id],querySelector:()=>frame,addEventListener:listen};
 const window={addEventListener:listen};
 const context={createGameHeartbeat,installGameBack:options=>back=options,document,window,location:{origin:'https://superwinn.net',replace:url=>navigations.push(url)},sessionStorage:{removeItem(){}},performance:{now:()=>now},AbortSignal:{timeout:()=>new AbortController().signal},setTimeout:(fn,delay)=>{const id=++seq;timers.set(id,{fn,at:now+delay});return id;},clearTimeout:id=>timers.delete(id),fetch:async(url,init)=>{const body=JSON.parse(init.body);requests.push({url,body,headers:init.headers});return reply(body);}};
 vm.runInNewContext(assets['play-session.mjs'].body.replace(/^import .*;\n/gm,''),context);
 return{frame,status,resume,document,requests,navigations,timers,back:()=>back,async fire(name,event={}){for(const fn of events[name]||[])fn(event);await settle();},async advance(ms){const end=now+ms;for(;;){const next=[...timers].filter(([,x])=>x.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();await settle();}now=end;await settle();}};
}
test('the actual served game script pauses background checks, resumes once and never ends or relaunches a hidden game',async()=>{
 const f=fixture();await settle();assert.equal(f.requests.length,1);assert.equal(f.requests[0].body.action,'heartbeat');
 f.document.hidden=true;await f.fire('visibilitychange');await f.advance(120000);assert.equal(f.requests.length,1);assert.equal(f.frame.inert,false);
 f.document.hidden=false;await f.fire('visibilitychange');await f.fire('focus');await f.fire('online');await f.fire('pageshow');assert.equal(f.requests.length,2);
 assert(f.requests.every(x=>x.body.action==='heartbeat'));assert.deepEqual(f.navigations,[]);f.back().onClose();assert(f.frame.removed);await f.advance(120000);assert.equal(f.requests.length,2);
});
test('authoritative server revocation still disables the frame; temporary network failure cannot revoke it',async()=>{
 for(const [response,inert] of [[()=>Response.json({error:'PLAYER_BLOCKED'},{status:403}),true],[()=>Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401}),true],[()=>Response.json({active:false}),true],[()=>Response.json({error:'temporarily-unavailable'},{status:503}),false]]){
  const f=fixture(response);await settle();assert.equal(f.frame.inert,inert);assert.equal(f.requests.length,1);f.back().onClose();
 }
});
test('page history suspension never ends the session, while an explicit Exit closes it once',async()=>{
 const f=fixture();await settle();await f.fire('pagehide');await f.advance(60000);assert.equal(f.requests.length,1);await f.fire('pageshow');assert.equal(f.requests.length,2);
 await f.fire('click',{preventDefault(){}});const end=f.requests.filter(x=>x.body.action==='end');assert.equal(end.length,1);assert.equal(end[0].headers['x-play-exit'],'explicit');assert.deepEqual(f.navigations,['https://superwinn.net/?view=games']);await f.advance(60000);assert.equal(f.requests.length,3);
});
test('all other served assets retain their exact content and type, and the shell selects the new immutable script version',async()=>{
 const baseline=JSON.parse(readFileSync(new URL('./assets-baseline.json',import.meta.url)));for(const [name,old] of Object.entries(baseline)){if(name==='play-session.mjs')continue;assert.equal(assets[name].type,old.type,name);assert.equal(createHash('sha256').update(assets[name].body).digest('hex'),old.sha256,name);}
 const response=playShell({url:'https://api.casinosoftwareaggregator.com/play/fixture-token',id:'11111111-1111-4111-8111-111111111111',title:'Fixture game'});assert.match(await response.text(),/play-session\.mjs\?v=play-scalability-20261208-r1/);assert.equal(response.headers.get('x-superwin-play-result'),'ETB_SESSION_CREATED');
});
test('11913 original games are indexed once, preserving exact game objects and fresh catalogue replacement',()=>{
 const games=Array.from({length:11913},(_,i)=>({game_id:String(i),name:'Original '+i}));let reads=0;const catalogue={games:new Proxy(games,{get(target,key){if(/^\d+$/.test(String(key)))reads++;return Reflect.get(target,key);}})};
 for(let i=0;i<1000;i++)assert.equal(gameById(catalogue,'11912'),games[11912]);assert.equal(reads,11913);assert.equal(gameById(catalogue,'missing'),undefined);
 const replacement={games:[{game_id:'11912',name:'Updated original'}]};assert.equal(gameById(replacement,'11912'),replacement.games[0]);assert.equal(gameById(catalogue,'11912'),games[11912]);
});
test('direct Play diagnostics retain bounded codes only, sample bursts and never alter response or request bodies',async()=>{
 const savedNow=Date.now;let now=10000;Date.now=()=>now;
 try{
  const writes=[],env={SSG_OFFICIAL_REFERENCES:{put:async(...values)=>writes.push(values)}};
  const request=new Request('https://superwinn.net/games/csa_private?launch=private-id',{method:'POST',headers:{cookie:'private-cookie'},body:'private-body'});
  const failure=playFailure('PROVIDER_CURRENCY_MISMATCH',502);for(let n=0;n<1000;n++)await observePlayResponse(request,failure,env);
  assert.equal(writes.length,1);assert.deepEqual(Object.keys(JSON.parse(writes[0][1])),['at','route','status','code']);assert.doesNotMatch(writes[0][1],/private|cookie|launch|player|balance/);assert.equal(writes[0][2].expirationTtl,3600);assert.equal(await request.text(),'private-body');assert.equal(failure.status,502);
  now+=10000;await observePlayResponse(new Request('https://superwinn.net/games/csa_fixture',{method:'POST'}),playFailure('PLAYER_CONTACT_REQUIRED',400),env);assert.equal(writes.length,2);
  const ok=playShell({url:'https://api.casinosoftwareaggregator.com/play/private-token',id:'11111111-1111-4111-8111-111111111111',title:'Fixture'});await observePlayResponse(new Request('https://superwinn.net/games/csa_fixture',{method:'POST'}),ok,env);assert.equal(writes.length,3);assert(writes.every(([key])=>/^csa\/last-game-(error|result)-v1$/.test(key)));
 }finally{Date.now=savedNow;}
});

test('signed provider and wallet requests refuse redirects explicitly, retaining credentials only on the configured first hop',async()=>{
 const env={CSA_KEY_ID:'isolated-key',CSA_SECRET:'isolated-secret',CSA_WALLET_ORIGIN:'https://wallet.fixture'};
 for(const status of [301,302,303,307,308]){
  let calls=0;await assert.rejects(()=>providerRequest(env,'POST','/v1/sessions',{currency:'ETB'},{fetcher:async(url,init)=>{calls++;assert.equal(url,'https://api.casinosoftwareaggregator.com/v1/sessions');assert.equal(init.redirect,'manual');assert.equal(init.headers['X-Key-Id'],env.CSA_KEY_ID);return new Response(null,{status,headers:{location:'https://unapproved.fixture/private'}});}}),/PROVIDER_REDIRECT_REFUSED/);assert.equal(calls,1);
  calls=0;await assert.rejects(()=>walletBackend(env,'/api/csa/wallet',{method:'POST',headers:{'x-csa-signature':'isolated-signature'},body:'isolated-wallet-body'},async(request,options)=>{calls++;assert.equal(new URL(request.url).origin,'https://wallet.fixture');assert.equal(options.redirect,'manual');assert.equal(request.headers.get('x-csa-signature'),'isolated-signature');assert.equal(await request.text(),'isolated-wallet-body');return new Response(null,{status,headers:{location:'https://unapproved.fixture/private'}});}),/WALLET_REDIRECT_REFUSED/);assert.equal(calls,1);
 }
});
