import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createM40Envelope} from '../ssg72/multi-hot-40/native-envelope.mjs';
import {decodeM40ReferenceGrid,createM40ReferenceQuote} from '../ssg72/multi-hot-40/public-quote.mjs';
import {M40_LINE_PATHS} from '../ssg72/multi-hot-40/line-paths.mjs';

const fixtures=JSON.parse(await readFile(new URL('../ssg72/multi-hot-40/demo-receipts.json',import.meta.url))).receipts;
const cash=(minor,places=2)=>{const n=BigInt(minor);return `${n/100n}.${String(n%100n).padStart(2,'0')}${'0'.repeat(places-2)}`;};
function canonical(raw=fixtures[2],wheel=raw.Multiplier){
 const grid=decodeM40ReferenceGrid(raw.Baraban),betMinor=BigInt(raw.BetPerLine*40),quoted=createM40ReferenceQuote(M40_LINE_PATHS)({grid,betMinor,wheel});
 return {gameId:'ssg72_multi_hot_40_v1',roundId:'12345678-1234-1234-1234-123456789abc',bet:cash(betMinor),grid:structuredClone(grid),wheelMultiplier:wheel,finalWin:cash(quoted.exactWinMinor),balanceAfter:'100.70',maxWinCapped:false,
  winLines:quoted.lines.map(line=>({line:line.lineId,rows:[...line.path],positions:line.path.slice(0,line.count).map((row,column)=>[row,column]),symbol:line.symbol,count:line.count,baseWin:cash(BigInt(line.payoutNumeratorMinor)/40n/BigInt(wheel),4),win:cash(BigInt(line.payoutNumeratorMinor)/40n,4)}))};
}
test('M40 native initial state uses only supplied account values and actual .01 chip scale',()=>{
 const state=createM40Envelope({balance:'123.45',bet:'10.00'}),board=state.Board.MachineInfo[0];
 assert.equal(state.MessageType,'player.event');assert.equal(state.GameState,1);assert.equal(state.PlayerEvent.EventType.Code,'start.game');
 assert.equal(board.ChipCoef,.01);assert.equal(board.LinePlay,40);assert.equal(board.BetPerLine,25);assert.equal(board.LinePlay*board.BetPerLine*board.ChipCoef,10);
 assert.equal(board.Balance,123.45);assert.equal(board.UserWin,0);assert.deepEqual(board.Baraban,Array(20).fill(0));assert.equal(board.FreeSpinsCount,0);assert.equal(state.PlayerEvent.EventSourcePlayerId,'');
 assert.deepEqual(state.PlayerEvent.Options.map(o=>o.OptionKey),['Start']);
});
test('M40 native mapper round-trips the observed winning board, line indexes and base payouts',()=>{
 const receipt=canonical(),before=structuredClone(receipt),state=createM40Envelope({receipt,option:'Start',pendingWin:true,canGamble:true}),board=state.Board.MachineInfo[0];
 assert.deepEqual(board.Baraban,fixtures[2].Baraban);assert.deepEqual(board.WinLinesStrips,fixtures[2].WinLinesStrips);
 assert.equal(board.UserWin,150);assert.equal(board.TotalWin,150);assert.equal(board.TotalWin*board.ChipCoef,1.5);assert.equal(board.BetPerLine,2);assert.equal(board.Balance,100.7);
 assert.deepEqual(state.PlayerEvent.Options.map(o=>o.OptionKey),['Finish','Double','FinishAndStart']);assert.deepEqual(receipt,before);
});
test('M40 native line Win excludes wheel while total includes it once',()=>{
 const receipt=canonical(fixtures[2],5),board=createM40Envelope({receipt,option:'Start'}).Board.MachineInfo[0];
 assert.equal(board.TotalWin,750);assert.equal(board.Multiplier,5);assert.deepEqual(board.WinLinesStrips,fixtures[2].WinLinesStrips);assert.equal(board.WinLinesStrips.reduce((sum,line)=>sum+line.Win,0)*board.Multiplier,board.TotalWin);
});
test('M40 native Double renders only accepted payout and Finish never adds another win',()=>{
 const receipt=canonical(),gamble={roundId:receipt.roundId,choice:'RED',cardColor:'RED',won:true,attempt:1,maxAttempts:5,stake:'1.5000',payout:'3.00',balanceAfter:'102.20'},before=structuredClone(gamble);
 const board=createM40Envelope({receipt,gamble,option:'Double',pendingWin:true,canGamble:true}).Board.MachineInfo[0];
 assert.equal(board.UserWin,300);assert.equal(board.UserWin*board.ChipCoef,3);assert.equal(board.Balance,102.2);assert.equal(board.DoubleGameStage,2);assert.equal(board.WasDoubleSuccessful,true);
 const finish=createM40Envelope({receipt,gamble,option:'Finish',pendingWin:true,canGamble:true});assert.equal(finish.Board.MachineInfo[0].UserWin,0);assert.equal(finish.Board.MachineInfo[0].Balance,102.2);assert.deepEqual(finish.PlayerEvent.Options.map(o=>o.OptionKey),['Start']);assert.deepEqual(gamble,before);
});
test('M40 history presence alone never reopens Double and disabled host supplies no actions',()=>{
 const receipt=canonical(),history=createM40Envelope({receipt,canGamble:true});assert.deepEqual(history.PlayerEvent.Options.map(o=>o.OptionKey),['Start']);
 const disabled=createM40Envelope({receipt,pendingWin:true,canGamble:true,enabled:false});assert.deepEqual(disabled.PlayerEvent.Options,[]);
});
test('M40 native mapper rejects foreign identities, invalid splits and altered result arithmetic',()=>{
 const receipt=canonical();assert.throws(()=>createM40Envelope({receipt:{...receipt,gameId:'multi_hot_5_native'}}),/RECEIPT_IDENTITY/);
 assert.throws(()=>createM40Envelope({balance:'1.00',bet:'0.81'}),/BET_SPLIT/);assert.throws(()=>createM40Envelope({balance:'1.001',bet:'0.80'}),/FRACTIONAL_CENT/);
 assert.throws(()=>createM40Envelope({receipt:{...receipt,finalWin:'1.51'}}),/RECEIPT_TOTAL/);
 const changed=structuredClone(receipt);changed.winLines[0].positions.reverse();assert.throws(()=>createM40Envelope({receipt:changed}),/RECEIPT_LINE_GEOMETRY/);
 assert.throws(()=>createM40Envelope({receipt,option:'Double'}),/GAMBLE_REQUIRED/);
 assert.throws(()=>createM40Envelope({receipt,gamble:{roundId:'foreign'},option:'Double'}),/GAMBLE_IDENTITY/);
});
