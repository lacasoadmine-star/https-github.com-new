// Additive subordinate-account creation on the original canonical user tables.
// No schema installation, existing-account update, credit or ledger movement.
import {createHash,createHmac,randomUUID,pbkdf2} from 'node:crypto';
import {promisify} from 'node:util';
import {readBody} from './contract.mjs';

export const AGENT_CREATION_PATH='/api/agent-creation';
const derive=promisify(pbkdf2),hash=s=>createHash('sha256').update(s).digest('hex');
const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
const tiers=['master_agent','super_agent','agent','sub_agent'];
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const tierSql=`coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier' ORDER BY a.id DESC LIMIT 1),to_jsonb(u)->>'tier',to_jsonb(u)->>'agent_tier','agent')`;

export function allowedAgentTiers(actor){
 if(actor?.status!=='active')return [];
 if(actor.role==='owner')return [...tiers];
 if(actor.role!=='agent')return [];
 const index=tiers.indexOf(actor.tier);
 return index<0?[]:tiers.slice(index+1);
}

function creationInput(body){
 const keys=['request_id','username','name','password','tier','currency','phone','country','address'];
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))fail('INVALID_AGENT_REQUEST');
 if(typeof body.request_id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.request_id))fail('INVALID_REQUEST_ID');
 if(typeof body.username!=='string'||! /^[a-zA-Z0-9_.-]{3,40}$/.test(body.username.trim()))fail('INVALID_AGENT_USERNAME');
 if(typeof body.password!=='string'||body.password.length<12||body.password.length>128||body.password.includes('\0'))fail('PASSWORD_MUST_BE_12_TO_128_CHARACTERS');
 if(body.currency!=='ETB'||!tiers.includes(body.tier))fail('INVALID_AGENT_TYPE');
 for(const[key,max]of Object.entries({name:80,phone:30,country:50,address:400}))if(body[key]!==undefined&&(typeof body[key]!=='string'||body[key].includes('\0')||body[key].trim().length>max))fail('INVALID_AGENT_DETAILS');
 if(!body.name?.trim())fail('AGENT_NAME_REQUIRED');
 return {...body,request_id:body.request_id.toLowerCase(),username:body.username.trim().toLowerCase(),name:body.name.trim(),phone:body.phone?.trim()||'',country:body.country?.trim()||'',address:body.address?.trim()||''};
}

export function createAgentCreation({pool,env=process.env,now=Date.now,onError=()=>{}}){
 return async request=>{
  const url=new URL(request.url);
  if(url.pathname!==AGENT_CREATION_PATH)return null;
  if(!['GET','POST'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
  let c;
  try{
   if(url.search)fail('INVALID_AGENT_REQUEST');
   const write=request.method==='POST';
   if(write&&!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);
   const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(!token)fail('LOGIN_REQUIRED',401);
   let body;
   if(write){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    try{body=creationInput(JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(await readBody(request,4096))));}catch(e){if(e.status)throw e;fail('INVALID_AGENT_REQUEST');}
    if(!env.CSA_SECRET)fail('AGENT_CREATION_UNAVAILABLE',503);
   }
   c=await pool.connect();
   await c.query(write?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
   await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL statement_timeout='4000ms'; SET LOCAL lock_timeout='1500ms'");
   const auth=await c.query(`SELECT u.id,u.public_id::text,u.username,u.role,u.status,${tierSql} tier FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2${write?' FOR SHARE OF s,u':''}`,[[token,hash(token)],now()]);
   if(auth.rowCount!==1)fail('LOGIN_REQUIRED',401);
   const actor=auth.rows[0];
   if(actor.status!=='active'||!['owner','agent','cashier'].includes(actor.role))fail('AGENT_ACCESS_REQUIRED',403);
   const allowed=allowedAgentTiers(actor);
   if(!write){
    const columns=(await c.query("SELECT column_name,column_default,is_identity FROM information_schema.columns WHERE table_schema='sw_rebuild' AND table_name='users'")).rows;
    const fields=new Set(columns.map(r=>r.column_name)),identifier=columns.find(r=>r.column_name==='public_id');
    const ready=['id','public_id','username','name','role','status','password','salt','parent_id','email','phone','country','address'].every(k=>fields.has(k))&&Boolean(identifier?.column_default||identifier?.is_identity==='YES');
    const rows=await c.query(`WITH RECURSIVE tree AS(SELECT id,ARRAY[id] path FROM sw_rebuild.users WHERE id=$1 UNION ALL SELECT u.id,t.path||u.id FROM sw_rebuild.users u JOIN tree t ON u.parent_id=t.id WHERE cardinality(t.path)<32 AND NOT u.id=ANY(t.path)) SELECT u.id,${tierSql} tier FROM sw_rebuild.users u WHERE u.role='agent' AND ($2::boolean OR u.id IN(SELECT id FROM tree)) ORDER BY u.public_id LIMIT 1000`,[actor.id,actor.role==='owner']);
    await c.query('COMMIT');
    return json({actor:{id:actor.id,public_id:actor.public_id,username:actor.username,tier:actor.role==='owner'?'owner':actor.tier},currency:'ETB',can_create_agents:ready&&allowed.length>0,allowed_tiers:ready?allowed:[],creation_available:ready,agent_tiers:rows.rows});
   }
   if(!allowed.includes(body.tier))fail('AGENT_HIERARCHY_FORBIDDEN',403);
   // One actor/key, one original receipt, including ambiguous network retries.
   // The keyed digest retains neither password nor password hash in audit data.
   const fingerprint=createHmac('sha256',env.CSA_SECRET).update('superwin-agent-create-v1\n'+JSON.stringify(body)).digest('hex');
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['agent-create:'+actor.id+':'+body.request_id]);
   const prior=await c.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event='agent_account_created' AND details->>'request_id'=$2 ORDER BY id DESC LIMIT 2",[actor.id,body.request_id]);
   if(prior.rowCount){
    if(prior.rowCount!==1||prior.rows[0].details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);
    await c.query('COMMIT');return json({...prior.rows[0].details.receipt,replayed:true});
   }
   const collision=await c.query('SELECT 1 FROM sw_rebuild.users WHERE lower(username)=lower($1) LIMIT 1',[body.username]);
   if(collision.rowCount)fail('USERNAME_ALREADY_USED',409);
   const id=randomUUID(),salt=randomUUID(),password=(await derive(body.password,salt,100000,32,'sha256')).toString('hex');
   const created=await c.query(`INSERT INTO sw_rebuild.users(id,username,name,role,status,parent_id,password,salt,email,phone,country,address) VALUES($1,$2,$3,'agent','active',$4,$5,$6,'',$7,$8,$9) RETURNING id,public_id::text,username,name,role,status,parent_id,created_at`,[id,body.username,body.name,actor.id,password,salt,body.phone,body.country,body.address]);
   // The same original wallet identity starts at zero. No money is allocated.
   await c.query('INSERT INTO sw_rebuild.wallets(id,balance) VALUES($1,0)',[id]);
   await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_access_change',$2,$3::jsonb)",[actor.id,id,JSON.stringify({action:'tier',value:body.tier,source:'agent_creation_v1',parent_id:actor.id,reason:'Created subordinate Agent'})]);
   const receipt={ok:true,request_id:body.request_id,account:{...created.rows[0],tier:body.tier,currency:'ETB',balance:'0'},parent:{id:actor.id,public_id:actor.public_id,username:actor.username}};
   await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'agent_account_created',$2,$3::jsonb)",[actor.id,id,JSON.stringify({request_id:body.request_id,fingerprint,tier:body.tier,parent_id:actor.id,receipt})]);
   await c.query('COMMIT');return json({...receipt,replayed:false},201);
  }catch(e){
   if(c)await c.query('ROLLBACK').catch(()=>{});
   if(e.code==='23505')return json({error:'USERNAME_ALREADY_USED'},409);
   if(!e.status)onError({event:'agent_account_creation_failed',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});
   return json({error:e.status?e.code:'AGENT_CREATION_UNCONFIRMED'},e.status||503);
  }finally{c?.release();}
 };
}
