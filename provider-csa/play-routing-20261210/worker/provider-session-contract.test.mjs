import assert from 'node:assert/strict';
import test from 'node:test';
import {createHmac} from 'node:crypto';
import {providerSessionLaunch} from './provider-session-contract.mjs';
import {installCsa} from './worker.mjs';

const gameId='58069',playerId='fixture-player-only',playId='11111111-2222-4333-8444-555555555555';
const launch='https://api.casinosoftwareaggregator.com/play/DO_NOT_LOG_LAUNCH_TOKEN?secret=DO_NOT_LOG_QUERY';
const diagnosticEnv={REQUEST_GUARD_SECRET:'fictional-test-only-scope-secret'};
const expected={gameId,playerId,playId,env:diagnosticEnv};
const expectedScope=id=>createHmac('sha256',diagnosticEnv.REQUEST_GUARD_SECRET).update('csa-wallet-scope-v1\0'+id).digest('hex').slice(0,32);
const response=(extra={})=>({game_id:gameId,player_id:playerId,currency:'ETB',demo:false,launch_url:launch,...extra});

test('matching string/numeric game IDs and an omitted optional ID retain the launch',async()=>{
 for(const value of [gameId,58069,undefined]){
  const data=response();if(value===undefined)delete data.game_id;else data.game_id=value;
  const records=[];assert.equal(await providerSessionLaunch(data,expected,{log:r=>records.push(r)}),launch);
  assert.equal(records.length,1);assert.equal(records[0].gameIdentity,value===undefined?'absent':'match');
  assert.equal(records[0].outcome,'accepted');
 }
});

test('different, ambiguous and lossy returned IDs cannot authorize a launch',async()=>{
 for(const game_id of ['58059','058069',null,true,58069.5,Number.MAX_SAFE_INTEGER+1,{},' 58069']){
  const records=[];
  await assert.rejects(providerSessionLaunch(response({game_id}),expected,{log:r=>records.push(r)}),e=>e.code==='PROVIDER_GAME_MISMATCH'&&e.status===502);
  assert.equal(records.length,1);assert.equal(records[0].outcome,'rejected');assert.equal(records[0].gameIdentity,'mismatch');
 }
});

test('existing currency, demo, Player and URL checks remain authoritative',async()=>{
 for(const [extra,code] of [[{currency:'USD'},'PROVIDER_CURRENCY_MISMATCH'],[{demo:true},'PROVIDER_SESSION_INVALID'],[{player_id:'another-player'},'PROVIDER_SESSION_INVALID'],[{launch_url:'https://outside.example/play'},'PROVIDER_LAUNCH_INVALID']]){
  await assert.rejects(providerSessionLaunch(response(extra),expected,{log:()=>{}}),e=>e.code===code&&e.status===502);
 }
});

test('launch evidence excludes raw identities, tokens, queries and contact values',async()=>{
 const records=[];
 await providerSessionLaunch(response({email:'DO_NOT_LOG_EMAIL',phone:'DO_NOT_LOG_PHONE'}),expected,{log:r=>records.push(r)});
 const record=records[0],encoded=JSON.stringify(record);
 assert.equal(record.requestedGameId,gameId);assert.equal(record.providerHost,'api.casinosoftwareaggregator.com');assert.equal(record.providerPath,'/play/[redacted]');assert.match(record.correlation,/^[0-9a-f]{16}$/);
 assert.equal(record.scopeCorrelation,expectedScope(playerId));assert.match(record.scopeCorrelation,/^[0-9a-f]{32}$/);
 assert.equal(record.playerIdEchoed,true);assert.equal(record.playerIdMatches,true);assert.equal(record.currencyEchoed,true);assert.equal(record.currencyMatches,true);
 for(const secret of [playerId,playId,diagnosticEnv.REQUEST_GUARD_SECRET,'DO_NOT_LOG_LAUNCH_TOKEN','DO_NOT_LOG_QUERY','DO_NOT_LOG_EMAIL','DO_NOT_LOG_PHONE',launch])assert(!encoded.includes(secret));
 const again=[];await providerSessionLaunch(response(),expected,{log:r=>again.push(r)});assert.equal(again[0].correlation,record.correlation);
 const other=[];await providerSessionLaunch(response(),{...expected,playId:'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'},{log:r=>other.push(r)});assert.notEqual(other[0].correlation,record.correlation);assert.equal(other[0].scopeCorrelation,record.scopeCorrelation);
 const native=[];await providerSessionLaunch(response({launch_url:'https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?Token=DO_NOT_LOG_QUERY&GameName=Multihot5'}),expected,{log:r=>native.push(r)});assert.equal(native[0].providerPath,'/GameLauncher/Loader.aspx');assert(!JSON.stringify(native).includes('DO_NOT_LOG_QUERY'));
});

test('scope evidence is keyed to the exact Player and optional echoes stay compatible',async()=>{
 const absent=response();delete absent.player_id;delete absent.currency;
 const records=[];assert.equal(await providerSessionLaunch(absent,expected,{log:r=>records.push(r)}),launch);
 assert.equal(records[0].scopeCorrelation,expectedScope(playerId));
 for(const field of ['playerIdEchoed','playerIdMatches','currencyEchoed','currencyMatches'])assert.equal(records[0][field],false);
 const other=[];const otherPlayer='fixture-other-player';
 await providerSessionLaunch(response({player_id:otherPlayer}),{...expected,playerId:otherPlayer},{log:r=>other.push(r)});
 assert.equal(other[0].scopeCorrelation,expectedScope(otherPlayer));assert.notEqual(other[0].scopeCorrelation,records[0].scopeCorrelation);
 const unavailable=[];assert.equal(await providerSessionLaunch(response(),{...expected,env:{}},{log:r=>unavailable.push(r)}),launch);assert.equal(unavailable[0].scopeCorrelation,null);
 const mismatch=[];await assert.rejects(providerSessionLaunch(response({player_id:otherPlayer}),expected,{log:r=>mismatch.push(r)}),e=>e.code==='PROVIDER_SESSION_INVALID');
 assert.equal(mismatch[0].playerIdEchoed,true);assert.equal(mismatch[0].playerIdMatches,false);assert.equal(mismatch[0].scopeCorrelation,expectedScope(playerId));
});

test('diagnostic failures never replace the original launch result',async()=>{
 const log=()=>{throw Error('fixture log failure');};
 assert.equal(await providerSessionLaunch(response(),expected,{log}),launch);
 await assert.rejects(providerSessionLaunch(response({game_id:'wrong'}),expected,{log}),e=>e.code==='PROVIDER_GAME_MISMATCH');
});

test('actual Worker rejects mismatched responses without publishing a URL, cookie, retry or fallback',async()=>{
 const originalFetch=globalThis.fetch,originalWarn=console.warn;
 try{
  for(const variant of ['match','absent','mismatch','player','currency','demo','grant-mismatch']){
   const calls={create:0,open:0,sessions:0},records=[];
   console.warn=r=>records.push(r);
   const game={game_id:gameId,name:'Multihot5',studio:'smartsoft',studio_name:'SmartSoft',images:{}};
   const env={...diagnosticEnv,PORTAL:'player',PLAYER_ORIGIN:'https://example.test',CSA_KEY_ID:'fixture-key',CSA_SECRET:'fictional-secret-for-offline-tests',SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[game],studios:[]})},CSA_WALLET:{async handle(request){
    const path=new URL(request.url).pathname;
    if(path==='/health')return Response.json({service:'superwin-csa-wallet',walletReady:true,currency:'ETB'});
    assert.equal(path,'/api/csa/play-session');const body=await request.json();
    if(body.action==='create'){calls.create++;assert.equal(body.game_id,gameId);return Response.json({id:playId});}
    assert.equal(body.action,'open');calls.open++;assert.equal(body.id,playId);return Response.json({player_id:playerId,account_player_id:'fixture-account-only',game_id:variant==='grant-mismatch'?'58059':gameId,email:'fixture@example.test'});
   }}};
   globalThis.fetch=async(input,init={})=>{
    const url=new URL(typeof input==='string'?input:input.url);
    if(url.pathname==='/v1/account')return Response.json({status:'active',credit:1,wallet_url:'https://example.test/api/csa/wallet'});
    assert.equal(url.origin,'https://api.casinosoftwareaggregator.com');assert.equal(url.pathname,'/v1/sessions');assert.equal(init.method,'POST');calls.sessions++;
    const body=JSON.parse(init.body);assert.equal(body.game_id,gameId);assert.equal(body.player_id,playerId);assert.equal(body.currency,'ETB');
    const data=response();if(variant==='absent')delete data.game_id;if(variant==='mismatch')data.game_id='58059';if(variant==='player')data.player_id='other';if(variant==='currency')data.currency='USD';if(variant==='demo')data.demo=true;
    return Response.json(data);
   };
   const app=installCsa({fetch:async request=>{assert.equal(new URL(request.url).pathname,'/api/machine-session');return Response.json({authenticated:true});}});
   const result=await app.fetch(new Request('https://example.test/games/csa_'+gameId,{method:'POST',headers:{origin:'https://example.test','content-type':'application/x-www-form-urlencoded',cookie:'sw_session='+'a'.repeat(64)},body:'mode=real'}),env,{});
   assert.equal(calls.create,1);assert.equal(calls.open,1);assert.equal(calls.sessions,variant==='grant-mismatch'?0:1);
   if(variant!=='grant-mismatch')assert.equal(records.find(r=>r?.event==='csa_provider_launch_result')?.scopeCorrelation,expectedScope(playerId));
   if(['match','absent'].includes(variant)){
    assert.equal(result.status,303);assert.equal(result.headers.get('location'),'https://example.test/games/csa_'+gameId);assert(result.headers.has('set-cookie'));
   }else{
    assert.equal(result.status,variant==='grant-mismatch'?410:502);assert.equal(result.headers.get('location'),null);assert.equal(result.headers.get('set-cookie'),null);assert(!(await result.text()).includes('DO_NOT_LOG_LAUNCH_TOKEN'));
   }
   if(variant==='mismatch'){const event=records.find(r=>r?.event==='csa_provider_launch_result');assert.equal(event.failureCode,'PROVIDER_GAME_MISMATCH');assert.equal(event.outcome,'rejected');}
  }
 }finally{globalThis.fetch=originalFetch;console.warn=originalWarn;}
});
