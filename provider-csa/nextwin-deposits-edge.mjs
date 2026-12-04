const PREFIX='/api/csa/deposits/';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
export function depositRoute(path){
 if(!path.startsWith(PREFIX))return null;
 const suffix=path.slice(PREFIX.length);
 return /^(?:config|readiness|intents|intents\/[a-f0-9-]{36}(?:\/verify)?|telegram\/(?:link|status|webhook))$/.test(suffix)?'/api/deposits/'+suffix:null;
}
export function installNextwin(previous,{guard,assets={}}){
 return {...previous,async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname,target=depositRoute(path);
  if(target){
   const callback=target==='/api/deposits/telegram/webhook';
   if(!['GET','POST'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
   if(!callback&&env.SECURITY_ENFORCE==='true'){
    const checked=await guard(request,env);if(checked.status!==204)return checked;
   }
   // The destination belongs to this existing service; it is never supplied by a browser.
   let destination;try{destination=new URL(target,env.CSA_WALLET_ORIGIN);
    if(destination.origin!=='https://superwin-csa-wallet-runtime-staging.up.railway.app')throw Error();
   }catch{return json({error:'PAYMENT_BACKEND_UNAVAILABLE'},503);}
   if(url.search)return json({error:'INVALID_QUERY'},400);
   const headers=new Headers();
   for(const name of ['cookie','origin','content-type','content-length','x-telegram-bot-api-secret-token']){
    if(request.headers.has(name))headers.set(name,request.headers.get(name));
   }
   if(callback){headers.delete('cookie');headers.delete('origin');}
   try{
    const init={method:request.method,headers,redirect:'error',signal:AbortSignal.timeout(22000)};
    if(request.method==='POST')init.body=request.body;
    const response=await fetch(destination,init);
    if(!response.headers.get('content-type')?.includes('application/json'))return json({error:'PAYMENT_BACKEND_UNAVAILABLE'},503);
    return new Response(response.body,{status:response.status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
   }catch{return json({error:'PAYMENT_BACKEND_UNAVAILABLE'},503);}
  }
  if(path.startsWith(PREFIX))return json({error:'NOT_FOUND'},404);
  const asset=assets[path];
  if(asset){
   if(!['GET','HEAD'].includes(request.method))return json({error:'METHOD_NOT_ALLOWED'},405);
   return new Response(request.method==='HEAD'?null:asset.body,{headers:{'content-type':asset.type,'cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
  }
  const response=await previous.fetch(request,env,ctx);
  if(path!=='/_csa/presentation'||url.searchParams.get('path')!=='/'||request.method!=='POST'||!response.ok||!response.headers.get('content-type')?.includes('text/html'))return response;
  const source=await response.text(),headers=new Headers(response.headers);
  for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
  headers.set('cache-control','no-store');headers.set('x-nextwin-deposits-release','20261204-r1');
  const addition='<link rel="icon" type="image/svg+xml" href="/csa-assets-r3/nextwin-icon-20261204.svg"><script type="module" src="/csa-assets-r3/nextwin-deposits-20261204.mjs"></script>';
  return new Response(source.replace(/<title>[\s\S]*?<\/title>/i,'<title>Nextwin.bet</title>').replace('</head>',addition+'</head>'),{status:response.status,headers});
 }};
}
