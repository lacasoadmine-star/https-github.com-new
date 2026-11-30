import test from 'node:test';
import assert from 'node:assert/strict';
import {WalletAdapter} from '../../public/wallet.mjs';
import {createPr25MachineHost} from '../host.mjs';
import {activeRoundConflict} from '../active-round.mjs';
// Fabricated accounts/models/results, in-memory transport and zero network.
const ID='ssg72_multi_hot_40_v1',SID='a'.repeat(64),ROUND='10000000-0000-4000-8000-000000000001';
const model={id:ID,currency:'ETB',reels:5,rows:4,paylines:1,maxWinMultiplier:1,mathVersion:'fixture',engineVersion:'fixture',mathSha256:'1'.repeat(64),paytable:{fixture:{3:1}},linePaths:[[0,0,0,0,0]],wheel:{values:[1]},rules:{},features:{},betLevels:['1.00']};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
function fixture(){
 let answer='foreign';const calls=[],map=new Map();
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)};
 const receipt={gameId:ID,currency:'ETB',roundId:ROUND,bet:'1.00',mathVersion:model.mathVersion,engineVersion:model.engineVersion,mathSha256:model.mathSha256,fixtureOnly:true};
 const api=new WalletAdapter({storage,fetcher:async(path,options)=>{
  if(path==='/api/machine-session')return Response.json({authenticated:true,currency:'ETB',sessionId:SID,balance:'10.00'});
  if(path==='/api/slots/games/'+ID)return Response.json({...model,enabled:true});
  if(path==='/api/slots/state/'+ID)return Response.json({gameId:ID,freeSpinsRemaining:0});
  if(path!=='/api/slots/spin')throw Error('UNEXPECTED_FIXTURE_PATH');
  calls.push(JSON.parse(options.body));
  if(typeof answer==='function')return answer();
  if(answer==='foreign')return Response.json({detail:'FINISH_ACTIVE_ROUND:multihot100_native'},{status:409});
  if(answer==='lost')throw TypeError('uncertain response');
  if(answer==='insufficient')return Response.json({detail:'INSUFFICIENT_FUNDS'},{status:402});
  return Response.json(receipt);
 }});
 const host=createPr25MachineHost({machineId:ID,model,api,verifyReceipt:r=>assert.equal(r.fixtureOnly,true)});
 return{api,host,calls,storage,receipt,setAnswer:v=>answer=v};
}
test('only an exact foreign-game409 is classified; settlement is not inferred',()=>{
 assert.equal(activeRoundConflict({status:409,code:'FINISH_ACTIVE_ROUND:multihot100_native'},ID).gameId,'multihot100_native');
 for(const code of ['FINISH_ACTIVE_ROUND:../bad','FINISH_ACTIVE_ROUND:multihot100_native\n','UNKNOWN'])assert.equal(activeRoundConflict({status:409,code},ID),null);
});
test('foreign active round preserves its journal and blocks another fresh SPIN',async()=>{
 const f=fixture();await f.host.connect();await assert.rejects(()=>f.host.spin(),e=>e.code==='FINISH_ACTIVE_ROUND:multihot100_native');
 const saved=f.storage.getItem(f.api.key);assert.ok(saved);assert.equal(f.host.snapshot().phase,'WAITING_FOR_OTHER_GAME');assert.equal(f.host.snapshot().blockedByOtherGame,true);
 await assert.rejects(()=>f.host.spin(),/SSG72_BUSY/);assert.equal(f.calls.length,1);assert.equal(f.storage.getItem(f.api.key),saved);f.host.close();
});
test('explicit retry after the older round finishes reuses the exact original request',async()=>{
 const f=fixture();await f.host.connect();await assert.rejects(()=>f.host.spin());const token=f.api.pending().roundToken;f.setAnswer('accepted');
 const r=await f.host.recover();assert.equal(r.roundId,ROUND);assert.equal(f.calls.length,2);assert.equal(f.calls[1].roundToken,token);assert.deepEqual(f.calls[0],f.calls[1]);assert.equal(f.api.pending(),null);assert.equal(f.host.snapshot().phase,'PRESENTING');f.host.close();
});
test('lost response followed by the global guard preserves the original token byte for byte',async()=>{
 const f=fixture();await f.host.connect();f.setAnswer('lost');await assert.rejects(()=>f.host.spin(),/uncertain/);
 const raw=f.storage.getItem(f.api.key);f.setAnswer('foreign');await assert.rejects(()=>f.host.recover());
 assert.equal(f.storage.getItem(f.api.key),raw);assert.equal(f.host.snapshot().phase,'WAITING_FOR_OTHER_GAME');f.host.close();
});
for(const rejected of [false,true])test('late '+(rejected?'refusal':'acceptance')+' cannot complete a newer journal',async()=>{
 const f=fixture(),wait=deferred();await f.host.connect();f.setAnswer(()=>wait.promise);
 const action=f.host.spin();for(let n=0;n<30&&!f.api.pending();n++)await new Promise(r=>setImmediate(r));
 const newer={...f.api.pending(),roundToken:crypto.randomUUID()};f.storage.setItem(f.api.key,JSON.stringify(newer));
 wait.resolve(rejected?Response.json({detail:'INSUFFICIENT_FUNDS'},{status:402}):Response.json(f.receipt));
 await assert.rejects(()=>action);assert.equal(f.api.pending().roundToken,newer.roundToken);assert.equal(f.host.snapshot().phase,'RECOVERY_REQUIRED');f.host.close();
});
test('a definite current-request refusal resets cleanly',async()=>{
 const f=fixture();await f.host.connect();f.setAnswer('insufficient');await assert.rejects(()=>f.host.spin());
 assert.equal(f.api.pending(),null);assert.equal(f.host.snapshot().phase,'READY');f.host.close();
});
