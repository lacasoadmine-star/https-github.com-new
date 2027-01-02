import {manageScore} from './live-score.mjs';
import {ownerPlanRequest} from './owner-plan.mjs';
import {providerPostings,mixedSessions} from './provider-postings.mjs';
import {manageDraw} from './live-draw.mjs';
import {manageDaily} from './daily-tournaments.mjs';
import {winTimeRequest} from './win-time.mjs';
import {dailyCashback,readOperations,writeOperation,sendPost} from './owner-operations.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {readBody} from './contract.mjs';
import {promotionTelegramDefaults} from './promotion-control.mjs';
import {PLAYER_PAYMENTS} from './owner-reports.mjs';
import {CASHBACK_KINDS,lossCoverage} from './wallet-activity.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const origins=new Set(['https://agentsystem.superwinn.net','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev']);
export const CONTROL_CENTER_PATH='/api/control-center';
const tier=`coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier' ORDER BY a.id DESC LIMIT 1),to_jsonb(u)->>'tier','agent')`;
export function createControlCenter({pool,reportPool=pool,operationsPool,env=process.env,now=Date.now,fetcher=fetch,refreshLimits=()=>{},onError=()=>{}}){return async request=>{
 const url=new URL(request.url);if(url.pathname!==CONTROL_CENTER_PATH)return null;let c;
 try{
  if(!['GET','POST'].includes(request.method))fail('METHOD_NOT_ALLOWED',405);
  if([...url.searchParams.keys()].some(k=>!['from','to','after','q','section'].includes(k)||url.searchParams.getAll(k).length!==1))fail('INVALID_FILTER');
  if(mixedSessions(request))fail('LOGIN_REQUIRED',401);
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)fail('LOGIN_REQUIRED',401);
  let body;if(request.method==='POST'){if(!origins.has(request.headers.get('origin')))fail('ORIGIN_NOT_ALLOWED',403);if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);try{body=JSON.parse(new TextDecoder().decode(await readBody(request,4096)));}catch{fail('INVALID_REQUEST');}}
  c=await (request.method==='GET'?reportPool:pool).connect();await c.query(body?'BEGIN':'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL statement_timeout='5000ms'; SET LOCAL lock_timeout='1500ms'");
  const users=(await c.query(`SELECT u.id,u.role,u.status,u.public_id::text,u.username,${tier} tier FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2${body?' FOR SHARE OF s,u':''}`,[[token,hash(token)],now()])).rows;
  if(users.length!==1)fail('LOGIN_REQUIRED',401);const actor=users[0],owner=actor.role==='owner';if(actor.status!=='active'||!['owner','agent'].includes(actor.role))fail('MANAGEMENT_ACCESS_REQUIRED',403);
  if(url.searchParams.get('section')==='owner-plan'){
   if(url.searchParams.size!==1)fail('INVALID_FILTER');
   const result=await ownerPlanRequest(c,actor,request.method,body);
   await c.query('COMMIT');return json(result);
  }
  if(url.searchParams.get("section")==="provider-postings"){
   if(!owner||actor.username!=="lacaso"||String(actor.public_id)!=="100002")fail("OWNER_ONLY",403);
   if(request.method!=="GET"||url.searchParams.size!==1)fail("INVALID_FILTER");
   await c.query("SET LOCAL jit=off");
   const result={owner:actor.id,currency:'ETB',...await providerPostings(c,env.CSA_KEY_ID)};
   await c.query("COMMIT");return json(result);
  }
  if(url.searchParams.get("section")==="loss-coverage"){
   if(!owner||actor.username!=="lacaso"||String(actor.public_id)!=="100002")fail("OWNER_ONLY",403);
   if(request.method!=="GET"||url.searchParams.size!==1)fail("INVALID_FILTER");
   await c.query("SET LOCAL jit=off");
   const result={owner:actor.id,currency:'ETB',...await lossCoverage(c,env.CSA_KEY_ID)};
   await c.query("COMMIT");return json(result);
  }
  if(url.searchParams.get('section')==='live-score'){
   const result=await manageScore(c,actor,env.CSA_KEY_ID,request.method,url.searchParams,body,now());
   await c.query('COMMIT');return json(result);
  }
  if(url.searchParams.get('section')==='live-draw'){
   const result=await manageDraw(c,actor,env.CSA_KEY_ID,request.method,url.searchParams,body,now());
   await c.query('COMMIT');return json(result);
  }
  if(url.searchParams.get('section')==='daily-tournaments'){
   if(url.searchParams.size!==1)fail('INVALID_FILTER');
   const result=await manageDaily(c,actor,env.CSA_KEY_ID,request.method,body,now());
   await c.query('COMMIT');return json(result);
  }
  if(url.searchParams.get('section')==='win-time'){
   if(url.searchParams.size!==1)fail('INVALID_FILTER');
   const result=await winTimeRequest(c,actor,env.CSA_KEY_ID,body,now);
   await c.query('COMMIT');return json(result);
  }
  if(url.searchParams.get('section')==='team-earnings'){
   if(request.method!=='GET')fail('METHOD_NOT_ALLOWED',405);
   if(url.searchParams.size!==1)fail('INVALID_FILTER');
   // Commission policy changes remain on the existing owner-only finance route.
   // The dashboard may read an agent's own facility, never a peer's.
   const rows=(await c.query(`WITH agents AS MATERIALIZED (
    SELECT id,username,public_id FROM sw_rebuild.users WHERE role='agent'
     AND ($2::boolean OR id=$1) ORDER BY public_id LIMIT 1000
   ), totals AS (
    SELECT x.agent_id,
     sum(x.amount) FILTER(WHERE x.basis='deposit' AND x.earned_day=(now() AT TIME ZONE 'Africa/Addis_Ababa')::date) deposits,
     sum(x.amount) FILTER(WHERE x.basis='withdrawal' AND x.earned_day=(now() AT TIME ZONE 'Africa/Addis_Ababa')::date) withdrawals,
     sum(x.amount) FILTER(WHERE x.settlement_id IS NULL) pending
    FROM sw_agent.commissions x JOIN agents a ON a.id=x.agent_id
    WHERE x.settlement_id IS NULL OR x.earned_day=(now() AT TIME ZONE 'Africa/Addis_Ababa')::date
    GROUP BY x.agent_id
   )
   SELECT a.id,a.username,a.public_id::text player,p.id::text policy,p.deposit_bps,p.withdrawal_bps,
    coalesce(t.deposits,0)::text deposits,coalesce(t.withdrawals,0)::text withdrawals,
    coalesce(t.pending,0)::text pending,coalesce(f.capacity,0)::text capacity,coalesce(f.outstanding,0)::text used
   FROM agents a LEFT JOIN totals t ON t.agent_id=a.id
   LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=a.id
   JOIN LATERAL (
    SELECT id,deposit_bps,withdrawal_bps FROM sw_agent.policies
    WHERE (agent_id=a.id OR agent_id IS NULL) AND effective_at<=now()
    ORDER BY (agent_id IS NOT NULL) DESC,effective_at DESC,id DESC LIMIT 1
   ) p ON true ORDER BY a.public_id`,[actor.id,owner])).rows;
   await c.query('COMMIT');
   return json({rows,currency:'ETB',moneyUnit:'MINOR',time_zone:'Africa/Addis_Ababa'});
  }
  if(body){
   if(!owner)fail('OWNER_ONLY',403);
   if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!['operation','action','value','amount','category','description','key','channel','group','percentage'].includes(k))||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.key||''))fail('INVALID_CONTROL_REQUEST');
   const fingerprint=hash(JSON.stringify(body));await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['owner-console:'+actor.id+':'+body.key]);
   const prior=(await c.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event IN('owner_service_control','owner_recorded_expense','owner_service_telegram','owner_profit_policy','owner_reserve','owner_telegram_post','owner_launch_limits') AND details->>'key'=$2",[actor.id,body.key])).rows[0];
   if(prior){if(prior.details.fingerprint!==fingerprint)fail('REQUEST_KEY_CONFLICT',409);if(body.operation==='post'){
    const result=(await c.query("SELECT details->>'status' status FROM sw_rebuild.audit WHERE actor=$1 AND event='owner_telegram_result' AND details->>'key'=$2",[actor.id,body.key])).rows[0];
    await c.query('COMMIT');return json({ok:result?.status==='Sent',replayed:true,status:result?.status||'Unknown'});
   }
   await c.query('COMMIT');return json({ok:true,replayed:true});}
   if(['limits','reserve','post'].includes(body.operation)){
    const post=await writeOperation(c,actor.id,body,env,fingerprint);
    await c.query('COMMIT');c.release();c=null;
    if(post)return json(await sendPost(pool,env,actor.id,body,post,fetcher));
    if(body.operation==='limits')refreshLimits();
    return json({ok:true,replayed:false});
   }
   if(body.operation==='control'){
    if(!['self_deposit_player','self_deposit_agent','daily_promotions'].includes(body.action)||typeof body.value!=='boolean')fail('INVALID_CONTROL_REQUEST');
    await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_service_control',$1,$2::jsonb)",[actor.id,JSON.stringify({action:body.action,value:body.value,key:body.key,fingerprint})]);
   }else if(body.operation==='telegram'){
    const valid=v=>typeof v==='string'&&(v===''||/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(v)||/^-[0-9]{5,19}$/.test(v));if(!valid(body.channel)||!valid(body.group))fail('INVALID_TELEGRAM_TARGET');await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details)VALUES($1,'owner_service_telegram',$1,$2::jsonb)",[actor.id,JSON.stringify({channel:body.channel,group:body.group,key:body.key,fingerprint})]);
   }else if(body.operation==='profit-policy'){
    if(!Number.isInteger(body.percentage)||body.percentage<0||body.percentage>100)fail('INVALID_PROFIT_PERCENTAGE');
    await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_profit_policy',$1,$2::jsonb)",
      [actor.id,JSON.stringify({percentage:body.percentage,key:body.key,fingerprint})]);
   }else if(body.operation==='expense'){
    if(typeof body.amount!=='string'||!/^\d{1,10}(?:\.\d{1,2})?$/.test(body.amount)||Number(body.amount)<=0||!['provider_fee','operating_cost','other'].includes(body.category)||typeof body.description!=='string'||!body.description.trim()||body.description.length>300)fail('INVALID_EXPENSE');
    const[a,b='']=body.amount.split('.'),amount=String(BigInt(a)*100n+BigInt(b.padEnd(2,'0')));
    await c.query("INSERT INTO sw_rebuild.audit(actor,event,target,details) VALUES($1,'owner_recorded_expense',$1,$2::jsonb)",[actor.id,JSON.stringify({id:randomUUID(),amount_minor:amount,category:body.category,description:body.description.trim(),key:body.key,fingerprint,source:'owner_entered_accounting',moves_wallet:false})]);
   }else fail('INVALID_CONTROL_REQUEST');
   await c.query('COMMIT');return json({ok:true,replayed:false});
  }
  // Bound the Owner cards to seven calendar days. Never read the full transfer
  // history, permissions or member directory to calculate provider turnover.
  if(url.searchParams.get('section')==='game-totals'){
   if(request.method!=='GET')fail('METHOD_NOT_ALLOWED',405);
   if(!owner)fail('OWNER_ONLY',403);
   if(url.searchParams.size!==1)fail('INVALID_FILTER');
   if(!env.CSA_KEY_ID)fail('PROVIDER_ACCOUNT_UNAVAILABLE',503);
   const at=now(),start=Math.floor((at+10800000)/86400000)*86400000-10800000;
   const params=[env.CSA_KEY_ID,new Date(start-6*86400000),new Date(at),new Date(start)];
   await c.query('SET LOCAL jit=off');
   const movements=(await c.query(`WITH corrections AS MATERIALIZED (
     SELECT r.player_id,r.original_transaction_id
     FROM sw_csa.transactions r
     WHERE r.account_id=$1 AND r.rollback AND r.result_status='OK'
      AND r.created_at >= $2 AND r.created_at <= $3
    )
    SELECT x.created_at >= $4 AS today,x.movement_type AS kind,sum(x.amount_minor)::text AS amount
    FROM sw_csa.transactions x
    WHERE x.account_id=$1 AND x.currency='ETB' AND x.result_status='OK' AND NOT x.rollback
      AND x.transfer_id IS NOT NULL AND x.amount_minor>0 AND x.movement_type IN ('credit','debit')
      AND x.created_at >= $2 AND x.created_at <= $3
      AND NOT EXISTS(SELECT 1 FROM corrections r WHERE r.player_id=x.player_id AND r.original_transaction_id=x.transaction_id)
    GROUP BY 1,2`,params)).rows;
   const costs=(await c.query(`
    SELECT earned_at >= $4 AS today,'commission' AS kind,sum(amount)::text AS amount
     FROM sw_agent.commissions WHERE earned_at >= $2 AND earned_at <= $3 GROUP BY 1
    UNION ALL
    SELECT created_at >= $4,'cost',sum((details->>'amount_minor')::numeric)::text
     FROM sw_rebuild.audit WHERE event='owner_recorded_expense' AND created_at >= $2 AND created_at <= $3 GROUP BY 1
    UNION ALL
    SELECT t.created_at >= $4,'cashback',sum(t.amount)::text
     FROM sw_support.cashback_awards a JOIN sw_rebuild.transfers t ON t.id=a.transfer_id AND t.recipient=a.user_id
     WHERE a.account_id=$1 AND t.created_at >= $2 AND t.created_at <= $3 GROUP BY 1`,params)).rows;
   function totals(today){
    const sum=(rows,kind)=>rows.reduce((n,r)=>n+(r.kind===kind&&(!today||r.today)?BigInt(r.amount):0n),0n);
    const bets=sum(movements,'debit'),wins=sum(movements,'credit'),commission=sum(costs,'commission'),
     expenses=sum(costs,'cost'),cashback=sum(costs,'cashback');
    return {bets_minor:String(bets),wins_minor:String(wins),ggr_minor:String(bets-wins),
     commission_minor:String(commission),recorded_costs_minor:String(expenses),cashback_minor:String(cashback),
     net_after_recorded_costs_minor:String(bets-wins-expenses-commission-cashback)};
   }
   const daily=totals(true),weekly=totals(false);
   await c.query('COMMIT');
   return json({owner:true,actor:{id:actor.id,role:actor.role},currency:'ETB',moneyUnit:'MINOR',
    day:new Date(start+10800000).toISOString().slice(0,10),as_of:new Date(at).toISOString(),daily,weekly});
  }
  // Hourly ETB aggregates for the authenticated Owner. Never used on the play path.
  if(url.searchParams.get('section')==='game-hours'){
   if(request.method!=='GET')fail('METHOD_NOT_ALLOWED',405);
   if(!owner)fail('OWNER_ONLY',403);
   const day=url.searchParams.get('from'),at=now();
   if(url.searchParams.size!==2||!/^\d{4}-\d{2}-\d{2}$/.test(day))fail('INVALID_FILTER');
   const start=Date.parse(day+'T00:00:00+03:00');
   if(!Number.isFinite(start)||start>at||new Date(start+10800000).toISOString().slice(0,10)!==day)fail('INVALID_FILTER');
   if(!env.CSA_KEY_ID)fail('PROVIDER_ACCOUNT_UNAVAILABLE',503);
   await c.query('SET LOCAL jit=off');
   const {rows}=await c.query(`WITH posted AS (
    SELECT x.game_id,extract(hour FROM x.created_at AT TIME ZONE 'Africa/Addis_Ababa')::int AS hr,
     t.kind,t.amount,x.created_at
    FROM sw_csa.transactions x JOIN sw_rebuild.transfers t ON t.id=x.transfer_id
     AND t.amount=x.amount_minor AND ((t.kind='bet' AND t.sender=x.user_id) OR (t.kind='win' AND t.recipient=x.user_id))
    WHERE x.account_id=$1 AND x.currency='ETB' AND x.result_status='OK' AND NOT x.rollback
     AND x.created_at >= $2 AND x.created_at < $3 AND x.created_at <= $4 AND t.amount>0
     AND NOT EXISTS(SELECT 1 FROM sw_csa.transactions r WHERE r.account_id=x.account_id
      AND r.player_id=x.player_id AND r.original_transaction_id=x.transaction_id
      AND r.rollback AND r.result_status='OK' AND r.created_at <= $4)
   ), ranked AS (
    SELECT *,row_number() OVER(PARTITION BY game_id,hr,kind ORDER BY amount DESC,created_at) AS pos FROM posted
   )
   SELECT game_id,hr,kind,count(*)::text AS entries,sum(amount)::text AS total,
    min(amount)::text AS smallest,max(amount)::text AS largest,
    min(created_at) AS first_at,max(created_at) AS last_at,
    min(created_at) FILTER(WHERE pos=1) AS peak_at
   FROM ranked GROUP BY game_id,hr,kind ORDER BY hr,game_id,kind`,
   [env.CSA_KEY_ID,new Date(start),new Date(start+86400000),new Date(at)]);
   await c.query('COMMIT');
   return json({owner:true,actor:{id:actor.id,role:actor.role},currency:'ETB',moneyUnit:'MINOR',
    day,as_of:new Date(at).toISOString(),time_zone:'Africa/Addis_Ababa',rows});
  }
  if(['operations','cashback'].includes(url.searchParams.get('section'))){
   if(!owner)fail('OWNER_ONLY',403);
   if(operationsPool&&url.searchParams.get('section')==='operations'){
    // Finish the authenticated owner check before running the independent,
    // read-only report. Never wait for it on a funding connection.
    await c.query('COMMIT');c.release();c=null;
    return json(await readOperations(operationsPool,env,now()));
   }
   await c.query('SET LOCAL jit=off');
   const result=url.searchParams.get('section')==='cashback'?await dailyCashback(c,env.CSA_KEY_ID,now()):await readOperations(c,env,now());
   await c.query('COMMIT');return json(result);
  }
  const end=url.searchParams.get('to')||new Date(now()).toISOString(),start=url.searchParams.get('from')||new Date(now()-30*86400000).toISOString(),after=url.searchParams.get('after')||'0',q=url.searchParams.get('q')||'';
  if(!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(start)>Date.parse(end)||!/^\d{1,20}$/.test(after)||q.length>80)fail('INVALID_FILTER');
  const section=url.searchParams.get('section')||'all';if(!['all','controls','commissions'].includes(section))fail('INVALID_FILTER');
  const tree=`WITH RECURSIVE tree AS(SELECT id,ARRAY[id] path FROM sw_rebuild.users WHERE id=$1 UNION ALL SELECT u.id,t.path||u.id FROM sw_rebuild.users u JOIN tree t ON t.id=u.parent_id WHERE cardinality(t.path)<32 AND NOT u.id=ANY(t.path))`;
  const accounts=section==='all'?(await c.query(`${tree} SELECT u.id,u.public_id::text,u.username,u.name,u.role,u.status,u.parent_id,p.username parent_username,${tier} tier,w.balance::text balance_minor FROM sw_rebuild.users u LEFT JOIN sw_rebuild.users p ON p.id=u.parent_id LEFT JOIN sw_rebuild.wallets w ON w.id=u.id WHERE ($2::boolean OR u.id IN(SELECT id FROM tree)) AND u.role<>'system' AND u.public_id>$3::bigint AND ($4='' OR position(lower($4) in lower(concat_ws(' ',u.username,u.public_id::text,u.name)))>0) ORDER BY u.public_id LIMIT 101`,[actor.id,owner,after,q])).rows:[];
  const commission=section!=='controls'?(await c.query(`${tree} SELECT u.id,u.public_id::text,u.username,coalesce(sum(c.amount),0)::text earned_minor,coalesce(sum(c.amount) FILTER(WHERE c.settlement_id IS NULL),0)::text pending_minor,coalesce(sum(c.amount) FILTER(WHERE c.settlement_id IS NOT NULL),0)::text paid_minor FROM sw_agent.commissions c JOIN sw_rebuild.users u ON u.id=c.agent_id WHERE ($2::boolean OR c.agent_id IN(SELECT id FROM tree)) AND c.earned_at>=$3::timestamptz AND c.earned_at<=$4::timestamptz GROUP BY u.id ORDER BY u.public_id LIMIT 1000`,[actor.id,owner,start,end])).rows:[];
  let profit=null,controls=null,activity=null,expenses=null,telegram=null,overview=null,treasury=null;
  if(owner&&section!=='commissions'){
   overview=(await c.query(`SELECT count(*)::text total,count(*) FILTER(WHERE u.role='player')::text players,count(*) FILTER(WHERE u.status='active')::text active,count(*) FILTER(WHERE u.role='agent' AND ${tier}='master_agent')::text master_agents,count(*) FILTER(WHERE u.role='agent' AND ${tier}='super_agent')::text super_agents,count(*) FILTER(WHERE u.role='agent' AND ${tier} NOT IN('master_agent','super_agent'))::text other_agents FROM sw_rebuild.users u WHERE u.role IN('owner','agent','cashier','player')`)).rows[0];
   const games=(await c.query(`SELECT count(*)::text movements,coalesce(sum(l.delta) FILTER(WHERE l.delta>0),0)::text bets_minor,coalesce(-sum(l.delta) FILTER(WHERE l.delta<0),0)::text wins_minor,coalesce(sum(l.delta),0)::text ggr_minor FROM sw_rebuild.transfers t JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id='house' WHERE t.kind IN('bet','win','refund','rollback') AND t.created_at>=$1::timestamptz AND t.created_at<=$2::timestamptz`,[start,end])).rows[0];
   expenses=(await c.query("SELECT details->>'id' id,details->>'category' category,details->>'description' description,details->>'amount_minor' amount_minor,created_at FROM sw_rebuild.audit WHERE event='owner_recorded_expense' AND created_at>=$1::timestamptz AND created_at<=$2::timestamptz ORDER BY id DESC LIMIT 500",[start,end])).rows;
   const costs=(await c.query("SELECT coalesce(sum((details->>'amount_minor')::numeric),0)::text total FROM sw_rebuild.audit WHERE event='owner_recorded_expense' AND created_at>=$1::timestamptz AND created_at<=$2::timestamptz",[start,end])).rows[0].total;
   const comm=(await c.query('SELECT coalesce(sum(amount),0)::text total FROM sw_agent.commissions WHERE earned_at>=$1::timestamptz AND earned_at<=$2::timestamptz',[start,end])).rows[0].total;
   const payments=(await c.query(`
    SELECT coalesce(sum(amount) FILTER(WHERE direction='deposit'),0)::text player_deposits_minor,
      coalesce(sum(amount) FILTER(WHERE direction='withdrawal'),0)::text player_payouts_minor
    FROM (${PLAYER_PAYMENTS}) payment WHERE created_at>=$1::timestamptz AND created_at<=$2::timestamptz`,[start,end])).rows[0];
   const cashback=(await c.query(`SELECT coalesce(sum(amount),0)::text total
     FROM sw_rebuild.transfers WHERE kind=ANY($3::text[]) AND created_at>=$1::timestamptz AND created_at<=$2::timestamptz`,
     [start,end,CASHBACK_KINDS])).rows[0].total;
   const funds=(await c.query(`SELECT
     coalesce(sum(w.balance) FILTER(WHERE u.role='player'),0)::text player_liability_minor,
     (SELECT balance::text FROM sw_rebuild.wallets WHERE id=$1) owner_balance_minor
     FROM sw_rebuild.users u JOIN sw_rebuild.wallets w ON w.id=u.id WHERE u.role='player'`,[actor.id])).rows[0];
   const policy=(await c.query("SELECT details FROM sw_rebuild.audit WHERE actor=$1 AND event='owner_profit_policy' ORDER BY id DESC LIMIT 1",[actor.id])).rows[0];
   const percentage=policy?.details?.percentage??50;
   const netRevenue=BigInt(games.ggr_minor)-BigInt(comm)-BigInt(costs)-BigInt(cashback);
   const cashIn=BigInt(payments.player_deposits_minor)-BigInt(payments.player_payouts_minor);
   const reserveTarget=(cashIn>0n?cashIn:0n)*35n/100n;
   const surplusAfterReserve=cashIn-reserveTarget-BigInt(costs)-BigInt(cashback)-BigInt(comm);
   // Deposits remain wallet liabilities. The projection cannot exceed posted net gaming revenue.
   const backedByEarnings=surplusAfterReserve<netRevenue?surplusAfterReserve:netRevenue;
   const available=backedByEarnings>0n?backedByEarnings:0n;
   const ownerShare=available*BigInt(percentage)/100n;
   treasury={...funds,percentage,defense_mode:percentage===100,net_inflow_minor:String(cashIn),
     reserve_target_minor:String(reserveTarget),cashback_minor:cashback,
     available_for_split_minor:String(available),projected_owner_share_minor:String(ownerShare),
     projected_reinvest_minor:String(available-ownerShare)};
   profit={...games,...payments,commission_minor:comm,recorded_costs_minor:costs,cashback_minor:cashback,
     net_after_recorded_costs_minor:String(netRevenue),
     basis:'Posted game stakes and payouts, adjusted for reversals. Commission, cashback and recorded costs are deducted.',
     provider_fee_status:'Record provider invoices under Costs to include them in net gaming revenue.'};
   const saved=(await c.query("SELECT DISTINCT ON(details->>'action') details->>'action' action,(details->>'value')::boolean value FROM sw_rebuild.audit WHERE event='owner_service_control' ORDER BY details->>'action',id DESC")).rows;
   telegram=(await c.query("SELECT details->>'channel' channel,details->>'group' \"group\" FROM sw_rebuild.audit WHERE event='owner_service_telegram' ORDER BY id DESC LIMIT 1")).rows[0]||promotionTelegramDefaults(env);
   controls={self_deposit_player:true,self_deposit_agent:true,daily_promotions:true,...Object.fromEntries(saved.map(v=>[v.action,v.value]))};
   activity=(await c.query("SELECT r.id,r.transfer_id transaction_id,CASE WHEN r.purpose='player' AND r.status='credited' THEN 'Auto-Credited' END display_status,r.purpose,r.amount::text amount_minor,r.reference,r.status,r.created_at,r.credited_at,u.public_id::text,u.username FROM sw_self_deposit.requests r JOIN sw_rebuild.users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 100")).rows;
  }
  const more=accounts.length>100,rows=accounts.slice(0,100);await c.query('COMMIT');return json({actor:{...actor},owner,currency:'ETB',from:start,to:end,accounts:rows,next:more?rows.at(-1).public_id:null,commissions:commission,profit,controls,activity,expenses,telegram,overview,treasury,time_zone:'Africa/Addis_Ababa'});
 }catch(e){if(c)await c.query('ROLLBACK').catch(()=>{});if(!e.status)onError({event:'control_center_failed',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});return json({error:e.status?e.code:'MANAGEMENT_UNAVAILABLE'},e.status||503);}finally{c?.release();}
};}

