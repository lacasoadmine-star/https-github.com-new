import {createHash,createHmac,randomInt,randomUUID,timingSafeEqual} from 'node:crypto';
import {SQL} from './postgres.mjs';
import {LOCAL_BENCHMARK} from './dashboard-contract.mjs';
export const POLICY_VERSION='binary-4-96-24-gross-v1';
const MAX=9007199254740991n,HOLD='escrow';
export const localFail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const hash=s=>createHash('sha256').update(s).digest('hex');
export function minor(value,min=1n,max=MAX){
 if(!(typeof value==='string'&&/^[1-9]\d{0,15}$/.test(value)||Number.isSafeInteger(value)&&value>0))localFail('INVALID_AMOUNT');
 const n=BigInt(value);if(n<min||n>max)localFail('AMOUNT_OUT_OF_RANGE',422);return n;
}
function key(value){if(typeof value!=='string'||!/^[A-Za-z0-9_.:-]{8,128}$/.test(value))localFail('INVALID_IDEMPOTENCY_KEY');return value;}
function strict(input,allowed){if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!allowed.includes(k)))localFail('INVALID_FIELDS');}
function currency(input){if(input.currency!=='ETB')localFail('INVALID_CURRENCY');}
const amount=n=>n.toString();
export function computeLocalOutcome(betAmount){
 const bet=minor(betAmount,100n,MAX/24n),win=randomInt(0,100)<4;
 return {outcome:win?'WIN':'LOSS',winAmount:amount(win?bet*24n:0n)};
}
export function computeWinLoss4_96(betAmount){return computeLocalOutcome(betAmount);}
export async function executeAtomicEntry(client,{userId,actorId=userId,from,to,amountMinor,id,kind,entryType,sourceType,roundId=null,before,after}){
 const moved=await client.query(SQL.transfer,[from,to,amountMinor.toString(),id,kind,actorId]);
 const c=moved.rows[0];if(!c||c.debited!==1||c.credited!==1||c.transferred!==1||c.ledger_entries!==2)localFail('CANONICAL_TRANSFER_FAILED',503);
 const r=await client.query(`INSERT INTO sw_local.ledger_entries(idempotency_key,transaction_id,round_id,user_id,entry_type,source_type,currency,amount,balance_before,balance_after)
 VALUES($1,$1,$2,$3,$4,$5,'ETB',$6,$7,$8) RETURNING id`,[id,roundId,userId,entryType,sourceType,amountMinor.toString(),before.toString(),after.toString()]);
 return r.rows[0].id;
}
export async function readLocalMetrics(client,{from,to,userId=null}={}){
 const r=await client.query(`SELECT count(*)::text rounds,count(*) FILTER(WHERE outcome='WIN')::text wins,
 count(*) FILTER(WHERE outcome='LOSS')::text losses,coalesce(sum(bet_amount),0)::text bets,coalesce(sum(win_amount),0)::text payouts
 FROM sw_local.rounds WHERE created_at >=$1 AND created_at <=$2 AND($3::text IS NULL OR user_id=$3)`,[from,to,userId]);
 const v=r.rows[0],rounds=BigInt(v.rounds),bets=BigInt(v.bets),wins=BigInt(v.wins);
 const gaps=await client.query(`WITH numbered AS(
  SELECT outcome,row_number() OVER(ORDER BY sequence) rn FROM sw_local.rounds
  WHERE created_at >=$1 AND created_at <=$2 AND($3::text IS NULL OR user_id=$3)),
  winning AS(SELECT rn,lag(rn) OVER(ORDER BY rn) previous_win FROM numbered WHERE outcome='WIN'),
  lengths AS(SELECT rn-previous_win-1 losses FROM winning WHERE previous_win IS NOT NULL)
  SELECT coalesce(jsonb_agg(jsonb_build_object('losses',losses::text,'occurrences',occurrences::text) ORDER BY losses),'[]'::jsonb) histogram
  FROM(SELECT losses,count(*) occurrences FROM lengths GROUP BY losses) h`,[from,to,userId]);
 return {sourceType:'LOCAL_ATOMIC',mode:'ACTUAL_LOCAL_ROUNDS',settlementActive:true,policyVersion:POLICY_VERSION,
  rounds:v.rounds,wins:v.wins,losses:v.losses,totalBetsMinor:v.bets,totalPayoutsMinor:v.payouts,
  netGgrMinor:(bets-BigInt(v.payouts)).toString(),actualWinRateBps:rounds?Number(wins*10000n/rounds):null,
  actualRtpBps:bets?(BigInt(v.payouts)*10000n/bets).toString():null,
  observedLossGapsBetweenWins:gaps.rows[0].histogram,distributionScope:userId?'CURRENT_PLAYER':'AGGREGATE_TRAFFIC',
  distributionIsObservedOnly:true,guaranteedWinSchedule:false};
}
export async function readWithdrawalMetrics(client,{from,to,userId=null}={}){
 const r=await client.query(`SELECT status,count(*)::text count,sum(amount)::text amount FROM sw_local.withdrawals
 WHERE created_at >=$1 AND created_at <=$2 AND($3::text IS NULL OR user_id=$3) GROUP BY status`,[from,to,userId]);
 const legacyReady=(await client.query("SELECT to_regclass('sw_rebuild.withdrawals') IS NOT NULL ready")).rows[0].ready;
 const legacy=legacyReady?await client.query(`SELECT status,count(*)::text count,sum(amount)::text amount FROM sw_rebuild.withdrawals
  WHERE created_at >=$1 AND created_at <=$2 AND($3::text IS NULL OR user_id=$3) GROUP BY status`,[from,to,userId]):{rows:[]};
 return {sourceType:'WITHDRAWAL_ENGINE',scope:'CANONICAL_WALLET_WITH_SEPARATE_LIFECYCLE_RECORDS',byStatus:Object.fromEntries(r.rows.map(v=>[v.status,{count:v.count,amountMinor:v.amount}])),
  legacyByStatus:Object.fromEntries(legacy.rows.map(v=>[v.status,{count:v.count,amountMinor:v.amount}])),legacyStatusNamesPreserved:true};
}
export function createLocalEngine({pool,readPool=pool,env=process.env,now=Date.now,onError=()=>{}}){
 const maxBet=minor(env.LOCAL_MAX_BET_MINOR||'10000',100n,MAX/480n);
 const secret=env.WITHDRAWAL_HMAC_SECRET||env.CSA_SECRET;
 if(typeof secret!=='string'||secret.length<16)localFail('WITHDRAWAL_HMAC_CONFIGURATION_REQUIRED',503);
 async function tx(fn,readOnly=false){
  const c=await(readOnly?readPool:pool).connect();let dead=false,timer;
  try{
   const work=(async()=>{await c.query(readOnly?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');await c.query('SET LOCAL search_path=pg_catalog,sw_rebuild,public');await c.query("SET LOCAL lock_timeout='1000ms'");await c.query("SET LOCAL statement_timeout='3000ms'");const result=await fn(c);await c.query('COMMIT');return result;})();
   return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>{dead=true;c.release(true);reject(Object.assign(Error('ATOMIC_DEADLINE'),{code:'ATOMIC_DEADLINE',status:503}));},6000);})]);
  }catch(e){if(!dead)await c.query('ROLLBACK').catch(()=>{});throw e;}finally{clearTimeout(timer);if(!dead)c.release();}
 }
 async function actor(c,request,roles,locked=false){
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)localFail('LOGIN_REQUIRED',401);
  const r=await c.query(`SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
   WHERE s.token=ANY($1::text[]) AND s.expires>$2${locked?' FOR SHARE OF s,u':''}`,[[token,hash(token)],now()]);
  if(r.rowCount!==1)localFail('LOGIN_REQUIRED',401);const u=r.rows[0];
  if(u.status!=='active')localFail('ACTIVE_ACCOUNT_REQUIRED',403);if(!roles.includes(u.role))localFail('ROLE_NOT_ALLOWED',403);return u;
 }
 async function wallets(c,ids){
  const unique=[...new Set(ids)].sort();if(unique.length!==ids.length)localFail('INVALID_WALLET_TOPOLOGY',503);
  const r=await c.query('SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[unique]);
  if(r.rowCount!==unique.length)localFail('CANONICAL_WALLET_REQUIRED',503);return Object.fromEntries(r.rows.map(v=>[v.id,BigInt(v.balance)]));
 }
 async function receipt(c,u,operation,input,normalized,run){
  const k=key(input.idempotencyKey),fp=hash(JSON.stringify([operation,normalized]));
  await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['nextwin-local-request',u.id,k])]);
  const previous=(await c.query('SELECT * FROM sw_local.requests WHERE user_id=$1 AND idempotency_key=$2',[u.id,k])).rows[0];
  if(previous){if(previous.fingerprint!==fp||previous.operation!==operation)localFail('IDEMPOTENCY_CONFLICT',409);if(!previous.response)localFail('REQUEST_INCOMPLETE',503);
   if(operation==='WITHDRAWAL'){const w=(await c.query('SELECT status,closed_at FROM sw_local.withdrawals WHERE request_id=$1',[previous.id])).rows[0];if(!w)localFail('REQUEST_INCOMPLETE',503);return {...previous.response,status:w.status,closedAt:w.closed_at?new Date(w.closed_at).toISOString():null,...(w.status==='PENDING'?{withdrawalCode:code(previous.response.id)}:{}),replayed:true};}
   return {...previous.response,replayed:true};}
  const id=randomUUID();await c.query('INSERT INTO sw_local.requests(id,user_id,idempotency_key,operation,fingerprint) VALUES($1,$2,$3,$4,$5)',[id,u.id,k,operation,fp]);
  const result=await run(id),stored={...result};if(operation==='WITHDRAWAL')delete stored.withdrawalCode;
  await c.query('UPDATE sw_local.requests SET response=$2::jsonb WHERE id=$1',[id,JSON.stringify(stored)]);return result;
 }
 async function spin(request,input,batch=false){
  strict(input,batch?['idempotencyKey','currency','betAmount','count','dryRun']:['idempotencyKey','currency','betAmount']);currency(input);
  const bet=minor(input.betAmount,100n,maxBet),count=batch?input.count:1;
  if(!Number.isSafeInteger(count)||count<1||count>(batch&&input.dryRun!==false?10000:20))localFail('INVALID_COUNT');
  if(batch&&input.dryRun!==undefined&&typeof input.dryRun!=='boolean')localFail('INVALID_DRY_RUN');
  if(batch&&input.dryRun!==false)return tx(async c=>{await actor(c,request,['owner','admin','player']);let wins=0;for(let i=0;i<count;i++)if(computeLocalOutcome(bet.toString()).outcome==='WIN')wins++;
   return {status:'OK',currency:'ETB',moneyUnit:'MINOR',dryRun:true,ledgerWrites:0,rounds:count,wins,losses:count-wins,totalBetsMinor:(bet*BigInt(count)).toString(),totalPayoutsMinor:(bet*24n*BigInt(wins)).toString(),benchmark:{...LOCAL_BENCHMARK,isTargetOnly:true}};},true);
  return tx(async c=>{
   const u=await actor(c,request,['player'],true);
   // Lock the account row against blocking/deletion before executing a new financial action.
   const active=await c.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role=$2 AND status='active' FOR SHARE",[u.id,u.role]);if(!active.rowCount)localFail('ACTIVE_ACCOUNT_REQUIRED',403);
   return receipt(c,u,batch?'BATCH':'SPIN',input,{currency:'ETB',bet:bet.toString(),count},async requestId=>{
    const b=await wallets(c,[u.id,'house']),n=BigInt(count),totalBet=bet*n,maxNetPayout=bet*23n*n;
    if(b[u.id]<totalBet)localFail('INSUFFICIENT_FUNDS',409);
    // Cover every possible win BEFORE drawing. Do not redraw/reject a winning roll to fit reserves.
    if(b.house<maxNetPayout)localFail('HOUSE_RESERVE_INSUFFICIENT',503);
    if(b[u.id]+maxNetPayout>MAX||b.house+totalBet>MAX)localFail('BALANCE_OUT_OF_RANGE',422);
    // Validate ALL existing database reserve guards before RNG. The savepoint
    // undoes the probe and its triggers; the previously acquired row locks remain.
    await c.query('SAVEPOINT local_reserve_coverage');
    try{await c.query("UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id='house'",[maxNetPayout.toString()]);}
    catch{localFail('HOUSE_RESERVE_UNAVAILABLE',503);}
    await c.query('ROLLBACK TO SAVEPOINT local_reserve_coverage');await c.query('RELEASE SAVEPOINT local_reserve_coverage');
    const rounds=[];let balance=b[u.id];
    for(let i=0;i<count;i++){
     const roundId=randomUUID(),result=computeLocalOutcome(bet.toString()),win=BigInt(result.winAmount);
     await c.query(`INSERT INTO sw_local.rounds(id,request_id,user_id,ordinal,currency,policy_version,bet_amount,win_amount,outcome)
      VALUES($1,$2,$3,$4,'ETB',$5,$6,$7,$8)`,[roundId,requestId,u.id,i,POLICY_VERSION,bet.toString(),win.toString(),result.outcome]);
     await executeAtomicEntry(c,{userId:u.id,from:u.id,to:'house',amountMinor:bet,id:'local:'+roundId+':bet',kind:'bet',entryType:'DEBIT',sourceType:'LOCAL_ATOMIC',roundId,before:balance,after:balance-bet});balance-=bet;
     if(win){await executeAtomicEntry(c,{userId:u.id,from:'house',to:u.id,amountMinor:win,id:'local:'+roundId+':win',kind:'win',entryType:'CREDIT',sourceType:'LOCAL_ATOMIC',roundId,before:balance,after:balance+win});balance+=win;}
     rounds.push({status:'COMPLETED',roundId,outcome:result.outcome,winAmount:win.toString(),balance:balance.toString(),currency:'ETB',moneyUnit:'MINOR',sourceType:'LOCAL_ATOMIC'});
    }
    return batch?{status:'COMPLETED',rounds,balance:balance.toString(),currency:'ETB',moneyUnit:'MINOR',sourceType:'LOCAL_ATOMIC'}:rounds[0];
   });
  });
 }
 async function metrics(request){return tx(async c=>{const u=await actor(c,request,['owner','admin','player']),range={from:new Date(0),to:new Date(now()),userId:u.role==='player'?u.id:null};return {status:'OK',currency:'ETB',moneyUnit:'MINOR',actual:await readLocalMetrics(c,range),withdrawals:await readWithdrawalMetrics(c,range),benchmark:{...LOCAL_BENCHMARK,isTargetOnly:true}};},true);}
 async function session(request){return tx(async c=>{const u=await actor(c,request,['player','owner','admin','agent','cashier']),r=await c.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[u.id]);if(r.rowCount!==1)localFail('CANONICAL_WALLET_REQUIRED',503);return {status:'OK',role:u.role,balance:r.rows[0].balance,currency:'ETB',moneyUnit:'MINOR'};},true);}
 async function policySync(request,input){strict(input,['policyVersion']);if(input.policyVersion!==POLICY_VERSION)localFail('UNSUPPORTED_POLICY',422);
  return tx(async c=>{await actor(c,request,['owner','admin'],true);const r=await c.query(`INSERT INTO sw_local.player_policies(user_id,policy_version)
   SELECT id,$1 FROM sw_rebuild.users WHERE role='player' AND status='active'
   ON CONFLICT(user_id) DO UPDATE SET policy_version=excluded.policy_version,updated_at=now() RETURNING user_id`,[POLICY_VERSION]);
   return {status:'OK',policyVersion:POLICY_VERSION,playersSynced:r.rowCount,uniformPolicy:true,benchmark:{...LOCAL_BENCHMARK,isTargetOnly:true}};});
 }
 const code=id=>createHmac('sha256',secret).update('nextwin-atomic-cash-v1\n'+id).digest('hex').slice(0,12).toUpperCase();
 const codeDigest=(id,value)=>hash('nextwin-atomic-cash-digest-v1\n'+id+'\n'+value);
 async function assignedAgent(c,userId){
  const r=await c.query(`SELECT u.id FROM sw_rebuild.transfers t JOIN sw_rebuild.users u ON u.id=t.sender
   WHERE t.recipient=$1 AND t.kind='agent_transfer' AND t.actor=t.sender AND t.amount>0
   AND u.role IN('owner','agent','cashier') AND u.status='active' ORDER BY t.created_at DESC,t.id DESC LIMIT 1 FOR SHARE OF u`,[userId]);
  if(!r.rowCount)localFail('DEPOSIT_AGENT_REQUIRED',403);const agentId=r.rows[0].id;
  const lineage=await c.query(`WITH RECURSIVE tree AS(SELECT id,to_jsonb(u)->>'parent_id' parent_id,ARRAY[id] path FROM sw_rebuild.users u WHERE id=$1
   UNION ALL SELECT u.id,to_jsonb(u)->>'parent_id',t.path||u.id FROM sw_rebuild.users u JOIN tree t ON u.id=t.parent_id WHERE NOT u.id=ANY(t.path))
   SELECT 1 FROM sw_rebuild.users a WHERE a.id=$2 AND(a.role='owner' OR EXISTS(SELECT 1 FROM tree WHERE id=$2))`,[userId,agentId]);
  if(!lineage.rowCount)localFail('DEPOSIT_AGENT_NOT_AUTHORIZED',403);
  const settings=(await c.query('SELECT value FROM sw_rebuild.agent_payment_settings WHERE user_id=$1 FOR SHARE',[agentId])).rows[0]?.value;
  if(settings?.mode!=='epos'||settings.epos_enabled!==true)localFail('AGENT_WITHDRAWALS_DISABLED',403);
  return {agentId,min:minor(settings.min_amount||'20000'),max:minor(settings.max_amount||'100000000')};
 }
 async function withdrawal(request,input){
  strict(input,['operation','idempotencyKey','amount','currency','id','code','confirmCashPaid']);const op=input.operation||'request';
  if(!['request','settle','cancel','status'].includes(op))localFail('INVALID_WITHDRAWAL_OPERATION');
  if(op==='request'){currency(input);minor(input.amount,20000n,100000000n);key(input.idempotencyKey);}
  else if(typeof input.id!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.id))localFail('INVALID_WITHDRAWAL_ID');
  return tx(async c=>{
   const u=await actor(c,request,op==='settle'?['owner','agent','cashier']:['player'],true);
   const activeActor=await c.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role=$2 AND status='active' FOR SHARE",[u.id,u.role]);if(!activeActor.rowCount)localFail('ACTIVE_ACCOUNT_REQUIRED',403);
   if(op==='request'){
    const n=minor(input.amount,20000n,100000000n);
    return receipt(c,u,'WITHDRAWAL',input,{currency:'ETB',amount:n.toString()},async requestId=>{
     const assigned=await assignedAgent(c,u.id),agentId=assigned.agentId;if(n<assigned.min||n>assigned.max)localFail('OUTSIDE_AGENT_WITHDRAWAL_LIMITS',422);
     const b=await wallets(c,[u.id,HOLD]);if(b[u.id]<n)localFail('INSUFFICIENT_FUNDS',409);if(b[HOLD]+n>MAX)localFail('BALANCE_OUT_OF_RANGE',422);
     const id=randomUUID(),ledgerId=await executeAtomicEntry(c,{userId:u.id,from:u.id,to:HOLD,amountMinor:n,id:'withdrawal:'+id+':reserve',kind:'withdrawal_hold',entryType:'WITHDRAWAL',sourceType:'WITHDRAWAL_ENGINE',before:b[u.id],after:b[u.id]-n});
     const expires=new Date(now()+24*3600000);await c.query(`INSERT INTO sw_local.withdrawals(id,request_id,user_id,agent_id,currency,amount,status,ledger_entry_id,code_hash,expires_at)
      VALUES($1,$2,$3,$4,'ETB',$5,'PENDING',$6,$7,$8)`,[id,requestId,u.id,agentId,n.toString(),ledgerId,codeDigest(id,code(id)),expires]);
     return {status:'PENDING',id,agentId,amount:n.toString(),currency:'ETB',moneyUnit:'MINOR',balance:(b[u.id]-n).toString(),withdrawalCode:code(id),expiresAt:expires.toISOString(),closedAt:null};
    });
   }
   const row=(await c.query('SELECT * FROM sw_local.withdrawals WHERE id=$1 FOR UPDATE',[input.id])).rows[0];
   if(!row||(op==='settle'?row.agent_id!==u.id:row.user_id!==u.id))localFail('WITHDRAWAL_NOT_FOUND',404);
   const receiptRow=()=>({status:row.status,id:row.id,amount:row.amount,currency:'ETB',moneyUnit:'MINOR',closedAt:row.closed_at?new Date(row.closed_at).toISOString():null});
   if(op==='status')return {...receiptRow(),...(row.status==='PENDING'?{withdrawalCode:code(row.id)}:{})};
   if(op==='settle'){
    // Code attempts are bounded at the existing edge security gate. No code/RNG/secret is logged.
    const candidate=codeDigest(row.id,typeof input.code==='string'?input.code.trim().toUpperCase():'');
    if(!timingSafeEqual(Buffer.from(row.code_hash),Buffer.from(candidate)))localFail('INVALID_WITHDRAWAL_CODE',403);
    if(input.confirmCashPaid!==true)localFail('CASH_PAYMENT_CONFIRMATION_REQUIRED',422);
    if(row.status==='SETTLED')return {...receiptRow(),replayed:true};
    if(row.status!=='PENDING')localFail('WITHDRAWAL_ALREADY_CLOSED',409);
    if(new Date(row.expires_at).getTime()<=now())localFail('WITHDRAWAL_EXPIRED',409);
   }else{if(row.status==='CANCELLED')return {...receiptRow(),replayed:true};if(row.status!=='PENDING')localFail('WITHDRAWAL_ALREADY_CLOSED',409);}
   if(op==='settle'){const active=await c.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role='player' AND status='active' FOR SHARE",[row.user_id]);if(!active.rowCount)localFail('ACTIVE_PLAYER_REQUIRED',403);if((await assignedAgent(c,row.user_id)).agentId!==u.id)localFail('DEPOSIT_AGENT_NOT_AUTHORIZED',403);}
   const n=BigInt(row.amount),to=op==='settle'?u.id:row.user_id,b=await wallets(c,[HOLD,to,row.user_id].filter((v,i,a)=>a.indexOf(v)===i));
   if(b[HOLD]<n)localFail('WITHDRAWAL_RESERVE_MISMATCH',503);if(b[to]+n>MAX)localFail('BALANCE_OUT_OF_RANGE',422);
   const before=b[row.user_id],after=op==='cancel'?before+n:before;
   const reservation=(await c.query(`SELECT l.transaction_id FROM sw_local.ledger_entries l JOIN sw_rebuild.transfers t ON t.id=l.transaction_id
    WHERE l.id=$1 AND l.user_id=$2 AND l.amount=$3 AND t.sender=$2 AND t.recipient=$4 AND t.amount=$3 AND t.actor=$2 AND t.kind='withdrawal_hold'
    AND(SELECT count(*) FROM sw_rebuild.ledger z WHERE z.transfer_id=t.id)=2
    AND(SELECT sum(delta) FROM sw_rebuild.ledger z WHERE z.transfer_id=t.id)=0
    AND EXISTS(SELECT 1 FROM sw_rebuild.ledger z WHERE z.transfer_id=t.id AND z.wallet_id=$2 AND z.delta=-$3::bigint)
    AND EXISTS(SELECT 1 FROM sw_rebuild.ledger z WHERE z.transfer_id=t.id AND z.wallet_id=$4 AND z.delta=$3::bigint)`,[row.ledger_entry_id,row.user_id,row.amount,HOLD])).rows[0];
   if(!reservation)localFail('WITHDRAWAL_RESERVATION_LEDGER_MISMATCH',409);
   const closing=await executeAtomicEntry(c,{userId:row.user_id,actorId:u.id,from:HOLD,to,amountMinor:n,id:'withdrawal:'+row.id+':'+op,kind:op==='settle'?'agent_cash_withdrawal':'withdrawal_refund',entryType:op==='settle'?'SETTLEMENT':'ROLLBACK',sourceType:'WITHDRAWAL_ENGINE',before,after});
   const closedAt=new Date(now()).toISOString(),status=op==='settle'?'SETTLED':'CANCELLED';
   await c.query('UPDATE sw_local.withdrawals SET status=$2,closing_ledger_entry_id=$3,closed_at=$4 WHERE id=$1',[row.id,status,closing,closedAt]);
   return {...receiptRow(),status,closedAt,balance:after.toString(),replayed:false};
  });
 }
 return {spin:(r,b)=>spin(r,b),batch:(r,b)=>spin(r,b,true),metrics,session,policySync,withdrawal};
}
