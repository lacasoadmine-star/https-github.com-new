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
function parent(){const result=roundFromStops({bet:'0.40',roundId:randomUUID(),stops,wheel:1});const wallet={currency:'ETB',balanceBefore:'1000.00',chargedStake:'0.40',finalWin:result.finalWin,balanceAfter:cash(100000n-40n+cents(result.finalWin))};return Object.assign(result,wallet,{walletReceipt:wallet,walletSettled:true,requestKey:randomUUID()});}
function action(round){return {gameId:MODEL.id,currency:'ETB',roundId:round.roundId,roundToken:randomUUID(),choice:'RED',cardColor:'RED',won:true,attempt:1,maxAttempts:5,stake:round.finalWin,payout:cash(cents(round.finalWin)*2n),balanceAfter:'1014.00',mathVersion:MODEL.mathVersion,engineVersion:MODEL.engineVersion,mathSha256:MODEL.mathSha256};}
async function fixture({oldParent=parent(),latest=oldParent,pending=false,last=null,error=null}={}){
 let bridge,journal=pending?{roundId:oldParent.roundId,choice:'RED',expectedAttempt:1,expectedStake:oldParent.finalWin}:null,cleared=0,roundReads=0,spins=0,bet=latest.bet;
 const displays=[],accepted=action(oldParent),remote={balance:'321.00',round:{result:latest,lastGamble:last,gamble:{available:true,expectedAttempt:1,expectedStake:latest.finalWin}}};
 const api={actionKey:'fixture-action',pending:key=>key===api.actionKey?journal:null,session:async()=>({authenticated:true,currency:'ETB',sessionId:session,balance:'321.00'}),
  state:async()=>remote,round:async id=>{roundReads++;assert.equal(id,oldParent.roundId);return oldParent;},
  gamble:async(round,choice,expected)=>{assert.equal(round.roundId,oldParent.roundId);journal??={roundId:round.roundId,choice,...expected};if(error)throw error;return accepted;},
  completeAction:()=>{journal=null;cleared++;}};
 const host={connect:async()=>{},snapshot:()=>({phase:'READY',bet}),selectBet:value=>{bet=value;return true;},finishPresentation:()=>true,spin:()=>{spins++;throw Error('Unexpected new financial round');},close:()=>{}};
 const element=()=>({hidden:true,replaceChildren(){},append(){},addEventListener(){}}),elements=new Map();
 const slot={autoPlay:{stop(){}},buttons:{spinUp(){},loadButtons(){}},box:{spinning:false,beforeLoadBoxes(){}},info:{totalBet:0.4},double:{redBlack:{color:'RED'}},gameMultiplier:{wheels:[],info:{}},dataLoad:(envelope,option)=>displays.push({envelope,option})};
 const context=vm.createContext({model:MODEL,M40WalletAdapter:class{constructor(){return api;}},createPr25MachineHost:()=>host,
  verifyM40Model,verifyM40Receipt,validateGamble,definitelyRejected,createM40Envelope,mountM40NativeMenu:()=>{},slot,PostEventAllow:true,mobileSound(){},leaveGame(){},
  document:{visibilityState:'visible',hasFocus:()=>true,getElementById:id=>{if(!elements.has(id))elements.set(id,element());return elements.get(id);},createElement:element,addEventListener(){}},
  window:{addEventListener(){},m40ResolveNative:value=>{bridge=value;}}});
 const source=(await readFile(new URL('../multi-hot-40/native-entry.mjs',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'');
 vm.runInContext(source,context);await bridge.load();
 return {bridge,displays,oldParent,latest,accepted,get journal(){return journal;},get cleared(){return cleared;},get roundReads(){return roundReads;},get spins(){return spins;}};
}
test('pending older-parent X2 is recovered from canonical history while the newer round stays displayed',async()=>{
 const old=parent(),latest=parent(),f=await fixture({oldParent:old,latest,pending:true});
 assert.equal(await f.bridge.postEvent('','Double'),true);assert.equal(f.roundReads,1);assert.equal(f.journal,null);assert.equal(f.cleared,1);assert.equal(f.spins,0);
 const shown=f.displays.at(-1).envelope;assert.equal(shown.Board.GameInfo.DealNumber,latest.roundId);assert.equal(shown.Board.MachineInfo[0].Balance,321);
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
