import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {updateDirectPlay,directPlayRevision} from './direct-play.mjs';

const [baseline,output,lobbyPath]=process.argv.slice(2);
const names=['worker.mjs','assets.mjs','catalogue.mjs','dashboard-patch.mjs','play-shell.mjs'];
const previous=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(join(baseline,n),'utf8')])));
const changes=updateDirectPlay(previous);
await Promise.all(names.map(n=>writeFile(join(output,n),changes[n])));
const mod=n=>pathToFileURL(resolve(output,n));
const [{installCsa},{assets},{gameDto},{patchDashboardSource}]=await Promise.all([
  import(mod('worker.mjs')),import(mod('assets.mjs')),import(mod('catalogue.mjs')),import(mod('dashboard-patch.mjs'))
]);
assert.equal(gameDto({game_id:'sample',name:'Sample',demo:true}).demo,true);
assert.equal(gameDto({game_id:'sample',name:'Sample'}).demo,false);
assert.match(assets['preferences.mjs'].body,/form\.method='post';form\.action=path/);
assert.doesNotMatch(assets['preferences.mjs'].body,/AbortSignal\.timeout|\/api\/csa\/play-intent/);
assert.match(assets['dashboard-r3.mjs'].body,/demo:game\.demo===true/);
const lobby=patchDashboardSource(await readFile(lobbyPath,'utf8'));
assert.ok(lobby.includes('preferences.mjs?v='+directPlayRevision));
assert.match(lobby,/preparePlayLink\(free,'free'\)/);
assert.match(lobby,/Play with ETB · \$\{game.title\}/);
await writeFile(join(output,'test-lobby.mjs'),lobby);

const origin='https://nextwin.superwinn.net', id='01000000-0000-4000-8000-000000000001';
const calls=[],wallet=[];
let authenticated=false,pretendReal=false;
const game={game_id:'69877',name:'Multi Hot 10',demo:true};
const env={
 PORTAL:'player',CSA_KEY_ID:'isolated_key',CSA_SECRET:'isolated-fixture-key',PLAYER_ORIGIN:origin,
 SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[game,{game_id:'333',name:'Real-only game',demo:false}]})},
 CSA_WALLET:{async handle(request){
  if(new URL(request.url).pathname==='/health')return Response.json({service:'superwin-csa-wallet',currency:'ETB',walletReady:true});
  const action=await request.json();wallet.push(action);
  assert.equal(request.headers.get('cookie'),'fixture=player');
  if(action.action==='create')return Response.json({id});
  if(action.action==='open')return Response.json({player_id:'fixture-play-player',game_id:game.game_id,phone:'+111111111',email:'fixture@example.test'});
  throw Error('Unexpected wallet action');
 }},
};
const worker=installCsa({async fetch(request){
 assert.equal(request.method,'GET');assert.equal(request.headers.has('content-length'),false);
 return Response.json({authenticated},{status:authenticated?200:401});
}});
const form=(mode,gameId=game.game_id,headers={})=>worker.fetch(new Request(origin+'/games/csa_'+gameId,{
 method:'POST',headers:{origin,'content-type':'application/x-www-form-urlencoded',...(authenticated?{cookie:'fixture=player'}:{}),...headers},
 body:'mode='+mode,
}),env,{});
const oldFetch=globalThis.fetch;
globalThis.fetch=async (url,init)=>{
 const path=new URL(url).pathname; const payload=init.body?JSON.parse(init.body):null;calls.push({path,payload});
 if(path==='/v1/demo')return Response.json({demo:!pretendReal,launch_url:'https://api.casinosoftwareaggregator.com/play/free-fixture'});
 if(path==='/v1/account')return Response.json({status:'active',wallet_url:origin+'/api/csa/wallet',credit:123});
 if(path==='/v1/sessions')return Response.json({demo:false,currency:'ETB',player_id:payload.player_id,launch_url:'https://api.casinosoftwareaggregator.com/play/etb-fixture'});
 throw Error('Unexpected network call');
};
try{
 assert.equal((await form('free',game.game_id,{origin:'https://wrong.test'})).status,403);
 assert.equal((await form('free&mode=real')).status,400);
 assert.equal((await form('free','333')).status,404);
 assert.deepEqual(calls,[]);
 const demo=await form('free');
 assert.equal(demo.status,200);
 assert.match(await demo.text(),/Multi Hot 10 · Free Play/);
 assert.deepEqual(wallet,[]);
 assert.equal(calls.length,1);
 assert.equal(calls[0].path,'/v1/demo');
 assert.ok(!('player_id' in calls[0].payload)&&!('email' in calls[0].payload));
 pretendReal=true;
 assert.equal((await form('free')).status,502);
 pretendReal=false;
 const guest=await form('real');
 assert.equal(guest.status,303);
 assert.equal(new URL(guest.headers.get('location')).searchParams.get('return_to'),'/games/csa_69877');
 assert.deepEqual(wallet,[]);
 authenticated=true;
 const real=await form('real',game.game_id,{'content-length':'9'});
 assert.equal(real.status,200);
 assert.match(await real.text(),new RegExp('play-session\\.mjs\\?v='+directPlayRevision));
 assert.deepEqual(wallet,[{action:'create',game_id:game.game_id},{action:'open',id}]);
 assert.equal(calls.at(-1).path,'/v1/sessions');
 assert.equal(calls.at(-1).payload.currency,'ETB');
 assert.ok(calls.at(-1).payload.return_url.includes('game_id='+game.game_id));
} finally {
 globalThis.fetch=oldFetch;
}
console.log('PASS: official Free Play without a wallet, authenticated one-request ETB launch, and original scoped session guards.');
