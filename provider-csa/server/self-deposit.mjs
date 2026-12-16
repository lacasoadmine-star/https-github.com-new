import {createHash,randomUUID} from 'node:crypto';
import{PROMOTION_SCHEMA}from'./promotion-control.mjs';
import {readBody} from './contract.mjs';
import {swPaymentPhone,verifyMobileMoneyReceipt} from './native-mobile-money-plan.mjs';

export const SELF_DEPOSIT_PATH='/api/self-deposit';
export const SELF_DEPOSIT_ACCOUNT='0999999482';
const sha=s=>createHash('sha256').update(s).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(body,status=200)=>Response.json(body,{status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const origins=new Set(['https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net','https://nextwin.superwinn.net','https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
export const SELF_DEPOSIT_SCHEMA=`CREATE SCHEMA IF NOT EXISTS sw_self_deposit;
CREATE TABLE IF NOT EXISTS sw_self_deposit.requests(
 id text PRIMARY KEY,user_id text NOT NULL REFERENCES sw_rebuild.users(id),request_key uuid NOT NULL,
 purpose text NOT NULL CHECK(purpose IN('player','agent')),fingerprint text NOT NULL,
 amount bigint NOT NULL CHECK(amount>0),reference text NOT NULL,receiver text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','credited')),
 transfer_id text UNIQUE REFERENCES sw_rebuild.transfers(id),proof jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),credited_at timestamptz,
 UNIQUE(user_id,request_key),CHECK((status='credited')=(transfer_id IS NOT NULL)));
CREATE UNIQUE INDEX IF NOT EXISTS self_deposit_credited_reference ON sw_self_deposit.requests(upper(reference)) WHERE status='credited';
CREATE TABLE IF NOT EXISTS sw_self_deposit.rejections(
 request_id text PRIMARY KEY REFERENCES sw_self_deposit.requests(id),
 error_code text NOT NULL, http_status integer NOT NULL CHECK(http_status BETWEEN 400 AND 499));`;
export async function installSelfDeposits(pool){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='5000ms'");await c.query("SELECT pg_advisory_xact_lock(hashtextextended('superwin-self-deposit-v1',0))");await c.query(SELF_DEPOSIT_SCHEMA);await c.query(PROMOTION_SCHEMA);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}

export function selfDepositInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['key','purpose','amount','receipt'].includes(k)))fail('INVALID_DEPOSIT_REQUEST');
 if(!['player','agent'].includes(body.purpose)||typeof body.key!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.key))fail('INVALID_DEPOSIT_REQUEST');
 if(typeof body.amount!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(body.amount))fail('INVALID_AMOUNT');
 const [a,b='']=body.amount.split('.'),amount=BigInt(a)*100n+BigInt(b.padEnd(2,'0'));
 const min=body.purpose==='player'?10000n:1000000n,max=body.purpose==='player'?100000000n:1000000000n;
 if(amount<min||amount>max)fail('AMOUNT_OUTSIDE_DEPOSIT_LIMITS');
 if(typeof body.receipt!=='string'||body.receipt.trim().length<6||body.receipt.length>4000||body.receipt.includes('\0'))fail('PAYMENT_RECEIPT_REQUIRED');
 const receipt=body.receipt.trim(),urls=[...receipt.matchAll(/https?:\/\/[^\s<>]+/gi)].map(m=>m[0].replace(/[).,]+$/,''));
 let receiptUrl=null,reference='';
 for(const value of urls){let u;try{u=new URL(value);}catch{fail('INVALID_RECEIPT_LINK');}if(u.protocol!=='https:'||u.username||u.password||u.port||!['transactioninfo.ethiotelecom.et','apps.ethiotelecom.et'].includes(u.hostname))fail('OFFICIAL_TELEBIRR_RECEIPT_REQUIRED');const m=u.pathname.match(/^\/receipt\/([a-z0-9]{6,40})\/?$/i);if(!m)fail('INVALID_RECEIPT_LINK');if(reference&&reference!==m[1].toUpperCase())fail('MULTIPLE_RECEIPTS');reference=m[1].toUpperCase();receiptUrl=u.href;}
 for(const m of receipt.replace(/https?:\/\/[^\s<>]+/gi," ").matchAll(/\b(?:transaction\s*(?:number|no\.?|id)|reference(?:\s*(?:number|no\.?|id))?|ref\b\.?|receipt\s*(?:number|no\.?))\s*(?:is\s+)?[:#-]?\s*([a-z0-9]{6,40})\b/gi)){
  const id=m[1].toUpperCase();
  if(id==='099999948'||id===SELF_DEPOSIT_ACCOUNT)continue;
  if(reference&&reference!==id)fail('MULTIPLE_RECEIPTS');
  reference=id;
 }
 if(!reference||reference==='099999948'||reference===SELF_DEPOSIT_ACCOUNT)fail('TRANSACTION_NUMBER_REQUIRED');
 return{key:body.key.toLowerCase(),purpose:body.purpose,amount,receipt,receiptUrl,reference};
}
async function identity(c,request,now){
 const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)fail('LOGIN_REQUIRED',401);
 const r=await c.query(`SELECT u.id,u.role,u.status,u.created_at,
 coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier' ORDER BY a.id DESC LIMIT 1),to_jsonb(u)->>'tier',to_jsonb(u)->>'agent_tier','agent') tier
 FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u`,[[token,sha(token)],now()]);
 if(r.rowCount!==1)fail('LOGIN_REQUIRED',401);const u=r.rows[0];if(u.status!=='active')fail('ACCOUNT_NOT_ACTIVE',403);return u;
}
export function selfDepositPurpose(user){if(user.role==='player')return'player';if(user.role==='agent'&&['master_agent','super_agent'].includes(user.tier))return'agent';fail('SELF_DEPOSIT_NOT_ALLOWED',403);}

const definitiveReceiptErrors = new Set([
 'not_completed', 'receiver_mismatch', 'receiver_unknown', 'amount_mismatch',
 'account_mismatch', 'date_unknown', 'too_old'
]);

function verificationRejection(status, payload) {
 if (!payload || payload.success !== false || payload.retryable === true) return null;
 if (status === 409 && payload.code === 'duplicate' && payload.duplicate === true)
  return {error_code:'RECEIPT_ALREADY_USED',http_status:409};
 if (status === 404 && payload.code === 'not_found')
  return {error_code:'RECEIPT_NOT_FOUND',http_status:422};
 if ((status === 422 && definitiveReceiptErrors.has(payload.code)) ||
     (status === 400 && ['invalid_reference','bank_not_identified'].includes(payload.code)))
  return {error_code:'RECEIPT_DETAILS_DO_NOT_MATCH',http_status:409};
 return null;
}

export function createSelfDeposits({pool,env=process.env,fetcher=fetch,now=Date.now,onError=()=>{}}){
 const checkKey=env.SW_SELF_DEPOSIT_CHECK_KEY||env.CHECK_ET_API_KEY;
 const active=new Map();
 async function transaction(work){const c=await pool.connect();try{await c.query('BEGIN');await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL statement_timeout='4000ms'; SET LOCAL lock_timeout='1500ms'");const result=await work(c);await c.query('COMMIT');return result;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
 async function state(c,u,purpose){
  const limit=purpose==='player'?{min:'100',max:'1000000'}:{min:'10000',max:'10000000'};
  const history=(await c.query(`
   SELECT r.id,r.amount::text amount_minor,r.reference,
    CASE WHEN r.status='credited' THEN 'credited'
         WHEN x.request_id IS NOT NULL THEN 'rejected' ELSE r.status END status,
    r.created_at,r.credited_at,r.transfer_id,r.proof->>'transaction_date' transaction_date
   FROM sw_self_deposit.requests r
   LEFT JOIN sw_self_deposit.rejections x ON x.request_id=r.id
   WHERE r.user_id=$1 AND r.purpose=$2 ORDER BY r.created_at DESC,r.id DESC LIMIT 30
  `,[u.id,purpose])).rows;
  return{purpose,currency:'ETB',account:SELF_DEPOSIT_ACCOUNT,name:'Superwin',...limit,available:Boolean(checkKey),history};
 }
 async function receipt(c,row,replayed){const w=(await c.query('SELECT balance::text FROM sw_rebuild.wallets WHERE id=$1',[row.user_id])).rows[0];return{ok:true,status:'credited',id:row.id,currency:'ETB',amount_minor:String(row.amount),balance_minor:w.balance,transfer_id:row.transfer_id,replayed};}
 async function readRejection(c,id) {
  return (await c.query('SELECT error_code,http_status FROM sw_self_deposit.rejections WHERE request_id=$1',[id])).rows[0];
 }
 async function recordRejection(c,id,failure) {
  await c.query('INSERT INTO sw_self_deposit.rejections(request_id,error_code,http_status) VALUES($1,$2,$3)',[id,failure.error_code,failure.http_status]);
  return {failure};
 }
 function outcomeResponse(outcome) {
  if (outcome.failure) return json({error:outcome.failure.error_code,status:'rejected'},outcome.failure.http_status);
  return json(outcome);
 }
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==SELF_DEPOSIT_PATH)return null;
  try{
   if(!['GET','POST'].includes(request.method))fail('METHOD_NOT_ALLOWED',405);if(url.search)fail('INVALID_DEPOSIT_REQUEST');
   if(request.method==='GET')return json(await transaction(async c=>{const u=await identity(c,request,now);return state(c,u,selfDepositPurpose(u));}));
   if(!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);
   let input,invalid;
   try{
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    const raw=new TextDecoder('utf8',{fatal:true}).decode(await readBody(request,8192));
    const parsed=JSON.parse(raw);
    input=selfDepositInput(parsed);
    // The validated deposit is a flat record of four strings. Count actual
    // JSON keys, ignoring escaped quotes and punctuation inside receipt text.
    // An overwritten field (including an escaped key) must not reach Check.et.
    const keys=[...raw.matchAll(/"(?:[^"\\]|\\.)*"\s*(:?)/g)].filter(m=>m[1]===':');
    if(keys.length!==Object.keys(parsed).length)fail('INVALID_DEPOSIT_REQUEST');
   }catch(e){invalid=e;}
   const prepared=await transaction(async c=>{
    const u=await identity(c,request,now),purpose=selfDepositPurpose(u);
    if(invalid){if(invalid.status)throw invalid;fail('INVALID_DEPOSIT_REQUEST');}
    if(purpose!==input.purpose)fail('SELF_DEPOSIT_NOT_ALLOWED',403);
    if(!checkKey)fail('VERIFICATION_UNAVAILABLE',503);
    const fingerprint=sha(JSON.stringify([input.purpose,String(input.amount),input.reference,input.receipt]));
    const setting=(await c.query("SELECT details->>'value' value FROM sw_rebuild.audit WHERE event='owner_service_control' AND details->>'action'=$1 ORDER BY id DESC LIMIT 1",['self_deposit_'+input.purpose])).rows[0];if(setting?.value==='false')fail('DEPOSIT_TEMPORARILY_UNAVAILABLE',403);
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['self-deposit:'+u.id+':'+input.key]);
    let row=(await c.query('SELECT * FROM sw_self_deposit.requests WHERE user_id=$1 AND request_key=$2 FOR UPDATE',[u.id,input.key])).rows[0];
    if(row&&row.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);
    if(!row){const pending=(await c.query("SELECT count(*)::int n FROM sw_self_deposit.requests WHERE user_id=$1 AND created_at>now()-interval '1 minute'",[u.id])).rows[0].n;if(pending>=5)fail('PLEASE_WAIT_BEFORE_RETRYING',429);row=(await c.query('INSERT INTO sw_self_deposit.requests(id,user_id,request_key,purpose,fingerprint,amount,reference,receiver) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[randomUUID(),u.id,input.key,input.purpose,fingerprint,String(input.amount),input.reference,SELF_DEPOSIT_ACCOUNT])).rows[0];}
    if(row.status==='credited')return{completed:await receipt(c,row,true)};
    const failure=await readRejection(c,row.id);
    if(failure)return{failure};
    const old=(await c.query('SELECT 1 FROM sw_rebuild.used_receipts WHERE upper(reference)=upper($1) LIMIT 1',[input.reference])).rowCount;
    if(old)return recordRejection(c,row.id,{error_code:'RECEIPT_ALREADY_USED',http_status:409});
    return{u,row};
   });
   if(prepared.completed)return json(prepared.completed);
   if(prepared.failure)return outcomeResponse(prepared);
   const {u,row}=prepared;
   if(active.has(row.id))return outcomeResponse(await active.get(row.id));
   const work=(async()=>{
    // Lock the same request as the credit transaction. This also serializes outcomes across replicas.
    const reject=async failure=>transaction(async c=>{
     const locked=(await c.query('SELECT * FROM sw_self_deposit.requests WHERE id=$1 FOR UPDATE',[row.id])).rows[0];
     if(locked.status==='credited')return receipt(c,locked,true);
     const previous=await readRejection(c,row.id);
     return previous?{failure:previous}:recordRejection(c,row.id,failure);
    });
    const providerKey='superwin-self-'+row.id;
    const body={bank:'telebirr',transaction_number:input.reference,account_number:swPaymentPhone(SELF_DEPOSIT_ACCOUNT),expected_amount:Number(input.amount)/100,require_receiver_match:true,client_request_id:providerKey,...(input.receiptUrl?{receipt_url:input.receiptUrl}:{receipt_text:input.receipt})};
    let response;try{response=await fetcher('https://api.check.et/api/v1/verify',{method:'POST',headers:{authorization:'Bearer '+checkKey,'content-type':'application/json','idempotency-key':providerKey},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(12000)});}catch{fail('PAYMENT_NOT_CONFIRMED_RETRY_SAME_REQUEST',503);}
    if(response.status===429){await response.body?.cancel();fail('VERIFICATION_BUSY_RETRY_SAME_REQUEST',503);}
    const raw=await response.text();if(raw.length>131072)fail('PAYMENT_NOT_CONFIRMED',503);let payload;try{payload=JSON.parse(raw);}catch{fail('PAYMENT_NOT_CONFIRMED',503);}
    if(response.status!==200){
     const failure=verificationRejection(response.status,payload);
     if(failure)return reject(failure);
     fail('PAYMENT_NOT_CONFIRMED_RETRY_SAME_REQUEST',503);
    }
    const checked=verifyMobileMoneyReceipt(payload,{reference:input.reference,amount:input.amount,receiver:SELF_DEPOSIT_ACCOUNT,notBefore:u.created_at,bank:'telebirr'},v=>{if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(String(v)))throw Error();const[a,b='']=String(v).split('.');return BigInt(a)*100n+BigInt(b.padEnd(2,'0'));},now);
    if(!checked.ok||payload.checks?.receiver!=='match'||payload.code!=='verified')
     return reject({error_code:'RECEIPT_DETAILS_DO_NOT_MATCH',http_status:409});
    return transaction(async c=>{
     const actor=await identity(c,request,now);if(actor.id!==row.user_id||selfDepositPurpose(actor)!==row.purpose)fail('SELF_DEPOSIT_NOT_ALLOWED',403);
     const setting=(await c.query("SELECT details->>'value' value FROM sw_rebuild.audit WHERE event='owner_service_control' AND details->>'action'=$1 ORDER BY id DESC LIMIT 1",['self_deposit_'+row.purpose])).rows[0];if(setting?.value==='false')fail('DEPOSIT_TEMPORARILY_UNAVAILABLE',403);
     const locked=(await c.query('SELECT * FROM sw_self_deposit.requests WHERE id=$1 FOR UPDATE',[row.id])).rows[0];if(locked.status==='credited')return receipt(c,locked,true);
     const failure=await readRejection(c,row.id);
     if(failure)return{failure};
     await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['receipt:'+input.reference]);
     if((await c.query('SELECT 1 FROM sw_rebuild.used_receipts WHERE upper(reference)=upper($1)',[input.reference])).rowCount||(await c.query('SELECT 1 FROM sw_bt.deposit_reviews WHERE upper(reference)=upper($1)',[input.reference])).rowCount)
      return recordRejection(c,row.id,{error_code:'RECEIPT_ALREADY_USED',http_status:409});
     const wallets=(await c.query('SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[row.user_id,'external-clearing']])).rows;if(wallets.length!==2)fail('WALLET_UNAVAILABLE',503);
     const balance=BigInt(wallets.find(w=>w.id===row.user_id).balance),limit=(await c.query('SELECT max_balance::text FROM sw_rebuild.account_limits WHERE user_id=$1',[row.user_id])).rows[0];if(balance<0n||balance+input.amount>BigInt(Number.MAX_SAFE_INTEGER)||limit?.max_balance!=null&&balance+input.amount>BigInt(limit.max_balance))fail('BALANCE_LIMIT_EXCEEDED',409);
     const transfer='self-deposit:'+row.id;
     await c.query("INSERT INTO sw_rebuild.used_receipts(reference,kind,request_id) VALUES($1,'deposit',$2)",[input.reference,row.id]);
     await c.query("UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id='external-clearing'",[String(input.amount)]);
     await c.query('UPDATE sw_rebuild.wallets SET balance=balance+$1::bigint WHERE id=$2',[String(input.amount),row.user_id]);
     await c.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,'external-clearing',$2,$3::bigint,'telebirr_deposit',$2,$4)",[transfer,row.user_id,String(input.amount),'Officially verified Telebirr '+row.purpose+' self deposit']);
     await c.query("INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,'external-clearing',$2::bigint),($1,$3,$4::bigint)",[transfer,String(-input.amount),row.user_id,String(input.amount)]);
     await c.query("INSERT INTO sw_rebuild.transfer_funding(transfer_id,funding) VALUES($1,'balance')",[transfer]);
     const proof=checked.proof;await c.query("UPDATE sw_self_deposit.requests SET status='credited',transfer_id=$1,proof=$2::jsonb,credited_at=now() WHERE id=$3",[transfer,JSON.stringify({...proof,amount:String(proof.amount)}),row.id]);
     await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'verified_self_deposit',$1,$2::jsonb)",[row.user_id,JSON.stringify({transfer_id:transfer,request_id:row.id,purpose:row.purpose,reference:input.reference,amount_minor:String(input.amount),verified_cash:true})]);
     await c.query('INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)',[transfer,row.user_id,'Deposit confirmed · +'+(Number(input.amount)/100).toFixed(2)+' ETB']);
     return receipt(c,{...row,transfer_id:transfer},false);
    });
   })();active.set(row.id,work);try{return outcomeResponse(await work);}finally{if(active.get(row.id)===work)active.delete(row.id);}
  }catch(e){if(!e.status)onError({event:'self_deposit_failed',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});return json({error:e.status?e.code:e.code==='23505'?'RECEIPT_ALREADY_USED':'PAYMENT_NOT_CONFIRMED_RETRY_SAME_REQUEST'},e.status|| (e.code==='23505'?409:503));}
 };
}
