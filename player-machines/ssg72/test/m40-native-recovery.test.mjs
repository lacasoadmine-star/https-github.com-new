import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {MODEL,roundFromStops,cash,cents} from '../../../server-fixes/m40-rebuild-20261201/model.mjs';
import {verifyM40Model,verifyM40Receipt} from '../multi-hot-40/receipt.mjs';
import {validateGamble} from '../../public/contract.mjs';
import {ApiError,definitelyRejected} from '../../public/wallet.mjs';
import {createM40Envelope} from '../multi-hot-40/native-envelope.mjs';
const session='a'.repeat(64),stops=MODEL.strips.map(strip=>(strip.indexOf('seven')+2)%24);
function parent(bet='0.40'){const result=roundFromStops({bet,roundId:randomUUID(),stops,wheel:1});const wallet={currency:'ETB',balanceBefore:'1000.00',chargedStake:bet,finalWin:result.finalWin,balanceAfter:cash(100000n-cents(bet)+cents(result.finalWin))};return Object.assign(result,wallet,{walletReceipt:wallet,walletSettled:true,requestKey:randomUUID()});}
function action(round){return {gameId:MODEL.id,currency:'ETB',roundId:round.roundId,roundToken:randomUUID(),choice:'RED',cardColor:'RED',won:true,attempt:1,maxAttempts:5,stake:round.finalWin,payout:cash(cents(round.finalWin)*2n),balanceAfter:'1014.00',mathVersion:MODEL.mathVersion,engineVersion:MODEL.engineVersion,mathSha256:MODEL.mathSha256};}
async function fixture({oldParent=parent(),latest=oldParent,pending=false,last=null,error=null,acceptedSpin=null,failStateAfterSpin=false,historyItems=[]}={}){
 let bridge,readHistory,journal=pending?{roundId:oldParent.roundId,choice:'RED',expectedAttempt:1,expectedStake:oldParent.finalWin}:null,cleared=0,roundReads=0,spins=0,bet=latest.bet,phase='READY',stateReads=0,stateFailed=false;
 const displays=[],accepted=action(oldParent),remote={balance:'321.00',round:{result:latest,lastGamble:last,gamble:{available:true,expectedAttempt:1,expectedStake:latest.finalWin}}};
 const api={actionKey:'fixture-action',pending:key=>key===api.actionKey?journal:null,session:async()=>({authenticated:true,currency:'ETB',sessionId:session,balance:'321.00'}),
  state:async()=>{stateReads++;if(failStateAfterSpin&&spins&&!stateFailed){stateFailed=true;throw Error('state GET interrupted after confirmed SPIN');}return remote;},round:async id=>{roundReads++;assert.equal(id,oldParent.roundId);return oldParent;},
  gamble:async(round,choice,expected)=>{assert.equal(round.roundId,oldParent.roundId);journal??={roundId:round.roundId,choice,...expected};if(error)throw error;return accepted;},
  history:async()=>({items:historyItems}),completeAction:()=>{journal=null;cleared++;}};
 const host={connect:async()=>{},snapshot:()=>({phase,bet}),selectBet:value=>{bet=value;return true;},finishPresentation:()=>{phase='READY';return true;},spin:()=>{spins++;if(!acceptedSpin)throw Error('Unexpected new financial round');phase='PRESENTING';return acceptedSpin;},close:()=>{}};
 const element=()=>({hidden:true,replaceChildren(){},append(){},addEventListener(){}}),elements=new Map();
 const slot={autoPlay:{stop(){}},buttons:{spinUp(){},loadButtons(){}},box:{spinning:false,beforeLoadBoxes(){slot.box.spinning=true;}},info:{totalBet:0.4},double:{redBlack:{color:'RED'}},gameMultiplier:{wheels:[],info:{}},dataLoad:(envelope,option)=>displays.push({envelope,option})};
 const context=vm.createContext({model:MODEL,M40WalletAdapter:class{constructor(){return api;}},createPr25MachineHost:()=>host,
  verifyM40Model,verifyM40Receipt,validateGamble,definitelyRejected,createM40Envelope,mountM40NativeMenu:options=>{readHistory=options.readHistory;},slot,PostEventAllow:true,mobileSound(){},leaveGame(){},
  document:{visibilityState:'visible',hasFocus:()=>true,getElementById:id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);},createElement:element,addEventListener(){}},
  window:{addEventListener(){},m40ResolveNative:value=>{bridge=value;}}});
 const source=(await readFile(new URL('../multi-hot-40/native-entry.mjs',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
 vm.runInContext(source,context);await bridge.load();
 return {bridge,displays,oldParent,latest,accepted,readHistory:()=>readHistory(),recover:()=>vm.runInContext('recover()',context),get journal(){return journal;},get cleared(){return cleared;},get roundReads(){return roundReads;},get spins(){return spins;},get stateReads(){return stateReads;},get hostBet(){return bet;}};
}
test('native history validates direct canonical API receipts and stored rows without mixing games',async()=>{
 const first=parent(),second=parent('0.80'),f=await fixture({historyItems:[first,{result_json:second,created_at:'2026-12-01T00:00:00Z'},{gameId:'unrelated-game'}]});
 const rows=await f.readHistory();assert.equal(rows.length,2);assert.equal(rows[0].result_json.roundId,first.roundId);assert.equal(rows[1].result_json.roundId,second.roundId);assert.equal(rows[1].created_at,'2026-12-01T00:00:00Z');assert.equal(f.spins,0);
 const bad=await fixture({historyItems:[{...first,finalWin:'999999.00'}]});await assert.rejects(bad.readHistory());
});
test('pending older-parent X2 is recovered from canonical history while the newer round stays displayed',async()=>{
 const old=parent('0.40'),latest=parent('0.80'),f=await fixture({oldParent:old,latest,pending:true});
 assert.equal(await f.bridge.postEvent('','Double'),true);assert.equal(f.roundReads,1);assert.equal(f.journal,null);assert.equal(f.cleared,1);assert.equal(f.spins,0);
 const shown=f.displays.at(-1).envelope;assert.equal(shown.Board.GameInfo.DealNumber,latest.roundId);assert.equal(shown.Board.MachineInfo[0].Balance,321);assert.equal(shown.Board.MachineInfo[0].BetPerLine,2);assert.equal(f.hostBet,'0.80');
});
test('definitive X2 rejection clears only the rejected action and TAKE never creates financial requests',async()=>{
 const f=await fixture({error:new ApiError('expired',409,'GAMBLE_EXPIRED')});
 assert.equal(await f.bridge.postEvent('','Double'),false);assert.equal(f.journal,null);assert.equal(f.cleared,1);
 assert.equal(await f.bridge.postEvent('','Finish'),true);assert.equal(f.spins,0);
});
test('an uncertain X2 transport failure retains its saved action',async()=>{
 const f=await fixture({error:Error('response interrupted')});assert.equal(await f.bridge.postEvent('','Double'),false);assert.ok(f.journal);assert.equal(f.cleared,0);assert.equal(f.spins,0);
});
test('reload displays fresh canonical balance instead of the historical gamble balanceAfter',async()=>{
 const round=parent(),last=action(round),f=await fixture({oldParent:round,latest:round,last});
 const shown=f.displays[0].envelope.Board.MachineInfo[0];assert.equal(shown.Balance,321);assert.notEqual(shown.Balance,Number(last.balanceAfter));assert.equal(f.spins,0);
});
test('a state GET failure after confirmed SPIN recovers its exact presentation by reads only',async()=>{
 const accepted=parent('0.40'),latest=parent('0.80'),f=await fixture({latest,acceptedSpin:accepted,failStateAfterSpin:true});
 assert.equal(await f.bridge.postEvent('','Start'),false);assert.equal(f.spins,1);assert.equal(f.journal,null);
 assert.equal(f.stateReads,2);assert.equal(await f.recover(),true);
 assert.equal(f.spins,1,'Recovery must never submit a second financial round');assert.equal(f.stateReads,3);
 const shown=f.displays.at(-1);assert.equal(shown.option,'Start');assert.equal(shown.envelope.Board.GameInfo.DealNumber,accepted.roundId);
 assert.equal(shown.envelope.Board.MachineInfo[0].BetPerLine,1);assert.equal(f.hostBet,'0.40');
 assert.equal(shown.envelope.Board.MachineInfo[0].TotalWin,Number(cents(accepted.finalWin)));
 assert.equal(shown.envelope.Board.MachineInfo[0].Balance,321,'Use fresh canonical account balance');
});
