// Prospective payment eligibility and Owner directory. Canonical money is never
// written here. Every financial action continues through its original engine.
import {createHash,createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {readBody} from './contract.mjs';
export const PAYMENT_VERSION='agent-channel-90-v1';
const staff=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
const playerOrigins=new Set(['https://superwinn.net','https://nextwin.superwinn.net','https://superwin-player.apdiy61.workers.dev']);
const hash=v=>createHash('sha256').update(v).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export function paymentPhone(value){let p=String(value||'').replace(/[^0-9]/g,'');if(/^0[79]\d{8}$/.test(p))p='251'+p.slice(1);return /^251[79]\d{8}$/.test(p)?p:null;}
const safeId=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!v.includes('\0');
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
const publicAgent=r=>({id:r.id,public_id:String(r.public_id),username:r.username,name:r.name,address:r.address||'',phone:r.phone||'',status:r.status,payment_address:r.payment?.address||'',city:r.payment?.city||'',channels:r.payment?.channels||[],last_deposit_at:r.last_deposit_at});
export function createPaymentScope({pool,env=process.env,now=Date.now,onError=()=>{}}){
 async function history(c,uid,after=''){
  const rows=await c.query(`SELECT u.id,u.public_id,u.username,u.name,u.address,u.phone,u.status,p.value payment,d.last_deposit_at
   FROM (SELECT sender,max(created_at) last_deposit_at FROM sw_rebuild.transfers WHERE recipient=$1 AND kind='agent_transfer' AND actor=sender AND amount>0 GROUP BY sender) d
   JOIN sw_rebuild.users u ON u.id=d.sender LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=u.id
   WHERE u.id>$2 ORDER BY u.id LIMIT 101`,[uid,after]);
  return {agents:rows.rows.slice(0,100).map(publicAgent),next:rows.rowCount>100?rows.rows[99].id:null};
 }
 async function snapshot(c,uid,after=''){
  const r=await c.query(`SELECT u.id,u.username,u.phone,w.balance,t.phone bound_phone,t.version,s.required_minor,s.turnover_minor,s.protected_legacy_minor,s.released
   FROM sw_rebuild.users u JOIN sw_rebuild.wallets w ON w.id=u.id LEFT JOIN sw_payment_scope.terms t ON t.user_id=u.id LEFT JOIN sw_payment_scope.state s ON s.user_id=u.id WHERE u.id=$1 AND u.role='player'`,[uid]);
  const p=r.rows[0];if(!p)fail('PLAYER_NOT_FOUND',404);
  const a=await c.query(`SELECT u.id,u.public_id,u.username,u.name,u.address,u.phone,u.status,p.value payment FROM sw_payment_scope.agents b JOIN sw_rebuild.users u ON u.id=b.agent_id LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=u.id WHERE b.user_id=$1 AND b.active ORDER BY b.linked_at,u.id`,[uid]);
  const cfg=(await c.query('SELECT active FROM sw_payment_scope.settings WHERE id=1')).rows[0];
  const eligible=p.released===false?Math.min(Number(p.balance),Number(p.protected_legacy_minor)):Number(p.balance);
  return {version:PAYMENT_VERSION,active:cfg?.active===true,accepted:p.version===PAYMENT_VERSION,phone:p.bound_phone||paymentPhone(p.username)||paymentPhone(p.phone),currency:'ETB',balance_minor:Number(p.balance),withdrawable_minor:eligible,required_minor:Number(p.required_minor||0),turnover_minor:Number(p.turnover_minor||0),released:p.released!==false,agents:a.rows.map(publicAgent),history:await history(c,uid,after)};
 }
 return async request=>{
  const u=new URL(request.url),own=u.pathname==='/api/payment-scope',directory=u.pathname==='/api/owner/directory',control=u.pathname==='/api/owner/payment-scope',activate=u.pathname==='/_internal/payment-scope/activate';
  if(!own&&!directory&&!control&&!activate)return null;
  let c;
  try{
   if(!(directory?['GET']:own?['GET','POST']:['POST']).includes(request.method))fail('METHOD_NOT_ALLOWED',405);
   let body=null,raw='';
   if(request.method==='POST'){
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    try{raw=new TextDecoder('utf-8',{fatal:true}).decode(await readBody(request,8192));body=JSON.parse(raw);}catch(e){if(e.status)throw e;fail('INVALID_PAYMENT_REQUEST');}
    if(!body||typeof body!=='object'||Array.isArray(body))fail('INVALID_PAYMENT_REQUEST');
   }
   if(activate){
    const ts=request.headers.get('x-payment-time')||'',sig=request.headers.get('x-payment-signature')||'';
    if(!env.CSA_SECRET||!/^\d{13}$/.test(ts)||Math.abs(now()-Number(ts))>60000||! /^[a-f0-9]{64}$/.test(sig))fail('NOT_FOUND',404);
    const expected=createHmac('sha256',env.CSA_SECRET).update('superwin-payment-activation-v1\n'+ts+'\n'+raw).digest();
    if(!timingSafeEqual(expected,Buffer.from(sig,'hex'))||JSON.stringify(body)!==JSON.stringify({version:PAYMENT_VERSION,active:true}))fail('NOT_FOUND',404);
    c=await pool.connect();await c.query('BEGIN');await c.query("SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='4000ms'");
    await c.query('UPDATE sw_payment_scope.settings SET active=true,activated_at=coalesce(activated_at,now()) WHERE id=1 AND version=$1',[PAYMENT_VERSION]);
    const data=(await c.query('SELECT version,active,activated_at FROM sw_payment_scope.settings WHERE id=1')).rows[0];
    await c.query('COMMIT');return json(data);
   }
   const origin=request.headers.get('origin');if(request.method==='POST'&&!(own?playerOrigins:staff).has(origin))fail('ORIGIN_NOT_ALLOWED',403);
   const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)fail('LOGIN_REQUIRED',401);
   c=await pool.connect();await c.query('BEGIN');await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL lock_timeout='1500ms'; SET LOCAL statement_timeout='4000ms'");
   const r=await c.query('SELECT u.id,u.role,u.status,u.username,u.phone FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u',[[token,hash(token)],now()]);
   if(r.rowCount!==1||r.rows[0].status!=='active')fail('LOGIN_REQUIRED',401);const actor=r.rows[0];
   if(actor.role!==(own?'player':'owner'))fail(own?'PLAYER_ACCESS_REQUIRED':'OWNER_ACCESS_REQUIRED',403);
   let result;
   if(directory){
    const role=u.searchParams.get('role')||'all',q=u.searchParams.get('q')||'',after=u.searchParams.get('after')||'0';
    if(!['all','staff','agent','cashier','player'].includes(role)||q.length>80||!/^\d{1,20}$/.test(after))fail('INVALID_DIRECTORY_FILTER');
    const rows=await c.query(`SELECT u.id,u.public_id,u.username,u.name,u.role,u.status,u.created_at,u.address,u.phone,u.country,u.parent_id,w.balance,p.value payment
     FROM sw_rebuild.users u LEFT JOIN sw_rebuild.wallets w ON w.id=u.id LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=u.id
     WHERE u.role IN('agent','cashier','player') AND ($1='all' OR u.role=$1 OR $1='staff' AND u.role IN('agent','cashier')) AND ($2='' OR position(lower($2) in lower(u.username||' '||coalesce(u.name,'')||' '||u.public_id::text))>0) AND u.public_id>$3::bigint ORDER BY u.public_id LIMIT 101`,[role,q,after]);
    const counts=(await c.query("SELECT count(*) FILTER(WHERE role IN('agent','cashier'))::int agents,count(*) FILTER(WHERE role='player')::int players,count(*) FILTER(WHERE role='player' AND created_at>now()-interval '1 day')::int new_players FROM sw_rebuild.users")).rows[0];
    result={accounts:rows.rows.slice(0,100).map(p=>({...p,balance:Number(p.balance||0),public_id:String(p.public_id)})),next:rows.rowCount>100?String(rows.rows[99].public_id):null,counts};
   }else if(own){
    if(request.method==='POST'){
     if(Object.keys(body).some(k=>!['action','version','phone','confirmed'].includes(k))||body.action!=='accept'||body.version!==PAYMENT_VERSION||body.confirmed!==true)fail('PAYMENT_TERMS_CONFIRMATION_REQUIRED');
     const phone=paymentPhone(actor.username)||paymentPhone(actor.phone);if(!phone||body.phone!==phone)fail('PAYMENT_ADDRESS_MISMATCH',409);
     await c.query('SELECT id FROM sw_rebuild.wallets WHERE id=$1 FOR UPDATE',[actor.id]);
     const old=(await c.query('SELECT phone,version FROM sw_payment_scope.terms WHERE user_id=$1 FOR UPDATE',[actor.id])).rows[0];
     if(old&&(old.phone!==phone||old.version!==PAYMENT_VERSION))fail('PAYMENT_TERMS_CHANGED',409);
     if(!old){
      await c.query('INSERT INTO sw_payment_scope.terms(user_id,phone,version)VALUES($1,$2,$3)',[actor.id,phone,PAYMENT_VERSION]);
      await c.query(`INSERT INTO sw_payment_scope.agents(user_id,agent_id)
       SELECT $1,d.sender FROM (SELECT t.sender,max(t.created_at) latest FROM sw_rebuild.transfers t JOIN sw_rebuild.users a ON a.id=t.sender WHERE t.recipient=$1 AND t.kind='agent_transfer' AND t.actor=t.sender AND t.amount>0 AND a.role IN('agent','cashier') AND a.status='active' GROUP BY t.sender ORDER BY max(t.created_at) DESC,t.sender LIMIT 2)d ON CONFLICT DO NOTHING`,[actor.id]);
      await c.query('INSERT INTO sw_payment_scope.audit VALUES($1,$2,$2,$3,$4,$5::jsonb,now())',[randomUUID(),actor.id,'terms_accepted',hash(raw),JSON.stringify({version:PAYMENT_VERSION,phone,existing_money_changed:false})]);
     }
    }
    const after=u.searchParams.get('after')||'';if(after.length>128)fail('INVALID_HISTORY_CURSOR');result=await snapshot(c,actor.id,after);
   }else{
    const allowed=['action','user_id','request_id','confirm_username','confirmed','reason','agent_ids'];
    if(Object.keys(body).some(k=>!allowed.includes(k))||!['inspect','agents','waive'].includes(body.action)||!safeId(body.user_id))fail('INVALID_PAYMENT_REQUEST');
    if(body.action==='inspect'){result=await snapshot(c,body.user_id,u.searchParams.get('after')||'');}
    else{
     if(!uuid(body.request_id)||body.confirmed!==true||typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.length>300)fail('PAYMENT_CHANGE_CONFIRMATION_REQUIRED');
     if(!env.CSA_SECRET)fail('PAYMENT_SERVICE_UNAVAILABLE',503);
     const fingerprint=createHmac('sha256',env.CSA_SECRET).update('owner-payment-scope-v1\n'+JSON.stringify(body)).digest('hex');
     await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['owner-payment-scope:'+body.request_id]);
     const prev=(await c.query('SELECT actor_id,request_fingerprint,details FROM sw_payment_scope.audit WHERE id=$1',[body.request_id])).rows[0];
     if(prev){if(prev.actor_id!==actor.id||prev.request_fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);await c.query('COMMIT');return json({...prev.details.receipt,replayed:true});}
     const target=(await c.query("SELECT id,username FROM sw_rebuild.users WHERE id=$1 AND role='player' FOR SHARE",[body.user_id])).rows[0];
     if(!target||target.username!==body.confirm_username)fail('PLAYER_CONFIRMATION_MISMATCH',409);
     await c.query('SELECT id FROM sw_rebuild.wallets WHERE id=$1 FOR UPDATE',[target.id]);
     if(body.action==='agents'){
      if(!Array.isArray(body.agent_ids)||body.agent_ids.length>2||new Set(body.agent_ids).size!==body.agent_ids.length||!body.agent_ids.every(safeId))fail('AT_MOST_TWO_PAYMENT_AGENTS');
      const agents=await c.query("SELECT id FROM sw_rebuild.users WHERE id=ANY($1::text[]) AND role IN('agent','cashier') AND status='active'",[body.agent_ids]);if(agents.rowCount!==body.agent_ids.length)fail('ACTIVE_AGENT_REQUIRED');
      const consent=await c.query('SELECT 1 FROM sw_payment_scope.terms WHERE user_id=$1',[target.id]);if(!consent.rowCount)fail('PLAYER_TERMS_REQUIRED',409);
      await c.query('UPDATE sw_payment_scope.agents SET active=false WHERE user_id=$1',[target.id]);
      for(const id of body.agent_ids)await c.query('INSERT INTO sw_payment_scope.agents(user_id,agent_id)VALUES($1,$2)ON CONFLICT(user_id,agent_id)DO UPDATE SET active=true,linked_at=now()',[target.id,id]);
     }else await c.query('UPDATE sw_payment_scope.state SET released=true,required_minor=0 WHERE user_id=$1',[target.id]);
     result={ok:true,request_id:body.request_id,user_id:target.id,action:body.action,replayed:false};
     await c.query('INSERT INTO sw_payment_scope.audit VALUES($1,$2,$3,$4,$5,$6::jsonb,now())',[body.request_id,actor.id,target.id,'owner_'+body.action,fingerprint,JSON.stringify({reason:body.reason.trim(),agent_ids:body.agent_ids,receipt:result,money_changed:false})]);
    }
   }
   await c.query('COMMIT');return json(result);
  }catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)onError({event:'payment_scope_failed',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});return json({error:e.status?e.code:'PAYMENT_REQUEST_UNCONFIRMED'},e.status||503);}
  finally{c?.release();}
 };
}
