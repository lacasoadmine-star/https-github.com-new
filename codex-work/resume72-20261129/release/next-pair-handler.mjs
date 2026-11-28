// Additive presentation release. Settlement, authentication, original resources
// and every unowned route remain with the retained, already-deployed Worker.
const encoder=new TextEncoder(),SHA=/^[a-f0-9]{64}$/,MAX_HTML_BYTES=65536,MAX_ASSET_BYTES=1024*1024;
const games=Object.freeze({
 fresh_multihot10:{route:'/zplay74/multi-hot-10/',releases:['zplay-mh10-20261119-r2','zplay-mh10-20261129-r1','zplay-mh10-20261129-r2']},
 fresh_safarisimba:{route:'/new74/037-safari-simba/',releases:['zplay-safari-20261119-r2','zplay-safari-20261129-r1','zplay-safari-20261129-r2']}
});
const mime=Object.freeze({mjs:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8'});
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const validName=name=>typeof name==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}\.(?:mjs|css)$/.test(name);
const bytesOf=value=>value instanceof ArrayBuffer?new Uint8Array(value):ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):null;
const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
function fail(reason){throw Error(reason);}

export function validatePin(pin){
 if(!record(pin)||!games[pin.gameId]||!games[pin.gameId].releases.includes(pin.release)||!SHA.test(pin.manifestSha256||'')||pin.manifestKey!=='native72/manifests/'+pin.manifestSha256||typeof pin.inlineManifest!=='string'||!Number.isSafeInteger(pin.manifestSize)||pin.manifestSize<1||pin.manifestSize>512*1024)fail('INVALID_RELEASE_PIN');
 const manifestBytes=encoder.encode(pin.inlineManifest);if(manifestBytes.length!==pin.manifestSize)fail('MANIFEST_SIZE_MISMATCH');
 let manifest;try{manifest=JSON.parse(pin.inlineManifest);}catch{fail('INVALID_MANIFEST_JSON');}
 if(!record(manifest)||manifest.schema!==1||manifest.gameId!==pin.gameId||manifest.release!==pin.release||manifest.route!==games[pin.gameId].route||!record(manifest.assets)||!record(manifest.sourceHtml)||!SHA.test(manifest.sourceHtml.sha256||'')||!Number.isSafeInteger(manifest.sourceHtml.size)||manifest.sourceHtml.size<1||manifest.sourceHtml.size>MAX_HTML_BYTES||typeof manifest.htmlTemplate!=='string'||!SHA.test(manifest.htmlSha256||''))fail('INVALID_GAME_MANIFEST');
 const htmlBytes=encoder.encode(manifest.htmlTemplate);
 if(!Number.isSafeInteger(manifest.htmlSize)||htmlBytes.length!==manifest.htmlSize||htmlBytes.length>MAX_HTML_BYTES||!manifest.htmlTemplate.includes('</html>')||!manifest.htmlTemplate.includes('/'+pin.release+'/'))fail('INVALID_HTML_PIN');
 const assets=Object.create(null);
 for(const [name,asset]of Object.entries(manifest.assets)){
  if(!validName(name)||!record(asset)||!SHA.test(asset.sha256||'')||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>MAX_ASSET_BYTES||asset.type!==mime[name.split('.').at(-1)]||asset.kvKey!=='native72/'+pin.release+'/'+asset.sha256)fail('INVALID_ASSET_PIN');
  assets[name]=Object.freeze({...asset});
 }
 if(!Object.keys(assets).length||Object.keys(assets).length>64)fail('INVALID_ASSET_COUNT');
 return Object.freeze({gameId:pin.gameId,release:pin.release,prefix:'/'+pin.release+'/',route:manifest.route,sourceHtml:Object.freeze({...manifest.sourceHtml}),htmlBytes,htmlSha256:manifest.htmlSha256,manifestBytes,manifestSha256:pin.manifestSha256,assets:Object.freeze(assets)});
}

function errorResponse(request,release,status=503){return new Response(request.method==='HEAD'?null:status===404?'Not found':'Game resource temporarily unavailable.',{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Zplay-Release':release,...(status===503?{'Retry-After':'1'}:{})}});}

async function readAsset(request,env,release,asset){
 let bytes=null;
 for(let attempt=0;attempt<2;attempt++){
  try{bytes=bytesOf(await env.SSG_OFFICIAL_REFERENCES.get(asset.kvKey,'arrayBuffer'));}catch{bytes=null;}
  if(bytes!==null)break;
 }
 if(bytes===null||bytes.length!==asset.size||await digest(bytes)!==asset.sha256)return errorResponse(request,release);
 return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Content-Length':String(asset.size),'Cache-Control':'public, max-age=31536000, immutable','ETag':'"'+asset.sha256+'"','X-Content-Type-Options':'nosniff','X-Zplay-Release':release}});
}

// Read only a small clone, with both a byte cap and a time limit. A changed or
// unavailable source page is returned unchanged, preserving its auth/error path.
async function readHtml(response,ctx){
 const declared=response.headers.get('Content-Length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_HTML_BYTES))return null;
 const reader=response.clone().body?.getReader();if(!reader)return null;
 const chunks=[];let size=0,timer;
 try{
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('HTML_READ_TIMEOUT')),2000);});
  while(true){
   const result=await Promise.race([reader.read(),timeout]);if(result.done)break;
   size+=result.value.byteLength;if(size>MAX_HTML_BYTES)throw Error('HTML_TOO_LARGE');chunks.push(result.value);
  }
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }catch{return null;}finally{
  clearTimeout(timer);
  // A cloned branch's cancel promise may wait for the original branch, which
  // must remain available for the fallback response. Do not block that return.
  ctx.waitUntil(reader.cancel().catch(()=>{}));reader.releaseLock();
 }
}

async function originalResponse(request,response){if(request.method!=='HEAD')return response;await response.body?.cancel();return new Response(null,response);}
async function page(request,env,ctx,previous,release){
 const requestHeaders=new Headers(request.headers);
 for(const name of ['If-None-Match','If-Modified-Since','Range','If-Range'])requestHeaders.delete(name);
 const sourceRequest=new Request(request,{method:'GET',headers:requestHeaders});
 const response=await previous.fetch.call(previous,sourceRequest,env,ctx);
 if(response.status!==200||response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='text/html')return originalResponse(request,response);
 const source=await readHtml(response,ctx);
 if(source===null||source.length!==release.sourceHtml.size||await digest(source)!==release.sourceHtml.sha256)return originalResponse(request,response);
 await response.body?.cancel();
 if(await digest(release.htmlBytes)!==release.htmlSha256)return errorResponse(request,release.release);
 const headers=new Headers(response.headers);
 for(const name of ['Content-Encoding','Content-Length','ETag','Last-Modified','Accept-Ranges','Content-Range','Digest','Content-Digest','Repr-Digest','Content-MD5'])headers.delete(name);
 headers.set('Content-Length',String(release.htmlBytes.length));headers.set('Cache-Control','no-store');headers.set('X-Zplay-Release',release.release);
 return new Response(request.method==='HEAD'?null:release.htmlBytes,{status:response.status,statusText:response.statusText,headers});
}

function retainHandlers(previous,fetch){
 const descriptors=Object.getOwnPropertyDescriptors(previous);delete descriptors.fetch;
 for(const descriptor of Object.values(descriptors)){
  if(typeof descriptor.value==='function')descriptor.value=descriptor.value.bind(previous);
  if(descriptor.get)descriptor.get=descriptor.get.bind(previous);if(descriptor.set)descriptor.set=descriptor.set.bind(previous);
 }
 descriptors.fetch={value:fetch,enumerable:true,writable:true,configurable:true};return Object.create(Object.getPrototypeOf(previous),descriptors);
}

export function installNextPair(previous,{games:pins,retainedGames=[]}={}){
 if(typeof previous?.fetch!=='function'||!Array.isArray(pins)||pins.length!==2)fail('INVALID_INSTALLATION');
 if(!Array.isArray(retainedGames)||retainedGames.length>4)fail('INVALID_RETAINED_RELEASES');
 const active=pins.map(validatePin),archived=retainedGames.map(validatePin),releases=[...active,...archived];
 if(new Set(active.map(value=>value.gameId)).size!==2||new Set(releases.map(value=>value.release)).size!==releases.length)fail('DUPLICATE_GAME');
 if(archived.some(value=>!active.some(current=>current.gameId===value.gameId)))fail('UNOWNED_RETAINED_GAME');
 return retainHandlers(previous,async function fetch(request,env,ctx){
  if(env.PORTAL!=='player'||!['GET','HEAD'].includes(request.method))return previous.fetch.call(previous,request,env,ctx);
  const path=new URL(request.url).pathname,release=active.find(value=>path===value.route)||releases.find(value=>path.startsWith(value.prefix)||path===value.prefix.slice(0,-1));
  if(!release)return previous.fetch.call(previous,request,env,ctx);
  try{
   if(await digest(release.manifestBytes)!==release.manifestSha256)return errorResponse(request,release.release);
   if(path===release.route)return await page(request,env,ctx,previous,release);
   const raw=path.slice(release.prefix.length);let name;try{name=decodeURIComponent(raw);}catch{return errorResponse(request,release.release,404);}
   if(name!==raw||!validName(name)||!Object.hasOwn(release.assets,name))return errorResponse(request,release.release,404);
   return await readAsset(request,env,release.release,release.assets[name]);
  }catch{return errorResponse(request,release.release);}
 });
}

