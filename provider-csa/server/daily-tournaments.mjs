// Promotional ETB awards from an explicitly funded reserve. Nothing here runs
// in the provider callback, opens a game or changes the result of a round.
import {ownerOK} from './win-time.mjs';
const DAY=86400000, GRACE=300000, MAX=9007199254740991n;
const localDay=ms=>new Date(ms+10800000).toISOString().slice(0,10);
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status})};
const audit=(c,id,event,details)=>c.query(
 'INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb)',
 [id,event,JSON.stringify(details)]);
export const dailySchema=`
 CREATE TABLE IF NOT EXISTS sw_csa.daily_race (
  account text NOT NULL, campaign uuid PRIMARY KEY, owner_id text NOT NULL,
  starts bigint NOT NULL, days int NOT NULL CHECK(days BETWEEN 1 AND 366),
  budget bigint NOT NULL CHECK(budget>0), tiers jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS sw_csa.daily_race_day (
  account text NOT NULL, starts bigint NOT NULL, campaign uuid NOT NULL REFERENCES sw_csa.daily_race,
  updated_ms bigint, board jsonb NOT NULL DEFAULT '[]', frozen boolean NOT NULL DEFAULT false,
  PRIMARY KEY(account,starts));
 CREATE TABLE IF NOT EXISTS sw_csa.daily_race_due (
  account text NOT NULL, starts bigint NOT NULL, position int NOT NULL CHECK(position>=0),
  recipient text NOT NULL, amount bigint NOT NULL CHECK(amount>0), transfer_id text UNIQUE,
  hold text, retry_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(account,starts,position), FOREIGN KEY(account,starts) REFERENCES sw_csa.daily_race_day);
 CREATE INDEX IF NOT EXISTS daily_race_unpaid ON sw_csa.daily_race_due(account,retry_ms)
  WHERE transfer_id IS NULL;`;

function minor(n){
 if(typeof n!=='string'||!/^([1-9]\d{0,15})$/.test(n)||BigInt(n)>MAX)fail('INVALID_ETB_AMOUNT');
 return BigInt(n);
}
export function reviewPlan(body){
 if(!body||body.confirmed!==true||body.currency!=='ETB'||body.action!=='fund-daily'||
    Object.keys(body).some(k=>!['confirmed','currency','action','key','date','days','budget','tiers','total'].includes(k)))
   fail('CONFIRMATION_REQUIRED');
 const {key,date,days,budget,tiers,total}=body;
 if(typeof key!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(key))fail('INVALID_REQUEST_KEY');
 const start=Date.parse(date+'T00:00:00+03:00');
 if(typeof date!=='string'||!Number.isFinite(start)||localDay(start)!==date||!Number.isInteger(days)||days<1||days>366)fail('INVALID_SCHEDULE');
 if(!Array.isArray(tiers)||!tiers.length||tiers.length>100)fail('INVALID_PLACES');
 let prev=0,sum=0n;
 // [last place inclusive, prize per player in minor units] starting at #1.
 for(const row of tiers){
  if(!Array.isArray(row)||row.length!==2||!Number.isInteger(row[0])||row[0]<=prev||row[0]>1000)fail('INVALID_PLACES');
  sum+=BigInt(row[0]-prev)*minor(row[1]);prev=row[0];
 }
 if(sum!==minor(budget)||sum*BigInt(days)!==minor(total))fail('CHECK_BUDGET');
 return {key,start,days,budget,tiers,total};
}
const reserve=key=>'daily-race:'+key;
export async function move(c,id,actor,from,to,amount,kind){
 // The existing wallet update trigger resolves sw_live_touch(text[]) in
 // sw_rebuild. Background award/refund workers have no portal search path.
 await c.query('SET LOCAL search_path=pg_catalog,sw_rebuild,public');
 const sum=BigInt(amount);
 const wallets=(await c.query('SELECT id,balance FROM sw_rebuild.wallets WHERE id IN ($1,$2) ORDER BY id FOR UPDATE',[from,to])).rows;
 if(wallets.length!==2||sum<=0n)return 'WALLET_UNAVAILABLE';
 const before=BigInt(wallets.find(w=>w.id===from).balance),after=BigInt(wallets.find(w=>w.id===to).balance)+sum;
 if(before<sum)return 'INSUFFICIENT_FUNDS';
 if(after>MAX)return 'BALANCE_LIMIT';
 if(kind!=='tournament_fund'){
  const limit=(await c.query('SELECT max_balance FROM sw_rebuild.account_limits WHERE user_id=$1 FOR SHARE',[to])).rows[0]?.max_balance;
  if(limit!=null&&after>BigInt(limit))return 'BALANCE_LIMIT';
 }
 const b=await c.query(`UPDATE sw_rebuild.wallets SET balance=balance+CASE WHEN id=$1 THEN -$3::bigint ELSE $3::bigint END
   WHERE id IN ($1,$2) RETURNING id,balance`,[from,to,amount]);
 if(b.rowCount!==2||BigInt(b.rows.find(w=>w.id===from).balance)!==before-sum||BigInt(b.rows.find(w=>w.id===to).balance)!==after)throw Error('BALANCE_MISMATCH');
 const t=await c.query(`INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes)
  VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,from,to,amount,kind,actor,id.startsWith('ls')?'Live score · ETB':id.startsWith('ld')?'Live draw · ETB':'Daily tournament · ETB']);
 const legs=await c.query('INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,-$4::bigint),($1,$3,$4::bigint)',[id,from,to,amount]);
 if(t.rowCount!==1||legs.rowCount!==2)throw Error('LEDGER_MISMATCH');
 return null;
}
export async function manageDaily(c,actor,account,method,body,now){
 if(!ownerOK(actor))fail('OWNER_ONLY',403);
 if(!account)fail('UNAVAILABLE',503);
 if(method==='GET'){
  const balance=(await c.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[actor.id])).rows[0]?.balance;
  const plans=(await c.query(`SELECT r.starts,r.days,r.budget,r.tiers,
    coalesce(sum(d.amount) FILTER(WHERE position>0 AND transfer_id IS NOT NULL),0)::text paid,
    coalesce(sum(d.amount) FILTER(WHERE position=0 AND transfer_id IS NOT NULL),0)::text refunded,
    count(*) FILTER(WHERE hold IS NOT NULL)::int held
   FROM sw_csa.daily_race r LEFT JOIN (sw_csa.daily_race_day s JOIN sw_csa.daily_race_due d0 USING(account,starts)) d
    ON d.campaign=r.campaign WHERE r.account=$1 AND r.owner_id=$2 GROUP BY r.campaign
    ORDER BY (r.starts+r.days::bigint*86400000>$3) DESC, abs(r.starts-$3) LIMIT 100`,[account,actor.id,now])).rows;
  return {currency:'ETB',balance,tomorrow:localDay(now+DAY),plans:plans.map(p=>({...p,date:localDay(Number(p.starts))}))};
 }
 if(method!=='POST')fail('INVALID_REQUEST');
 const {key,start,days,budget,tiers,total}=reviewPlan(body);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['daily-race:'+account]);
 const prior=(await c.query('SELECT * FROM sw_csa.daily_race WHERE campaign=$1',[key])).rows[0];
 if(prior){
  if(prior.owner_id!==actor.id||prior.account!==account||Number(prior.starts)!==start||prior.days!==days||
   String(prior.budget)!==budget||JSON.stringify(prior.tiers)!==JSON.stringify(tiers))fail('REQUEST_CONFLICT',409);
  return {ok:true,replayed:true,key};
 }
 if(start<=now||start>now+366*DAY)fail('FUTURE_DATE_REQUIRED');
 if((await c.query('SELECT 1 FROM sw_csa.daily_race_day WHERE account=$1 AND starts>=$2 AND starts<$3 LIMIT 1',[account,start,start+days*DAY])).rowCount)fail('DATES_ALREADY_FUNDED',409);
 await c.query('INSERT INTO sw_csa.daily_race(account,campaign,owner_id,starts,days,budget,tiers) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)',
   [account,key,actor.id,start,days,budget,JSON.stringify(tiers)]);
 await c.query(`INSERT INTO sw_csa.daily_race_day(account,starts,campaign)
   SELECT $1,$2::bigint+i::bigint*86400000,$3 FROM generate_series(0,$4::int-1) i`,[account,start,key,days]);
 await c.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,0)',[reserve(key)]);
 const reason=await move(c,'dt-fund:'+key,actor.id,actor.id,reserve(key),total,'tournament_fund');
 if(reason)fail(reason,409);
 await audit(c,actor.id,'daily_tournament_funded',{key,start,days,budget,tiers,total});
 return {ok:true,key,replayed:false};
}

// Sum returns and stakes within each paid round before dividing. Preserve numeric
// precision for ranking. Credits alone, reversed wagers and deposits never score.
const ranking=`
 WITH journal AS (
 SELECT x.user_id,x.player_id,x.game_id,x.round_id,x.created_at,x.amount_minor,x.movement_type
 FROM sw_csa.transactions x
 JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id AND p.user_id=x.user_id
   AND p.currency='ETB' AND p.enabled
 JOIN sw_rebuild.transfers t ON t.id=x.transfer_id AND t.amount=x.amount_minor AND
  ((x.movement_type='debit' AND t.kind='bet' AND t.sender=x.user_id AND t.recipient='house') OR
   (x.movement_type='credit' AND t.kind='win' AND t.sender='house' AND t.recipient=x.user_id))
 WHERE x.account_id=$1 AND x.created_at>=$2::timestamptz-interval '5 minutes' AND x.created_at<$4
 AND (x.created_at>=$2 OR x.movement_type='debit')
 AND x.currency='ETB' AND x.result_status='OK' AND NOT x.rollback AND x.amount_minor>0
 AND length(trim(x.game_id))>0 AND length(trim(x.round_id))>0
 AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.rollback AND r.result_status='OK' AND r.created_at<$4 AND r.original_transaction_id=x.transaction_id)
 AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.rollback AND r.result_status='OK' AND r.created_at<$4 AND r.original_transaction_id IS NULL
  AND r.round_id=x.round_id AND (r.game_id=x.game_id OR r.game_id IS NULL))
 ), rounds AS (
 SELECT user_id,player_id,game_id,round_id,
  min(created_at) FILTER(WHERE movement_type='debit') first_bet,
  sum(amount_minor) FILTER(WHERE movement_type='debit') bet,
  sum(amount_minor) FILTER(WHERE movement_type='credit') returned
 FROM journal GROUP BY user_id,player_id,game_id,round_id
 ), points AS (
 SELECT user_id,min(first_bet) first_bet,sum(coalesce(returned,0)::numeric(60,24)/bet) score
 FROM rounds WHERE bet>0 AND first_bet>=$2 AND first_bet<$3 GROUP BY user_id
 )
 SELECT p.user_id AS uid,CASE WHEN length(u.public_id::text)>3 THEN left(u.public_id::text,3)||'****' ELSE '****' END player,
 round(score,2)::text score FROM points p JOIN sw_rebuild.users u ON u.id=p.user_id AND u.role='player' AND u.status='active'
 WHERE p.score>0 ORDER BY p.score DESC,p.first_bet,p.user_id LIMIT $5`;
export async function refreshDaily(c,account,now){
 const plan=(await c.query(`SELECT d.*,r.tiers,r.budget,r.owner_id FROM sw_csa.daily_race_day d JOIN sw_csa.daily_race r USING(account,campaign)
  WHERE d.account=$1 AND NOT frozen AND d.starts<=$2 AND
  (updated_ms IS NULL OR updated_ms<=$2::bigint-60000 OR d.starts<=$3)
  ORDER BY d.starts LIMIT 1 FOR UPDATE OF d SKIP LOCKED`,[account,now,now-DAY-GRACE])).rows[0];
 if(!plan)return false;
 const start=Number(plan.starts),end=start+DAY,freeze=now>=end+GRACE;
 const board=(await c.query(ranking,[account,new Date(start),new Date(end),new Date(Math.min(now,end+GRACE)),plan.tiers.at(-1)[0]])).rows;
 let left=BigInt(plan.budget);
 const due=[];
 for(const [index,row] of board.entries()){
  row.prize=plan.tiers.find(([last])=>last>index)[1];
  left-=BigInt(row.prize);
  due.push({position:index+1,recipient:row.uid,amount:row.prize});
 }
 if(left<0n)throw Error('PRIZE_OVERFLOW');
 if(freeze){
  if(left>0n)due.push({position:0,recipient:plan.owner_id,amount:String(left)});
  await c.query(`INSERT INTO sw_csa.daily_race_due(account,starts,position,recipient,amount)
   SELECT $1,$2,position,recipient,amount FROM jsonb_to_recordset($3::jsonb) d(position int,recipient text,amount bigint)`,
   [account,start,JSON.stringify(due)]);
  await audit(c,plan.owner_id,'daily_tournament_closed',{key:plan.campaign,start,winners:board.length,unallocated:String(left)});
 }
 await c.query('UPDATE sw_csa.daily_race_day SET board=$3::jsonb,frozen=$4,updated_ms=$5 WHERE account=$1 AND starts=$2',
  [account,start,JSON.stringify(board),freeze,now]);
 return true;
}

// Final placements are immutable. Retry a held credit against its original
// recipient only. A missing wallet or balance limit never redirects the money.
export async function payDaily(c,account,now){
 const a=(await c.query(`SELECT q.*,d.campaign,r.owner_id FROM sw_csa.daily_race_due q
  JOIN sw_csa.daily_race_day d USING(account,starts) JOIN sw_csa.daily_race r ON r.campaign=d.campaign AND r.account=d.account
  WHERE q.account=$1 AND d.frozen AND q.transfer_id IS NULL AND q.retry_ms<=$2
  ORDER BY q.retry_ms,q.starts,q.position LIMIT 1 FOR UPDATE OF q SKIP LOCKED`,[account,now])).rows[0];
 if(!a)return false;
 const person=(await c.query('SELECT role,status FROM sw_rebuild.users WHERE id=$1 FOR SHARE',[a.recipient])).rows[0];
 const prize=a.position>0;
 const id=['dt',a.campaign,a.starts,a.position].join(':');
 const eligible=person?.status==='active'&&(prize?person.role==='player':person.role==='owner'&&a.owner_id===a.recipient);
 const reason=eligible?await move(c,id,a.owner_id,reserve(a.campaign),a.recipient,a.amount,
   prize?'tournament_prize':'tournament_refund'):'ACCOUNT';
 const result=await c.query(`UPDATE sw_csa.daily_race_due SET transfer_id=$4,hold=$5,retry_ms=$6
  WHERE account=$1 AND starts=$2 AND position=$3 AND transfer_id IS NULL`,
 [account,a.starts,a.position,reason?null:id,reason,now+300000]);
 if(result.rowCount!==1)throw Error('AWARD_CONFLICT');
 return true;
}

export async function readDaily(c,account,user,now,day){
 if(!account)fail('UNAVAILABLE',503);
 if(day!=null&&!/^\d{4}-\d{2}-\d{2}$/.test(day))fail('INVALID_DAY');
 const selected=day?Date.parse(day+'T00:00:00+03:00'):null;
 if(day&&(!Number.isFinite(selected)||localDay(selected)!==day))fail('INVALID_DAY');
 const dates=(await c.query(`SELECT starts FROM sw_csa.daily_race_day WHERE account=$1 AND starts>=$2
  ORDER BY starts`,[account,now-31*DAY])).rows.map(r=>Number(r.starts));
 const start=selected??dates.find(ms=>ms+DAY>now)??dates.at(-1);
 const result={today:localDay(now),dates:dates.map(localDay),currency:'ETB',day:null};
 if(!dates.includes(start))return result;
 const d=(await c.query(`SELECT d.board,d.frozen,d.updated_ms,r.budget,r.tiers FROM sw_csa.daily_race_day d
  JOIN sw_csa.daily_race r USING(account,campaign) WHERE d.account=$1 AND d.starts=$2`,[account,start])).rows[0];
 const paid=new Set(d.frozen?(await c.query('SELECT position FROM sw_csa.daily_race_due WHERE account=$1 AND starts=$2 AND transfer_id IS NOT NULL',[account,start])).rows.map(r=>r.position):[]);
 result.day={date:localDay(start),budget:d.budget,tiers:d.tiers,updated:d.updated_ms,
  status:d.frozen?'Final':now<start?'Scheduled':now<start+DAY?'Live':'Verifying',
  rows:d.board.map(({uid,player,score,prize},i)=>({player,score,prize,yours:uid===user,paid:paid.has(i+1)}))};
 return result;
}

export function startDaily(pool,account){
 let ready=false,stopped=false,timer;
 const transaction=async fn=>{
  const c=await pool.connect();
  try{
   await c.query("BEGIN; SET LOCAL lock_timeout='1200ms'; SET LOCAL statement_timeout='45s'; SET LOCAL max_parallel_workers_per_gather=0");
   const result=await fn(c,account,Date.now());
   await c.query('COMMIT');
   return result;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 };
 const tick=async()=>{
  let delay=20000;
  try{
   if(!ready){
    await transaction(async c=>{
     await c.query("SELECT pg_advisory_xact_lock(hashtextextended('sw:daily-race:1',0))");
     await c.query(dailySchema);
    });
    ready=true;
    console.info(JSON.stringify({event:'daily_tournaments_ready'}));
   }
   await transaction(refreshDaily);
   for(let i=0;i<20&&!stopped;i++){
    if(!await transaction(payDaily))break;
    if(i===19)delay=500;
   }
  }catch(e){console.warn(JSON.stringify({event:'daily_tournaments_retry',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'ERROR'}))}
  if(!stopped)timer=setTimeout(tick,delay).unref();
 };
 if(account)timer=setTimeout(tick,5000).unref();
 return ()=>{stopped=true;clearTimeout(timer);void pool.end()};
}
