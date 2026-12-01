import {M40_SYMBOLS} from './public-quote.mjs';
import {M40_LINE_PATHS} from './line-paths.mjs';

const ID='ssg72_multi_hot_40_v1';
const OPTIONS=new Set(['Load','Start','FinishAndStart','Double','Finish','update.balance']);
const fail=code=>{throw Error('M40_NATIVE_'+code);};
function minor(value,signed=false){
 if(typeof value!=='string'||!(signed?/^-?(0|[1-9]\d*)(?:\.\d{1,4})?$/:/^(0|[1-9]\d*)(?:\.\d{1,4})?$/).test(value))fail('AMOUNT');
 const negative=value[0]==='-',text=negative?value.slice(1):value,[whole,fraction='']=text.split('.');
 if(fraction.slice(2).replaceAll('0',''))fail('FRACTIONAL_CENT');
 const amount=BigInt(whole)*100n+BigInt(fraction.slice(0,2).padEnd(2,'0'));
 if(amount>BigInt(Number.MAX_SAFE_INTEGER))fail('AMOUNT_RANGE');
 return negative?-amount:amount;
}
const numericMinor=value=>{if(value>BigInt(Number.MAX_SAFE_INTEGER)||value<0n)fail('AMOUNT_RANGE');return Number(value);};
const optionValue=key=>({EndEvent:true,OptionKey:key,OptionValue:{Start:'button.start',FinishAndStart:'button.finish.and.start',Finish:'button.finish',Double:'button.double'}[key],OptionCategory:null});

function nativeReceipt(receipt,betMinor){
 if(receipt.gameId!==ID||typeof receipt.roundId!=='string'||!receipt.roundId)fail('RECEIPT_IDENTITY');
 if(minor(receipt.bet)!==betMinor||!Array.isArray(receipt.grid)||receipt.grid.length!==4||receipt.grid.some(row=>!Array.isArray(row)||row.length!==5||row.some(symbol=>!M40_SYMBOLS.includes(symbol))))fail('RECEIPT_GRID');
 if(!Number.isInteger(receipt.wheelMultiplier)||receipt.wheelMultiplier<1||receipt.wheelMultiplier>5||receipt.maxWinCapped)fail('RECEIPT_MULTIPLIER');
 if(!Array.isArray(receipt.winLines))fail('RECEIPT_LINES');
 const seen=new Set();let total=0n;
 const lines=receipt.winLines.map(line=>{
  if(!Number.isInteger(line.line)||line.line<1||line.line>40||seen.has(line.line)||!Number.isInteger(line.count)||line.count<3||line.count>5||!M40_SYMBOLS.includes(line.symbol))fail('RECEIPT_LINE');
  seen.add(line.line);
  const rows=M40_LINE_PATHS[line.line-1],positions=rows.slice(0,line.count).map((row,column)=>[row,column]);
  if(JSON.stringify(line.rows)!==JSON.stringify(rows)||JSON.stringify(line.positions)!==JSON.stringify(positions)||positions.some(([row,column])=>receipt.grid[row][column]!==line.symbol))fail('RECEIPT_LINE_GEOMETRY');
  const base=minor(line.baseWin),win=minor(line.win);
  if(win!==base*BigInt(receipt.wheelMultiplier))fail('RECEIPT_LINE_PAYOUT');
  total+=win;
  return {Win:numericMinor(base),LineNumber:line.line-1,Strip:M40_SYMBOLS.indexOf(line.symbol),StripCount:line.count,Length:0,WildFruitIndexes:null,Indexes:positions.map(([row,column])=>row*5+column),IsExpanded:false,MultiplierIndex:-1,Ways:0};
 });
 if(total!==minor(receipt.finalWin))fail('RECEIPT_TOTAL');
 // The canonical M40 paths/grid already use the provider's bottom-first row
 // order. Box.getBoxIndex flips rows when drawing; reversing here flips twice.
 return {baraban:receipt.grid.flat().map(symbol=>M40_SYMBOLS.indexOf(symbol)),lines,win:total,multiplier:receipt.wheelMultiplier};
}

/** Pure presentation translation of an already validated canonical result.
 * No random draw, request, credit, token creation or input mutation occurs.
 * pendingWin/canGamble come from the host's verified current state, never from
 * the mere presence of an old winning receipt in account history.
 */
export function createM40Envelope({receipt=null,balance,bet=receipt?.bet,roundId=receipt?.roundId,option='Load',gamble=null,canGamble=false,pendingWin=false,netProfit='0.00',stateVersion=0,eventId,enabled=true}={}){
 if(!OPTIONS.has(option)||typeof canGamble!=='boolean'||typeof pendingWin!=='boolean'||typeof enabled!=='boolean'||!Number.isSafeInteger(stateVersion)||stateVersion<0)fail('STATE');
 const betMinor=minor(bet);
 if(betMinor<=0n||betMinor%40n!==0n)fail('BET_SPLIT');
 const mapped=receipt?nativeReceipt(receipt,betMinor):{baraban:Array(20).fill(0),lines:[],win:0n,multiplier:0};
 let win=mapped.win,attempt=0;
 if(gamble){
  if(!receipt||gamble.roundId!==receipt.roundId||!['RED','BLACK'].includes(gamble.choice)||!['RED','BLACK'].includes(gamble.cardColor)||typeof gamble.won!=='boolean'||gamble.won!==(gamble.choice===gamble.cardColor)||!Number.isInteger(gamble.attempt)||gamble.attempt<1||gamble.attempt>5||gamble.maxAttempts!==5)fail('GAMBLE_IDENTITY');
  const stake=minor(gamble.stake),payout=minor(gamble.payout);
  if(stake!==mapped.win*2n**BigInt(gamble.attempt-1)||payout!==(gamble.won?stake*2n:0n))fail('GAMBLE_PAYOUT');
  win=payout;attempt=gamble.attempt;
 }
 if(option==='Double'&&!gamble)fail('GAMBLE_REQUIRED');
 if(!receipt&&(option==='Start'||option==='FinishAndStart'||option==='Double'))fail('RECEIPT_REQUIRED');
 const currentBalance=minor(balance??gamble?.balanceAfter??receipt?.balanceAfter??'0.00');
 const outstanding=pendingWin&&win>0n&&option!=='Finish';
 const doubleAllowed=enabled&&outstanding&&canGamble&&attempt<5;
 const options=enabled?(outstanding?['Finish',...(doubleAllowed?['Double']:[]),'FinishAndStart']:['Start']).map(optionValue):[];
 const correlation=eventId??roundId??'m40-initial';
 if(typeof correlation!=='string'||!correlation)fail('EVENT_ID');
 const shownWin=option==='Finish'?0n:win;
 // Neutral feature values mirror the observed ordinary public M40 LastState
 // scalar shape. The provider's demo balance and player/session IDs are not
 // part of this translation. M40 has no bonus/free-spin/risk feature enabled.
 const machine={LinePlay:40,BetPerLine:numericMinor(betMinor/40n),ChipCoef:0.01,Balance:Number(currentBalance)/100,FoundationBet:1,MaxWinMultiplier:2500,TotalNetProfit:Number(minor(netProfit,true))/100,
  FreeSpinsCount:0,FreeSpinUsed:0,FreeSpinsTotalCount:0,FreeSpinSum:0,FreeSpinStarted:false,FreeSpinFinished:false,GiftFinished:false,GiftSpinCount:0,GiftSpinPrevCount:null,GiftSpinStatus:'',GiftSpinExpirationDate:null,
  BonusWin:false,BonusWinAmount:0,BonusSum:0,BonusSet:null,BonusStripCount:0,BonusSteps:null,BonusStageScore:null,BonusPrices:null,BonusHint:null,
  UserWin:numericMinor(shownWin),TotalWin:numericMinor(shownWin),WinLinesStrips:mapped.lines,Baraban:mapped.baraban,BarabanExpanded:null,ConsecutiveWinsCount:0,WildColumns:null,FreeSpinTotalWin:0,FreeSpinConsecutiveWinsCount:0,GiftSpinTotalWin:0,GiftSpinTotalCreditWin:0,
  UserCard:null,DealerCard:null,HiddenCards:null,DoubleGameStage:attempt+1,JackpotWinAmount:0,IsDoubleGame:option==='Double',WasDoubleSuccessful:gamble?.won??false,TreeLevels:null,ConsecutiveWinsCountAfterFreeSpin:0,BarabanAfterFreeSpin:null,WildRainBaraban:null,Multiplier:mapped.multiplier,WinLinesStripsAfterFreeSpin:[],FreeSpinStageScore:null,SpecialSymbolIndex:-1,ReplacedSymbolIndex:-1,ReelsToFreeze:null,SymbolsToFreeze:null,SpecialSymbols:null,SpecialSymbolCounts:null,OpenTimes:null,TimeLeft:null,IsBonuses:null,BonusSums:null,BonusStageScores:null,SuperBonusLife:0,SuperBonusDestroyed:0,SuperBonusWin:0,SumFreeSpinWin:false,FreeSpinMultipliers:null,WildCount:0,IsRiskBet:false,RiskBetMultiplier:0,RiskBetMultipliers:null,RiskBetIndex:0,
  CoinValueBaraban:null,CoinTypeBaraban:null,WildMultiplier:0,StoredWildPerBet:null,MultiplierBaraban:null,LockedReels:null,IsMaxWinAchieved:false,FreeSpinIndex:0,CurrentFreeSpinType:0,SpiderProgress:0,SpiderWin:0,SpiderWinType:0,DiscountedBonusPrices:null,DiscountedBonusPricesPerBonus:null};
 const gameInfo={DealNumber:roundId??correlation,BoardVersion:stateVersion,PlayerKey:'',IsObserver:false,IsGameFinished:false,IsGameStarted:true,Options:[]};
 const playerBoard={...structuredClone(machine),...structuredClone(gameInfo),GameId:ID,GameNumber:stateVersion};
 return {MessageType:'player.event',GameState:1,PlayerEvent:{EventId:correlation,EventType:{Code:option==='Load'?'start.game':'local.presentation',IsSpecialEvent:false,EventCustomTime:0},EventSourcePlayerId:'',EventParameter:null,EventTime:'',Options:options,Board:playerBoard},Board:{GameInfo:gameInfo,MachineInfo:[machine]}};
}
