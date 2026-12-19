import {createHash} from 'node:crypto';
import {CALLBACK_PATH,CsaWalletError,fail,readBody,response,validateMessage,verifySignature} from './contract.mjs';
import {officialCallback} from './route-contract.mjs';
import {officialMovement} from './official-contract.mjs';
import {auditProviderReceipts} from './provider-audit.mjs';
import pg from 'pg';
const deliveryHeaders=new Set(['content-length','x-csa-timestamp','x-csa-signature','cf-ray','x-railway-request-id','traceparent','tracestate']);
// JSON.parse resolves duplicate keys to the last value and rounds numbers to
// doubles. Check the literal top-level amount and keys before any admission.
// This runs only on valid JSON. Nested metadata and quoted text are opaque.
export function parseCallback(raw){
 let text,payload;
 try{
  text=new TextDecoder('utf-8',{fatal:true}).decode(raw);
  payload=JSON.parse(text);
 }catch{fail('INVALID_JSON');}
 if(!payload||typeof payload!=='object'||Array.isArray(payload))fail('INVALID_CALLBACK');
 let depth=0,amountLiteral;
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
  if(fields.has(key))fail('AMBIGUOUS_CALLBACK_FIELD');
  fields.add(key);
  if(key==='amount')amountLiteral=/^\s*(-?)(\d+)(?:\.(\d+))?(?:[Ee]([+-]?\d+))?\s*[,}]/.exec(text.slice(j+1));
 }
 if(!fields.has('amount'))return payload;
 if(!amountLiteral||!Number.isSafeInteger(payload.amount)||payload.amount<0)fail('INVALID_AMOUNT');
 const [,sign,whole,fraction='',exponent='0']=amountLiteral;
 const digits=(whole+fraction).replace(/^0+/,'');
 if(!digits)return payload;
 const significant=digits.replace(/0+$/,'');
 const power=Number(exponent)-fraction.length+digits.length-significant.length;
 if(sign||power<0||power>15||significant+'0'.repeat(power)!==String(payload.amount))fail('INVALID_AMOUNT');
 return payload;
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
 if(env===process.env&&env.CSA_KEY_ID&&env.DATABASE_URL){
  const createPool=()=>new pg.Pool({connectionString:env.DATABASE_URL,max:1,connectionTimeoutMillis:1500,idleTimeoutMillis:1000});
  setTimeout(()=>void auditProviderReceipts(createPool,env.CSA_KEY_ID),20000).unref();
 }
 return async request=>{
  const path=new URL(request.url).pathname,strict=officialCallback(path);
  const poll=path==='/api/csa/settlement-status'&&!!application.creditInbox;
  if(poll&&request.method!=='POST')return response({status:'UNVERIFIED'},405);
  if(path!==CALLBACK_PATH&&!strict&&!poll)return application.fetch(request);
  const refuse=(error,status)=>poll?response({status:'UNVERIFIED'},status):strict?response({status:'ERROR',error},status):response({status:'ERROR'});
  if(request.method!=='POST')return refuse('METHOD_NOT_ALLOWED',405);
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return refuse('JSON_REQUIRED',400);
  let payload,raw,debit;
  try{
   raw=await readBody(request);
   if(!verifySignature(request.headers,raw,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET}))fail('INVALID_SIGNATURE',401);
   payload=parseCallback(raw);
   if(!strict&&!poll){
    const message=validateMessage(payload);
    if(message.type==='debit')debit=message;
   }else if(application.creditInbox&&path==='/api/wallet/callback/debit'){
    debit=officialMovement(payload,'debit').message;
   }
  }catch(error){
   return error instanceof CsaWalletError?refuse(error.code,error.status):refuse('WALLET_UNAVAILABLE',503);
  }
  if(application.creditInbox&&(poll||path==='/api/wallet/callback/credit'||
     !strict&&payload.type==='credit'&&!payload.rollback&&payload.amount>0)){
   return application.creditInbox.accept(request,payload,raw,{poll,strict});
  }
  const deliver=()=>{
   const work=application.fetch(new Request(request,{body:new Uint8Array(raw)}));
   if(debit)application.creditInbox?.trackDebit(debit,work);
   return work;
  };
  if(strict||payload.type==='balance')return deliver();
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
