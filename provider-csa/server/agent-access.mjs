import {createHash} from 'node:crypto';

export const levels=['master_agent','super_agent','agent','sub_agent'];
// Match only the two approved public ID / login pairs. Never use display names.
const existing=new Set([
 '89930bd5ab66135d7e9803a91a48da8803b03ebce9618734bb119d8cd8fdfab7',
 'c12a5f7a0f8edf08a052762a69fc53e70b1af2fdc8ee9fdce78c6aa78353cb07'
]);
const identity=u=>createHash('sha256').update(u.public_id+':'+u.username.toLowerCase()).digest('hex');
export const tierSql=`coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier' ORDER BY a.id DESC LIMIT 1),to_jsonb(u)->>'tier',to_jsonb(u)->>'agent_tier','agent')`;
export const grantSql=`(SELECT a.details->>'allowed' FROM sw_rebuild.audit a
 WHERE a.target=u.id AND a.event='agent_registration_access' ORDER BY a.id DESC LIMIT 1)`;
export function allowedAgentTiers(actor){
 if(actor?.status!=='active')return [];
 if(actor.role==='owner')return [...levels,'super_admin'];
 if(actor.role!=='agent')return [];
 if(actor.tier==='super_admin')return [...levels];
 const index=levels.indexOf(actor.tier);
 if(index<0||!(actor.grant==='true'||(actor.grant==null&&actor.username&&existing.has(identity(actor)))))return [];
 return levels.slice(index+1);
}
export function fail(code,status=400){throw Object.assign(Error(code),{code,status});}
export function checkKeys(body,keys){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!keys.includes(k)))fail('INVALID_AGENT_REQUEST');
}
export function checkKey(key){
 if(typeof key!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key))fail('INVALID_REQUEST_ID');
}
export async function agentAction(c,actor,b){
 const owner=actor.role==='owner';
 if(!owner)fail('OWNER_ONLY',403);
 if(b.action!=='registration')fail('INVALID_AGENT_REQUEST');
 checkKeys(b,['action','request_id','public_id','username','allowed']);
 checkKey(b.request_id);
 if(typeof b.allowed!=='boolean'||typeof b.public_id!=='string'||!/^\d{1,18}$/.test(b.public_id)||typeof b.username!=='string')fail('INVALID_AGENT_REQUEST');
 const target=(await c.query(`SELECT u.id,u.username,u.role,u.status,u.public_id::text,${tierSql} tier
  FROM sw_rebuild.users u WHERE u.public_id=$1::bigint FOR UPDATE`,[b.public_id])).rows[0];
 if(!target||target.role!=='agent'||target.id===actor.id||!levels.includes(target.tier)||target.tier==='sub_agent')fail('AGENT_REQUIRED',403);
 if(target.username!==b.username||target.public_id!==b.public_id)fail('ACCOUNT_CHANGED',409);
 const key=b.request_id.toLowerCase();
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['registration:'+actor.id+':'+key]);
 const prior=(await c.query("SELECT target,details FROM sw_rebuild.audit WHERE actor=$1 AND event='agent_registration_access' AND details->>'request_id'=$2",[actor.id,key])).rows[0];
 if(prior){
  if(prior.target!==target.id||prior.details.allowed!==b.allowed)fail('REQUEST_KEY_CONFLICT',409);
 }else{
  await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'agent_registration_access',$2,$3::jsonb)",[actor.id,target.id,JSON.stringify({request_id:key,allowed:b.allowed})]);
 }
 return {ok:true,request_id:key,public_id:target.public_id,allowed:b.allowed,replayed:!!prior};
}

// Read-only rollout check. Only counts and schema metadata reach service logs.
export async function checkAgentAccess(pool){
 const {rows}=await pool.query(`SELECT u.public_id::text,u.username,u.status,u.role
  FROM sw_rebuild.users u WHERE u.role='agent' AND u.status='active'`);
 const approved=rows.filter(r=>existing.has(identity(r)));
 for(const row of approved)Object.assign(row,(await pool.query(`SELECT ${tierSql} tier,${grantSql} AS grant FROM sw_rebuild.users u WHERE u.public_id=$1`,[row.public_id])).rows[0]);
 const kinds=await pool.query(`SELECT DISTINCT kind FROM (SELECT kind FROM sw_rebuild.transfers
  WHERE sender LIKE 'credit-line:%' OR recipient LIKE 'credit-line:%' LIMIT 100) movements WHERE kind LIKE 'credit%' LIMIT 10`).catch(()=>({rows:[]}));
 const schema=await pool.query(`SELECT table_name,column_name,is_nullable,column_default IS NOT NULL AS has_default
  FROM information_schema.columns WHERE table_schema='sw_rebuild' AND table_name IN('credit_facilities','account_limits')`);
 console.info('registration_readiness',JSON.stringify({creditKinds:kinds.rows.map(r=>r.kind),matched:approved.length,enabled:approved.filter(r=>allowedAgentTiers(r).length).length,
  columns:schema.rows.map(r=>r.table_name+'.'+r.column_name+(r.has_default||r.is_nullable==='YES'?'?':''))}));
}
