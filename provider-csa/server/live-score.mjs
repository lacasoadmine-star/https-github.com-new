// A ranked event is isolated from random draws, including during a rolling
// deployment. Only the existing double-entry wallet can move any funds.
import {createHash} from 'node:crypto';
import {ownerOK} from './win-time.mjs';
import {move} from './daily-tournaments.mjs';
import {drawPlan,prizeTable} from './draw-plan.mjs';

const grace=60000;
const reserve=id=>'live-score:'+id;
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status})};
const audit=(c,id,event,data)=>c.query('INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb)',[id,event,JSON.stringify(data)]);
const isKey=k=>typeof k==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(k);
export const scoreSchema=`
 CREATE TABLE IF NOT EXISTS sw_csa.live_score (
 id uuid PRIMARY KEY, account text NOT NULL, owner_id text NOT NULL, starts bigint NOT NULL,
 duration int NOT NULL, cycles int NOT NULL, total bigint NOT NULL CHECK(total>0),
 plan jsonb NOT NULL, fingerprint text NOT NULL, closed bigint);
 CREATE UNIQUE INDEX IF NOT EXISTS live_score_open ON sw_csa.live_score(account) WHERE closed IS NULL;
 CREATE TABLE IF NOT EXISTS sw_csa.live_score_period (
 event uuid REFERENCES sw_csa.live_score(id), period int NOT NULL, starts bigint NOT NULL,
 ends bigint NOT NULL, updated bigint, final boolean NOT NULL DEFAULT false,
 cancelled boolean NOT NULL DEFAULT false, board jsonb NOT NULL DEFAULT '[]',
 PRIMARY KEY(event,period), CHECK(ends>starts), CHECK(NOT cancelled OR final));
 CREATE TABLE IF NOT EXISTS sw_csa.live_score_due (
 event uuid, period int, position int CHECK(position>=0), recipient text NOT NULL,
 amount bigint NOT NULL CHECK(amount>0), paid bigint, transfer_id text UNIQUE, hold text,
 retry_ms bigint NOT NULL DEFAULT 0, PRIMARY KEY(event,period,position),
 UNIQUE(event,period,recipient), CHECK((paid IS NULL)=(transfer_id IS NULL)),
 FOREIGN KEY(event,period) REFERENCES sw_csa.live_score_period);
 CREATE INDEX IF NOT EXISTS live_score_due_pending ON sw_csa.live_score_due(retry_ms,period,position) WHERE paid IS NULL;
 CREATE INDEX IF NOT EXISTS live_score_notice ON sw_csa.live_score_due(recipient,paid DESC) WHERE paid IS NOT NULL AND position>0;
 CREATE TABLE IF NOT EXISTS sw_csa.live_score_leg (
 event uuid, period int, tx text, uid text NOT NULL, game text NOT NULL, round_id text NOT NULL,
 session_id text NOT NULL, stake bigint NOT NULL, credit bigint NOT NULL, at_time timestamptz NOT NULL,
 PRIMARY KEY(event,period,tx), FOREIGN KEY(event,period) REFERENCES sw_csa.live_score_period);`;

function bandList(values,bonuses){
 const out=[];
 values.forEach((n,i)=>{
  const bonus=bonuses.get(i+1)||0,prev=out.at(-1);
  if(prev&&prev[1]===n&&!bonus&&!prev[2])prev[0]=i+1;
  else out.push([i+1,n,bonus]);
 });
 return out;
}
// Each tier is [last inclusive place, base per player, bonus per player].
// Bonuses are assigned to single published places, inside the funded total.
export function scorePlan(b){
 if(!b||Object.keys(b).some(k=>!['action','currency','total','period','start','cycles','places','bonuses','bands','key','confirmed','fingerprint'].includes(k)))fail('INVALID_REQUEST');
 const {duration,cycles,total,count,pool,extra}=drawPlan(b);
 const bonuses=new Map(),bands=b.bands??[];
 if(!Array.isArray(b.bonuses)||!Array.isArray(bands)||b.bonuses.length+bands.length>100)fail('INVALID_RANGES');
 const valid=(x)=>Array.isArray(x)&&x.length===2&&Number.isSafeInteger(x[0])&&x[0]>0&&x[0]<=count&&typeof x[1]==='string'&&/^[1-9]\d{0,14}$/.test(x[1]);
 let left=pool;
 for(const pair of b.bonuses){
  if(!valid(pair)||bonuses.has(pair[0]))fail('INVALID_BONUS');
  left-=Number(pair[1]);
  if(left<count)fail('BONUS_OVER_BUDGET');
  bonuses.set(pair[0],Number(pair[1]));
 }
 const fixed=[];
 for(const pair of bands){
  if(!valid(pair)||pair[0]<=fixed.length)fail('INVALID_RANGES');
  while(fixed.length<pair[0])fixed.push(Number(pair[1]));
 }
 if(bands.length&&(extra||fixed.length!==count||fixed.reduce((s,x)=>s+BigInt(x),0n)!==BigInt(left)))fail('PRIZE_TOTAL_MISMATCH');
 const tiers=bandList(bands.length?fixed:prizeTable(left,count),bonuses);
 const higher=extra?bandList(prizeTable(left+1,count),bonuses):[];
 const plan={version:1,currency:'ETB',total,count,cycles,duration,start:b.start,pool,extra,tiers,higher};
 const fingerprint=createHash('sha256').update(JSON.stringify(plan)).digest('hex');
 return {...plan,fingerprint};
}

export async function manageScore(c,actor,account,method,params,b,now){
 if(!ownerOK(actor))fail('OWNER_ONLY',403);
 if(!account)fail('UNAVAILABLE',503);
 if(method==='GET'){
  if([...params.keys()].some(k=>!['section','from','after'].includes(k)))fail('INVALID_FILTER');
  const state=await readScore(c,account,null,params.get('from'),now,Number(params.get('after')||0));
  const balance=(await c.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[actor.id])).rows[0]?.balance;
  const open=(await c.query('SELECT id,starts,cycles,duration,total FROM sw_csa.live_score WHERE account=$1 AND owner_id=$2 AND closed IS NULL',[account,actor.id])).rows[0];
  return {...state,balance,open:open||null};
 }
 if(method!=='POST'||!b||params.size!==1)fail('INVALID_REQUEST');
 if(b.action==='cancel'){
  if(!isKey(b.key)||b.confirmed!==true)fail('CONFIRMATION_REQUIRED');
  const d=(await c.query('SELECT * FROM sw_csa.live_score WHERE account=$1 AND id=$2 AND owner_id=$3 FOR UPDATE',[account,b.key,actor.id])).rows[0];
  if(!d)fail('NOT_FOUND',404);
  if(d.closed)return {ok:true,id:d.id};
  // Protect prizes already offered to entrants. Only unstarted periods can be cancelled.
  const future=await c.query('UPDATE sw_csa.live_score_period SET final=true,cancelled=true,updated=$2 WHERE event=$1 AND starts>$2 AND NOT final RETURNING period',[d.id,now]);
  for(const {period} of future.rows){
   const amount=d.plan.pool+Number(period<=d.plan.extra);
   await c.query('INSERT INTO sw_csa.live_score_due(event,period,position,recipient,amount) VALUES($1,$2,0,$3,$4)',[d.id,period,d.owner_id,amount]);
  }
  await finish(c,d.id,now);
  if(future.rowCount)await audit(c,actor.id,'live_score_cancelled',{id:d.id,periods:future.rowCount});
  return {ok:true,id:d.id};
 }
 const plan=scorePlan(b);
 if(b.action==='preview')return plan;
 if(b.action!=='start'||b.confirmed!==true||!isKey(b.key)||b.fingerprint!==plan.fingerprint)fail('REVIEW_REQUIRED',409);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['live-draw:'+account]);
 const prior=(await c.query('SELECT owner_id,account,fingerprint FROM sw_csa.live_score WHERE id=$1',[b.key])).rows[0];
 if(prior){
  if(prior.account!==account||prior.owner_id!==actor.id||prior.fingerprint!==plan.fingerprint)fail('REQUEST_CONFLICT',409);
  return {ok:true,id:b.key,replayed:true};
 }
 if((await c.query('SELECT 1 FROM sw_csa.live_score WHERE account=$1 AND closed IS NULL UNION ALL SELECT 1 FROM sw_csa.live_draw WHERE account=$1 AND closed IS NULL',[account])).rowCount)fail('DRAW_ALREADY_OPEN',409);
 const start=plan.start==='now'?now:plan.start;
 if(start<now||start>now+366*86400000)fail('CHOOSE_FUTURE_TIME');
 await c.query(`INSERT INTO sw_csa.live_score(id,account,owner_id,starts,duration,cycles,total,plan,fingerprint)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[b.key,account,actor.id,start,plan.duration,plan.cycles,plan.total,JSON.stringify(plan),plan.fingerprint]);
 await c.query(`INSERT INTO sw_csa.live_score_period(event,period,starts,ends)
 SELECT $1,i,$2::bigint+(i-1)*$3::bigint,$2::bigint+i*$3::bigint FROM generate_series(1,$4::int) i`,[b.key,start,plan.duration,plan.cycles]);
 await c.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,0)',[reserve(b.key)]);
 const reason=await move(c,'ls-fund:'+b.key,actor.id,actor.id,reserve(b.key),plan.total,'tournament_fund');
 if(reason)fail(reason,409);
 await audit(c,actor.id,'live_score_funded',{id:b.key,start,total:plan.total,cycles:plan.cycles,fingerprint:plan.fingerprint});
 return {ok:true,id:b.key,replayed:false};
}
async function finish(c,id,now){
 await c.query('UPDATE sw_csa.live_score SET closed=$2 WHERE id=$1 AND closed IS NULL AND NOT EXISTS(SELECT FROM sw_csa.live_score_period WHERE event=$1 AND NOT final)',[id,now]);
}

// A short rolling overlap covers ordinary commit races. Reconcile the full
// period once at close from the immutable provider journal. No webhook writes
// or network calls are part of this worker.
const collect=`
 INSERT INTO sw_csa.live_score_leg(event,period,tx,uid,game,round_id,session_id,stake,credit,at_time)
 SELECT $1,$2,x.transaction_id,x.user_id,x.game_id,x.round_id,x.play_session_id::text,
 CASE WHEN x.movement_type='debit' THEN x.amount_minor ELSE 0 END,
 CASE WHEN x.movement_type='credit' THEN x.amount_minor ELSE 0 END,x.created_at
 FROM sw_csa.transactions x
 JOIN sw_csa.players p ON (p.account_id,p.player_id,p.currency,p.user_id)=(x.account_id,x.player_id,x.currency,x.user_id) AND p.enabled
 JOIN sw_csa.play_sessions s ON (s.id,s.account_id,s.user_id,s.player_id,s.game_id,s.currency)=
 (x.play_session_id,x.account_id,x.user_id,x.player_id,x.game_id,x.currency)
 JOIN sw_rebuild.transfers t ON t.id=x.transfer_id AND t.amount=x.amount_minor AND
 ((x.movement_type='debit' AND t.kind='bet' AND t.sender=x.user_id AND t.recipient='house'
   AND x.balance_before-x.balance_after=x.amount_minor AND x.created_at<$6)
 OR (x.movement_type='credit' AND t.kind='win' AND t.recipient=x.user_id AND t.sender='house'
   AND x.balance_after-x.balance_before=x.amount_minor))
 JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id=t.recipient AND l.delta=t.amount
 JOIN sw_rebuild.ledger h ON h.transfer_id=t.id AND h.wallet_id=t.sender AND h.delta=-t.amount
 WHERE x.account_id=$3 AND x.created_at>=$4 AND x.created_at<$5 AND x.currency='ETB'
 AND x.result_status='OK' AND NOT x.rollback AND x.amount_minor>0 AND length(trim(x.game_id))>0 AND length(trim(x.round_id))>0
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.result_status='OK' AND r.rollback AND r.original_transaction_id=x.transaction_id AND r.created_at<$5)
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.result_status='OK' AND r.rollback AND r.original_transaction_id IS NULL AND r.round_id=x.round_id
  AND (r.game_id=x.game_id OR r.game_id IS NULL) AND r.created_at<$5)
 ON CONFLICT DO NOTHING`;
const standings=`
 WITH rounds AS (
  SELECT uid,game,round_id,session_id,sum(stake) bet,sum(credit) returned,min(at_time) FILTER(WHERE stake>0) first_bet
  FROM sw_csa.live_score_leg WHERE event=$1 AND period=$2 GROUP BY uid,game,round_id,session_id
 ), scores AS (
  SELECT uid,min(first_bet) first_bet,sum(returned::numeric(60,24)/bet) score
  FROM rounds WHERE bet>0 GROUP BY uid
 )
 SELECT s.uid,CASE WHEN length(u.public_id::text)>3 THEN left(u.public_id::text,3)||'****' ELSE '****' END player,
 round(s.score,6)::text score,s.score>0 qualified FROM scores s JOIN sw_rebuild.users u ON u.id=s.uid
 WHERE u.role='player' AND u.status='active' ORDER BY s.score DESC,s.first_bet,s.uid`;

export async function scoreTick(c,account,now){
 const d=(await c.query(`SELECT d.id,d.plan,d.owner_id,p.period,p.starts,p.ends,p.updated
  FROM sw_csa.live_score d JOIN sw_csa.live_score_period p ON d.id=p.event
  WHERE d.account=$1 AND d.closed IS NULL AND NOT p.final AND p.starts<=$2 AND
   (p.updated IS NULL OR p.updated<=$2::bigint-3000 OR p.ends<=$3)
  ORDER BY p.updated NULLS FIRST,p.starts LIMIT 1 FOR UPDATE OF d,p SKIP LOCKED`,[account,now,now-grace])).rows[0];
 if(!d)return false;
 const {id,period,plan}=d,end=Number(d.ends),final=now>=end+grace,until=Math.min(now,end+grace);
 const key=[id,period],from=Math.max(+d.starts,final?0:Number(d.updated)-15000);
 const args=[...key,account,new Date(from),new Date(until)];
 if(final){
  await c.query("SET LOCAL statement_timeout='90s'; SET LOCAL work_mem='24MB'");
  await c.query('DELETE FROM sw_csa.live_score_leg WHERE event=$1 AND period=$2',key);
 }else if(d.updated){
  await c.query(`DELETE FROM sw_csa.live_score_leg a USING sw_csa.transactions x
   WHERE a.event=$1 AND a.period=$2 AND x.account_id=$3 AND x.created_at>=$4 AND x.created_at<$5
   AND x.rollback AND x.result_status='OK' AND x.currency='ETB' AND x.user_id=a.uid
   AND (x.original_transaction_id=a.tx OR (x.original_transaction_id IS NULL AND x.round_id=a.round_id AND (x.game_id=a.game OR x.game_id IS NULL)))`,args);
 }
 await c.query(collect,[...args,new Date(end)]);
 const board=(await c.query(standings,key)).rows;
 const tiers=period<=plan.extra?plan.higher:plan.tiers;
 const due=[];
 let left=BigInt(plan.pool)+BigInt(period<=plan.extra),idx=0;
 for(const [i,row] of board.entries()){
  while(tiers[idx]&&tiers[idx][0]<i+1)idx++;
  if(!tiers[idx]||!row.qualified)continue;
  const [,base,bonus]=tiers[idx];
  row.amount=String(BigInt(base)+BigInt(bonus));row.bonus=String(bonus);
  left-=BigInt(row.amount);
  due.push({position:i+1,recipient:row.uid,amount:row.amount});
 }
 if(left<0n)throw Error('PLAN_OVERFLOW');
 if(final){
  if(left)due.push({position:0,recipient:d.owner_id,amount:String(left)});
  await c.query(`INSERT INTO sw_csa.live_score_due(event,period,position,recipient,amount)
   SELECT $1,$2,position,recipient,amount FROM jsonb_to_recordset($3::jsonb) a(position int,recipient text,amount bigint)`,[...key,JSON.stringify(due)]);
  await audit(c,d.owner_id,'live_score_final',{id,period,participants:board.length,unclaimed:String(left)});
  await c.query('DELETE FROM sw_csa.live_score_leg WHERE event=$1 AND period=$2',key);
 }
 await c.query('UPDATE sw_csa.live_score_period SET updated=$3,final=$4,board=$5::jsonb WHERE event=$1 AND period=$2',[...key,now,final,JSON.stringify(board)]);
 if(final)await finish(c,id,now);
 return true;
}

export async function payScore(c,account,now){
 const a=(await c.query(`SELECT a.*,d.owner_id FROM sw_csa.live_score_due a JOIN sw_csa.live_score d ON d.id=a.event
  JOIN sw_csa.live_score_period p ON p.event=a.event AND p.period=a.period
  WHERE d.account=$1 AND p.final AND a.transfer_id IS NULL AND a.retry_ms<=$2
  ORDER BY a.retry_ms,a.period,a.position LIMIT 1 FOR UPDATE OF a SKIP LOCKED`,[account,now])).rows[0];
 if(!a)return false;
 const who=(await c.query('SELECT role,status FROM sw_rebuild.users WHERE id=$1 FOR SHARE',[a.recipient])).rows[0];
 const prize=a.position>0;
 const eligible=who?.status==='active'&&(prize?who.role==='player':who.role==='owner'&&a.owner_id===a.recipient);
 const id=['ls',a.event,a.period,a.position].join(':');
 const reason=eligible?await move(c,id,a.owner_id,reserve(a.event),a.recipient,a.amount,prize?'tournament_prize':'tournament_refund'):'ACCOUNT';
 const result=await c.query(`UPDATE sw_csa.live_score_due SET transfer_id=$4,paid=$5,hold=$6,retry_ms=$7
  WHERE event=$1 AND period=$2 AND position=$3 AND transfer_id IS NULL`,
  [a.event,a.period,a.position,reason?null:id,reason?null:now,reason,now+60000]);
 if(result.rowCount!==1)throw Error('AWARD_CONFLICT');
 return true;
}

export async function readScore(c,account,viewer,at,now,offset=0){
 if(!account)fail('UNAVAILABLE',503);
 if(at!==null&&!/^\d{13}$/.test(at)||!Number.isSafeInteger(offset)||offset<0||offset>10000000)fail('INVALID_FILTER');
 const periods=(await c.query(`SELECT p.starts,p.ends,p.period FROM sw_csa.live_score_period p
  JOIN sw_csa.live_score d ON d.id=p.event WHERE d.account=$1 AND NOT p.cancelled
  AND p.ends>=$2 ORDER BY p.starts`,[account,now-31*86400000])).rows;
 const result={currency:'ETB',periods,board:null,notice:null,now};
 if(!at){
  const draw=await randomResults(c,account,viewer,now,offset);
  if(draw&&(!periods.length||['Scheduled','Live'].includes(draw.status)||draw.open)){
   result.draw=draw;
   return result;
  }
 }
 if(!periods.length)return result;
 const start=at??periods.find(p=>+p.ends>now)?.starts??periods.at(-1).starts;
 if(!periods.some(p=>String(p.starts)===String(start)))fail('INVALID_FILTER');
 const p=(await c.query(`SELECT p.*,d.plan FROM sw_csa.live_score_period p JOIN sw_csa.live_score d ON d.id=p.event
  WHERE d.account=$1 AND p.starts=$2 AND NOT p.cancelled`,[account,start])).rows[0];
 if(!p)return result;
 const {plan,period}=p;
 const due=p.final?(await c.query(`SELECT position,amount,paid,hold IS NOT NULL held FROM sw_csa.live_score_due
  WHERE event=$1 AND period=$2`,[p.event,period])).rows:[];
 const statuses=new Map(due.map(a=>[a.position,a]));
 const view=(r,i)=>{
  const info=statuses.get(i+1);
  if(p.final&&r.amount!==info?.amount)throw Error('PRIZE_MISMATCH');
  return {position:i+1,player:r.player,score:r.score,amount:r.amount,bonus:r.bonus,
   yours:viewer!==null&&r.uid===viewer,paid:!!info?.paid,held:!!info?.held};
 };
 const index=viewer===null?-1:p.board.findIndex(x=>x.uid===viewer);
 const board={starts:p.starts,ends:p.ends,updated:p.updated,final:p.final,period,cycles:plan.cycles,
  status:p.final?'Final':now<p.starts?'Scheduled':now<p.ends?'Live':'Verifying',
  budget:String(plan.pool+Number(period<=plan.extra)),tiers:period<=plan.extra?plan.higher:plan.tiers,
  count:p.board.length,places:plan.count,offset,more:offset+100<p.board.length,
  mine:index<0?null:view(p.board[index],index),
  rows:p.board.slice(offset,offset+100).map((r,i)=>view(r,offset+i))};
 result.board=board;
 if(viewer!==null){
  result.notice=(await c.query(`SELECT a.position,a.amount,a.paid,p.starts FROM sw_csa.live_score_due a
   JOIN sw_csa.live_score d ON a.event=d.id JOIN sw_csa.live_score_period p ON p.event=a.event AND p.period=a.period
   WHERE d.account=$1 AND a.recipient=$2 AND a.position>0 AND a.paid>=$3 AND a.transfer_id IS NOT NULL
   ORDER BY a.paid DESC LIMIT 1`,[account,viewer,now-86400000])).rows[0]||null;
 }else{
  board.refund=statuses.get(0)||null;
  board.paid=due.filter(x=>x.position>0&&x.paid).length;
  board.held=due.filter(x=>x.position>0&&x.held).length;
 }
 return result;
}

// A draw started under the earlier random rules keeps its exact positions.
// Never turn an existing random selection into a score or another payment.
async function randomResults(c,account,viewer,now,offset){
 const d=(await c.query(`SELECT id,cycle,starts,duration,closed,stopped,winners,places FROM sw_csa.live_draw
  WHERE account=$1 AND (closed IS NULL OR closed>$2) ORDER BY closed IS NULL DESC,closed DESC LIMIT 1`,[account,now-86400000])).rows[0];
 if(!d||d.closed&&viewer===null)return null;
 if(viewer===null)return {open:true};
 const {rows}=await c.query(`SELECT a.position,a.amount,a.paid,a.chosen,a.recipient=$3 AS yours,
  CASE WHEN length(u.public_id::text)>3 THEN left(u.public_id::text,3)||'****' ELSE '****' END player
  FROM sw_csa.live_draw_awards a JOIN sw_rebuild.users u ON u.id=a.recipient AND u.role='player'
  WHERE a.draw=$1 AND a.cycle=$2 AND a.position>$4 ORDER BY a.position LIMIT 101`,[d.id,d.cycle,viewer,offset]);
 const mine=(await c.query(`SELECT a.position,a.amount,a.paid FROM sw_csa.live_draw_awards a
  WHERE a.draw=$1 AND a.cycle=$2 AND a.recipient=$3 AND a.position>0`,[d.id,d.cycle,viewer])).rows[0];
 const starts=+d.starts+(d.cycle-1)*d.duration;
 return {starts,ends:starts+d.duration,status:d.closed?(d.stopped?'Stopped':'Final'):now<starts?'Scheduled':'Live',
  count:d.winners,places:d.places,offset,more:rows.length>100,rows:rows.slice(0,100),mine:mine||null};
}
