// Apply to the inspected provider 205 export. The ledger, signatures, game
// outcomes, withdrawal code handlers and Play requests are unchanged.
const revision = 'games-fast-20261219-r3';
function once(source, before, after) {
  if (!before || source.split(before).length !== 2) throw Error('Unexpected source near ' + before.slice(0, 55));
  return source.replace(before, () => after);
}
function fresh(source) {
  return source.replace(/((?:catalogue-first-page|catalogue-controls|catalogue-play|dashboard-catalogue)\.mjs\?v=)games-touch-20261219-r[12]/g,
    (_, name) => name + revision);
}

// Register the existing, verified credit operation with its execution context.
// A disconnected client must not cancel the in-flight wallet request. Never
// infer a successful posting from a timer, or submit another financial request.
export function keepDelivery(ctx, result) {
  try { ctx?.waitUntil?.(result.then(() => {}, () => {})); }
  catch { /* Missing lifetime support cannot change the actual wallet reply. */ }
  return result;
}

export function creditDelivery(source) {
  const signature = 'export async function walletDelivery(env,request,send=walletBackend){';
  const start = source.indexOf('  const hash=await crypto.subtle.digest(');
  const end = source.indexOf(' }catch{return reject;}', start);
  if (start < source.indexOf('!unambiguous(text,body)') || end < start) throw Error('Check verified credit path');
  const old = source.slice(start, end);
  let body = once(old, "if(same){note('joined',kind);return same;}",
    "if(same){note('joined',kind);return retain(same);}");
  body = once(body, 'if(pending.size>=512)return deliver();',
    'if(pending.size>=512)return retain(deliver());');
  body = once(body, 'const result=deliver();pending.set(key,result);\n  try{return await result;}finally{pending.delete(key);}',
    'const result=deliver().finally(()=>pending.delete(key));\n  pending.set(key,result);\n  return retain(result);');
  body = "  const retain=job=>kind==='credit'&&body.amount>0?keepDelivery(ctx,job):job;\n" + body;
  return once(once(source, old, body), signature,
    'export ' + keepDelivery.toString() + '\nexport async function walletDelivery(env,request,send=walletBackend,ctx){');
}

// These deadlines cover anonymous catalogue GETs through response.json().
// A slow read never cancels a Play or wallet request. Old tabs still have
// the original firstPageResponse export while the new catalogue mounts.
export function firstPageAsset(source) {
  const active = 'const firstRead = new AbortController();\n' +
    'const deadline = location.pathname === "/" ? setTimeout(() => firstRead.abort(), 12000) : null;\n' +
    'export function finishFirstRead(){ clearTimeout(deadline); }\n';
  return once(once(source, 'export const firstPageAt =', active + 'export const firstPageAt ='),
    "readLobby('/api/csa/lobby?offset=0&filter=all')", "readLobby('/api/csa/lobby?offset=0&filter=all',firstRead.signal)");
}

export async function publicPage(key, controller, read, validate) {
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await read('/api/csa/lobby?' + key, controller.signal);
    if (!response.ok) throw Error('CATALOGUE_UNAVAILABLE');
    const data = await response.json();
    controller.signal.throwIfAborted();
    return validate(data);
  } finally {
    clearTimeout(timer);
  }
}

// Only the first anonymous catalogue page may be shared by multiple mounts.
// A new search or category owns its own request and cannot overwrite another.
export function shareLanding() {
  let pending;
  return job => {
    if (!pending) pending = job().finally(() => { pending = null; });
    return pending;
  };
}

export function catalogueReads(source) {
  let s = once(fresh(source), 'import {firstPageAt,firstPageResponse}', 'import {firstPageAt,firstPageResponse,finishFirstRead}');
  s = once(s, 'let firstPageUsed=false;', publicPage.toString() + '\n' + shareLanding.toString() + '\nconst landing=shareLanding();');
  s = once(s, 'firstPage?.catch(()=>{});',
    `let firstPageUsed=false;
firstPage?.then(finishFirstRead,finishFirstRead);
function readCatalogue(key, controller){
 if(key!=='offset=0&filter=all')return publicPage(key,controller,readLobby,pageData);
 return landing(()=>{
  if(!firstPageUsed&&firstPage&&Date.now()-firstPageAt<12000){firstPageUsed=true;return firstPage;}
  firstPageUsed=true;
  return publicPage(key,new AbortController(),readLobby,pageData);
 });
}`);
  const begin = s.indexOf("let data;if(!append&&key==='offset=0&filter=all'");
  const end = s.indexOf('if(active!==requestId||disposed)return;', begin);
  if (begin < 0 || end < 0) throw Error('Dashboard read block changed');
  s = once(s, s.slice(begin, end), 'const data=await readCatalogue(key,controller);');
  s = once(s, ' function stopReconnect(){', ' let resumeAppend=false;\n function stopReconnect(){');
  s = once(s, "root.dataset.connection='waiting';", "resumeAppend=append;root.dataset.connection='waiting';");
  s = once(s, "notice.hidden=true;notice.textContent='';\n  if(cached)",
    "stopReconnect();delete root.dataset.connection;retry.hidden=true;notice.hidden=true;notice.textContent='';\n  if(cached)");
  s = once(s, "const online=()=>{if(!disposed&&root.dataset.connection==='waiting')startQuery();};",
    `const online=()=>{
  if(disposed||loading||document.visibilityState==='hidden'||navigator.onLine===false||root.dataset.connection!=='waiting')return;
  reconnectAttempt=0;
  void loadPage(resumeAppend);
 };
 document.addEventListener('visibilitychange',online);`);
  return once(s, "window.removeEventListener('online',online);",
    "window.removeEventListener('online',online);document.removeEventListener('visibilitychange',online);");
}

// Only the catalogue uses cardFor. The visible game sheet retains its native
// Play form. Fail open to the original artwork if the upstream shape changes.
export function coverCards(source) {
  const start = source.indexOf('function cardFor(game){');
  const end = source.indexOf('function selectedGames(){', start);
  if (start < 0 || end < 0) return source;
  const body = source.slice(start, end);
  const cover = body.indexOf(" const details=element('div','restored-game-details');");
  if (cover < 0 || !body.slice(0, cover).includes('card.append(coverButton);') ||
      !body.trimEnd().endsWith('card.append(details);return card;\n}')) return source;
  return source.slice(0, start + cover) + ' return card;\n}\n' + source.slice(end);
}

export function confirmedRounds(modules) {
  const assets = JSON.parse(modules['assets.mjs'].slice('export const assets='.length, -2));
  for (const name of ['catalogue-controls.mjs','catalogue-play.mjs']) assets[name].body = fresh(assets[name].body);
  assets['catalogue-first-page.mjs'].body = firstPageAsset(assets['catalogue-first-page.mjs'].body);
  assets['dashboard-catalogue.mjs'].body = catalogueReads(assets['dashboard-catalogue.mjs'].body);
  let worker = once(fresh(modules['worker.mjs']), 'import {walletDelivery}', 'import {walletDelivery,keepDelivery}');
  // Both exact credit aliases still go through the strict server verifier.
  // Keep its HTTP status, proof headers, raw body and response intact.
  worker = once(worker, 'try{return await walletBackend(env,path,request);}', `try{
    if(request.method==='POST'&&(path==='/api/official/callback/credit'||path==='/api/wallet/callback/credit')){
     const job=walletBackend(env,path,new Request(request,{signal:null}));
     return await keepDelivery(ctx,job);
    }
    return await walletBackend(env,path,request);
   }`);
  return { ...modules,
    'assets.mjs': 'export const assets=' + JSON.stringify(assets) + ';\n',
    'dashboard-patch.mjs': coverCards.toString() + '\n' + once(fresh(modules['dashboard-patch.mjs']),
      ' return result;\n}', ' return coverCards(result);\n}'),
    'wallet-delivery.mjs': creditDelivery(modules['wallet-delivery.mjs']),
    'worker.mjs': once(worker, 'return json(await walletDelivery(env,request));',
      'return json(await walletDelivery(env,request,undefined,ctx));')
  };
}
