import{createHash,createHmac,timingSafeEqual}from'node:crypto';
import{DASHBOARD_OVERVIEW_PATH,LOCAL_BENCHMARK}from'./dashboard-contract.mjs';
import{periodStart}from'./winners.mjs';
import{readLocalMetrics,readWithdrawalMetrics}from'./local-engine.mjs';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const fail=(code,status)=>{throw Object.assign(Error(code),{code,status});};
export const overviewProof=(secret,ts,path)=>createHmac('sha256',secret).update('nextwin-dashboard-overview-v1\n'+ts+'\nGET\n'+path).digest('hex');
export function verifyOverviewOperator(request,secret,now){
 const ts=request.headers.get('x-operator-time')||'',sig=request.headers.get('x-operator-signature')||'',u=new URL(request.url);
 if(!secret||!/^\d{10,12}$/.test(ts)||Math.abs(now/1000-Number(ts))>30||!/^[a-f0-9]{64}$/.test(sig))return false;
 return timingSafeEqual(Buffer.from(sig),Buffer.from(overviewProof(secret,ts,u.pathname+u.search)));
}
export const OVERVIEW_SQL=`SELECT
 count(*) FILTER(WHERE l.status='OK')::text AS accepted_movements,
 count(*) FILTER(WHERE l.status='INSUFFICIENT_FUNDS')::text AS refused_movements,
 count(*) FILTER(WHERE l.status='OK' AND l.entry_type='DEBIT')::text AS debits,
 count(*) FILTER(WHERE l.status='OK' AND l.entry_type='CREDIT')::text AS credits,
 count(*) FILTER(WHERE l.status='OK' AND l.entry_type='ROLLBACK')::text AS reversals,
 count(DISTINCT (l.user_id,t.game_id,l.round_id)) FILTER(WHERE l.status='OK' AND l.round_id IS NOT NULL)::text AS round_ids_seen,
 count(*) FILTER(WHERE l.status='OK' AND l.round_id IS NULL)::text AS without_round_id,
 coalesce(sum(l.amount) FILTER(WHERE l.status='OK' AND l.entry_type='DEBIT'),0)::text AS bets,
 coalesce(sum(l.amount) FILTER(WHERE l.status='OK' AND l.entry_type='CREDIT'),0)::text AS payouts,
 coalesce(sum(l.amount) FILTER(WHERE l.status='OK' AND l.entry_type='ROLLBACK' AND l.metadata->>'direction'='credit'),0)::text AS bet_refunds,
 coalesce(sum(l.amount) FILTER(WHERE l.status='OK' AND l.entry_type='ROLLBACK' AND l.metadata->>'direction'='debit'),0)::text AS payout_reversals
 FROM sw_csa.ledger_entries l JOIN sw_csa.transactions t
 ON t.account_id=l.provider_account AND t.transaction_id=l.transaction_id
 WHERE l.provider_account=$1 AND l.currency='ETB' AND l.created_at >=$2 AND l.created_at <=$3`;
function official(row){
 const netBets=BigInt(row.bets)-BigInt(row.bet_refunds),netPayouts=BigInt(row.payouts)-BigInt(row.payout_reversals);
 return{sourceType:'OFFICIAL_PROVIDER',mode:'OBSERVED_LEDGER_MOVEMENTS',
  acceptedMovementCount:row.accepted_movements,refusedMovementCount:row.refused_movements,
  debitMovementCount:row.debits,creditMovementCount:row.credits,reversalMovementCount:row.reversals,
  roundIdsSeenCount:row.round_ids_seen,movementsWithoutRoundIdCount:row.without_round_id,
  grossBetsMinor:row.bets,grossPayoutsMinor:row.payouts,betRefundsMinor:row.bet_refunds,payoutReversalsMinor:row.payout_reversals,
  netBetsMinor:netBets.toString(),netPayoutsMinor:netPayouts.toString(),netGgrMovementMinor:(netBets-netPayouts).toString(),
  settledRounds:null,wins:null,losses:null,finalOutcomeCountsAvailable:false,
  outcomeCountReason:'PROVIDER_ROUND_CLOSURE_REQUIRED'};
}
export function createDashboardOverview({pool,accountId,env=process.env,now=Date.now,onError=()=>{}}){
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==DASHBOARD_OVERVIEW_PATH)return null;
  if(request.method!=='GET')return json({status:'ERROR',error:'METHOD_NOT_ALLOWED'},405);
  const keys=[...url.searchParams.keys()],period=url.searchParams.get('period')||'day';
  if(keys.length>1||keys.some(k=>k!=='period')||!['day','month'].includes(period))return json({status:'ERROR',error:'INVALID_PERIOD'},400);
  const at=now(),trusted=verifyOverviewOperator(request,env.SW_OPERATOR_INSPECT_SECRET,at);
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!trusted&&!token)return json({status:'ERROR',error:'LOGIN_REQUIRED'},401);
  if(!accountId||!pool?.connect)return json({status:'ERROR',error:'OVERVIEW_UNAVAILABLE'},503);
  let client;
  try{
   client=await pool.connect();await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   await client.query("SET LOCAL statement_timeout='2000ms'");await client.query("SET LOCAL lock_timeout='500ms'");
   if(!trusted){
    const auth=await client.query(`SELECT u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
     WHERE s.token=ANY($1::text[]) AND s.expires>$2`,[[token,createHash('sha256').update(token).digest('hex')],at]);
    if(auth.rowCount!==1)fail('LOGIN_REQUIRED',401);
    if(!['owner','admin'].includes(auth.rows[0].role)||auth.rows[0].status!=='active')fail('ADMIN_ONLY',403);
   }
   const start=periodStart(period,at),end=new Date(at),result=await client.query(OVERVIEW_SQL,[accountId,start,end]);
   if(result.rowCount!==1)throw Error('OVERVIEW_QUERY_SHAPE');
   const localReady=(await client.query("SELECT to_regclass('sw_local.rounds') IS NOT NULL AND to_regclass('sw_local.withdrawals') IS NOT NULL ready")).rows[0].ready;
   const range={from:start,to:end};
   const body={status:'OK',currency:'ETB',moneyUnit:'MINOR',minorUnits:2,period,window:{from:start.toISOString(),to:end.toISOString()},asOf:end.toISOString(),
    officialBackend:official(result.rows[0]),
    localEngine:localReady?{...await readLocalMetrics(client,range),benchmark:LOCAL_BENCHMARK}:{sourceType:'LOCAL_ATOMIC',mode:'BENCHMARK_ONLY',settlementActive:false,rounds:null,wins:null,totalBetsMinor:null,totalPayoutsMinor:null,benchmark:LOCAL_BENCHMARK},
    withdrawals:localReady?await readWithdrawalMetrics(client,range):{sourceType:'WITHDRAWAL_ENGINE',byStatus:{}},benchmark:{...LOCAL_BENCHMARK,isTargetOnly:true}};
   await client.query('COMMIT');return json(body);
  }catch(error){
   if(client)await client.query('ROLLBACK').catch(()=>{});
   if(!error.status)try{onError({event:'dashboard_overview_failed',code:error.code||'INTERNAL_ERROR'});}catch{}
   return json({status:'ERROR',error:error.status?error.code:'OVERVIEW_UNAVAILABLE'},error.status||503);
  }finally{client?.release();}
 };
}
