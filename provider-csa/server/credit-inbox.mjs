import {settlementWakeups} from './settlement-wakeup.mjs';
import {createCallbackQueue} from './callback-queue.mjs';
import {createHmac,randomUUID,randomBytes,hkdfSync,createCipheriv,createDecipheriv} from 'node:crypto';
import {CALLBACK_PATH,validateMessage,verifySignature,fingerprint,safeBalance,response} from './contract.mjs';
import {officialMovement,officialResponse} from './official-contract.mjs';
import {settlementContext} from './credit-context.mjs';
import {standaloneAward} from './callback-scope.mjs';

import {WALLET_WAIT_MS as hour} from './wallet-window.mjs';
const creditRoute='/api/wallet/callback/credit';
// This is a delivery queue, never a second balance or an authority to
// manufacture a receipt. Terminal proofs are read from immutable postings.
const ddl=`
 CREATE TABLE IF NOT EXISTS sw_csa.credit_jobs_v1(
  account_id text NOT NULL,transaction_id text NOT NULL, fingerprint text NOT NULL,
  user_id text NOT NULL,play_session_id uuid NOT NULL, accepted_ms bigint NOT NULL,
  state text NOT NULL DEFAULT 'PENDING' CHECK (state IN ('PENDING','VERIFIED','FAILED','UNVERIFIED')),
  envelope bytea, lease uuid, next_ms bigint NOT NULL, attempts integer NOT NULL DEFAULT 0,
  PRIMARY KEY(account_id,transaction_id),
  CHECK((state='PENDING')=(envelope IS NOT NULL))
 );
 CREATE INDEX IF NOT EXISTS csa_credit_jobs_due_v1 ON sw_csa.credit_jobs_v1(account_id,next_ms)
  WHERE state='PENDING'`;

// First resolve the signed movement to the original round, including a zero-price spin. An explicit
// session can narrow the result, never authorize another grant. Standalone
// awards need the active grant of the same game. Paid rounds may finish late.
const grantSQL=`WITH owner AS MATERIALIZED (
 SELECT p.user_id FROM sw_csa.players p JOIN sw_rebuild.users u ON u.id=p.user_id
 WHERE p.account_id=$1 AND p.player_id=$2 AND p.currency='ETB' AND p.enabled
 AND u.role='player' AND u.status='active'
), paid AS MATERIALIZED (
 SELECT DISTINCT d.play_session_id AS id,d.user_id FROM sw_csa.transactions d
 JOIN owner o ON o.user_id=d.user_id JOIN sw_csa.play_sessions g
 ON (g.id,g.account_id,g.user_id,g.player_id,g.game_id,g.currency)=
    (d.play_session_id,d.account_id,d.user_id,d.player_id,d.game_id,d.currency)
 WHERE d.account_id=$1 AND d.player_id=$2 AND d.round_id=$3 AND d.game_id=$4
 AND d.currency='ETB' AND d.movement_type='debit' AND d.result_status='OK' AND NOT d.rollback AND d.amount_minor>=0
 AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions rev WHERE rev.account_id=d.account_id
  AND rev.player_id=d.player_id AND rev.round_id=d.round_id AND rev.currency=d.currency AND rev.rollback
  AND rev.result_status='OK' AND rev.original_transaction_id IS NULL AND (rev.game_id=d.game_id OR rev.game_id IS NULL))
 AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions rev WHERE rev.account_id=d.account_id
  AND rev.original_transaction_id=d.transaction_id AND rev.rollback AND rev.result_status='OK')
 LIMIT 2
), grants AS (
 SELECT * FROM paid UNION ALL
 SELECT g.id,g.user_id FROM owner o JOIN sw_csa.play_sessions g ON g.user_id=o.user_id
 WHERE $5 AND NOT EXISTS (SELECT 1 FROM paid) AND g.game_id=$4 AND g.account_id=$1
 -- A standalone label cannot revive an insufficient, unlinked or reversed stake.
 AND NOT EXISTS (SELECT FROM sw_csa.transactions d WHERE d.account_id=$1
  AND d.player_id=$2 AND d.currency='ETB' AND d.round_id=$3 AND d.game_id=$4
  AND (d.movement_type='debit' OR d.rollback))
 AND g.player_id=$2 AND g.currency='ETB' AND g.state='active' AND g.expires>$6
)
SELECT id AS play_session_id,user_id FROM grants LIMIT 2`;

// Verify the original receipt, grant, exact transfer, debit and credit ledger
// legs in a single committed snapshot. Never trust HTTP 200 or a queue flag.
const proofSQL=`SELECT r.fingerprint,r.play_session_id,r.balance_after,w.balance AS current_balance,
 (r.player_id=$3 AND r.currency='ETB' AND r.game_id=$4 AND r.round_id=$5
  AND r.amount_minor=$6 AND r.movement_type='credit' AND r.result_status='OK' AND NOT r.rollback
  AND r.balance_before+r.amount_minor=r.balance_after AND p.enabled AND u.role='player' AND u.status='active'
  AND g.id IS NOT NULL AND t.kind='win' AND t.sender='house' AND t.recipient=r.user_id
  AND t.amount=r.amount_minor AND l.delta=t.amount AND h.delta=-t.amount
  AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions rev WHERE rev.account_id=r.account_id
   AND rev.original_transaction_id=r.transaction_id AND rev.rollback AND rev.result_status='OK')
  AND NOT EXISTS (SELECT 1 FROM sw_csa.transactions rev WHERE rev.account_id=r.account_id
    AND rev.player_id=r.player_id AND rev.round_id=r.round_id AND rev.rollback AND rev.result_status='OK'
    AND rev.movement_type='debit' AND rev.original_transaction_id IS NULL
    AND (rev.game_id=r.game_id OR rev.game_id IS NULL))) AS verified
 FROM sw_csa.transactions r
 LEFT JOIN sw_csa.players p ON (p.account_id,p.user_id,p.player_id,p.currency)=(r.account_id,r.user_id,r.player_id,r.currency)
 LEFT JOIN sw_rebuild.users u ON u.id=r.user_id
 LEFT JOIN sw_rebuild.wallets w ON w.id=r.user_id
 LEFT JOIN sw_csa.play_sessions g ON (g.id,g.account_id,g.user_id,g.player_id,g.game_id,g.currency)=
    (r.play_session_id,r.account_id,r.user_id,r.player_id,r.game_id,r.currency)
 LEFT JOIN sw_rebuild.transfers t ON t.id=r.transfer_id
 LEFT JOIN sw_rebuild.ledger l ON l.transfer_id=t.id AND l.wallet_id=r.user_id
 LEFT JOIN sw_rebuild.ledger h ON h.transfer_id=t.id AND h.wallet_id='house'
 WHERE r.account_id=$1 AND r.transaction_id=$2`;

// Verify the committed transfer and close only this leased delivery in
// one statement. This writes queue metadata only. A missing proof cannot
// clear the durable envelope. Replays still read the immutable journal.
const completeSQL=`WITH receipt AS MATERIALIZED (
 ${proofSQL}
), closed AS (
 UPDATE sw_csa.credit_jobs_v1 j
 SET state='VERIFIED',envelope=NULL,lease=NULL
 FROM receipt r
 WHERE j.account_id=$1 AND j.transaction_id=$2 AND j.state='PENDING'
 AND j.lease=$7 AND j.play_session_id=$8 AND j.fingerprint=$9
 AND r.verified IS TRUE AND r.play_session_id=$8 AND r.fingerprint=$9
 AND r.balance_after BETWEEN 0 AND 9007199254740991
 RETURNING true AS finished
)
SELECT r.*,EXISTS(SELECT FROM closed) AS finished FROM receipt r`;
const enqueueSQL=`INSERT INTO sw_csa.credit_jobs_v1
     (account_id,transaction_id,fingerprint,user_id,play_session_id,accepted_ms,envelope,lease,next_ms)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING RETURNING *`;

// Reuse the exact existing proof and grant predicates. A new positive credit
// needs one round trip for both reads. A replay is governed by its receipt,
// even when the original game has ended. No balance is cached.
// Input order is the six grant parameters, then transaction ID and amount.
const postedParams=[null,'$1','$7','$2','$4','$3','$8'];
const admissionSQL=`WITH receipt AS MATERIALIZED (
 ${proofSQL.replace(/\$(\d+)/g,(_,index)=>postedParams[index])}
)
SELECT true AS recorded,fingerprint,play_session_id,balance_after,current_balance,verified,NULL::text AS user_id
FROM receipt
UNION ALL
SELECT false,NULL,g.play_session_id,NULL,NULL,NULL,g.user_id
FROM (${grantSQL}) g WHERE NOT EXISTS(SELECT 1 FROM receipt)`;

function normalized(payload,strict,poll){
 const m=strict?officialMovement(payload,'credit').message:
   validateMessage(poll?{...payload,type:'credit'}:payload);
 if(poll&&payload.type!=='settlement_status'||m.type!=='credit'||m.rollback||!m.game_id||!m.round_id||m.amount<=0)throw Error('SCOPE');
 if(payload.play_session_id!=null&&payload.session_id!=null&&payload.play_session_id!==payload.session_id)throw Error('GRANT');
 const id=payload.play_session_id??payload.session_id;
 if(id!=null&&(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)))throw Error('GRANT');
 return {...m,claim:id?.toLowerCase()||null};
}

function wire(outcome,m,strict,poll){
 const {status}=outcome;
 if(status==='VERIFIED'){
  const result={status:'OK',balance:outcome.balance};
  return response(poll?{status,result}:strict?officialResponse(result,m.round_id,'credit',m.amount):result);
 }
 if(status==='FAILED')return poll?response({status}):strict?response({status:'ERROR',error:'CREDIT_SCOPE_CONFLICT'},409):response({status:'ERROR'});
 const result=response({status},status==='PENDING'?202:poll?404:202);
 result.headers.set('retry-after','2');
 return result;
}

export async function createCreditInbox({pool,application,env=process.env,now=Date.now,automatic=true,inspect,
 log=e=>console.info(JSON.stringify(e))}){
 const account=env.CSA_KEY_ID,secret=env.CSA_SECRET;
 if(!account||!secret)throw Error('CREDIT_ACCOUNT_REQUIRED');
 // Fail the new replica before activation if the private format has drifted.
 const recent=await pool.query(`SELECT player_id,currency,transaction_id,amount_minor,reason,round_id,game_id,fingerprint
   FROM sw_csa.transactions WHERE account_id=$1 AND movement_type='credit' AND NOT rollback
    AND result_status='OK' AND amount_minor>0 ORDER BY created_at DESC LIMIT 64`,[account]);
 const incompatible=recent.rows.filter(r=>fingerprint({...r,type:'credit',amount:Number(r.amount_minor)})!==r.fingerprint).length;
 log({event:'credit_inbox_format',checked:recent.rowCount,incompatible});
 if(incompatible)throw Error('UNEXPECTED_RECEIPT_FORMAT');
 await pool.query(ddl);
 // Keep backlog outside pg-pool's connection creation timeout. Release a
 // slot at the end of each statement, including while a payout is running.
 const reads=createCallbackQueue({concurrency:Math.min(pool.options?.max||4,8)});
 // Only fixed, parameterized statements get a per-connection plan. Do
 // not re-plan both ledger joins and the original grant query for every poll.
 const storage={query:(text,values)=>reads.run(randomUUID(),()=>{
  const name=text===completeSQL?'sw_credit_complete_v1':text===enqueueSQL?'sw_credit_enqueue_v1':text===proofSQL?'sw_credit_proof_v1':text===grantSQL?'sw_credit_grant_v1':text===admissionSQL?'sw_credit_admission_v1':null;
  return name?pool.query({name,text,values}):pool.query(text,values);
 })};
 const key=hkdfSync('sha256',Buffer.from(secret),Buffer.from(account),'sw/credit-inbox/v1',32);
 const tag=(m,g,at)=>Buffer.from(JSON.stringify([account,m.transaction_id,fingerprint(m),g.play_session_id,g.user_id,at]));
 const pending={status:'PENDING'},failed={status:'FAILED'},unknown={status:'UNVERIFIED'};
 const resident=new Map(),debits=new Map(),watching=new Map(),settled=settlementWakeups();
 const incoming=settlementWakeups();
 const roundKey=m=>JSON.stringify([m.player_id,m.currency,m.game_id,m.round_id]);
 // A signed win can overlap a stake waiting for the player's wallet lock.
 // This is only a scheduling hint. The committed debit and its grant are
 // still required, even if the HTTP reply was successful or was lost.
 function trackDebit(m,work){
  if(!m.game_id||!m.round_id||m.rollback||m.amount<0)return;
  const key=roundKey(m);
  let jobs=debits.get(key);
  if(!jobs){jobs=new Set();debits.set(key,jobs);}
  jobs.add(work);
  const clear=()=>{
   jobs.delete(work);
   if(!jobs.size)debits.delete(key);
   incoming.notify(key);
  };
  work.then(clear,clear);
 }
 let totals={};
 function observe(k){totals[k]=(totals[k]||0)+1;}
 // Count repeat refusals without recording customer identifiers. Hints only
 // affect diagnostics. Every delivery still checks its actual grant/receipt.
 const recentRefusals=new Map();
 function refused(m,first){
  const seen=recentRefusals.get(m.transaction_id);
  observe(m.reason==='win'?'unlinked_win':m.reason==='free_spin'?'unlinked_free_spin':
   standaloneAward(m.reason)?'unlinked_award':m.reason?'unlinked_other':'unlinked_unspecified');
  if(seen!==undefined&&now()-seen<hour)observe('unbound_repeat');
  else {
   observe('unbound_first_seen');
   if(inspect)void Promise.resolve().then(()=>inspect(m)).catch(()=>observe('review_deferred'));
  }
  if(recentRefusals.size>=4096)recentRefusals.delete(recentRefusals.keys().next().value);
  recentRefusals.set(m.transaction_id,now());
  if(first?.rowCount>1)observe('unbound_initial_ambiguous');
  else if(first?.rowCount===1&&m.claim&&first.rows[0].play_session_id!==m.claim)observe('unbound_initial_session');
  else if(standaloneAward(m.reason))observe('unbound_award');
  else observe('unbound_round');
 }
 function warn(e){observe('db_'+(/^[A-Z0-9]{5}$/.test(e?.code)?e.code:'other'));}
 function seal(raw,headers,m,g,at,strict){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(tag(m,g,at));
  const value=JSON.stringify([raw.toString('base64'),headers.get('x-csa-timestamp'),headers.get('x-csa-signature'),strict]);
  return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]);
 }
 function open(job){
  const data=job.envelope,at=Number(job.accepted_ms);
  const cipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
  cipher.setAAD(Buffer.from(JSON.stringify([account,job.transaction_id,job.fingerprint,job.play_session_id,job.user_id,at])));
  cipher.setAuthTag(data.subarray(-16));
  const [body,ts,sig,strict]=JSON.parse(Buffer.concat([cipher.update(data.subarray(12,-16)),cipher.final()]).toString('utf8'));
  const raw=Buffer.from(body,'base64');
  const headers=new Headers({'content-type':'application/json','x-csa-key-id':account,'x-csa-timestamp':ts,'x-csa-signature':sig});
  // Pin the original inbound proof to the authenticated time it was accepted.
  if(!verifySignature(headers,raw,{keyId:account,secret,now:()=>at}))throw Error('PROOF');
  const m=normalized(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)),strict,false);
  if(fingerprint(m)!==job.fingerprint||m.transaction_id!==job.transaction_id||m.claim&&m.claim!==job.play_session_id)throw Error('MISMATCH');
  return {m,headers,raw,strict};
 }
 async function binding(m){
  const r=await storage.query(grantSQL,[account,m.player_id,m.round_id,m.game_id,standaloneAward(m.reason),now()]);
  return r.rowCount===1&&(!m.claim||r.rows[0].play_session_id===m.claim)?r.rows[0]:null;
 }
 async function proof(m,required=m.claim){
  const r=(await storage.query(proofSQL,[account,m.transaction_id,m.player_id,m.game_id,m.round_id,m.amount])).rows[0];
  return readReceipt(r,m,required);
 }
 function readReceipt(r,m,required){
  if(!r)return null;
  if(r.fingerprint!==fingerprint(m)||required&&r.play_session_id!==required){observe('conflict_posted');return failed;}
  if(r.verified!==true)return unknown;
  // The receipt always proves the original award. The CSA wallet callback
  // requires the current committed balance on a subsequent redelivery.
  return {status:'VERIFIED',balance:safeBalance(r.balance_after),current:safeBalance(r.current_balance)};
 }
 async function finish(job,result){
  const age=now()-Number(job.accepted_ms);
  if(result===pending&&age>=hour)result=unknown;
  const delay=Math.min(30000,400*2**Math.min(7,job.attempts))+Math.floor(Math.random()*400);
  try{
   await storage.query(`UPDATE sw_csa.credit_jobs_v1 SET state=$4,
     next_ms=least(accepted_ms+3600000,$5::bigint),envelope=CASE WHEN $4='PENDING' THEN envelope END,lease=NULL
     WHERE account_id=$1 AND transaction_id=$2 AND lease=$3 AND state='PENDING'`,
    [account,job.transaction_id,job.lease,result.status,now()+delay]);
  }catch(err){warn(err);}
  observe('job_'+result.status);
  return result;
 }
 async function run(job,initial){
  let parsed;
  try{parsed=open(job);}catch{observe('invalid_envelope');return finish(job,unknown);}
  const {m,headers,raw,strict}=parsed;
  try{
   if(!initial){
    const committed=await proof(m,job.play_session_id);
    if(committed)return finish(job,committed);
    const g=await binding(m);
    if(!g||g.play_session_id!==job.play_session_id||g.user_id!==job.user_id)return finish(job,failed);
   }
   const elapsed=now()-Number(job.accepted_ms);
   if(elapsed<0||elapsed>=hour)return finish(job,unknown);
   // In-process dispatch only. The original signed body is authenticated
   // above. An aged proof is never accepted on the public HTTP interface.
   if(Math.abs(Date.now()/1000-Number(headers.get('x-csa-timestamp')))>50){
    const ts=String(Math.floor(Date.now()/1000));
    headers.set('x-csa-timestamp',ts);
    headers.set('x-csa-signature',createHmac('sha256',secret).update(ts+'.').update(raw).digest('hex'));
   }
   if(/^[!-~]{1,256}$/.test(m.transaction_id))headers.set('idempotency-key',m.transaction_id);
   const req=new Request('http://wallet.internal'+(strict?creditRoute:CALLBACK_PATH),{method:'POST',headers,body:raw});
   const scope={...m,user_id:job.user_id,play_session_id:job.play_session_id,expires:Number(job.accepted_ms)+hour};
   let reply;
   try{
    const r=await settlementContext.run(scope,()=>application.fetch(req));
    reply=await r.json();
   }catch{observe('lost_reply');}
   let receipt;
   try{
    const {rows}=await storage.query(completeSQL,[account,m.transaction_id,m.player_id,m.game_id,
     m.round_id,m.amount,job.lease,job.play_session_id,fingerprint(m)]);
    receipt=rows[0];
   }catch(error){
    // A disconnected acknowledgement or queue lock must never cause
    // another transfer. Recover with the original independent proof.
    warn(error);
    const posted=await proof(m,job.play_session_id);
    if(posted)return finish(job,posted);
   }
   const committed=readReceipt(receipt,m,job.play_session_id);
   if(receipt?.finished&&committed?.status==='VERIFIED'){
    observe('job_VERIFIED');observe('combined_proof');return committed;
   }
   if(committed)return finish(job,committed);
   if(reply?.status==='OK')observe('ok_without_proof');
   if(reply?.status==='INSUFFICIENT_FUNDS'||reply?.error&&['INVALID_AMOUNT','TRANSACTION_ID_CONFLICT','ROUND_SCOPE_MISMATCH','PLAYER_BLOCKED'].includes(reply.error))return finish(job,failed);
  }catch(error){warn(error);}
  return finish(job,pending);
 }
 function start(job,initial){
  const task=run(job,initial).catch(err=>{warn(err);return pending;});
  const ref={task,fp:job.fingerprint,grant:job.play_session_id};
  resident.set(job.transaction_id,ref);
  task.then(result=>{
   if(resident.get(job.transaction_id)===ref)resident.delete(job.transaction_id);
   if(result!==pending)settled.notify(job.transaction_id);
  });
  return task;
 }
 let draining=false,stopping=false;
 async function drain(){
  if(draining||stopping)return;
  draining=true;let more=false;
  try{
   const {rows}=await storage.query(`WITH due AS (
    SELECT transaction_id FROM sw_csa.credit_jobs_v1 WHERE account_id=$1 AND state='PENDING' AND next_ms<=$2
    ORDER BY next_ms LIMIT 8 FOR UPDATE SKIP LOCKED
   ) UPDATE sw_csa.credit_jobs_v1 j SET lease=gen_random_uuid(),attempts=attempts+1,next_ms=$2::bigint+18000
   FROM due WHERE j.account_id=$1 AND j.transaction_id=due.transaction_id RETURNING j.*`,[account,now()]);
   more=rows.length===8;
   await Promise.all(rows.map(row=>start(row,false)));
  }catch(err){warn(err);}finally{draining=false;if(more&&automatic&&!stopping)setTimeout(drain,20+Math.floor(Math.random()*40)).unref();}
 }
 async function waitForProof(task){
  // The HTTP wait can end while the durable worker continues. Replays must
  // use the same bound as a first delivery and cannot retain a DB checkout.
  let timer;
  try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve(pending),2300);})]);}
  finally{clearTimeout(timer);}
 }
 async function receive(request,m,raw,at,strict,poll){
  const fp=fingerprint(m),ref=resident.get(m.transaction_id);
  if(ref){
   if(fp!==ref.fp||m.claim&&ref.grant!==m.claim){observe('conflict_active');return failed;}
   return poll?await proof(m)||pending:waitForProof(ref.task);
  }
  const first=!poll&&!debits.has(roundKey(m))
   ?await storage.query(admissionSQL,[account,m.player_id,m.round_id,m.game_id,standaloneAward(m.reason),now(),m.transaction_id,m.amount])
   :null;
  if(first?.rows[0]?.recorded===true)return readReceipt(first.rows[0],m,m.claim);
  if(!first){
   const existing=await proof(m);
   if(existing)return existing;
  }
  if(!poll){
   // Wait outside the connection pool, before looking up this round.
   // Unrelated players, titles and rounds never share a wait.
   const stakes=debits.get(roundKey(m));
   if(stakes){
    observe('overlapping_debit');
    await Promise.allSettled(stakes);
   }
   // A debit arriving while the combined read was running takes precedence.
   // Never reuse a grant read before that debit finished.
   let g;
   if(stakes||!first)g=await binding(m);
   else if(first.rowCount===1&&first.rows[0].recorded===false&&
           (!m.claim||first.rows[0].play_session_id===m.claim))g=first.rows[0];
   // An in-flight debit on another replica is invisible to the local map.
   // Release the checkout between bounded reads. Never infer a grant.
   if(!g&&!stakes&&!standaloneAward(m.reason)){
    const started=performance.now(),until=started+100;
    await incoming.wait(roundKey(m),20);
    g=await binding(m);
    if(!g){
     await incoming.wait(roundKey(m),Math.max(0,until-performance.now()));
     g=await binding(m);
    }
    // A committed debit on another replica can become visible after 100 ms.
    // Do not hold a database checkout while waiting. The same exact signed
    // player, game and paid round, without a reversal, are still mandatory.
    if(!g&&first?.rowCount===0){
     await incoming.wait(roundKey(m),Math.max(0,started+450-performance.now()));
     g=await binding(m);
     // During bursts the signed credit can precede the matching stake.
     // A same-round debit completion wakes this request immediately. The
     // bounded rechecks also cover another replica. Do not extend a repeated
     // refusal, a conflicting claim, or a job on a stopping process.
     if(!g&&!recentRefusals.has(m.transaction_id)&&!m.claim){
      for(const cutoff of [950,1900]){
       if(stopping||performance.now()-started>=1900)break;
       const delay=started+cutoff-performance.now();
       if(delay>0)await incoming.wait(roundKey(m),delay);
       if(stopping)break;
       g=await binding(m);
       if(g){observe('grant_after_grace');break;}
      }
     }
    }
    if(g)observe('grant_visible_on_retry');
   }
   if(g){
    const queued=await storage.query(enqueueSQL,
     [account,m.transaction_id,fp,g.user_id,g.play_session_id,at,seal(raw,request.headers,m,g,at,strict),randomUUID(),at+18000]);
    if(!queued.rowCount){
     // A new, freshly signed original can resume an inconclusive hour.
     // A poll, stale envelope, changed grant or recorded payment cannot.
     const restarted=await storage.query(`UPDATE sw_csa.credit_jobs_v1 j SET accepted_ms=$6,
       envelope=$7,lease=$8,next_ms=$9,attempts=0,state='PENDING'
       WHERE account_id=$1 AND transaction_id=$2 AND fingerprint=$3 AND user_id=$4 AND play_session_id=$5
        AND state='UNVERIFIED' AND accepted_ms<=$6::bigint-3600000 AND NOT EXISTS (
         SELECT 1 FROM sw_csa.transactions t WHERE t.account_id=j.account_id AND t.transaction_id=j.transaction_id)
       RETURNING *`,[account,m.transaction_id,fp,g.user_id,g.play_session_id,at,seal(raw,request.headers,m,g,at,strict),randomUUID(),at+18000]);
     if(restarted.rowCount)return waitForProof(start(restarted.rows[0],true));
    }
    if(queued.rowCount){
     const result=start(queued.rows[0],true);
     // Return only after the inbox commit. The worker continues independently
     // of the client, with the next attempt already persisted if it crashes.
     return waitForProof(result);
    }
   }
  }
  const prior=(await storage.query('SELECT state,play_session_id,fingerprint FROM sw_csa.credit_jobs_v1 WHERE account_id=$1 AND transaction_id=$2',[account,m.transaction_id])).rows[0];
  if(!prior){if(!poll){observe('no_bound_grant');refused(m,first);}return poll?unknown:failed;}
  if(prior.fingerprint!==fp||m.claim&&prior.play_session_id!==m.claim){observe('conflict_queued');return failed;}
  return await proof(m,prior.play_session_id)||(prior.state==='PENDING'?pending:prior.state==='FAILED'?failed:unknown);
 }
 // An admitted job owns the deadline. A duplicate may observe the same job,
 // never extend its clock or create another transfer. Sleep without a client.
 async function observePending(m,at){
  const fp=fingerprint(m);
  const key=JSON.stringify([m.transaction_id,fp,m.claim]);
  if(watching.has(key))return watching.get(key);
  const work=(async()=>{
   let until=at+hour,delay=100;
   while(!stopping&&now()<until){
    // A local completion can wake the existing durable proof check early.
    // Keep the original bounded poll for workers on other replicas.
    await settled.wait(m.transaction_id,Math.min(delay,Math.max(0,until-now())));
    if(stopping)break;
    delay=Math.min(2000,delay*2);
    try{
     const {rows:[job]}=await storage.query(
      'SELECT state,play_session_id,fingerprint,accepted_ms FROM sw_csa.credit_jobs_v1 WHERE account_id=$1 AND transaction_id=$2',
      [account,m.transaction_id]);
     if(!job)return unknown;
     if(job.fingerprint!==fp||m.claim&&m.claim!==job.play_session_id)return failed;
     until=Math.min(until,Number(job.accepted_ms)+hour);
     if(job.state==='FAILED')return failed;
     if(job.state!=='PENDING'||now()>=until)return await proof(m,job.play_session_id)||unknown;
    }catch(err){warn(err);}
   }
   return stopping?pending:unknown;
  })().finally(()=>watching.delete(key));
  watching.set(key,work);
  return work;
 }
 async function accept(request,payload,raw,{poll,strict}){
  const at=now();
  let m;
  try{
   if(!verifySignature(request.headers,raw,{keyId:account,secret,now:()=>at}))throw Error('SIGNATURE');
   m=normalized(payload,strict,poll);
   if(request.headers.has('idempotency-key')&&request.headers.get('idempotency-key')!==m.transaction_id)throw Error('KEY');
  }catch(err){
   const reason=['SIGNATURE','KEY','GRANT'].includes(err.message)?err.message:'PAYLOAD';
   observe((poll?'invalid_poll_':'invalid_credit_')+reason);
   return wire(failed,m,strict,poll);
  }
  try{
   let result=await receive(request,m,raw,at,strict,poll);
   // Only the automatic processor advances queued jobs without a manual drain.
   if(automatic&&!poll&&result===pending)result=await observePending(m,at);
   if(!strict&&!poll&&result.status==='VERIFIED')result={...result,balance:result.current};
   observe((poll?'poll_':'reply_')+result.status);
   if(result.status==='VERIFIED'&&!poll&&recentRefusals.delete(m.transaction_id))observe('verified_after_refusal');
   const reply=wire(result,m,strict,poll);
   if(result.status==='VERIFIED'){
    const tag=createHmac('sha256',secret).update('sw-verified-credit-v1\n')
     .update(String(result.balance)+'\n').update(raw).digest('hex');
    reply.headers.set('x-sw-credit-proof',tag);
   }
   return reply;
  }catch(err){warn(err);return wire(unknown,m,strict,poll);}
 }
 async function stats(){
  const counters=totals;totals={};
  try{
   const {rows}=await storage.query(`SELECT count(*)::int AS pending,count(*) FILTER (WHERE accepted_ms<=$2)::int AS past_window
    FROM sw_csa.credit_jobs_v1 WHERE account_id=$1 AND state='PENDING'`,[account,now()-hour]);
   log({event:'csa_settlement_proof',...counters,...rows[0]});
  }catch(err){warn(err);}
 }
 const timer=automatic?setInterval(drain,1000).unref():null;
 const monitor=automatic?setInterval(stats,30000).unref():null;
 return {accept,trackDebit,drain,stats,async close(){stopping=true;incoming.close();settled.close();clearInterval(timer);clearInterval(monitor);await Promise.allSettled([...resident.values()].map(v=>v.task));}};
}

// Read-only snapshot on a separate connection. Counts are account-wide
// for jobs, and limited to the preceding day for immutable ETB receipts.
export async function settlementSnapshot(createPool,account,log=e=>console.info(JSON.stringify(e))){
 const pool=createPool();
 let c;
 try{
  c=await pool.connect();
  await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  await c.query("SET LOCAL lock_timeout='100ms'; SET LOCAL statement_timeout='2000ms'; SET LOCAL jit=off");
  const {rows:[summary]}=await c.query(`
   SELECT now() AS as_of,
    count(*) FILTER (WHERE state='PENDING')::int AS pending,
    count(*) FILTER (WHERE state='FAILED')::int AS failed,
    count(*) FILTER (WHERE state='UNVERIFIED')::int AS unverified,
    count(*) FILTER (WHERE state='VERIFIED')::int AS verified
   FROM sw_csa.credit_jobs_v1 WHERE account_id=$1`,[account]);
  const {rows:[receipts]}=await c.query(`
   SELECT count(DISTINCT game_id)::int AS games,
    count(*) FILTER (WHERE result_status='INSUFFICIENT_FUNDS')::int AS insufficient,
    count(*) FILTER (WHERE rollback AND result_status='OK')::int AS reversals,
    count(*) FILTER (WHERE NOT rollback AND result_status='OK' AND movement_type='credit' AND amount_minor>0)::int AS wins
   FROM sw_csa.transactions WHERE account_id=$1 AND currency='ETB'
    AND created_at>=now()-interval '24 hours' AND created_at<now()`,[account]);
  await c.query('COMMIT');
  log({event:'csa_settlement_snapshot',...summary,receipts24h:receipts});
 }catch(e){
  await c?.query('ROLLBACK').catch(()=>{});
  log({event:'csa_settlement_snapshot_unavailable',code:/^[A-Z0-9]{5}$/.test(e.code)?e.code:'UNKNOWN'});
 }finally{c?.release();await pool.end().catch(()=>{});}
}
