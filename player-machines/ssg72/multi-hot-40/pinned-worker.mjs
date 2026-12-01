import {createM40PresentationHandler,M40_UI_PREFIX,M40_KV_PREFIX} from './worker.mjs';
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',value)),b=>b.toString(16).padStart(2,'0')).join('');
// One immutable, user-owned public source artifact. Never a request parameter,
// account response, private environment archive or remotely supplied code.
export function createM40PinnedPresentationHandler({url,bytes,sha256},{fetchArtifact=fetch}={}){
 const parsed=new URL(url);
 if(parsed.origin!=='https://raw.githubusercontent.com'||!/^\/lacasoadmine-star\/https-github\.com-new\/[a-f0-9]{40}\/player-machines\/ssg72\/multi-hot-40\/release\/client-config\.json$/.test(parsed.pathname)||parsed.search||parsed.hash||!Number.isSafeInteger(bytes)||bytes<1||bytes>8*1024*1024||!/^[a-f0-9]{64}$/.test(sha256))throw Error('M40_PUBLIC_CONFIGURATION_PIN');
 let pending=null;
 async function load(env){
  const key=M40_KV_PREFIX+'config/'+sha256,kv=env?.OLD70_ART;if(!kv?.get||!kv?.put)throw Error('M40_RESOURCE_CACHE_UNAVAILABLE');
  let raw=await kv.get(key,{type:'arrayBuffer'}),missing=raw===null||raw===undefined;
  if(missing){const response=await fetchArtifact(url,{redirect:'error',headers:{accept:'application/json'}});if(response.status!==200)throw Error('M40_PUBLIC_CONFIGURATION_UNAVAILABLE');
   const reader=response.body.getReader(),chunks=[];let size=0;try{for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>bytes)throw Error('M40_PUBLIC_CONFIGURATION_SIZE');chunks.push(next.value);}}catch(error){await reader.cancel();throw error;}finally{reader.releaseLock();}
   raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
  }
  if(raw.byteLength!==bytes||await hash(raw)!==sha256)throw Error('M40_PUBLIC_CONFIGURATION_INTEGRITY');
  const config=JSON.parse(new TextDecoder().decode(raw));
  if(config.schema!=='superwin/m40-native-client-configuration/v1')throw Error('M40_PUBLIC_CONFIGURATION_SCHEMA');
  const handler=createM40PresentationHandler(config);
  if(missing)await kv.put(key,raw,{metadata:{sha256,bytes}});
  return handler;
 }
 return async(request,env)=>{
  if(!new URL(request.url).pathname.startsWith(M40_UI_PREFIX))return null;
  try{pending??=load(env);const handle=await pending;return await handle(request,env);}
  catch{pending=null;return new Response('Multi Hot40 is temporarily unavailable.',{status:503,headers:{'content-type':'text/plain','cache-control':'no-store'}});}
 };
}
