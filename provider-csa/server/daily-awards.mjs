// Separate, Owner-authorised Games Reserve promotion. Never called from a spin,
// settlement or rollback. Every credit has a unique, auditable transfer.
import {createHash} from 'node:crypto';
import {prizePool,places,slotAmount,openSlots,dayMs} from './daily-pool.mjs';
import {periodStart} from './winners.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status})};
const owner=u=>u?.role==='owner'&&u.status==='active'&&u.username==='lacaso'&&String(u.public_id)==='100002';
export const raceSchema=`
CREATE TABLE IF NOT EXISTS sw_csa.daily_race_reserve_v1(
 account text PRIMARY KEY, owner_id text NOT NULL, enabled boolean NOT NULL,
 floor_minor bigint NOT NULL CHECK(floor_minor>0),
 starts bigint NOT NULL, revision integer NOT NULL CHECK(revision>0)
);
CREATE TABLE IF NOT EXISTS sw_csa.daily_race_reserve_paid_v1(
 account text NOT NULL, starts bigint NOT NULL, slot int CHECK(slot BETWEEN 1 AND 1000),
 official_minor bigint NOT NULL CHECK(official_minor>0),
 recipient text NOT NULL, owner_id text NOT NULL, amount bigint NOT NULL CHECK(amount BETWEEN 10000 AND 2000000),
 transfer_id text UNIQUE NOT NULL REFERENCES sw_rebuild.transfers(id), game_id text NOT NULL,
 round_id text NOT NULL, paid_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,starts,slot),UNIQUE(account,starts,recipient),
 UNIQUE(account,recipient,game_id,round_id)
);`;

// Caller is the existing control center with its owner session, origin and
// transaction checks. A stale request cannot re-enable a paused campaign.
export async function raceControl(c,actor,account,body,at){
 if(!owner(actor))fail('OWNER_ONLY',403);
 if(!account)fail('ACCOUNT_UNAVAILABLE',503);
 const start=+periodStart('day',at);
 const query='SELECT * FROM sw_csa.daily_race_reserve_v1 WHERE account=$1';
 let policy=(await c.query(query+(body?' FOR UPDATE':''),[account])).rows[0];
 if(body){
  if(!['start','pause'].includes(body.action)||body.confirm!==true||body.revision!==(policy?.revision??0)
     ||(body.action==='start'&&(body.dailyETB!==prizePool||body.maxPlayers!==places||body.source!=='games_reserve'||
      !Number.isSafeInteger(body.floorETB)||body.floorETB<1||!Number.isSafeInteger((body.floorETB+prizePool)*100))))fail('CHECK_POLICY');
  const enabled=body.action==='start';
  if(Boolean(policy?.enabled)===enabled)fail('POLICY_UNCHANGED',409);
  if(enabled){
   const funds=await c.query("SELECT balance FROM sw_rebuild.wallets WHERE id='house'");
   if(BigInt(funds.rows[0]?.balance??0)<BigInt((prizePool+body.floorETB)*100))fail('RESERVE_TOO_LOW',409);
   const verified=await c.query(`SELECT 1 FROM sw_support.verified_rounds WHERE account_id=$1 AND confirmed IS TRUE
    AND voided IS FALSE AND ended_at >= $2 AND ended_at <= $3 LIMIT 1`,[account,new Date(at-dayMs),new Date(at)]);
   if(!verified.rowCount)fail('AWAITING_VERIFIED_ROUNDS',409);
  }
  const starts=enabled?start+dayMs:Number(policy.starts);
  policy=(await c.query(`INSERT INTO sw_csa.daily_race_reserve_v1(account,owner_id,enabled,starts,revision,floor_minor)
   VALUES($1,$2,$3,$4,1,$6) ON CONFLICT(account) DO UPDATE SET enabled=excluded.enabled,
   starts=excluded.starts,floor_minor=excluded.floor_minor,revision=daily_race_reserve_v1.revision+1
   WHERE daily_race_reserve_v1.revision=$5 AND daily_race_reserve_v1.owner_id=$2 RETURNING *`,
   [account,actor.id,enabled,starts,body.revision,enabled?body.floorETB*100:policy.floor_minor])).rows[0];
  if(!policy)fail('POLICY_CHANGED',409);
  await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'daily_race_policy',$1,$2::jsonb)",
   [actor.id,JSON.stringify({...policy,dailyETB:prizePool,maxPlayers:places})]);
 }
 const {rows:[stats]}=await c.query(`SELECT count(*)::int recipients,coalesce(sum(amount),0)::int spent_minor
  FROM sw_csa.daily_race_reserve_paid_v1 WHERE account=$1 AND starts=$2`,[account,start]);
 return {ok:true,enabled:policy?.enabled??false,revision:policy?.revision??0,starts:Number(policy?.starts??0),
   source:'games_reserve',floorETB:policy?Number(policy.floor_minor)/100:null,dailyETB:prizePool,maxPlayers:places,...stats};
}

// Revalidate the authenticated provider round against BOTH exact canonical
// transfers. No missing debit, split payout, disputed or reversed leg qualifies.
const proof=`
 SELECT v.player_id,v.game_id,v.round_id,v.win_minor
 FROM sw_support.verified_rounds v
 WHERE v.account_id=$1 AND v.user_id=$2 AND v.confirmed IS TRUE AND v.voided IS FALSE
  AND v.ended_at >= $3 AND v.ended_at < $4 AND v.ended_at <= $5 AND v.bet_minor>0 AND v.win_minor>v.bet_minor
  AND v.game_id<>'' AND v.round_id<>''
  AND EXISTS(SELECT 1 FROM sw_csa.players p WHERE p.account_id=v.account_id AND p.player_id=v.player_id
   AND p.user_id=v.user_id AND p.currency='ETB' AND p.enabled)
  AND EXISTS(
   SELECT 1 FROM sw_csa.transactions x LEFT JOIN sw_rebuild.transfers t ON t.id=x.transfer_id
    AND t.amount=x.amount_minor AND ((x.movement_type='debit' AND t.sender=v.user_id AND t.recipient='house' AND t.kind='bet')
     OR (x.movement_type='credit' AND t.recipient=v.user_id AND t.sender='house' AND t.kind='win'))
   WHERE x.account_id=v.account_id AND x.user_id=v.user_id AND x.player_id=v.player_id
    AND x.game_id=v.game_id AND x.round_id=v.round_id AND x.currency='ETB'
    AND NOT x.rollback AND x.result_status='OK' AND x.amount_minor>0
   HAVING sum(x.amount_minor) FILTER(WHERE x.movement_type='debit')=v.bet_minor
     AND sum(x.amount_minor) FILTER(WHERE x.movement_type='credit')=v.win_minor
     AND count(DISTINCT t.id)=count(*) AND min(x.created_at)>=$3 AND max(x.created_at)<$4 AND max(x.created_at)<=$5
     AND NOT bool_or(EXISTS(SELECT 1 FROM sw_csa.transactions r
       WHERE r.account_id=x.account_id AND r.player_id=x.player_id AND r.user_id=x.user_id
        AND r.rollback AND r.result_status='OK'
        AND (r.original_transaction_id=x.transaction_id OR (r.original_transaction_id IS NULL
         AND r.round_id=x.round_id AND (r.game_id=x.game_id OR r.game_id IS NULL))))))
 ORDER BY v.ended_at,v.game_id,v.round_id LIMIT 1 FOR SHARE OF v`;

// One transaction per award. Daily policy lock serializes different replicas.
// Selection is made exclusively by the private worker, never by an HTTP input.
export async function settleOne(pool,account,candidates,now=Date.now){
 const c=await pool.connect();
 let committed=false;
 try{
  await c.query("BEGIN; SET LOCAL statement_timeout='2200ms'; SET LOCAL lock_timeout='160ms'; SET LOCAL jit=off");
  const policy=(await c.query('SELECT * FROM sw_csa.daily_race_reserve_v1 WHERE account=$1 FOR UPDATE SKIP LOCKED',[account])).rows[0];
  const at=now(),start=+periodStart('day',at);
  if(!policy?.enabled||Number(policy.starts)>start||candidates.starts!==start)return 'inactive';
  const previous=(await c.query('SELECT slot,amount,recipient FROM sw_csa.daily_race_reserve_paid_v1 WHERE account=$1 AND starts=$2',[account,start])).rows;
  const occupied=new Set(),credited=new Set();
  let spent=0;
  for(const r of previous){
   if(Number(r.amount)!==slotAmount(start,r.slot)*100)throw Error('POLICY_DRIFT');
   occupied.add(r.slot);credited.add(r.recipient);spent+=Number(r.amount);
  }
  let slot,recipient;
  for(let i=1;i<=openSlots(start,at);i++){
   if(occupied.has(i))continue;
   recipient=candidates.rows.find(r=>r.score>0&&!credited.has(r.user_id));
   if(recipient){slot=i;break;}
  }
  if(!recipient)return 'waiting';
  const uid=recipient.user_id,amount=slotAmount(start,slot)*100,src='house',actor=policy.owner_id;
  if(uid===actor||actor===src||uid===src||spent+amount>prizePool*100||credited.size>=places)throw Error('RACE_LIMIT');
  const period=[new Date(start),new Date(start+dayMs),new Date(at)];
  const win=(await c.query(proof,[account,uid,...period])).rows[0];
  if(!win)return {skip:uid};
  const users=(await c.query('SELECT id,role,status,username,public_id FROM sw_rebuild.users WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE',[[actor,uid]])).rows;
  if(!owner(users.find(u=>u.id===actor)))return 'inactive';
  if(!users.some(u=>u.id===uid&&u.role==='player'&&u.status==='active'))return {skip:uid};
  const wallets=(await c.query('SELECT id,balance FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE NOWAIT',[[src,uid]])).rows;
  if(wallets.length!==2)throw Error('RACE_WALLETS');
  const before=id=>BigInt(wallets.find(w=>w.id===id).balance);
  if(before(src)-BigInt(amount)<BigInt(policy.floor_minor))return 'low';
  const limit=(await c.query('SELECT max_balance FROM sw_rebuild.account_limits WHERE user_id=$1 FOR SHARE',[uid])).rows[0]?.max_balance;
  const after=before(uid)+BigInt(amount);
  if(after>BigInt(Number.MAX_SAFE_INTEGER)||(limit!=null&&after>BigInt(limit)))return {skip:uid};
  await c.query("SET LOCAL statement_timeout='120ms'");
  // If a reversal committed while we waited on the game wallets, skip
  // this attempt. The same locked wallets serialize a concurrent reversal.
  const confirmed=(await c.query(proof,[account,uid,...period])).rows[0];
  if(!confirmed||confirmed.game_id!==win.game_id||confirmed.round_id!==win.round_id||confirmed.win_minor!==win.win_minor)return {skip:uid};
  const id='daily-race:'+hash(JSON.stringify([account,start,slot]));
  const changed=await c.query(`UPDATE sw_rebuild.wallets SET balance=balance+CASE WHEN id=$1 THEN -$3::bigint ELSE $3::bigint END
   WHERE id IN ($1,$2) RETURNING id,balance`,[src,uid,amount]);
  if(changed.rowCount!==2||changed.rows.some(w=>BigInt(w.balance)!==(w.id===uid?after:before(src)-BigInt(amount))))throw Error('RACE_BALANCE');
  await c.query(`INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes)
   VALUES($1,$2,$3,$4,'win_time_bonus',$5,'Superwinn daily race bonus')`,[id,src,uid,amount,actor]);
  const legs=await c.query('INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,-$4::bigint),($1,$3,$4::bigint)',[id,src,uid,amount]);
  if(legs.rowCount!==2)throw Error('RACE_LEDGER');
  await c.query(`INSERT INTO sw_csa.daily_race_reserve_paid_v1(account,starts,slot,recipient,owner_id,amount,transfer_id,game_id,round_id,official_minor)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[account,start,slot,uid,actor,amount,id,win.game_id,win.round_id,win.win_minor]);
  await c.query('INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)',[id,uid,'Superwinn daily race bonus · +'+amount/100+' ETB']);
  await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'daily_race_bonus',$2,$3::jsonb)",
   [actor,uid,JSON.stringify({source:src,account,start,slot,amount,transfer_id:id})]);
  if(+periodStart('day',now())!==start)throw Error('DAY_CHANGED');
  await c.query('COMMIT');
  committed=true;return 'paid';
 }finally{
  try{if(!committed)await c.query('ROLLBACK');c.release();}catch{c.release(true);}
 }
}

export async function runAwards(pool,account,report,now=Date.now){
 const work={starts:report.summary.starts,rows:report.candidates.slice()};
 let paid=0;
 for(let i=0;i<12&&work.rows.length;i++){
  const result=await settleOne(pool,account,work,now);
  if(result==='paid')paid++;
  else if(result.skip)work.rows=work.rows.filter(row=>row.user_id!==result.skip);
  else break;
 }
 return paid;
}
