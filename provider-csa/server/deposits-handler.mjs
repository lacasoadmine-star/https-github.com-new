import {receiptReference,fail} from './deposits-core.mjs';
const ALLOWED=Object.freeze(['https://superwin-player.apdiy61.workers.dev','https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net']);
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
async function body(request,keys){if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))fail('JSON_REQUIRED',415);const declared=Number(request.headers.get('content-length'));if(declared>8192)fail('BODY_TOO_LARGE',413);const reader=request.body?.getReader();let size=0,parts=[];if(reader)try{while(true){const{value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();fail('BODY_TOO_LARGE',413);}parts.push(value);}}finally{reader.releaseLock();}const all=new Uint8Array(size);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.length;}let input;try{input=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));}catch{fail('INVALID_JSON',400);}if(!input||Array.isArray(input)||typeof input!=='object'||Object.keys(input).some(k=>!keys.includes(k)))fail('INVALID_DEPOSIT_FIELDS',422);return input;}
export function createDeposits({store,client,origins=ALLOWED}={}){
 if(!store||!client||!Array.isArray(origins)||origins.some(o=>!ALLOWED.includes(o)))fail('DEPOSIT_CONFIGURATION_INVALID',503);
 return async function deposits(request){const url=new URL(request.url),path=url.pathname;if(!path.startsWith('/api/deposits/'))return null;
  try{
   if(request.method==='GET'&&path==='/api/deposits/config'){const config=await store.configuration(request);return json({...config,ready:config.ready&&client.configured,...(!client.configured?{reason:'CHECKET_UNAVAILABLE'}:{})});}
   const match=path.match(/^\/api\/deposits\/intents\/([a-f0-9-]{36})(\/verify)?$/);
   if(request.method==='GET'&&match&&!match[2])return json(await store.get(request,match[1]));
   if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
   if(!origins.includes(request.headers.get('origin')))fail('INVALID_ORIGIN',403);
   if(path==='/api/deposits/intents'){const input=await body(request,['bank','payer_phone','key']);if(!client.configured)fail('CHECKET_UNAVAILABLE',503);return json(await store.createIntent(request,input),201);}
   if(match?.[2]){const input=await body(request,['sms','reference']);if((typeof input.sms==='string')===(typeof input.reference==='string'))fail('ONE_PAYMENT_REFERENCE_REQUIRED',422);const ref=receiptReference(input.sms??input.reference);const prepared=await store.prepare(request,match[1],ref);if(prepared.complete)return json(prepared.value);let receipt;try{receipt=await client.verify(prepared.intent);}catch(error){return json(await store.pending(request,match[1],error.code||'PAYMENT_REVIEW_REQUIRED'));}try{return json(await store.settle(request,match[1],receipt));}catch(error){if(error.status===401||error.status===404)throw error;return json(await store.pending(request,match[1],error.code||'PAYMENT_REVIEW_REQUIRED'));}}
   return json({error:'NOT_FOUND'},404);
  }catch(error){return json({error:/^[A-Z_]{5,80}$/.test(error.code||'')?error.code:'DEPOSIT_TEMPORARILY_UNAVAILABLE'},error.status||503);}
 };
}
