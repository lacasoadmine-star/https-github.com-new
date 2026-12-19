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
 WHERE roll=0 AND transfer_id IS NULL AND NOT voided;

-- Keep previously scheduled fixed draws isolated, including during a rolling release.
CREATE TABLE IF NOT EXISTS sw_csa.win_series_plan (
 account text NOT NULL, campaign uuid NOT NULL, owner_id text NOT NULL,
 starts bigint NOT NULL, ends bigint CHECK(ends>starts), stopped boolean NOT NULL DEFAULT false,
 prize bigint NOT NULL CHECK(prize BETWEEN 7000 AND 500000), mixed boolean NOT NULL,
 threshold bigint CHECK(threshold IS NULL OR (threshold>0 AND mixed AND budget>=2500000)),
 budget bigint NOT NULL CHECK(budget>=prize AND CASE WHEN mixed THEN prize=15000 AND budget%5000=0 ELSE budget%prize=0 END),
 floor_minor bigint NOT NULL CHECK(floor_minor>0), one_in int NOT NULL CHECK(one_in BETWEEN 2 AND 1000000),
 fingerprint text NOT NULL, state text NOT NULL DEFAULT 'scheduled' CHECK(state IN ('scheduled','drawn','complete','cancelled')),
 through_ms bigint NOT NULL CHECK(through_ms>=starts AND (ends IS NULL OR through_ms<=ends)),
 entrants bigint NOT NULL DEFAULT 0, winners bigint NOT NULL DEFAULT 0, paid bigint NOT NULL DEFAULT 0,
 allocated bigint NOT NULL DEFAULT 0, spent bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(account,campaign), CHECK(0<=paid AND paid<=winners AND winners<=entrants),
 CHECK(allocated<=budget AND spent<=allocated AND allocated>=winners*prize AND spent>=paid*prize),
 CHECK(state<>'complete' OR (spent=allocated AND paid=winners))
);
CREATE TABLE IF NOT EXISTS sw_csa.win_series_trial (
 account text NOT NULL, campaign uuid NOT NULL, recipient text NOT NULL, game_id text NOT NULL,
 round_id text NOT NULL, transaction_id text NOT NULL, position bigint NOT NULL, roll int NOT NULL CHECK(roll>=0),
 award bigint NOT NULL CHECK((roll=0 AND award BETWEEN 7000 AND 2500000) OR (roll>0 AND award=0)),
 voided boolean NOT NULL DEFAULT false, transfer_id text UNIQUE, paid_at timestamptz,
 retry_at timestamptz NOT NULL DEFAULT now(), hold text,
 PRIMARY KEY(account,campaign,position), UNIQUE(account,campaign,recipient,game_id,round_id),
 FOREIGN KEY(account,campaign) REFERENCES sw_csa.win_series_plan(account,campaign),
 CHECK(transfer_id IS NULL OR (roll=0 AND NOT voided))
);
CREATE INDEX IF NOT EXISTS win_series_pending ON sw_csa.win_series_trial(account,retry_at,position)
 WHERE roll=0 AND transfer_id IS NULL AND NOT voided;`;

// Amounts are in minor units. The weights apply only after a successful independent roll.
const standard=[[15000,40],[50000,25],[100000,15],[150000,8],[200000,6],[300000,4],[500000,2]];
const extended=[...standard,[2000000,1],[2500000,1]];
// Every tier is a sum of 150 and 500 ETB. At most two 500s are needed
// to cover all residue classes modulo 150. Leave a payable remainder.
export function payableMix(n){
 return Number.isSafeInteger(n)&&n>=0&&[0,50000,100000].some(x=>n>=x&&(n-x)%15000===0);
}
function amountFor(d,stake,left,pick){
 if(!d.mixed)return Number(d.prize);
 const levels=d.threshold!=null&&BigInt(stake)>=BigInt(d.threshold)?extended:standard;
 const available=levels.filter(([n])=>payableMix(left-n));
 let choice=pick(available.reduce((sum,[,weight])=>sum+weight,0));
 for(const [amount,weight] of available){
  if(choice<weight)return amount;
  choice-=weight;
 }
 throw Error('NO_PAYABLE_TIER');
}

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
 // Identifiers below are internal constants. No SQL identifier comes from a request.
 return await scanPlan(c,account,now,pick,true)||scanPlan(c,account,now,pick,false);
}
async function scanPlan(c,account,now,pick,series){
 const table=series?'sw_csa.win_series':'sw_csa.win_round';
 const d=(await c.query(`SELECT * FROM ${table}_plan WHERE account=$1 AND state='scheduled'
 AND starts<=$2 ORDER BY starts LIMIT 1 FOR UPDATE SKIP LOCKED`,[account,now+15000])).rows[0];
 if(!d)return false;
 const from=Number(d.through_ms),until=Math.min(d.ends==null?Infinity:Number(d.ends),now-8000,from+60000);
 if(until<=from)return true;
 const args=[account,d.campaign];
 const rows=(await c.query(`SELECT x.user_id,x.game_id,x.round_id,x.transaction_id,x.amount_minor
 FROM sw_csa.transactions x
 JOIN sw_rebuild.users u ON u.id=x.user_id AND u.role='player' AND u.status='active'
 JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id AND p.user_id=x.user_id AND p.enabled AND p.currency='ETB'
 WHERE x.account_id=$1 AND x.created_at>=$3 AND x.created_at<$4 AND x.result_status='OK' AND x.currency='ETB'
 AND x.transfer_id IS NOT NULL AND x.amount_minor>0 AND x.movement_type='debit' AND NOT x.rollback
 AND EXISTS(SELECT 1 FROM sw_rebuild.transfers b WHERE b.id=x.transfer_id AND b.sender=x.user_id
   AND b.recipient='house' AND b.kind='bet' AND b.amount=x.amount_minor)
 AND x.game_id<>'' AND x.round_id<>'' AND ${notReversed}
 AND NOT EXISTS(SELECT 1 FROM ${table}_trial t WHERE t.account=$1 AND t.campaign=$2
 AND t.recipient=x.user_id AND t.game_id=x.game_id AND t.round_id=x.round_id)
 ORDER BY x.created_at,x.transaction_id LIMIT 512`,[...args,new Date(from),new Date(until)])).rows;
 const budget=Number(d.budget);
 let allocated=series?Number(d.allocated):d.winners*Number(d.prize);
 const batch=[],seen=new Set();
 let wins=Number(d.winners);
 for(const r of rows){
  const key=JSON.stringify([r.user_id,r.game_id,r.round_id]);
  if(seen.has(key))continue;
  seen.add(key);
  const roll=pick(d.one_in);
  const award=roll===0?amountFor(d,r.amount_minor,budget-allocated,pick):0;
  batch.push({...r,roll,award,position:Number(d.entrants)+batch.length+1});
  if(roll===0){
   wins++;
   allocated+=award;
   if(allocated===budget)break;
  }
 }
 if(batch.length){
  const inserted=await c.query(`INSERT INTO ${table}_trial(account,campaign,recipient,game_id,round_id,transaction_id,position,roll${series?',award':''})
    SELECT $1,$2,user_id,game_id,round_id,transaction_id,position,roll${series?',award':''} FROM jsonb_to_recordset($3)
    AS t(user_id text,game_id text,round_id text,transaction_id text,position bigint,roll int,award bigint)`,[...args,JSON.stringify(batch)]);
  if(inserted.rowCount!==batch.length)throw Error('TRIAL_COUNT');
 }
 const through=allocated===budget||rows.length===512?from:until;
 const closed=allocated===budget||through===Number(d.ends);
 await c.query(`UPDATE ${table}_plan SET entrants=entrants+$3,winners=$4,through_ms=$5,state=$6${series?',allocated=$7':''}
  WHERE account=$1 AND campaign=$2`,[...args,batch.length,wins,through,closed?(wins===Number(d.paid)?'complete':'drawn'):'scheduled',...(series?[allocated]:[])]);
 return !closed;
}

export async function payRound(c,account,credit){
 return await payPlan(c,account,credit,true)||payPlan(c,account,credit,false);
}
async function payPlan(c,account,credit,series){
 const table=series?'sw_csa.win_series':'sw_csa.win_round';
 const a=(await c.query(`SELECT t.*,d.owner_id,${series?'t.award':'d.prize'} AS prize,d.floor_minor,d.through_ms,d.ends
 FROM ${table}_trial t JOIN ${table}_plan d USING(account,campaign)
 WHERE t.account=$1 AND t.roll=0 AND NOT t.voided AND t.transfer_id IS NULL AND t.retry_at<=now()
 AND d.state IN ('scheduled','drawn') ORDER BY t.retry_at,t.position LIMIT 1 FOR UPDATE OF d,t SKIP LOCKED`,[account])).rows[0];
 if(!a)return false;
 const key=[account,a.campaign,a.position];
 const valid=(await c.query(`SELECT p.enabled,${notReversed} AS valid FROM sw_csa.transactions x
 LEFT JOIN sw_csa.players p ON p.account_id=x.account_id AND p.player_id=x.player_id AND p.user_id=x.user_id AND p.currency='ETB'
 WHERE x.account_id=$1 AND x.transaction_id=$2 AND x.user_id=$3 AND x.game_id=$4 AND x.round_id=$5`,
 [account,a.transaction_id,a.recipient,a.game_id,a.round_id])).rows[0];
 if(valid&&!valid.valid){
  await c.query(`UPDATE ${table}_trial SET voided=true,hold=NULL WHERE account=$1 AND campaign=$2 AND position=$3`,key);
  await c.query(`UPDATE ${table}_plan SET winners=winners-1,${series?'allocated=allocated-$3::bigint,':''}
   state=CASE WHEN ends IS NULL OR through_ms<ends THEN 'scheduled' WHEN paid=winners-1 THEN 'complete' ELSE 'drawn' END
   WHERE account=$1 AND campaign=$2`,series?[account,a.campaign,a.prize]:key.slice(0,2));
  return true;
 }
 const id=(series?'win-series:':'win-round:')+a.campaign+':'+a.position;
 const hold=valid?.enabled?await credit(c,a,id):'MAPPING';
 if(hold){
  await c.query(`UPDATE ${table}_trial SET hold=$4,retry_at=now()+interval '1 minute'
   WHERE account=$1 AND campaign=$2 AND position=$3`,[...key,hold]);
  return true;
 }
 await c.query(`UPDATE ${table}_trial SET transfer_id=$4,paid_at=now(),hold=NULL
  WHERE account=$1 AND campaign=$2 AND position=$3`,[...key,id]);
 const done=await c.query(`UPDATE ${table}_plan SET paid=paid+1,${series?'spent=spent+$3::bigint,':''}
  state=CASE WHEN state='drawn' AND paid+1=winners THEN 'complete' ELSE state END
  WHERE account=$1 AND campaign=$2 AND paid<winners`,series?[account,a.campaign,a.prize]:key.slice(0,2));
 if(done.rowCount!==1)throw Error('WIN_ROUND_COUNT');
 return true;
}
