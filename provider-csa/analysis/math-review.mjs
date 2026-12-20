// Deterministic operator analysis. No RNG, network, database or wallet imports.
// These numbers describe a hypothetical binary payoff, not a provider setting.
const integer=(value,name,min=0,max=Number.MAX_SAFE_INTEGER)=>{
 if(!Number.isSafeInteger(value)||value<min||value>max)throw Error('INVALID_'+name);
 return value;
};
const gcd=(a,b)=>b===0n?a:gcd(b,a%b);
export function fraction(n,d=1n){
 n=BigInt(n);d=BigInt(d);if(d===0n)throw Error('ZERO_DENOMINATOR');
 if(d<0n){n=-n;d=-d;}const g=gcd(n<0n?-n:n,d);
 return{numerator:(n/g).toString(),denominator:(d/g).toString()};
}
const percent=(n,d)=>d===0n?null:fraction(n*100n,d);
export function binaryPayoffReview(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['winProbabilityBps','grossMultiplier','betMinor','rounds'].includes(k)))throw Error('INVALID_MODEL_FIELDS');
 const{winProbabilityBps=400,grossMultiplier=24,betMinor=100,rounds=100}=options;
 integer(winProbabilityBps,'PROBABILITY',0,10000);integer(grossMultiplier,'MULTIPLIER',1,1000000);
 integer(betMinor,'BET',1);integer(rounds,'ROUNDS',1,100000);
 const p=BigInt(winProbabilityBps),m=BigInt(grossMultiplier),n=BigInt(rounds),stake=BigInt(betMinor),d=10000n;
 const totalStake=n*stake,totalReturnNumerator=totalStake*p*m;
 return{hypothetical:true,providerConfigurationVerified:false,outcomeGeneration:false,walletWrites:false,currency:'ETB',minorUnits:2,
  assumptions:{independentRounds:true,oneFixedStake:true,zeroPayoutOnLoss:true,grossMultiplierIncludesStake:true,noBonusesOrJackpots:true},
  input:{winProbabilityBps,grossMultiplier,betMinor,rounds},
  winProbability: fraction(p,d),lossProbability:fraction(d-p,d),
  theoreticalRtpPercent:percent(p*m,d),theoreticalHouseEdgePercent:percent(d-p*m,d),
  grossPayoutPerWinMinor:(stake*m).toString(),netProfitPerWinMinor:(stake*(m-1n)).toString(),
  totalStakeMinor:totalStake.toString(),expectedWins:fraction(n*p,d),
  expectedGrossPayoutMinor:fraction(totalReturnNumerator,d),expectedPlayerNetMinor:fraction(totalReturnNumerator-totalStake*d,d),
  expectedHouseGrossGamingRevenueMinor:fraction(totalStake*d-totalReturnNumerator,d),
  // Variance of gross return in stake multiples: m² p(1-p).
  returnVarianceInStakeMultiples:fraction(m*m*p*(d-p),d*d),
  finiteSample:finiteSampleReview(rounds,winProbabilityBps,grossMultiplier),
  guaranteesExactWinCount:false,predictsNextOutcome:false};
}
function finiteSampleReview(n,bps,m){
 const p=bps/10000,q=1-p;
 if(p===0||p===1){const k=p===1?n:0;return{approximate:true,noWinsProbability:p===0?1:0,houseLossProbability:m*k>n?1:0,breakEvenProbability:m*k===n?1:0};}
 // Normalize binomial weights outward from the mode. This avoids underflow
 // at the starting tail and generates no individual or synthetic game result.
 const mode=Math.floor((n+1)*p),weights=new Float64Array(n+1);weights[mode]=1;
 for(let k=mode;k>0;k--)weights[k-1]=weights[k]*(k/(n-k+1))*(q/p);
 for(let k=mode;k<n;k++)weights[k+1]=weights[k]*((n-k)/(k+1))*(p/q);
 let sum=0,loss=0,tie=0;for(let k=0;k<=n;k++){const w=weights[k];sum+=w;if(m*k>n)loss+=w;if(m*k===n)tie+=w;}
 return{approximate:true,noWinsProbability:weights[0]/sum,houseLossProbability:loss/sum,breakEvenProbability:tie/sum};
}

const identity=value=>typeof value==='string'&&/^[A-Za-z0-9_.@-]{1,64}$/.test(value);
const roundIdentity=value=>typeof value==='string'&&value.length>0&&value.length<=256&&!/[\u0000-\u001f\u007f]/.test(value);
function completeTimestamp(value){
 if(typeof value!=='string')return false;
 const utc=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)?value.replace(' ','T')+'Z':value;
 return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(utc)&&Number.isFinite(Date.parse(utc));
}
function totals(){return{paidRounds:0,profitWins:0,breakEvens:0,losses:0,payoutHits:0,zeroStakeRounds:0,stake:0n,paidPayout:0n,zeroStakePayout:0n};}
function add(t,round){
 const stake=BigInt(round.bet),payout=BigInt(round.win);
 if(stake===0n){t.zeroStakeRounds++;t.zeroStakePayout+=payout;return;}
 t.paidRounds++;t.stake+=stake;t.paidPayout+=payout;
 if(payout>0n)t.payoutHits++;
 if(payout>stake)t.profitWins++;else if(payout===stake)t.breakEvens++;else t.losses++;
}
function result(t){
 const n=BigInt(t.paidRounds),allPayout=t.paidPayout+t.zeroStakePayout;
 return{paidRounds:t.paidRounds,profitWins:t.profitWins,breakEvens:t.breakEvens,losses:t.losses,payoutHits:t.payoutHits,
  profitWinPercent:n?percent(BigInt(t.profitWins),n):null,breakEvenPercent:n?percent(BigInt(t.breakEvens),n):null,
  lossPercent:n?percent(BigInt(t.losses),n):null,payoutHitPercent:n?percent(BigInt(t.payoutHits),n):null,
  totalStakeMinor:t.stake.toString(),paidRoundPayoutMinor:t.paidPayout.toString(),
  zeroStakeRounds:t.zeroStakeRounds,zeroStakePayoutMinor:t.zeroStakePayout.toString(),
  paidRoundRtpPercent:t.stake?percent(t.paidPayout,t.stake):null,
  allPayoutsOverPaidStakePercent:t.stake?percent(allPayout,t.stake):null,
  grossGamingRevenueMinor:(t.stake-allPayout).toString()};
}
export function analyzeOfficialRoundExports(exports){
 if(!Array.isArray(exports)||exports.length>10000)throw Error('ROUND_EXPORT_ARRAY_REQUIRED');
 const unique=new Map(),groups=new Map(),games=new Map(),all=totals();let duplicateRows=0,openRounds=0,rolledBackRounds=0;
 for(const page of exports){
  if(!page||!identity(page.player_id)||!Array.isArray(page.rounds))throw Error('PROVIDER_ROUND_EXPORT_REQUIRED');
  for(const row of page.rounds){
   if(!row||!roundIdentity(row.round_id)||!identity(row.game_id)||row.currency!=='ETB'||typeof row.rolled_back!=='boolean')throw Error('INVALID_PROVIDER_ROUND');
   integer(row.bet,'ROUND_BET');integer(row.win,'ROUND_WIN');
   if(row.net!==undefined&&(!Number.isSafeInteger(row.net)||BigInt(row.net)!==BigInt(row.win)-BigInt(row.bet)))throw Error('ROUND_NET_MISMATCH');
   if(row.ended_at!==null&&row.ended_at!==undefined&&!completeTimestamp(row.ended_at))throw Error('INVALID_ROUND_END');
   const key=JSON.stringify([page.player_id,row.game_id,row.round_id,row.currency]);
   if(row.confirmed!==undefined&&typeof row.confirmed!=='boolean')throw Error('INVALID_CONFIRMATION');
   const pending=row.confirmed===false||row.disputed===true||row.payout_settled===false||
    ['PENDING','OPEN','DISPUTED','CANCELLED','VOID'].includes(String(row.status||row.state||'').toUpperCase());
   const normalized={pending,game_id:row.game_id,bet:row.bet,win:row.win,rolled_back:row.rolled_back,ended_at:row.ended_at||null};
   const previous=unique.get(key);
   if(previous){if(JSON.stringify(previous)!==JSON.stringify(normalized))throw Error('CONFLICTING_ROUND_SNAPSHOT');duplicateRows++;continue;}
   if(unique.size>=100000)throw Error('ROUND_DATASET_TOO_LARGE');unique.set(key,normalized);
  }
 }
 for(const round of unique.values()){
  if(round.rolled_back){rolledBackRounds++;continue;}
  if(round.pending||!round.ended_at){openRounds++;continue;}
  if(!games.has(round.game_id))games.set(round.game_id,totals());
  add(games.get(round.game_id),round);
  add(all,round);const key=JSON.stringify([round.game_id,round.bet]);
  if(!groups.has(key))groups.set(key,{gameId:round.game_id,stakeMinor:round.bet,totals:totals()});
  add(groups.get(key).totals,round);
 }
 return{readOnly:true,outcomeGeneration:false,walletWrites:false,currency:'ETB',minorUnits:2,
  sourceSchema:'CSA-v1-round-history-export',inputAuthenticityAttested:false,sampleCompletenessVerified:false,indicatesNextOutcome:false,
  excluded:{duplicateRows,openRounds,rolledBackRounds},
  observed:result(all),
  byGame:[...games].sort(([a],[b])=>a.localeCompare(b)).map(([gameId,t])=>({gameId,...result(t)})),
  byGameAndStake:[...groups.values()].sort((a,b)=>a.gameId.localeCompare(b.gameId)||a.stakeMinor-b.stakeMinor).map(g=>({gameId:g.gameId,stakeMinor:g.stakeMinor,...result(g.totals)})),
  interpretation:'Historical observations only. Not a configured RTP, target hit rate, forecast, fraud finding or automatic action.'};
}
