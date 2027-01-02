import {drawPlan,prizeTable} from './draw-plan.mjs';
export {drawPlan,prizeTable};
import {scoreSchema,scoreTick,payScore} from './live-score.mjs';
// Voluntary Owner promotions. No provider callbacks, odds or game outcomes change.
import {randomInt} from 'node:crypto';
import {ownerOK} from './win-time.mjs';
import {move} from './daily-tournaments.mjs';

const HOUR=3600000, DELAY=8000;
const fail=(code,status=400)=>{throw Object.assign(Error(code),{status,code})};
const reserve=id=>'live-draw:'+id;
const audit=(c,owner,event,details)=>c.query('INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb)',[owner,event,JSON.stringify(details)]);
export const drawSchema=scoreSchema+`
 CREATE TABLE IF NOT EXISTS sw_csa.live_draw (
  id uuid PRIMARY KEY, account text NOT NULL, owner_id text NOT NULL, starts bigint NOT NULL, ends bigint NOT NULL,
  duration int NOT NULL CHECK(duration IN(3600000,86400000)), cycles int NOT NULL CHECK(cycles BETWEEN 1 AND 366),
  total bigint NOT NULL CHECK(total>0), allocated bigint NOT NULL DEFAULT 0 CHECK(allocated BETWEEN 0 AND total),
  spec jsonb NOT NULL, places int NOT NULL CHECK(places BETWEEN 1 AND 10000), prizes jsonb NOT NULL,
  cycle int NOT NULL DEFAULT 1, winners int NOT NULL DEFAULT 0,
  closed bigint, stopped boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(ends>starts), CHECK(winners BETWEEN 0 AND places));
 CREATE UNIQUE INDEX IF NOT EXISTS live_draw_open ON sw_csa.live_draw(account) WHERE closed IS NULL;
 CREATE TABLE IF NOT EXISTS sw_csa.live_draw_awards (
  draw uuid REFERENCES sw_csa.live_draw(id), cycle int NOT NULL, position int NOT NULL,
  recipient text NOT NULL, amount bigint NOT NULL CHECK(amount>0), tx text,
  chosen bigint NOT NULL, paid bigint, transfer_id text UNIQUE, hold text, retry_ms bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(draw,cycle,position), UNIQUE(draw,cycle,recipient),
  CHECK((position=0 AND cycle=0 AND tx IS NULL) OR (position>0 AND cycle>0 AND tx IS NOT NULL)),
  CHECK((paid IS NULL)=(transfer_id IS NULL)));
 CREATE INDEX IF NOT EXISTS live_draw_pending ON sw_csa.live_draw_awards(retry_ms,chosen) WHERE paid IS NULL;`;

const validKey=k=>typeof k==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(k);
const exact=(b,keys)=>{if(!b||typeof b!=='object'||Object.keys(b).some(k=>!keys.includes(k)))fail('INVALID_REQUEST')};
function ranges(list){
 const out=[];
 for(const [i,x] of list.entries()){
  if(out.length&&out.at(-1)[1]===x)out.at(-1)[0]=i+1;
  else out.push([i+1,x]);
 }
 return out;
}
async function close(c,d,now,stop){
 const left=BigInt(d.total)-BigInt(d.allocated);
 if(left<0n)throw Error('DRAW_BUDGET');
 if(left>0n)await c.query(`INSERT INTO sw_csa.live_draw_awards(draw,cycle,position,recipient,amount,chosen)
   VALUES($1,0,0,$2,$3,$4)`,[d.id,d.owner_id,String(left),now]);
 await c.query('UPDATE sw_csa.live_draw SET closed=$2,stopped=$3 WHERE id=$1 AND closed IS NULL',[d.id,now,stop]);
 await audit(c,d.owner_id,'live_draw_closed',{id:d.id,stop,allocated:String(d.allocated),unawarded:String(left)});
}

async function readState(c,account,owner,params,now){
 const key=params.get('q'),cycle=Number(params.get('from')||0),after=Number(params.get('after')||0);
 if(key&&!validKey(key)||!Number.isInteger(cycle)||cycle<0||cycle>366||!Number.isInteger(after)||after<0||after>=10000)fail('INVALID_FILTER');
 const schedules=(await c.query(`SELECT id,starts,ends,total,allocated,places,cycles,cycle,duration,closed,stopped
 FROM sw_csa.live_draw WHERE account=$1 AND owner_id=$2 ORDER BY closed IS NULL DESC, created_at DESC LIMIT 50`,[account,owner])).rows;
 const balance=(await c.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[owner])).rows[0]?.balance;
 const result={currency:'ETB',now,schedules,balance,draw:null};
 if(!schedules.length)return result;
 const d=key?schedules.find(p=>p.id===key):schedules[0];
 if(!d||cycle>d.cycle)fail('INVALID_DRAW');
 const n=cycle||d.cycle;
 const rows=(await c.query(`SELECT a.position,a.amount,a.chosen,a.paid,a.hold,
  CASE WHEN length(u.public_id::text)>3 THEN left(u.public_id::text,3)||'****' ELSE '****' END player
  FROM sw_csa.live_draw_awards a JOIN sw_rebuild.users u ON u.id=a.recipient
  WHERE a.draw=$1 AND a.cycle=$2 AND a.position>$3 ORDER BY a.position LIMIT 101`,[d.id,n,after])).rows;
 const stats=(await c.query(`SELECT count(*)::int winners, count(*) FILTER(WHERE paid IS NOT NULL)::int paid,
  coalesce(sum(amount) FILTER(WHERE paid IS NOT NULL),0)::text paid_total,count(*) FILTER(WHERE hold IS NOT NULL)::int held
  FROM sw_csa.live_draw_awards WHERE draw=$1 AND cycle=$2`,[d.id,n])).rows[0];
 const refund=(await c.query('SELECT amount,paid,hold FROM sw_csa.live_draw_awards WHERE draw=$1 AND cycle=0',[d.id])).rows[0]||null;
 const {prizes}=(await c.query('SELECT prizes FROM sw_csa.live_draw WHERE id=$1',[d.id])).rows[0];
 result.draw={...d,selected:n,stats,refund,more:rows.length>100,rows:rows.slice(0,100),tiers:ranges(n<=prizes.extra?prizes.second:prizes.first)};
 return result;
}
export async function manageDraw(c,actor,account,method,params,b,now){
 if(!ownerOK(actor))fail('OWNER_ONLY',403);
 if(!account)fail('UNAVAILABLE',503);
 if(method==='GET'){
  if(params.has('to'))fail('INVALID_FILTER');
  return readState(c,account,actor.id,params,now);
 }
 if(method!=='POST'||params.size!==1||!b)fail('INVALID_REQUEST');
 if(b.action==='stop'){
  exact(b,['action','id','confirmed']);
  if(b.confirmed!==true||!validKey(b.id))fail('CONFIRMATION_REQUIRED');
  const d=(await c.query('SELECT * FROM sw_csa.live_draw WHERE id=$1 AND account=$2 AND owner_id=$3 FOR UPDATE',[b.id,account,actor.id])).rows[0];
  if(!d)fail('INVALID_DRAW',404);
  if(!d.closed)await close(c,d,now,true);
  return {ok:true,id:d.id};
 }
 exact(b,['action','total','currency','start','period','cycles','places','key','confirmed']);
 const plan=drawPlan(b);
 const {duration,cycles,total,pool,count,prizes,second,extra,spec}=plan;
 if(b.action==='preview'){
  const top=Math.min(500,count),tail=count-top;
  return {currency:'ETB',total,cycles,count,extra,pool,tiers:ranges(prizes),higher:extra?ranges(second):[],
    scaled:pool<top*800000+tail*20000||pool+(extra?1:0)>top*3000000+tail*800000};
 }
 if(b.action!=='start'||b.confirmed!==true||!validKey(b.key))fail('CONFIRMATION_REQUIRED');
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['live-draw:'+account]);
 const previous=(await c.query('SELECT owner_id,account,spec=$2::jsonb same FROM sw_csa.live_draw WHERE id=$1',[b.key,JSON.stringify(spec)])).rows[0];
 if(previous){
  if(previous.owner_id!==actor.id||previous.account!==account||!previous.same)fail('REQUEST_CONFLICT',409);
  return {ok:true,id:b.key,replayed:true};
 }
 if((await c.query('SELECT 1 FROM sw_csa.live_draw WHERE account=$1 AND closed IS NULL UNION ALL SELECT 1 FROM sw_csa.live_score WHERE account=$1 AND closed IS NULL',[account])).rowCount)fail('DRAW_ALREADY_OPEN',409);
 const starts=b.start==='now'?now:b.start;
 if(starts<now||starts>now+366*24*HOUR)fail('CHOOSE_FUTURE_TIME');
 await c.query(`INSERT INTO sw_csa.live_draw(id,account,owner_id,starts,ends,duration,cycles,total,spec,places,prizes)
  VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11::jsonb)`,
  [b.key,account,actor.id,starts,starts+duration*cycles,duration,cycles,total,JSON.stringify(spec),count,
   JSON.stringify({first:prizes,second:extra?second:[],extra})]);
 await c.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,0)',[reserve(b.key)]);
 const reason=await move(c,'ld-fund:'+b.key,actor.id,actor.id,reserve(b.key),total,'tournament_fund');
 if(reason)fail(reason,409);
 await audit(c,actor.id,'live_draw_funded',{id:b.key,starts,...spec});
 return {ok:true,id:b.key,replayed:false};
}

// Only verified play while the campaign is live enters a draw. Match against
// the same signed wallet journal and canonical receipts as the round reports.
const receipt=`JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id
 AND p.currency='ETB' AND p.enabled AND p.user_id=x.user_id
 JOIN sw_rebuild.users u ON u.id=x.user_id AND u.role='player' AND u.status='active'
 JOIN sw_rebuild.transfers t ON t.id=x.transfer_id AND t.sender=x.user_id AND t.recipient='house'
 AND t.amount=x.amount_minor AND t.kind='bet'`;
const eligible=`x.currency='ETB' AND x.result_status='OK' AND NOT x.rollback AND x.amount_minor>0 AND x.movement_type='debit'
 AND length(trim(x.game_id))>0 AND length(trim(x.round_id))>0
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.result_status='OK' AND r.rollback AND r.original_transaction_id=x.transaction_id)
 AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
  AND r.result_status='OK' AND r.rollback AND r.original_transaction_id IS NULL AND r.movement_type='credit'
  AND r.round_id=x.round_id AND (r.game_id IS NULL OR r.game_id=x.game_id))`;

export async function drawTick(c,account,now,pick=randomInt){
 const d=(await c.query(`SELECT * FROM sw_csa.live_draw WHERE account=$1 AND closed IS NULL AND starts<=$2
  LIMIT 1 FOR UPDATE SKIP LOCKED`,[account,now])).rows[0];
 if(!d)return false;
 const start=Number(d.starts)+(d.cycle-1)*d.duration,end=start+d.duration;
 const at=Math.min(end,now-DELAY);
 if(at<=start)return true;
 const target=Math.min(d.places,1+Math.floor((at-start)*d.places/d.duration));
 const missing=target-d.winners;
 if(missing>0){
  // All distinct active accounts have the same probability, regardless of stake
  // size or number of bets. A second receipt never creates another ticket.
  const candidates=(await c.query(`SELECT DISTINCT ON (x.user_id) x.user_id,x.transaction_id
   FROM sw_csa.transactions x ${receipt}
   WHERE x.account_id=$1 AND x.created_at>=$2 AND x.created_at<$3 AND ${eligible}
   AND NOT EXISTS(SELECT 1 FROM sw_csa.live_draw_awards w
     WHERE w.draw=$4 AND w.cycle=$5 AND w.recipient=x.user_id)
   ORDER BY x.user_id,x.created_at DESC,x.transaction_id`,
   [account,new Date(Math.max(start,at-60000)),new Date(at),d.id,d.cycle])).rows;
  const count=Math.min(missing,candidates.length,100);
  const prizes=d.cycle<=d.prizes.extra?d.prizes.second:d.prizes.first;
  const awards=[];
  let remaining=BigInt(d.total)-BigInt(d.allocated);
  for(let i=0;i<count;i++){
   const index=i+pick(candidates.length-i);
   [candidates[i],candidates[index]]=[candidates[index],candidates[i]];
   const amount=prizes[d.winners++];
   remaining-=BigInt(amount);
   awards.push({pos:d.winners,recipient:candidates[i].user_id,tx:candidates[i].transaction_id,amount});
  }
  if(remaining<0n)throw Error('DRAW_OVERFLOW');
  if(count){
   await c.query(`INSERT INTO sw_csa.live_draw_awards(draw,cycle,position,recipient,amount,tx,chosen)
    SELECT $1,$2,pos,recipient,amount,tx,$3 FROM jsonb_to_recordset($4::jsonb) a(pos int,recipient text,amount bigint,tx text)`,
   [d.id,d.cycle,now,JSON.stringify(awards)]);
   d.allocated=String(BigInt(d.total)-remaining);
   await c.query('UPDATE sw_csa.live_draw SET winners=$2,allocated=$3 WHERE id=$1',[d.id,d.winners,d.allocated]);
  }
  if(count<missing&&candidates.length>count)return true;
 }
 if(at===end){
  if(d.cycle===d.cycles)await close(c,d,now,false);
  else await c.query('UPDATE sw_csa.live_draw SET cycle=cycle+1,winners=0 WHERE id=$1',[d.id]);
 }
 return true;
}

// Freeze the winner before crediting. A blocked account retains its own claim.
// Never make the wallet callback wait for a promotion query.
export async function payDraw(c,account,now){
 const a=(await c.query(`SELECT w.*,d.owner_id FROM sw_csa.live_draw_awards w JOIN sw_csa.live_draw d ON d.id=w.draw
  WHERE d.account=$1 AND w.paid IS NULL AND w.retry_ms<=$2
  ORDER BY w.retry_ms,w.chosen,w.position LIMIT 1 FOR UPDATE OF w SKIP LOCKED`,[account,now])).rows[0];
 if(!a)return false;
 const who=(await c.query('SELECT role,status FROM sw_rebuild.users WHERE id=$1 FOR SHARE',[a.recipient])).rows[0];
 const prize=a.position>0;
 const active=who?.status==='active'&&(prize?who.role==='player':who.role==='owner'&&a.owner_id===a.recipient);
 const id=['ld',a.draw,a.cycle,a.position].join(':');
 const reason=active?await move(c,id,a.owner_id,reserve(a.draw),a.recipient,a.amount,
  prize?'tournament_prize':'tournament_refund'):'ACCOUNT';
 const r=await c.query(`UPDATE sw_csa.live_draw_awards SET paid=$4,transfer_id=$5,hold=$6,retry_ms=$7
  WHERE draw=$1 AND cycle=$2 AND position=$3 AND paid IS NULL`,
 [a.draw,a.cycle,a.position,reason?null:now,reason?null:id,reason,now+60000]);
 if(r.rowCount!==1)throw Error('AWARD_CONFLICT');
 return true;
}

// Emit counts only. A posted receipt must match both ledger entries and its
// original prize. This check never creates, repairs or retries any transfer.
export async function drawHealth(c,account){
 const {rows:[counts]}=await c.query(`WITH latest AS (
  SELECT id FROM sw_csa.live_draw WHERE account=$1 ORDER BY created_at DESC LIMIT 1)
 SELECT count(*) FILTER(WHERE a.paid IS NULL AND a.hold IS NULL)::int pending,
  count(*) FILTER(WHERE a.hold IS NOT NULL)::int held,
  count(*) FILTER(WHERE a.paid IS NOT NULL)::int paid,
  count(*) FILTER(WHERE a.paid IS NOT NULL AND
   (t.amount=a.amount AND t.sender='live-draw:'||a.draw::text AND t.recipient=a.recipient
    AND t.kind=CASE WHEN a.position=0 THEN 'tournament_refund' ELSE 'tournament_prize' END
    AND l.delta=a.amount AND h.delta=-a.amount) IS NOT TRUE)::int mismatches
 FROM latest d JOIN sw_csa.live_draw_awards a ON d.id=a.draw
 LEFT JOIN sw_rebuild.transfers t ON t.id=a.transfer_id
 LEFT JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id=a.recipient
 LEFT JOIN sw_rebuild.ledger h ON h.transfer_id=t.id AND h.wallet_id=t.sender`,[account]);
 return counts;
}

export function startDraw(pool,account){
 let stopped=false,timer,ready=false,nextCheck=0;
 async function tx(fn){
  const c=await pool.connect();
  try{
   await c.query("BEGIN; SET LOCAL lock_timeout='900ms'; SET LOCAL statement_timeout='8s'; SET LOCAL jit=off; SET LOCAL max_parallel_workers_per_gather=0");
   const value=await fn(c,account,Date.now());
   await c.query('COMMIT');
   return value;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 }
 const warn=e=>console.warn(JSON.stringify({event:'live_draw_retry',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'ERROR'}));
 async function tick(){
  let delay=4000;
  try{
   if(!ready){
    await tx(async c=>{
     await c.query("SELECT pg_advisory_xact_lock(hashtextextended('sw:live-draw:1',0))");
     await c.query(drawSchema);
    });
    ready=true;
    console.info(JSON.stringify({event:'live_draw_ready'}));
   }
   if(await tx(drawTick).catch(warn))delay=1000;
   if(await tx(scoreTick).catch(warn))delay=Math.min(delay,3050);
   for(let i=0;i<20&&!stopped;i++){
    if(!await tx(payScore)&&!await tx(payDraw))break;
    if(i===19)delay=150;
   }
   if(Date.now()>=nextCheck){
    nextCheck=Date.now()+60000;
    console.info(JSON.stringify({event:'live_draw_receipts',...await tx(drawHealth)}));
   }
  }catch(e){warn(e)}
  if(!stopped)timer=setTimeout(tick,delay).unref();
 }
 if(account)timer=setTimeout(tick,5000).unref();
 return ()=>{stopped=true;clearTimeout(timer);void pool.end()};
}
