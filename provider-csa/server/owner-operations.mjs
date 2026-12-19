import {promotionTelegramDefaults} from './promotion-control.mjs';
import {periodStart} from './winners.mjs';

const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status})};
const limitsSQL="SELECT details FROM sw_rebuild.audit WHERE event='owner_launch_limits' ORDER BY id DESC LIMIT 1";
const destinationsSQL="SELECT details FROM sw_rebuild.audit WHERE event='owner_service_telegram' ORDER BY id DESC LIMIT 1";
async function limits(c){
 const saved=(await c.query(limitsSQL)).rows[0]?.details;
 return {enabled:saved?.enabled===true,hour:saved?.hour??100,day:saved?.day??100};
}
async function destinations(c,env){
 const row=(await c.query(destinationsSQL)).rows[0]?.details||promotionTelegramDefaults(env);
 return {channel:row.channel||'',group:row.group||''};
}
export function paused(row,policy){
 return policy.enabled && ['hour','day'].some(period=>{
  const bet=BigInt(row[period+'_bets']),win=BigInt(row[period+'_wins']);
  return policy[period]===0 || (win>0n && win*100n>=bet*BigInt(policy[period]));
 });
}
// Account-local calendar periods, canonical ETB movements only. Remove reversed
// transactions even when the reversal was posted in a different hour.
export async function games(c,account,now){
 if(!account)fail('PROVIDER_ACCOUNT_UNAVAILABLE',503);
 const day=periodStart('day',now),hour=new Date(Math.floor(now/3600000)*3600000);
 // Keep the account/date range as the outer scan. Read the small
 // reversal index once and fetch only the referenced transfer primary
 // keys. Avoid materializing every movement or scanning all transfers.
 return (await c.query(`WITH reversed AS MATERIALIZED (
   SELECT r.player_id,r.original_transaction_id
   FROM sw_csa.transactions r WHERE r.account_id=$1 AND r.rollback
     AND r.result_status='OK' AND r.original_transaction_id IS NOT NULL
  ), movements AS NOT MATERIALIZED (
   SELECT x.game_id,x.created_at,t.kind,t.amount
   FROM sw_csa.transactions x
   CROSS JOIN LATERAL (
    SELECT t.kind,t.amount FROM sw_rebuild.transfers t
    WHERE t.id=x.transfer_id AND t.amount=x.amount_minor
     AND ((t.kind='bet' AND t.sender=x.user_id) OR (t.kind='win' AND t.recipient=x.user_id))
    OFFSET 0
   ) t
   WHERE x.account_id=$1 AND x.currency='ETB' AND x.result_status='OK' AND NOT x.rollback
    AND x.created_at >= $2 AND x.created_at <= $4 AND x.game_id IS NOT NULL AND x.transfer_id IS NOT NULL
    AND NOT EXISTS(SELECT 1 FROM reversed r WHERE r.player_id=x.player_id AND r.original_transaction_id=x.transaction_id)
  ) SELECT game_id,
    coalesce(sum(amount) FILTER(WHERE kind='bet'),0)::text day_bets,
    coalesce(sum(amount) FILTER(WHERE kind='win'),0)::text day_wins,
    coalesce(sum(amount) FILTER(WHERE kind='bet' AND created_at >= $3),0)::text hour_bets,
    coalesce(sum(amount) FILTER(WHERE kind='win' AND created_at >= $3),0)::text hour_wins
   FROM movements GROUP BY game_id ORDER BY sum(amount) FILTER(WHERE kind='win') DESC NULLS LAST,game_id`,
   [account,day,hour,new Date(now)])).rows;
}
// Refresh outside the launch path. Never intercept a debit, credit, settlement,
// heartbeat, reopen or end. Expire stale snapshots instead of locking out users.
export function launchMonitor(pool,account,now=Date.now){
 let snapshot,last,until=0;
 async function refresh(){
  if(last)return last;
  last=(async()=>{
   const c=await pool.connect();
   const isolated=pool.options?.application_name==='sw_operations_readonly';
   try{
    if(!isolated){
     await c.query('BEGIN READ ONLY');
     await c.query("SET LOCAL statement_timeout='15000ms'; SET LOCAL lock_timeout='400ms'; SET LOCAL jit=off");
    }
    const policy=await limits(c),at=now();
    const rows=policy.enabled?await games(c,account,at):[];
    if(!isolated)await c.query('COMMIT');
    snapshot={all:policy.enabled&&(policy.hour===0||policy.day===0),
      ids:new Set(rows.filter(r=>paused(r,policy)).map(r=>String(r.game_id)))};
    until=Math.min(at+90000,(Math.floor(at/3600000)+1)*3600000);
   }catch(e){if(!isolated)await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
  })();
  try{await last}finally{last=null}
 }
 return {refresh,blocked:id=>now()<until&&(snapshot.all||snapshot.ids.has(String(id)))};
}
export async function readOperations(c,env,now){
 const policy=await limits(c),targets=await destinations(c,env);
 const funds=(await c.query("SELECT balance::text FROM sw_rebuild.wallets WHERE id='house'")).rows[0];
 const rows=await games(c,env.CSA_KEY_ID,now);
 const items=rows.map(row=>({...row,paused:paused(row,policy)}));
 const sent=(await c.query(`SELECT details->>'action' destination,details->>'status' status,created_at
  FROM sw_rebuild.audit WHERE event='owner_telegram_result' ORDER BY id DESC LIMIT 1`)).rows[0];
 return {policy,targets,reserve:funds?.balance,telegramReady:Boolean(env.TELEGRAM_BOT_TOKEN),sent,
  games:items.slice(0,20),paused:items.filter(r=>r.paused).length};
}
export async function writeOperation(c,actor,b,env,fingerprint){
 const details={key:b.key,fingerprint};
 let event,post;
 if(b.operation==='limits'){
  if(typeof b.value!=='boolean'||![b.percentage,b.amount].every(n=>Number.isInteger(n)&&n>=0&&n<=100))fail('INVALID_PAYOUT_PERCENTAGE');
  event='owner_launch_limits';
  Object.assign(details,{hour:b.percentage,day:b.amount,enabled:b.value});
 }else if(b.operation==='reserve'){
  if(b.value!==true||typeof b.amount!=='string'||!/^\d{1,10}(?:\.\d{1,2})?$/.test(b.amount))fail('CONFIRM_RESERVE_AMOUNT');
  const [a,f='']=b.amount.split('.'),amount=100n*BigInt(a)+BigInt(f.padEnd(2,'0'));
  if(amount<=0n)fail('INVALID_RESERVE_AMOUNT');
  const rows=(await c.query("SELECT id,balance::text FROM sw_rebuild.wallets WHERE id IN('house',$1) ORDER BY id FOR UPDATE",[actor])).rows;
  if(rows.length!==2)fail('WALLET_UNAVAILABLE',409);
  const before=BigInt(rows.find(r=>r.id===actor).balance);
  if(before<amount)fail('INSUFFICIENT_BALANCE',409);
  if(BigInt(rows.find(r=>r.id==='house').balance)+amount>BigInt(Number.MAX_SAFE_INTEGER))fail('BALANCE_LIMIT_EXCEEDED',409);
  const id='owner-reserve:'+actor+':'+b.key;
  await c.query("UPDATE sw_rebuild.wallets SET balance=balance+CASE WHEN id='house' THEN $2::bigint ELSE -$2::bigint END WHERE id IN ('house',$1)",[actor,String(amount)]);
  await c.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,$2,'house',$3,'owner_reserve',$2,'Owner reserve contribution')",[id,actor,String(amount)]);
  await c.query("INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,$3),($1,'house',$4)",[id,actor,String(-amount),String(amount)]);
  await c.query("INSERT INTO sw_rebuild.transfer_funding(transfer_id,funding) VALUES($1,'balance')",[id]);
  event='owner_reserve';Object.assign(details,{transfer_id:id,amount_minor:String(amount)});
 }else if(b.operation==='post'){
  const targets=await destinations(c,env);
  if(!['channel','group'].includes(b.action)||!targets[b.action]||b.value!==targets[b.action]||!env.TELEGRAM_BOT_TOKEN)fail('CHECK_TELEGRAM_DESTINATION');
  if(typeof b.description!=='string'||!b.description.trim()||b.description.length>1000)fail('INVALID_MESSAGE');
  event='owner_telegram_post';Object.assign(details,{action:b.action,destination:b.value});
  post={chat_id:b.value,text:b.description.trim()};
 }else fail('INVALID_CONTROL_REQUEST');
 await c.query('INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb)',[actor,event,JSON.stringify(details)]);
 return post;
}
// The durable claim commits before contacting Telegram. A lost response is
// ambiguous, so a retry with that key can only read the recorded outcome.
export async function sendPost(pool,env,actor,b,post,fetcher){
 let status='Unknown';
 try{
  const response=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendMessage',{
   method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(post),signal:AbortSignal.timeout(7000)});
  const data=await response.json();
  if(response.ok&&data.ok&&data.result?.message_id)status='Sent';
  else if(data.ok===false)status='Rejected';
 }catch{}
 await pool.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_telegram_result',$1,$2::jsonb)",
  [actor,JSON.stringify({key:b.key,action:b.action,status})]);
 return {ok:status==='Sent',status};
}

// Cross-check the existing settlement worker. Only its completed, verified
// rounds qualify. Never pay a second time from an independent scheduler.
export async function dailyCashback(c,account,now){
 const end=periodStart('day',now),start=new Date(end.getTime()-86400000);
 const day=new Date(+start+10800000).toISOString().slice(0,10);
 const report=await c.query(`WITH verified AS (
   SELECT v.user_id,sum(v.bet_minor-v.win_minor) loss,bool_or(v.win_minor>0) won
   FROM sw_support.verified_rounds v
   WHERE v.confirmed AND NOT v.voided AND v.account_id=$1 AND v.ended_at>=$2 AND v.ended_at<$3
   GROUP BY v.user_id
 ), excluded AS (
   SELECT user_id FROM sw_rebuild.withdrawals
    WHERE created_at>=$2 AND created_at<$3 AND status NOT IN('cancelled','rejected','failed')
   UNION SELECT sender FROM sw_rebuild.transfers
    WHERE kind IN('agent_withdrawal','withdrawal') AND created_at>=$2 AND created_at<$3
   UNION SELECT w.user_id FROM sw_rebuild.withdrawals w JOIN sw_rebuild.transfers t ON t.id='agent-payout:'||w.id::text
    WHERE t.created_at>=$2 AND t.created_at<$3 AND w.status='paid'
   UNION SELECT recipient FROM sw_rebuild.transfers WHERE kind='win' AND created_at>=$2 AND created_at<$3
 ), calculations AS (
   SELECT v.user_id,CASE WHEN v.won OR x.user_id IS NOT NULL OR v.loss<=0 THEN 0
      ELSE floor(v.loss*5/100) END due,
     EXISTS(SELECT 1 FROM sw_support.round_jobs j WHERE j.user_id=v.user_id AND j.account_id=$1
       AND j.day=$4::date AND j.status='DONE' AND j.unconfirmed_count=0) ready
   FROM verified v LEFT JOIN excluded x ON x.user_id=v.user_id
 ), posted AS (
   SELECT a.user_id,sum(t.amount) amount FROM sw_support.cashback_awards a
   JOIN sw_rebuild.transfers t ON t.id=a.transfer_id AND t.recipient=a.user_id
   WHERE a.account_id=$1 AND a.day=$4::date GROUP BY a.user_id
 ) SELECT (SELECT rate_bps FROM sw_support.cashback_policy ORDER BY activated_at DESC LIMIT 1) rate,
   count(*) FILTER(WHERE ready AND due>0)::int eligible,
   count(*) FILTER(WHERE NOT ready)::int pending,
   coalesce(sum(due) FILTER(WHERE ready),0)::text due,coalesce(sum(amount),0)::text paid,
   count(*) FILTER(WHERE ready AND due<>coalesce(amount,0) OR (amount>0 AND due IS NULL))::int discrepancies
   FROM calculations FULL JOIN posted USING(user_id)`,[account,start,end,day]);
 return {day,...report.rows[0]};
}

// One read-only check after release. Log capabilities only, never balances,
// destinations, IDs, receipts, account secrets or session details.
export async function checkReports(pool,env){
 const status={event:'owner_report_checks',verifierConfigured:Boolean(env.SW_SELF_DEPOSIT_CHECK_KEY||env.CHECK_ET_API_KEY)};
 for(const [key,read] of Object.entries({operations:c=>readOperations(c,env,Date.now()),cashback:c=>dailyCashback(c,env.CSA_KEY_ID,Date.now())})){
  let c;
  try{
   if(key==='operations'&&pool.options?.application_name==='sw_operations_readonly'){
    const started=Date.now();
    await read(pool);
    status.operationsMs=Date.now()-started;
    status.operations='ready';
    continue;
   }
   c=await pool.connect();
   await c.query('BEGIN READ ONLY');
   await c.query("SET LOCAL statement_timeout='4000ms';SET LOCAL jit=off");
   const started=Date.now(),result=await read(c);
   status[key+'Ms']=Date.now()-started;
   status[key]=key==='cashback'?(Number(result.rate)===500?'5_percent':'other_rate'):'ready';
  }catch(e){status[key]=/^[A-Z0-9]{5}$/.test(e.code)?e.code:'unavailable'}
  finally{if(c){await c.query('ROLLBACK').catch(()=>{});c.release()}}
 }
 console.info(JSON.stringify(status));
}
