// Observation only. The retained wallet authenticates callbacks and owns every
// grant/financial decision. Never rebuild requests or replace their responses.
// Retained server/contract.mjs: POST JSON, type=balance, ETB, Player ID 1–64
// ASCII letters/digits/_.@-, with a 64 KiB request bound.
const PLAYER=/^[A-Za-z0-9_.@-]{1,64}$/;
const GRANT=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ACTIONS=new Set(['create','open','heartbeat','end']);
const STATUSES=new Set(['OK','ERROR','INSUFFICIENT_FUNDS']);
const ERRORS=new Set(['PLAY_SESSION_EXPIRED','PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED','PLAYER_BLOCKED','PLAYER_PROVIDER_BLOCKED','INVALID_SIGNATURE','INVALID_JSON','JSON_REQUIRED','INVALID_CALLBACK','INVALID_PLAYER_OR_CURRENCY','BODY_TOO_LARGE','METHOD_NOT_ALLOWED','ORIGIN_NOT_ALLOWED','FORBIDDEN','WALLET_UNAVAILABLE','CSA_PROFILE_UNAVAILABLE','PLAYER_CONTACT_REQUIRED']);
const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');

export async function scopeCorrelation(playerId,env){
 try{
  const secret=env?.REQUEST_GUARD_SECRET;
  if(typeof playerId!=='string'||!PLAYER.test(playerId)||typeof secret!=='string'||!secret||secret.length>4096)return null;
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('csa-wallet-scope-v1\0'+playerId)));
  return hex(digest.slice(0,16));
 }catch{return null;}
}

export async function grantCorrelation(playId){
 try{
  if(typeof playId!=='string'||!GRANT.test(playId))return null;
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('superwin-provider-launch-v1\n'+playId)));
  return hex(digest.slice(0,8));
 }catch{return null;}
}

function now(options){try{const value=(options.now||Date.now)();return Number.isFinite(value)?value:Date.now();}catch{return Date.now();}}
function duration(start,options){return Math.max(0,Math.min(120000,Math.round(now(options)-start)));}
function requestId(){try{return crypto.randomUUID();}catch{return null;}}
function errorCode(value){return value===undefined||value===null?null:typeof value==='string'&&ERRORS.has(value)?value:'UNRECOGNIZED';}
function httpStatus(response){try{return Number.isInteger(response.status)&&response.status>=100&&response.status<=599?response.status:null;}catch{return null;}}
function jsonHeaders(input,limit){
 try{
  if(!/^application\/json(?:\s*;|$)/i.test(input.headers.get('content-type')||''))return false;
  const length=input.headers.get('content-length');
  return length===null||/^\d+$/.test(length)&&Number(length)<=limit;
 }catch{return false;}
}
function cancel(body){try{const pending=body?.cancel();pending?.catch?.(()=>{});}catch{}}
function register(task,options){
 const safe=Promise.resolve(task).catch(()=>{});
 try{if(typeof options.waitUntil==='function')options.waitUntil(safe);}catch{}
}
function emit(record,options){
 try{
  const pending=(options.log||((value)=>console.warn(value)))(record);
  pending?.catch?.(()=>{});
 }catch{}
}
function timeout(options){const value=options.readTimeoutMs;return Number.isFinite(value)?Math.max(1,Math.min(1000,value)):750;}

// Never await cancellation of a tee: it can wait for the untouched other branch.
async function boundedJson(copy,limit,options){
 if(!copy)return {kind:'unavailable'};
 if(!jsonHeaders(copy,limit)){cancel(copy.body);return {kind:'not_bounded_json'};}
 let reader;
 try{reader=copy.body?.getReader();}catch{return {kind:'unavailable'};}
 if(!reader)return {kind:'invalid_json'};
 let timer;
 const read=(async()=>{
  const chunks=[];let size=0;
  try{
   while(true){
    const part=await reader.read();if(part.done)break;
    size+=part.value.byteLength;
    if(size>limit){try{reader.cancel().catch(()=>{});}catch{}return {kind:'too_large'};}
    chunks.push(part.value);
   }
   const bytes=new Uint8Array(size);let offset=0;
   for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
   return value&&typeof value==='object'&&!Array.isArray(value)?{kind:'json',value}:{kind:'invalid_json'};
  }catch{return {kind:'invalid_json'};}
  finally{try{reader.releaseLock();}catch{}}
 })();
 try{
  return await Promise.race([read,new Promise(resolve=>{timer=setTimeout(()=>{
   try{reader.cancel().catch(()=>{});}catch{}
   resolve({kind:'timeout'});
  },timeout(options));})]);
 }finally{clearTimeout(timer);}
}
function responseCopy(response){try{return response.clone();}catch{return null;}}
function inspectResponse(response,options){
 if(!jsonHeaders(response,8192))return Promise.resolve({kind:'not_bounded_json'});
 return boundedJson(responseCopy(response),8192,options);
}
function balanceMessage(result){
 const value=result?.kind==='json'?result.value:null;
 return value?.type==='balance'&&value.currency==='ETB'&&typeof value.player_id==='string'&&PLAYER.test(value.player_id)?value:null;
}

export async function observeWalletCallback(request,env,forward,options={}){
 const started=now(options),id=requestId();let inspected=null;
 try{
  if(request.method==='POST'&&new URL(request.url).pathname==='/api/csa/wallet'&&jsonHeaders(request,65536)){
   inspected=boundedJson(request.clone(),65536,options);
  }
 }catch{}
 let response;
 try{response=await forward(request);}
 catch(error){
  const elapsed=duration(started,options);
  if(inspected)register(inspected.then(async result=>{
   const message=balanceMessage(result);if(!message)return;
   emit({event:'csa_wallet_balance_result',action:'balance',requestId:id,httpStatus:null,status:'UNKNOWN',errorCode:'TRANSPORT_ERROR',responseBody:'unavailable',durationMs:elapsed,scopeCorrelation:await scopeCorrelation(message.player_id,env)},options);
  }),options);
  throw error;
 }
 const elapsed=duration(started,options),status=httpStatus(response);
 if(inspected)register(inspected.then(async result=>{
  const message=balanceMessage(result);if(!message)return;
  // Classification precedes this clone, so movement responses are never read.
  // An exceptionally fast caller may already have consumed the response; that
  // produces safe unavailable evidence instead of delaying the real response.
  const body=await inspectResponse(response,options);
  const value=body.kind==='json'?body.value:null;
  emit({event:'csa_wallet_balance_result',action:'balance',requestId:id,httpStatus:status,status:STATUSES.has(value?.status)?value.status:'UNKNOWN',errorCode:errorCode(value?.error),responseBody:body.kind,durationMs:elapsed,scopeCorrelation:await scopeCorrelation(message.player_id,env)},options);
 }),options);
 return response;
}

export async function observePlayAction(body,env,forward,options={}){
 const started=now(options),id=requestId();let action=null,playId=null;
 try{if(body&&typeof body==='object'&&!Array.isArray(body)&&ACTIONS.has(body.action)){action=body.action;playId=body.id;}}catch{}
 let response;
 try{response=await forward(body);}
 catch(error){
  const elapsed=duration(started,options);
  if(action)register((async()=>emit({event:'csa_play_action_result',action,requestId:id,httpStatus:null,errorCode:'TRANSPORT_ERROR',active:null,responseBody:'unavailable',durationMs:elapsed,grantCorrelation:await grantCorrelation(playId),scopeCorrelation:null},options))(),options);
  throw error;
 }
 if(action){
  const elapsed=duration(started,options),status=httpStatus(response),inspection=inspectResponse(response,options);
  register((async()=>{
   const inspected=await inspection,value=inspected.kind==='json'?inspected.value:null;
   emit({event:'csa_play_action_result',action,requestId:id,httpStatus:status,errorCode:errorCode(value?.error),active:typeof value?.active==='boolean'?value.active:null,responseBody:inspected.kind,durationMs:elapsed,grantCorrelation:await grantCorrelation(action==='create'?value?.id:playId),scopeCorrelation:action==='open'?await scopeCorrelation(value?.player_id,env):null},options);
  })(),options);
 }
 return response;
}
