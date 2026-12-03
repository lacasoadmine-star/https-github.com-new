// Read-only maintenance inspection, gated by an independent operator secret.
// Provider credentials, Player sessions and public HTTP requests cannot mutate funds.
import {createHmac,timingSafeEqual} from 'node:crypto';
export const OPERATOR_PATH='/_operator/ddsagent-credit-inspect';
export const OPERATOR_TARGET='DDSAgent';
export function operatorProof(secret,ts){return createHmac('sha256',secret).update('superwin-operator-inspect-v1\n'+ts+'\nGET\n'+OPERATOR_PATH).digest('hex');}
// Existing ledger fields only. This cannot grant credit or alter a credit facility.
export async function inspectOriginalCredit(client,ownerId){
 const wallet=await client.query("SELECT w.balance::text AS balance_minor,w.credit_limit::text AS credit_limit_minor,f.capacity::text AS capacity_minor,f.outstanding::text AS outstanding_minor,(f.capacity-f.outstanding)::text AS available_credit_minor,f.funder_id FROM sw_rebuild.wallets w LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=w.id WHERE w.id=$1",[ownerId]);
 const agents=await client.query("SELECT u.public_id::text,u.username,u.name,u.role,u.status,w.balance::text AS balance_minor,w.credit_limit::text AS credit_limit_minor,f.capacity::text AS capacity_minor,f.outstanding::text AS outstanding_minor,(f.capacity-f.outstanding)::text AS available_credit_minor,f.funder_id FROM sw_rebuild.users u JOIN sw_rebuild.wallets w ON w.id=u.id LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=u.id WHERE u.role IN('agent','cashier') AND (u.parent_id=$1 OR f.funder_id=$1) ORDER BY u.public_id LIMIT 100",[ownerId]);
 const allocations=await client.query("SELECT t.id,t.amount::text AS amount_minor,t.kind,t.created_at,(SELECT sum(l.delta)::text FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id) AS ledger_net,(SELECT count(*)::int FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id) AS ledger_legs FROM sw_rebuild.transfers t WHERE t.recipient=$1 AND t.kind IN('admin_credit_allocation','operator_owner_topup') ORDER BY t.created_at DESC LIMIT 10",[ownerId]);
 return{wallet:wallet.rows[0]||null,fundedAgents:agents.rows,administrativeAllocations:allocations.rows};
}
export async function inspectOwnerAndSchema(pool){
 const client=await pool.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query("SET LOCAL statement_timeout='2000ms'");
  const owners=await client.query(`SELECT u.id,u.public_id,u.username,u.name,u.role,u.status,w.balance::text AS balance_minor
 FROM sw_rebuild.users u LEFT JOIN sw_rebuild.wallets w ON w.id=u.id
 WHERE lower(trim(coalesce(u.username,'')))=lower($1) OR lower(trim(coalesce(u.name,'')))=lower($1)
 ORDER BY u.id LIMIT 10`,[OPERATOR_TARGET]);
  const lacaso=await client.query("SELECT u.id,u.public_id,u.username,u.name,u.role,u.status,w.balance::text AS balance_minor FROM sw_rebuild.users u JOIN sw_rebuild.wallets w ON w.id=u.id WHERE u.public_id::text='100002' AND u.username='lacaso' AND u.role='owner' AND u.status='active'");
  const originalCredit=lacaso.rows.length===1?await inspectOriginalCredit(client,lacaso.rows[0].id):null;
  const columns=await client.query("SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema='sw_rebuild' ORDER BY table_name,ordinal_position");
  const constraints=await client.query("SELECT conrelid::regclass::text AS relation,contype AS type,pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE connamespace='sw_rebuild'::regnamespace ORDER BY relation,conname");
  const routines=await client.query("SELECT routine_name,data_type FROM information_schema.routines WHERE routine_schema='sw_rebuild' ORDER BY routine_name");
  const reserveGuard=await client.query("SELECT pg_get_functiondef(p.oid) AS definition,pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS security_definer,p.proconfig AS config FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='sw_new_m10' AND p.proname='enforce_house_floor' AND pg_get_function_identity_arguments(p.oid)=''");
  const reserveTriggers=await client.query("SELECT t.tgname AS name,pg_get_triggerdef(t.oid) AS definition FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='sw_rebuild' AND c.relname='wallets' AND NOT t.tgisinternal AND t.tgname='m10_reserved_house_floor'");
  const walletReserveGuards=await client.query("SELECT t.tgname AS trigger_name,pg_get_triggerdef(t.oid) AS trigger_definition,pn.nspname AS function_schema,p.proname AS function_name,pg_get_functiondef(p.oid) AS definition,pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS security_definer,p.proconfig AS config FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_proc p ON p.oid=t.tgfoid JOIN pg_namespace pn ON pn.oid=p.pronamespace WHERE n.nspname='sw_rebuild' AND c.relname='wallets' AND NOT t.tgisinternal AND p.prosrc LIKE '%RESERVED_HOUSE_FUNDS%' ORDER BY t.tgname");
  const clearingReservations=reserveGuard.rows.length?await client.query("SELECT count(*)::int AS count,coalesce(sum(amount_minor),0)::text AS held_minor FROM sw_new_m10.reservations WHERE house_wallet_id='external-clearing'"):{rows:[]};
  const clearing=await client.query("SELECT id,balance::text AS balance_minor FROM sw_rebuild.wallets WHERE id='external-clearing'");
  const receipt=await client.query("SELECT t.id,t.sender,t.recipient,t.amount::text AS amount_minor,t.kind,(SELECT sum(l.delta)::text FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id) AS ledger_net,(SELECT count(*)::int FROM sw_rebuild.ledger l WHERE l.transfer_id=t.id) AS ledger_legs,(SELECT a.details FROM sw_rebuild.audit a WHERE a.event IN('operator_owner_topup','admin_credit_allocation') AND a.target=t.recipient AND a.details->>'transfer_id'=t.id ORDER BY a.id DESC LIMIT 1) AS audit FROM sw_rebuild.transfers t WHERE t.id IN('operator-owner-topup-ddsagent-20261202-v1','operator-owner-topup-lacaso-20261203-v1','operator-owner-target-lacaso-20261203-v2')");
  await client.query('COMMIT');
  return{target:OPERATOR_TARGET,candidates:owners.rows,lacasoOwner100002:lacaso.rows,originalCredit,reserveGuard:{functions:reserveGuard.rows,triggers:reserveTriggers.rows,clearingReservations:clearingReservations.rows,walletGuards:walletReserveGuards.rows},clearing:clearing.rows,creditReceipt:receipt.rows,ownerCandidateCount:owners.rows.filter(u=>u.role==='owner'&&u.status==='active'&&u.balance_minor!==null).length,columns:columns.rows,constraints:constraints.rows,routines:routines.rows,readOnly:true};
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
export function createOperatorInspection({createPool,env=process.env,now=Date.now}){
 const response=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==OPERATOR_PATH)return null;
  const ts=request.headers.get('x-operator-time')||'',proof=request.headers.get('x-operator-signature')||'',secret=env.SW_OPERATOR_INSPECT_SECRET;
  if(request.method!=='GET'||url.search||!secret||!/^\d{10,12}$/.test(ts)||Math.abs(now()/1000-Number(ts))>30||!/^[a-f0-9]{64}$/.test(proof)||!timingSafeEqual(Buffer.from(operatorProof(secret,ts)),Buffer.from(proof)))return response({error:'NOT_FOUND'},404);
  let pool;try{pool=createPool();return response(await inspectOwnerAndSchema(pool));}catch{return response({error:'OPERATOR_INSPECTION_UNAVAILABLE'},503);}finally{if(pool)await pool.end().catch(()=>{});}
 };
}
