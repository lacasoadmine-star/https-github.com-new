import{gunzipSync,gzipSync}from'node:zlib';
import{createHash}from'node:crypto';
function swStaffPlayerPayment(actor,target,permission){
 return ['owner','agent','cashier'].includes(actor?.role)&&actor.status==='active'
  &&target?.role==='player'&&target.status==='active'
  &&['deposits','withdrawals','deposit_players','withdraw_players'].includes(permission);
}
export async function swStaffPaymentLookup(db,actor,input){
 if(!['owner','agent','cashier'].includes(actor?.role)||actor.status!=='active')
  throw Object.assign(Error('Agent access required'),{status:403});
 const q=String(input||'').trim();
 if(!q||q.length>100)throw Object.assign(Error('Enter a Superwin Player ID, username, email or phone number'),{status:422});
 const digits=q.replace(/[^0-9]/g,'');
 const phone=/^[+() .0-9-]{7,22}$/.test(q)?(digits.length===10&&digits.startsWith('0')?'251'+digits.slice(1):digits.length===9&&digits.startsWith('9')?'251'+digits:digits):'';
 const result=await db.query("SELECT id,public_id::text,username,name,role,status FROM users WHERE role='player' AND (public_id::text=$1 OR lower(username)=lower($1) OR id=$1 OR lower(email)=lower($1) OR ($2<>'' AND CASE WHEN length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))=10 AND left(regexp_replace(phone,'[^0-9]','','g'),1)='0' THEN '251'||substr(regexp_replace(phone,'[^0-9]','','g'),2) WHEN length(regexp_replace(coalesce(phone,''),'[^0-9]','','g'))=9 AND left(regexp_replace(phone,'[^0-9]','','g'),1)='9' THEN '251'||regexp_replace(phone,'[^0-9]','','g') ELSE regexp_replace(coalesce(phone,''),'[^0-9]','','g') END=$2)) LIMIT 2",[q,phone]);
 if(result.rows.length!==1)throw Object.assign(Error('Superwin player not found or more than one account matches. Check the selected identifier.'),{status:404});
 const player=result.rows[0];
 if(player.status!=='active')throw Object.assign(Error('Player account is not active'),{status:403});
 const tickets=await db.query("SELECT agent_id FROM (SELECT COALESCE(w.agent_id,u.parent_id) agent_id,w.created_at FROM withdrawals w JOIN users u ON u.id=w.user_id WHERE w.user_id=$1 AND w.method='agent') recent WHERE agent_id IS NOT NULL GROUP BY agent_id ORDER BY max(created_at) DESC",[player.id]);
 return {...player,currency:'ETB',withdrawal_agent_ids:tickets.rows.map(row=>String(row.agent_id))};
}
async function swStaffPaymentHistory(db,actor){
 if(!['owner','agent','cashier'].includes(actor?.role)||actor.status!=='active')throw Object.assign(Error('Agent access required'),{status:403});
 const deposits=await db.query("SELECT t.id,t.amount::text,t.created_at,t.notes,r.public_id::text player_external_id,r.username player_username FROM transfers t JOIN users r ON r.id=t.recipient WHERE t.actor=$1 AND t.sender=$1 AND t.kind='agent_transfer' AND r.role='player' ORDER BY t.created_at DESC,t.id DESC LIMIT 500",[actor.id]);
 const withdrawals=await db.query("SELECT w.id,w.user_id,w.amount::text,w.status,w.created_at,t.id transaction_id,t.created_at processed_at,t.notes,r.public_id::text player_external_id,r.username player_username,operator.username operated_by,issuer.username agent_username FROM withdrawals w JOIN users r ON r.id=w.user_id LEFT JOIN transfers t ON t.id='agent-payout:'||w.id::text LEFT JOIN users operator ON operator.id=w.paid_by LEFT JOIN users issuer ON issuer.id=w.agent_id WHERE w.method='agent' AND (w.agent_id=$1 OR w.paid_by=$1 OR w.agent_id IS NULL AND r.parent_id=$1) ORDER BY w.created_at DESC,w.id DESC LIMIT 500",[actor.id]);
 return {currency:'ETB',deposits:deposits.rows.map(row=>({...row,transaction_id:row.id,request_id:row.id.startsWith(actor.id+':')?row.id.slice(actor.id.length+1):null,method:'agent',payment_method:'EPOS',status:'completed',agent_username:actor.username,operated_by:actor.username,currency:'ETB'})),withdrawals:withdrawals.rows.map(row=>({...row,request_id:row.id,transaction_id:row.transaction_id||'—',method:'agent',payment_method:'EPOS',currency:'ETB'}))};
}
const lookupAnchor="if(a===\"shops\")return u(await oe(t,l,o?c:void 0,n.searchParams.get(\"id\")));",scopedLookup="SELECT id,amount,status,created_at,paid_by FROM withdrawals WHERE user_id=$1 AND method='agent' AND cash_code=$2 AND (agent_id=$3 OR agent_id IS NULL AND $3=$4) ORDER BY created_at DESC LIMIT 1\",[i.id,String(r.code),e.id,i.parent_id]",sharedLookup="SELECT id,amount,status,created_at,paid_by FROM withdrawals WHERE user_id=$1 AND method='agent' AND cash_code=$2 ORDER BY created_at DESC LIMIT 1\",[i.id,String(r.code)]",scopedSettle="await In(i,a,o),(String(o.public_id)!==String(r.player_id)||String(s.agent_id||o.parent_id)!==String(a.id))&&B(\"Withdrawal not found\",404)",sharedSettle="await In(i,a,o),String(o.public_id)!==String(r.player_id)&&B(\"Withdrawal not found\",404)";
const sha=value=>createHash('sha256').update(value).digest('hex');
export function prepareAgentPaymentAccessSource(source){
 if(typeof source!=='string'||source.includes('function swStaffPlayerPayment('))throw Error('AGENT_PAYMENT_SOURCE_DRIFT');
 const match=source.match(/async function j\(([A-Za-z_$][\w$]*),([A-Za-z_$][\w$]*),([A-Za-z_$][\w$]*),([A-Za-z_$][\w$]*)\)\{/g);
 if(match?.length!==1||!source.includes('await j(db,agent,player,\'withdrawals\')'))throw Error('AGENT_PAYMENT_PERMISSION_ANCHOR_DRIFT');
 const args=match[0].slice(match[0].indexOf('(')+1,-2).split(',');
 const guard='if(swStaffPlayerPayment('+args.slice(1).join(',')+'))return true;';
 const lookup='if(a==="agent-payment-history"){if(o)_("Method not allowed",405);return u(await swStaffPaymentHistory(t,l))}if(a==="lookup"&&n.searchParams.get("purpose")==="payment"){if(o)_("Method not allowed",405);return u(await swStaffPaymentLookup(t,l,n.searchParams.get("q")))}';
 const helpers=swStaffPlayerPayment.toString()+'\n'+swStaffPaymentLookup.toString()+'\n'+swStaffPaymentHistory.toString()+'\n';
 const changes=[[match[0],helpers+match[0]+guard],[lookupAnchor,lookup+lookupAnchor],[scopedLookup,sharedLookup],[scopedSettle,sharedSettle]];
 let next=source;
 for(const [before,after] of changes){if(next.split(before).length!==2)throw Error('AGENT_PAYMENT_ANCHOR_DRIFT');next=next.replace(before,()=>after);}
 let restored=next;for(const [before,after] of [...changes].reverse())restored=restored.replace(after,()=>before);
 if(restored!==source)throw Error('AGENT_PAYMENT_UNRELATED_CHANGE');
 return {source:next,beforeSha256:sha(source),sha256:sha(next),changes:changes.length};
}
// Railway uses this reviewed module as an inline --import. File imports expose
// the read-only lookup for isolated SQL tests without running the installer.
if(import.meta.url.startsWith('data:')){
const original=gunzipSync(Buffer.from([1,2,3,4].map(n=>process.env['SW_SERVER_'+n]||'').join(''),'base64')).toString('utf8');
if(sha(original)!=='ff7d815a5bd8d6b061275491e5c3ca3c5f034695122cb6e285d3d5eecfc80e6c')throw Error('AGENT_PAYMENT_BASELINE_DRIFT');
const result=prepareAgentPaymentAccessSource(original);const packed=gzipSync(Buffer.from(result.source)).toString('base64'),width=Math.ceil(packed.length/4);for(let n=1;n<=4;n++)process.env['SW_SERVER_'+n]=packed.slice((n-1)*width,n*width);
console.info(JSON.stringify({event:'superwin_agent_payment_access',verified:true,beforeSha256:result.beforeSha256,sha256:result.sha256,changes:result.changes,paymentHistory:true}));

}
