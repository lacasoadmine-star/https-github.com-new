// Apply to the currently deployed v175 module tree, never to the latest
// draft. Bindings, per-account identities and payment authorization are external.
import {creditDelivery} from './confirmed-rounds.mjs';
export function build(modules) {
 const next={...modules};
 const revision='settled-20261219-r4';
 function change(name,from,to) {
  const text=next[name];
  if(!text||text.split(from).length!==2)throw Error('Inspect '+name+' before updating '+from.slice(0,30));
  next[name]=text.replace(from,()=>to);
 }
 const main='worker.mjs',receipt='play-receipt.mjs',scoped='scoped-receipt.mjs',backend='wallet-backend.mjs';
 next['wallet-delivery.mjs']=creditDelivery(next['wallet-delivery.mjs']);
 change(main,'import {walletDelivery}', 'import {walletDelivery,keepDelivery}');
 change(main,'await walletDelivery(env,request)', 'await walletDelivery(env,request,undefined,ctx)');
 change(main,'try{return await walletBackend(env,path,request);}',`try{
    const result=walletBackend(env,path,request);
    return await (request.method==='POST'&&['/api/wallet/callback/credit','/api/official/callback/credit'].includes(path)
      ?keepDelivery(ctx,result):result);
   }`);
 // A timeout is not a financial result. Retain a verified credit until the
 // actual wallet responds. Preserve the health probe and browser budgets.
 change(backend,"signal:AbortSignal.timeout(path==='/health'?4000:7500)",
  "signal:AbortSignal.timeout(path==='/health'?4000:path==='/api/csa/wallet'||path.endsWith('/callback/credit')?15000:7500)");
 change(main,"if(data.demo===true||","if(data.game_id!=null&&String(data.game_id)!==g.game_id)throw new ProviderError('PROVIDER_SESSION_INVALID',502);\n  if(data.demo===true||");
 // A failed read must not send a player to a different game or repeat a POST.
 change('launch-retry.mjs',"console.warn({event:'csa_play_recoverable',code,status});",`if(code==='PLAY_SESSION_EXPIRED')return null;
  if(resume&&status>=500)return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Check game connection</title><h1>Connection interrupted</h1><p>We could not check your game session.</p><a href="'+escape(path)+'">Check again</a> · <a href="/?view=games">Games</a></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'self'"}});
  console.warn({event:'csa_play_recoverable',code,status});`);
 // Leave the AEAD lifetime at one hour. Successful heartbeats issue a new
 // one-hour receipt capped by the backend grant. Never extend a selector
 // by writing an old id when a later request has already opened a new game.
 change(receipt,"value.exp<=now||value.exp-value.iat>ttl","value.exp<=now||value.exp<=value.iat||value.exp-value.iat>ttl");
 change(main,"for(let attempt=0;attempt<2;attempt++){","for(let attempt=0;attempt<2;attempt++){\n   if(attempt)await new Promise(resolve=>setTimeout(resolve,40+Math.floor(Math.random()*80)));");
 next[scoped]=next[scoped].replaceAll("+attributes+'; Max-Age=3600'",'+attributes');
 // A shared delivery must agree with the provider's signed transaction.
 // Reuse the same key on the single upstream request and every retry.
 change('wallet-delivery.mjs',"  const retain=job=>",`  const supplied=request.headers.get('idempotency-key');
  if(supplied!==null&&supplied!==body.transaction_id)return reject;
  const retain=job=>`);
 change('wallet-delivery.mjs','async function forward(env,request,send,kind){',creditTransport.toString()+'\nasync function forward(env,request,send,kind){');
 change('wallet-delivery.mjs',"const deliver=()=>forward(env,new Request(request.url,{method:'POST',headers:request.headers,body:bytes}),send,kind);",
  `const deliver=()=>{
   const headers=new Headers(request.headers);
   if(body.type!=='balance'&&typeof body.transaction_id==='string'&&/^[!-~]{1,256}$/.test(body.transaction_id))headers.set('idempotency-key',body.transaction_id);
   const upstream=kind==='credit'&&body.amount>0&&headers.get('idempotency-key')===body.transaction_id
    ?(env,path,first)=>creditTransport(env,path,first,send,bytes):send;
   return forward(env,new Request(request.url,{method:'POST',headers,body:bytes}),upstream,kind);
  };`);
 // Read the versioned client assets without changing other panels.
 const packed=next['assets.mjs'],assets=JSON.parse(packed.slice('export const assets='.length,-2));
 const panel='dashboard-live.mjs';
 // Honor the timestamp of the verified feed across tabs and midnight.
 next[panel]=assets[panel].body;
 change(panel,'const current=++sequence,wanted=period,wantedOrder=order,stored=cache.get(key);',`const current=++sequence,wanted=period,wantedOrder=order;
  const slot=t=>new Date(t+10800000).toISOString().slice(0,wanted==='day'?10:7);
  const usable=t=>Number.isFinite(t)&&slot(t)===slot(Date.now())&&Date.now()-t<90000&&t<=Date.now()+5000;
  const saved=cache.get(key),stored=usable(saved?.at)?saved:null;`);
 change(panel,"(wantedOrder==='recent'&&data.order!=='recent')","(data.order||'biggest')!==wantedOrder");
 change(panel,"const at=Date.now(),message=rows.length?",`const at=Date.parse(data.updated_at);
   if(!usable(at)||rows.length!==data.winners.length||rows.some(r=>slot(Date.parse(r.played_at))!==slot(at)||Date.parse(r.played_at)>at))throw Error('WINNERS_INVALID');
   const message=rows.length?`);
 change(panel,"if(disposed||current!==sequence)return;status.textContent=stored?",`if(disposed||current!==sequence)return;
   const retained=usable(stored?.at);
   if(!retained)paint();
   status.textContent=retained?`);
 change(panel,'Date.now()-stored.at<60000',"Date.now()-stored.at<(order==='recent'?15000:30000)");
 change(panel,'60000+Math.floor(Math.random()*15000)','20000+Math.floor(Math.random()*3000)');
 // Only public, read-only winner requests are shared or retried. A tab
 // switch never cancels a different in-flight view. Sequence guards keep
 // the latest selection authoritative, even if an earlier response is late.
 change(panel,'async function load(force=false){',
  'const publicReads=('+winnerReads.toString()+')();\n async function load(force=false){');
 change(panel,'controller?.abort();controller=null;pendingPeriod=null;paint(stored?.rows);','controller=null;pendingPeriod=null;paint(stored?.rows);');
 change(panel,'const active=new AbortController();controller=active;pendingPeriod=key;const timer=setTimeout(()=>active.abort(),7000);',
  'controller=true;pendingPeriod=key;');
 change(panel,`const response=await fetch('/api/csa/winners?period='+wanted+(wantedOrder==='recent'?'&order=recent':''),{credentials:'omit',cache:'no-store',signal:active.signal});if(!response.ok)throw Error('WINNERS_UNAVAILABLE');
   const data=await response.json();`,`const data=await publicReads.get(wanted,wantedOrder);`);
 change(panel,'finally{clearTimeout(timer);if(!disposed&&current===sequence)','finally{if(!disposed&&current===sequence)');
 change(panel,'disposed=true;sequence++;controller?.abort();','disposed=true;sequence++;publicReads.close();');
 assets[panel].body=next[panel];delete next[panel];
 for(const name of ['dashboard-catalogue.mjs','dashboard-r3.mjs','catalogue-controls.mjs','catalogue-play.mjs']){
  assets[name].body=assets[name].body.replace(/(dashboard-(?:live|catalogue)\.mjs\?v=)direct-play-20261214-r1/g,'$1'+revision);
 }
 next['assets.mjs']='export const assets='+JSON.stringify(assets)+';\n';
 for(const name of [main,'dashboard-patch.mjs'])next[name]=next[name].replace(/(catalogue-(?:controls|play)\.mjs\?v=)direct-play-20261214-r1/g,'$1'+revision);
 change(backend,"if(valid()&&ctx?.waitUntil)ctx.waitUntil(entry.job);\n  else await entry.job;",
  "if(ctx?.waitUntil)ctx.waitUntil(entry.job);\n  if(!valid()||!ctx?.waitUntil)await entry.job;");
 change(backend,'signal:AbortSignal.timeout(4500)','signal:AbortSignal.timeout(12000)');
 change(backend,'const recorded=Number.isFinite(updated)?Math.min(now(),updated):at;',`if(!Number.isFinite(updated)||updated>now()+5000||winners.some(w=>bucket(Date.parse(w.played_at))!==periodId||Date.parse(w.played_at)>updated))throw Error('WINNERS_INVALID');
   const recorded=updated;`);
 // Restrict the configured live binding to its one reviewed HTTPS origin.
 change(backend,"if(!['/health','/api/csa/wallet',","if(!['/health','/api/csa/settlement-status','/api/csa/wallet',");
 change(backend,"if(env.CSA_WALLET?.handle)",`if(env.PLAYER_ORIGIN==='https://superwin-player.apdiy61.workers.dev'&&(env.CSA_WALLET||!['https://superwin-csa-wallet-runtime-staging.up.railway.app','https://superwin-csa-wallet-runtime-staging.up.railway.app/'].includes(env.CSA_WALLET_ORIGIN)))throw Error('WALLET_ORIGIN_DRIFT');
 if(env.CSA_WALLET?.handle)`);
 change(backend,"if(!['day','month'].includes(period)||!env.CSA_WALLET_ORIGIN",`if(env.PLAYER_ORIGIN==='https://superwin-player.apdiy61.workers.dev'&&!['https://superwin-csa-wallet-runtime-staging.up.railway.app','https://superwin-csa-wallet-runtime-staging.up.railway.app/'].includes(env.CSA_WALLET_ORIGIN))throw Error('WALLET_ORIGIN_DRIFT');
 if(!['day','month'].includes(period)||!env.CSA_WALLET_ORIGIN`);
 change(main,'if(path===WALLET){',`if(path==='/api/csa/settlement-status'){
     if(request.method!=='POST')return json({status:'UNVERIFIED'},405);
     try{return await walletBackend(env,path,request);}catch{return json({status:'UNVERIFIED'},202);}
    }
    if(path===WALLET){`);
 change(main,"return json(await walletDelivery(env,request,undefined,ctx));",`const body=await walletDelivery(env,request,undefined,ctx);
     const reply=json(body,body.status==='PENDING'||body.status==='UNVERIFIED'?202:200);
     if(reply.status===202)reply.headers.set('retry-after','2');
     return reply;`);
 change('wallet-delivery.mjs','if(!r.ok){note(\'upstream_http\',kind);return reject;}',`if(!r.ok){note('upstream_http',kind);return kind==='credit'&&env.CSA_WALLET_ORIGIN&&r.status>=500?{status:'UNVERIFIED'}:reject;}`);
 change('wallet-delivery.mjs','const b=await r.json();',`const b=await r.json();
  if(kind==='credit'&&['PENDING','UNVERIFIED'].includes(b?.status))return {status:b.status};`);
 change('wallet-delivery.mjs',"catch{note('unconfirmed',kind);return reject;}",`catch{note('unconfirmed',kind);return kind==='credit'&&env.CSA_WALLET_ORIGIN?{status:'UNVERIFIED'}:reject;}`);
 change(main,"!['period','order'].includes(k)","!['period','order','offset','limit'].includes(k)");
 change(main,"let data;try{data=await readCachedWinnerFeed",`const start=url.searchParams.get('offset')??'0',take=url.searchParams.get('limit')??'10';
     if(!/^(?:[0-9]|10)$/.test(start)||!/^(?:[1-9]|10)$/.test(take))return json({error:'INVALID_PAGE'},400);
     let data;try{data=await readCachedWinnerFeed`);
 change(main,"...order==='recent'?{order}:{},winners,...(data.updated_at?",`...order==='recent'?{order}:{},winners:winners.slice(+start,+start + +take),
      ...url.searchParams.has('offset')||url.searchParams.has('limit')?{total:winners.length,next_offset:+start + +take<winners.length?+start + +take:null}:{},...(data.updated_at?`);
 return next;
}

export function winnerReads(fetcher=fetch,budget=7000){
 const jobs=new Map();
 return {
  get(period,order){
   if(!['day','month'].includes(period)||!['biggest','recent'].includes(order))throw Error('WINNERS_INVALID');
   const path='/api/csa/winners?period='+period+(order==='recent'?'&order=recent':'');
   if(jobs.has(path))return jobs.get(path).read;
   const active=new AbortController(),timer=setTimeout(()=>active.abort(),budget);
   const read=(async()=>{
    for(let n=0;n<2;n++){
     if(n)await new Promise(resolve=>setTimeout(resolve,60+Math.floor(Math.random()*140)));
     if(active.signal.aborted)throw Error('WINNERS_UNAVAILABLE');
     let response;
     try{response=await fetcher(path,{credentials:'omit',cache:'no-store',signal:active.signal});}
     catch(error){if(n||active.signal.aborted)throw error;continue;}
     if(response.ok)return await response.json();
     if(![502,503,504].includes(response.status)||n)throw Error('WINNERS_UNAVAILABLE');
     void response.body?.cancel().catch(()=>{});
    }
    throw Error('WINNERS_UNAVAILABLE');
   })().finally(()=>{clearTimeout(timer);jobs.delete(path);});
   jobs.set(path,{active,read});
   return read;
  },
  close(){for(const {active} of jobs.values())active.abort();}
 };
}

// Invoke only inside the original verified positive-credit job. The two
// attempts have one identity, signature, database receipt and response.
// A signed wallet decision is final. Only lost transport is recoverable here.
export async function creditTransport(env,path,first,send,bytes){
 const headers=new Headers(first.headers),url=first.url;
 for(let n=0;n<2;n++){
  if(n){
   await new Promise(resolve=>setTimeout(resolve,65+Math.floor(Math.random()*125)));
   if(Math.abs(Date.now()/1000-Number(headers.get('x-csa-timestamp')))>59)throw Error('DELIVERY_WINDOW_EXPIRED');
  }
  const req=n?new Request(url,{method:'POST',headers:new Headers(headers),body:bytes}):first;
  try{
   const response=await send(env,path,req);
   if(!response.ok){
    if(n||![502,503,504].includes(response.status))return response;
    void response.body?.cancel().catch(()=>{});
    continue;
   }
   // Reading the transport is part of delivery. Preserve every byte of
   // a completed wallet decision for the existing response validator.
   const raw=await response.arrayBuffer();
   if(env.CSA_WALLET_ORIGIN&&response.status===200){
    const b=JSON.parse(new TextDecoder().decode(raw));
    if(b.status==='OK'){
     const offered=response.headers.get('x-sw-credit-proof')||'';
     const prefix=new TextEncoder().encode('sw-verified-credit-v1\n'+String(b.balance)+'\n');
     const data=new Uint8Array(prefix.length+bytes.length);data.set(prefix);data.set(bytes,prefix.length);
     const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.CSA_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
     if(!/^[a-f0-9]{64}$/.test(offered)||!await crypto.subtle.verify('HMAC',key,Uint8Array.from(offered.match(/../g),v=>parseInt(v,16)),data)){
      return Response.json({status:'UNVERIFIED'},{status:202});
     }
    }
   }
   return new Response(raw,{status:response.status,headers:{'content-type':'application/json'}});
  }catch(error){if(n)throw error;}
 }
 throw Error('DELIVERY_UNCONFIRMED');
}
