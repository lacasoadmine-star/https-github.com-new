// Fixed, authenticated server transport for the existing real ETB launch.
// No accounts, cookies, database, balance changes, provider fallback, or retry.
import {createHmac,timingSafeEqual} from 'node:crypto';
const PATH='/internal/csa/sessions',UPSTREAM='https://api.casinosoftwareaggregator.com/v1/sessions';
const origins=new Set(['https://superwinn.net','https://nextwin.superwinn.net','https://play.superwinn.net','https://www.superwinn.net','https://superwin-player.apdiy61.workers.dev']);
const keys=new Set(['game_id','currency','lang','device','return_url','player_id','email','phone','country']);
const hmac=(secret,value)=>createHmac('sha256',secret).update(value).digest('hex');
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
async function readBounded(response,limit){
 const reader=response.body?.getReader();if(!reader)return Buffer.alloc(0);const chunks=[];let size=0;
 try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>limit)throw Error('BODY_TOO_LARGE');chunks.push(Buffer.from(part.value));}return Buffer.concat(chunks,size);}
 finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
}
function grant(payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>!keys.has(k))||payload.currency!=='ETB')return null;
 for(const k of ['game_id','player_id','return_url'])if(typeof payload[k]!=='string'||!payload[k]||payload[k].length>1024||/[\x00-\x1f\x7f]/.test(payload[k]))return null;
 let u;try{u=new URL(payload.return_url);}catch{return null;}
 const id=u.searchParams.get('id');
 if(!origins.has(u.origin)||u.username||u.password||u.pathname!=='/api/csa/play-exit'||u.searchParams.get('game_id')!==payload.game_id||! /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id||''))return null;
 return id;
}
export function createSessionTransport({env=process.env,fetcher=fetch,now=Date.now,log=record=>console.info(JSON.stringify(record)),onBegin=()=>{},onEnd=()=>{}}={}){
 const used=new Map();
 return async function handle(request){
  const url=new URL(request.url);
  if(url.pathname==='/health'&&request.method==='GET')return Response.json({service:'superwin-csa-session-transport',ready:!!env.CSA_KEY_ID&&!!env.CSA_SECRET},{status:env.CSA_KEY_ID&&env.CSA_SECRET?200:503,headers:{'cache-control':'no-store'}});
  if(url.pathname!==PATH)return json('NOT_FOUND',404);
  if(request.method!=='POST')return json('METHOD_NOT_ALLOWED',405);
  if(!env.CSA_KEY_ID||!env.CSA_SECRET)return json('PROVIDER_NOT_CONFIGURED',503);
  const timestamp=request.headers.get('X-Timestamp')||'',signature=request.headers.get('X-Signature')||'',proof=request.headers.get('X-Superwin-Transport-Signature')||'';
  if(!equal(request.headers.get('X-Key-Id'),env.CSA_KEY_ID)||!/^\d{10}$/.test(timestamp)||Math.abs(now()/1000-Number(timestamp))>30||! /^[a-f0-9]{64}$/.test(signature)||! /^[a-f0-9]{64}$/.test(proof))return json('INVALID_TRANSPORT_SIGNATURE',401);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return json('JSON_REQUIRED',415);
  let bytes;try{bytes=await readBounded(request,8192);}catch{return json('BODY_TOO_LARGE',413);}
  let body;try{body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return json('INVALID_JSON',400);}
  const original=hmac(env.CSA_SECRET,[timestamp,'POST','/v1/sessions',body].join('\n'));
  const expectedProof=hmac(env.CSA_SECRET,[timestamp,'POST',PATH,signature+'\n'+body].join('\n'));
  if(!equal(signature,original)||!equal(proof,expectedProof))return json('INVALID_TRANSPORT_SIGNATURE',401);
  let payload;try{payload=JSON.parse(body);}catch{return json('INVALID_JSON',400);}
  const id=grant(payload);if(!id)return json('INVALID_PLAY_GRANT',400);
  const time=now();for(const [key,expires] of used)if(expires<time)used.delete(key);
  if(used.has(id))return json('PLAY_SESSION_ALREADY_SENT',409);
  if(used.size>=30000)return json('PROVIDER_CONNECTION_UNAVAILABLE',503);
  used.set(id,time+300000); // reserve before the only upstream attempt
  onBegin(payload.player_id);
  try{
   const response=await fetcher(UPSTREAM,{method:'POST',redirect:'error',headers:{accept:'application/json','content-type':'application/json','user-agent':'Superwin-CSA-Integration/1','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature},body,signal:AbortSignal.timeout(15000)});
   const result=await readBounded(response,1048576);
   log({event:'superwin_railway_session_transport',status:response.status,durationMs:Math.max(0,now()-time)});
   return new Response(result,{status:response.status,headers:{'content-type':response.headers.get('content-type')||'application/octet-stream','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch(error){log({event:'superwin_railway_session_transport',status:502,kind:['TimeoutError','AbortError'].includes(error?.name)?'timeout':'network_failure',durationMs:Math.max(0,now()-time)});return json('PROVIDER_CONNECTION_UNAVAILABLE',502);}finally{onEnd(payload.player_id);}
 };
}
// The original wallet already owns this route. Existing create/open/heartbeat,
// financial callbacks and every other request retain the original handler.
export function withSessionTransport(previous,options={}){
 const inFlight=new Map(),log=options.log||((record)=>console.info(JSON.stringify(record)));
 const send=createSessionTransport({...options,onBegin:id=>inFlight.set(id,(inFlight.get(id)||0)+1),onEnd:id=>{const count=inFlight.get(id)||0;if(count<=1)inFlight.delete(id);else inFlight.set(id,count-1);}});
 return {...previous,async fetch(request,...context){
  if(request.method==='POST'&&new URL(request.url).pathname==='/api/csa/play-session'&&request.headers.has('X-Superwin-Transport-Signature'))return send(new Request('https://transport.internal/internal/csa/sessions',request));
  if(request.method==='POST'&&new URL(request.url).pathname==='/api/csa/wallet'&&inFlight.size){
   // Boolean correlation only: no Player/session identifier or callback data
   // leaves this process. The unchanged wallet remains the only authority.
   let message;try{message=JSON.parse((await readBounded(request.clone(),65536)).toString('utf8'));}catch{}
   const matches=inFlight.has(message?.player_id),response=await previous.fetch(request,...context);
   let result;try{result=await response.clone().json();}catch{}
   log({event:'superwin_wallet_launch_check',matchesInFlight:matches,operation:['balance','debit','credit'].includes(message?.type)?message.type:'other',currencyEtb:message?.currency==='ETB',result:['OK','ERROR','INSUFFICIENT_FUNDS'].includes(result?.status)?result.status:'other'});
   return response;
  }
  return previous.fetch(request,...context);
 }};
}
