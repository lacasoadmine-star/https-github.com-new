// Additive management API. No schema installation, wallet or game writes.
import {createHash,createHmac} from 'node:crypto';
import {readBody} from './contract.mjs';
import {OWNER_REPORT_PATHS,readOwnerReport,PLAYER_PAYMENTS} from './owner-reports.mjs';
import {WINNERS_SQL,periodStart} from './winners.mjs';
const readPaths=new Set(['/api/owner/directory','/api/owner/summary','/api/owner/payment-history','/api/owner/audit',...OWNER_REPORT_PATHS]);
const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
const tiers=new Set(['agent','sub_agent','super_agent','master_agent']);
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const hash=s=>createHash('sha256').update(s).digest('hex');
export function createOwnerManagement({pool,reportPool=pool,env=process.env,now=Date.now,onError=()=>{}}){
 return async request=>{
  const url=new URL(request.url),read=readPaths.has(url.pathname),write=url.pathname==='/api/owner/access';
  if(!read&&!write)return null;
  if(request.method!==(read?'GET':'POST'))return json({error:'METHOD_NOT_ALLOWED'},405);
  let c;
  try{
   const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(!token)fail('LOGIN_REQUIRED',401);
   let body;
   if(write){
    if(url.search||!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    try{body=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(await readBody(request,4096)));}catch(e){if(e.status)throw e;fail('INVALID_REQUEST');}
    if(!body||Array.isArray(body)||Object.keys(body).some(k=>!['user_id','action','value','confirmed','confirm_username','reason','request_id'].includes(k)))fail('INVALID_REQUEST');
    if(!['status','tier'].includes(body.action)||typeof body.user_id!=='string'||!body.user_id||body.user_id.length>128||typeof body.confirm_username!=='string'||body.confirm_username.length>40||body.confirmed!==true||typeof body.reason!=='string'||body.reason.trim().length<5||body.reason.length>300||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.request_id||''))fail('CONFIRMATION_REQUIRED');
    if(body.action==='status'?!['active','blocked','disabled'].includes(body.value):!tiers.has(body.value))fail('INVALID_ACCESS_VALUE');
    if(!env.CSA_SECRET)fail('MANAGEMENT_UNAVAILABLE',503);
   }
   const allowed=read?url.pathname.endsWith('/directory')?['role','q','after','user_id']:url.pathname.endsWith('/summary')?['period']:url.pathname.endsWith('/payment-history')?['user_id']:['after']:[];
   if(!OWNER_REPORT_PATHS.includes(url.pathname)&&[...url.searchParams.keys()].some(k=>!allowed.includes(k)||url.searchParams.getAll(k).length!==1))fail('INVALID_FILTER');
   c=await (read?reportPool:pool).connect();await c.query(read?'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY':'BEGIN');
   await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL statement_timeout='3500ms'; SET LOCAL lock_timeout='750ms'");
   const auth=await c.query('SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2'+(write?' FOR SHARE OF s,u':''),[[token,hash(token)],now()]);
   if(auth.rowCount!==1)fail('LOGIN_REQUIRED',401);const actor=auth.rows[0];
   if(actor.role!=='owner'||actor.status!=='active')fail('OWNER_ACCESS_REQUIRED',403);
   let result;
   if(OWNER_REPORT_PATHS.includes(url.pathname)){result=await readOwnerReport(c,url,now());}
   else if(write){
    const fingerprint=createHmac('sha256',env.CSA_SECRET).update('owner-access-v1\n'+JSON.stringify(body)).digest('hex');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['owner-access:'+actor.id+':'+body.request_id]);
    const old=(await c.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event='owner_access_change' AND details->>'request_id'=$2 ORDER BY id DESC LIMIT 2",[actor.id,body.request_id])).rows;
    if(old.length){if(old.length!==1||old[0].details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);result={...old[0].details.receipt,replayed:true};}
    else{
     const target=(await c.query('SELECT id,username,role,status FROM sw_rebuild.users WHERE id=$1 FOR UPDATE',[body.user_id])).rows[0];
     if(!target||!['agent','cashier','player'].includes(target.role)||target.id===actor.id)fail('ACCOUNT_NOT_MANAGEABLE',403);
     if(target.username!==body.confirm_username)fail('ACCOUNT_CONFIRMATION_MISMATCH',409);
     if(body.action==='tier'&&target.role!=='agent')fail('AGENT_REQUIRED',409);
     // A tier describes the existing Agent account; permission flags remain
     // authoritative. No mass grant, descendant update or session deletion.
     if(body.action==='status')await c.query('UPDATE sw_rebuild.users SET status=$1 WHERE id=$2',[body.value,target.id]);
     result={ok:true,user_id:target.id,action:body.action,value:body.value,request_id:body.request_id,replayed:false};
     await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details)VALUES($1,'owner_access_change',$2,$3::jsonb)",[actor.id,target.id,JSON.stringify({request_id:body.request_id,fingerprint,action:body.action,value:body.value,previous:body.action==='status'?target.status:undefined,reason:body.reason.trim(),receipt:result})]);
    }
   }else if(url.pathname.endsWith('/directory')){
    const role=url.searchParams.get('role')||'all';
    const q=url.searchParams.get('q')||'';
    const after=url.searchParams.get('after')||'0';
    const uid=url.searchParams.get('user_id')||'';
    const parent=url.searchParams.get('parent')||'';
    const tier=url.searchParams.get('tier')||'';
    if (!['all','staff','agent','cashier','player'].includes(role) ||
        q.length>80 || uid.length>128 || !/^[A-Za-z0-9_-]{0,128}$/.test(parent) ||
        (tier&&!tiers.has(tier)) || !/^\d{1,19}$/.test(after) ||
        BigInt(after)>9223372036854775807n) fail('INVALID_DIRECTORY_FILTER');

    const effectiveTier = `coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a
      WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier'
      ORDER BY a.id DESC LIMIT 1),nullif(to_jsonb(u)->>'tier',''),'agent')`;
    const page = await c.query(`SELECT u.id,u.public_id::text,u.username,u.name,u.role,u.status,u.created_at,
      u.address,u.phone,u.country,u.parent_id,w.balance::text,
      coalesce(f.capacity,0)::text credit_capacity,coalesce(f.outstanding,0)::text credit_outstanding,
      jsonb_build_object('address',p.value->>'address','city',p.value->>'city','mode',p.value->>'mode',
        'epos_enabled',p.value->'epos_enabled') payment,
      CASE WHEN u.role='agent' THEN ${effectiveTier} ELSE u.role END tier,
      parent.username parent_username,coalesce(bt.can_review,false) can_review,coalesce(bt.can_withdraw,false) can_withdraw,
      EXISTS(SELECT 1 FROM sw_rebuild.users child WHERE child.parent_id=u.id
        AND child.role IN('agent','cashier','player')) has_children
      FROM sw_rebuild.users u
      LEFT JOIN sw_rebuild.wallets w ON w.id=u.id
      LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=u.id
      LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=u.id
      LEFT JOIN sw_rebuild.users parent ON parent.id=u.parent_id
      LEFT JOIN sw_bt.staff bt ON bt.user_id=u.id
      WHERE u.role IN('agent','cashier','player')
        AND ($1='all' OR u.role=$1 OR $1='staff' AND u.role IN('agent','cashier'))
        AND ($2='' OR position(lower($2) in lower(concat_ws(' ',u.username,u.name,u.public_id::text)))>0)
        AND u.public_id>$3::bigint AND ($4='' OR u.id=$4)
        AND ($5='' OR ($5='root' AND (parent.id IS NULL OR parent.role NOT IN('agent','cashier','player')))
          OR ($5<>'root' AND u.parent_id=$5))
        AND ($6='' OR u.role='agent' AND ${effectiveTier}=$6)
      ORDER BY u.public_id LIMIT 101`,[role,q,after,uid,parent,tier]);

    const counts = (await c.query(`SELECT count(*) FILTER(WHERE role IN('agent','cashier'))::int agents,
      count(*) FILTER(WHERE role='player')::int players,
      count(*) FILTER(WHERE role='player' AND created_at>now()-interval '1 day')::int new_players,
      count(*) FILTER(WHERE role='agent' AND effective_tier='master_agent')::int master_agents,
      count(*) FILTER(WHERE role='agent' AND effective_tier='super_agent')::int super_agents,
      count(*) FILTER(WHERE role='agent' AND effective_tier='agent')::int regular_agents,
      count(*) FILTER(WHERE role='agent' AND effective_tier='sub_agent')::int sub_agents
      FROM (SELECT u.role,u.created_at,CASE WHEN u.role='agent' THEN ${effectiveTier} END effective_tier
        FROM sw_rebuild.users u) accounts`)).rows[0];
    const trail = parent && parent!=='root' ? (await c.query(`WITH RECURSIVE upline AS (
      SELECT u.id,u.username,u.parent_id,u.role,ARRAY[u.id] visited FROM sw_rebuild.users u WHERE u.id=$1
      UNION ALL
      SELECT u.id,u.username,u.parent_id,u.role,p.visited||u.id
      FROM upline p JOIN sw_rebuild.users u ON u.id=p.parent_id WHERE NOT u.id=ANY(p.visited)
    ) SELECT id,username FROM upline WHERE role IN('agent','cashier','player')
      ORDER BY cardinality(visited) DESC`,[parent])).rows : [];
    result={accounts:page.rows.slice(0,100),counts,trail,next:page.rows[100]?page.rows[99].public_id:null};
   }else if(url.pathname.endsWith('/summary')){
    const period=url.searchParams.get('period')||'day';if(!['day','month','all'].includes(period))fail('INVALID_PERIOD');
    const at=now(),from=period==='all'?new Date(0):periodStart(period,at),to=new Date(at);
    const counts=(await c.query(`SELECT count(*) FILTER(WHERE role='player')::int players,count(*) FILTER(WHERE role IN('agent','cashier'))::int agents,
     count(*) FILTER(WHERE role='player' AND created_at>=$1)::int new_players,
     count(*) FILTER(WHERE role='player' AND status='blocked')::int blocked_players,
     count(*) FILTER(WHERE role='player' AND status='active' AND EXISTS(SELECT 1 FROM sw_rebuild.sessions s WHERE s.user_id=u.id AND s.expires>$2))::int signed_in
     FROM sw_rebuild.users u`,[from,at])).rows[0];
    const activity=(await c.query(`SELECT count(*)::int active_players,count(*) FILTER(WHERE days>=2)::int returning_players,count(*) FILTER(WHERE days>=7)::int regular_players,
      count(*) FILTER(WHERE latest>$1)::int recent_players FROM (SELECT t.user_id,count(DISTINCT(t.created_at AT TIME ZONE 'Africa/Addis_Ababa')::date) days,max(t.created_at) latest
      FROM sw_csa.transactions t JOIN sw_rebuild.users u ON u.id=t.user_id WHERE t.account_id=$2 AND t.currency='ETB' AND t.result_status='OK' AND u.role='player' AND t.created_at>=$3 AND t.created_at<=$4 GROUP BY t.user_id) a`,[new Date(at-300000),env.CSA_KEY_ID,new Date(at-30*86400000),to])).rows[0];
    const payments=(await c.query(`SELECT kind,count(*)::text count,sum(amount)::text amount_minor FROM sw_rebuild.transfers WHERE created_at>=$1 AND created_at<=$2
     AND kind IN('agent_transfer','agent_withdrawal','agent_cash_withdrawal','telebirr_deposit','cbebirr_deposit','commission_payment','admin_credit_allocation') GROUP BY kind ORDER BY kind`,[from,to])).rows;
    const pending=(await c.query("SELECT 'withdrawal' type,count(*)::text count,sum(amount)::text amount_minor FROM sw_rebuild.withdrawals WHERE status='pending' UNION ALL SELECT 'deposit',count(*)::text,sum(amount)::text FROM sw_rebuild.deposits WHERE status='pending' AND (review_state IS NULL OR review_state<>'REJECTED')")).rows;
    await c.query('SET LOCAL join_collapse_limit=1');
    const winners=env.CSA_KEY_ID?(await c.query(WINNERS_SQL,[env.CSA_KEY_ID,from,to])).rows:[];
    const paymentTotals=(await c.query(`WITH p AS (${PLAYER_PAYMENTS}) SELECT count(*) FILTER(WHERE direction='deposit')::text deposit_count,coalesce(sum(amount) FILTER(WHERE direction='deposit'),0)::text deposit_amount,count(*) FILTER(WHERE direction='withdrawal')::text withdrawal_count,coalesce(sum(amount) FILTER(WHERE direction='withdrawal'),0)::text withdrawal_amount FROM p WHERE created_at>=$1 AND created_at<=$2`,[from,to])).rows[0];
    result={payment_totals:paymentTotals,currency:'ETB',period,as_of:to.toISOString(),from:from.toISOString(),counts,activity,activity_window_days:30,recent_window_minutes:5,payments,pending,winners};
   }else if(url.pathname.endsWith('/payment-history')){
    const uid=url.searchParams.get('user_id')||'';if(uid.length>128)fail('INVALID_HISTORY_FILTER');
    const deposits=(await c.query(`SELECT t.id,t.amount::text,t.created_at,t.notes,r.public_id::text player_external_id,r.username player_username,r.id user_id,a.username agent_username,a.address,p.value->>'address' payment_address
     FROM sw_rebuild.transfers t JOIN sw_rebuild.users r ON r.id=t.recipient JOIN sw_rebuild.users a ON a.id=t.sender LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=a.id
     WHERE t.kind='agent_transfer' AND t.actor=t.sender AND r.role='player' AND ($1='' OR r.id=$1 OR a.id=$1) ORDER BY t.created_at DESC,t.id DESC LIMIT 500`,[uid])).rows;
    const automatic=(await c.query(`SELECT t.id,t.id transaction_id,substr(t.id,14) request_id,t.amount::text,t.created_at,t.created_at processed_at,t.notes,
      r.public_id::text player_external_id,r.username player_username,r.id user_id,'telebirr' method,'Telebirr' payment_method,
      'completed' status,'Auto-Credited' display_status,'Auto-Credited' operated_by,'ETB' currency
      FROM sw_rebuild.transfers t JOIN sw_rebuild.users r ON r.id=t.recipient WHERE t.kind='telebirr_deposit'
      AND t.id LIKE 'self-deposit:%' AND r.role='player' AND ($1='' OR r.id=$1) ORDER BY t.created_at DESC,t.id DESC LIMIT 500`,[uid])).rows;
    const bankDeposits=(await c.query(`SELECT d.id,d.user_id,d.amount::text,d.status,d.review_state,d.created_at,d.verified_at processed_at,
      u.public_id::text player_external_id,u.username player_username,r.bank,operator.username operated_by,r.transfer_id transaction_id
      FROM sw_rebuild.deposits d JOIN sw_rebuild.users u ON u.id=d.user_id LEFT JOIN sw_bt.deposit_reviews r ON r.deposit_id=d.id LEFT JOIN sw_rebuild.users operator ON operator.id=r.reviewed_by
      WHERE ($1='' OR d.user_id=$1 OR r.reviewed_by=$1) ORDER BY d.created_at DESC,d.id DESC LIMIT 500`,[uid])).rows;
    const withdrawals=(await c.query(`SELECT w.id,w.user_id,w.amount::text,w.status,w.method,w.created_at,t.id transaction_id,t.created_at processed_at,t.notes,r.public_id::text player_external_id,r.username player_username,
     operator.username operated_by,issuer.username agent_username,issuer.address,p.value->>'address' payment_address
     FROM sw_rebuild.withdrawals w JOIN sw_rebuild.users r ON r.id=w.user_id LEFT JOIN sw_rebuild.transfers t ON t.id='agent-payout:'||w.id::text
     LEFT JOIN sw_rebuild.users operator ON operator.id=w.paid_by LEFT JOIN sw_rebuild.users issuer ON issuer.id=w.agent_id LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=issuer.id
     WHERE ($1='' OR w.user_id=$1 OR w.agent_id=$1 OR w.paid_by=$1) ORDER BY w.created_at DESC,w.id DESC LIMIT 500`,[uid])).rows;
    result={currency:'ETB',limit:500,deposits:[...automatic,...deposits.map(r=>({...r,transaction_id:r.id,request_id:r.id,method:'agent',payment_method:'EPOS',status:'completed',operated_by:r.agent_username,address:r.payment_address||r.address,currency:'ETB'})),...bankDeposits.map(r=>({...r,request_id:r.id,transaction_id:r.transaction_id||'—',method:r.bank||'bank',payment_method:r.bank==='cbebirr'?'CBE Birr':r.bank==='telebirr'?'Telebirr':'Bank',status:r.review_state==='REJECTED'?'rejected':r.status==='verified'?'completed':r.status,currency:'ETB'}))].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,500),withdrawals:withdrawals.map(r=>({...r,request_id:r.id,transaction_id:r.transaction_id||'—',payment_method:r.method==='agent'?'EPOS':r.method,address:r.payment_address||r.address,currency:'ETB'}))};
   }else{
    const after=url.searchParams.get('after')||'9223372036854775807';if(!/^\d{1,19}$/.test(after))fail('INVALID_CURSOR');
    const rows=(await c.query(`SELECT a.id::text,a.event,a.target,a.created_at,u.username actor_username,t.username target_username,
      a.details->>'reason' reason,CASE WHEN a.event='owner_access_change' THEN a.details->>'action' END action,CASE WHEN a.event='owner_access_change' THEN a.details->>'value' END value
      FROM sw_rebuild.audit a LEFT JOIN sw_rebuild.users u ON u.id=a.actor LEFT JOIN sw_rebuild.users t ON t.id=a.target WHERE a.id<$1::bigint ORDER BY a.id DESC LIMIT 101`,[after])).rows;
    result={rows:rows.slice(0,100),next:rows.length>100?rows[99].id:null};
   }
   await c.query('COMMIT');return json(result);
  }catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)onError({event:'owner_management_failed',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});return json({error:e.status?e.code:'MANAGEMENT_UNAVAILABLE'},e.status||503);}
  finally{c?.release();}
 };
}
