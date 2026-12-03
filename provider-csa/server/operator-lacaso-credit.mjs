// Explicit one-shot terminal command only. Never imported by the HTTP/startup app.
// Latest instruction: total owner balance500mETB; supersedes the old +500m job.
import pg from 'pg';
import {pathToFileURL} from 'node:url';
export const OWNER_CREDIT_TASK='lacaso-owner-target-500000000-etb-20261203';
export const OWNER_CREDIT_TRANSFER='operator-owner-target-lacaso-20261203-v2';
export const OWNER_CREDIT_MINOR=50000000000n;
const fail=code=>{throw Object.assign(Error(code),{code});};
export async function applyLacasoOwnerCredit(pool,{approvedTask,expectedOwnerId}={}){
 if(approvedTask!==OWNER_CREDIT_TASK||typeof expectedOwnerId!=='string'||!expectedOwnerId)fail('OWNER_CREDIT_NOT_ARMED');
 const client=await pool.connect();
 try{
  await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='2000ms'");await client.query("SET LOCAL statement_timeout='5000ms'");
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[OWNER_CREDIT_TASK]);
  const user=await client.query('SELECT id,username,role,status,public_id FROM sw_rebuild.users WHERE id=$1 FOR SHARE',[expectedOwnerId]);
  if(user.rowCount!==1||user.rows[0].username!=='lacaso'||user.rows[0].role!=='owner'||user.rows[0].status!=='active'||String(user.rows[0].public_id)!=='100002')fail('LACASO_OWNER_IDENTITY_MISMATCH');
  const prior=await client.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND target=$1 AND event='admin_credit_allocation' AND details->>'task'=$2",[expectedOwnerId,OWNER_CREDIT_TASK]);
  const existing=await client.query('SELECT sender,recipient,amount,kind,actor FROM sw_rebuild.transfers WHERE id=$1',[OWNER_CREDIT_TRANSFER]);
  if(prior.rowCount){
   if(prior.rowCount!==1)fail('OWNER_CREDIT_IDEMPOTENCY_CONFLICT');const receipt=prior.rows[0].details;
   if(receipt.owner_id!==expectedOwnerId||receipt.target_minor!==OWNER_CREDIT_MINOR.toString()||receipt.after_minor!==receipt.target_minor||!/^\d+$/.test(receipt.amount_minor)||!/^\d+$/.test(receipt.before_minor)||BigInt(receipt.before_minor)+BigInt(receipt.amount_minor)!==OWNER_CREDIT_MINOR)fail('OWNER_CREDIT_IDEMPOTENCY_CONFLICT');
   const delta=BigInt(receipt.amount_minor);
   if(delta>0n){
    const row=existing.rows[0];if(existing.rowCount!==1||row.sender!=='external-clearing'||row.recipient!==expectedOwnerId||BigInt(row.amount)!==delta||row.kind!=='admin_credit_allocation'||row.actor!==expectedOwnerId||receipt.transfer_id!==OWNER_CREDIT_TRANSFER)fail('OWNER_CREDIT_IDEMPOTENCY_CONFLICT');
    const legs=await client.query('SELECT wallet_id,delta::text FROM sw_rebuild.ledger WHERE transfer_id=$1',[OWNER_CREDIT_TRANSFER]);
    if(legs.rowCount!==2||!legs.rows.some(r=>r.wallet_id===expectedOwnerId&&BigInt(r.delta)===delta)||!legs.rows.some(r=>r.wallet_id==='external-clearing'&&BigInt(r.delta)===-delta))fail('OWNER_CREDIT_LEDGER_MISMATCH');
   }else if(existing.rowCount||receipt.transfer_id!==null)fail('OWNER_CREDIT_IDEMPOTENCY_CONFLICT');
   await client.query('COMMIT');return{...receipt,status:'already_applied'};
  }
  if(existing.rowCount)fail('OWNER_CREDIT_IDEMPOTENCY_CONFLICT');
  const wallets=await client.query('SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[expectedOwnerId,'external-clearing']]);
  if(wallets.rowCount!==2)fail('OWNER_OR_CANONICAL_CLEARING_MISSING');
  const before=BigInt(wallets.rows.find(r=>r.id===expectedOwnerId).balance),clearing=BigInt(wallets.rows.find(r=>r.id==='external-clearing').balance),delta=OWNER_CREDIT_MINOR-before;
  if(before<0n||before>OWNER_CREDIT_MINOR||clearing-delta<-(1n<<63n))fail('OWNER_CREDIT_AMOUNT_OUT_OF_RANGE');
  const receipt={task:OWNER_CREDIT_TASK,currency:'ETB',owner_username:'lacaso',owner_role:'owner',owner_id:expectedOwnerId,target_minor:OWNER_CREDIT_MINOR.toString(),amount_minor:delta.toString(),before_minor:before.toString(),after_minor:OWNER_CREDIT_MINOR.toString(),transfer_id:delta>0n?OWNER_CREDIT_TRANSFER:null,source:'owner_authorized_internal_credit',verified_cash:false};
  if(delta>0n){
   const debit=await client.query("UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id='external-clearing' RETURNING id",[delta.toString()]);
   const credit=await client.query('UPDATE sw_rebuild.wallets SET balance=balance+$1::bigint WHERE id=$2 RETURNING balance::text',[delta.toString(),expectedOwnerId]);
   if(debit.rowCount!==1||credit.rowCount!==1||BigInt(credit.rows[0].balance)!==OWNER_CREDIT_MINOR)fail('OWNER_CREDIT_WRITE_MISMATCH');
   await client.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,'external-clearing',$2,$3::bigint,'admin_credit_allocation',$2,$4)",[OWNER_CREDIT_TRANSFER,expectedOwnerId,delta.toString(),'User confirmed target total500,000,000ETB to lacaso owner100002 only; '+OWNER_CREDIT_TASK]);
   await client.query("INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,'external-clearing',$2::bigint),($1,$3,$4::bigint)",[OWNER_CREDIT_TRANSFER,(-delta).toString(),expectedOwnerId,delta.toString()]);
   await client.query("INSERT INTO sw_rebuild.transfer_funding(transfer_id,funding) VALUES($1,'balance')",[OWNER_CREDIT_TRANSFER]);
   await client.query("INSERT INTO sw_rebuild.notifications(id,user_id,message) SELECT $1,id,$2 FROM sw_rebuild.users WHERE id=$3 ON CONFLICT DO NOTHING",[OWNER_CREDIT_TRANSFER+':'+expectedOwnerId,'superwinn.net · admin credit allocation · +'+(Number(delta)/100).toFixed(2)+' ETB',expectedOwnerId]);
   const reconciliation=await client.query('SELECT count(*)::int AS legs,sum(delta)::text AS net FROM sw_rebuild.ledger WHERE transfer_id=$1',[OWNER_CREDIT_TRANSFER]);
   if(reconciliation.rows[0].legs!==2||BigInt(reconciliation.rows[0].net)!==0n)fail('OWNER_CREDIT_RECONCILIATION_FAILED');
  }
  await client.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'admin_credit_allocation',$1,$2::jsonb)",[expectedOwnerId,JSON.stringify(receipt)]);
  await client.query('COMMIT');return{status:delta>0n?'applied':'already_at_target',...receipt};
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]!=='apply')throw Error('EXPLICIT_APPLY_COMMAND_REQUIRED');
 if(process.env.SW_OWNER_CREDIT_TASK!==OWNER_CREDIT_TASK)throw Error('OWNER_CREDIT_NOT_ARMED');
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:1,connectionTimeoutMillis:2000});
 try{const target=await pool.query("SELECT id FROM sw_rebuild.users WHERE public_id::text='100002' AND username='lacaso' AND role='owner' AND status='active'");if(target.rowCount!==1)throw Error('LACASO_OWNER_IDENTITY_MISMATCH');const receipt=await applyLacasoOwnerCredit(pool,{approvedTask:process.env.SW_OWNER_CREDIT_TASK,expectedOwnerId:target.rows[0].id});console.log(JSON.stringify({event:'operator_owner_credit',...receipt}));}finally{await pool.end();}
}
