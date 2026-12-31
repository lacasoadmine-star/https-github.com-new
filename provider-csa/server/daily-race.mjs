// Read-only tournament. The existing verifier owns the official round rows.
// Scores, prize schedules and verified game payouts are separate quantities.
import {createHash} from 'node:crypto';
import {periodStart} from './winners.mjs';

import {prizePool,dayMs,prizeTable,awards,allocations} from './daily-pool.mjs';
export {dayMs,prizePool};

// Keep the support verifier authoritative. Missing verification produces
// a private pending count only. Deposits never add any points.
export const rankingSQL=`
 WITH receipts AS (
  SELECT x.user_id,x.player_id,x.game_id,x.round_id,
   max(x.created_at) AS finished,
   sum(CASE WHEN x.movement_type='debit' THEN x.amount_minor ELSE 0 END) bet,
   sum(CASE WHEN x.movement_type='credit' THEN x.amount_minor ELSE 0 END) win
  FROM sw_csa.transactions x
  LEFT JOIN sw_rebuild.transfers t ON t.id=x.transfer_id AND t.amount=x.amount_minor
    AND ((x.movement_type='debit' AND t.kind='bet' AND t.sender=x.user_id AND t.recipient='house')
      OR (x.movement_type='credit' AND t.kind='win' AND t.recipient=x.user_id AND t.sender='house'))
  WHERE x.account_id=$1 AND x.currency='ETB' AND x.result_status='OK'
    AND NOT x.rollback AND x.game_id<>'' AND x.round_id<>'' AND x.amount_minor>0
    AND x.created_at >= $2 AND x.created_at < $3 AND x.created_at <= $4
  GROUP BY x.user_id,x.player_id,x.game_id,x.round_id
  HAVING bool_and(t.id IS NOT NULL) AND count(DISTINCT t.id)=count(*)
    AND bool_or(x.movement_type='debit') AND bool_or(x.movement_type='credit')
    AND NOT bool_or(EXISTS (
      SELECT 1 FROM sw_csa.transactions r
      WHERE r.account_id=x.account_id AND r.user_id=x.user_id AND r.player_id=x.player_id
        AND r.rollback AND r.result_status='OK' AND r.currency='ETB'
        AND (r.original_transaction_id=x.transaction_id OR (r.original_transaction_id IS NULL
         AND r.round_id=x.round_id AND (r.game_id=x.game_id OR r.game_id IS NULL)))))
 ), checked AS (
   SELECT r.user_id,coalesce(v.ended_at,r.finished) AS finished,(r.win>r.bet) won,v.confirmed IS TRUE verified
   FROM receipts r LEFT JOIN sw_support.verified_rounds v
    ON v.account_id=$1 AND v.user_id=r.user_id AND v.player_id=r.player_id
     AND v.game_id=r.game_id AND v.round_id=r.round_id
   WHERE v.account_id IS NULL OR (v.voided IS FALSE AND v.confirmed IS TRUE
    AND v.bet_minor=r.bet AND v.win_minor=r.win AND v.ended_at >= $2 AND v.ended_at < $3 AND v.ended_at <= $4)
 ), totals AS (
   SELECT user_id,count(*) FILTER(WHERE won AND verified)::int score,
    count(*) FILTER(WHERE won AND NOT verified)::int pending,
    min(finished) FILTER(WHERE won AND verified) first_win,
    max(finished) FILTER(WHERE won AND verified) reached
   FROM checked GROUP BY user_id
 )
 SELECT t.user_id,u.public_id::text AS public_id,t.score,t.pending,t.first_win
 FROM totals t JOIN sw_rebuild.users u ON u.id=t.user_id
 WHERE u.role='player' AND u.status='active'
 ORDER BY t.score DESC,t.reached ASC NULLS LAST,t.user_id COLLATE "C"
`;

export function standings(rows,starts,at){
 const board=[],entries=[],byUser=new Map();
 const {chosen,slots}=allocations(rows,starts,at);
 let count=0,planned=0;
 for(const {user_id,public_id,score,pending=0} of rows){
  if(!Number.isSafeInteger(score)||score<0||byUser.has(user_id))throw Error('INVALID_RANKING');
  const rank=score?++count:null,prize=chosen.get(user_id)?.amount??0;
  planned+=prize;
  const player=/^\d{5,}$/.test(public_id)?public_id.slice(0,2)+'****'+public_id.slice(-3):'****';
  const item={player,rank,score,prize,slot:chosen.get(user_id)?.slot??null};
  if(item.slot)entries.push(item);
  if(rank&&rank<=1000)board.push(item);
  byUser.set(user_id,{...item,pending});
 }
 const candidates=rows.filter(row=>row.score>0).sort((a,b)=>+a.first_win-+b.first_win||
   (a.user_id<b.user_id?-1:a.user_id>b.user_id?1:0));
 return {candidates,byUser,summary:{starts,ends:starts+dayMs,asOf:at,participants:rows.length,
  winners:count,listed:board.length,planned,remaining:prizePool-planned,
  prizePool,slots,recipients:chosen.size,awards,board,entries,prizeTable,paid:false}};
}

const route='/api/csa/daily-race';
const reply=(body,status=200)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function dailyRace({pool,account,now=Date.now,withReceipts=false}){
 let cache,loading;
 async function snapshot(){
  const at=now(),start=+periodStart('day',at);
  if(cache?.summary.starts===start&&Math.floor(at/60000)===Math.floor(cache.summary.asOf/60000)&&at>=cache.summary.asOf)return cache;
  if(loading?.start===start)return loading.task;
  const task=pool.query(rankingSQL,[account,new Date(start),new Date(start+dayMs),new Date(at)])
   .then(async({rows})=>{
    const report=standings(rows,start,at);
    if(withReceipts){
     // Stable partition the current waiting list. A returning player can
     // still receive an award when no new recipients are waiting.
     const yesterday=await pool.query('SELECT recipient FROM sw_csa.daily_race_reserve_paid_v1 WHERE account=$1 AND starts=$2',[account,start-dayMs]);
     const prior=new Set(yesterday.rows.map(r=>r.recipient));
     report.candidates.sort((a,b)=>Number(prior.has(a.user_id))-Number(prior.has(b.user_id)));
     const paid=await pool.query(`SELECT a.recipient,a.amount,a.slot,a.official_minor
      FROM sw_csa.daily_race_reserve_paid_v1 a
      JOIN sw_rebuild.transfers t ON t.id=a.transfer_id AND t.sender='house'
        AND t.recipient=a.recipient AND t.amount=a.amount AND t.kind='win_time_bonus'
      WHERE a.account=$1 AND a.starts=$2`,[account,start]);
     const receipts=new Map(paid.rows.map(r=>[r.recipient,r]));
     const total=paid.rows.reduce((sum,r)=>sum+Number(r.amount)/100,0);
     const entries=[];
     for(const [id,me] of report.byUser){
      const r=receipts.get(id);
      me.prize=r?Number(r.amount)/100:0;
      me.slot=r?.slot??null;
      if(r){
       me.officialMinor=String(r.official_minor);
       entries.push({player:me.player,rank:me.rank,score:me.score,prize:me.prize,slot:me.slot});
      }
      if(me.rank&&me.rank<=1000)Object.assign(report.summary.board[me.rank-1],{prize:me.prize,slot:me.slot});
     }
     Object.assign(report.summary,{paid:true,entries,planned:total,remaining:prizePool-total,recipients:receipts.size});
    }
    if(+periodStart('day',now())!==start)throw Error('DAY_CHANGED');
    return cache=report;
   }).finally(()=>{if(loading?.task===task)loading=null;});
  loading={start,task};
  return task;
 }
 async function handle(request){
  const url=new URL(request.url);
  if(url.pathname!==route)return null;
  if(request.method!=='GET')return reply({error:'GET_ONLY'},405);
  if(url.search)return reply({error:'NO_FILTERS'},400);
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!token)return reply({error:'LOGIN_REQUIRED'},401);
  try{
   const digest=createHash('sha256').update(token).digest('hex');
   const {rows}=await pool.query(`SELECT u.id FROM sw_rebuild.sessions s
    JOIN sw_rebuild.users u ON u.id=s.user_id
    WHERE s.token=ANY($1::text[]) AND s.expires>$2 AND u.status='active' AND u.role='player'`,[[token,digest],now()]);
   if(rows.length!==1)return reply({error:'LOGIN_REQUIRED'},401);
   const {summary,byUser}=await snapshot();
   if(summary.ends<=now())return reply({error:'DAY_CHANGED'},503);
   return reply({...summary,now:now(),me:byUser.get(rows[0].id)??null});
  }catch{return reply({error:'RANKING_UNAVAILABLE'},503);}
 }
 return {handle,snapshot,invalidate(){cache=null;}};
}

// The optional payment worker rechecks the exact round and budget on its own connection.
// Refresh at the minute boundary and rebuild from the ledger after a restart.
export function startDailyRace(api,{processAwards,now=Date.now,onError=()=>console.warn('daily_race_deferred')}={}){
 let done=false,timer;
 async function run(){
  try{const report=await api.snapshot();if(!done&&processAwards&&await processAwards(report))api.invalidate();}catch{onError();}
  if(!done)timer=setTimeout(run,60000-now()%60000+25).unref();
 }
 void run();
 return ()=>{done=true;clearTimeout(timer);};
}
