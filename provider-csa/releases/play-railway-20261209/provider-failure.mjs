// Failure classifications only. Never retain response text, identity, headers,
// credentials, launch URLs, request bodies, or provider session tokens.
const knownCodes=new Set(['AUTH_MISSING','AUTH_INVALID','AUTH_EXPIRED','ACCOUNT_SUSPENDED','INSUFFICIENT_CREDIT','WALLET_URL_MISSING','PLAYER_CONTACT_REQUIRED','CURRENCY_NOT_ENABLED','CURRENCY_NOT_SUPPORTED_BY_GAME','GAME_NOT_FOUND','GAME_NOT_AVAILABLE_IN_COUNTRY','LAUNCH_FAILED','RATE_LIMITED','INVALID_RETURN_URL','RETURN_URL_NOT_ALLOWED','WALLET_UNREACHABLE','WALLET_TIMEOUT']);
const kinds=new Set(['network_failure','timeout','redirect_refused','tls_failure','invalid_response']);
const contentKind=value=>{const type=String(value||'').split(';',1)[0].trim().toLowerCase();return type==='application/json'?'json':type==='text/html'?'html':type==='text/plain'?'text':type?'other':'absent';};
export function networkFailureKind(error){
 if(error?.name==='TimeoutError'||error?.name==='AbortError')return 'timeout';
 const message=String(error?.message||'');
 if(/redirect/i.test(message))return 'redirect_refused';
 if(/certificate|\btls\b|\bssl\b/i.test(message))return 'tls_failure';
 return 'network_failure';
}
async function readPrefix(response){
 if(!response?.body)return '';
 const reader=response.body.getReader(),chunks=[];let size=0,timer;
 const timed=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('DIAGNOSTIC_READ_TIMEOUT')),250);});
 try{
  while(size<8192){
   const part=await Promise.race([reader.read(),timed]);if(part.done)break;
   const piece=part.value.subarray(0,8192-size);chunks.push(piece);size+=piece.length;
  }
  const out=new Uint8Array(size);let offset=0;for(const part of chunks){out.set(part,offset);offset+=part.length;}
  return new TextDecoder().decode(out);
 }finally{clearTimeout(timer);void reader.cancel().catch(()=>{});reader.releaseLock();}
}
export async function reportProviderFailure({response,kind='invalid_response',logger=record=>console.warn(JSON.stringify(record))}={}){
 try{
  const record={event:'superwin_provider_session_failure',status:Number.isInteger(response?.status)?response.status:null,kind:kinds.has(kind)?kind:'invalid_response'};
  if(response){
   record.contentKind=contentKind(response.headers.get('content-type'));
   const text=await readPrefix(response).catch(()=>null);
   if(text===null)record.bodyKind='unreadable';
   else if(!text.trim())record.bodyKind='empty';
   else{
    let data;try{data=JSON.parse(text);}catch{}
    if(data&&typeof data==='object'){
     record.bodyKind='json';
     if(knownCodes.has(data.error))record.providerCode=data.error;
    }else if(/\berror\s*(?:code\s*)?[:#]?\s*(1101|1102|1015|1020|520|521|522|523|524|525|526)\b/i.test(text)){
     record.bodyKind='edge_error';record.edgeCode=Number(text.match(/\berror\s*(?:code\s*)?[:#]?\s*(1101|1102|1015|1020|520|521|522|523|524|525|526)\b/i)[1]);
    }else if(/502\s+bad\s+gateway|bad\s+gateway|upstream\s+(?:connect|connection|request|server|timeout)/i.test(text))record.bodyKind='gateway_error';
    else if(/<!doctype\s+html|<html[\s>]/i.test(text))record.bodyKind='html';
    else record.bodyKind='other';
   }
  }
  logger(record);
 }catch{/* A failed diagnostic never changes the original Play result. */}
}
