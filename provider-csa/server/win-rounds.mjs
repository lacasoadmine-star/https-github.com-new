// Per-round promotions read the COMMITTED provider journal on a separate connection.
// There is no callback hook and no access to the game outcome generator.
import {randomInt} from 'node:crypto';

export const roundSchema = `
CREATE TABLE IF NOT EXISTS sw_csa.win_round_plan (
 account text NOT NULL, campaign uuid NOT NULL, owner_id text NOT NULL,
 starts bigint NOT NULL, ends bigint NOT NULL CHECK(ends>starts),
 prize bigint NOT NULL CHECK(prize BETWEEN 7000 AND 500000),
 budget bigint NOT NULL CHECK(budget>=prize AND budget%prize=0),
 floor_minor bigint NOT NULL CHECK(floor_minor>0), one_in int NOT NULL CHECK(one_in BETWEEN 2 AND 1000000),
 fingerprint text NOT NULL, state text NOT NULL DEFAULT 'scheduled' CHECK(state IN ('scheduled','drawn','complete','cancelled')),
 through_ms bigint NOT NULL CHECK(through_ms BETWEEN starts AND ends),
 entrants int NOT NULL DEFAULT 0, winners int NOT NULL DEFAULT 0, paid int NOT NULL DEFAULT 0,
 PRIMARY KEY(account,campaign), CHECK(0<=paid AND paid<=winners AND winners<=entrants AND winners*prize<=budget)
);
CREATE TABLE IF NOT EXISTS sw_csa.win_round_trial (
 account text NOT NULL, campaign uuid NOT NULL, recipient text NOT NULL, game_id text NOT NULL,
 round_id text NOT NULL, transaction_id text NOT NULL, position int NOT NULL, roll int NOT NULL CHECK(roll>=0),
 voided boolean NOT NULL DEFAULT false, transfer_id text UNIQUE, paid_at timestamptz,
 retry_at timestamptz NOT NULL DEFAULT now(), hold text,
 PRIMARY KEY(account,campaign,position), UNIQUE(account,campaign,recipient,game_id,round_id),
 FOREIGN KEY(account,campaign) REFERENCES sw_csa.win_round_plan(account,campaign),
 CHECK(transfer_id IS NULL OR (roll=0 AND NOT voided))
);
CREATE INDEX IF NOT EXISTS win_round_pending ON sw_csa.win_round_trial(account,retry_at,position)
 WHERE roll=0 AND transfer_id IS NULL AND NOT voided;`;

// Build only lightweight indexes online. No locks on the provider write path.
export async function prepareRoundIndexes(pool){
 const c=await pool.connect();
 try{
  await c.query("SET lock_timeout='3s'; SET statement_timeout='8min'; SET max_parallel_maintenance_workers=0");
  if(!(await c.query("SELECT pg_try_advisory_lock(hashtextextended('sw:round-index',0)) ok")).rows[0].ok)return false;
  for(const [name,def] of [
   ['win_round_time_brin','USING brin(created_at) WITH (pages_per_range=32)'],
   ['win_round_cancel','(account_id,player_id,round_id) WHERE rollback AND result_status=\'OK\' AND original_transaction_id IS NULL']
  ]){
   const check=async()=> (await c.query("SELECT indisvalid AND indisready ok FROM pg_index WHERE indexrelid=to_regclass($1) AND indrelid='sw_csa.transactions'::regclass",['sw_csa.'+name])).rows[0];
   if(!(await check()))await c.query('CREATE INDEX CONCURRENTLY IF NOT EXISTS '+name+' ON sw_csa.transactions '+def);
   if(!(await check())?.ok)throw Error('ROUND_INDEX_UNAVAILABLE');
  }
  return true;
 }finally{c.release(true)}
}

const notReversed=`NOT EXISTS (
 SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
 AND r.result_status='OK' AND r.rollback AND r.original_transaction_id=x.transaction_id
) AND NOT EXISTS (
 SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id AND r.player_id=x.player_id
 AND r.result_status='OK' AND r.rollback AND r.original_transaction_id IS NULL AND r.movement_type='credit'
 AND r.round_id=x.round_id AND (r.game_id=x.game_id OR r.game_id IS NULL)
)`;

// A cursor and trial records commit together. Limit both catch-up time and batch size.
// The provider transaction deadline is 6 seconds. Wait 8s for posting and initial reversals.
export async function scanRounds(c,account,now,pick=randomInt){
 const d=(await c.query(`SELECT * FROM sw_csa.win_round_plan WHERE account=$1 AND state='scheduled'
 AND starts<=$2 ORDER BY starts LIMIT 1 FOR UPDATE SKIP LOCKED`,[account,now+15000])).rows[0];
 if(!d)return false;
 const from=Number(d.through_ms),until=Math.min(Number(d.ends),now-8000,from+60000);
 if(until<=from)return true;
 const args=[account,d.campaign];
 const rows=(await c.query(`SELECT x.user_id,x.game_id,x.round_id,x.transaction_id
 FROM sw_csa.transactions x
 JOIN sw_rebuild.users u ON u.id=x.user_id AND u.role='player' AND u.status='active'
 JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id AND p.user_id=x.user_id AND p.enabled AND p.currency='ETB'
 WHERE x.account_id=$1 AND x.created_at>=$3 AND x.created_at<$4 AND x.result_status='OK' AND x.currency='ETB'
 AND x.transfer_id IS NOT NULL AND x.amount_minor>0 AND x.movement_type='debit' AND NOT x.rollback
 AND EXISTS(SELECT 1 FROM sw_rebuild.transfers b WHERE b.id=x.transfer_id AND b.sender=x.user_id
   AND b.recipient='house' AND b.kind='bet' AND b.amount=x.amount_minor)
 AND x.game_id<>'' AND x.round_id<>'' AND ${notReversed}
 AND NOT EXISTS(SELECT 1 FROM sw_csa.win_round_trial t WHERE t.account=$1 AND t.campaign=$2
 AND t.recipient=x.user_id AND t.game_id=x.game_id AND t.round_id=x.round_id)
 ORDER BY x.created_at,x.transaction_id LIMIT 512`,[...args,new Date(from),new Date(until)])).rows;
 const limit=Number(BigInt(d.budget)/BigInt(d.prize));
 const batch=[],seen=new Set();
 let wins=d.winners;
 for(const r of rows){
  const key=JSON.stringify([r.user_id,r.game_id,r.round_id]);
  if(seen.has(key))continue;
  seen.add(key);
  const roll=pick(d.one_in);
  batch.push({...r,roll,position:d.entrants+batch.length+1});
  if(roll===0&&++wins===limit)break;
 }
 if(batch.length){
  const inserted=await c.query(`INSERT INTO sw_csa.win_round_trial(account,campaign,recipient,game_id,round_id,transaction_id,position,roll)
    SELECT $1,$2,user_id,game_id,round_id,transaction_id,position,roll FROM jsonb_to_recordset($3)
    AS t(user_id text,game_id text,round_id text,transaction_id text,position int,roll int)`,[...args,JSON.stringify(batch)]);
  if(inserted.rowCount!==batch.length)throw Error('TRIAL_COUNT');
 }
 const through=wins===limit||rows.length===512?from:until;
 const closed=wins===limit||through===Number(d.ends);
 await c.query(`UPDATE sw_csa.win_round_plan SET entrants=entrants+$3,winners=$4,through_ms=$5,state=$6
  WHERE account=$1 AND campaign=$2`,[...args,batch.length,wins,through,closed?(wins===d.paid?'complete':'drawn'):'scheduled']);
 return !closed;
}

export async function payRound(c,account,credit){
 const a=(await c.query(`SELECT t.*,d.owner_id,d.prize,d.floor_minor,d.through_ms,d.ends
 FROM sw_csa.win_round_trial t JOIN sw_csa.win_round_plan d USING(account,campaign)
 WHERE t.account=$1 AND t.roll=0 AND NOT t.voided AND t.transfer_id IS NULL AND t.retry_at<=now()
 AND d.state IN ('scheduled','drawn') ORDER BY t.retry_at,t.position LIMIT 1 FOR UPDATE OF d,t SKIP LOCKED`,[account])).rows[0];
 if(!a)return false;
 const key=[account,a.campaign,a.position];
 const valid=(await c.query(`SELECT p.enabled,${notReversed} AS valid FROM sw_csa.transactions x
 LEFT JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id AND p.user_id=x.user_id AND p.currency='ETB'
 WHERE x.account_id=$1 AND x.transaction_id=$2 AND x.user_id=$3 AND x.game_id=$4 AND x.round_id=$5`,
 [account,a.transaction_id,a.recipient,a.game_id,a.round_id])).rows[0];
 if(valid&&!valid.valid){
  await c.query('UPDATE sw_csa.win_round_trial SET voided=true,hold=NULL WHERE account=$1 AND campaign=$2 AND position=$3',key);
  await c.query(`UPDATE sw_csa.win_round_plan SET winners=winners-1,
   state=CASE WHEN through_ms<ends THEN 'scheduled' WHEN paid=winners-1 THEN 'complete' ELSE 'drawn' END
   WHERE account=$1 AND campaign=$2`,key.slice(0,2));
  return true;
 }
 const id='win-round:'+a.campaign+':'+a.position;
 const hold=valid?.enabled?await credit(c,a,id):'MAPPING';
 if(hold){
  await c.query(`UPDATE sw_csa.win_round_trial SET hold=$4,retry_at=now()+interval '1 minute'
   WHERE account=$1 AND campaign=$2 AND position=$3`,[...key,hold]);
  return true;
 }
 await c.query(`UPDATE sw_csa.win_round_trial SET transfer_id=$4,paid_at=now(),hold=NULL
  WHERE account=$1 AND campaign=$2 AND position=$3`,[...key,id]);
 const done=await c.query(`UPDATE sw_csa.win_round_plan SET paid=paid+1,
  state=CASE WHEN state='drawn' AND paid+1=winners THEN 'complete' ELSE state END
  WHERE account=$1 AND campaign=$2 AND paid<winners`,key.slice(0,2));
 if(done.rowCount!==1)throw Error('WIN_ROUND_COUNT');
 return true;
}
