// Cloudflare Durable Object adapter. The original canonical API alone moves money.
export const CANONICAL_API='https://zplay-rebuild-api-staging.up.railway.app';
export const WITHDRAWAL_MIN_MINOR=20000n,WITHDRAWAL_MAX_MINOR=100000000n;
const encoder=new TextEncoder(),decoder=new TextDecoder();
const paths=Object.freeze({'/api/agent-withdrawal-request':'issue','/api/agent-withdrawal-lookup':'lookup','/api/agent-withdrawal-settle':'settle','/api/withdrawal-code-ticket':'ticket'});
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
const error=(code,status=400)=>Object.assign(Error(code),{code,status});
const b64=bytes=>btoa(String.fromCharCode(...bytes));
const unb64=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
async function hmac(secret,value){const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(value)));}
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
async function verifier(secret,agent,publicId,code){return hex(await hmac(secret,JSON.stringify(['sw-cash-code-verifier-v1',agent,publicId,code])));}
async function codeFor(secret,ticket){let output='',counter=0;while(output.length<5){for(const byte of await hmac(secret,JSON.stringify(['sw-cash-letters-v1',ticket.code_id,ticket.player_id,ticket.agent_id,counter++]))){if(byte<234)output+=String.fromCharCode(65+byte%26);if(output.length===5)break;}}return output;}
async function encryptionKey(secret){const hash=await crypto.subtle.digest('SHA-256',encoder.encode('sw-cash-numeric-encryption-v1\0'+secret));return crypto.subtle.importKey('raw',hash,'AES-GCM',false,['encrypt','decrypt']);}
async function seal(secret,code,aad){const iv=crypto.getRandomValues(new Uint8Array(12)),bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(aad)},await encryptionKey(secret),encoder.encode(code));return b64(iv)+'.'+b64(new Uint8Array(bytes));}
async function unseal(secret,ciphertext,aad){const [iv,bytes]=ciphertext.split('.'),plain=decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv),additionalData:encoder.encode(aad)},await encryptionKey(secret),unb64(bytes)));if(!/^\d{5}$/.test(plain))throw error('WITHDRAWAL_MAPPING_UNAVAILABLE',503);return plain;}
const agentOrigins=new Set(['https://superwin-agent.apdiy61.workers.dev','https://agent.superwinn.net','https://agentsystem.superwinn.net']);
const authHeaders=(cookie,origin,method)=>({'content-type':'application/json',cookie,origin:method==='POST'?new URL(CANONICAL_API).origin:origin,'x-sw-portal':agentOrigins.has(origin)?'agent':'player'});
async function canonical(fetcher,path,{cookie,origin,body}={}){
 const method=body===undefined?'GET':'POST';
 const response=await fetcher(CANONICAL_API+path,{method,redirect:'manual',headers:authHeaders(cookie,origin,method),...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(8000)});
 if(response.status>=300&&response.status<400)throw error('CANONICAL_REDIRECT_REFUSED',503);
 let result;try{result=await response.json();}catch{throw error('CANONICAL_RESPONSE_UNREADABLE',503);}return {ok:response.ok,status:response.status,result};
}
function keyBody(body){if(typeof body.key!=='string'||!/^[A-Za-z0-9_-]{8,128}$/.test(body.key)||typeof body.agent_id!=='string'||!body.agent_id||body.agent_id.length>200||typeof body.amount!=='string'||!/^\d{1,12}(?:\.\d{1,2})?$/.test(body.amount))throw error('INVALID_WITHDRAWAL_REQUEST',422);const amount=BigInt(amountMinor(body.amount));if(amount<WITHDRAWAL_MIN_MINOR||amount>WITHDRAWAL_MAX_MINOR)throw error('WITHDRAWAL_AMOUNT_OUT_OF_RANGE',422);return {amount:body.amount,agent_id:body.agent_id,key:body.key};}
function acceptedTicket(value){return value&&['string','number'].includes(typeof value.id)&&String(value.id).length<=200&&/^\d{5}$/.test(String(value.cash_code||''))&&value.status==='pending'&&/^\d+$/.test(String(value.amount))&&BigInt(value.amount)>0n;}
function safeReceipt(value){return Object.fromEntries(['id','amount','status','agent_id','expires_at','can_settle','player_id','limit_reason'].filter(key=>value[key]!==undefined).map(key=>[key,value[key]]));}
function amountMinor(value){const [a,b='']=value.split('.');return (BigInt(a)*100n+BigInt(b.padEnd(2,'0'))).toString();}
export function createWithdrawalBridgeHandler({namespace,allowedOrigins,canonicalOrigins={},fetcher=fetch}={}){
 if(!namespace?.getByName||!Array.isArray(allowedOrigins)||!allowedOrigins.length)throw error('WITHDRAWAL_BRIDGE_CONFIG_REQUIRED',503);
 const allowed=new Set(allowedOrigins);
 return async request=>{
  const path=new URL(request.url).pathname,op=path==='/api/history'&&request.method==='GET'?'history':paths[path];if(!op)return null;
  let origin=request.headers.get('origin');if(op==='history'&&!origin&&allowed.has(new URL(request.url).origin)&&request.headers.get('sec-fetch-site')!=='cross-site')origin=new URL(request.url).origin;
  const cors=response=>{const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');headers.set('Vary','Origin');if(allowed.has(origin)){headers.set('Access-Control-Allow-Origin',origin);headers.set('Access-Control-Allow-Credentials','true');}return new Response(response.body,{status:response.status,headers});};
  try{
   if(!allowed.has(origin))throw error('ORIGIN_NOT_ALLOWED',403);
   const canonicalOrigin=Object.hasOwn(canonicalOrigins,origin)?canonicalOrigins[origin]:origin;if(!allowed.has(canonicalOrigin))throw error('ORIGIN_NOT_ALLOWED',403);
   if(request.method==='OPTIONS')return cors(new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}}));
   if(op!=='history'&&request.method!=='POST')throw error('METHOD_NOT_ALLOWED',405);
   if(op!=='history'&&!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))throw error('JSON_REQUIRED',415);
   const raw=op==='history'?'{}':await request.text();if(encoder.encode(raw).byteLength>8192)throw error('BODY_TOO_LARGE',413);
   let body;try{body=JSON.parse(raw);}catch{throw error('INVALID_JSON');}if(!body||typeof body!=='object'||Array.isArray(body))throw error('INVALID_BODY');
   const cookie=request.headers.get('cookie')||'';
   // The established API authenticates the original cookie. No browser-provided user ID is trusted.
   const me=await canonical(fetcher,'/api/me',{cookie,origin:canonicalOrigin});if(!me.ok)return cors(json(me.result,me.status));
   const profile=me.result;
   if(op==='history'){
    const history=await canonical(fetcher,'/api/history',{cookie,origin:canonicalOrigin});if(!history.ok||profile?.role!=='player')return cors(json(history.result,history.status));
    if(!Array.isArray(history.result?.withdrawals)||profile.id===undefined||profile.public_id===undefined)return cors(json(history.result,history.status));
    const registry=namespace.getByName('cash-registry:'+String(profile.id));
    const rows=[];
    for(const row of history.result.withdrawals){
     const mapping=await registry.coordinate({op:'registered',canonicalId:String(row.id),actorId:String(profile.id)});
     if(mapping.status!==200||!mapping.body.agentId){rows.push(row);continue;}
     const stub=namespace.getByName('cash-player:'+JSON.stringify([mapping.body.agentId,String(profile.public_id)]));
     const updated=await stub.coordinate({op:'ticket',body:{id:row.id,agent_id:mapping.body.agentId},actorId:String(profile.id)});
     rows.push(updated.status===200?{...row,cash_code:updated.body.cash_code,code_format:updated.body.code_format,expires_at:updated.body.expires_at}:{...row,cash_code:undefined});
    }
    return cors(json({...history.result,withdrawals:rows},history.status));
   }
   const role=['issue','ticket'].includes(op)?'player':'agent';
   const roleAllowed=role==='player'?profile?.role==='player':['owner','agent','cashier'].includes(profile?.role);
   if(!roleAllowed||!['string','number'].includes(typeof profile.id)||(profile.status&&profile.status!=='active'))throw error('ACTIVE_'+role.toUpperCase()+'_SESSION_REQUIRED',401);
   const agentId=role==='player'?String(op==='issue'?keyBody(body).agent_id:body.agent_id||''):String(profile.id);
   const publicId=role==='player'?String(profile.public_id??''):String(body.player_id??'');
   if(!publicId||publicId.length>100||!agentId||agentId.length>200)throw error('PLAYER_AND_ASSIGNED_AGENT_REQUIRED',422);
   if(['lookup','settle'].includes(op)){
    body={...body,code:typeof body.code==='string'?body.code.trim().toUpperCase():body.code};
    // Do not orphan historical numeric tickets: canonical API still owns them.
    if(/^\d{5}$/.test(body.code||'')){const result=await canonical(fetcher,'/api/agent-withdrawal-'+op,{cookie,origin:canonicalOrigin,body});return cors(json(result.result,result.status));}
    const rate=namespace.getByName('cash-agent-rate:'+agentId);
    const limited=await rate.coordinate({op:'rate',agentId});if(limited.status!==200)return cors(json(limited.body,limited.status));
   }
   let result;
   if(['lookup','settle'].includes(op)){
    // The canonical authenticated lookup determines the real Player and issuers.
    // No browser-supplied Agent identity selects a ticket object.
    const account=await canonical(fetcher,'/api/lookup?purpose=payment&q='+encodeURIComponent(publicId),{cookie,origin:canonicalOrigin});
    if(!account.ok)return cors(json(account.result,account.status));
    const found=account.result;
    if(found.role!=='player'||found.status!=='active'||String(found.public_id)!==publicId)throw error('PLAYER_NOT_FOUND',404);
    const issuers=[...new Set([agentId,...(Array.isArray(found.withdrawal_agent_ids)?found.withdrawal_agent_ids:[])])].filter(id=>typeof id==='string'&&id.length>0&&id.length<=200);
    for(const issuer of issuers){
     const stub=namespace.getByName('cash-player:'+JSON.stringify([issuer,publicId]));
     result=await stub.coordinate({op,body,cookie,origin:canonicalOrigin,actorId:String(profile.id),agentId:issuer,publicId,paymentActorId:String(profile.id)});
     if(result.status!==404||result.body?.error!=='INVALID_WITHDRAWAL_CODE')break;
    }
   }else{
    const stub=namespace.getByName('cash-player:'+JSON.stringify([agentId,publicId]));
    result=await stub.coordinate({op,body,cookie,origin:canonicalOrigin,actorId:String(profile.id),agentId,publicId});
   }
   if(op==='issue'&&result.status===200&&result.body.id!==undefined){const registry=namespace.getByName('cash-registry:'+String(profile.id));await registry.coordinate({op:'register',canonicalId:String(result.body.id),agentId,actorId:String(profile.id)});}
   return cors(json(result.body,result.status));
  }catch(e){return cors(json({error:e.code||'WITHDRAWAL_UNAVAILABLE'},e.status||503));}
 };
}
export class WithdrawalCodeCoordinator {
 constructor(state,env){
  this.state=state;this.secret=env.WITHDRAWAL_CODE_SECRET;this.fetcher=env.__withdrawalTestFetch||fetch;this.now=env.__withdrawalTestNow||Date.now;this.inflight=new Map();
  this.sql=state.storage.sql;this.sql.exec('CREATE TABLE IF NOT EXISTS cash_state (key TEXT PRIMARY KEY,value TEXT NOT NULL)');
  this.sql.exec('CREATE TABLE IF NOT EXISTS cash_events (id INTEGER PRIMARY KEY AUTOINCREMENT,intent_id TEXT NOT NULL,event_type TEXT NOT NULL,generation TEXT NOT NULL,canonical_id TEXT,created_at INTEGER NOT NULL,UNIQUE(intent_id,event_type,generation))');
  this.sql.exec("CREATE TRIGGER IF NOT EXISTS immutable_cash_events_update BEFORE UPDATE ON cash_events BEGIN SELECT RAISE(ABORT,'WITHDRAWAL_AUDIT_IS_IMMUTABLE'); END");
  this.sql.exec("CREATE TRIGGER IF NOT EXISTS immutable_cash_events_delete BEFORE DELETE ON cash_events BEGIN SELECT RAISE(ABORT,'WITHDRAWAL_AUDIT_IS_IMMUTABLE'); END");
  this.storage={
   get:key=>{const rows=this.sql.exec('SELECT value FROM cash_state WHERE key=?',key).toArray();return rows.length?JSON.parse(rows[0].value):undefined;},
   put:(key,value)=>this.sql.exec('INSERT INTO cash_state(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',key,JSON.stringify(value)),
   delete:key=>this.sql.exec('DELETE FROM cash_state WHERE key=?',key),
  };
 }
 async coordinate(input){
  const flightKey=input.op==='issue'?'issue:'+input.body.key:input.op==='settle'?'settle:'+input.body.id+':'+input.body.code:null;
  const fp=JSON.stringify([input.actorId,input.agentId,input.publicId,input.body]);
  const prior=flightKey&&this.inflight.get(flightKey);
  if(prior){if(prior.fp!==fp)return {body:{error:'IDEMPOTENCY_CONFLICT'},status:409};return prior.promise;}
  const promise=(async()=>{try{if(typeof this.secret!=='string'||encoder.encode(this.secret).byteLength<32)throw error('WITHDRAWAL_SECRET_UNAVAILABLE',503);const result=await this.run(input);return {body:await result.json(),status:result.status};}catch(e){return {body:{error:e.code||'WITHDRAWAL_UNAVAILABLE'},status:e.status||503};}})();
  if(flightKey)this.inflight.set(flightKey,{fp,promise});
  try{return await promise;}finally{if(flightKey)this.inflight.delete(flightKey);}
 }
 rate(scope,limit){return this.state.storage.transactionSync(()=>{const key='attempts:'+scope,window=Math.floor(this.now()/60000),prior=this.storage.get(key),n=prior?.window===window?prior.count+1:1;this.storage.put(key,{window,count:n});return n<=limit;});}
 audit(ticket,event){this.sql.exec('INSERT OR IGNORE INTO cash_events(intent_id,event_type,generation,canonical_id,created_at) VALUES(?,?,?,?,?)',ticket.id,event,ticket.code_id,ticket.canonical_id||null,this.now());}
 async responseFor(ticket,{reveal=false}={}){const receipt={...ticket.receipt};if(ticket.state==='settled')receipt.status='settled';if(reveal&&ticket.state==='accepted'&&ticket.receipt.status==='pending'&&ticket.expires_at>this.now()){receipt.cash_code=await codeFor(this.secret,ticket);receipt.code_format='letters';receipt.expires_at=ticket.expires_at;}return json(receipt);}
 async saveAccepted(ticket,result){
  if(!acceptedTicket(result)||String(result.amount)!==amountMinor(ticket.amount))throw error('CANONICAL_TICKET_NOT_CONFIRMED',503);
  ticket.canonical_id=String(result.id);ticket.encrypted_code=await seal(this.secret,String(result.cash_code),ticket.id);ticket.receipt=safeReceipt(result);ticket.state='accepted';ticket.expires_at=this.now()+20*60000;
  this.state.storage.transactionSync(()=>{this.storage.put('intent:'+ticket.key,ticket);this.storage.put('code:'+ticket.code_hash,ticket.key);this.storage.put('canonical:'+ticket.canonical_id,ticket.key);this.audit(ticket,'accepted');});return ticket;
 }
 async dispatchTicket(ticket,submitted,{cookie,origin}){
  let result;
  try{result=await canonical(this.fetcher,'/api/agent-withdrawal-request',{cookie,origin,body:submitted});}
  catch{ticket.state='uncertain';this.storage.put('intent:'+ticket.key,ticket);throw error('WITHDRAWAL_RECOVERY_REQUIRED_CHECK_HISTORY',503);}
  if(!result.ok&&result.status>=500){ticket.state='uncertain';this.storage.put('intent:'+ticket.key,ticket);throw error('WITHDRAWAL_RECOVERY_REQUIRED_CHECK_HISTORY',503);}
  if(!result.ok){ticket.state='rejected';ticket.rejection=result.result;ticket.rejection_status=result.status;this.storage.put('intent:'+ticket.key,ticket);return json(result.result,result.status);}
  if(result.result?.id!==undefined)ticket.canonical_id=String(result.result.id);
  try{await this.saveAccepted(ticket,result.result);}catch(e){ticket.state='uncertain';this.storage.put('intent:'+ticket.key,ticket);throw e;}
  return this.responseFor(ticket,{reveal:true});
 }
 async rotate(ticket){
  const old=ticket.code_hash;
  for(let i=0;i<10;i++){
   const rotated={...ticket,code_id:crypto.randomUUID(),expires_at:this.now()+20*60000};
   rotated.code_hash=await verifier(this.secret,ticket.agent_id,ticket.public_id,await codeFor(this.secret,rotated));
   if(rotated.code_hash===old)continue;
   const saved=this.state.storage.transactionSync(()=>{
    const current=this.storage.get('intent:'+ticket.key);
    if(current.code_hash!==old||current.state!=='accepted')return current;
    if(this.storage.get('code:'+rotated.code_hash))return null;
    this.storage.delete('code:'+old);this.storage.put('intent:'+ticket.key,rotated);this.storage.put('code:'+rotated.code_hash,ticket.key);this.audit(rotated,'code_rotated');return rotated;
   });
   if(saved)return saved;
  }
  throw error('WITHDRAWAL_CODE_BUSY',503);
 }
 async recover(ticket,input){
  // A mutation is NEVER replayed after timeout/crash. Only a provable read-only match can restore it.
  const history=await canonical(this.fetcher,'/api/history',input);
  if(!history.ok)return null;
  const rows=Array.isArray(history.result?.withdrawals)?history.result.withdrawals:[];
  const found=rows.filter(row=>String(row.amount)===amountMinor(ticket.amount)&&(
   (ticket.canonical_id&&String(row.id)===ticket.canonical_id)||
   (row.agent_id!==undefined&&String(row.agent_id)===ticket.agent_id&&[row.key,row.client_key,row.client_reference,row.request_key].includes(ticket.key))));
  if(found.length!==1||!acceptedTicket(found[0]))return null;
  return this.saveAccepted(ticket,found[0]);
 }
 async run(input){
  if(input.op==='register'){const old=this.storage.get('registered:'+input.canonicalId);if(old&&old!==input.agentId)throw error('WITHDRAWAL_REGISTRY_CONFLICT',409);this.storage.put('registered:'+input.canonicalId,input.agentId);return json({ok:true});}
  if(input.op==='registered')return json({agentId:this.storage.get('registered:'+input.canonicalId)||null});
  // Wrong codes retain the five-attempt per-Player guard below. A cashier's
  // aggregate budget must not stop unrelated Players after ten total taps.
  if(input.op==='rate')return await this.rate('agent',6000)?json({ok:true}):json({error:'WITHDRAWAL_CODE_RATE_LIMIT'},429);
  const {op,body,actorId,agentId,publicId,cookie,origin}=input;
  if(op==='issue'){
   const submitted=keyBody(body),fingerprint=JSON.stringify([actorId,agentId,publicId,submitted.amount]);
   let ticket=this.storage.get('intent:'+submitted.key);
   if(ticket){
    if(ticket.fingerprint!==fingerprint||ticket.player_id!==actorId)throw error('IDEMPOTENCY_CONFLICT',409);
    // The old transport failed CSRF before the canonical operation ran. An
    // explicit retry retains the SAME original key and once-only ledger gate.
    if(ticket.state==='rejected'&&ticket.rejection_status===403&&ticket.rejection?.error==='Invalid origin'){
     ticket.state='dispatching';this.storage.put('intent:'+ticket.key,ticket);
     return this.dispatchTicket(ticket,submitted,{cookie,origin});
    }
    if(ticket.state==='dispatching'||ticket.state==='uncertain'){ticket=await this.recover(ticket,{cookie,origin});if(!ticket)throw error('WITHDRAWAL_RECOVERY_REQUIRED_CHECK_HISTORY',503);}
    if(ticket.state==='rejected')return json(ticket.rejection,ticket.rejection_status);
    if(ticket.state==='accepted'&&ticket.expires_at<=this.now())ticket=await this.rotate(ticket);
    return this.responseFor(ticket,{reveal:true});
   }
   ticket={id:crypto.randomUUID(),code_id:crypto.randomUUID(),player_id:actorId,agent_id:agentId,public_id:publicId,key:submitted.key,amount:submitted.amount,fingerprint,state:'dispatching',created_at:this.now()};
   for(let i=0;i<10;i++){ticket.code_hash=await verifier(this.secret,agentId,publicId,await codeFor(this.secret,ticket));if(!this.storage.get('code:'+ticket.code_hash))break;if(i===9)throw error('WITHDRAWAL_CODE_BUSY',503);ticket.code_id=crypto.randomUUID();}
   // Persist BEFORE the original financial request. A lost response cannot trigger a second debit.
   const inserted=this.state.storage.transactionSync(()=>{if(this.storage.get('intent:'+ticket.key)||this.storage.get('code:'+ticket.code_hash))return false;this.storage.put('intent:'+ticket.key,ticket);this.storage.put('code:'+ticket.code_hash,ticket.key);this.audit(ticket,'dispatching');return true;});
   if(!inserted)throw error('WITHDRAWAL_PROCESSING_RETRY_SAME_KEY',503);
   return this.dispatchTicket(ticket,submitted,{cookie,origin});
  }
  if(op==='ticket'){
   const key=this.storage.get('canonical:'+String(body.id)),ticket=key&&this.storage.get('intent:'+key);
   if(!ticket||ticket.player_id!==actorId)throw error('WITHDRAWAL_NOT_FOUND',404);
   if(ticket.state==='accepted'&&ticket.expires_at<=this.now())return this.responseFor(await this.rotate(ticket),{reveal:true});
   return this.responseFor(ticket,{reveal:true});
  }
  if(!['lookup','settle'].includes(op)||(actorId!==agentId&&input.paymentActorId!==actorId))throw error('INVALID_WITHDRAWAL_OPERATION',403);
  if(!await this.rate('player',5))throw error('WITHDRAWAL_CODE_RATE_LIMIT',429);
  if(typeof body.code!=='string'||!/^[A-Z]{5}$/.test(body.code))throw error('INVALID_WITHDRAWAL_CODE',404);
  const hash=await verifier(this.secret,agentId,publicId,body.code),key=this.storage.get('code:'+hash),ticket=key&&this.storage.get('intent:'+key);
  if(!ticket||!['accepted','settled'].includes(ticket.state)||ticket.code_hash!==hash||ticket.agent_id!==agentId||ticket.public_id!==publicId)throw error('INVALID_WITHDRAWAL_CODE',404);
  if(ticket.expires_at<=this.now()&&ticket.state!=='settled')throw error('WITHDRAWAL_CODE_EXPIRED',409);
  const numeric=await unseal(this.secret,ticket.encrypted_code,ticket.id),payload={player_id:body.player_id,code:numeric};
  // Canonical lookup enforces current Agent hierarchy, existing hold and actual limits on every access.
  const lookup=await canonical(this.fetcher,'/api/agent-withdrawal-lookup',{cookie,origin,body:payload});
  if(!lookup.ok)return json(lookup.result,lookup.status);
  if(String(lookup.result?.id)!==ticket.canonical_id||String(lookup.result?.amount)!==String(ticket.receipt.amount))throw error('CANONICAL_TICKET_MISMATCH',409);
  if(lookup.result.status!=='pending'){
   if(lookup.result.status==='settled')ticket.state='settled';ticket.receipt={...ticket.receipt,...safeReceipt(lookup.result)};this.storage.put('intent:'+ticket.key,ticket);return json({...lookup.result,cash_code:undefined});
  }
  if(op==='lookup')return json({...lookup.result,cash_code:undefined,expires_at:ticket.expires_at});
  if(String(body.id)!==ticket.canonical_id||body.confirm_cash_paid!==true||lookup.result.status!=='pending'||lookup.result.can_settle===false)throw error('CASH_PAYMENT_CONFIRMATION_REQUIRED',422);
  if(ticket.settlement_dispatching)throw error('WITHDRAWAL_SETTLEMENT_RECOVERY_REQUIRED',503);
  const dispatched=this.state.storage.transactionSync(()=>{const current=this.storage.get('intent:'+ticket.key);if(current.settlement_dispatching)return false;current.settlement_dispatching=true;this.storage.put('intent:'+ticket.key,current);this.audit(current,'settlement_dispatched');return true;});
  if(!dispatched)throw error('WITHDRAWAL_SETTLEMENT_RECOVERY_REQUIRED',503);ticket.settlement_dispatching=true;
  const settled=await canonical(this.fetcher,'/api/agent-withdrawal-settle',{cookie,origin,body:{id:body.id,...payload,confirm_cash_paid:true}});
  if(!settled.ok)return json(settled.result,settled.status);
  if(settled.result.status!=='settled'){ticket.receipt={...ticket.receipt,...safeReceipt(settled.result)};this.storage.put('intent:'+ticket.key,ticket);this.audit(ticket,'canonical_settlement_reported');return json({...settled.result,cash_code:undefined});}
  ticket.state='settled';ticket.receipt={...ticket.receipt,...safeReceipt(settled.result)};this.storage.put('intent:'+ticket.key,ticket);
  this.audit(ticket,'canonical_settlement_reported');return json({...settled.result,cash_code:undefined});
 }
}
