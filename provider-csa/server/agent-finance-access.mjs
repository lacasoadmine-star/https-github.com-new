// Only the authenticated Owner and the new tier use these actions. No global
// policy, owner debit, account edit, reversal, or selection of a funding wallet.
import {createHash} from 'node:crypto';
import {checkKeys,checkKey,fail,levels,tierSql,grantSql,allowedAgentTiers} from './agent-access.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const policySql=`SELECT id::text AS policy,deposit_bps,withdrawal_bps FROM sw_agent.policies
 WHERE (agent_id=u.id OR agent_id IS NULL) AND effective_at<=clock_timestamp()
 ORDER BY (agent_id IS NOT NULL) DESC,effective_at DESC,id DESC LIMIT 1`;
const activeAdmin=a=>a.role==='agent'&&a.tier==='super_admin';

async function directory(c,actor,b){
 checkKeys(b,['action','q','after']);
 const {q='',after='0'}=b;
 if(typeof q!=='string'||q.length>60||typeof after!=='string'||!/^\d{1,18}$/.test(after))fail('INVALID_FILTER');
 const rows=(await c.query(`WITH page AS MATERIALIZED (
  SELECT u.id,u.public_id,u.username,u.role,u.status,${tierSql} tier,${grantSql} AS grant
  FROM sw_rebuild.users u WHERE u.role='agent' AND u.status='active' AND u.id<>$1
   AND u.public_id>$2::bigint AND ($3='' OR position(lower($3) in lower(u.username))>0 OR u.public_id::text=$3)
   AND ($4::boolean OR ${tierSql}=ANY($5::text[]))
  ORDER BY u.public_id LIMIT 21)
  SELECT u.*,u.public_id::text AS number,p.*,coalesce(f.capacity,0)::text capacity,coalesce(f.outstanding,0)::text used,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id AND settlement_id IS NULL) pending
  FROM page u LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=u.id
  LEFT JOIN LATERAL (${policySql}) p ON true ORDER BY u.public_id`,
  [actor.id,after,q.trim(),actor.role==='owner',levels])).rows;
 return {accounts:rows.slice(0,20).map(r=>({public_id:r.number,username:r.username,tier:r.tier,
  ...(actor.role==='owner'?{registration:allowedAgentTiers(r).length>0}:{}),
  policy:r.policy,deposit_bps:r.deposit_bps,withdrawal_bps:r.withdrawal_bps,
  capacity:r.capacity,used:r.used,pending:r.pending})),next:rows.length>20?rows[19].number:null};
}
function minor(v,zero=false){
 if(typeof v!=='string'||!/^\d{1,13}$/.test(v)||BigInt(v)<(zero?0n:1n)||BigInt(v)>1000000000000n)fail('INVALID_AMOUNT');
 return BigInt(v);
}
async function move(c,actor,from,to,amount,kind,id,expectedReserve=null){
 if(from===to||amount<=0n)fail('INVALID_TRANSFER');
 const rows=(await c.query('SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[from,to]])).rows;
 if(rows.length!==2)fail('WALLET_UNAVAILABLE',409);
 const balance=account=>BigInt(rows.find(r=>r.id===account).balance);
 if(expectedReserve!==null&&balance(from===actor.id?to:from)!==expectedReserve)fail('CREDIT_CHANGED',409);
 if(balance(from)<amount)fail('INSUFFICIENT_BALANCE',409);
 const end=balance(to)+amount;
 if(end>BigInt(Number.MAX_SAFE_INTEGER))fail('BALANCE_LIMIT',409);
 const limits=(await c.query('SELECT * FROM sw_rebuild.account_limits WHERE user_id=$1 FOR SHARE',[to])).rows[0];
 if((limits?.max_balance!=null&&end>BigInt(limits.max_balance))||
    (limits?.max_deposit!=null&&amount>BigInt(limits.max_deposit)))fail('ACCOUNT_LIMIT',409);
 await c.query('UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id=$2',[String(amount),from]);
 await c.query('UPDATE sw_rebuild.wallets SET balance=balance+$1::bigint WHERE id=$2',[String(amount),to]);
 await c.query('INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,$2,$3,$4::bigint,$5,$6,$7)',
  [id,from,to,String(amount),kind,actor.id,'Agent management · '+kind]);
 await c.query('INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,$3::bigint),($1,$4,$5::bigint)',[id,from,String(-amount),to,String(amount)]);
}

async function credit(c,actor,target,b,id){
 const limit=minor(b.limit,true);
 if(activeAdmin(actor)&&limit>100000000n)fail('AGENT_TRANSFER_LIMIT');
 const reserve='credit-line:'+target.id;
 const facility=(await c.query('SELECT funder_id,capacity::text,outstanding::text FROM sw_rebuild.credit_facilities WHERE user_id=$1 FOR UPDATE',[target.id])).rows[0];
 const before=BigInt(facility?.capacity||0),used=BigInt(facility?.outstanding||0);
 if(String(before)!==b.previous||limit===before)fail('CREDIT_CHANGED',409);
 if(limit<used)fail('CREDIT_IN_USE',409);
 const funder=facility?.funder_id||actor.id;
 if(!facility){
  await c.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,0) ON CONFLICT(id) DO NOTHING',[reserve]);
  const cols=(await c.query("SELECT column_name FROM information_schema.columns WHERE table_schema='sw_rebuild' AND table_name='credit_facilities'")).rows.map(r=>r.column_name);
  const wallet=cols.includes('wallet_id')?'wallet_id':cols.includes('reserve_wallet_id')?'reserve_wallet_id':null;
  if(wallet)await c.query(`INSERT INTO sw_rebuild.credit_facilities(user_id,funder_id,capacity,outstanding,${wallet}) VALUES($1,$2,0,0,$3)`,[target.id,funder,reserve]);
  else await c.query('INSERT INTO sw_rebuild.credit_facilities(user_id,funder_id,capacity,outstanding) VALUES($1,$2,0,0)',[target.id,funder]);
 }
 // Increases always use the caller's own funds. Unused credit can only
 // return to the facility's recorded funder, never a chosen recipient.
 if(limit>before)await move(c,actor,actor.id,reserve,limit-before,'credit_line_fund',id,before-used);
 else await move(c,actor,reserve,funder,before-limit,'credit_line_release',id,before-used);
 await c.query('UPDATE sw_rebuild.credit_facilities SET capacity=$1::bigint WHERE user_id=$2',[String(limit),target.id]);
 return {transfer_id:id,previous:String(before),limit:String(limit)};
}

async function commission(c,actor,target,b,id){
 const amount=minor(b.amount);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['commission-agent:'+target.id]);
 const sources=(await c.query(`SELECT source_id,amount::text,funder_id FROM sw_agent.commissions
  WHERE agent_id=$1 AND settlement_id IS NULL ORDER BY source_id FOR UPDATE`,[target.id])).rows;
 if(!sources.length||sources.reduce((sum,r)=>sum+BigInt(r.amount),0n)!==amount)fail('COMMISSION_CHANGED',409);
 const owner=sources[0].funder_id;
 if(sources.some(r=>r.funder_id!==owner)||(actor.role==='owner'&&owner!==actor.id))fail('COMMISSION_CHANGED',409);
 await move(c,actor,actor.id,target.id,amount,'commission_payment',id);
 const receipt={transfer_id:id,amount:b.amount,sources:sources.length};
 await c.query(`INSERT INTO sw_agent.settlements(id,idempotency_key,owner_id,agent_id,through_day,amount,response)
  VALUES($1,$2,$3,$4,(now() AT TIME ZONE 'Africa/Addis_Ababa')::date,$5::bigint,$6::jsonb)`,
  [id,id,owner,target.id,b.amount,JSON.stringify({...receipt,paid_by:actor.id})]);
 await c.query('UPDATE sw_agent.commissions SET settlement_id=$1 WHERE source_id=ANY($2::text[])',[id,sources.map(r=>r.source_id)]);
 return receipt;
}

export async function financeAction(c,actor,b){
 if(actor.status!=='active'||(actor.role!=='owner'&&!activeAdmin(actor)))fail('AGENT_MANAGEMENT_FORBIDDEN',403);
 if(b.action==='directory')return directory(c,actor,b);
 const fields=new Map([['rates',['deposit','withdrawal','policy']],['credit',['previous','limit']],['deposit',['amount']],['pay',['amount']]]);
 if(!fields.has(b.action))fail('INVALID_AGENT_REQUEST');
 checkKeys(b,['action','public_id','username','request_id',...fields.get(b.action)]);
 checkKey(b.request_id);
 if(typeof b.public_id!=='string'||!/^\d{1,18}$/.test(b.public_id)||typeof b.username!=='string')fail('INVALID_AGENT_REQUEST');
 const id='agent-management:'+hash(actor.id+':'+b.request_id.toLowerCase());
 const fingerprint=hash(JSON.stringify(b,Object.keys(b).sort()));
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id]);
 const old=(await c.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event='agent_management' AND details->>'key'=$2",[actor.id,id])).rows[0];
 if(old){
  if(old.details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);
  return {...old.details.receipt,replayed:true};
 }
 const target=(await c.query("SELECT id,public_id::text,username FROM sw_rebuild.users WHERE role='agent' AND status='active' AND public_id=$1::bigint FOR UPDATE",[b.public_id])).rows[0];
 if(!target||target.id===actor.id)fail('AGENT_REQUIRED',403);
 if(target.username!==b.username||target.public_id!==b.public_id)fail('ACCOUNT_CHANGED',409);
 const {tier}=(await c.query(`SELECT ${tierSql} tier FROM sw_rebuild.users u WHERE u.id=$1`,[target.id])).rows[0];
 if(!levels.includes(tier)&&!(tier==='super_admin'&&actor.role==='owner'))fail('AGENT_REQUIRED',403);
 let result;
 if(b.action==='rates'){
  if(![b.deposit,b.withdrawal].every(n=>Number.isInteger(n)&&n>=0&&n<=10000))fail('INVALID_COMMISSION_RATE');
  const current=(await c.query(`SELECT p.* FROM sw_rebuild.users u JOIN LATERAL (${policySql}) p ON true WHERE u.id=$1`,[target.id])).rows[0];
  if(!current||b.policy!==current.policy)fail('COMMISSION_CHANGED',409);
  const policy=(await c.query(`INSERT INTO sw_agent.policies(agent_id,deposit_bps,withdrawal_bps,actor_id,effective_at)
   VALUES($1,$2,$3,$4,clock_timestamp()) RETURNING id::text`,[target.id,b.deposit,b.withdrawal,actor.id])).rows[0];
  result={policy:policy.id,deposit:b.deposit,withdrawal:b.withdrawal};
 }else if(b.action==='credit')result=await credit(c,actor,target,b,id);
 else if(b.action==='pay')result=await commission(c,actor,target,b,id);
 else{
  const amount=minor(b.amount);
  if(activeAdmin(actor)&&amount>100000000n)fail('AGENT_TRANSFER_LIMIT',400);
  await move(c,actor,actor.id,target.id,amount,'agent_transfer',id);
  result={transfer_id:id,amount:b.amount};
 }
 const receipt={ok:true,request_id:b.request_id,public_id:target.public_id,action:b.action,...result};
 await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'agent_management',$2,$3::jsonb)",[actor.id,target.id,JSON.stringify({key:id,fingerprint,receipt})]);
 return receipt;
}
