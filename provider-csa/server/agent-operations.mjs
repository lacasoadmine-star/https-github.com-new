import {createHash,randomUUID} from 'node:crypto';
import {readBody,response} from './contract.mjs';
export const AGENT_OPERATIONS_PATH='/api/agent-operations';
const origins=new Set(['https://superwin-agent.apdiy61.workers.dev','https://agent.superwinn.net','https://agentsystem.superwinn.net']);
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const keys=(body,allowed)=>{if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))fail('INVALID_REQUEST');};
const uuid=value=>{if(typeof value!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))fail('INVALID_REQUEST_KEY');return value.toLowerCase();};
const day=value=>{if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)fail('INVALID_DAY');return value;};
export async function agentIdentity(c,request,now=Date.now){
 const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)fail('LOGIN_REQUIRED',401);
 const r=await c.query(`SELECT u.id,u.public_id::text,u.username,u.name,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u`,[[token,hash(token)],now()]);
 if(r.rowCount!==1)fail('LOGIN_REQUIRED',401);const u=r.rows[0];if(u.status!=='active'||!['owner','agent','cashier'].includes(u.role))fail('AGENT_ACCESS_REQUIRED',403);return u;
}
export async function agentOverview(c,u){
 const owner=u.role==='owner';
 const wallet=(await c.query(`SELECT w.balance::text balance_minor,coalesce(f.capacity,0)::text capacity_minor,coalesce(f.outstanding,0)::text outstanding_minor,(coalesce(f.capacity,0)-coalesce(f.outstanding,0))::text available_credit_minor FROM sw_rebuild.wallets w LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=w.id WHERE w.id=$1`,[u.id])).rows[0];
 if(!wallet)fail('WALLET_UNAVAILABLE',503);
 const accounts=(await c.query(`WITH RECURSIVE tree AS (SELECT id,ARRAY[id] AS path FROM sw_rebuild.users WHERE id=$1 UNION ALL SELECT u.id,t.path||u.id FROM sw_rebuild.users u JOIN tree t ON u.parent_id=t.id WHERE NOT u.id=ANY(t.path)) SELECT u.id,u.public_id::text,u.username,u.name,u.role,u.status,u.created_at,u.parent_id,w.balance::text balance_minor,coalesce(f.capacity,0)::text capacity_minor,coalesce(f.outstanding,0)::text outstanding_minor FROM sw_rebuild.users u JOIN sw_rebuild.wallets w ON w.id=u.id LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=u.id WHERE u.role IN('agent','cashier') AND ($2::boolean OR u.id IN(SELECT id FROM tree)) ORDER BY u.public_id LIMIT 500`,[u.id,owner])).rows;
 const daily=(await c.query(`SELECT c.agent_id,u.public_id::text,u.username,c.earned_day::text AS "day",count(*)::text transactions,
 sum(c.source_amount) FILTER(WHERE c.basis='deposit')::text deposit_minor,sum(c.source_amount) FILTER(WHERE c.basis='withdrawal')::text withdrawal_minor,
 sum(c.amount)::text earned_minor,coalesce(sum(c.amount) FILTER(WHERE c.settlement_id IS NULL),0)::text pending_minor,
 coalesce(sum(c.amount) FILTER(WHERE c.settlement_id IS NOT NULL),0)::text paid_minor
 FROM sw_agent.commissions c JOIN sw_rebuild.users u ON u.id=c.agent_id WHERE (c.agent_id=$1 OR $2::boolean AND c.funder_id=$1) GROUP BY c.agent_id,u.public_id,u.username,c.earned_day ORDER BY c.earned_day DESC,u.public_id LIMIT 366`,[u.id,owner])).rows;
 const policies=(await c.query(`SELECT DISTINCT ON(coalesce(p.agent_id,'')) p.id::text,p.agent_id,p.deposit_bps,p.withdrawal_bps,p.effective_at FROM sw_agent.policies p WHERE p.agent_id IS NULL OR p.agent_id=$1 OR $2::boolean ORDER BY coalesce(p.agent_id,''),p.effective_at DESC,p.id DESC`,[u.id,owner])).rows;
 const pendingMinor=(await c.query('SELECT coalesce(sum(amount),0)::text total FROM sw_agent.commissions WHERE settlement_id IS NULL AND (agent_id=$1 OR $2::boolean AND funder_id=$1)',[u.id,owner])).rows[0].total;
 const activeSince=(await c.query('SELECT activated_at FROM sw_agent.settings WHERE id=1')).rows[0].activated_at;
 const transactions=(await c.query(`SELECT t.id,t.kind,t.amount::text amount_minor,t.created_at,s.public_id::text sender_id,r.public_id::text recipient_id FROM sw_rebuild.transfers t LEFT JOIN sw_rebuild.users s ON s.id=t.sender LEFT JOIN sw_rebuild.users r ON r.id=t.recipient WHERE t.actor=$1 OR t.recipient=$1 OR t.sender=$1 ORDER BY t.created_at DESC,t.id DESC LIMIT 100`,[u.id])).rows;
 return {currency:'ETB',moneyUnit:'MINOR',user:{publicId:u.public_id,username:u.username,role:u.role},permissions:{ownerControls:owner,createCredit:owner,configureCommission:owner,payCommission:owner,deposits:true,withdrawals:true},wallet,accounts,daily,policies,pendingMinor,activeSince,transactions,timeZone:'Africa/Addis_Ababa'};
}
async function savePolicy(c,u,b){
 if(u.role!=='owner')fail('OWNER_ONLY',403);keys(b,['operation','agentId','depositBps','withdrawalBps']);
 for(const rate of[b.depositBps,b.withdrawalBps])if(!Number.isInteger(rate)||rate<0||rate>10000)fail('INVALID_COMMISSION_RATE');
 let agent=null;if(b.agentId){const r=await c.query("SELECT id FROM sw_rebuild.users WHERE public_id::text=$1 AND role IN('agent','cashier') AND status='active' FOR SHARE",[String(b.agentId)]);if(r.rowCount!==1)fail('AGENT_NOT_FOUND',404);agent=r.rows[0].id;}
 const p=(await c.query('INSERT INTO sw_agent.policies(agent_id,deposit_bps,withdrawal_bps,actor_id) VALUES($1,$2,$3,$4) RETURNING id::text,effective_at',[agent,b.depositBps,b.withdrawalBps,u.id])).rows[0];
 await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'agent_commission_policy',$2,$3::jsonb)",[u.id,agent||u.id,JSON.stringify({policyId:p.id,depositBps:b.depositBps,withdrawalBps:b.withdrawalBps})]);
 return{status:'SAVED',policy:p};
}
async function promotion(c,u,b){
 if(u.role!=='owner')fail('OWNER_ONLY',403);keys(b,['operation','message','idempotencyKey']);const id=uuid(b.idempotencyKey);
 if(typeof b.message!=='string'||b.message.trim().length<1||b.message.length>1500)fail('INVALID_PROMOTION');
 const message=b.message.trim();for(const match of message.matchAll(/https?:\/\/[^\s]+/g)){try{if(new URL(match[0]).href!=='https://nextwin.superwinn.net/?signed_out=1')fail('PLAYER_LINK_ONLY');}catch(e){if(e.status)throw e;fail('PLAYER_LINK_ONLY');}}
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['promotion:'+id]);const old=(await c.query('SELECT owner_id,message FROM sw_support.campaigns WHERE id=$1',[id])).rows[0];if(old&&(old.owner_id!==u.id||old.message!==message))fail('REQUEST_KEY_CONFLICT',409);
 if(!old){await c.query('INSERT INTO sw_support.campaigns(id,owner_id,message) VALUES($1,$2,$3)',[id,u.id,message]);
 const users=(await c.query("SELECT u.id FROM sw_support.chats c JOIN sw_rebuild.telegram_links l ON l.chat_id=c.chat_id JOIN sw_rebuild.users u ON u.id=l.user_id LEFT JOIN sw_rebuild.notification_preferences p ON p.user_id=u.id WHERE c.promotions=true AND u.role='player' AND u.status='active' AND coalesce(p.muted,false)=false LIMIT 1000")).rows;
 for(const user of users){const notificationId='promotion:'+id+':'+user.id;await c.query('INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)',[notificationId,user.id,message+'\nhttps://nextwin.superwinn.net/?signed_out=1']);await c.query('INSERT INTO sw_support.deliveries(campaign_id,user_id,notification_id) VALUES($1,$2,$3)',[id,user.id,notificationId]);}}
 const count=(await c.query('SELECT count(*)::text total FROM sw_support.deliveries WHERE campaign_id=$1',[id])).rows[0].total;return{status:'PUBLISHED',campaignId:id,queued:count,replayed:!!old};
}
async function settle(c,u,b){
 if(u.role!=='owner')fail('OWNER_ONLY',403);keys(b,['operation','agentId','throughDay','idempotencyKey']);const key=uuid(b.idempotencyKey),through=day(b.throughDay);if(!/^\d{1,20}$/.test(String(b.agentId)))fail('INVALID_AGENT');
 const id='agent-commission:'+hash(u.id+':'+key),fingerprint=JSON.stringify([String(b.agentId),through]);
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[id]);
 const old=(await c.query('SELECT response FROM sw_agent.settlements WHERE id=$1',[id])).rows[0];if(old){if(old.response.requestFingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);const{requestFingerprint,...safe}=old.response;return{...safe,replayed:true};}
 const agent=(await c.query("SELECT id FROM sw_rebuild.users WHERE public_id::text=$1 AND role IN('agent','cashier') AND status='active' FOR SHARE",[String(b.agentId)])).rows[0];if(!agent)fail('AGENT_NOT_FOUND',404);
 // Same Agent serializes even when two different request IDs race for the same earnings.
 await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['commission-agent:'+agent.id]);
 const sources=(await c.query(`SELECT source_id,amount::text FROM sw_agent.commissions WHERE funder_id=$1 AND agent_id=$2 AND earned_day<=$3::date AND settlement_id IS NULL ORDER BY source_id FOR UPDATE`,[u.id,agent.id,through])).rows;
 const amount=sources.reduce((n,r)=>n+BigInt(r.amount),0n);if(amount<=0n)fail('NO_PAYABLE_COMMISSION',409);
 const wallets=(await c.query('SELECT id,balance::text FROM sw_rebuild.wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[u.id,agent.id]])).rows;if(wallets.length!==2)fail('WALLET_UNAVAILABLE',503);
 const own=BigInt(wallets.find(r=>r.id===u.id).balance),target=BigInt(wallets.find(r=>r.id===agent.id).balance);if(own<amount)fail('INSUFFICIENT_OWNER_BALANCE',409);if(target+amount>BigInt(Number.MAX_SAFE_INTEGER))fail('BALANCE_LIMIT_EXCEEDED',409);
 const limit=(await c.query('SELECT max_balance::text FROM sw_rebuild.account_limits WHERE user_id=$1',[agent.id])).rows[0];if(limit?.max_balance!==null&&limit?.max_balance!==undefined&&target+amount>BigInt(limit.max_balance))fail('AGENT_BALANCE_LIMIT_EXCEEDED',409);
 await c.query('UPDATE sw_rebuild.wallets SET balance=balance-$1::bigint WHERE id=$2',[String(amount),u.id]);await c.query('UPDATE sw_rebuild.wallets SET balance=balance+$1::bigint WHERE id=$2',[String(amount),agent.id]);
 await c.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes) VALUES($1,$2,$3,$4::bigint,'commission_payment',$2,'Approved daily commission credit')",[id,u.id,agent.id,String(amount)]);
 await c.query('INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta) VALUES($1,$2,$3::bigint),($1,$4,$5::bigint)',[id,u.id,String(-amount),agent.id,String(amount)]);
 const receipt={status:'COMPLETED',currency:'ETB',amountMinor:String(amount),agentId:String(b.agentId),throughDay:through,settlementId:id,closedAt:new Date().toISOString(),requestFingerprint:fingerprint};
 await c.query('INSERT INTO sw_agent.settlements(id,idempotency_key,owner_id,agent_id,through_day,amount,response) VALUES($1,$2,$3,$4,$5::date,$6::bigint,$7::jsonb)',[id,u.id+':'+key,u.id,agent.id,through,String(amount),JSON.stringify(receipt)]);
 await c.query('UPDATE sw_agent.commissions SET settlement_id=$1 WHERE source_id=ANY($2::text[])',[id,sources.map(r=>r.source_id)]);
 await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'daily_commission_paid',$2,$3::jsonb)",[u.id,agent.id,JSON.stringify({settlementId:id,amountMinor:String(amount),sources:sources.length})]);
 await c.query('INSERT INTO sw_rebuild.notifications(id,user_id,message) VALUES($1,$2,$3)',[id+':notice',agent.id,'Commission credit approved: '+(amount/100n)+'.'+String(amount%100n).padStart(2,'0')+' ETB']);
 const{requestFingerprint,...safe}=receipt;return{...safe,replayed:false};
}
export function createAgentOperations({pool,now=Date.now,onError=()=>{}}){
 return async request=>{const url=new URL(request.url);if(url.pathname!==AGENT_OPERATIONS_PATH)return null;let c;
 try{if(url.search)fail('QUERY_NOT_ALLOWED');if(!['GET','POST'].includes(request.method))fail('METHOD_NOT_ALLOWED',405);
 if(!/(?:^|;\s*)sw_session=[a-f0-9]{64}(?:;|$)/.test(request.headers.get('cookie')||''))fail('LOGIN_REQUIRED',401);
 let b;if(request.method==='POST'){if(!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);try{b=JSON.parse(new TextDecoder().decode(await readBody(request,8192)));}catch(e){if(e.status)throw e;fail('INVALID_JSON');}}
 c=await pool.connect();await c.query('BEGIN');await c.query('SET LOCAL search_path=sw_rebuild,public');await c.query("SET LOCAL lock_timeout='2000ms'");await c.query("SET LOCAL statement_timeout='6000ms'");const u=await agentIdentity(c,request,now);
 const data=!b?await agentOverview(c,u):b.operation==='policy'?await savePolicy(c,u,b):b.operation==='settle'?await settle(c,u,b):b.operation==='promotion'?await promotion(c,u,b):fail('UNKNOWN_OPERATION');await c.query('COMMIT');return response(data);
 }catch(e){await c?.query('ROLLBACK').catch(()=>{});if(!e.status)onError({event:'agent_operations_failed',code:e.code||'INTERNAL_ERROR'});return response({error:e.status?e.code:'AGENT_SERVICE_UNAVAILABLE'},e.status||503);}finally{c?.release();}};
}
