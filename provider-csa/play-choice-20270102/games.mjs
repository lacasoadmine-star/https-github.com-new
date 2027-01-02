// Only the browser code used by the Games dashboard. No game sessions are
// requested by viewing a card, a winner, a search result or a detail sheet.
export const revision='play-choice-20270102-r1';
function playIntent(){
 let active=null,warmed=false;
 function warmShell(){
  if(warmed||typeof document==='undefined'||window.navigator.connection?.saveData)return;
  warmed=true;
  // No tokens or game-specific URLs. Hints may be ignored on slow networks.
  const hint=(rel,href,as)=>{
   const link=document.createElement('link');
   link.rel=rel;link.href=href;if(as)link.as=as;
   document.head.append(link);
  };
  hint('preconnect','https://api.casinosoftwareaggregator.com');
  hint('prefetch','/csa-assets-r3/play-session.css?v=etb-fit-20270102-r1','style');
  hint('prefetch','/csa-assets-r3/play-session-v3.mjs?v=stay-connected-20261225-r1','script');
  hint('prefetch','/csa-assets-r3/short-game-url.mjs?v=short-20270102-r1','script');
  hint('prefetch','/csa-assets-r3/play-recover.mjs?v=direct-play-20261214-r1','script');
 }
 function abandon(){
  const prior=active;
  active=null;
  prior?.controller?.abort();
 }
 function beginPlay(path,control=null){
  if(!permitted(path))return Promise.reject(Error('INVALID_GAME_PATH'));
  const sheet=control?.closest('dialog');
  const visible=()=>!control||(control.isConnected&&(!sheet||sheet.open));
  if(!visible())return Promise.reject(Error('PLAY_CANCELLED'));
  if(active?.path===path){
   active.visible=visible;
   return active.promise;
  }
  abandon();
  const ticket={path,visible,controller:typeof AbortController==='function'?new AbortController():null};
  active=ticket;
  // A delayed login callback may not re-open the old selection.
  try{sessionStorage.removeItem(PENDING_PLAY);}catch{}
  ticket.promise=launchPlay(ticket).catch(error=>{
   if(active!==ticket)throw Error('PLAY_CANCELLED');
   active=null;
   if(!ticket.visible())throw Error('PLAY_CANCELLED');
   throw error;
  });
  try{warmShell();}catch{}
  return ticket.promise;
 }
 async function launchPlay(ticket){
  const {path}=ticket;
  const response=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
   signal:ticket.controller?.signal,
   headers:{'content-type':'application/x-www-form-urlencoded','accept':'application/json','x-superwin-play':'inline-v1'},body:'mode=real'});
  const data=await response.json();
  // A response can already be queued when abort fires. Recheck the visible
  // initiating form before every navigation, including login and inline HTML.
  if(active!==ticket||!ticket.visible())throw Error('PLAY_CANCELLED');
  if(response.status===401&&typeof data.login_url==='string'){
   const login=new URL(data.login_url,location.href);
   if(login.origin!==location.origin||login.pathname!=='/'||login.searchParams.getAll('return_to').length!==1||login.searchParams.get('return_to')!==path)throw Error('PLAY_RESPONSE_INVALID');
   try{sessionStorage.setItem(PENDING_PLAY,JSON.stringify({path}));}catch{}
   location.assign(login.href);return;
  }
  if(!response.ok)throw Error('PLAY_NOT_OPENED');
  if(data.path===path&&data.requested_path===path){
   location.assign(path);return;
  }
  // Retain the existing trusted shell for receipts too large for cookies.
  if(data.path===undefined&&data.requested_path===undefined&&typeof data.html==='string'&&data.html.startsWith('<!doctype html>')){
   history.pushState(null,'',path);document.open();document.write(data.html);document.close();return;
  }
  throw Error('PLAY_RESPONSE_INVALID');
 }
 if(typeof window!=='undefined'){
  window.addEventListener('pagehide',abandon);
  window.addEventListener('pageshow',event=>{
   if(!event.persisted)return;
   abandon();
   for(const link of document.querySelectorAll('[data-launching]')){
    delete link.dataset.launching;link.removeAttribute('aria-busy');
   }
  });
 }
 return beginPlay;
}
function guardRail(rail){
 let press;
 rail.addEventListener('pointerdown',e=>{
  press={id:e.pointerId,x:e.clientX,y:e.clientY,left:rail.scrollLeft};
 },true);
 for(const name of ['pointermove','pointercancel','pointerup'])rail.addEventListener(name,e=>{
  if(!press||press.id!==e.pointerId)return;
  if(name==='pointercancel'||Math.hypot(e.clientX-press.x,e.clientY-press.y)>10)press.drag=true;
 },true);
 rail.addEventListener('click',e=>{
  const last=press;press=null;
  if(e.detail&&last&&(last.drag||Math.abs(rail.scrollLeft-last.left)>5)){
   e.preventDefault();e.stopImmediatePropagation();
  }
 },true);
}
export function games(assets,mobile){
 const out={...mobile};
 for(const name of ['preferences.mjs','play-resume.mjs'])out[name]=assets[name].body;
 function change(k,a,b){
  if(!a||out[k].split(a).length!==2)throw Error('Unexpected asset '+k+' '+a.slice(0,45));
  out[k]=out[k].replace(a,()=>b);
 }
 const key='preferences.mjs';
 const prefs=(a,b)=>change(key,a,b);
 const source=out[key];
 const start=source.indexOf('let playInFlight=null;'),end=source.indexOf('export function preparePlayLink');
 if(start<0||end<start)throw Error('Review Play source');
 prefs(source.slice(start,end),'export const beginPlay=('+playIntent.toString()+')();\n');
 prefs("await beginPlay(new URL(link.href,location.href).pathname)","await beginPlay(new URL(link.href,location.href).pathname,link)");
 prefs("catch{link.title=","catch(error){if(error.message!=='PLAY_CANCELLED')link.title=");
 prefs(source.slice(source.indexOf('// A restored lobby'),source.indexOf('// Native navigation')),'');
 prefs("window.addEventListener('pageshow',()=>{","window.addEventListener('pageshow',event=>{if(!event.persisted)return;");
 prefs("try{await beginPlay(path);}","try{await beginPlay(path,form);}");
 prefs("catch{button.textContent='Try Play Now again';","catch(error){if(error.message==='PLAY_CANCELLED')return;button.textContent='Try Play Now again';");
 const old='preferences.mjs?v=tap-sheet-20261225-r2';
 for(const file of ['play-resume.mjs','dashboard-catalogue.mjs'])change(file,old,'preferences.mjs?v='+revision);
 for(const file of ['catalogue-controls.mjs','catalogue-play.mjs'])change(file,'dashboard-catalogue.mjs?v=video-etb-20270102-r1','dashboard-catalogue.mjs?v='+revision);
 change('dashboard-catalogue.mjs','dashboard-live.mjs?v=video-etb-20270102-r1','dashboard-live.mjs?v='+revision);
 change('dashboard-live.mjs','let pressed=false,settle;', '('+guardRail.toString()+')(rail);\n  let pressed=false,settle;');
 // Keep the sheet and Play label steady. Let people dismiss it while waiting.
 change('catalogue-play.mjs',"!sheet||sheet.querySelector('[data-sw-submitting]')||!header.setPointerCapture","!sheet||!header.setPointerCapture");
 out['dashboard-r3.css']+=`
 #zplay-game-detail-sheet[open] form.sw-launch-form>.restored-sheet-play[aria-busy=true]{
  display:flex!important;align-items:center;justify-content:center;opacity:1!important;cursor:progress
 }
 @media(min-width:761px){
  #zplay-game-detail-sheet[open] [aria-busy=true]::before{
   content:"";width:15px;height:15px;border:2px solid currentColor;border-right-color:transparent;
   border-radius:50%;margin-inline-end:9px
  }
 }
 `;
 // Older mobile browsers lack AbortSignal.timeout. A failed module import
 // would otherwise prevent every catalogue component from being installed.
 const first='catalogue-first-page.mjs';
 out[first]=`export const firstPageAt=Date.now();
export const firstPageResponse=location.pathname==='/'?initial():null;
async function initial(){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),5000);
 try{
  const response=await fetch('/api/csa/lobby?offset=0&filter=all',{
   credentials:'omit',cache:'no-cache',priority:'high',signal:controller.signal
  });
  if(!response.ok)return response;
  const data=await response.json();
  return {ok:true,json:async()=>data};
 }finally{clearTimeout(timer);}
}
firstPageResponse?.catch(()=>{});
`;
 const cat=(a,b)=>change('dashboard-catalogue.mjs',a,b);
 cat(first+'?v=direct-play-20261214-r1',first+'?v='+revision);
 cat("const tabs=el('div','csa-view-tabs');",`function selectView(value){
  const same=view===value;
  const before=params(0).toString();
  view=value;
  if(value==='all'){
   query='';category=studio=filter='all';search.value='';clearSearch.hidden=true;
   panel.hidden=true;toggle.setAttribute('aria-expanded','false');
  }
  if(same&&before===params(0).toString()&&(loading||rows.length&&root.dataset.connection==='ready')){
   updateControls();return;
  }
  startQuery();
 }
 const tabs=el('div','csa-view-tabs');`);
 cat('view=value;startQuery();','selectView(value);');
 cat("view=e.key==='Home'?'all':e.key==='End'?'mine':view==='all'?'mine':'all';startQuery();","selectView(e.key==='Home'?'all':e.key==='End'?'mine':view==='all'?'mine':'all');");
 cat("filter=value;startQuery();","if(value==='all'){selectView('all');return;}filter=value;startQuery();");
 cat("const firstPage=firstPageResponse",`function checkPageResponse(response){
 if(response.ok)return;
 const error=Error('CATALOGUE_UNAVAILABLE');
 error.status=response.status;
 const wait=response.headers?.get('Retry-After');
 if(wait)error.retryAfter=/^\\d+$/.test(wait)?Number(wait)*1000:Math.max(0,Date.parse(wait)-Date.now());
 throw error;
}
const firstPage=firstPageResponse`);
 const src=out['dashboard-catalogue.mjs'];
 const check="if(!response.ok)throw Error('CATALOGUE_UNAVAILABLE');";
 if(src.split(check).length!==3)throw Error('Review page response handlers');
 out['dashboard-catalogue.mjs']=src.replaceAll(check,'checkPageResponse(response);');
 cat('function scheduleReconnect(append=false){',`let pendingAppend=false,blockedUntil=0;
 function scheduleReconnect(append=false,error){
  pendingAppend=append;
  if(error?.status>=400&&error.status<500&&error.status!==429){
   blockedUntil=Infinity;return;
  }
  const wait=error?.retryAfter||(error?.status===429?30000:0);
  blockedUntil=Date.now()+wait;`);
 cat('reconnectAttempt>=3','reconnectAttempt>=4');
 cat('[1500,3500,7500][reconnectAttempt++]','Math.max(wait,[300,1300,4500,15000][reconnectAttempt++])');
 cat('   scheduleReconnect(append);','   scheduleReconnect(append,error);');
 cat("timeout=setTimeout(()=>controller?.abort(),20000);",`const current=controller;
  const limit=key==='offset=0&filter=all'?[5000,9000,15000][reconnectAttempt]||20000:20000;
  timeout=setTimeout(()=>current.abort(),limit);`);
 cat("cache:'no-cache',signal:controller.signal", "cache:'no-cache',priority:append?'auto':'high',signal:controller.signal");
 cat("const online=()=>{if(!disposed&&root.dataset.connection==='waiting')startQuery();};",`const online=()=>{
  if(disposed||loading||document.visibilityState==='hidden'||navigator.onLine===false||Date.now()<blockedUntil||root.dataset.connection!=='waiting')return;
  stopReconnect();reconnectAttempt=0;void loadPage(pendingAppend);
 };
 document.addEventListener('visibilitychange',online);
 window.addEventListener('pageshow',online);`);
 cat("window.removeEventListener('online',online);","window.removeEventListener('online',online);window.removeEventListener('pageshow',online);document.removeEventListener('visibilitychange',online);");
 return out;
}
