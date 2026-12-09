// Explicit Owner account maintenance. Existing identities and wallets stay in
// place; this endpoint never accepts roles, permissions, balances or credits.
import{createHash,createHmac,randomUUID,pbkdf2}from'node:crypto';
import{promisify}from'node:util';
import{readBody}from'./contract.mjs';
export const OWNER_ACCOUNT_PATH='/api/owner/account';
const derive=promisify(pbkdf2),hash=s=>createHash('sha256').update(s).digest('hex');
const origins=new Set(['https://superwin-agent.apdiy61.workers.dev','https://agent.superwinn.net','https://agentsystem.superwinn.net']);
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const uuid=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s);
function input(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['action','user_id','request_id','confirm_username','confirmed','reason','profile','password'].includes(k)))fail('INVALID_ACCOUNT_REQUEST');
 if(!['profile','password'].includes(body.action)||!uuid(body.request_id)||typeof body.user_id!=='string'||body.user_id.length>128||!body.user_id)fail('INVALID_ACCOUNT_REQUEST');
 if(body.confirmed!==true||typeof body.confirm_username!=='string'||body.confirm_username.length>40)fail('ACCOUNT_CONFIRMATION_REQUIRED');
 if(typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.length>300)fail('CHANGE_REASON_REQUIRED');
 if(body.action==='password'){
  if(body.profile!==undefined||typeof body.password!=='string'||body.password.length<12||body.password.length>128)fail('PASSWORD_MUST_BE_12_TO_128_CHARACTERS');
 }else{
  const p=body.profile;
  if(body.password!==undefined||!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!['username','name','email','phone','country','address'].includes(k)))fail('INVALID_ACCOUNT_PROFILE');
  for(const[k,max]of Object.entries({username:40,name:80,email:120,phone:30,country:50,address:400}))if(p[k]!==undefined&&(typeof p[k]!=='string'||p[k].includes('\0')||p[k].trim().length>max))fail('INVALID_ACCOUNT_PROFILE');
  if(p.username!==undefined&&!/^[a-zA-Z0-9_+.-]{3,40}$/.test(p.username.trim()))fail('INVALID_USERNAME');
  if(p.name!==undefined&&!p.name.trim())fail('ACCOUNT_NAME_REQUIRED');
  if(p.email?.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim()))fail('INVALID_EMAIL');
 }
 return{...body,request_id:body.request_id.toLowerCase(),reason:body.reason.trim()};
}
export function createOwnerAccounts({pool,env=process.env,now=Date.now,onError=()=>{}}){
 return async request=>{
  const url=new URL(request.url);if(url.pathname!==OWNER_ACCOUNT_PATH)return null;
  if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
  let client;
  try{
   if(url.search||!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);
   const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)fail('LOGIN_REQUIRED',401);
   if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
   let body;try{body=input(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readBody(request,8192))));}catch(e){if(e.status)throw e;fail('INVALID_ACCOUNT_REQUEST');}
   if(!env.CSA_SECRET)fail('ACCOUNT_SERVICE_UNAVAILABLE',503);
   client=await pool.connect();await client.query('BEGIN');await client.query('SET LOCAL search_path=pg_catalog,sw_rebuild,public');await client.query("SET LOCAL lock_timeout='1500ms'");await client.query("SET LOCAL statement_timeout='4000ms'");
   const auth=await client.query(`SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
    WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u`,[[token,hash(token)],now()]);
   if(auth.rowCount!==1)fail('LOGIN_REQUIRED',401);const actor=auth.rows[0];
   if(actor.role!=='owner'||actor.status!=='active')fail('OWNER_ACCESS_REQUIRED',403);
   const fingerprint=createHmac('sha256',env.CSA_SECRET).update('superwin-owner-account-v1\n'+JSON.stringify(body)).digest('hex');
   const key='owner-account:'+actor.id+':'+body.request_id;
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);
   const previous=await client.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event='owner_account_maintenance' AND details->>'request_id'=$2 ORDER BY id DESC LIMIT 2",[actor.id,body.request_id]);
   if(previous.rowCount){if(previous.rowCount!==1||previous.rows[0].details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);await client.query('COMMIT');return json({...previous.rows[0].details.receipt,replayed:true});}
   const found=await client.query('SELECT id,role,username,name,email,phone,country,address FROM sw_rebuild.users WHERE id=$1 FOR UPDATE',[body.user_id]);
   const target=found.rows[0];if(!target||!['agent','cashier','player'].includes(target.role)||target.id===actor.id)fail('ACCOUNT_NOT_MANAGEABLE',403);
   if(target.username!==body.confirm_username)fail('ACCOUNT_CONFIRMATION_MISMATCH',409);
   let changed=[];
   if(body.action==='password'){
    // The native Login uses PBKDF2-SHA256,100000 iterations,32 bytes and a UUID salt.
    const salt=randomUUID(),password=(await derive(body.password,salt,100000,32,'sha256')).toString('hex');
    await client.query('UPDATE sw_rebuild.users SET password=$1,salt=$2 WHERE id=$3',[password,salt,target.id]);
    await client.query('DELETE FROM sw_rebuild.sessions WHERE user_id=$1',[target.id]);changed=['password'];
   }else{
    const profile={...target};for(const[k,v]of Object.entries(body.profile))profile[k]=k==='username'?v.trim().toLowerCase():v.trim();
    if(target.role==='player'&&(profile.username!==target.username||profile.phone!==target.phone))fail('PLAYER_PHONE_LOGIN_MUST_STAY_UNCHANGED',409);
    const collision=await client.query('SELECT 1 FROM sw_rebuild.users WHERE lower(username)=lower($1) AND id<>$2 LIMIT 1',[profile.username,target.id]);if(collision.rowCount)fail('USERNAME_ALREADY_USED',409);
    changed=Object.keys(body.profile).filter(k=>String(target[k]??'')!==profile[k]);if(!changed.length)fail('NO_ACCOUNT_CHANGE');
    await client.query('UPDATE sw_rebuild.users SET username=$1,name=$2,email=$3,phone=$4,country=$5,address=$6,first_name=CASE WHEN $8::boolean THEN NULL ELSE first_name END,last_name=CASE WHEN $8::boolean THEN NULL ELSE last_name END WHERE id=$7',[profile.username,profile.name,profile.email,profile.phone,profile.country,profile.address,target.id,changed.includes('name')]);
    target.username=profile.username;
   }
   const receipt={ok:true,request_id:body.request_id,user_id:target.id,username:target.username,action:body.action,sessions_revoked:body.action==='password'};
   await client.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_account_maintenance',$2,$3::jsonb)",[actor.id,target.id,JSON.stringify({request_id:body.request_id,fingerprint,changed,reason:body.reason,receipt})]);
   await client.query('COMMIT');return json({...receipt,replayed:false});
  }catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});if(error.code==='23505')return json({error:'USERNAME_ALREADY_USED'},409);if(!error.status)onError({event:'owner_account_maintenance_failed',code:/^[A-Z0-9]{5}$/.test(error.code||'')?error.code:'INTERNAL_ERROR'});return json({error:error.status?error.code:'ACCOUNT_CHANGE_UNCONFIRMED'},error.status||503);}
  finally{client?.release();}
 };
}
