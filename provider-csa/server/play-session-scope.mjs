import {createHash} from 'node:crypto';
import {readBody} from './contract.mjs';
import {BalanceQueueError} from './fair-balance-queue.mjs';
import {withWalletConnectionPool} from './balance-snapshot.mjs';

const playId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const playActions = new Set(['create','open','heartbeat','end']);
const playingOwner = `
  SELECT player_id, state
  FROM sw_csa.play_sessions
  WHERE provider_player_id=$1 AND account_id=$2 AND currency='ETB'
`;

// This mapping is used only for queue admission. The existing wallet handler
// still authenticates and authorises the actual callback.
export function createCallbackAffinity({pool,accountId,now=Date.now}) {
  const cache=new Map(),pending=new Map(),maxEntries=4096;
  return async providerId=>{
    // The stable ID itself is already the queue key for this account.
    if(/^zplay_[a-f0-9]{48}$/.test(providerId))return {key:providerId,ended:false};
    const cached=cache.get(providerId);
    if(cached?.until>now())return cached.value;
    if(pending.has(providerId))return pending.get(providerId);
    if(pending.size>=8)return null;
    const lookup=(async()=>{
      try{
        const {rows}=await pool.query({text:playingOwner,values:[providerId,accountId],query_timeout:250});
        const row=rows.length===1?rows[0]:null;
        const value=typeof row?.player_id==='string'&&row.player_id
          ? {key:row.player_id,ended:row.state==='ended'}:null;
        cache.delete(providerId);
        if(cache.size>=maxEntries)cache.delete(cache.keys().next().value);
        cache.set(providerId,{value,until:now()+(value?.ended?60000:5000)});
        return value;
      }catch{return null;}
    })();
    pending.set(providerId,lookup);
    try{return await lookup;}finally{pending.delete(providerId);}
  };
}

const renew = `
 WITH eligible AS (
  SELECT p.id,s.expires AS renewed
  FROM sw_csa.play_sessions p
  JOIN sw_rebuild.users u ON u.id=p.user_id AND u.status='active' AND u.role='player'
  JOIN sw_rebuild.sessions s ON s.user_id=p.user_id
   AND (p.auth_hash=s.token OR p.auth_hash=encode(sha256(convert_to(s.token,'UTF8')),'hex'))
  WHERE p.id=$1::uuid AND p.account_id=$2 AND p.currency='ETB' AND p.state='active'
   AND s.token=ANY($3::text[]) AND s.expires>p.expires
   AND p.expires>$4::bigint AND p.expires<=$4::bigint+120000
  ORDER BY s.expires DESC LIMIT 1 FOR UPDATE OF p SKIP LOCKED
 )
 UPDATE sw_csa.play_sessions p SET expires=e.renewed
 FROM eligible e WHERE p.id=e.id AND p.state='active' AND p.expires<e.renewed
 RETURNING p.expires::text
`;

// Opening new games cannot occupy the database connections reserved for
// players already in a game. The existing handler still validates the cookie,
// grant, origin and every transition. Admission runs each operation once.
export function createPlaySessionAdmission({launch,active,connectionString,observe,rejected}) {
  return async (action,token,operation)=>{
    const lane=action==='create'||action==='open'?launch:active;
    const started=performance.now();
    try{
      return await lane.queue.run(token,()=>withWalletConnectionPool(lane.pool,connectionString,operation));
    }catch(error){
      if(!(error instanceof BalanceQueueError))throw error;
      rejected?.(action);
      return Response.json({error:'PLAY_SESSION_UNAVAILABLE'},{status:503,headers:{'cache-control':'private, no-store'}});
    }finally{
      observe?.(action,performance.now()-started);
    }
  };
}

export function withActivePlayRenewal(original,{pool,accountId,admit,blocked,now=Date.now,log=event=>console.info(JSON.stringify(event))}) {
  let logged=false;
  const checking=new Map();
  // Only identical, simultaneous checks can share the result. A close/open
  // invalidates any in-flight check before the next check enters the queue.
  async function checked(request,body,token,operation){
    if(!admit||!playActions.has(body?.action))return operation();
    const run=()=>admit(body.action,token,operation);
    if(typeof body.id!=='string'||!playId.test(body.id))return run();
    const key=createHash('sha256').update(token+':'+body.id.toLowerCase()).digest('hex');
    if(body.action!=='heartbeat'){checking.delete(key);return run();}
    const headers=[...request.headers].filter(([k])=>!['traceparent','tracestate','cf-ray','x-railway-request-id'].includes(k));
    const fingerprint=createHash('sha256').update(JSON.stringify([request.url,headers,body])).digest('hex');
    let entry=checking.get(key);
    if(entry?.fingerprint!==fingerprint){
      if(checking.size>=4096)return run();
      const promise=run().then(async r=>({status:r.status,statusText:r.statusText,
        headers:r.headers,body:r.body?await r.arrayBuffer():null}));
      entry={fingerprint,promise};
      checking.set(key,entry);
      const clear=()=>{if(checking.get(key)===entry)checking.delete(key);};
      promise.then(clear,clear);
    }
    const reply=await entry.promise;
    return new Response(reply.body,reply);
  }
  return async request=>{
    const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(request.method!=='POST'||!token||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return original(request);
    let forwarded=request,body;
    try{
      const raw=await readBody(request);
      forwarded=new Request(request,{body:new Uint8Array(raw)});
      body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    }catch{
      if(request.bodyUsed&&forwarded===request)return Response.json({error:'INVALID_PLAY_REQUEST'},{status:400});
    }
    if(body?.action==='create'&&blocked?.(body.game_id)){
      return Response.json({error:'GAME_UNAVAILABLE'},{status:409,headers:{'cache-control':'private, no-store'}});
    }
    const operation=()=>original(forwarded);
    const response=await checked(request,body,token,operation);
    if(!response.ok||body?.action!=='heartbeat'||typeof body.id!=='string'||!playId.test(body.id))return response;
    try{
      const reply=await response.clone().json(),at=now(),expires=Number(reply.expires);
      if(reply.active!==true||!Number.isSafeInteger(expires)||expires<=at||expires>at+120000)return response;
      const hashed=createHash('sha256').update(token).digest('hex');
      const result=await pool.query({text:renew,values:[body.id,accountId,[token,hashed],at],query_timeout:400});
      const refreshed=Number(result.rows[0]?.expires);
      if(!Number.isSafeInteger(refreshed)||refreshed<=expires)return response;
      if(!logged){logged=true;try{log({event:'csa_active_heartbeat_renewed',sameGrant:true,financialWrites:0});}catch{}}
      const headers=new Headers(response.headers);headers.delete('content-length');headers.delete('content-encoding');headers.delete('etag');
      return Response.json({...reply,expires:refreshed},{status:response.status,headers});
    }catch{return response;}
  };
}
