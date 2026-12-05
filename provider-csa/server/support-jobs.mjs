// A scheduled Worker leases support text. Telegram IDs stay inside the native API.
export function swCleanSupportText(text){
 return String(text).slice(0,800).replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email]').replace(/(?:https?:\/\/|www\.)\S+/gi,'[link]').replace(/\b(?:sk_|sk-|chk_|Bearer\s+)[a-z0-9_-]+/gi,'[private]').replace(/(?:\+?\d[\s().-]*){5,}/g,'[number]').replace(/\b(?:password|passcode|otp|pin)\s*(?:is|=|:)?\s*\S+/gi,'[private]');
}
export async function swAnswerQueue(request,db,env){
 const deny=(status)=>Response.json({status:'UNAVAILABLE'},{status,headers:{'cache-control':'no-store'}});
 if(request.method!=='POST'||!env.NEXTWIN_SUPPORT_AI_SECRET)return deny(403);
 const t=request.headers.get('x-nextwin-time')||'',sig=request.headers.get('x-nextwin-signature')||'';
 if(!/^\d{10}$/.test(t)||Math.abs(Date.now()/1000-Number(t))>45||!/^[a-f0-9]{64}$/.test(sig))return deny(403);
 const raw=await request.text();if(raw.length>4096)return deny(413);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.NEXTWIN_SUPPORT_AI_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(sig.match(/../g).map(h=>parseInt(h,16))),new TextEncoder().encode(t+'\n/api/support/jobs\n'+raw)))return deny(403);
 let b;try{b=JSON.parse(raw);}catch{return deny(400);}
 if(!b||typeof b.lease!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.lease))return deny(400);
 // A signed release check reads only the fixed synthetic job, which has no recipient.
 if(b.operation==='canary'){
  const row=(await db.query("SELECT status, CASE WHEN status='RUNNING' AND answer LIKE 'MODEL_ERROR:%' THEN answer ELSE NULL END AS reason FROM sw_support.ai_jobs WHERE id='release-check-v1' AND chat_id IS NULL")).rows[0];
  return Response.json({status:row?.status||'MISSING',reason:row?.reason||null},{headers:{'cache-control':'no-store'}});
 }
 if(b.operation==='canary-error' && /^MODEL_ERROR:[a-zA-Z0-9 _./:-]{1,150}$/.test(b.reason||'')){
  await db.query("UPDATE sw_support.ai_jobs SET answer=$2 WHERE id='release-check-v1' AND chat_id IS NULL AND lease=$1 AND status='RUNNING'",[b.lease,b.reason]);
  return Response.json({ok:true});
 }
 if(b.operation==='claim'){
 const row=await db.transaction(async c=>{
 await c.query("DELETE FROM sw_support.ai_jobs WHERE created_at<now()-interval '1 day' AND chat_id IS NOT NULL");
 await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['support:'+b.lease]);
 const old=(await c.query('SELECT id,question,language,status FROM sw_support.ai_jobs WHERE lease=$1',[b.lease])).rows[0];if(old)return old.status==='RUNNING'?{id:old.id,question:old.question,language:old.language}:null;
 return(await c.query("UPDATE sw_support.ai_jobs j SET status='RUNNING',lease=$1,updated_at=now() FROM(SELECT id FROM sw_support.ai_jobs WHERE (status='QUEUED' OR status='RUNNING' AND updated_at<now()-interval '90 seconds') AND (chat_id IS NULL OR created_at>now()-interval '30 minutes') ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) q WHERE j.id=q.id RETURNING j.id,j.question,j.language",[b.lease])).rows[0]||null;
 });return Response.json({job:row},{headers:{'cache-control':'no-store'}});
 }
 if(b.operation!=='finish'||typeof b.id!=='string'||typeof b.answer!=='string'||!b.answer.trim()||b.answer.length>1400)return deny(400);
 const r=await db.query("UPDATE sw_support.ai_jobs SET answer=$3,status=CASE WHEN chat_id IS NULL THEN 'DONE' ELSE 'READY' END,updated_at=now() WHERE id=$1 AND lease=$2 AND status='RUNNING' RETURNING id",[b.id,b.lease,b.answer]);if(b.id==='release-check-v1'&&r.rowCount===1)console.log(JSON.stringify({event:'support_model_live_check',answered:true}));return Response.json({saved:r.rowCount===1},{headers:{'cache-control':'no-store'}});
}
export async function swDeliverSupportAnswer(db,env){
 if(env.SW_CONNECT_TELEGRAM!=='true')return;
 const config=await Vr(db);if(!config?.token||config.username?.toLowerCase()!=='nextwinbet_both_24_7_bot')return;
 const job=(await db.query("UPDATE sw_support.ai_jobs j SET status='SENDING',updated_at=now() FROM (SELECT id FROM sw_support.ai_jobs WHERE status='READY' AND chat_id IS NOT NULL ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) q WHERE j.id=q.id RETURNING j.id,j.chat_id,j.answer,j.language")).rows[0];if(!job)return;
 let status='UNKNOWN';try{const r=await fetch('https://api.telegram.org/bot'+Qe(config.token,env)+'/sendMessage',{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:job.chat_id,text:job.answer,reply_markup:supportKeyboard(job.language),link_preview_options:{is_disabled:true}})});if(r.ok&&(await r.json()).ok)status='DONE';else if(r.status>=400&&r.status<500)status='FAILED';}catch{}
 await db.query('UPDATE sw_support.ai_jobs SET status=$2,updated_at=now() WHERE id=$1',[job.id,status]);
}
