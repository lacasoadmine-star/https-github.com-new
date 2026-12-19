import {createHash} from 'node:crypto';
import {readOwnerReport,reportParameters} from './owner-reports.mjs';

export const MANAGEMENT_FINANCE_PATH='/api/management-finance';
const reject=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const hash=value=>createHash('sha256').update(value).digest('hex');

export function financeParameters(url,now=Date.now()){
 const p=url.searchParams;
 for(const key of p.keys())if(!['from','to','after','q','summary','account_id'].includes(key)||p.getAll(key).length!==1)reject('INVALID_FINANCE_FILTER');
 const summary=p.get('summary');
 if(summary!==null&&(summary!=='1'||p.size!==1))reject('INVALID_FINANCE_FILTER');
 const date=(value,end=false)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))reject('INVALID_FINANCE_FILTER');
  const d=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)reject('INVALID_FINANCE_FILTER');
  return value+(end?'T23:59:59.999+03:00':'T00:00:00+03:00');
 };
 const from=p.has('from')?date(p.get('from')):new Date(now-30*86400000).toISOString();
 const to=p.has('to')?date(p.get('to'),true):new Date(now).toISOString();
 const after=p.get('after')||'0',q=p.get('q')||'',account=p.get('account_id')||'';
 if(p.has('account_id')&&!/^[A-Za-z0-9_-]{1,128}$/.test(account))reject('INVALID_FINANCE_FILTER');
 if(Date.parse(from)>Date.parse(to)||!/^\d{1,19}$/.test(after)||BigInt(after)>9223372036854775807n||q.length>80)reject('INVALID_FINANCE_FILTER');
 return{summary:summary==='1',from,to,after,q,account};
}

// The connection is READ ONLY from BEGIN through COMMIT. This module contains
// no schema installation, account mutation, money movement or settlement path.
export function createManagementFinance({pool,now=Date.now,onError=()=>{}}){return async request=>{
 const url=new URL(request.url);if(url.pathname!==MANAGEMENT_FINANCE_PATH)return null;
 let c;
 try{
  if(request.method!=='GET')reject('METHOD_NOT_ALLOWED',405);
  let report=null;
  if(url.searchParams.has('report')){
   if(url.searchParams.getAll('report').length!==1||url.searchParams.get('report')!=='transactions')reject('INVALID_FINANCE_FILTER');
   report=new URL(url);report.pathname='/api/owner/transactions';report.searchParams.delete('report');reportParameters(report,now());
  }
  const filters=report?null:financeParameters(url,now());
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!token)reject('LOGIN_REQUIRED',401);
  c=await pool.connect();
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await c.query("SET LOCAL search_path=pg_catalog,sw_rebuild,public; SET LOCAL statement_timeout='5000ms'; SET LOCAL lock_timeout='1000ms'");
  const sessions=(await c.query(`SELECT u.id,u.public_id::text,u.username,u.role,u.status
   FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
   WHERE s.token=ANY($1::text[]) AND s.expires>$2`,[[token,hash(token)],now()])).rows;
  if(sessions.length!==1)reject('LOGIN_REQUIRED',401);
  const actor=sessions[0],owner=actor.role==='owner';
  if(actor.status!=='active'||!['owner','agent','cashier'].includes(actor.role))reject('STAFF_ACCESS_REQUIRED',403);
  if(report){const result=await readOwnerReport(c,report,now(),{scopeRoot:owner?null:actor.id});await c.query('COMMIT');return json(result);}
  const self=(await c.query(`SELECT w.balance::text balance_minor,coalesce(f.capacity,0)::text credit_capacity_minor,
   coalesce(f.outstanding,0)::text credit_outstanding_minor,(coalesce(f.capacity,0)-coalesce(f.outstanding,0))::text credit_available_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=$1) commission_earned_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=$1 AND settlement_id IS NULL) commission_pending_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=$1 AND settlement_id IS NOT NULL) commission_paid_minor
   FROM sw_rebuild.wallets w LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=w.id WHERE w.id=$1`,[actor.id])).rows[0];
  if(!self)reject('WALLET_UNAVAILABLE',503);
  const base={actor:{id:actor.id,public_id:actor.public_id,username:actor.username,role:actor.role},owner,currency:'ETB',moneyUnit:'MINOR',self,as_of:new Date(now()).toISOString(),time_zone:'Africa/Addis_Ababa'};
  if(filters.summary){await c.query('COMMIT');return json(base);}
  const{from,to,after,q,account}=filters;
  const scope=owner?'':`WITH RECURSIVE scope AS(SELECT id,ARRAY[id] path FROM sw_rebuild.users WHERE id=$1
   UNION ALL SELECT u.id,s.path||u.id FROM sw_rebuild.users u JOIN scope s ON u.parent_id=s.id WHERE NOT u.id=ANY(s.path))`;
  const args=owner?[after,q,from,to,account]:[actor.id,after,q,from,to,account];
  const at=n=>'$'+(owner?n:n+1),scoped=owner?'':`AND u.id IN(SELECT id FROM scope)`;
  const accounts=(await c.query(`${scope} SELECT u.id,u.public_id::text,u.username,u.name,u.role,u.status,u.parent_id,p.username parent_username,
   CASE WHEN u.role='agent' THEN coalesce((SELECT a.details->>'value' FROM sw_rebuild.audit a WHERE a.target=u.id AND a.event='owner_access_change' AND a.details->>'action'='tier' ORDER BY a.id DESC LIMIT 1),'agent') ELSE u.role END tier,
   w.balance::text balance_minor,coalesce(f.capacity,0)::text credit_capacity_minor,coalesce(f.outstanding,0)::text credit_outstanding_minor,
   (coalesce(f.capacity,0)-coalesce(f.outstanding,0))::text credit_available_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id) commission_earned_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id AND settlement_id IS NOT NULL) commission_paid_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id AND settlement_id IS NULL) commission_pending_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id AND earned_at>=${at(3)}::timestamptz AND earned_at<=${at(4)}::timestamptz) commission_period_minor,
   (SELECT coalesce(sum(amount),0)::text FROM sw_agent.commissions WHERE agent_id=u.id AND earned_at>=${at(3)}::timestamptz AND earned_at<=${at(4)}::timestamptz AND settlement_id IS NOT NULL) commission_period_paid_minor
   FROM sw_rebuild.users u LEFT JOIN sw_rebuild.users p ON p.id=u.parent_id
   LEFT JOIN sw_rebuild.wallets w ON w.id=u.id LEFT JOIN sw_rebuild.credit_facilities f ON f.user_id=u.id
   WHERE u.role IN('owner','agent','cashier','player') ${scoped} AND u.public_id>${at(1)}::bigint AND (${at(5)}='' OR u.id=${at(5)})
   AND (${at(2)}='' OR position(lower(${at(2)}) in lower(concat_ws(' ',u.username,u.name,u.public_id::text)))>0)
   ORDER BY u.public_id LIMIT 101`,args)).rows;
  if(account&&!accounts.length)reject('ACCOUNT_NOT_FOUND',404);
  let profit=null;
  if(owner&&!account){
   const movements=(await c.query(`SELECT t.kind,count(*)::text movements,coalesce(sum(l.delta),0)::text house_delta_minor
    FROM sw_rebuild.transfers t JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id='house'
    WHERE t.kind IN('bet','win','refund','rollback') AND t.created_at>=$1::timestamptz AND t.created_at<=$2::timestamptz GROUP BY t.kind`,[from,to])).rows;
   const signed=kind=>BigInt(movements.find(row=>row.kind===kind)?.house_delta_minor||'0');
   const ggr=movements.reduce((sum,row)=>sum+BigInt(row.house_delta_minor),0n);
   const commission=(await c.query('SELECT coalesce(sum(amount),0)::text total FROM sw_agent.commissions WHERE earned_at>=$1::timestamptz AND earned_at<=$2::timestamptz',[from,to])).rows[0].total;
   const costs=(await c.query(`SELECT count(*)::text records,coalesce(sum((details->>'amount_minor')::numeric),0)::text total
    FROM sw_rebuild.audit WHERE event='owner_recorded_expense' AND details->>'amount_minor' ~ '^\\d+$'
    AND created_at>=$1::timestamptz AND created_at<=$2::timestamptz`,[from,to])).rows[0];
   profit={bets_minor:String(signed('bet')),returns_minor:String(-signed('win')),adjustments_minor:String(signed('refund')+signed('rollback')),
    ggr_minor:String(ggr),commission_minor:commission,recorded_costs_minor:costs.total,cost_records:costs.records,
    net_after_recorded_costs_minor:String(ggr-BigInt(commission)-BigInt(costs.total)),movements,
    basis:'Posted house ledger movements, including recorded refunds and rollbacks. Deposits fund wallets and are excluded from revenue.',
    costs_note:'Only recorded expenses are included. Provider invoices and other unrecorded costs must be deducted before final profit is known.'};
  }
  const rows=accounts.slice(0,100);
  await c.query('COMMIT');
  return json({...base,from,to,accounts:rows,next:accounts.length>100?rows.at(-1).public_id:null,profit});
 }catch(e){
  if(c)await c.query('ROLLBACK').catch(()=>{});
  if(!e.status)onError({event:'management_finance_unavailable',code:/^[A-Z0-9]{5}$/.test(e.code||'')?e.code:'INTERNAL_ERROR'});
  return json({error:e.status?e.code:'FINANCE_UNAVAILABLE'},e.status||503);
 }finally{c?.release();}
};}
