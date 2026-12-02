import {randomUUID} from 'node:crypto';
import {amountMinor,validateKey,codeFor,codeHash,codeMatches,fingerprint,sha256,fail} from './contract.mjs';
const denial=(code,status=409)=>({error:code,status});
export function createWithdrawalCodeStore({pool,keys,activeKeyId,policy,ledger,now=Date.now,ttlMs=20*60000,attemptsPerMinute=10,acquireTimeoutMs=1000,transactionTimeoutMs=6000}={}){
 if(!pool?.connect||!policy?.authorizeIssue||!policy?.authorizeAgent||!ledger?.reserve||!ledger?.verify||!ledger?.settle||!ledger?.refund)fail('EXISTING_WALLET_AND_POLICY_ADAPTER_REQUIRED',503);
 if(!keys||!keys[activeKeyId]||Object.values(keys).some(v=>typeof v!=='string'||Buffer.byteLength(v)<32))fail('WITHDRAWAL_HMAC_KEY_REQUIRED',503);
 if(!Number.isSafeInteger(acquireTimeoutMs)||acquireTimeoutMs<1||acquireTimeoutMs>1000||!Number.isSafeInteger(transactionTimeoutMs)||transactionTimeoutMs<1||transactionTimeoutMs>6000)fail('INVALID_WITHDRAWAL_DEADLINE',503);
 if(!Number.isSafeInteger(ttlMs)||ttlMs<60000||ttlMs>24*3600000||!Number.isInteger(attemptsPerMinute)||attemptsPerMinute<1)fail('INVALID_WITHDRAWAL_POLICY',503);
 async function tx(fn){
  let acquireTimer,abandoned=false;
  const pending=pool.connect().then(client=>{if(abandoned){client.release();return null;}return client;});
  let client;
  try{client=await Promise.race([pending,new Promise((_,reject)=>{acquireTimer=setTimeout(()=>{abandoned=true;reject(Object.assign(Error('WITHDRAWAL_POOL_BUSY'),{code:'WITHDRAWAL_POOL_BUSY',status:503}));},acquireTimeoutMs);})]);}finally{clearTimeout(acquireTimer);}
  let deadline,released=false,result;
  const work=(async()=>{await client.query('BEGIN');await client.query("SET LOCAL lock_timeout='1500ms'");await client.query("SET LOCAL statement_timeout='4000ms'");const value=await fn(client);await client.query('COMMIT');return value;})();
  try{result=await Promise.race([work,new Promise((_,reject)=>{deadline=setTimeout(()=>{released=true;client.release(true);reject(Object.assign(Error('WITHDRAWAL_DEADLINE'),{code:'WITHDRAWAL_DEADLINE',status:503}));},transactionTimeoutMs);})]);}
  catch(error){if(!released)await client.query('ROLLBACK').catch(()=>{});throw error;}
  finally{clearTimeout(deadline);if(!released)client.release();}
  // Semantic code failures are raised only after COMMIT so attempt counters persist.
  if(result?.error)fail(result.error,result.status);return result;
 }
 async function actor(client,request,role){
  const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!token)fail('LOGIN_REQUIRED',401);
  const result=await client.query(`SELECT to_jsonb(u) profile FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id
   WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u`,[[token,sha256(token)],now()]);
  if(result.rowCount!==1||result.rows[0].profile.role!==role||result.rows[0].profile.status!=='active')fail('ACTIVE_'+role.toUpperCase()+'_SESSION_REQUIRED',401);
  return result.rows[0].profile;
 }
 const secretFor=ticket=>keys[ticket.code_key_id]||fail('WITHDRAWAL_CODE_KEY_UNAVAILABLE',503);
 async function audit(client,ticket,who,type,transferId){await client.query('INSERT INTO sw_withdrawal_codes.events(ticket_id,actor_id,event_type,transfer_id,created_at) VALUES($1,$2,$3,$4,$5)',[ticket.id,who,type,transferId,now()]);}
 async function receipt(client,ticket,{reveal=false}={}){
  const wallet=await client.query('SELECT balance FROM sw_rebuild.wallets WHERE id=$1',[ticket.player_id]);
  if(wallet.rowCount!==1)fail('EXISTING_WALLET_REQUIRED',503);
  const expired=ticket.status==='pending'&&Number(ticket.expires_at)<=now();
  return {id:ticket.id,amount:ticket.amount_minor,currency:'ETB',agent_id:ticket.agent_id,status:expired?'expired':ticket.status,expires_at:Number(ticket.expires_at),available_balance:wallet.rows[0].balance,
   ...(reveal&&ticket.status==='pending'&&!expired?{cash_code:codeFor(ticket,secretFor(ticket))}:{}),can_settle:ticket.status==='pending'&&!expired};
 }
 async function issue(request,input){
  const amount=amountMinor(input.amount),key=validateKey(input.key);
  if(typeof input.agent_id!=='string'||!input.agent_id||input.agent_id.length>200)fail('ASSIGNED_AGENT_REQUIRED',422);
  return tx(async client=>{
   const user=await actor(client,request,'player');
   await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[`cash-player:${user.id}`]);
   const fp=fingerprint(user.id,input.agent_id,amount);
   const previous=(await client.query('SELECT * FROM sw_withdrawal_codes.tickets WHERE player_id=$1 AND client_key=$2 FOR UPDATE',[user.id,key])).rows[0];
   if(previous){if(previous.fingerprint!==fp)fail('IDEMPOTENCY_CONFLICT',409);await ledger.verify(client,previous);return receipt(client,previous,{reveal:true});}
   // Application resolver MUST lock/check actual assigned Agent hierarchy and actual configured limits.
   const allowed=await policy.authorizeIssue(client,user,input.agent_id);
   if(!allowed||allowed.agentId!==input.agent_id||typeof allowed.holdWalletId!=='string'||allowed.holdWalletId===user.id)fail('AGENT_NOT_AUTHORIZED',403);
   if(!/^\d+$/.test(String(allowed.minAmountMinor))||!/^\d+$/.test(String(allowed.maxAmountMinor)))fail('EXISTING_WITHDRAWAL_LIMITS_REQUIRED',503);
   if(BigInt(amount)<BigInt(allowed.minAmountMinor)||BigInt(amount)>BigInt(allowed.maxAmountMinor))fail('OUTSIDE_AGENT_WITHDRAWAL_LIMITS',422);
   let ticket,code;
   for(let i=0;i<10;i++){
    ticket={id:randomUUID(),player_id:user.id,agent_id:allowed.agentId,amount_minor:amount,hold_wallet_id:allowed.holdWalletId,code_key_id:activeKeyId,status:'pending',created_at:now(),expires_at:now()+ttlMs};
    code=codeFor(ticket,keys[activeKeyId]);ticket.code_hash=codeHash(ticket,code,keys[activeKeyId]);
    const collisionHashes=Object.entries(keys).map(([key,secret])=>[key,codeHash(ticket,code,secret)]);
    const collision=await client.query("SELECT 1 FROM sw_withdrawal_codes.tickets WHERE agent_id=$1 AND player_id=$2 AND (code_key_id,code_hash) IN (SELECT * FROM unnest($3::text[],$4::text[])) AND status='pending'",[ticket.agent_id,user.id,collisionHashes.map(x=>x[0]),collisionHashes.map(x=>x[1])]);
    if(!collision.rowCount)break;if(i===9)fail('CODE_ALLOCATION_BUSY',503);
   }
   ticket.reserve_transfer_id=await ledger.reserve(client,ticket);
   await client.query(`INSERT INTO sw_withdrawal_codes.tickets(id,player_id,agent_id,client_key,fingerprint,amount_minor,currency,code_key_id,code_hash,hold_wallet_id,reserve_transfer_id,created_at,expires_at)
    VALUES($1,$2,$3,$4,$5,$6::bigint,'ETB',$7,$8,$9,$10,$11,$12)`,[ticket.id,user.id,ticket.agent_id,key,fp,amount,activeKeyId,ticket.code_hash,ticket.hold_wallet_id,ticket.reserve_transfer_id,ticket.created_at,ticket.expires_at]);
   await ledger.verify(client,ticket);await audit(client,ticket,user.id,'issued',ticket.reserve_transfer_id);
   return receipt(client,ticket,{reveal:true});
  });
 }
 async function takeAttempt(client,who,target){
  const start=Math.floor(now()/60000)*60000;
  for(const [scope,limit] of [[`agent:${who}`,attemptsPerMinute],[`agent-player:${who}:${sha256(String(target))}`,Math.min(attemptsPerMinute,5)]]){
   const r=await client.query(`INSERT INTO sw_withdrawal_codes.attempts(scope,window_start,attempts) VALUES($1,$2,1)
    ON CONFLICT(scope,window_start) DO UPDATE SET attempts=sw_withdrawal_codes.attempts.attempts+1 RETURNING attempts`,[scope,start]);
   if(r.rows[0].attempts>limit)return false;
  }
  return true;
 }
 async function agentOperation(request,input,settle){
  return tx(async client=>{
   const user=await actor(client,request,'agent');
   if(typeof input.player_id!=='string'||input.player_id.length>100)return denial('INVALID_WITHDRAWAL_CODE',404);
   // Attempts commit even when a code or hierarchy check fails.
   if(!await takeAttempt(client,user.id,input.player_id))return denial('WITHDRAWAL_CODE_RATE_LIMIT',429);
   const allowed=await policy.authorizeAgent(client,user,input.player_id);
   if(!allowed||allowed.agentId!==user.id||!allowed.playerId)return denial('INVALID_WITHDRAWAL_CODE',404);
   let candidates;
   if(settle){if(typeof input.id!=='string'||!/^[a-f0-9-]{36}$/.test(input.id))return denial('INVALID_WITHDRAWAL_CODE',404);
    candidates=(await client.query('SELECT * FROM sw_withdrawal_codes.tickets WHERE id=$1 AND agent_id=$2 AND player_id=$3 FOR UPDATE',[input.id,user.id,allowed.playerId])).rows;
   }else{
    const hashes=Object.entries(keys).map(([key,secret])=>[key,codeHash({player_id:allowed.playerId,agent_id:user.id},typeof input.code==='string'?input.code:'',secret)]);
    candidates=(await client.query(`SELECT * FROM sw_withdrawal_codes.tickets WHERE agent_id=$1 AND player_id=$2
     AND (code_key_id,code_hash) IN (SELECT * FROM unnest($3::text[],$4::text[])) ORDER BY created_at DESC LIMIT 2 FOR UPDATE`,[user.id,allowed.playerId,hashes.map(x=>x[0]),hashes.map(x=>x[1])])).rows;
   }
   const ticket=candidates.find(t=>codeMatches(t,input.code,secretFor(t)));
   if(!ticket)return denial('INVALID_WITHDRAWAL_CODE',404);
   await ledger.verify(client,ticket);
   if(ticket.status==='cancelled')return denial('WITHDRAWAL_CANCELLED',409);
   if(ticket.status==='pending'&&Number(ticket.expires_at)<=now())return denial('WITHDRAWAL_CODE_EXPIRED',409);
   if(settle&&ticket.status==='pending'){
    if(input.confirm_cash_paid!==true)return denial('CASH_PAYMENT_CONFIRMATION_REQUIRED',422);
    const transferId=await ledger.settle(client,ticket,user.id);
    await client.query("UPDATE sw_withdrawal_codes.tickets SET status='settled',settlement_transfer_id=$2,closed_at=$3 WHERE id=$1",[ticket.id,transferId,now()]);
    await audit(client,ticket,user.id,'settled',transferId);ticket.status='settled';
   }
   return {...await receipt(client,ticket),player_id:input.player_id,player_name:allowed.playerName||'',replayed:settle&&ticket.status==='settled'&&ticket.closed_at!=null};
  });
 }
 async function resume(request,id){return tx(async client=>{const user=await actor(client,request,'player');const ticket=(await client.query('SELECT * FROM sw_withdrawal_codes.tickets WHERE id=$1 AND player_id=$2 FOR SHARE',[id,user.id])).rows[0];if(!ticket)fail('WITHDRAWAL_NOT_FOUND',404);await ledger.verify(client,ticket);return receipt(client,ticket,{reveal:true});});}
 async function cancel(request,id){return tx(async client=>{const user=await actor(client,request,'player');const ticket=(await client.query('SELECT * FROM sw_withdrawal_codes.tickets WHERE id=$1 AND player_id=$2 FOR UPDATE',[id,user.id])).rows[0];if(!ticket)fail('WITHDRAWAL_NOT_FOUND',404);if(ticket.status==='settled')fail('WITHDRAWAL_ALREADY_SETTLED',409);await ledger.verify(client,ticket);if(ticket.status==='pending'){const transferId=await ledger.refund(client,ticket,user.id);await client.query("UPDATE sw_withdrawal_codes.tickets SET status='cancelled',refund_transfer_id=$2,closed_at=$3 WHERE id=$1",[ticket.id,transferId,now()]);await audit(client,ticket,user.id,'cancelled',transferId);ticket.status='cancelled';}return receipt(client,ticket);});}
 return {issue,lookup:(r,b)=>agentOperation(r,b,false),settle:(r,b)=>agentOperation(r,b,true),resume,cancel};
}
