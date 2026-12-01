import {WalletAdapter} from '../../public/wallet.mjs';
import {createPr25MachineHost} from '../host.mjs';
import {MACHINES,findMachine,PROTECTED_MACHINE_IDS} from '../registry.mjs';
// All models, receipts, accounts and funds below are disposable invented data.
// No real model, source-art verification or live game completion is asserted.
const ID='ssg72_multi_hot_40_v1',SID='a'.repeat(64),ROUND='10000000-0000-4000-8000-000000000001';
const clone=v=>structuredClone(v);
const pin=()=>({id:ID,currency:'ETB',reels:5,rows:4,paylines:1,maxWinMultiplier:1,
 mathVersion:'isolated-fixture-1',engineVersion:'isolated-fixture-engine-1',mathSha256:'1'.repeat(64),
 paytable:{fixture:{3:1}},linePaths:[[0,0,0,0,0]],wheel:{values:[1]},rules:{},features:{},
 betLevels:['1.00','2.00','5.00','10.00','20.00','50.00']});
function context({drop=false,pause=false,corrupt=false,changedSession=false}={}){
 const model=pin(),map=new Map(),cache=new Map(),bodies=[],requests=[];
 let drawCount=0,release,drawStartedResolve;const started=new Promise(r=>drawStartedResolve=r),wait=new Promise(r=>release=r);
 let currentSession=SID,remoteModel=clone(model);
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
 const fetcher=async(path,options)=>{
  requests.push({path,method:options.method});
  if(path==='/api/machine-session')return Response.json({authenticated:true,currency:'ETB',sessionId:currentSession,balance:'10.00'});
  if(path==='/api/slots/games/'+ID)return Response.json({...clone(remoteModel),enabled:true});
  if(path==='/api/slots/state/'+ID)return Response.json({gameId:ID,freeSpinsRemaining:0});
  if(path!=='/api/slots/spin')throw Error('UNEXPECTED_FIXTURE_PATH');
  if(options.headers['X-Zplay-Machine-Session']!==SID)throw Error('SESSION_HEADER_CHANGED');
  const body=JSON.parse(options.body);bodies.push(body);
  if(cache.has(body.roundToken))return Response.json(clone(cache.get(body.roundToken)));
  drawCount++;
  const result={gameId:ID,currency:'ETB',roundId:ROUND,bet:body.bet,finalWin:'0.0000',
   mathVersion:model.mathVersion,engineVersion:model.engineVersion,mathSha256:model.mathSha256,fixtureOnly:true};
  cache.set(body.roundToken,clone(result));drawStartedResolve();
  if(pause)await wait;
  if(drop){drop=false;throw TypeError('isolated lost response after accepted debit');}
  if(corrupt)result.gameId='multi_hot_5_native';
  return Response.json(result);
 };
 const api=new WalletAdapter({fetcher,storage,timeout:5000});
 const host=createPr25MachineHost({machineId:ID,model,api,verifyReceipt(receipt){if(receipt.fixtureOnly!==true||receipt.finalWin!=='0.0000')throw Error('FIXTURE_RECEIPT');}});
 return {host,api,storage,model,map,requests,bodies,started,release,changeAccount(){currentSession='b'.repeat(64);},
  corruptRemote(){remoteModel.id='multi_hot_5_native';},get draws(){return drawCount;}};
}
export async function runChecks(assert){
 const reports=[];
 assert.equal(MACHINES.length,1);assert.equal(new Set(MACHINES.map(m=>m.machineId)).size,1);
 for(const id of PROTECTED_MACHINE_IDS)assert.equal(findMachine(id),null);
 assert.equal(findMachine('multi_hot_5_video'),null);assert.equal(findMachine(ID).route,'/games/'+ID);
 reports.push('Only the active M40 rebuild is admitted; protected original identities stay separate');
 {
  const c=context();await c.host.connect();assert.equal(c.host.snapshot().phase,'READY');
  assert.deepEqual(c.host.snapshot().frontBetChoices,['1.00','2.00','5.00','10.00','20.00']);
  assert.equal(c.host.selectBet('2.00'),true);assert.equal(c.host.selectBet('0.01'),false);
  assert.equal(c.draws,0);assert.equal(c.bodies.length,0);c.host.close();
  reports.push('first-page stake selection makes no financial request');
 }
 {
  const c=context();await c.host.connect();const r=await c.host.spin();
  assert.equal(c.draws,1);assert.equal(c.api.pending(),null);assert.equal(c.host.snapshot().phase,'PRESENTING');
  await assert.rejects(()=>c.host.spin(),/SSG72_BUSY/);assert.equal(c.draws,1);
  assert.equal(c.host.finishPresentation('foreign'),false);assert.equal(c.host.finishPresentation(r.roundId),true);
  assert.equal(c.draws,1);c.host.close();reports.push('one accepted round and presentation-only completion');
 }
 {
  const c=context({drop:true});await c.host.connect();await assert.rejects(()=>c.host.spin(),/isolated lost response/);
  const original=clone(c.api.pending());assert.equal(c.host.snapshot().phase,'RECOVERY_REQUIRED');
  await assert.rejects(()=>c.host.spin(),/SSG72_BUSY/);await c.host.recover();
  assert.equal(c.draws,1);assert.equal(c.bodies.length,2);assert.deepEqual(c.bodies[0],c.bodies[1]);
  assert.equal(c.bodies[1].roundToken,original.roundToken);assert.equal(c.api.pending(),null);c.host.close();
  reports.push('uncertain response reuses its original UUID without a second debit');
 }
 {
  const c=context({corrupt:true});await c.host.connect();await assert.rejects(()=>c.host.spin(),/SSG72_RECEIPT_IDENTITY/);
  assert.equal(c.host.snapshot().phase,'RECOVERY_REQUIRED');assert.equal(!!c.api.pending(),true);c.host.close();
  reports.push('foreign-machine receipt retains the original recovery journal');
 }
 {
  const c=context();await c.host.connect();c.changeAccount();
  await assert.rejects(()=>c.host.spin(),/SSG72_ACCOUNT_CHANGED/);
  assert.equal(c.draws,0);assert.equal(c.host.snapshot().phase,'SIGNED_OUT');c.host.close();
  reports.push('changed signed-in account cannot dispatch a new wager');
 }
 {
  const c=context();c.corruptRemote();await assert.rejects(()=>c.host.connect(),/MODEL_MISMATCH_id/);
  assert.equal(c.draws,0);c.host.close();reports.push('old machine model cannot be attached to a new identity');
 }
 {
  const c=context({pause:true});await c.host.connect();const first=c.host.spin();await c.started;
  await assert.rejects(()=>c.host.spin(),/SSG72_BUSY/);c.host.close();c.release();
  await assert.rejects(()=>first,/SSG72_STALE_SESSION/);assert.equal(c.draws,1);assert.equal(!!c.api.pending(),true);
  reports.push('close during acceptance preserves the journal and rejects late delivery');
 }
 return {schema:'superwin/ssg72-pr25-host-isolated-checks/v1',checks:reports.length,reports,
  fixtureOnly:true,productionFinancialActions:0,completedGames:0};
}
