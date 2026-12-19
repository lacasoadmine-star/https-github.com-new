// Owner-only read models. The caller authenticates an active Owner and opens a
// bounded REPEATABLE READ, READ ONLY transaction. Never install schema or move money.
const bad=()=>{throw Object.assign(Error('INVALID_REPORT_FILTER'),{code:'INVALID_REPORT_FILTER',status:400});};
const FINANCIAL=['owner_reserve','agent_transfer','agent_withdrawal','agent_cash_withdrawal','telebirr_deposit','cbebirr_deposit','commission_payment','admin_credit_allocation'];
export const OWNER_REPORT_PATHS=['/api/owner/transactions','/api/owner/performance','/api/owner/payment-records'];
export function reportParameters(url,now=Date.now()){
 const p=url.searchParams,allowed=['from','to','q','page','size','as_of','scope','kind','include_related','participant_1_type','participant_1_id','participant_2_type','participant_2_id','type','pending','filters','sort','direction'];
 for(const key of p.keys())if(!allowed.includes(key)||(key!=='kind'&&p.getAll(key).length!==1))bad();
 const page=Number(p.get('page')||1),size=Number(p.get('size')||10),q=p.get('q')||'',asOf=p.get('as_of')||new Date(now).toISOString();
 if(!Number.isSafeInteger(page)||page<1||page>1000000||![10,25,50,100].includes(size)||q.length>128||!Number.isFinite(Date.parse(asOf))||Date.parse(asOf)>now+60000)bad();
 function date(v,end=false){if(!v)return null;if(!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(v))bad();let text=v;if(text.length===10)text+='T'+(end?'23:59:59.999':'00:00:00')+'+03:00';else if(!/(?:Z|[+-]\d{2}:\d{2})$/.test(text))text+=(text.length===16?end?':59.999':':00':'')+'+03:00';const ms=Date.parse(text);if(!Number.isFinite(ms))bad();return new Date(ms).toISOString();}
 const from=date(p.get('from')),to=date(p.get('to'),true);if(from&&to&&from>to)bad();
 return{p,page,size,q,from,to,asOf:new Date(asOf).toISOString(),offset:(page-1)*size};
}

// Completed Player payments are a union of real canonical transfers. A bank
// receipt's request is not a second deposit; held/cancelled cash is not paid.
export const PLAYER_PAYMENTS=`SELECT t.id,t.created_at,t.amount,'deposit'::text direction,t.recipient player_id,
 CASE WHEN a.role IN('owner','agent','cashier') THEN a.id ELSE NULL END agent_id
 FROM sw_rebuild.transfers t JOIN sw_rebuild.users u ON u.id=t.recipient LEFT JOIN sw_rebuild.users a ON a.id=t.actor
 WHERE u.role='player' AND ((t.kind='agent_transfer' AND t.actor=t.sender) OR t.kind IN('telebirr_deposit','cbebirr_deposit'))
 UNION ALL SELECT t.id,t.created_at,t.amount,'withdrawal',w.user_id,t.actor
 FROM sw_rebuild.withdrawals w JOIN sw_rebuild.transfers t ON t.id='agent-payout:'||w.id::text
 WHERE w.status='paid' AND t.kind='agent_cash_withdrawal'
 UNION ALL SELECT t.id,t.created_at,t.amount,'withdrawal',t.sender,t.actor
 FROM sw_rebuild.transfers t JOIN sw_rebuild.users u ON u.id=t.sender
 WHERE u.role='player' AND t.kind='agent_withdrawal'`;
const sums=`count(*) FILTER(WHERE direction='deposit')::text deposit_count,coalesce(sum(amount) FILTER(WHERE direction='deposit'),0)::text deposit_amount,
 count(*) FILTER(WHERE direction='withdrawal')::text withdrawal_count,coalesce(sum(amount) FILTER(WHERE direction='withdrawal'),0)::text withdrawal_amount`;

export async function readOwnerReport(c,url,now,{scopeRoot=null}={}){
 const v=reportParameters(url,now),{p,page,size,q,from,to,asOf,offset}=v;
 const direction=p.get('direction')||'desc';if(!['asc','desc'].includes(direction))bad();
 function order(fields,fallback){const key=p.get('sort');if(!key)return fallback;if(!Object.hasOwn(fields,key))bad();return fields[key]+' '+direction+' NULLS LAST,id '+direction;}

 if(url.pathname.endsWith('/performance')){
  const scope=p.get('scope')||'agents';if(!['agents','players'].includes(scope))bad();
  const ordering=order({id:'public_id::bigint',username:'username',level:'level',registration:'created_at',signups:'signups::bigint',ftd:'ftd_count::bigint',deposits:'deposit_count::bigint',withdrawals:'withdrawal_count::bigint',depositAmount:'deposit_amount::bigint',withdrawalAmount:'withdrawal_amount::bigint'},'public_id::bigint');
  const sql=`WITH RECURSIVE levels AS(SELECT id,0 level,ARRAY[id] path FROM sw_rebuild.users WHERE parent_id IS NULL UNION ALL SELECT u.id,l.level+1,l.path||u.id FROM sw_rebuild.users u JOIN levels l ON l.id=u.parent_id WHERE l.level<32 AND NOT u.id=ANY(l.path)),payments AS MATERIALIZED (${PLAYER_PAYMENTS}),period AS(SELECT * FROM payments WHERE ($1::timestamptz IS NULL OR created_at>=$1) AND ($2::timestamptz IS NULL OR created_at<=$2) AND created_at<=$3),
   firsts AS(SELECT player_id,min(created_at) first_at FROM payments WHERE direction='deposit' GROUP BY player_id),
   accounts AS(SELECT u.id,u.public_id::text,u.username,u.role,u.created_at,u.parent_id,(SELECT l.level FROM levels l WHERE l.id=u.id LIMIT 1) level FROM sw_rebuild.users u
    WHERE u.created_at<=$3 AND (CASE WHEN $4='players' THEN u.role='player' ELSE u.role IN('owner','agent','cashier') END)
    AND ($5='' OR position(lower($5) in lower(u.username||' '||u.public_id::text||' '||coalesce(u.name,'')))>0)),
   amounts AS(SELECT CASE WHEN $4='players' THEN player_id ELSE agent_id END id,${sums} FROM period GROUP BY 1),
   registrations AS(SELECT parent_id,count(*)::text n FROM sw_rebuild.users WHERE role='player' AND created_at<=$3 AND ($1::timestamptz IS NULL OR created_at>=$1) AND ($2::timestamptz IS NULL OR created_at<=$2) GROUP BY parent_id),
   ftd AS(SELECT CASE WHEN $4='players' THEN f.player_id ELSE u.parent_id END id,count(*)::text n FROM firsts f JOIN sw_rebuild.users u ON u.id=f.player_id WHERE first_at<=$3 AND ($1::timestamptz IS NULL OR first_at>=$1) AND ($2::timestamptz IS NULL OR first_at<=$2) GROUP BY 1),
   report AS(SELECT a.*,coalesce(r.n,'0') signups,coalesce(f.n,'0') ftd_count,coalesce(m.deposit_count,'0') deposit_count,coalesce(m.deposit_amount,'0') deposit_amount,coalesce(m.withdrawal_count,'0') withdrawal_count,coalesce(m.withdrawal_amount,'0') withdrawal_amount FROM accounts a LEFT JOIN amounts m USING(id) LEFT JOIN registrations r ON r.parent_id=a.id LEFT JOIN ftd f ON f.id=a.id)
   SELECT jsonb_build_object('accounts',count(*)::text,'signups',coalesce(sum(signups::bigint),0)::text,'ftd_count',coalesce(sum(ftd_count::bigint),0)::text,'deposit_count',coalesce(sum(deposit_count::bigint),0)::text,'deposit_amount',coalesce(sum(deposit_amount::bigint),0)::text,'withdrawal_count',coalesce(sum(withdrawal_count::bigint),0)::text,'withdrawal_amount',coalesce(sum(withdrawal_amount::bigint),0)::text) totals,
   (SELECT coalesce(jsonb_agg(x),'[]') FROM(SELECT * FROM report ORDER BY ${ordering} LIMIT $6 OFFSET $7)x) rows FROM report`;
  const r=(await c.query(sql,[from,to,asOf,scope,q,size,offset])).rows[0];return{...r,currency:'ETB',page,size,as_of:asOf,total:r.totals.accounts};
 }
 if(url.pathname.endsWith('/transactions')){
  const args=[],bind=x=>{args.push(x);return'$'+args.length;},checks=[];
  const scopeParameter=scopeRoot?bind(scopeRoot):null;
  const scope=scopeParameter?`scope AS MATERIALIZED(WITH RECURSIVE tree AS(SELECT id,ARRAY[id] path FROM sw_rebuild.users WHERE id=${scopeParameter} UNION ALL SELECT u.id,t.path||u.id FROM sw_rebuild.users u JOIN tree t ON u.parent_id=t.id WHERE NOT u.id=ANY(t.path)) SELECT id FROM tree),`:'';
  const visible=scopeParameter?`(t.actor=${scopeParameter} OR t.sender IN(SELECT id FROM scope) OR t.recipient IN(SELECT id FROM scope))`:'true';
  checks.push(visible);
  const kinds=p.getAll('kind');if(kinds.length>60||kinds.some(k=>!/^\w{1,64}$/.test(k)))bad();
  checks.push('t.kind=ANY('+bind(kinds.length?kinds:FINANCIAL)+'::text[])');
  if(from)checks.push('t.created_at>='+bind(from)+'::timestamptz');if(to)checks.push('t.created_at<='+bind(to)+'::timestamptz');
  checks.push('t.created_at<='+bind(asOf)+'::timestamptz');
  if(q)checks.push("position(lower("+bind(q)+") in lower(t.id||' '||coalesce(t.notes,'')))>0");
  for(const n of[1,2]){const role=p.get('participant_'+n+'_type')||'',id=p.get('participant_'+n+'_id')||'';if(role&&!['owner','agent','cashier','player','system'].includes(role)||id&&!/^\d{1,20}$/.test(id))bad();
   if(role||id)checks.push(`EXISTS(SELECT 1 FROM sw_rebuild.users u WHERE u.id=t.${n===1?'sender':'recipient'}${role?' AND u.role='+bind(role):''}${id?' AND u.public_id='+bind(id)+'::bigint':''})`);
  }
  const related=p.get('include_related')||'true';if(!['true','false'].includes(related))bad();
  const group="CASE WHEN t.kind IN('bet','win') THEN regexp_replace(t.id,':(bet|win)$','') ELSE t.id END";
  const cte=`WITH ${scope}matched AS MATERIALIZED(SELECT t.*,${group} group_id FROM sw_rebuild.transfers t WHERE ${checks.join(' AND ')}),records AS(SELECT * FROM matched${related==='true'&&kinds.some(k=>['bet','win'].includes(k))?` UNION ALL SELECT t.*,${group} group_id FROM sw_rebuild.transfers t WHERE ${visible} AND t.kind IN('bet','win') AND ${group} IN(SELECT group_id FROM matched) AND NOT EXISTS(SELECT 1 FROM matched m WHERE m.id=t.id)`:''})`;
  const ordering=order({group:'group_id',date:'created_at',amount:'amount::bigint',type:'kind',participants:'participant_count'},'created_at DESC,id DESC');
  // Staff funding remains visible as a transfer, but it is not a
  // second Player deposit. Apply the same scope, date, and search filters
  // to the complete result set, independently of the selected page.
  const totals=(await c.query(cte+` SELECT count(*)::text transactions,
   coalesce(sum(r.amount) FILTER(WHERE d.role='player' AND
    (r.kind IN ('telebirr_deposit','cbebirr_deposit') OR (r.kind='agent_transfer' AND r.actor=r.sender))),0)::text deposit_amount,
   coalesce(sum(r.amount) FILTER(WHERE (r.kind='agent_withdrawal' AND s.role='player')
    OR (r.kind='agent_cash_withdrawal' AND r.sender='escrow' AND r.recipient=r.actor)),0)::text withdrawal_amount,
   coalesce(sum(r.amount) FILTER(WHERE r.kind='agent_transfer' AND d.role IN('owner','agent','cashier')),0)::text staff_funding_amount
   FROM records r LEFT JOIN sw_rebuild.users d ON d.id=r.recipient LEFT JOIN sw_rebuild.users s ON s.id=r.sender`,args)).rows[0];
  const rows=(await c.query(cte+` SELECT r.id,r.group_id,r.kind,r.amount::text,r.created_at,
    CASE WHEN r.kind='agent_transfer' AND r.actor=r.sender THEN
     CASE WHEN EXISTS(SELECT 1 FROM sw_rebuild.users u WHERE u.id=r.recipient AND u.role='player')
      THEN 'player_deposit' ELSE 'staff_funding' END END AS transfer_class,
    ${scopeRoot?'':`r.id transaction_id,
      CASE WHEN r.kind='telebirr_deposit' AND r.id LIKE 'self-deposit:%' THEN
       (SELECT u.public_id::text FROM sw_rebuild.users u WHERE u.id=r.recipient AND u.role='player') END player_external_id,
      CASE WHEN r.kind='telebirr_deposit' AND r.id LIKE 'self-deposit:%' AND EXISTS
       (SELECT 1 FROM sw_rebuild.users u WHERE u.id=r.recipient AND u.role='player') THEN 'Auto-Credited' END display_status,`}
    (SELECT count(DISTINCT l.wallet_id)::int FROM sw_rebuild.ledger l WHERE l.transfer_id=r.id) participant_count FROM records r ORDER BY ${ordering} LIMIT ${bind(size)} OFFSET ${bind(offset)}`,args)).rows;
  return{rows,totals,total:totals.transactions,page,size,as_of:asOf,currency:'ETB'};
 }
 // History and request cards retain native identifiers and statuses, with a
 // single canonical row per payment and complete database-side filtering.
 const type=p.get('type')||'deposit';if(!['deposit','withdrawal'].includes(type)||!['','true'].includes(p.get('pending')||''))bad();
 let filters={};try{filters=JSON.parse(p.get('filters')||'{}');}catch{bad();}
 const allowed=['request_id','transaction_id','player_external_id','method','status','created_from','created_to','transaction_from','transaction_to','from','to'];
 if(!filters||Array.isArray(filters)||Object.entries(filters).some(([k,v])=>!allowed.includes(k)||typeof v!=='string'||v.length>128))bad();
 const source=type==='deposit'?`SELECT t.id,t.id transaction_id,t.id request_id,t.amount::text,t.created_at,t.created_at processed_at,t.notes,r.id user_id,r.public_id::text player_external_id,r.username player_username,a.username agent_username,a.username operated_by,'agent'::text method,'EPOS'::text payment_method,'completed'::text status,coalesce(p.value->>'address',a.address) address,p.value->>'city' city
 FROM sw_rebuild.transfers t JOIN sw_rebuild.users r ON r.id=t.recipient JOIN sw_rebuild.users a ON a.id=t.sender LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=a.id WHERE t.kind='agent_transfer' AND t.actor=t.sender AND r.role='player'
 UNION ALL SELECT t.id,t.id,substr(t.id,14),t.amount::text,t.created_at,t.created_at,t.notes,
  u.id,u.public_id::text,u.username,NULL,'Auto-Credited','telebirr','Telebirr','completed',NULL,NULL
 FROM sw_rebuild.transfers t JOIN sw_rebuild.users u ON u.id=t.recipient
 WHERE u.role='player' AND t.kind='telebirr_deposit' AND t.id LIKE 'self-deposit:%'
 UNION ALL SELECT d.id,coalesce(t.id,r.transfer_id),d.id,d.amount::text,d.created_at,coalesce(d.verified_at,r.closed_at),d.reason,u.id,u.public_id::text,u.username,a.username,a.username,coalesce(r.bank,'bank'),CASE r.bank WHEN 'cbebirr' THEN 'CBE Birr' WHEN 'telebirr' THEN 'Telebirr' ELSE 'Bank' END,CASE WHEN d.review_state='REJECTED' THEN 'rejected' WHEN d.status='verified' THEN 'completed' ELSE d.status END,NULL,NULL
 FROM sw_rebuild.deposits d JOIN sw_rebuild.users u ON u.id=d.user_id LEFT JOIN sw_bt.deposit_reviews r ON r.deposit_id=d.id LEFT JOIN sw_rebuild.transfers t ON t.id='deposit:'||d.id::text LEFT JOIN sw_rebuild.users a ON a.id=coalesce(r.reviewed_by,t.actor)`:
 `SELECT w.id,t.id transaction_id,w.id request_id,w.amount::text,w.created_at,t.created_at processed_at,coalesce(t.notes,to_jsonb(w)->>'reason') notes,u.id user_id,u.public_id::text player_external_id,u.username player_username,a.username agent_username,o.username operated_by,w.method,CASE w.method WHEN 'agent' THEN 'EPOS' ELSE w.method END payment_method,w.status,coalesce(p.value->>'address',a.address) address,p.value->>'city' city
 FROM sw_rebuild.withdrawals w JOIN sw_rebuild.users u ON u.id=w.user_id LEFT JOIN sw_rebuild.transfers t ON t.id='agent-payout:'||w.id::text LEFT JOIN sw_rebuild.users a ON a.id=w.agent_id LEFT JOIN sw_rebuild.users o ON o.id=w.paid_by LEFT JOIN sw_rebuild.agent_payment_settings p ON p.user_id=a.id`;
 const args=[asOf],checks=['created_at<=$1'],bind=x=>{args.push(x);return'$'+args.length;};
 if(p.get('pending')==='true')checks.push("status='pending'");
 if(q)checks.push("position(lower("+bind(q)+") in lower(concat_ws(' ',id,transaction_id,request_id,player_external_id,player_username,agent_username,operated_by)))>0");
 for(const field of['request_id','transaction_id','player_external_id'])if(filters[field])checks.push(field+'='+bind(filters[field]));
 if(filters.method)checks.push('payment_method='+bind(filters.method));
 if(filters.status==='Auto-Credited')checks.push("transaction_id LIKE 'self-deposit:%' AND method='telebirr'");
 else if(filters.status){const states={Approved:['completed','paid','approved','verified'],Pending:['pending'],Rejected:['rejected'],Cancelled:['cancelled'],Failed:['failed']};checks.push('status=ANY('+bind(states[filters.status]||[filters.status.toLowerCase()])+'::text[])');}
 for(const key of['created','transaction'])for(const side of['from','to']){const raw=filters[key+'_'+side]||(key==='created'?filters[side]:'');if(raw){const dateUrl=new URL('https://report/?'+new URLSearchParams({[side]:raw}));const dt=reportParameters(dateUrl,now)[side];checks.push((key==='created'?'created_at':'coalesce(processed_at,created_at)')+(side==='from'?'>=':'<=')+bind(dt)+'::timestamptz');}}
 const cte=`WITH payments AS(${source}),records AS(SELECT * FROM payments WHERE ${checks.join(' AND ')})`;
 const ordering=order({'Transaction ID':'transaction_id','Request ID':'request_id','Payment Method':'payment_method','Payment Location':'address','Transaction Date':'coalesce(processed_at,created_at)','Player External ID':'player_external_id','Player Username':'player_username','Currency':'currency','Amount':'amount::bigint','Transaction State':'status','Agent Username':'agent_username','Operated By':'operated_by','Creation Date':'created_at','Processing Time':'processed_at-created_at','Notes':'notes','P2P Method Name':'method'},'created_at DESC,id DESC');
 const totals=(await c.query(cte+` SELECT count(*)::text records,count(*) FILTER(WHERE status IN('completed','paid','approved','verified'))::text completed_count,coalesce(sum(amount::bigint) FILTER(WHERE status IN('completed','paid','approved','verified')),0)::text completed_amount FROM records`,args)).rows[0];
 const rows=(await c.query(cte+` SELECT *,'ETB'::text currency,CASE WHEN transaction_id LIKE 'self-deposit:%' AND method='telebirr' THEN 'Auto-Credited' END display_status FROM records ORDER BY ${ordering} LIMIT ${bind(size)} OFFSET ${bind(offset)}`,args)).rows;
 return{rows,totals,total:totals.records,page,size,as_of:asOf,currency:'ETB'};
}
