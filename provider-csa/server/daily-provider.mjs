const HOST='https://api.casinosoftwareaggregator.com';
const utf8=new TextEncoder();
export class ProviderError extends Error {
 constructor(code,status=502){super(code);this.code=code;this.status=status;}
}
export async function signRequest(secret,timestamp,method,path,body=''){
 const key=await crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,utf8.encode([timestamp,method,path,body].join('\n')));
 return Array.from(new Uint8Array(sig),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function providerRequest(env,method,path,payload,{fetcher=fetch,now=Date.now()}={}){
 if(!env.CSA_KEY_ID||!env.CSA_SECRET)throw new ProviderError('PROVIDER_NOT_CONFIGURED',503);
 if(!/^\/v1\/[a-z0-9_/?=&.%-]+$/i.test(path))throw new ProviderError('INVALID_PROVIDER_PATH',400);
 const body=payload===undefined?'':JSON.stringify(payload),timestamp=String(Math.floor(now/1000));
 const signature=await signRequest(env.CSA_SECRET,timestamp,method,path,body);
 let r;try{r=await fetcher(HOST+path,{method,redirect:'error',headers:{accept:'application/json','content-type':'application/json','user-agent':'Superwin-CSA-Integration/1','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature},body:body||undefined,signal:AbortSignal.timeout(15000)});}catch(e){const error=new ProviderError('PROVIDER_CONNECTION_UNAVAILABLE',502);error.diagnostic=String(e?.message||'Network request failed').slice(0,200);throw error;}
 let data;try{data=await r.json();}catch{throw new ProviderError(r.status===403?'PROVIDER_ACCESS_REFUSED':'PROVIDER_INVALID_RESPONSE',502);}
 if(!r.ok)throw new ProviderError(typeof data.error==='string'&&/^[A-Z0-9_]+$/.test(data.error)?data.error:'PROVIDER_UNAVAILABLE',r.status);
 return data;
}

// The same account-authenticated GET as provider-csa/analysis/provider-round-export.mjs.
// A pending or missing result cannot be classified as a loss.
export async function officialDay(env,player,day,fetcher=fetch){
 if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(player)||!/^\d{4}-\d\d-\d\d$/.test(day))throw Error('INVALID_REFERENCE');
 const start=Date.parse(day+'T00:00:00+03:00'),end=start+86400000;
 if(!Number.isFinite(start)||end>Date.now())throw Error('UNFINISHED_DAY');
 const date=n=>new Date(n).toISOString().slice(0,19).replace('T',' ');
 const rows=[];let total=null;
 for(let page=0;page<20;page++){
  const params={currency:'ETB',from:date(start),to:date(end-1000),limit:500,offset:rows.length};
  const path='/v1/players/'+encodeURIComponent(player)+'/rounds?'+Object.entries(params).map(([k,v])=>k+'='+encodeURIComponent(v)).join('&');
  const result=await providerRequest(env,'GET',path,undefined,{fetcher});
  if(result?.player_id!==player||!Array.isArray(result.rounds)||result.rounds.length>500||
   !Number.isSafeInteger(result.total)||result.total<0||(total!==null&&total!==result.total))throw Error('HISTORY_INCONSISTENT');
  total=result.total;
  rows.push(...result.rounds);
  if(rows.length===total)return rows;
  if(rows.length>total||!result.rounds.length)break;
 }
 throw Error('HISTORY_INCOMPLETE');
}

export async function checkProviderDay(pool,env){
 const emit=(event,fields)=>console.info(JSON.stringify({event,...fields}));
 try{
  const {rows:[meta]}=await pool.query(`SELECT count(DISTINCT t.sender)::int sources,
    bool_and(o.role='owner' AND o.public_id::text='100002' AND o.username='lacaso') owner_source,
    bool_and(t.sender=t.actor) sender_actor,bool_and(t.sender ~* 'cashback') named_cashback,
    bool_and(e.delta=-t.amount) debit, bool_and(earned.delta=t.amount) earned,
    count(earned.id)::int earned_count,count(f.transfer_id)::int funded, count(*)::int checked
   FROM sw_support.cashback_awards a JOIN sw_rebuild.transfers t ON a.transfer_id=t.id
   LEFT JOIN sw_rebuild.users o ON t.sender=o.id
   LEFT JOIN sw_support.cashback_entries e ON e.transfer_id=t.id AND e.kind='PAID'
   LEFT JOIN sw_support.cashback_entries earned ON earned.user_id=a.user_id AND earned.account_id=a.account_id AND earned.day=a.day AND earned.kind='EARNED'
   LEFT JOIN sw_rebuild.transfer_funding f ON f.transfer_id=t.id
   WHERE a.account_id=$1 AND a.status='PAID'`,[env.CSA_KEY_ID]);
  emit('sw_cashback_source',meta);
  const {rows:[job]}=await pool.query(historySampleSQL,[env.CSA_KEY_ID]);
  if(!job)return emit('sw_cashback_history',{sample:false});
  const rows=await officialDay(env,job.player_id,job.day);
  const columns=['bet','win','legs','rolled_back','ended_at','game_id','round_id','currency','status','state','settled_at','payout_status','payout_settled','disputed','dispute_status','confirmed','voided','bet_minor','win_minor'];
  emit('sw_cashback_history',{sample:true,rows:rows.length,
    settled:rows.filter(r=>['SETTLED','COMPLETED'].includes(String(r.status||r.state||'').toUpperCase())
     &&(r.payout_settled===true||['SETTLED','COMPLETED'].includes(String(r.payout_status||'').toUpperCase()))
     &&(r.disputed===false||r.dispute_status==='NONE')).length,
    voided:rows.filter(r=>r.rolled_back===true).length,positive:rows.filter(r=>r.win>0&&!r.rolled_back).length,fields:columns.filter(k=>k in (rows[0]||{})).map(k=>[k,typeof rows[0][k]])});
 }catch(e){emit('sw_cashback_check_deferred',{status:e.status??null,reason:/^[A-Z0-9_]{4,54}$/.test(e.code||e.message)?e.code||e.message:'CHECK'})}
}

// This is a read-only health sample, not a settlement. Bound the historical
// scan to one completed Ethiopia day and stop at the first qualifying debit.
export const historySampleSQL=`WITH target AS MATERIALIZED (
 SELECT max(day) AS day FROM sw_support.round_jobs WHERE account_id=$1
 AND status='RUNNING' AND day<(now() AT TIME ZONE 'Africa/Addis_Ababa')::date
), jobs AS MATERIALIZED (
 SELECT DISTINCT j.user_id,p.player_id FROM target d
 JOIN sw_support.round_jobs j ON j.day=d.day AND j.account_id=$1 AND j.status='RUNNING'
 JOIN sw_csa.players p ON p.user_id=j.user_id AND p.account_id=j.account_id
 WHERE p.enabled AND p.currency='ETB'
)
SELECT d.day::text AS day,t.player_id FROM target d
JOIN LATERAL (
 SELECT a.player_id FROM sw_csa.transactions a
 WHERE a.account_id=$1 AND a.currency='ETB'
 AND a.created_at>=d.day::timestamp AT TIME ZONE 'Africa/Addis_Ababa'
 AND a.created_at<(d.day+1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa'
 AND a.movement_type='debit' AND a.result_status='OK' AND NOT a.rollback
 AND (a.user_id,a.player_id) IN (SELECT user_id,player_id FROM jobs)
 ORDER BY a.created_at DESC LIMIT 1
) t ON TRUE`;
