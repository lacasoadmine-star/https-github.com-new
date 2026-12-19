// Apply to the reviewed 199 and 44 releases only. No change to game math,
// wallet callbacks, sign-in or the authority to issue or revoke a grant.
export const release = 'games-touch-20261219-r1';
const prior='games-dec15-wait-r2';
function change(code,key,value){
 if(!key||code.split(key).length!==2)throw Error('Unexpected source near '+key.slice(0,58));
 return code.replace(key,()=>value);
}
function span(code,start,end){
 const i=code.indexOf(start),j=code.indexOf(end,i+start.length);
 if(i<0||j<=i||i!==code.lastIndexOf(start))throw Error('Missing span '+start);
 return code.slice(i,j);
}

// Same origin, one unambiguous native login, same title and same grant only.
// No shared overflow path that bypasses suppression when a different login is busy.
export const flights=String.raw`const launches=new WeakMap();
export async function coalesceLaunch(env,request,body,direct,action){
 const cookies=(request.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('sw_session='));
 if(cookies.length!==1||!/^sw_session=[a-f0-9]{64}$/.test(cookies[0]))return action();
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(cookies[0]));
 const login=new URL(request.url).origin+':'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 let players=launches.get(env);
 if(!players){players=new Map();launches.set(env,players);}
 let pending=players.get(login);
 if(!pending){pending=new Map();players.set(login,pending);}
 const key=JSON.stringify([body.game_id,body.play_id??null,body.device||'desktop',direct,body.profile!==undefined]);
 let result=pending.get(key);
 if(!result){
  if(pending.size>=4)return Response.json({error:'PLAY_IN_PROGRESS'},{status:429,headers:{'cache-control':'private, no-store','retry-after':'1'}});
  result=Promise.resolve().then(action).then(async r=>({status:r.status,statusText:r.statusText,headers:[...r.headers],body:await r.arrayBuffer()}));
  pending.set(key,result);
  const done=()=>{
   if(pending.get(key)===result)pending.delete(key);
   if(!pending.size&&players.get(login)===pending)players.delete(login);
  };
  result.then(done,done);
 }
 const r=await result;
 return new Response(r.body.slice(0),r);
}
`;

// CSA documents a definitive LAUNCH_FAILED response. Plain text "502",
// network loss, invalid bodies and success without a URL are ambiguous.
// They must never cause an automatic second POST.
const launch=`let data;
  try{data=await providerRequest(env,'POST','/v1/sessions',payload);}
  catch(error){
   if(error?.launchRejected!==true||request.signal?.aborted)throw error;
   await new Promise(resolve=>setTimeout(resolve,250+Math.floor(Math.random()*200)));
   if(request.signal?.aborted)throw error;
   const {response,lease}=await checkExistingPlay(request,env,b.play_id);
   if(!response.ok||lease?.active!==true||request.signal?.aborted)throw error;
   console.warn({event:'csa_confirmed_launch_retry',attempt:2});
   data=await providerRequest(env,'POST','/v1/sessions',payload,{attempt:2});
  }`;

export function sessionAdapter(code){
 code=change(code,'now=Date.now(),gameRegistration=false','now=Date.now(),gameRegistration=false,attempt=1');

 code=change(code,'readProviderResponse(r,{observe,limit})','readProviderResponse(r,{observe,limit,attempt})');
 code=change(code,'{observe=false,limit=1024*1024}','{observe=false,limit=1024*1024,attempt=1}');
 code=change(code,'body=\'\',size=0,code}',"body='',size=0,code,attempt=1}");
 code=change(code,'attempts:1','attempts:attempt');
 code=code.replaceAll('reportSessionFailure({response,kind:', 'reportSessionFailure({response,attempt,kind:');
 code=change(code,'if(observe)reportSessionFailure({kind:', 'if(observe)reportSessionFailure({attempt,kind:');
 return change(code,'throw new ProviderError(code,response.status);',`const failure=new ProviderError(code,response.status);
  if(observe&&response.status===502&&code==='LAUNCH_FAILED'&&
     /^application\\/json(?:;|$)/i.test(response.headers.get('content-type')||'')&&
     Object.keys(data).length===1&&!response.headers.has('retry-after'))failure.launchRejected=true;
  throw failure;`);
}

// Give a pending public KV read its own lifetime when a search page is closed.
// Only a validated public snapshot is shared. Do not retain private searches.
const listing=`     const front=url.search==='?offset=0&filter=all';
     let c;
     for(let i=0;i<2;i++){
      try{
       const pending=catalog(env);
       try{ctx?.waitUntil?.(pending.then(()=>{},()=>{}));}catch{}
       c=await pending;break;
      }catch(error){
       if(error instanceof ProviderError||request.signal?.aborted||i)throw error;
       console.warn({event:'csa_lobby_lookup_repeated',front});
      }
     }
     const response=json(playableLobby(c,url));
     if(front){try{warmAllTime(env,ctx);}catch{console.warn({event:'csa_public_prefetch_skipped'});}}
     return response;`;

export function publicReads(src){
 const pattern="fetch('/api/csa/lobby?'+key,{credentials:'omit',cache:'no-cache',signal:controller.signal})";
 if(!src.includes(pattern))throw Error('Unexpected lobby request');
 return change(src,pattern,"readLobby('/api/csa/lobby?'+key,controller.signal)")+readLobbySource;
}
const readLobbySource=`
async function readLobby(path,signal){
 const init={credentials:'omit',cache:'no-cache',signal};
 const response=await fetch(path,init);
 if(![502,503,504].includes(response.status)||signal?.aborted||response.headers.has('retry-after'))return response;
 await response.body?.cancel().catch(()=>{});
 await new Promise(resolve=>setTimeout(resolve,100+Math.floor(Math.random()*120)));
 signal?.throwIfAborted();
 return fetch(path,init);
}
`;
export function firstPage(code){
 const req=span(code,"fetch('/api/csa/lobby?offset=0&filter=all'"," : null;");
 return change(code,req,"readLobby('/api/csa/lobby?offset=0&filter=all')")+readLobbySource;
}

export function launchControls(code){
 code=change(code,'button.textContent=label;',"button.textContent=label==='Play · ETB'?'Play Now':label;");
 const old=span(code,'let playInFlight=null;', ' try{sessionStorage.setItem(PENDING_PLAY');
 const next=`let playInFlight=null;
export function beginPlay(path,source=null){
 if(!permitted(path))return Promise.reject(Error('Select a game from Games.'));
 if(playInFlight){
  const previous=playInFlight.source;
  const dismissed=previous&&(!previous.isConnected||previous.closest('dialog:not([open])'));
  if(playInFlight.path===path){
   if(dismissed&&source)playInFlight.source=source;
   return playInFlight.job;
  }
  if(!dismissed)return Promise.resolve(false);
  // A late result for a dismissed sheet cannot take over a new selection.
  playInFlight=null;
 }
 const ticket={path,source};
 playInFlight=ticket;
 ticket.job=launchPlay(path,ticket).catch(error=>{
  if(playInFlight===ticket)playInFlight=null;
  throw error;
 });
 return ticket.job;
}
async function launchPlay(path,ticket){
`;
 code=change(code,old,next);
 code=change(code,'  const data=await response.json();',`  const data=await response.json();
  if(ticket!==playInFlight)return false;
  if(ticket.source&&(!ticket.source.isConnected||ticket.source.closest('dialog:not([open])'))){
   playInFlight=null;
   try{sessionStorage.removeItem(PENDING_PLAY);}catch{}
   return false;
  }`);
 code=change(code,'}catch(error){try{sessionStorage.removeItem(PENDING_PLAY);}', '}catch(error){if(ticket!==playInFlight)return false;try{sessionStorage.removeItem(PENDING_PLAY);}');
 code=change(code,"if(!response.ok)throw Error('PLAY_NOT_OPENED');",`if(!response.ok){
   const problem=Error('The game did not open. Please try Play again.');
   problem.gateway=response.status===502&&data?.error==='PROVIDER_GATEWAY_UNAVAILABLE';
   throw problem;
  }`);
 code=change(code,"  try{await beginPlay(new URL(link.href,location.href).pathname);}",`  try{if(await beginPlay(new URL(link.href,location.href).pathname,link)===false){
    delete link.dataset.launching;link.removeAttribute('aria-busy');
  }}`);
 code=change(code,"   if(control){control.disabled=false;control.removeAttribute('aria-busy');}",`   if(control){control.disabled=false;control.removeAttribute('aria-busy');
    if(control.dataset.swOriginal){control.textContent=control.dataset.swOriginal;delete control.dataset.swOriginal;control.removeAttribute('title');}
   }`);
 return change(code,`  try{await beginPlay(path);}
  catch{button.title='The game did not open. Please try Play again.';delete form.dataset.swSubmitting;button.disabled=false;button.removeAttribute('aria-busy');}`,`  const restore=()=>{delete form.dataset.swSubmitting;button.disabled=false;button.removeAttribute('aria-busy');};
  if(button.dataset.swOriginal){button.textContent=button.dataset.swOriginal;button.removeAttribute('title');}
  try{if(await beginPlay(path,form)===false)restore();}
  catch(error){
   button.dataset.swOriginal=button.dataset.swOriginal||button.textContent;
   button.textContent='Try again';
   button.title=error.gateway?'Studio connection interrupted. Tap to try again.':'The game did not open. Try again.';
   if(error.gateway)setTimeout(restore,900);else restore();
  }`);
}

export function studio199(live){
 const out={...live};
 for(const path of ['worker.mjs','dashboard-patch.mjs','guest-play-entry-20261212/wrapper.mjs','play-shell.mjs']){
  if(!out[path].includes(prior))throw Error('Unexpected release '+path);
  out[path]=out[path].replaceAll(prior,release);
 }
 let src=out['worker.mjs'];
 src=change(src,"const data=await providerRequest(env,'POST','/v1/sessions',payload);",launch);
 src=change(src,span(src,"     const front=url.search==='?offset=0&filter=all';","\n    }\n    if(request.method==='GET'&&path==='/api/csa/winners')"),listing);
 src=change(src,'   }catch(e){return json({error:e instanceof ProviderError?',`   }catch(e){
    if(path==='/api/csa/lobby'&&!(e instanceof ProviderError))console.warn({event:'csa_lobby_read_failed',reason:request.signal?.aborted?'cancelled':e?.name==='TypeError'?'type':e?.name==='SyntaxError'?'syntax':'read'});
    return json({error:e instanceof ProviderError?`);
 out['worker.mjs']=src;
 if(!out['launch-coalescing.mjs'].includes('if(pending.size>=256)return action();'))throw Error('Unexpected coalescer');
 out['launch-coalescing.mjs']=flights;
 out['api.mjs']=sessionAdapter(out['api.mjs']);
 const prefix='export const assets=',text=out['assets.mjs'];
 if(!text.startsWith(prefix)||!text.endsWith(';\n'))throw Error('Unexpected assets');
 const assets=JSON.parse(text.slice(prefix.length,-2));
 for(const [name,asset] of Object.entries(assets)){
  if(!/\.(html|mjs)$/.test(name))continue;
  let body=asset.body.replaceAll(prior,release);
  if(name==='preferences.mjs')body=launchControls(body);
  if(name==='catalogue-first-page.mjs')body=firstPage(body);
  if(name==='dashboard-catalogue.mjs')body=publicReads(body);
  asset.body=body;
 }
 out['assets.mjs']=prefix+JSON.stringify(assets)+';\n';
 return out;
}

const css=`
/* The reference sheet at 360px has a 327px image, a 40px action,
   and a 0.36s opening transition. Keep the base desktop and portrait modes. */
.sw-panel .sw-promo-dec15{margin:12px 0;color:inherit}
.sw-panel .sw-promo-dec15 img{display:block;max-width:100%;height:auto;max-height:48dvh;object-fit:contain;margin:auto;border-radius:10px}
.sw-panel .sw-promo-dec15 figcaption{font-size:12px;text-align:center;padding:6px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-footer:has(.csa-winner-refresh[hidden]){display:none}
html[data-sw-dashboard] #zplay-live-catalog .csa-winners[data-delayed] .csa-winner-footer{display:flex}
html[data-sw-dashboard] #zplay-live-catalog .csa-winners[data-delayed] .csa-winner-status{display:block!important;font-size:12px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry{display:flex;align-items:stretch;min-width:0;border-radius:14px;background:#172b3c;overflow:hidden}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry .csa-winner-card{flex:1;min-width:0;gap:8px;border-radius:0;touch-action:manipulation}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry .csa-share{align-self:stretch;flex:0 0 38px;min-height:44px;border:none;background:none;color:#dfe9ef;display:grid;align-items:start;justify-items:center;padding:10px 4px}
html[data-sw-dashboard] #zplay-live-catalog .csa-winner-copy{overflow:visible;overflow-wrap:anywhere;min-width:0}
@media(max-width:699px){
 html[data-sw-dashboard] #root#root#root#root #zplay-live-catalog[data-card-layout=landscape] .restored-catalog-grid{padding-inline:3vw!important;gap:2vw!important;grid-template-columns:repeat(2,minmax(0,1fr))!important}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-heading{padding:4px 4vw;gap:4px;flex-wrap:wrap}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-label{font-size:13px!important;flex:1;min-width:86px}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-order{font-size:12px;max-width:40%;height:38px;min-height:38px;padding:4px 8px}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-description{order:4;flex-basis:100%;font-size:11px;line-height:1.25;overflow-wrap:anywhere}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-rail{min-height:74px;padding:0 5vw;gap:8px}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-entry{flex-basis:max(78%,min(245px,100%));max-width:100%}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-card{padding:7px;min-height:74px;height:auto}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-card>img{width:34%;height:60px;flex-shrink:1;min-width:0;object-fit:cover;border-radius:9px}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-copy{gap:3px;flex:1 0 110px}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-time{font-size:10.5px!important;line-height:1.3}
 html[data-sw-dashboard] #zplay-live-catalog .csa-winner-copy strong{white-space:normal;overflow-wrap:anywhere;line-height:1.22}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release]{box-sizing:border-box!important;position:fixed!important;inset:auto 0 0!important;margin:0!important;padding:0!important;width:100%!important;max-width:none!important;height:auto!important;max-height:94dvh!important;border:0!important;border-radius:18px 18px 0 0!important;overflow:hidden!important;background:#0c1929!important;color:#edf5fa!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open]::backdrop{background:rgba(0,0,0,.67)}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-panel{width:100%!important;max-height:94dvh;box-sizing:border-box;display:flex!important;flex-direction:column;padding:0!important;gap:0!important;overflow:hidden}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-header{display:flex!important;position:relative!important;align-items:center;height:55px!important;min-height:55px!important;box-sizing:border-box;gap:4px;padding:10px 4px 0 4vw!important;background:#0c1929!important;border-bottom:1px solid #1b2c3d}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-handle{position:absolute;top:12px;left:50%;transform:translateX(-50%);height:3px;width:43px;border-radius:4px;background:#3c4651!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-title{font:600 13px/1.3 Arial,sans-serif!important;flex:1;min-width:0;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-close{flex:0 0 44px;position:static!important;margin:0;padding:0;width:44px!important;height:44px!important;min-height:44px!important;font:24px Arial!important;background:none!important;color:#e2ebf3!important;border:none!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-content{min-height:0;overflow:auto!important;overscroll-behavior:contain;display:flex!important;flex-direction:column;gap:0!important;padding:14px 5.2vw max(20px,env(safe-area-inset-bottom)) 4vw!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-content>*{flex-shrink:0}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-card-layout=landscape] .restored-sheet-art{width:100%!important;max-width:100%!important;aspect-ratio:327/220!important;margin:0!important;height:auto!important;min-height:0!important;max-height:max(70px,calc(94dvh - 226px))!important;overflow:hidden;border-radius:12px}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-preferences{width:100%!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:4vw!important;margin:16px 0 0!important;padding:0!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-preferences button{display:flex;align-items:center;justify-content:center;gap:6px;min-width:0!important;height:40px!important;min-height:40px!important;padding:0 5px!important;border:none!important;border-radius:6px;background:#192635!important;color:white!important;font-size:13px}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-preferences button[aria-pressed=true]{color:#51dd80!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-actions{position:static!important;margin:28px 0 0!important;display:block!important;width:100%;padding:0!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .sw-launch-form>.restored-sheet-play{box-sizing:border-box!important;min-height:40px!important;height:40px!important;padding:0!important;margin:0!important;background:#31c45b!important;color:#fff!important;font:600 13px/1.25 Arial,sans-serif!important;letter-spacing:.3px;transition:none!important}
 html[data-sw-dashboard] #zplay-game-detail-sheet button{touch-action:manipulation}
 html[data-sw-dashboard] .sw-launch-form button[aria-busy=true]{filter:brightness(.85)}
}
@media(max-width:699px) and (max-height:490px){
 html[data-sw-dashboard] #zplay-game-detail-sheet[open] .restored-sheet-art img.restored-game-cover{object-fit:contain!important}
}
@media(max-width:699px) and (prefers-reduced-motion:no-preference){
 html[data-sw-dashboard] #zplay-game-detail-sheet[open][data-catalog-release]{animation:swGameOpen .36s cubic-bezier(.2,.72,.2,1) both!important}
 @keyframes swGameOpen{from{transform:translateY(100%)}to{transform:translateY(0)}}
}
`;
const encoded=code=>JSON.stringify(code).slice(1,-1);

export function edge44(live,dec15){
 let src=live['worker.mjs'];
 const promo=s=>span(s,"    sheet('Promotions',",'sw-promo-grid');
 const original=promo(dec15['worker.mjs']);
 if(!original.includes('News & offers'))throw Error('Unknown December promotion');
 const current=promo(src);
 const terms=span(current,'<p style=', '</p>')+'</p>';
 src=change(src,current,original);
 const photo=span(src,"    const photo=one('.csa-daily-promotion-image:not([hidden])');","  // Forward only explicit selections.");
 src=change(src,photo,encoded(`    const photo=document.createElement('img');
    const figure=document.createElement('figure');
    const caption=document.createElement('figcaption');
    figure.className='sw-promo-dec15';caption.textContent='15 December 2026';
    photo.alt='Superwin promotion for 15 December 2026';
    photo.addEventListener('error',()=>figure.remove(),{once:true});
    photo.src='/telegram/promotion/2026-12-15.jpg';
    figure.append(photo,caption);
    one('.sw-promo-hero',dialog).after(figure);
  }

`));
 const grid=encoded('<div class="sw-promo-grid">');
 src=change(src,grid,'<details><summary>5% daily cashback</summary>'+terms+'</details>'+grid);
 src=change(src,`button('promotions','Superwin promotions','news')`,`button('promotions','5% daily cashback','news')`);
 src=change(src,'  document.head.append(style);',encoded('  style.textContent+='+JSON.stringify(css)+';\n')+'  document.head.append(style);');
 src=change(src,span(src,"   const panel=root.querySelector('.csa-winners');","  const one = (selector, parent = document) => parent.querySelector(selector);"),encoded('  }\n'));
 // Same default as the Dec 15 view. Keep explicit access to All Time.
 src=change(src,"let period='all',order='biggest'","let period='month',order='biggest'");
 src=change(src,"[['all','ALL TIME'],['month','MONTHLY'],['day','DAILY']]","[['month','MONTHLY'],['day','DAILY'],['all','ALL TIME']]");
 src=change(src,"const values=['all','month','day']","const values=['month','day','all']");
 src=change(src,"event.key==='Home'?'all':event.key==='End'?'day'", "event.key==='Home'?'month':event.key==='End'?'all'");
 src=change(src,"article.style.position='relative';card.style.paddingRight='32px';","");
 src=change(src,span(src,"    share.style.cssText='","    share.innerHTML="),encoded("    share.className='csa-share';\n"));
 src=change(src,"status.textContent=stored?'Refreshing recorded payouts…':'Reading settled ETB payouts…';","status.textContent=stored?.message||'';");
 src=change(src,"let lastRows, lastKey;","let lastRows, lastKey, reconnect, failures=0;");
 src=change(src,"const current=++sequence,wanted=period","clearTimeout(reconnect);const current=++sequence,wanted=period");
 src=change(src,"cache.set(key,{at,rows,message,bucket:today});paint(rows);status.textContent=message;",
  "delete element.dataset.delayed;failures=0;cache.set(key,{at,rows,message,bucket:today});if(!rail.matches(':active,:focus-within'))paint(rows);status.textContent=message;");
 src=change(src,"'Winner updates are temporarily unavailable.';retry.hidden=false;",
  "'Winner updates are temporarily unavailable.';element.dataset.delayed='1';retry.hidden=true;reconnect=setTimeout(refresh,Math.min(45000,3000*2**Math.min(4,failures++))+Math.floor(Math.random()*600));");
 src=change(src,"function refresh(){if(visible()&&mover.visible()&&!rail.matches(':focus-within'))void load();}",
  "function refresh(){if(visible()&&mover.visible()&&!rail.matches(':active,:focus-within'))void load();}window.addEventListener('online',refresh);");
 src=change(src,"mover.dispose();sequence++;","mover.dispose();clearTimeout(reconnect);window.removeEventListener('online',refresh);sequence++;");
 return {...live,'worker.mjs':src};
}
