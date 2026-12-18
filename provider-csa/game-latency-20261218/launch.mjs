// node verify.mjs path/to/expanded/patched/worker
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=file=>import(pathToFileURL(resolve(process.argv[2],file)));
const {installCsa}=await load('worker.mjs');
const {assets}=await load('assets.mjs');
const origin='https://superwinn.net',id='58059',path='/games/csa_'+id;
const grant='00000000-0000-4000-8000-000000000001',pid='zplay_'+'f'.repeat(48);
const config={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://wallet.test',
 CSA_KEY_ID:'test',CSA_SECRET:'test',SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[{game_id:id,name:'JetX',studio:'smartsoft',category:'crash'}]})}};
let authenticated=false,calls=[],answer;
const app=installCsa({fetch:async r=>{assert.equal(new URL(r.url).pathname,'/api/machine-session');return Response.json({authenticated});}});
const req=(extra={},method='POST',body='mode=real')=>app.fetch(new Request(origin+path,{method,headers:{origin,accept:'application/json','content-type':'application/x-www-form-urlencoded','x-superwin-play':'inline-v1','x-superwin-target':'studio-v1',cookie:'sw_session='+'a'.repeat(64),...extra},body:method==='POST'?body:undefined}),config,{});
const original=globalThis.fetch;
globalThis.fetch=async(r,o)=>{
 const u=new URL(r.url||r);calls.push(u.pathname);
 if(u.pathname==='/v1/account')return Response.json({status:'active',credit:10,wallet_url:origin+'/api/csa/wallet'});
 if(u.pathname==='/api/csa/play-session'){
  const b=await r.json();calls.push(b.action);
  if(b.action==='create')return Response.json({id:grant});
  assert.equal(b.action,'open');assert.equal(b.id,grant);
  return Response.json({game_id:id,player_id:'grant',account_player_id:pid,phone:'test'});
 }
 assert.equal(u.pathname,'/v1/sessions');
 const b=JSON.parse(o.body);
 assert.equal(b.player_id,pid);assert.equal(b.game_id,id);assert.equal(b.currency,'ETB');
 assert.deepEqual(Object.keys(b).sort(),['currency','device','game_id','lang','phone','player_id','return_url']);
 assert.ok(b.return_url.startsWith(origin+'/api/csa/play-exit?'));
 return Response.json(answer);
};
try{
 assert.equal((await req({origin:'https://foreign.test'})).status,403);
 assert.equal((await req({},'POST','mode=fake')).status,400);
 assert.equal((await req({},'GET')).status,200);
 const guest=await req();assert.equal(guest.status,401);assert.equal(new URL((await guest.json()).login_url).searchParams.get('return_to'),path);
 assert.ok(!calls.includes('create'));authenticated=true;
 for(const launch_url of ['https://api.casinosoftwareaggregator.com/play/fixture','https://eu-server.ssgportal.com/GameLauncher/Loader.aspx?test=1']){
  answer={launch_url,currency:'ETB',player_id:pid};calls=[];
  const res=await req();assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{requested_path:path,launch_url});
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  assert.equal(res.headers.get('set-cookie'),null);
  assert.deepEqual(calls.filter(x=>!x.startsWith('/')||x==='/v1/sessions'),['create','open','/v1/sessions']);
 }
 const valid=answer;
 for(const override of [{launch_url:'https://example.org'},{demo:true},{player_id:'foreign'},{currency:'USD'}]){
  answer={...valid,...override};const res=await req();assert.ok(!res.ok);assert.ok(!(await res.text()).includes('launch_url'));
 }
 answer=valid;const legacy=await req({'x-superwin-target':''});
 assert.deepEqual(await legacy.json(),{path,requested_path:path});assert.ok(legacy.headers.has('set-cookie'));
 for(const name of ['play-resume.mjs','dashboard-catalogue.mjs','catalogue-play.mjs'])assert.match(assets[name].body,/official-20261218-r1|games-fast-20261218-r2/);
 console.log('PASS authenticated studio URLs, ETB identity, single launch, guest, origin, old clients, invalid responses');
}finally{globalThis.fetch=original}
