// Apply only to the reviewed Dec 15 Games restoration and the Player edge.
// Reject missing or ambiguous anchors. Keep navigation cancellation, lifetime
// checks, account validation and all provider-reported errors intact.
export const revision = 'games-dec15-wait-r2';
const first = 'games-dec15-20261218-r1';
function once(source, before, after) {
  if(source.split(before).length!==2) throw Error('Expected one occurrence of '+before);
  return source.replace(before,()=>after);
}
function section(src,start,end){
  const i=src.indexOf(start), j=src.indexOf(end,i+start.length);
  if(i<0||j<0||i!==src.lastIndexOf(start)) throw Error('Unexpected boundary '+start);
  return src.slice(i,j);
}

function winnerRead(code) {
  code=once(code,'const timer=setTimeout(()=>active.abort(),7000);','');
  return once(code,'clearTimeout(timer);if(!disposed&&current===sequence)','if(!disposed&&current===sequence)');
}

export function readiness(source) {
  let s=once(source,'fetcher:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(1800)})','gameRegistration:true');
  s=once(s,'checkAccount(canonical,read) {','checkAccount(canonical,read,attempts=2) {');
  s=once(s,'attempt<2;attempt++','attempt<attempts;attempt++');
  s=once(s,'if (attempt===0 && temporary) continue;',
    'if (temporary && attempt+1<attempts) continue;\n      if (temporary) return {...unavailable,transient:true};');
  // Retry only an inconclusive account lookup. A negative business verdict
  // is conclusive. Revalidate the same registered origin, status and credit.
  s=once(s,'  if(Number.isSafeInteger(slot)',[
    '  async function freshRegistration(){',
    '    const result=await checkAccount(canonical,read,1);',
    '    if(result.ready)knownGood.set(env,{canonical,until:now()+validForMs,result});',
    '    return result.transient?unavailable:result;',
    '  }',
    '  if(Number.isSafeInteger(slot)'
  ].join('\n'));
  s=once(s,'      return unavailable;\n    }catch(error){',
    "      if(verdict?.transient===true || (verdict?.ready===true && verdict.reason===null))return freshRegistration();\n      return unavailable;\n    }catch(error){");
  s=once(s,'i.test(String(error?.message)))return unavailable;',
    'i.test(String(error?.message)))return freshRegistration();');
  return once(s,'  return result;\n}', '  return result.transient?unavailable:result;\n}');
}

function browserAsset(name,body){
  let s=body.replaceAll(first,revision);
  if(name==='dashboard-live.mjs')return winnerRead(s);
  if(name==='catalogue-first-page.mjs')
    s=once(s,'  signal: AbortSignal.timeout(20000)\n','');
  if(name==='dashboard-r3.mjs'){
    s=once(s,',signal:AbortSignal.timeout(20000)','');
    s=once(s,'dashboard-live.mjs?v=direct-play-20261214-r1','dashboard-live.mjs?v='+revision);
  }
  if(name==='dashboard-catalogue.mjs'||name==='dashboard-r3.mjs'){
    // Keep abort() on changed filters and explicit disposal.
    s=once(s,'timeout=setTimeout(()=>controller?.abort(),20000);','');
    s=once(s,',timeout=null,',',').replaceAll('clearTimeout(timeout);','');
  }
  if(name==='game.html')s=once(s,'/game.mjs?v=direct-play-20261214-r1','/game.mjs?v='+revision);
  if(name==='game.mjs'){
    s=once(s,'const timeout=setTimeout(()=>controller?.abort(),25000);','');
    s=once(s,'clearTimeout(timeout);','');
  }
  if(name==='play-session-v3.mjs')
    s=once(s,' signal: AbortSignal.timeout(4000),','');
  if(['play-session.mjs','play-session-v3.mjs','play-session-navigation-v2.mjs'].includes(name))
    s=once(s,'    signal: AbortSignal.timeout(8000),\n','');
  return s;
}

export function continueGames(live){
  const result={...live};
  for(const path of ['worker.mjs','dashboard-patch.mjs','guest-play-entry-20261212/wrapper.mjs','play-shell.mjs']){
    if(!live[path].includes(first))throw Error('Unexpected Games version '+path);
    result[path]=live[path].replaceAll(first,revision);
  }
  // Public first page and ranking prefetch are independent. Do not
  // give a failed background scheduling call control of the lobby response.
  const previous=[
    "     if(url.search==='?offset=0&filter=all')warmAllTime(env,ctx);",
    "     const c=await catalog(env);return json(playableLobby(c,url));"
  ].join('\n');
  const next=[
    "     const front=url.search==='?offset=0&filter=all';",
    "     let c;",
    "     try{c=await catalog(env);}catch(error){",
    "      if(!front||error instanceof ProviderError||request.signal?.aborted)throw error;",
    "      // Retry just the failed public lookup. Its failed promise was evicted.",
    "      console.warn({event:'csa_first_page_lookup_repeated'});",
    "      c=await catalog(env);",
    "     }",
    "     const response=json(playableLobby(c,url));",
    "     if(front){try{warmAllTime(env,ctx);}catch{console.warn({event:'csa_public_prefetch_skipped'});}}",
    "     return response;"
  ].join('\n');
  result['worker.mjs']=once(result['worker.mjs'],previous,next);
  result['play-shell.mjs']=once(result['play-shell.mjs'],'/play-session-v3.mjs?v=direct-play-20261214-r1','/play-session-v3.mjs?v='+revision);
  const api=once(live['api.mjs'],'{fetcher=fetch,now=Date.now()}={}','{fetcher=fetch,now=Date.now(),gameRegistration=false}={}');
  result['api.mjs']=once(api,',signal:AbortSignal.timeout(observe?45000:15000)',
    ",...(observe||(gameRegistration&&method==='GET'&&path==='/v1/account')?{}:{signal:AbortSignal.timeout(15000)})");
  result['provider-launch-check.mjs']=readiness(live['provider-launch-check.mjs']);
  // Read-only public rankings only. No change to wallet delivery or health.
  result['wallet-backend.mjs']=once(live['wallet-backend.mjs'],',signal:AbortSignal.timeout(4500)','');
  const prefix='export const assets=', text=live['assets.mjs'];
  if(!text.startsWith(prefix)||!text.endsWith(';\n'))throw Error('Unexpected assets');
  const assets=JSON.parse(text.slice(prefix.length,-2));
  for(const [name,asset] of Object.entries(assets)) {
    if(/\.(html|mjs)$/.test(name))asset.body=browserAsset(name,asset.body);
  }
  result['assets.mjs']=prefix+JSON.stringify(assets)+';\n';
  return result;
}

export function playerDashboard(live,historical){
  // Restore the Player dashboard inside the existing edge. Retain the current
  // promo details, rankings caption, low-cost observer and all other routes.
  const dashboard=s=>section(s,'    if (url.pathname === "/seo-title.js")','    if (url.pathname === "/site.webmanifest")');
  const active=dashboard(live['worker.mjs']);
  let original=dashboard(historical['worker.mjs']);
  if(!original.includes("'touch-r5'")||!active.includes("'touch-r6'"))throw Error('Unexpected dashboard version');
  original=once(original,'.csa-winner-description{display:none}', '.csa-winner-description{display:block}');
  const promo=s=>section(s,"    sheet('Promotions',",'sw-promo-grid');
  original=once(original,promo(original),promo(active));
  const observer=s=>section(s,'  new MutationObserver(records=>{','  }).observe(document.body,{subtree:true,childList:true});');
  original=once(original,observer(original),observer(active));
  const mount='  document.head.append(style);\\n';
  original=once(original,mount,'');
  const anchor=active.split(mount)[1]?.slice(0,50);
  if(!anchor)throw Error('Unexpected style mount');
  original=once(original,anchor,mount+anchor);
  let code=once(live['worker.mjs'],active,original);
  code=once(code,"script.src='/seo-title.js';","script.src='/seo-title.js?v="+revision+"';");
  code=once(code,'<script defer src="/seo-title.js">','<script defer src="/seo-title.js?v='+revision+'">');
  return {...live,'worker.mjs':winnerRead(code)};
}
