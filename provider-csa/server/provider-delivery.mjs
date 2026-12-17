import {createHash} from 'node:crypto';
import {verifySignature,validateMessage,readBody} from './contract.mjs';
import {auditProviderReceipts} from './provider-audit.mjs';
import pg from 'pg';
const deliveryHeaders=new Set(['content-length','x-csa-timestamp','x-csa-signature','cf-ray','x-railway-request-id','traceparent','tracestate']);
// JSON.parse resolves duplicate keys to the last value and rounds numbers to
// doubles. Check the literal top-level amount and keys before any admission.
// This runs only on valid JSON. Nested metadata and quoted text are opaque.
function unambiguousMovement(text,payload){
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return false;
 let depth=0;
 const fields=new Set();
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='{'||c==='['){depth++;continue;}
  if(c==='}'||c===']'){depth--;continue;}
  if(c!=='"')continue;
  const start=i++;
  while(i<text.length&&text[i]!=='"'){if(text[i]==='\\')i++;i++;}
  if(depth!==1)continue;
  let j=i+1;
  while(j<text.length&&/\s/.test(text[j]))j++;
  if(text[j]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1));
  if(fields.has(key))return false;
  fields.add(key);
  if(key!=='amount')continue;
  const literal=/^\s*(-?)(\d+)(?:\.(\d+))?(?:[Ee]([+-]?\d+))?\s*[,}]/.exec(text.slice(j+1));
  if(!literal||!Number.isSafeInteger(payload.amount)||payload.amount<0)return false;
  const digits=(literal[2]+(literal[3]||'')).replace(/^0+/,'');
  if(!digits)continue;
  const significant=digits.replace(/0+$/,'');
  const power=Number(literal[4]||0)-(literal[3]?.length||0)+digits.length-significant.length;
  if(literal[1]||power<0||power>15||significant+'0'.repeat(power)!==String(payload.amount))return false;
 }
 return true;
}
function movementIdentity(request,payload){
 // Proof is verified independently for every delivery. A provider retry may
 // have a new delivery timestamp or JSON key order. Keep every other payload
 // field (including unknown metadata) and all non-delivery headers in the key.
 // Only the key is normalized; forward the original signed bytes unchanged.
 const context=[request.url,[...request.headers].filter(([key])=>!deliveryHeaders.has(key))];
 const identity=Object.fromEntries(Object.keys(payload).filter(key=>key!=='timestamp').sort().map(key=>[key,payload[key]]));
 return createHash('sha256').update(JSON.stringify(context)).update('\0').update(JSON.stringify(identity)).digest('hex');
}
async function captureResponse(response){
 return{body:response.body?new Uint8Array(await response.arrayBuffer()):null,status:response.status,statusText:response.statusText,headers:response.headers};
}
// Verify each delivery before the shared payment handler. Only concurrent
// copies may join. A later retry always reads the durable wallet journal.
export function providerDelivery(application,env=process.env){
 const active=new Map();
 const refuse=()=>Response.json({status:'ERROR'},{headers:{'cache-control':'private, no-store'}});
 if(env===process.env&&env.CSA_KEY_ID&&env.DATABASE_URL){
  const createPool=()=>new pg.Pool({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
  setTimeout(()=>void auditProviderReceipts(createPool,env.CSA_KEY_ID),20000).unref();
 }
 return async request=>{
  if(new URL(request.url).pathname!=='/api/csa/wallet')return application.fetch(request);
  if(request.method!=='POST'||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return refuse();
  let payload,raw;
  try{
   raw=await readBody(request);
   if(!verifySignature(request.headers,raw,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET}))return refuse();
   const text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
   payload=JSON.parse(text);
   if(!unambiguousMovement(text,payload))return refuse();
   validateMessage(payload);
  }catch{return refuse();}
  const deliver=()=>application.fetch(new Request(request,{body:new Uint8Array(raw)}));
  if(payload.type==='balance')return deliver();
  const key=movementIdentity(request,payload);
  let work=active.get(key);
  if(!work){
   if(active.size>=4096)return deliver();
   work=Promise.resolve().then(deliver).then(captureResponse);
   active.set(key,work);
   const clear=()=>active.delete(key);
   work.then(clear,clear);
  }
  const reply=await work;
  return new Response(reply.body,reply);
 };
}
