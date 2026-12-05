import {createHash} from 'node:crypto';

export const FUNDING_PATH='/api/owner-funding';
export const AGENT_ORIGIN='https://superwin-agent.apdiy61.workers.dev';
export const MAX_FUNDING_MINOR=1000000000000n;
const MAX_BALANCE=BigInt(Number.MAX_SAFE_INTEGER);
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const hash=value=>createHash('sha256').update(value).digest('hex');
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export function fundingAmount(value){
 if(typeof value!=='string'||!/^\d{1,11}(?:\.\d{1,2})?$/.test(value))fail('Geli tiro ETB sax ah, ugu badnaan laba jajab.');
 const [whole,fraction='']=value.split('.'),minor=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
 if(minor<1n||minor>MAX_FUNDING_MINOR)fail('Tirada waa inay u dhexeyso 0.01 iyo 10,000,000,000 ETB.');
 return minor;
}
function submission(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['amount','notes','key','confirmed'].includes(k)))fail('INVALID_FUNDING_REQUEST');
 if(body.confirmed!==true)fail('CONFIRMATION_REQUIRED');
 if(typeof body.key!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.key))fail('INVALID_REQUEST_KEY');
 if(typeof body.notes!=='string'||body.notes.length>300)fail('Notes must be at most 300 characters.');
 return{amount:fundingAmount(body.amount),notes:body.notes.trim(),key:body.key.toLowerCase()};
}
async function owner(client,request,now){
 const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)fail('LOGIN_REQUIRED',401);
 const result=await client.query(`SELECT u.id,u.public_id,u.username,u.name,u.role,u.status FROM sw_rebuild.sessions s
 JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u`,[[token,hash(token)],now()]);
 if(result.rowCount!==1)fail('LOGIN_REQUIRED',401);
 const user=result.rows[0];
 if(user.role!=='owner'||user.status!=='active'||user.username!=='lacaso'||String(user.public_id)!=='100002')fail('OWNER_ONLY',403);
 return user;
}
async function readState(client,user){
 const wallet=await client.query('SELECT balance::text FROM sw_rebuild.wallets WHERE id=$1',[user.id]);
 if(wallet.rowCount!==1)fail('OWNER_WALLET_UNAVAILABLE',503);
 const history=await client.query(`SELECT details,created_at FROM sw_rebuild.audit WHERE actor=$1 AND target=$1
 AND event='admin_credit_allocation' AND details->>'source'='owner_funding_page' ORDER BY id DESC LIMIT 30`,[user.id]);
 return{owner:{public_id:user.public_id,username:user.username,name:user.name},currency:'ETB',balance_minor:wallet.rows[0].balance,
  history:history.rows.map(r=>({...r.details,created_at:r.created_at}))};
}
export function createOwnerFunding({pool,now=Date.now,onError=()=>{}}){
 return async request=>{
  if(new URL(request.url).pathname!==FUNDING_PATH)return null;
  if(!['GET','POST'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
  let client;
  try{
   let input;
   if(request.method==='POST'){
    if(request.headers.get('origin')!==AGENT_ORIGIN)fail('ORIGIN_NOT_ALLOWED',403);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    if(Number(request.headers.get('content-length')||0)>4096)fail('REQUEST_TOO_LARGE',413);
    const reader=request.body?.getReader();if(!reader)fail('INVALID_JSON');
    const chunks=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>4096){await reader.cancel();fail('REQUEST_TOO_LARGE',413);}chunks.push(value);}}finally{reader.releaseLock();}
    let body;try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('INVALID_JSON');}
    input=submission(body);
   }
   client=await pool.connect();
   await client.query('BEGIN');
   await client.query('SET LOCAL search_path=pg_catalog,sw_rebuild,public');
   await client.query("SET LOCAL lock_timeout='2000ms'");
   await client.query("SET LOCAL statement_timeout='5000ms'");
   const user=await owner(client,request,now);
   if(!input){const state=await readState(client,user);await client.query('COMMIT');return json(state);}
   const transferId='owner-funding:'+hash(user.id+'\n'+input.key);
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[transferId]);
   const previous=await client.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND target=$1 AND event='admin_credit_allocation' AND details->>'transfer_id'=$2",[user.id,transferId]);
   if(previous.rowCount){
    const receipt=previous.rows[0].details;
    if(previous.rowCount!==1||receipt.amount_minor!==String(input.amount)||receipt.notes!==input.notes||receipt.source!=='owner_funding_page')fail('REQUEST_KEY_CONFLICT',409);
    const state=await readState(client,user);await client.query('COMMIT');return json({...state,receipt,replayed:true});
   }
   const wallets=await client.query('SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[user.id,'external-clearing']]);
   if(wallets.rowCount!==2)fail('CANONICAL_WALLETS_UNAVAILABLE',503);
   const before=BigInt(wallets.rows.find(w=>w.id===user.id).balance),clearing=BigInt(wallets.rows.find(w=>w.id==='external-clearing').balance),after=before+input.amount;
   if(before<0n||after>MAX_BALANCE||clearing-input.amount<-(1n<<63n))fail('BALANCE_LIMIT_EXCEEDED',409);
   await client.query("UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id='external-clearing'",[String(input.amount)]);
   await client.query('UPDATE sw_rebuild.wallets SET balance=balance+$1::bigint WHERE id=$2',[String(input.amount),user.id]);
   await client.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,'external-clearing',$2,$3::bigint,'admin_credit_allocation',$2,$4)",[transferId,user.id,String(input.amount),input.notes||'Owner Maalgelinta']);
   await client.query("INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,'external-clearing',$2::bigint),($1,$3,$4::bigint)",[transferId,String(-input.amount),user.id,String(input.amount)]);
   await client.query("INSERT INTO sw_rebuild.transfer_funding(transfer_id,funding) VALUES($1,'balance')",[transferId]);
   const receipt={transfer_id:transferId,owner_id:user.id,currency:'ETB',amount_minor:String(input.amount),before_minor:String(before),after_minor:String(after),notes:input.notes,source:'owner_funding_page',verified_cash:false};
   await client.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'admin_credit_allocation',$1,$2::jsonb)",[user.id,JSON.stringify(receipt)]);
   await client.query("INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)",[transferId+':'+user.id,user.id,'Maalgelinta · +'+(Number(input.amount)/100).toFixed(2)+' ETB']);
   const state=await readState(client,user);await client.query('COMMIT');return json({...state,receipt,replayed:false});
  }catch(error){
   if(client)await client.query('ROLLBACK').catch(()=>{});
   if(!error.status)onError({event:'owner_funding_failed',code:error.code||'INTERNAL_ERROR'});
   return json({error:error.status?error.code:'Maalgelinta lama xaqiijin. Ku celi isla codsiga.'},error.status||503);
  }finally{client?.release();}
 };
}
