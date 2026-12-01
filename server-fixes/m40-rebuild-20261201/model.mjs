import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {SYMBOLS,COEFFICIENTS,LINE_PATHS} from './reference.mjs';

export const GAME_ID='ssg72_multi_hot_40_v1';
export class M40Error extends Error {
  constructor(code,status=503){super(code);this.code=code;this.status=status;}
}
export const fail=(code,status=503)=>{throw new M40Error(code,status);};
export const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const sha=value=>createHash('sha256').update(value).digest('hex');
export const cents=value=>{if(typeof value!=='string'||!/^(0|[1-9]\d{0,9})\.\d{2}$/.test(value))fail('INVALID_AMOUNT',400);return BigInt(value.replace('.',''));};
export const cash=value=>{value=BigInt(value);const sign=value<0n?'-':'';if(value<0n)value=-value;return sign+String(value/100n)+'.'+String(value%100n).padStart(2,'0');};
const gcd=(a,b)=>b?gcd(b,a%b):a;
const fraction=(n,d)=>{const g=gcd(n,d);return {numerator:String(n/g),denominator:String(d/g)};};
const counts=[4,3,3,3,3,3,3,2],base=SYMBOLS.flatMap((s,i)=>Array(counts[i]).fill(s));
const strips=[5,7,11,13,17].map((stride,reel)=>base.map((_,stop)=>base[(stop*stride+reel*5)%24]));
const wheelWeights=[6,5,4,2,1];
const bets=['0.40','0.80','1.20','1.60','2.00','4.00','6.00','8.00','10.00','12.00','16.00','20.00','30.00','40.00','50.00','60.00','80.00','100.00'];

// Independent uniform stops on each strip give marginal P(symbol)=count/24
// on every row. Sum exact3, exact4 and5 matches for one line. Expectation is
// linear across40 lines; no independence between paylines is assumed.
export function auditM40Law(){
  const denominator=24n**5n;
  let lineNumerator=0n;
  for(let i=0;i<SYMBOLS.length;i++){
    const n=BigInt(counts[i]),not=24n-n,pay=COEFFICIENTS[i];
    lineNumerator+=n**3n*not*24n*BigInt(pay[0])+n**4n*not*BigInt(pay[1])+n**5n*BigInt(pay[2]);
  }
  const weight=BigInt(wheelWeights.reduce((a,b)=>a+b,0));
  const weighted=BigInt(wheelWeights.reduce((a,b,i)=>a+b*(i+1),0));
  const rtp=fraction(lineNumerator*weighted,denominator*weight);
  if(BigInt(rtp.numerator)*100n<96n*BigInt(rtp.denominator)||BigInt(rtp.numerator)*100n>98n*BigInt(rtp.denominator))fail('M40_OPERATOR_RETURN_OUT_OF_RANGE');
  return freeze({schema:'superwin/m40-exact-operator-law-audit/v1',
    stopCombinations:String(24n**5n),symbolCounts:Object.fromEntries(SYMBOLS.map((s,i)=>[s,counts[i]])),
    expectedLineCoefficient:fraction(lineNumerator,denominator),
    expectedWheelMultiplier:fraction(weighted,weight),theoreticalReturn:rtp,
    theoreticalReturnPercent:100*Number(rtp.numerator)/Number(rtp.denominator),
    maximumWinTimesStake:2500,capRequired:false,
    rejectedCandidateWheelWeights:[3,3,4,5,6],rejectedCandidateReturn:fraction(lineNumerator*71n,denominator*21n),
    method:'Exact marginal enumeration with linearity over40 verified lines; uniform independent24-stop reels and independent weighted wheel.',
    providerPrivateRngVerified:false,observedProbabilityEvidence:false});
}
export const LAW_AUDIT=auditM40Law();
const definition=freeze({schema:'superwin/m40-independent-operator-law/v1',id:GAME_ID,
  name:'Multi Hot 40',currency:'ETB',reels:5,rows:4,paylines:40,
  mathVersion:'m40-own-9674275995-v1',engineVersion:'ssg72-m40-strip24-20261201-v1',
  symbols:[...SYMBOLS],strips,linePaths:LINE_PATHS.map(p=>[...p]),
  paytable:Object.fromEntries(SYMBOLS.map((s,i)=>[s,{3:COEFFICIENTS[i][0],4:COEFFICIENTS[i][1],5:COEFFICIENTS[i][2]}])),
  wheel:{values:[1,2,3,4,5],weights:wheelWeights},betLevels:bets,maxWinMultiplier:2500,
  rules:{lineDirection:'left_to_right',minimumMatch:3,betAllocation:'total_bet_divided_by_lines',wildSymbols:[],scatter:null,
    gamble:{maxAttempts:5,maxStake:'500.00',expiresMs:600000,probability:'1/2',policy:'Independent operator equal-color law; settled-credit PR25 ledger semantics'}},
  features:{freeSpins:{trigger:3,spins:0,retrigger:false,winMultiplier:1},gambleRounds:5,gambleMaxStake:'500.00'},
  operatorLaw:{owner:'Superwin',kind:'independent_operator_probability_model',uniformStopCount:24,
    stopOffset:'row - floor(rows/2)',entropy:'Node cryptographic randomBytes; bounded masked rejection sampling',
    theoreticalReturn:LAW_AUDIT.theoreticalReturn,providerPrivateRngVerified:false,providerRtpReproduced:false,
    stakePolicy:'Explicit operator adoption of the observed numeric demo ladder as ETB; no currency conversion or provider-probability claim',
    settlement:'Stake and complete win settle atomically in the existing shared ledger; TAKE is presentation only'}});
export const MODEL=freeze({...definition,mathSha256:sha(JSON.stringify(definition)),enabled:false});
export const IDENTITY=freeze(Object.fromEntries(['mathVersion','engineVersion','mathSha256'].map(k=>[k,MODEL[k]])));

export function createSecureIndex({fixtureEntropy}={}){
  // fixtureEntropy is an explicit server-side test seam, never request data.
  const entropy=fixtureEntropy??randomBytes;
  return bound=>{
    if(!Number.isSafeInteger(bound)||bound<1||bound>0x100000000)fail('M40_ENTROPY_BOUND_INVALID');
    if(bound===1)return 0;
    const bits=(bound-1).toString(2).length,bytes=Math.ceil(bits/8),mask=(1<<(bits%8||8))-1;
    for(let attempt=0;attempt<128;attempt++){
      const data=entropy(bytes);if(!(data instanceof Uint8Array)||data.length!==bytes)fail('M40_ENTROPY_BYTES_INVALID');
      let value=data[0]&mask;for(let i=1;i<bytes;i++)value=value*256+data[i];
      if(value<bound)return value;
    }
    fail('M40_ENTROPY_REJECTION_LIMIT');
  };
}
export function gridFromStops(stops){
  if(!Array.isArray(stops)||stops.length!==5||stops.some(s=>!Number.isInteger(s)||s<0||s>=24))fail('M40_INVALID_STOPS');
  return Array.from({length:4},(_,row)=>strips.map((strip,reel)=>strip[(stops[reel]+row-2+24)%24]));
}
export function evaluateM40(grid,bet,wheel){
  const stake=cents(bet);if(!bets.includes(bet)||stake%40n!==0n)fail('GAME_BET_OR_TOKEN_INVALID',400);
  if(![1,2,3,4,5].includes(wheel)||!Array.isArray(grid)||grid.length!==4||grid.some(row=>!Array.isArray(row)||row.length!==5||row.some(s=>!SYMBOLS.includes(s))))fail('M40_INVALID_OUTCOME');
  const winLines=[];let total=0n;
  LINE_PATHS.forEach((rows,index)=>{
    const symbol=grid[rows[0]][0];let count=1;
    while(count<5&&grid[rows[count]][count]===symbol)count++;
    if(count<3)return;
    const base=stake/40n*BigInt(MODEL.paytable[symbol][count]),win=base*BigInt(wheel);total+=win;
    winLines.push({line:index+1,rows:[...rows],symbol,count,positions:rows.slice(0,count).map((r,c)=>[r,c]),wilds:0,baseWin:cash(base),win:cash(win)});
  });
  if(total>stake*2500n)fail('M40_MAXIMUM_LIABILITY_MISMATCH');
  return {winMinor:total,winLines};
}
export function roundFromStops({bet,roundId,stops,wheel}){
  const grid=gridFromStops(stops),evaluated=evaluateM40(grid,bet,wheel),win=cash(evaluated.winMinor);
  return {kind:'SPIN',gameId:GAME_ID,roundId,currency:'ETB',bet,...IDENTITY,
    isFree:false,stops:[...stops],grid,initialGrid:structuredClone(grid),wheelMultiplier:wheel,
    stages:[{grid:structuredClone(grid),win,lineWin:win,scatterWin:'0.00',jackpotWin:'0.00',winLines:structuredClone(evaluated.winLines)}],
    winLines:evaluated.winLines,finalWin:win,bonusSpinsAwarded:0,freeSpinsRemaining:0,maxWinCapped:false,
    providerPrivateRngVerified:false,modelKind:'independent_operator_probability_model'};
}
export function createM40Sampler(){
  const index=createSecureIndex();
  return ({bet,roundId=randomUUID()})=>{
    const stops=Array.from({length:5},()=>index(24)),selection=index(18);let offset=0,wheel;
    for(let i=0;i<wheelWeights.length;i++){offset+=wheelWeights[i];if(selection<offset){wheel=i+1;break;}}
    return roundFromStops({bet,roundId,stops,wheel});
  };
}
