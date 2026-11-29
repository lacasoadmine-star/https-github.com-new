// Browser Rendering payload helpers. Both functions are self-contained so the
// offline preparer can embed their source with a small, pinned input object.
export function createFixtureTransportV3(data, {context, page, mediaPage}) {
 const assert = (ok, message) => { if (!ok) throw Error(message); };
 const known = {habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
 assert(data.schema === 3 && known[data.name] === data.gameId, 'FIXTURE_IDENTITY');
 assert(data.origin === 'https://' + data.name + '-resume72-qa.invalid', 'FIXTURE_ORIGIN');
 assert(data.productionOrigin === 'https://superwin-player.apdiy61.workers.dev', 'PUBLIC_ORIGIN');
 assert(data.canonicalPath === '/games/' + data.gameId, 'FIXTURE_ROUTE');
 assert(data.productionTransactions === 0 && data.session?.balance === '1000.00'
   && data.session?.sessionId === 'e'.repeat(64), 'FIXTURE_SESSION');
 assert(data.model?.id === data.gameId && data.probeBet === data.model.betLevels[0], 'FIXTURE_MODEL');
 const candidate = data.candidate, sourceRelease = 'zplay-native-machines-20261129-habesha-r1';
 assert(data.sharedRelease === 'zplay-native-shared-20261129-r1', 'FIXTURE_RELEASE');
 if(candidate !== undefined) {
  assert(data.name === 'habesha' && data.release === 'zplay-native-machines-20261129-habesha-r2'
    && candidate?.schema === 'zplay/habesha-candidate/v1' && candidate.sourceRelease === sourceRelease, 'CANDIDATE_RELEASE');
  assert(candidate.manifestPin?.release === data.release && Number.isSafeInteger(candidate.manifestPin.size)
    && candidate.manifestPin.size > 0 && /^[a-f0-9]{64}$/.test(candidate.manifestPin.sha256)
    && data.manifestPins?.some(pin => pin.release === candidate.manifestPin.release
      && pin.size === candidate.manifestPin.size && pin.sha256 === candidate.manifestPin.sha256), 'CANDIDATE_MANIFEST_PIN');
 } else assert(data.release === 'zplay-native-machines-20261129-' + (data.name === 'habesha' ? 'habesha' : 'mh5deluxe') + '-r1', 'FIXTURE_RELEASE');
 assert(data.presencePath === '/player-v236/presence.63ed199a80b6c700.mjs', 'PRESENCE_ISOLATION');
 const resources = new Map(Object.entries(data.resources || {}));
 const pinValid = pin => pin && Number.isSafeInteger(pin.size) && pin.size > 0
   && /^[a-f0-9]{64}$/.test(pin.sha256) && typeof pin.type === 'string'
   && !('body' in pin) && !('url' in pin);
 for (const [path,pin] of resources) {
  assert((path.startsWith('/' + data.release + '/') || path.startsWith('/' + data.sharedRelease + '/'))
    && !/[?#%\\]/.test(path) && path.split('/').slice(1).every(part=>part&&part!=='.'&&part!=='..') && pinValid(pin), 'RESOURCE_PIN:' + path);
 }
 assert(resources.has('/' + data.release + '/controller.mjs') && pinValid(data.document), 'DOCUMENT_PIN');
 resources.set(data.canonicalPath, data.document);
 const inlineBodies = new Map(Object.entries(candidate?.inlineBodies || {})), publicPaths = new Set();
 assert(candidate !== undefined || inlineBodies.size === 0, 'INLINE_REQUIRES_CANDIDATE');
 if(candidate !== undefined) {
  assert(inlineBodies.has(data.canonicalPath) && inlineBodies.size <= 48, 'CANDIDATE_DOCUMENT_INLINE');
  let inlineBytes = 0;
  for(const [path,item]of inlineBodies) {
   const pin = resources.get(path);
   assert(pin && item && Object.keys(item).sort().join(',') === 'body,encoding' && typeof item.body === 'string'
     && ((item.encoding === 'utf8' && /^(?:text\/|application\/(?:javascript|json))/.test(pin.type))
       || (item.encoding === 'base64' && pin.type === 'image/png')), 'INLINE_PIN:' + path);
   assert(pin.size <= 262144, 'INLINE_FILE_BUDGET:' + path); inlineBytes += pin.size;
  }
  assert(inlineBytes <= 350000, 'INLINE_TOTAL_BUDGET');
 }
 for(const [path,pin]of resources) {
  if(candidate === undefined) { assert(!('sourcePath' in pin), 'SOURCE_MAPPING_REQUIRES_CANDIDATE'); publicPaths.add(path); continue; }
  if(inlineBodies.has(path)) { assert(!('sourcePath' in pin), 'INLINE_SOURCE_AMBIGUOUS:' + path); continue; }
  const prefix = path.startsWith('/' + data.sharedRelease + '/') ? data.sharedRelease : sourceRelease;
  const suffix = path.slice(path.indexOf('/',1) + 1);
  assert(pin.sourcePath === '/' + prefix + '/' + suffix && !/[?#%\\]/.test(pin.sourcePath)
    && !pin.sourcePath.split('/').some(part => part === '.' || part === '..')
    && new URL(pin.sourcePath,data.productionOrigin).origin === data.productionOrigin, 'PUBLIC_SOURCE_MAPPING:' + path);
  publicPaths.add(pin.sourcePath);
 }
 const cents = value => { assert(/^\d+\.\d{2}$/.test(value), 'FIXTURE_MONEY'); return BigInt(value.replace('.','')); };
 const money = value => (value < 0n ? '-' : '') + String((value < 0n ? -value : value) / 100n)
   + '.' + String((value < 0n ? -value : value) % 100n).padStart(2,'0');
 for (const round of Object.values(data.rounds || {})) {
  assert(round.gameId === data.gameId && round.bet === data.probeBet && round.qaSimulated === true
    && ['mathVersion','engineVersion','mathSha256'].every(key => round[key] === data.model[key]), 'RECEIPT_PIN');
 }
 assert(data.rounds?.win && data.rounds?.loss, 'RECEIPT_CLOSURE');
 const failures = [], blocked = [], publicReads = [], inlineReads = [], requests = [], posts = [], rounds = [], cache = new Map(), tokens = new Map();
 const control = {nextRound:'reject',holdNextBalance:false,heldRound:null,heldBalance:null};
 let balance = cents(data.session.balance), closed = false, activeReads = 0;
 const waiting = [];
 async function acquire() {
  if (activeReads >= 6) await new Promise((resolve,reject) => waiting.push({resolve,reject}));
  else activeReads++;
  assert(!closed, 'FIXTURE_CLOSED');
 }
 function release() { const next=waiting.shift();if(next)next.resolve();else activeReads--; }
 async function readPublic(path) {
  assert(resources.has(path), 'PUBLIC_ASSET_OUTSIDE_PIN:' + path);
  assert(!inlineBodies.has(path), 'PUBLIC_ASSET_IS_INLINE:' + path);
  if (!cache.has(path)) cache.set(path,(async () => {
   await acquire();
   try {
    const pin = resources.get(path), sourcePath = pin.sourcePath || path;
    const expectedRelease = sourcePath === data.canonicalPath ? data.release : sourcePath.split('/')[1];
    const value = await mediaPage.evaluate(async ({path,pin,expectedRelease,origin}) => {
     const controller = new AbortController(), timer = setTimeout(() => controller.abort(),12000);
     try {
      if (location.origin !== origin) throw Error('MEDIA_PAGE_ORIGIN');
      const response = await fetch(path,{method:'GET',credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
      if (response.status !== 200) throw Error('PUBLIC_STATUS_' + response.status + ':' + path);
      if (response.headers.get('x-zplay-release') !== expectedRelease) throw Error('PUBLIC_RELEASE:' + path);
      const declared = response.headers.get('content-length');
      const encoding = (response.headers.get('content-encoding') || 'identity').toLowerCase();
      // Fetch exposes decoded bytes, but a compressed response can retain its
      // wire Content-Length. The exact decoded size/hash are always checked.
      if (encoding === 'identity' && declared !== null && Number(declared) !== pin.size) throw Error('PUBLIC_DECLARED_SIZE:' + path);
      const reader = response.body.getReader(), chunks = []; let size = 0;
      for (;;) { const item = await reader.read(); if (item.done) break;
       size += item.value.byteLength; if (size > pin.size) { await reader.cancel(); throw Error('PUBLIC_SIZE:' + path); }
       chunks.push(item.value);
      }
      if (size !== pin.size) throw Error('PUBLIC_SIZE:' + path);
      const bytes = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
      const sha256 = [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
      if (sha256 !== pin.sha256) throw Error('PUBLIC_HASH:' + path);
      let raw = ''; for(let i=0;i<bytes.length;i+=16384) raw += String.fromCharCode(...bytes.subarray(i,i+16384));
      return {body:btoa(raw),size,sha256,release:expectedRelease};
     } finally { clearTimeout(timer); }
    },{path:sourcePath,pin,expectedRelease,origin:data.productionOrigin});
    const bytes = Buffer.from(value.body,'base64');
    assert(bytes.length === pin.size && value.size === pin.size && value.sha256 === pin.sha256
      && value.release === expectedRelease, 'PUBLIC_TRANSFER:' + path);
    publicReads.push({path,...(candidate ? {sourcePath} : {}),size:value.size,sha256:value.sha256,release:value.release}); return bytes;
   } finally { release(); }
  })());
  return cache.get(path);
 }
 async function readResource(path) {
  assert(resources.has(path), 'ASSET_NOT_PINNED:' + path);
  if(!inlineBodies.has(path)) return readPublic(path);
  assert(!closed, 'FIXTURE_CLOSED');
  if(!cache.has(path)) cache.set(path,(async()=>{
   const pin=resources.get(path),item=inlineBodies.get(path),bytes=Buffer.from(item.body,item.encoding);
   assert((item.encoding !== 'base64' || bytes.toString('base64') === item.body)
     && (item.encoding !== 'utf8' || bytes.toString('utf8') === item.body), 'INLINE_ENCODING:' + path);
   assert(bytes.length === pin.size, 'INLINE_SIZE:' + path);
   const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
   assert(sha256 === pin.sha256, 'INLINE_HASH:' + path);
   inlineReads.push({path,size:bytes.length,sha256,encoding:item.encoding});return bytes;
  })());
  return cache.get(path);
 }
 const snapshot = () => ({...data.session,balance:money(balance)});
 const defer = kind => new Promise(resolve => { control[kind] = {resolve,startedAt:Date.now()}; });
 const json = (route,value,status=200) => route.fulfill({status,contentType:'application/json',
   headers:{'cache-control':'no-store','x-local-qa':'simulated-only'},body:JSON.stringify(value)});
 async function routeRequest(route) {
  const request = route.request(), url = new URL(request.url()), method = request.method(), path = url.pathname;
  let owner; try { owner = request.frame().page(); } catch {}
  const abort = reason => { blocked.push({url:url.href,method,reason}); return route.abort(); };
  try {
   if (closed) return abort('FIXTURE_CLOSED');
   if (owner === mediaPage) {
    if (method !== 'GET' || url.origin !== data.productionOrigin || url.search
      || !(publicPaths.has(path) || path === '/api/slots/games')) return abort('PUBLIC_READ_ONLY_ALLOWLIST');
    return route.continue();
   }
   if (owner !== page || url.origin !== data.origin) return abort('ISOLATED_ORIGIN_ONLY');
   if (path.startsWith('/api/')) {
    requests.push({path,method});
    if (method === 'GET') {
     if (path === '/api/machine-session' || path === '/api/slots/session') return json(route,snapshot());
     if (path === '/api/slots/games/' + data.gameId) return json(route,data.model);
     if (path === '/api/slots/state/' + data.gameId) return json(route,data.state);
     if (path === '/api/slots/balance') {
      const stale = {currency:'ETB',balance:money(balance)};
      if (control.holdNextBalance) { control.holdNextBalance=false; await defer('heldBalance'); }
      if (closed) return abort('FIXTURE_CLOSED');
      return json(route,stale);
     }
     if (path === '/api/slots/rounds') return json(route,{items:rounds.map(result=>({id:result.roundId,created_at:result.createdAt,result_json:result}))});
     if (path.startsWith('/api/slots/rounds/')) { const result=rounds.find(x=>x.roundId===path.split('/').at(-1)); return json(route,result||{detail:'ROUND_NOT_FOUND'},result?200:404); }
    }
    if (method === 'POST' && path === '/api/slots/spin') {
     const body = request.postDataJSON(); posts.push(body);
     assert(posts.length <= 2, 'UNEXPECTED_EXTRA_FIXTURE_SPIN');
     assert(request.headers()['x-zplay-machine-session'] === data.session.sessionId
       && body.gameId === data.gameId && body.bet === data.probeBet && /^[a-f0-9-]{36}$/.test(body.roundToken)
       // The published WalletAdapter submits mathVersion only; full engine/hash
       // identity remains pinned on the advertised model and returned receipt.
       && body.mathVersion === data.model.mathVersion, 'FIXTURE_REQUEST_CONTRACT');
     if (tokens.has(body.roundToken)) return json(route,tokens.get(body.roundToken));
     const action = control.nextRound; control.nextRound = 'disabled';
     if (action === 'reject') return json(route,{detail:'HOUSE_RESERVE_INSUFFICIENT'},503);
     assert(action === 'hold-win','UNARMED_FIXTURE_ROUND');
     await defer('heldRound'); if (closed) return abort('FIXTURE_CLOSED');
     const result = structuredClone(data.rounds.win), before = balance, stake = cents(body.bet), win = cents(result.finalWin);
     assert(stake <= balance,'FIXTURE_FUNDS'); balance = before-stake+win;
     const receipt = {currency:'ETB',balanceBefore:money(before),chargedStake:body.bet,finalWin:money(win),balanceAfter:money(balance),netChange:money(win-stake)};
     Object.assign(result,receipt,{walletReceipt:receipt,roundId:crypto.randomUUID(),createdAt:new Date().toISOString(),qaSimulated:true});
     tokens.set(body.roundToken,result); rounds.unshift(result); return json(route,result);
    }
    failures.push({path,error:'ISOLATED_ENDPOINT_NOT_ENABLED',method});
    return json(route,{detail:'ISOLATED_QA_ENDPOINT_NOT_ENABLED'},404);
   }
   if (method !== 'GET') return abort('STATIC_GET_ONLY');
   if (path === data.presencePath) return route.fulfill({status:200,contentType:'application/javascript',
     body:'// Isolated QA only: never contact real Player presence.\nexport {};\n'});
   if (path === '/favicon.ico') return route.fulfill({status:204,body:''});
   assert(resources.has(path),'ASSET_NOT_PINNED:' + path);
   const headers = {'cache-control':'no-store','x-local-qa':'simulated-only'};
   if (path === data.canonicalPath) headers['content-security-policy'] = "default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';img-src 'self' data: blob:;font-src 'self' data: blob:;media-src 'self' data: blob:;connect-src 'self';object-src 'none';frame-src 'none';worker-src 'none';form-action 'none'";
   return route.fulfill({status:200,contentType:resources.get(path).type,headers,body:await readResource(path)});
  } catch (error) {
   failures.push({path,error:String(error.message||error)}); try { return await route.abort(); } catch {}
  }
 }
 return {
  control,failures,blocked,publicReads,inlineReads,requests,posts,rounds,readPublic,readResource,
  balance:()=>money(balance), initialize:()=>context.route('**/*',routeRequest), routeRequest,
  releaseRound:()=>control.heldRound?.resolve(), releaseBalance:()=>control.heldBalance?.resolve(),
  close(){closed=true;control.heldRound?.resolve();control.heldBalance?.resolve();for(const pending of waiting.splice(0))pending.reject(Error('FIXTURE_CLOSED'));cache.clear();}
 };
}

export async function runBrowserFixtureV3({context:originalContext}, data) {
 const startedAt=Date.now(), budgetMs=90000, viewport={width:390,height:844};
 const viewports=data.candidate?[viewport,{width:360,height:800},{width:1280,height:800}]:[viewport];
 const result={schema:'zplay/browser-fixture-qa/v3',recordedAt:new Date().toISOString(),game:data.name,release:data.release,
  viewport,budgetMs,productionTransactions:0,reports:[],screenshots:[],errors:[],passed:false,
  limitations:['Isolated mock session and wallet; not authenticated production acceptance.',
   data.candidate?'Candidate HTML/source/art are manifest-pinned inline bytes; unchanged files are exact pinned R1 GETs. Only Player presence is an isolated no-op.'
     :'Published HTML, modules and media are hash/size verified; only Player presence is replaced by an isolated no-op.',
   'No official demo spins and no production non-GET requests. Human-audible sound parity is not measured.']};
 if(data.candidate){result.candidate={manifestPin:data.candidate.manifestPin,sourceRelease:data.candidate.sourceRelease};result.visualSnapshots=[];
  result.viewports=viewports;result.financialScenarioViewport=viewport;
  result.limitations.push('Additional widths resize the same touch context and reuse one settlement; desktop mouse/audio behavior is not measured.');}
 let context,page,transport,phase='setup',timer;
 const assert=(ok,message)=>{if(!ok)throw Error(message);};
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const ready=()=>page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:10000});
 const diagnostic=()=>page.evaluate(async release=>(await import('/'+release+'/controller.mjs')).diagnostics(),data.release);
 const resize=async size=>{await page.setViewportSize(size);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));};
 const capture=async name=>{
  for(const [index,size]of viewports.entries()){
   if(index)await resize(size);
   let visual;
   if(data.candidate)visual=await page.evaluate(()=>{
    const rect=node=>{if(!node)return null;const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
    const controls=Object.fromEntries(['spin','auto','bet-quick','collect','gamble'].map(id=>{
     const node=document.getElementById(id),r=rect(node);return[id,{...r,hidden:!node||node.hidden||!r.width||!r.height,
      disabled:node?.disabled,hit:r&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.id}];
    }));
    const dialog=document.getElementById('auto-dialog'),start=document.getElementById('official-auto-start'),r=rect(start);
    return{state:document.body.dataset.state,machine:rect(document.getElementById('machine')),canvas:rect(document.querySelector('#machine canvas')),
     controls,dialog:{open:!!dialog?.open,rect:rect(dialog),start:rect(start),startHit:r&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.id},
     fonts:{status:document.fonts.status,count:getComputedStyle(document.querySelector('.official-auto-count')).fontFamily,
      label:getComputedStyle(document.querySelector('.official-auto-label')).fontFamily},scrollWidth:document.documentElement.scrollWidth,innerWidth};
   });
   const screenshotName=data.candidate?name+'-'+size.width+'x'+size.height:name;
   result.screenshots.push({name:screenshotName,mimeType:'image/jpeg',...size,
    base64:(await page.screenshot({type:'jpeg',quality:70,timeout:5000})).toString('base64')});
   if(visual){result.visualSnapshots.push({phase:name,viewport:size,...visual,presentation:(await diagnostic()).nativePresentationState});
    assert(visual.scrollWidth<=size.width+1,'CANDIDATE_HORIZONTAL_OVERFLOW:'+screenshotName);
    if(name==='auto'){
     const r=visual.dialog.rect;assert(visual.dialog.open&&r.width>0&&r.height>0&&r.x>=-1&&r.y>=-1
      &&r.x+r.width<=size.width+1&&r.y+r.height<=size.height+1&&visual.dialog.startHit==='official-auto-start','CANDIDATE_AUTO_BOUNDS_OR_HIT:'+screenshotName);
    }else for(const id of ['spin','auto','bet-quick']){
     const r=visual.controls[id];assert(!r.hidden&&r.x>=-1&&r.y>=-1&&r.x+r.width<=size.width+1&&r.y+r.height<=size.height+1&&r.hit===id,'CANDIDATE_CONTROL_BOUNDS_OR_HIT:'+id+':'+screenshotName);
    }
   }
  }
  if(viewports.length>1)await resize(viewport);
 };
 const pendingValue=async name=>{const start=Date.now();while(!transport.control[name]){assert(Date.now()-start<4000,'MISSING_'+name);await wait(20);}};
 const run=async()=>{
  context=await originalContext.browser().newContext({viewport,deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block',
   userAgent:'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'});
  page=await context.newPage();const mediaPage=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',error=>result.errors.push(String(error.message||error)));
  transport=createFixtureTransportV3(data,{context,page,mediaPage});await transport.initialize();
  // JSON navigation establishes the real public origin without executing Player
  // HTML, sharing a profile, reading credentials or creating a real session.
  await mediaPage.goto(data.productionOrigin+'/api/slots/games',{waitUntil:'domcontentloaded',timeout:15000});
  phase='ready';await page.goto(data.origin+data.canonicalPath,{waitUntil:'domcontentloaded',timeout:20000});
  await page.bringToFront();await page.waitForFunction(()=>document.body.dataset.state==='ready',null,{timeout:45000});
  await page.locator('#official-startup').waitFor({state:'hidden',timeout:5000});
  if(await page.locator('#sound-consent').isVisible()){await page.locator('#sound-no').click();await page.locator('#sound-consent').waitFor({state:'hidden'});}
  const initial=await diagnostic();assert(initial.nativeArtworkLoaded&&initial.nativeControlsReady,'NATIVE_PRESENTATION_NOT_READY');
  assert(initial.authoritativeBalance==='1000.00','INITIAL_FIXTURE_BALANCE');
  assert((await page.locator('#bet-value').textContent())===data.probeBet,'DEFAULT_BET_MISMATCH');
  const geometry=await page.evaluate(()=>Object.fromEntries(['spin','auto'].map(id=>{const n=document.getElementById(id),r=n.getBoundingClientRect();return[id,{x:r.x,y:r.y,width:r.width,height:r.height,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.id}];})));
  for(const [id,r]of Object.entries(geometry))assert(r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.x+r.width<=391&&r.y+r.height<=845&&r.hit===id,'CONTROL_BOUNDS_OR_HIT:'+id);
  await capture('ready');result.reports.push({phase,status:'PASS',balance:initial.authoritativeBalance,bet:data.probeBet,geometry,nativeArtworkLoaded:true,nativeControlsReady:true});
  phase='auto';await page.locator('#auto').click();
  const counts=await page.locator('#auto-dialog [data-auto-count]').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.autoCount)));
  assert(JSON.stringify(counts)===JSON.stringify([25,50,100,500,1000]),'AUTO_COUNTS');
  assert(await page.locator('#auto-dialog [data-auto-count="100"]').getAttribute('aria-pressed')==='true','AUTO_DEFAULT');
  assert(await page.locator('#official-auto-start').isVisible(),'START_PLAY_MISSING');
  await page.locator('#auto-dialog [data-auto-count="50"]').click();await wait(150);
  assert(transport.posts.length===0&&transport.balance()==='1000.00'&&(await diagnostic()).autoRemaining===0,'AUTO_STARTED_WITHOUT_START');
  assert(await page.locator('#auto-dialog').isVisible(),'AUTO_SELECTION_CLOSED_DIALOG');
  await capture('auto');await page.locator('#auto-dialog button[aria-label*="Close"]').click();
  result.reports.push({phase,status:'PASS',counts,defaultCount:100,selectedCount:50,startPlayPressed:false,spinPosts:0});
  phase='rejected-round';await page.locator('#spin').click();
  await page.waitForFunction(()=>document.body.dataset.state==='ready'&&document.getElementById('notice-text').textContent.includes('No stake was charged'),null,{timeout:7000});
  const rejected=await diagnostic();
  assert(transport.posts.length===1&&transport.rounds.length===0&&transport.balance()==='1000.00','REJECTED_LEDGER_CHANGED');
  assert(rejected.authoritativeBalance==='1000.00'&&!rejected.nativePresentationState.pending
    &&await page.locator('#spin').isEnabled()&&(await page.locator('#spin-label').textContent())==='SPIN','REJECTED_CONFIRM_NOT_RESET');
  result.reports.push({phase,status:'PASS',balance:rejected.authoritativeBalance,spinLabel:'SPIN',acceptedRounds:0});
  phase='delayed-round';transport.control.holdNextBalance=true;
  await page.evaluate(()=>{window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));});
  await pendingValue('heldBalance');transport.control.nextRound='hold-win';await page.locator('#spin').click();await pendingValue('heldRound');
  await wait(350);const pending=await diagnostic();
  assert(pending.state==='requesting'&&pending.authoritativeBalance==='1000.00'&&await page.locator('#spin').isDisabled(),'DELAY_PREMATURE_SETTLEMENT');
  const rect=await page.locator('#spin').boundingBox();await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  assert(transport.posts.length===2&&transport.rounds.length===0&&transport.balance()==='1000.00','DELAY_DUPLICATED_OR_DEBITED');
  const delayMs=Date.now()-transport.control.heldRound.startedAt;transport.releaseRound();
  await page.waitForFunction(()=>document.body.dataset.state==='animating',null,{timeout:5000});
  assert((await page.locator('#spin-label').textContent())==='STOP','STOP_MISSING');await page.locator('#spin').click();await ready();
  const settled=await diagnostic(),receipt=transport.rounds[0];
  assert(transport.rounds.length===1&&transport.posts.length===2&&!settled.nativePresentationState.pending,'SETTLED_MORE_THAN_ONCE');
  assert(settled.authoritativeBalance===transport.balance()&&settled.authoritativeBalance===receipt.balanceAfter,'SETTLED_BALANCE');
  const cents=value=>BigInt(value.replace('.',''));
  assert(cents(receipt.balanceAfter)-cents(receipt.balanceBefore)===cents(receipt.finalWin)-cents(receipt.chargedStake),'SETTLEMENT_DELTA');
  assert((await page.locator('#balance').textContent())===receipt.balanceAfter,'VISIBLE_BALANCE_DELTA');
  result.reports.push({phase,status:'PASS',delayMs,pendingState:pending.state,earlyDebitOrCredit:false,spinPosts:2,rejectedRounds:1,acceptedRounds:1,
    rapidTapsIgnored:true,stopAccepted:true,receipt:receipt.walletReceipt,balance:settled.authoritativeBalance});
  phase='stale-balance';
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/slots/balance',{timeout:5000});transport.releaseBalance();await response;
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const late=await diagnostic();assert(late.authoritativeBalance===receipt.balanceAfter&&(await page.locator('#balance').textContent())===receipt.balanceAfter,'STALE_BALANCE_OVERWROTE_RECEIPT');
  await capture('settled');result.reports.push({phase,status:'PASS',lateResponseBalance:'1000.00',retainedBalance:late.authoritativeBalance});
  assert(transport.failures.length===0&&transport.blocked.length===0&&result.errors.length===0,'RESOURCE_OR_PAGE_ERROR');
  result.passed=true;
 };
 try { await Promise.race([run(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('FIXTURE_BUDGET_EXCEEDED')),budgetMs);})]); }
 catch(error){result.reports.push({phase,status:'FAIL',failure:String(error.message||error)});}
 finally {
  clearTimeout(timer);transport?.close();
  if(context){let closeTimer;try{await Promise.race([context.close(),new Promise((_,reject)=>{closeTimer=setTimeout(()=>reject(Error('OWN_CONTEXT_CLOSE_TIMEOUT')),5000);})]);result.ownContextClosed=true;}
   catch(error){result.ownContextClosed=false;result.errors.push(String(error.message||error));result.passed=false;}finally{clearTimeout(closeTimer);}}
 }
 if(transport)Object.assign(result,{assetFailures:transport.failures,blocked:transport.blocked,publicReads:transport.publicReads,
  requests:transport.requests,fixtureSpinPosts:transport.posts.length,acceptedFixtureRounds:transport.rounds.length,fixtureBalance:transport.balance(),
  verifiedPublicFiles:transport.publicReads.length,verifiedPublicBytes:transport.publicReads.reduce((sum,x)=>sum+x.size,0)});
 if(transport&&data.candidate)Object.assign(result,{inlineReads:transport.inlineReads,verifiedInlineFiles:transport.inlineReads.length,
  verifiedInlineBytes:transport.inlineReads.reduce((sum,x)=>sum+x.size,0)});
 result.elapsedMs=Date.now()-startedAt;return result;
}
