// Read-only, account-scoped settled game payouts. No wallet values or contacts.
import {createHmac,timingSafeEqual} from 'node:crypto';
export const WINNERS_PATH='/api/csa/winners';
export function winnersProof(secret,timestamp,path){return createHmac('sha256',secret).update('superwin-public-winners-v1\n'+timestamp+'\nGET\n'+path).digest('hex');}
export function periodStart(period,now){
 if(period==='all')return new Date(0);
 const date=new Date(now+3*3600000);date.setUTCHours(0,0,0,0);
 if(period==='month')date.setUTCDate(1);
 if(period==='week')date.setUTCDate(date.getUTCDate()-6);
 return new Date(date.getTime()-3*3600000);
}
// A debit reversal can undo a credit. A credit reversal refunds a wager.
// Match an explicit receipt before considering the older round-only format.
export const WINNERS_SQL=`SELECT u.public_id::text AS public_id,c.game_id,c.round_id,
 sum(c.amount_minor)::text AS amount_minor,max(c.created_at) AS played_at
 FROM sw_csa.transactions c JOIN sw_rebuild.users u ON u.id=c.user_id
 JOIN sw_rebuild.transfers t ON t.id=c.transfer_id AND t.recipient=c.user_id
 AND t.amount=c.amount_minor AND t.kind='win'
 WHERE c.account_id=$1 AND c.currency='ETB' AND c.movement_type='credit'
 AND c.result_status='OK' AND NOT c.rollback AND c.amount_minor>0
 AND c.game_id IS NOT NULL AND c.round_id IS NOT NULL
 AND c.created_at >=$2 AND c.created_at <=$3 AND u.role='player' AND u.status='active'
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions reversed
 WHERE reversed.account_id=c.account_id AND reversed.player_id=c.player_id
 AND reversed.user_id=c.user_id AND reversed.currency=c.currency
 AND reversed.movement_type='debit' AND reversed.rollback AND reversed.result_status='OK'
 AND (reversed.original_transaction_id=c.transaction_id OR
      (reversed.original_transaction_id IS NULL AND reversed.round_id=c.round_id AND
       (reversed.game_id=c.game_id OR reversed.game_id IS NULL))))
 GROUP BY u.public_id,c.user_id,c.game_id,c.round_id
 ORDER BY sum(c.amount_minor) DESC,max(c.created_at) DESC,c.game_id LIMIT 10`;
// A round's eligible positive credits are an upper bound, never a payout.
// Only the original query authorizes a row for display. Avoid joining the
// whole transfer ledger when even the best omitted round cannot enter the
// top ten. Both parts of the proof use the same PostgreSQL statement snapshot.
const SHORTLIST_SQL = `SELECT ranked.* FROM (
 WITH possible AS MATERIALIZED (
  SELECT c.user_id,c.game_id,c.round_id,sum(c.amount_minor) AS ceiling, array_agg(c.transaction_id) AS ids
  FROM sw_csa.transactions c
  WHERE c.account_id=$1 AND c.currency='ETB' AND c.movement_type='credit'
   AND c.result_status='OK' AND NOT c.rollback AND c.amount_minor>0
   AND c.game_id IS NOT NULL AND c.round_id IS NOT NULL
   AND c.created_at >=$2 AND c.created_at <=$3
  GROUP BY c.user_id,c.game_id,c.round_id
  ORDER BY ceiling DESC LIMIT 64
 ), selected AS MATERIALIZED (
  SELECT x.transaction_id,x.user_id,x.game_id,x.round_id,x.account_id,x.currency,x.movement_type,
   x.amount_minor,x.created_at,x.rollback,x.result_status,x.transfer_id,x.player_id
  FROM possible p CROSS JOIN LATERAL unnest(p.ids) AS ids(id)
  JOIN sw_csa.transactions x ON x.account_id=$1 AND x.transaction_id=ids.id
 ), reversals AS MATERIALIZED (
  SELECT account_id,player_id,user_id,currency,game_id,round_id,original_transaction_id,rollback,result_status,movement_type FROM sw_csa.transactions
  WHERE account_id=$1 AND movement_type='debit' AND rollback AND result_status='OK'
 ), verified AS (
  ${WINNERS_SQL.replace('FROM sw_csa.transactions c JOIN','FROM selected c JOIN')
    .replace('FROM sw_csa.transactions reversed','FROM reversals reversed')}
 )
 SELECT verified.*, (SELECT min(ceiling)::text FROM possible HAVING count(*)=64) AS cutoff
 FROM verified ORDER BY verified.amount_minor::numeric DESC,verified.played_at DESC,verified.game_id
) ranked`;
async function lifetimeLeaders(client,args){
 const result=await client.query(SHORTLIST_SQL,args);
 if(!result.rows.length)return client.query(WINNERS_SQL,args);
 const cutoff=result.rows[0].cutoff;
 // Equality needs the complete tie-break, and missing/invalid transfers or
 // reversals may shrink the leaderboard. Never return an unproven subset.
 if(cutoff!=null&&(result.rows.length<10||BigInt(result.rows[9].amount_minor)<=BigInt(cutoff)))
  return client.query(WINNERS_SQL,args);
 return result;
}
// Produce both period views from one read-only snapshot. Large histories
// can take longer than the public request budget. Keep them off wallet pools.
const verifiedRounds=WINNERS_SQL.slice(0,WINNERS_SQL.lastIndexOf(' ORDER BY '));
// Share the full verification across both game rankings. Filter the weekly
// amount before summing split credits. Each eligible user/game/round is
// counted once, even if amounts tie or two public masks look identical.
const withWeek=verifiedRounds.replace('sum(c.amount_minor)::text AS amount_minor',
 'sum(c.amount_minor) FILTER (WHERE c.created_at >= $4) AS week_minor, sum(c.amount_minor) AS amount_minor');
const byGame=(period,column)=>`(SELECT '${period}' AS period, leaders.* FROM (
 SELECT DISTINCT ON (game_id) game_id,public_id,played_at,${column} AS amount_minor,
        count(*) OVER (PARTITION BY game_id) AS paid_rounds,
        max(played_at) OVER (PARTITION BY game_id) AS last_paid_at
 FROM verified WHERE ${column}>0
 ORDER BY game_id,${column} DESC,played_at DESC,public_id,round_id
) leaders ORDER BY paid_rounds DESC,amount_minor DESC,played_at DESC,game_id LIMIT 10)`;
// Never rescan the transactions table for every candidate reversal.
const gamesSQL=`WITH reversals AS MATERIALIZED (
 SELECT account_id,player_id,user_id,currency,game_id,round_id,original_transaction_id,rollback,result_status,movement_type
 FROM sw_csa.transactions WHERE account_id=$1 AND currency='ETB' AND movement_type='debit' AND rollback AND result_status='OK'
), verified AS MATERIALIZED (${withWeek.replace('FROM sw_csa.transactions reversed','FROM reversals reversed')})
 ${byGame('week','week_minor')} UNION ALL ${byGame('all','amount_minor')}
 ORDER BY period,paid_rounds DESC,amount_minor DESC,played_at DESC,game_id`;
const periodRanks=`(SELECT 'biggest' AS view_name,* FROM verified
 ORDER BY amount_minor::numeric DESC,played_at DESC,game_id,public_id,round_id LIMIT 10)
UNION ALL
(SELECT 'recent' AS view_name,* FROM verified
 ORDER BY played_at DESC,amount_minor::numeric DESC,game_id,public_id,round_id LIMIT 10)`;
const periodViewsSQL=`WITH verified AS MATERIALIZED (${verifiedRounds}) ${periodRanks}`;

// All eligible parts of a round must be checked, including older parts of
// a recent split win. A removed part can only reduce the sum and the latest
// timestamp. Use these bounds to avoid joining the entire period of transfers
// every refresh. Prove both rankings inside one snapshot at database precision.
const periodCandidatesSQL=`WITH possible AS MATERIALIZED (
 SELECT c.user_id,c.game_id,c.round_id,sum(c.amount_minor) AS ceiling,
        max(c.created_at) AS latest
 FROM sw_csa.transactions c
 WHERE c.account_id=$1 AND c.currency='ETB' AND c.movement_type='credit'
   AND c.result_status='OK' AND NOT c.rollback AND c.amount_minor>0
   AND c.game_id IS NOT NULL AND c.round_id IS NOT NULL
   AND c.created_at >=$2 AND c.created_at <=$3
 GROUP BY c.user_id,c.game_id,c.round_id
), high AS MATERIALIZED (
 SELECT user_id,game_id,round_id,ceiling FROM possible ORDER BY ceiling DESC LIMIT 64
), fresh AS MATERIALIZED (
 SELECT user_id,game_id,round_id,latest FROM possible ORDER BY latest DESC LIMIT 64
), candidates AS MATERIALIZED (
 SELECT user_id,game_id,round_id FROM high UNION SELECT user_id,game_id,round_id FROM fresh
), selected AS MATERIALIZED (
 SELECT x.* FROM candidates k CROSS JOIN LATERAL (
   SELECT c.* FROM sw_csa.transactions c WHERE c.account_id=$1 AND c.currency='ETB'
    AND c.user_id=k.user_id AND c.game_id=k.game_id AND c.round_id=k.round_id
    AND c.movement_type='credit' AND c.result_status='OK' AND NOT c.rollback
    AND c.amount_minor>0 AND c.created_at >=$2 AND c.created_at <=$3
   OFFSET 0
 ) x
), verified AS MATERIALIZED (
 ${verifiedRounds.replace('FROM sw_csa.transactions c JOIN','FROM selected c JOIN')}
), ranked AS MATERIALIZED (
 ${periodRanks}
), proof AS (
 SELECT (SELECT count(*)<64 FROM high) OR (
   (SELECT count(*)=10 AND min(amount_minor::numeric)>(SELECT min(ceiling) FROM high)
    FROM ranked WHERE view_name='biggest')
   AND (SELECT count(*)=10 AND min(played_at)>(SELECT min(latest) FROM fresh)
    FROM ranked WHERE view_name='recent')
 ) AS complete
)
SELECT ranked.*,proof.complete FROM ranked CROSS JOIN proof
ORDER BY view_name,
 CASE WHEN view_name='biggest' THEN amount_minor::numeric END DESC,
 played_at DESC,amount_minor::numeric DESC,game_id,public_id,round_id`;

// Apply the display minimum to the sum of verified parts, before ranking.
// The provisional sum is an upper bound. Filtering it also keeps small
// recent credits from displacing eligible rows in the shortlist.
export const DAILY_MIN_MINOR=100_000;
function dailySQL(sql){
 return sql.replaceAll('GROUP BY c.user_id,c.game_id,c.round_id',
    'GROUP BY c.user_id,c.game_id,c.round_id HAVING sum(c.amount_minor)>=$4')
   .replaceAll('GROUP BY u.public_id,c.user_id,c.game_id,c.round_id',
    'GROUP BY u.public_id,c.user_id,c.game_id,c.round_id HAVING sum(c.amount_minor)>=$4');
}
const dailyCandidatesSQL=dailySQL(periodCandidatesSQL), dailyViewsSQL=dailySQL(periodViewsSQL);
async function periodLeaders(client,args,daily){
 const result=await client.query(daily?dailyCandidatesSQL:periodCandidatesSQL,args);
 // Ties, reversals and ineligible candidates can leave either list
 // unproven. Fall back to the complete query for both views together.
 if(result.rows[0]?.complete!==true)return client.query(daily?dailyViewsSQL:periodViewsSQL,args);
 return result;
}

function publicView(period,order,rows,now){
 const winners=rows.flatMap(row=>{
  const amount=Number(row.amount_minor),id=String(row.public_id||''),at=new Date(row.played_at);
  if(!Number.isSafeInteger(amount)||amount<(period==='day'?DAILY_MIN_MINOR:1)||!/^\d{5,12}$/.test(id)||!Number.isFinite(at.getTime())||typeof row.game_id!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(row.game_id))return[];
  const item={player:id.slice(0,2)+'****'+id.slice(-3),game_id:row.game_id,amount_minor:amount,played_at:at.toISOString()};
  if(order==='games'){
   const count=Number(row.paid_rounds);
   if(!Number.isSafeInteger(count)||count<1)throw Error('INVALID_PAID_COUNT');
   item.paid_rounds=count;
   item.last_paid_at=new Date(row.last_paid_at).toISOString();
  }
  return [item];
 });
 return{currency:'ETB',period,...order==='biggest'?{}:{order},winners,updated_at:new Date(now).toISOString()};
}
export async function readGameRanks(pool,{accountId,now=Date.now()}){
 const client=await pool.connect();
 try{
  await client.query('BEGIN READ ONLY');
  await client.query("SET LOCAL statement_timeout='25s'; SET LOCAL lock_timeout='750ms'; SET LOCAL max_parallel_workers_per_gather=0; SET LOCAL jit=off; SET LOCAL join_collapse_limit=1; SET LOCAL enable_nestloop=off");
  const {rows}=await client.query(gamesSQL,[accountId,periodStart('all',now),new Date(now),periodStart('week',now)]);
  await client.query('COMMIT');
  return Object.fromEntries(['week','all'].map(period=>[period,publicView(period,'games',rows.filter(r=>r.period===period),now)]));
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
export async function readWinners(pool,{accountId,period,order='biggest',now=Date.now()}){
 const paired=(period==='day'||period==='month')&&order==='both';
 // Dedicated read-only pools apply limits at connection time. Each paired
 // ranking is one complete snapshot, independent of any wallet transaction.
 const single=paired&&['sw_day_readonly','sw_top_readonly'].includes(pool.options?.application_name);
 const monthly=paired&&period==='month';
 const client=await pool.connect();
 try{
  const historic=period==='week'||period==='all';
  if(!single){
  await client.query('BEGIN READ ONLY');await client.query(historic||monthly
   ? "SET LOCAL statement_timeout='45s'; SET LOCAL lock_timeout='750ms'; SET LOCAL max_parallel_workers_per_gather=0"
   : "SET LOCAL statement_timeout='2000ms'");
  if(period==='week')await client.query("SET LOCAL statement_timeout='20s'");
  if(paired)await client.query("SET LOCAL statement_timeout='15s'; SET LOCAL work_mem='48MB'; SET LOCAL max_parallel_workers_per_gather=0; SET LOCAL enable_hashagg=off");
  // Keep the canonical Player join ahead of transfer validation; independent
  // amount/recipient estimates otherwise create a repeated full-user loop.
  await client.query('SET LOCAL jit=off; SET LOCAL join_collapse_limit=1');
  }
  const query=order==='recent'?WINNERS_SQL.replace(
    'ORDER BY sum(c.amount_minor) DESC,max(c.created_at) DESC,c.game_id',
    'ORDER BY max(c.created_at) DESC,sum(c.amount_minor) DESC,c.game_id'
  ):WINNERS_SQL;
  const args=[accountId,periodStart(period,now),new Date(now)];
  const daily=period==='day';
  if(daily)args.push(DAILY_MIN_MINOR);
  const result=paired?await periodLeaders(client,args,daily)
    :historic&&order==='biggest'?await lifetimeLeaders(client,args)
    :await client.query(daily?dailySQL(query):query,args);
  if(!single)await client.query('COMMIT');
  const view=(order,rows)=>publicView(period,order,rows,now);
  if(paired)return Object.fromEntries(['biggest','recent'].map(name=>[name,view(name,result.rows.filter(r=>r.view_name===name))]));
  return view(order,result.rows);
 }catch(error){if(!single)await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
// All-time ranking uses a single, read-only report connection. Never delay
// a play or a settlement while a report is being produced.
export function historicReport({pool,accountId,now,log=()=>{},kind='all'}){
 let value=null,job=null,next=0,slot;
 const bucket=at=>+periodStart(kind==='all'?'all':'week',at);
 const prefix=kind==='all'?'sw_all_time':'sw_'+kind;
 function refresh(){
  const started=now();
  if(job || (slot===bucket(started)&&started<next))return job;
  slot=bucket(started);
  const work=kind==='games'?readGameRanks(pool,{accountId,now:started}):readWinners(pool,{accountId,period:kind,now:started});
  job=work.then(data=>{
   value=data; next=started+(kind==='week'?100000:300000);
   log({event:prefix+'_ready',rows:(kind==='games'?data.week:data).winners.length,ms:now()-started});
  },error=>{
   next=now()+120000;
   log({event:prefix+'_delayed',code:/^[A-Z0-9]{5}$/.test(error.code)?error.code:'OTHER'});
  }).finally(()=>{job=null;});
  return job;
 }
 return {refresh,read(period=kind){
  if(kind==='all')refresh();
  const data=kind==='games'?value?.[period]:value;
  const at=now(),updated=Date.parse(data?.updated_at);
  return data&&at>=updated&&at-updated<600000&&(period==='all'||bucket(updated)===bucket(at))?data:null;
 }};
}
export const allTimeReport=historicReport;
export function periodReport({pool,accountId,now,log=()=>{},period='month'}){
 let value=null,job=null,retryAt=0;
 const bucket=at=>+periodStart(period,at);
 function refresh(){
  if(job)return job;
  const started=now();
  if(started<retryAt)return;
  job=readWinners(pool,{accountId,period,order:'both',now:started}).then(views=>{
   if(bucket(started)!==bucket(now()))return;
   value={started,views};
   log({event:'sw_'+period+'_ready',rows:views.biggest.winners.length,ms:now()-started});
  },error=>{retryAt=now()+3000;log({event:'sw_'+period+'_delayed',code:/^[A-Z0-9]{5}$/.test(error.code)?error.code:'OTHER'});})
  .finally(()=>{job=null;});
  return job;
 }
 return {refresh,pending:()=>job,read(order){
  const at=now();
  return value&&bucket(at)===bucket(value.started)&&at>=value.started&&at-value.started<90000?value.views[order]:null;
 }};
}
export const monthlyReport=periodReport;

// One post-commit notification per burst. Never await reporting on the
// callback path. An in-flight snapshot may have missed the new commit.
export function dailyRefresh(reader,{schedule=setTimeout,now=Date.now}={}){
 let queued=false,next=0;
 return function notify(){
  if(queued)return;
  queued=true;
  schedule(async()=>{
   try{
    await reader.pending();
    queued=false;
    next=now()+1500;
    await reader.refresh();
   }catch{queued=false;}
  },Math.max(0,next-now()))?.unref?.();
 };
}
export function createWinnersReader({pool,env=process.env,now=Date.now}){
 const live=env===process.env && !!env.DATABASE_URL && !!env.CSA_KEY_ID && !!env.CSA_SECRET;
 const reportPool=live?new pool.constructor({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:60000,allowExitOnIdle:true,application_name:'sw_top_readonly',
 options:'-c default_transaction_read_only=on -c statement_timeout=15000ms -c lock_timeout=750ms -c work_mem=48MB -c max_parallel_workers_per_gather=0 -c enable_hashagg=off -c jit=off -c join_collapse_limit=1'}):pool;
 if(live)reportPool.on('error',()=>console.warn('sw_top_readonly_idle'));
 const report=allTimeReport({pool:reportPool,accountId:env.CSA_KEY_ID,now,log:live?e=>console.info(JSON.stringify(e)):undefined});
 const extra=kind=>historicReport({kind,pool:reportPool,accountId:env.CSA_KEY_ID,now,log:live?e=>console.info(JSON.stringify(e)):undefined});
 const week=extra('week'),games=extra('games');
 // One scheduled job per period. Neither Game nor Wallet connections are
 // used for reporting. Keep a validated snapshot during slow refreshes only
 // within its original 90-second window and local calendar bucket.
 const boards=new Map();
 if(live){
  for(const period of ['day','month']){
   const reader=periodReport({pool:period==='day'?pool:reportPool,period,accountId:env.CSA_KEY_ID,now,log:e=>console.info(JSON.stringify(e))});
   boards.set(period,reader);
   const tick=async()=>{
    await reader.refresh();
    const delay=reader.read('biggest')?(period==='day'?15000:38000):5000;
    setTimeout(tick,delay).unref();
   };
   void tick();
  }
 }
 const cache=new Map(),json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
 const handle=async request=>{
  const url=new URL(request.url);if(url.pathname!==WINNERS_PATH)return null;
  const period=url.searchParams.get('period')||'month',order=url.searchParams.get('order')||'biggest',timestamp=request.headers.get('x-sw-winners-time')||'',offered=request.headers.get('x-sw-winners-proof')||'',secret=env.CSA_SECRET;
  const historic=period==='all'||period==='week';
  if(request.method!=='GET'||!['day','month','week','all'].includes(period)||!(order==='biggest'||order===(historic?'games':'recent'))||
  [...url.searchParams.keys()].some(k=>!['period','order'].includes(k)||url.searchParams.getAll(k).length>1)||!secret||!env.CSA_KEY_ID||!/^\d{10,12}$/.test(timestamp)||Math.abs(now()/1000-Number(timestamp))>30||!/^[a-f0-9]{64}$/.test(offered)||!timingSafeEqual(Buffer.from(winnersProof(secret,timestamp,url.pathname+url.search)),Buffer.from(offered)))return json({error:'NOT_FOUND'},404);
  if(boards.has(period)){
   const reader=boards.get(period);
   if(!reader.read(order))await reader.refresh();
   const result=reader.read(order);
   return result?json(result):json({error:'WINNERS_UNAVAILABLE'},503);
  }
  if(historic){
   const source=order==='games'?games:period==='all'?report:week;
   if(source!==report&&!source.read(period))await source.refresh();
   const result=source.read(period);
   return result?json(result):json({error:'WINNERS_UNAVAILABLE'},503);
  }
  // The two daily tabs share one round verification and one read connection.
  // Never reuse yesterday's payout list after midnight in Addis Ababa.
  const at=now(),cacheKey=period==='day'?'day:both':period+':'+order;
  const since=+periodStart(period,at);let entry=cache.get(cacheKey);
  if(!entry||entry.since!==since||entry.until<=now()){
   entry={since,until:Infinity,promise:null};entry.promise=readWinners(pool,{accountId:env.CSA_KEY_ID,period,order:period==='day'?'both':order,now:at}).then(value=>{entry.until=now()+15000;return value;},error=>{if(cache.get(cacheKey)===entry)cache.delete(cacheKey);throw error;});cache.set(cacheKey,entry);
  }
  try{
   const result=await entry.promise;
   return json(period==='day'?result[order]:result);
  }catch{return json({error:'WINNERS_UNAVAILABLE'},503);}
 };
 const day=boards.get('day');
 handle.notify=day?dailyRefresh(day,{now}):()=>cache.delete('day:both');
 return handle;
}
