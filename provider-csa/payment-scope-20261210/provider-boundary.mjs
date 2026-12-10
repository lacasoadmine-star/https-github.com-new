export function installPaymentScopeBoundary(previous,client,{fetcher=fetch}={}){
 const origins=new Set(['https://superwinn.net','https://nextwin.superwinn.net','https://superwin-player.apdiy61.workers.dev']);
 const json=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 return {...previous,async fetch(request,env,ctx){
  const u=new URL(request.url),path=u.pathname;
  if(path==='/csa-assets-r3/payment-terms.mjs'&&request.method==='GET')return new Response(client,{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'public, max-age=300','x-content-type-options':'nosniff'}});
  if(path==='/api/csa/payment-scope'){
   if(!origins.has(u.origin))return json('NOT_FOUND',404);
   if(!['GET','POST'].includes(request.method))return json('METHOD_NOT_ALLOWED',405);
   if(u.search&&(request.method!=='GET'||[...u.searchParams.keys()].some(k=>k!=='after')||u.searchParams.getAll('after').length!==1||(u.searchParams.get('after')||'').length>128)||request.method==='POST'&&request.headers.get('origin')!==u.origin)return json('ORIGIN_NOT_ALLOWED',403);
   try{
    const gh=new Headers(request.headers);gh.set('x-guard-content-length',gh.get('content-length')||'0');gh.delete('content-length');gh.delete('content-encoding');
    const gate=await previous.fetch(new Request('https://gate'+path,{method:request.method,headers:gh}),env,ctx);if(gate.status!==204)return gate;
    let body;if(request.method==='POST'){
     const reader=request.body?.getReader();if(!reader)return json('INVALID_PAYMENT_REQUEST',400);const parts=[];let size=0;try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>8192){await reader.cancel();return json('REQUEST_TOO_LARGE',413);}parts.push(r.value);}}finally{reader.releaseLock();}body=new Uint8Array(size);let at=0;for(const p of parts){body.set(p,at);at+=p.byteLength;}
    }
    const headers=new Headers();for(const k of['cookie','content-type'])if(request.headers.has(k))headers.set(k,request.headers.get(k));headers.set('origin',u.origin);
    const r=await fetcher(new Request('https://superwin-csa-wallet-runtime-staging.up.railway.app/api/payment-scope'+u.search,{method:request.method,headers,body,redirect:'error',signal:AbortSignal.timeout(10000)}));
    if(r.status>=300&&r.status<400)return json('PAYMENT_REQUEST_UNCONFIRMED',503);return new Response(r.body,{status:r.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
   }catch{return json('PAYMENT_REQUEST_UNCONFIRMED',503);}
  }
  const r=await previous.fetch(request,env,ctx);
  if(request.method!=='POST'||path!=='/_csa/presentation'||u.searchParams.get('path')!=='/'||r.status!==200||!r.headers.get('content-type')?.includes('text/html'))return r;
  const text=await r.text();if(!text.includes('/zplay-player-20261119-play-now-r1/player-app.mjs')||text.includes('/assets/agent-reference-v2134.js'))return new Response(text,r);
  const headers=new Headers(r.headers);for(const k of['content-length','content-encoding','etag'])headers.delete(k);headers.set('cache-control','private, no-store');headers.set('x-superwin-payment-scope','agent-channel-90-v1');
  return new Response(text.replace(/<\/head>/i,'<script type="module" src="/csa-assets-r3/payment-terms.mjs?v=agent-channel-90-v1"></script></head>'),{status:r.status,headers});
 }};
}
