// Owner-funded promotions use their own records. Never write provider outcomes.
import {randomInt,createHash} from 'node:crypto';
const fail=(code,status=400)=>{throw Object.assign(new Error(code),{code,status})};
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const ownerOK=a=>a?.role==='owner'&&a.status==='active'&&a.username==='lacaso'&&String(a.public_id)==='100002';
const ddl=`
CREATE TABLE IF NOT EXISTS sw_csa.win_time_v1(
 account text NOT NULL, campaign uuid NOT NULL, owner_id text NOT NULL, sequence int NOT NULL,
 starts bigint NOT NULL, ends bigint NOT NULL, prize bigint NOT NULL CHECK(prize BETWEEN 7000 AND 500000),
 budget bigint NOT NULL CHECK(budget>=prize AND budget%prize=0), floor_minor bigint NOT NULL CHECK(floor_minor>0),
 fingerprint text NOT NULL, state text NOT NULL CHECK(state IN ('scheduled','drawn','complete','cancelled')),
 entrants int, winners int, paid int NOT NULL DEFAULT 0, drawn_at timestamptz,
 PRIMARY KEY(account,campaign,sequence), CHECK(ends>starts), CHECK(winners*prize<=budget AND paid<=winners)
);
CREATE TABLE IF NOT EXISTS sw_csa.win_time_awards_v1(
 account text NOT NULL,campaign uuid NOT NULL,sequence int NOT NULL,recipient text NOT NULL,
 position int NOT NULL,transfer_id text UNIQUE,paid_at timestamptz,retry_at timestamptz NOT NULL DEFAULT now(),
 hold text,PRIMARY KEY(account,campaign,sequence,recipient),UNIQUE(account,campaign,sequence,position),
 FOREIGN KEY(account,campaign,sequence) REFERENCES sw_csa.win_time_v1(account,campaign,sequence)
);
CREATE INDEX IF NOT EXISTS win_time_unpaid_v1 ON sw_csa.win_time_awards_v1(account,retry_at) WHERE transfer_id IS NULL;
CREATE INDEX IF NOT EXISTS win_time_due_v1 ON sw_csa.win_time_v1(account,ends) WHERE state='scheduled';`;
export async function setupWinTime(c){
 await c.query("SET LOCAL lock_timeout='400ms'; SET LOCAL statement_timeout='4s'");
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended('sw:win-time:schema:v1',0))");
 await c.query(ddl);
}
const readFunds=async c=>BigInt((await c.query("SELECT balance FROM sw_rebuild.wallets WHERE id='house'")).rows[0].balance);
const audit=(c,owner,event,details)=>c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,$2,$1,$3::jsonb)",[owner,event,JSON.stringify(details)]);
export async function winTimeRequest(c,actor,account,body,now){
 if(!ownerOK(actor))fail('OWNER_ONLY',403);
 if(!account)fail('ACCOUNT_UNAVAILABLE',503);
 const scope=[account,actor.id];
 if(body===undefined){
  const rows=(await c.query(`SELECT campaign,sequence,starts,ends,prize,budget,floor_minor,state,entrants,winners,paid,
   (SELECT count(*)::int FROM sw_csa.win_time_awards_v1 a WHERE a.account=d.account AND a.campaign=d.campaign AND a.sequence=d.sequence AND a.hold IS NOT NULL AND a.transfer_id IS NULL) held
   FROM sw_csa.win_time_v1 d WHERE account=$1 AND owner_id=$2
   ORDER BY (state IN ('scheduled','drawn')) DESC,starts DESC LIMIT 24`,scope)).rows;
  return {currency:'ETB',owner:actor.id,at:now(),reserve:String(await readFunds(c)),rows};
 }
 if(!body||typeof body.key!=='string'||!uuid.test(body.key)||body.confirm!==true)fail('CONFIRM_REQUIRED');
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended('sw:win-time:'||$1,0))",[account]);
 const id=body.key,when=now();
 if(body.operation==='cancel'){
  const rows=(await c.query(`SELECT * FROM sw_csa.win_time_v1 WHERE account=$1 AND owner_id=$2 AND campaign=$3 ORDER BY sequence FOR UPDATE`,[...scope,id])).rows;
  if(!rows.length)fail('UNKNOWN_CAMPAIGN',404);
  if(rows.every(d=>d.state==='cancelled'))return {ok:true,replayed:true};
  if(rows.some(d=>d.state!=='scheduled'||Number(d.starts)<=when))fail('ALREADY_STARTED',409);
  await c.query("UPDATE sw_csa.win_time_v1 SET state='cancelled' WHERE account=$1 AND owner_id=$2 AND campaign=$3",[...scope,id]);
  await audit(c,actor.id,'win_time_cancelled',{id});
  return {ok:true};
 }
 const {start,minutes,rounds,prize,budget,floor}=body;
 if(body.operation!=='schedule'||Object.keys(body).some(k=>!['key','operation','confirm','start','minutes','rounds','prize','budget','floor'].includes(k))||
 ![start,minutes,rounds,prize,budget,floor].every(Number.isSafeInteger)||start%60000||minutes<1||minutes>1440||
 rounds<1||rounds>12||prize<7000||prize>500000||budget<prize||budget%prize||floor<1||!Number.isSafeInteger(budget*rounds+floor))fail('INVALID_PLAN');
 const fingerprint=createHash('sha256').update(JSON.stringify([actor.id,start,minutes,rounds,prize,budget,floor])).digest('hex');
 const prior=(await c.query("SELECT fingerprint FROM sw_csa.win_time_v1 WHERE account=$1 AND campaign=$2 LIMIT 1",[account,id])).rows[0];
 if(prior){if(prior.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);return {ok:true,replayed:true}}
 if(start<when+60000||start>when+30*86400000)fail('INVALID_START');
 if((await c.query("SELECT 1 FROM sw_csa.win_time_v1 WHERE account=$1 AND state IN ('scheduled','drawn') LIMIT 1",[account])).rowCount)fail('PLAN_IN_PROGRESS',409);
 if(await readFunds(c)<BigInt(budget*rounds+floor))fail('RESERVE_TOO_LOW',409);
 for(let i=0;i<rounds;i++)await c.query(`INSERT INTO sw_csa.win_time_v1(account,campaign,owner_id,sequence,starts,ends,prize,budget,floor_minor,fingerprint,state)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'scheduled')`,[account,id,actor.id,i+1,start+i*minutes*60000,start+(i+1)*minutes*60000,prize,budget,floor,fingerprint]);
 await audit(c,actor.id,'win_time_scheduled',{id,start,minutes,rounds,prize,budget,floor});
 return {ok:true};
}

// One distinct active player per draw. Only posted, non-reversed real ETB stakes.
// Allow one minute after closing for in-flight reversals before drawing.
export async function drawWinTime(c,account,now){
 const d=(await c.query(`SELECT * FROM sw_csa.win_time_v1 WHERE account=$1 AND state='scheduled' AND ends <= $2
 ORDER BY ends LIMIT 1 FOR UPDATE SKIP LOCKED`,[account,now-60000])).rows[0];
 if(!d)return false;
 const entrants=(await c.query(`SELECT DISTINCT x.user_id FROM sw_csa.transactions x
 JOIN sw_rebuild.users u ON u.id=x.user_id AND u.role='player' AND u.status='active'
 JOIN sw_csa.players p ON p.user_id=x.user_id AND p.account_id=x.account_id AND p.player_id=x.player_id AND p.enabled AND p.currency='ETB'
 WHERE x.account_id=$1 AND x.currency='ETB' AND x.result_status='OK' AND x.movement_type='debit' AND NOT x.rollback
 AND x.amount_minor>0 AND x.transfer_id IS NOT NULL AND x.game_id IS NOT NULL AND x.round_id IS NOT NULL
 AND x.created_at >= $2 AND x.created_at < $3 AND NOT EXISTS(
 SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
 AND r.rollback AND r.result_status='OK' AND (r.original_transaction_id=x.transaction_id OR
 (r.original_transaction_id IS NULL AND r.movement_type='credit' AND r.round_id=x.round_id AND (r.game_id=x.game_id OR r.game_id IS NULL))))`,
 [account,new Date(Number(d.starts)),new Date(Number(d.ends))])).rows.map(r=>r.user_id);
 const n=Math.min(entrants.length,Number(BigInt(d.budget)/BigInt(d.prize)));
 for(let i=0;i<n;i++){const j=randomInt(i,entrants.length);[entrants[i],entrants[j]]=[entrants[j],entrants[i]]}
 const key=[account,d.campaign,d.sequence];
 await c.query(`INSERT INTO sw_csa.win_time_awards_v1(account,campaign,sequence,recipient,position)
 SELECT $1,$2,$3,who,pos FROM unnest($4::text[]) WITH ORDINALITY AS a(who,pos)`,[...key,entrants.slice(0,n)]);
 await c.query(`UPDATE sw_csa.win_time_v1 SET state=$4,entrants=$5,winners=$6,drawn_at=now() WHERE account=$1 AND campaign=$2 AND sequence=$3`,[...key,n?'drawn':'complete',entrants.length,n]);
 await audit(c,d.owner_id,'win_time_drawn',{id:d.campaign,sequence:d.sequence,entrants:entrants.length,winners:n});
 return true;
}
// Selection is durable before payment. A retry can pay only the same recipient.
export async function payWinTime(c,account){
 const a=(await c.query(`SELECT a.*,d.owner_id,d.prize,d.floor_minor FROM sw_csa.win_time_awards_v1 a
 JOIN sw_csa.win_time_v1 d USING(account,campaign,sequence) WHERE a.account=$1 AND d.state='drawn'
 AND a.transfer_id IS NULL AND a.retry_at<=now() ORDER BY a.retry_at,a.position LIMIT 1 FOR UPDATE OF a SKIP LOCKED`,[account])).rows[0];
 if(!a)return false;
 const args=[account,a.campaign,a.sequence,a.recipient];
 const id='win-time:'+a.campaign+':'+a.sequence+':'+a.position;
 const amount=BigInt(a.prize);
 async function hold(reason){
  await c.query(`UPDATE sw_csa.win_time_awards_v1 SET hold=$5,retry_at=now()+interval '1 minute'
    WHERE account=$1 AND campaign=$2 AND sequence=$3 AND recipient=$4`,[...args,reason]);
  return true;
 }
 const user=(await c.query("SELECT status,role FROM sw_rebuild.users WHERE id=$1 FOR SHARE",[a.recipient])).rows[0];
 if(user?.role!=='player'||user.status!=='active')return hold('ACCOUNT');
 const wallets=(await c.query("SELECT id,balance FROM sw_rebuild.wallets WHERE id IN('house',$1) ORDER BY id FOR UPDATE",[a.recipient])).rows;
 if(wallets.length!==2)return hold('WALLET');
 const before=BigInt(wallets.find(w=>w.id===a.recipient).balance);
 const reserve=BigInt(wallets.find(w=>w.id==='house').balance);
 if(reserve-amount<BigInt(a.floor_minor))return hold('RESERVE');
 const limit=(await c.query('SELECT max_balance FROM sw_rebuild.account_limits WHERE user_id=$1',[a.recipient])).rows[0]?.max_balance;
 if(before+amount>BigInt(Number.MAX_SAFE_INTEGER)||(limit!=null&&before+amount>BigInt(limit)))return hold('BALANCE_LIMIT');
 const balances=await c.query(`UPDATE sw_rebuild.wallets SET balance=balance+CASE WHEN id='house' THEN -$2::bigint ELSE $2::bigint END
 WHERE id IN('house',$1) RETURNING id,balance`,[a.recipient,a.prize]);
 if(balances.rowCount!==2||BigInt(balances.rows.find(w=>w.id==='house').balance)!==reserve-amount||
 BigInt(balances.rows.find(w=>w.id===a.recipient).balance)!==before+amount)throw Error('WIN_TIME_BALANCE');
 await c.query(`INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes)
 VALUES($1,'house',$2,$3,'win_time_bonus',$4,'Win Time promotional award')`,[id,a.recipient,a.prize,a.owner_id]);
 const legs=await c.query(`INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,'house',-$3::bigint),($1,$2,$3::bigint)`,[id,a.recipient,a.prize]);
 if(legs.rowCount!==2)throw Error('WIN_TIME_LEDGER');
 await c.query(`INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)`,[id,a.recipient,'Win Time bonus · +'+(Number(amount)/100).toFixed(2)+' ETB']);
 await c.query(`UPDATE sw_csa.win_time_awards_v1 SET transfer_id=$5,paid_at=now(),hold=NULL WHERE account=$1 AND campaign=$2 AND sequence=$3 AND recipient=$4`,[...args,id]);
 const done=await c.query(`UPDATE sw_csa.win_time_v1 SET paid=paid+1,state=CASE WHEN paid+1=winners THEN 'complete' ELSE 'drawn' END
 WHERE account=$1 AND campaign=$2 AND sequence=$3 AND paid<winners`,args.slice(0,3));
 if(done.rowCount!==1)throw Error('WIN_TIME_COUNT');
 return true;
}
export function startWinTime(pool,account){
 let stopping=false,ready=false,timer;
 async function atomic(fn){
  const c=await pool.connect();
  try{
   await c.query('BEGIN');
   await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL lock_timeout='150ms'; SET LOCAL statement_timeout='5s'; SET LOCAL jit=off");
   if(fn===drawWinTime)await c.query("SET LOCAL statement_timeout='30s'");
   const result=await fn(c,account,Date.now());
   await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 }
 async function tick(){
  if(stopping)return;
  let delay=15000;
  try{
   if(!account)throw Error('NO_ACCOUNT');
   if(!ready){
    await atomic(setupWinTime);ready=true;
    console.info(JSON.stringify({event:'win_time_ready',autoSchedule:false}));
   }
   const draw=await atomic(drawWinTime);
   if(!stopping&&await atomic(payWinTime))delay=250;
   else if(draw)delay=1000;
  }catch(e){
   console.warn(JSON.stringify({event:'win_time_deferred',code:/^[0-9A-Z]{5}$/.test(e.code||'')?e.code:'RETRY'}));
  }
  if(!stopping)timer=setTimeout(tick,delay).unref();
 }
 timer=setTimeout(tick,5000).unref();
 return ()=>{stopping=true;clearTimeout(timer);void pool.end()};
}
