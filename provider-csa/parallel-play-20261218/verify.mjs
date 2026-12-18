// node verify.mjs <expanded provider modules>
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=f=>import(pathToFileURL(resolve(process.argv[2],f)));
const {installCsa}=await load('worker.mjs');
const {assets}=await load('assets.mjs');
const origin='https://superwinn.net',id='58059',path='/games/csa_'+id;
const grant='00000000-0000-4000-8000-000000000001',pid='zplay_'+'f'.repeat(48);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const saved=globalThis.fetch;
async function run({quota=204,ip=204,auth=true,slot=true,guest=false,invalid=false}={}){
 let seq=[],done=false,reputed=false,limited=false,authenticated=false;
 const calls=[],guard={
  async reservePlayerProbe(){seq.push('slot');return slot},
  async gameRate(){seq.push('quota');await sleep(12);limited=true;return {status:quota}},
  async checkReputation(){seq.push('ip');await sleep(5);reputed=true;if(ip===503)throw Error('unavailable');return {status:ip}},
  async check(){return {status:403,error:'NETWORK_REPUTATION_BLOCKED'}},
  async providerPlayReadiness(){assert.ok(reputed&&limited);return {ready:true,reason:null,until:Date.now()+1000}}
 };
 const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://wallet.test',
  REQUEST_GUARD_SECRET:'a'.repeat(48),SECURITY_ENFORCE:'true',REQUEST_GUARD:{getByName:()=>guard},
  CSA_KEY_ID:'test',CSA_SECRET:'test',SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[{game_id:id,name:'JetX',studio:'smartsoft',category:'crash'}]})}};
 const app=installCsa({async fetch(r){
  assert.equal(new URL(r.url).pathname,'/api/machine-session');assert.equal(r.method,'GET');
  seq.push('machine');await sleep(30);authenticated=auth;return Response.json({authenticated:auth});
 }});
 globalThis.fetch=async(r,o)=>{
  const u=new URL(r.url||r);
  if(u.pathname==='/api/me'){seq.push('me');await sleep(10);done=true;seq.push('me-done');return Response.json({role:'player',status:'active',id:'test'});}
  calls.push(u.pathname);
  assert.ok(done&&reputed&&limited&&authenticated&&quota===204&&ip===204);
  if(u.pathname==='/api/csa/play-session'){
   const b=await r.json();calls.push(b.action);
   if(b.action==='create')return Response.json({id:grant});
   assert.equal(b.action,'open');assert.equal(b.id,grant);
   return Response.json({game_id:id,player_id:'grant',account_player_id:pid,phone:'test'});
  }
  assert.equal(u.pathname,'/v1/sessions');assert.equal(JSON.parse(o.body).player_id,pid);
  return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/fixture',currency:'ETB',player_id:pid});
 };
 const headers={origin,accept:'application/json','content-type':'application/x-www-form-urlencoded','x-superwin-play':'inline-v1','x-superwin-target':'studio-v1','cf-connecting-ip':'8.8.8.8'};
 if(!guest)headers.cookie='sw_session='+'a'.repeat(64);
 const response=await app.fetch(new Request(origin+path,{method:'POST',headers,body:invalid?'mode=fake':'mode=real'}),env,{});
 const expected=guest||!slot?403:quota!==204?quota:ip!==204?ip:invalid?400:auth?200:401;
 assert.equal(response.status,expected);
 if(guest||!slot)assert.ok(!seq.includes('machine'));
 else{
  assert.equal(seq[0],'slot');assert.equal(seq.filter(x=>x==='machine').length,1);
  assert.ok(seq.indexOf('machine')<seq.indexOf('me-done'));assert.ok(seq.includes('ip')&&seq.includes('quota'));
 }
 if(expected===200)assert.deepEqual(calls,['/api/csa/play-session','create','/api/csa/play-session','open','/v1/sessions']);
 else assert.deepEqual(calls,[]);
}
try{
 for(const config of [{},{auth:false},{quota:429},{quota:429,ip:503},{ip:403},{ip:503},{slot:false},{guest:true},{invalid:true}])await run(config);
 const {gameEntryDocument}=await load('directory.mjs');
 const resp=gameEntryDocument({game_id:id,name:'JetX',studio:'smartsoft'});
 assert.match(resp.headers.get('content-security-policy'),/connect-src 'self'/);
 const body=await resp.text();assert.ok(body.includes('catalogue-direct.mjs')&&body.includes('action="'+path+'"'));
 assert.ok(assets['catalogue-direct.mjs'].body.includes('createPlayForm'));
 console.log('PASS concurrent identity, limits, origin-independent guest denial, revoked sessions, network failure, canonical bookmark handoff and single grant');
}finally{globalThis.fetch=saved}
