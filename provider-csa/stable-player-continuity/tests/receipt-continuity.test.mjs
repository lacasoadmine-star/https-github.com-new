import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
const root=process.env.CSA_CONTINUITY_MODULE_DIR||process.env.CSA_PLAY_FIXTURE_MODULE_DIR;
if(!root)throw Error('EXPLICIT_PROVIDER_MODULE_FIXTURE_REQUIRED');
const api=await import(pathToFileURL(join(root,'scoped-receipt.mjs'))),legacy=await import(pathToFileURL(join(root,'play-receipt.mjs')));
const env={CSA_SECRET:'isolated-continuity-fixture-secret'},origin='https://superwinn.net';
const id=n=>n.toString(16).padStart(8,'0')+'-1111-4111-8111-111111111111';
const game=(name,n)=>({game_id:name,game_name:'Fixture '+name,play_id:id(n),launch_url:'https://api.casinosoftwareaggregator.com/play/isolated_'+name+'_'+n});
function browser(){
 const jar=new Map([['sw_session','a'.repeat(64)]]);
 const request=(name='gamea',host=origin)=>new Request(host+'/games/csa_'+name,{headers:{cookie:[...jar].map(([k,v])=>k+'='+v).join('; ')}});
 function apply(line){if(Array.isArray(line)){for(const value of line)apply(value);return;}if(!line)return;const first=line.split(';')[0],at=first.indexOf('='),name=first.slice(0,at);if(/Max-Age=0(?:;|$)/.test(line))jar.delete(name);else jar.set(name,first.slice(at+1));}
 const launch=async data=>{for(const line of await api.launchCookies(request(data.game_id),env,data))apply(line);};
 return{jar,request,apply,launch,read:name=>api.readReceipt(request(name),env,name)};
}
test('one existing Login retains independent encrypted receipts for A and B when switching and reloading',async()=>{
 const b=browser(),a=game('gamea',1),other=game('gameb',2);
 await b.launch(a);await b.launch(other);
 for(let i=0;i<4;i++){assert.equal((await b.read('gamea')).play_id,a.play_id);assert.equal((await b.read('gameb')).play_id,other.play_id);}
 assert.equal(b.jar.get('sw_session'),'a'.repeat(64));assert.equal(await b.read('gamec'),null);
});
test('delayed heartbeats and explicit exits from A cannot replace or clear B, including a replacement A grant',async()=>{
 const b=browser(),a=game('gamea',3),other=game('gameb',4),replacement=game('gamea',5);
 await b.launch(a);const beforeB=b.request('gamea');
 const late=await api.renewReceipt(beforeB,env,a,Date.now()+3600000);
 await b.launch(other);b.apply(late);b.apply(api.expireReceipt(beforeB,a.play_id));
 assert.equal(await b.read('gamea'),null);assert.equal((await b.read('gameb')).play_id,other.play_id);
 await b.launch(replacement);b.apply(late);b.apply(api.expireReceipt(beforeB,a.play_id));
 assert.equal((await b.read('gamea')).play_id,replacement.play_id);assert.equal((await b.read('gameb')).play_id,other.play_id);
});
test('concurrent A/B launch responses preserve both games regardless of response order',async()=>{
 for(const reverse of[false,true]){
  const b=browser(),a=game('gamea',6),other=game('gameb',7),request=b.request();
  const replies=await Promise.all([api.launchCookies(request,env,a),api.launchCookies(request,env,other)]);
  for(const lines of reverse?replies.reverse():replies)for(const line of lines)b.apply(line);
  assert.equal((await b.read('gamea')).play_id,a.play_id);assert.equal((await b.read('gameb')).play_id,other.play_id);
 }
});
test('legacy v1/v2 inflight receipts remain readable without weakening login, origin or game binding',async()=>{
 const b=browser(),a=game('gamea',8),sealed=await legacy.sealPlayReceipt(b.request(),env,a);b.apply(sealed);
 assert.equal((await b.read('gamea')).play_id,a.play_id);
 b.apply('__Host-sw_play_active_v2='+a.play_id);b.apply(sealed.replace(legacy.RECEIPT_COOKIE+'=','__Host-sw_play_grant_v2_'+a.play_id+'='));
 assert.equal((await b.read('gamea')).play_id,a.play_id);
 await b.launch(game('gameb',9));assert.equal((await b.read('gameb')).game_id,'gameb');assert.equal((await b.read('gamea')).play_id,a.play_id);
 assert.equal(await api.readReceipt(b.request('gameb','https://foreign.example'),env,'gameb'),null);
 b.jar.set('sw_session','b'.repeat(64));assert.equal(await b.read('gamea'),null);assert.equal(await b.read('gameb'),null);
});
test('sequential browsing bounds both game-pair count and total Play cookie bytes without ending any server session',async()=>{
 const b=browser();
 for(let n=0;n<30;n++){
  const current=game('g'+n,100+n);await b.launch(current);
  assert.equal((await b.read('g'+n)).play_id,current.play_id);
  assert([...b.jar.keys()].filter(k=>k.startsWith('__Host-sw_play_active_v3_')).length<=8);
  assert(Buffer.byteLength([...b.jar].map(([k,v])=>k+'='+v).join('; '))<=8192);
 }
 // The single migration backup may intentionally retain g0. An ordinary
 // evicted game is absent; eviction never sends an end or money request.
 assert.equal(await b.read('g1'),null);assert.equal(b.jar.get('sw_session'),'a'.repeat(64));
});
test('long valid official launch URLs respect the byte budget and keep the current game readable',async()=>{
 const b=browser();
 for(let n=0;n<12;n++){
  const current={...game('large'+n,200+n),launch_url:'https://api.casinosoftwareaggregator.com/play/isolated_'+n+'?fixture='+'x'.repeat(1700)};
  await b.launch(current);assert.equal((await b.read('large'+n)).play_id,current.play_id);
  assert(Buffer.byteLength([...b.jar].map(([k,v])=>k+'='+v).join('; '))<=8192);
 }
});
test('one expired or malformed game receipt cannot silently fall back to a different game or renew it',async()=>{
 const b=browser(),a=game('gamea',10),other=game('gameb',11);await b.launch(a);await b.launch(other);
 b.apply(api.expireReceipt(b.request('gamea'),a.play_id));assert.equal(await b.read('gamea'),null);assert.equal((await b.read('gameb')).play_id,other.play_id);
 const old=await legacy.sealPlayReceipt(b.request('gamea'),env,a,{now:Date.now()-3600001,expires:Date.now()-1});
 b.apply(old);assert.equal(await b.read('gamea'),null);assert.equal((await b.read('gameb')).play_id,other.play_id);
});
