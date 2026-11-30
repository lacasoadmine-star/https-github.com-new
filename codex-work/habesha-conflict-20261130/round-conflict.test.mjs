import {activeRoundConflict} from './round-conflict.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {createRegistry} from '../native72-20261119/changes/dedicated-resume/shared/registry-core.mjs';
import {createContract} from '../native72-20261119/changes/dedicated-resume/shared/contract-core.mjs';
import {WalletAdapter,definitelyRejected} from './wallet.mjs';
import {MachineLifecycle} from './lifecycle.mjs';
import {SoundEngine} from '../native72-20261119/changes/dedicated-resume/shared/native-audio.mjs';
import {habesha} from '../native72-20261119/changes/dedicated-resume/games/habesha/habesha-model.mjs';
import {mh5deluxe} from '../native72-20261119/changes/dedicated-resume/games/deluxe/mh5deluxe-model.mjs';
import {extendWithNative72} from '../native72-20261119/railway-recovery/native72-deployed.mjs';
import {extractFunction} from '../native72-20261119/railway-recovery/qa-module-loader.mjs';
// All requests below use in-memory fixtures. No real wallet or network is used.
const engine=extendWithNative72({MATH:{games:{},betLevels:[]},publicGames:()=>[]},{enabled:true,deluxeEnabled:true});
const cases=[['habesha',habesha,'9b9ce28d00e73c55df5bfc6c36fb856c7c9f0e754480c64be16bb96a43c02881'],['deluxe',mh5deluxe,'340c951e96195158bc437b63f6e292ca2e8598040d57889feeaefb95161f4abb']];
const sessionA='a'.repeat(64),sessionB='b'.repeat(64);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const storage=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,String(value)),removeItem:key=>data.delete(key),data};};
async function until(predicate){for(let n=0;n<60;n++){if(predicate())return;await new Promise(resolve=>setImmediate(resolve));}throw Error('HARNESS_TIMEOUT');}
const source=await readFile(new URL('./controller-core.mjs',import.meta.url),'utf8');
const cents=value=>{const [whole,fraction='']=value.split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0').slice(0,2));};
const decimal=value=>`${value/100n}.${String(value%100n).padStart(2,'0')}`;
function receiptFor(definition){
 const game=engine.getGame(definition.id),draws=[...game.strips.map(strip=>strip.indexOf('symbol_0')),0],result=engine.spin(game.id,'1.00',{draw:()=>draws.shift()});
 const contract=createContract(createRegistry(definition,{},'fixture')),finalWin=decimal(contract.units(result.finalWin)/100n),balanceAfter=decimal(100000n-100n+cents(finalWin));
 const walletReceipt={currency:'ETB',balanceBefore:'1000.00',chargedStake:'1.00',finalWin,balanceAfter,netChange:decimal(cents(finalWin)-100n)};
 return Object.assign(result,walletReceipt,{walletReceipt,freeSpinsRemaining:0});
}
function harness(definition,{spinResponse=()=>Response.json(receiptFor(definition)),gambleResponse=()=>Response.json({}),balanceResponse=()=>Response.json({currency:'ETB',balance:'1000.00'}),sessionResponse=()=>Response.json({authenticated:true,sessionId:sessionA,currency:'ETB',balance:'1000.00'})}={}){
 const registry=createRegistry(definition,{},'fixture'),contract=createContract(registry),items=storage(),calls=[],elements=new Map(),animation=deferred(),rendererEvents=[],notices=[];
 const element=id=>{if(!elements.has(id))elements.set(id,{textContent:'',hidden:false,disabled:false,open:false,close(){this.open=false;}});return elements.get(id);};
 const api=new WalletAdapter({storage:items,fetcher:async(path,options)=>{calls.push({path,options});if(path==='/api/slots/spin')return spinResponse(path,options);if(path==='/api/slots/gamble')return gambleResponse(path,options);if(path==='/api/slots/balance')return balanceResponse(path,options);if(path==='/api/machine-session')return sessionResponse(path,options);throw Error('UNEXPECTED_REQUEST:'+path);}});api.bind(sessionA,definition.id);
 const renderer={presentedAt:0,dirty:false,particles:{clear(){}},beginPendingSpin(){const token={};this.pending=token;rendererEvents.push('pending');return token;},cancelPendingSpin(token){if(this.pending===token)this.pending=null;rendererEvents.push('cancel-pending');},setGameModel(){},start(){rendererEvents.push('start');return animation.promise;},speedUp(){},enableNativePresentation(){},cancelPresentation(){}};
 const state=new contract.SpinState();state.move('ready');
 const globals={...registry,...contract,definitelyRejected,activeRoundConflict,roundBlock:null,api,renderer,state,$:element,document:{hidden:false},matchMedia:()=>({matches:false}),console,
  disposed:false,signedIn:true,legacy:false,actionBusy:false,epoch:0,free:0,auto:0,autoEpoch:0,displayPendingWin:false,canGamble:false,gambleValue:'0.00',gambleAttempt:0,lastWin:'0.00',lastRound:null,lastRoundModel:null,latestKnown:null,balance:'1000.00',walletDisplayRevision:0,
  g:registry.gameConfig(definition.id),currentModel:registry.gameConfig(definition.id),machineId:definition.id,gameId:definition.id,versionedGame:true,authoritativeBalanceDisplay:true,
  bet:()=> '1.00',pending:()=>api.pending(),sameSession:async()=>true,nextSpinModel:async()=>{},selectNextModel:()=>{},update:()=>{},updateGamble:()=>{},scheduleRefresh:()=>{},boot:async()=>{},
  setState(value){state.move(value);},notice:(text,retry)=>notices.push({text,retry}),signOut:()=>{globals.signedIn=false;state.value='signedout';globals.epoch++;},gambleView:null,
  audio:{unlock:async()=>{},event(){},collected(){},stop(){},gambleSettled(){}},
 };
 const context=vm.createContext(globals);
 for(const name of ['setBalance','refreshBalance','oneRound','retryRound','collectWin','gamble'])vm.runInContext(extractFunction(source,name),context,{filename:'shared-controller:'+name});
 context.setBalance('1000.00');return {context,api,storage:items,calls,elements,animation,rendererEvents,notices,renderer,state,close:()=>api.close()};
}

test('only the exact foreign-game 409 is recognized, without inferring settlement',()=>{
 assert.equal(activeRoundConflict({status:409,code:'FINISH_ACTIVE_ROUND:multihot100_native'},habesha.id).gameId,'multihot100_native');
 for(const error of [
  {status:503,code:'FINISH_ACTIVE_ROUND:multihot100_native'},
  {status:409,code:'FINISH_ACTIVE_ROUND:'+habesha.id},
  {status:409,code:'FINISH_ACTIVE_ROUND:../escape'},
  {status:409,code:'FINISH_ACTIVE_ROUND:<script>'},
  {status:409,code:'FINISH_ACTIVE_ROUND:multihot100_native\n'},
  {status:409,code:{message:'FINISH_ACTIVE_ROUND:multihot100_native'}},
  {status:409,code:'UNKNOWN_FAILURE'}])assert.equal(activeRoundConflict(error,habesha.id),null);
 assert.equal(definitelyRejected({status:409,code:'FINISH_ACTIVE_ROUND:multihot100_native'}),false);
});
test('foreign active round ends pending reels, stops AUTO and blocks repeated dispatch without changing the wallet',async()=>{
 const h=harness(habesha,{spinResponse:()=>Response.json({detail:'FINISH_ACTIVE_ROUND:multihot100_native'},{status:409})});
 try{
  h.context.auto=10;assert.equal(await h.context.oneRound(),false);
  const pending=h.api.pending();assert.ok(pending);assert.equal(h.state.value,'pending');
  assert.equal(h.context.roundBlock.gameId,'multihot100_native');assert.equal(h.context.roundBlock.roundToken,pending.roundToken);
  assert.equal(h.context.auto,0);assert.equal(h.context.balance,'1000.00');assert.equal(h.renderer.pending,null);
  assert.equal(h.rendererEvents.includes('start'),false);assert.ok(h.notices.some(n=>/unfinished round/.test(n.text)&&n.retry));
  assert.equal(await h.context.oneRound(),false);assert.equal(h.calls.filter(c=>c.path==='/api/slots/spin').length,1);
  assert.equal(h.api.pending().roundToken,pending.roundToken);
 }finally{h.close();}
});
test('retry after resolving the other game reuses the same token, then accepts only the verified server receipt',async()=>{
 let refusal=true;
 const receipt=receiptFor(habesha),h=harness(habesha,{spinResponse:()=>refusal?Response.json({detail:'FINISH_ACTIVE_ROUND:multihot100_native'},{status:409}):Response.json(receipt)});
 try{
  await h.context.oneRound();const saved=h.api.pending();refusal=false;
  const retry=h.context.retryRound();await until(()=>h.rendererEvents.includes('start'));h.animation.resolve();
  assert.equal(await retry,true);assert.equal(h.context.roundBlock,null);assert.equal(h.api.pending(),null);
  const posts=h.calls.filter(c=>c.path==='/api/slots/spin').map(c=>JSON.parse(c.options.body));
  assert.equal(posts.length,2);assert.equal(posts[0].roundToken,saved.roundToken);assert.equal(posts[1].roundToken,saved.roundToken);
  assert.equal(h.context.balance,'1000.00','recovered receipt uses the current authoritative wallet snapshot');
 }finally{h.close();}
});
test('an uncertain earlier request survives a later foreign-game guard byte for byte',async()=>{
 let code='UNKNOWN_UPSTREAM_FAILURE',status=503;
 const h=harness(habesha,{spinResponse:()=>Response.json({detail:code},{status})});
 try{
  await h.context.oneRound();const saved=h.storage.getItem(h.api.key);
  code='FINISH_ACTIVE_ROUND:multihot100_native';status=409;
  await h.context.oneRound();assert.equal(h.storage.getItem(h.api.key),saved);
  assert.ok(h.context.roundBlock);assert.equal(h.context.balance,'1000.00');
 }finally{h.close();}
});
test('a late foreign-game guard cannot replace the newer owned journal or block its account',async()=>{
 const response=deferred(),h=harness(habesha,{spinResponse:()=>response.promise});
 try{
  const old=h.context.oneRound();await until(()=>h.api.pending());
  const next={...h.api.pending(),roundToken:crypto.randomUUID()};h.storage.setItem(h.api.key,JSON.stringify(next));
  response.resolve(Response.json({detail:'FINISH_ACTIVE_ROUND:multihot100_native'},{status:409}));
  await old;assert.equal(h.api.pending().roundToken,next.roundToken);assert.equal(h.context.roundBlock,null);
  assert.equal(h.context.balance,'1000.00');
 }finally{h.close();}
});
for(const [status,code,expected] of [[402,'INSUFFICIENT_FUNDS','ready'],[503,'GAME_UNAVAILABLE','ready'],[503,'UNKNOWN_UPSTREAM_FAILURE','pending']])test(code+' retains the existing definitive/uncertain distinction',async()=>{
 const h=harness(habesha,{spinResponse:()=>Response.json({detail:code},{status})});
 try{
  await h.context.oneRound();assert.equal(h.state.value,expected);assert.equal(!!h.api.pending(),expected==='pending');
  assert.equal(h.context.roundBlock,null);assert.equal(h.context.balance,'1000.00');
 }finally{h.close();}
});
test('the visible blocked button says WAIT, is disabled, and does not advertise another paid SPIN',()=>{
 const h=harness(habesha);
 try{
  for(const id of ['balance','spin','spin-label','spin-bet','bet-value','last-win','previous-stake','previous-stake-amount','stake-amount','stake-open','bet-quick','bet-open','bet-less','bet-more','auto','auto-label','gamble','gamble-menu','collect','free-spins','bet-options','bet-note']){
   const el=h.context.$(id);el.setAttribute=()=>{};el.children=[];
  }
  h.context.document.body={dataset:{}};h.context.betIndex=0;h.context.renderer.auto=false;
  h.context.roundBlock={gameId:'multihot100_native'};
  vm.runInContext(extractFunction(source,'update'),h.context);h.context.update();
  assert.equal(h.context.$('spin').disabled,true);assert.equal(h.context.$('spin-label').textContent,'WAIT');
  assert.equal(h.context.$('auto').disabled,true);assert.match(h.context.$('bet-note').textContent,/existing round/);
 }finally{h.close();}
});
test('the Habesha-only copy retains the current wallet ownership and lifecycle implementation byte for byte',async()=>{
 const root=new URL('../native72-20261119/changes/dedicated-resume/shared/',import.meta.url);
 for(const name of ['wallet.mjs','lifecycle.mjs'])assert.equal(await readFile(new URL(name,import.meta.url),'utf8'),await readFile(new URL(name,root),'utf8'));
});
