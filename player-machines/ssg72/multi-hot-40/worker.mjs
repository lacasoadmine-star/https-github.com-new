// This module prepares additive Worker entries. It performs no publication.
export const M40_UI_PREFIX='/native-ui/m40/r2/';
export const M40_KV_PREFIX='m40-20261201-fresh/sha256/';
export const M40_UI_CSP="default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self' data:; frame-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";
const encoder=new TextEncoder();
const shaPattern=/^[a-f0-9]{64}$/;
const excluded=path=>/(?:^|\/)(?:data|integration)\.(?:js|mjs)$/i.test(decodeURIComponent(path));
const asBytes=value=>typeof value==='string'?encoder.encode(value):value instanceof Uint8Array?value:value instanceof ArrayBuffer?new Uint8Array(value):null;
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),byte=>byte.toString(16).padStart(2,'0')).join('');
const fault=(status,message)=>new Response(message,{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});

// A URL is taken only from the embedded release manifest. Request query strings,
// Referer, cookies and body never become an upstream request or a KV key.
export function createM40PresentationHandler({manifest,files={},fetchUpstream=fetch}={}){
 if(!Array.isArray(manifest)||!files||typeof files!=='object'||typeof fetchUpstream!=='function')throw Error('M40_RESOURCE_CONFIGURATION');
 const pins=new Map(),embedded=new Map(),inflight=new Map();
 for(const pin of manifest){
  if(typeof pin?.path!=='string'||!pin.path.startsWith(M40_UI_PREFIX)||pin.path.includes('?')||pin.path.includes('#')||new URL(pin.path,'https://superwin.invalid').pathname!==pin.path||excluded(pin.path)||!shaPattern.test(pin.sha256)||!Number.isSafeInteger(pin.bytes)||pin.bytes<0||pin.bytes>32*1024*1024||typeof pin.mime!=='string'||!/^[-\w.+]+\/[-\w.+]+(?:; charset=utf-8)?$/i.test(pin.mime)||pins.has(pin.path))throw Error('M40_RESOURCE_PIN');
  const fixed={...pin};
  if(Object.hasOwn(files,pin.path)){
   const body=asBytes(files[pin.path]);if(!body)throw Error('M40_EMBEDDED_RESOURCE');
   embedded.set(pin.path,body.slice());
  }else{
   let upstream;try{upstream=new URL(pin.url);}catch{throw Error('M40_FIXED_PUBLIC_UPSTREAM');}
   if(upstream.origin!=='https://static.ssg-public.com'||!upstream.pathname.startsWith('/cache/')||upstream.username||upstream.password||upstream.search||upstream.hash||excluded(upstream.pathname))throw Error('M40_FIXED_PUBLIC_UPSTREAM');
   fixed.url=upstream.href;
  }
  pins.set(pin.path,Object.freeze(fixed));
 }
 for(const path of Object.keys(files))if(!pins.has(path))throw Error('M40_UNPINNED_EMBEDDED_RESOURCE');
 async function verified(raw,pin){const bytes=asBytes(raw);if(!bytes||bytes.byteLength!==pin.bytes||await hash(bytes)!==pin.sha256)throw Error('M40_RESOURCE_INTEGRITY');return bytes;}
 async function load(pin,env){
  if(embedded.has(pin.path))return verified(embedded.get(pin.path),pin);
  const kv=env?.OLD70_ART;if(!kv||typeof kv.get!=='function'||typeof kv.put!=='function')throw Error('M40_RESOURCE_CACHE_UNAVAILABLE');
  const key=M40_KV_PREFIX+pin.sha256;
  if(inflight.has(key))return inflight.get(key);
  const pending=(async()=>{
   const cached=await kv.get(key,{type:'arrayBuffer'});
   if(cached!==null&&cached!==undefined)return verified(cached,pin);
   const response=await fetchUpstream(pin.url,{method:'GET',redirect:'error',headers:{accept:pin.mime}});
   if(response.status!==200)throw Error('M40_RESOURCE_UPSTREAM_UNAVAILABLE');
   const bytes=await verified(await response.arrayBuffer(),pin);
   await kv.put(key,bytes,{metadata:{sha256:pin.sha256,bytes:pin.bytes,mime:pin.mime}});
   return bytes;
  })();
  inflight.set(key,pending);
  try{return await pending;}finally{if(inflight.get(key)===pending)inflight.delete(key);}
 }
 return async function handleM40Presentation(request,env){
  const path=new URL(request.url).pathname;
  if(!path.startsWith(M40_UI_PREFIX))return null;
  if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{allow:'GET, HEAD','cache-control':'no-store'}});
  const pin=pins.get(path);if(!pin)return fault(404,'M40_RESOURCE_NOT_FOUND');
  let bytes;try{bytes=await load(pin,env);}catch{return fault(502,'M40_RESOURCE_UNAVAILABLE');}
  const etag='"'+pin.sha256+'"',headers={'content-type':pin.mime,'content-length':String(pin.bytes),'cache-control':'public, max-age=31536000, immutable',etag,'x-content-type-options':'nosniff','content-security-policy':M40_UI_CSP,'x-frame-options':'SAMEORIGIN','referrer-policy':'same-origin'};
  const matches=(request.headers.get('if-none-match')||'').split(',').some(value=>value.trim()==='*'||value.trim().replace(/^W\//,'')===etag);
  if(matches){delete headers['content-length'];return new Response(null,{status:304,headers});}
  return new Response(request.method==='HEAD'?null:bytes,{headers});
 };
}

const wrapperHtml='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Multi Hot40</title><style>html,body{margin:0;background:#000;height:100%;overflow:hidden}iframe{display:block;border:0;width:100%;height:100%;height:100svh}</style><iframe title="Multi Hot40" src="/native-ui/m40/r2/Slots/MultiHot40/Game.aspx" allow="autoplay; fullscreen" allowfullscreen></iframe></html>';
const modulePath=value=>{
 if(typeof value!=='string'||!/^\.\.?\/[a-zA-Z0-9_./-]+\.mjs$/.test(value))throw Error('M40_PREVIOUS_MODULE_PATH');
 return JSON.stringify(value);
};
// Rewrite the fetch descriptor before constructing the new object, retaining
// even non-enumerable/symbol properties, event handlers and the old prototype.
const preserveFetch=body=>'const d=Object.getOwnPropertyDescriptors(previous),f=d.fetch||{};d.fetch={configurable:f.configurable??true,enumerable:f.enumerable??true,writable:f.writable??true,value:async function(request,env,ctx){'+body+'}};export default Object.create(Object.getPrototypeOf(previous),d);\n';

export function buildM40PlayerEntry({previousModule='./requested82pairr1/entry.mjs',catalogueModule='./m40-catalogue-20261201.mjs'}={}){
 const old=modulePath(previousModule),headers={'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",'x-content-type-options':'nosniff','x-frame-options':'SAMEORIGIN'};
 const source='import previous from '+old+';export * from '+old+';import{adapt as a,ID as i,THUMB as q,URL as t,CATALOG as z}from '+modulePath(catalogueModule)+';const html='+JSON.stringify(wrapperHtml)+',headers='+JSON.stringify(headers)+';'+preserveFetch('const p=new URL(request.url).pathname;if(request.method==="GET"||request.method==="HEAD"){if(p==="/games/multihot40_native"||p===q)return new Response(null,{status:302,headers:{location:p===q?t:"/games/"+i,"cache-control":"no-store","referrer-policy":"no-referrer"}});if(p==="/games/"+i)return new Response(request.method==="HEAD"?null:html,{headers});}const r=await previous.fetch.call(previous,request,env,ctx);if((p==="/api/config"||p===z)&&request.method==="GET"&&r.status===200)try{const m=await previous.fetch.call(previous,new Request(new URL("/api/slots/games/"+i,request.url),request),env,ctx);if(m.status===200){const c=await r.clone()[p===z?"text":"json"](),n=a(c,await m.json());if(n!==c){const h=new Headers(r.headers);for(const k of ["content-length","content-encoding","etag","last-modified"])h.delete(k);h.set("cache-control","no-store");return new Response(typeof n==="string"?n:JSON.stringify(n),{headers:h});}}}catch{}return r;');
 if(encoder.encode(source).byteLength>=3000)throw Error('M40_MAIN_WRAPPER_SIZE');
 return source;
}

export function buildM40PresentationEntry({previousModule='./old70-entry.mjs',runtimeModule='./m40-worker.mjs',configModule='./m40-config.mjs'}={}){
 const old=modulePath(previousModule);
 return 'import previous from '+old+';export * from '+old+';import {createM40PresentationHandler} from '+modulePath(runtimeModule)+';import {manifest,files} from '+modulePath(configModule)+';const handle=createM40PresentationHandler({manifest,files});'+preserveFetch('const response=await handle(request,env,ctx);return response??previous.fetch.call(previous,request,env,ctx);');
}
