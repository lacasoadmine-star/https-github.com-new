// A bounded, one-shot transport check. No database, Player, Play grant, wallet
// movement, or valid game-session payload is available to this process.
import {createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const HOST='https://api.casinosoftwareaggregator.com';
const codes=new Set(['AUTH_MISSING','AUTH_INVALID','AUTH_EXPIRED','ACCOUNT_SUSPENDED','INSUFFICIENT_CREDIT','WALLET_URL_MISSING','PLAYER_CONTACT_REQUIRED','CURRENCY_NOT_ENABLED','CURRENCY_NOT_SUPPORTED_BY_GAME','GAME_NOT_FOUND','GAME_NOT_AVAILABLE_IN_COUNTRY','LAUNCH_FAILED','RATE_LIMITED','INVALID_RETURN_URL','RETURN_URL_NOT_ALLOWED','WALLET_UNREACHABLE','WALLET_TIMEOUT','VALIDATION_ERROR','INVALID_REQUEST','GAME_ID_REQUIRED','PLAYER_ID_REQUIRED']);
export async function checkTransport({env=process.env,fetcher=fetch,now=Date.now,log=record=>console.info(JSON.stringify(record))}={}){
 if(!env.CSA_KEY_ID||!env.CSA_SECRET){log({event:'superwin_railway_transport_check',kind:'configuration_missing'});return false;}
 for(const [method,path,body] of [['GET','/v1/account',''],['POST','/v1/sessions','{}']]){
  const timestamp=String(Math.floor(now()/1000)),signature=createHmac('sha256',env.CSA_SECRET).update([timestamp,method,path,body].join('\n')).digest('hex'),started=now();
  const record={event:'superwin_railway_transport_check',operation:method==='GET'?'account':'empty_session_validation'};
  try{
   const r=await fetcher(HOST+path,{method,redirect:'error',headers:{accept:'application/json','content-type':'application/json','user-agent':'Superwin-CSA-Integration/1','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature},body:body||undefined,signal:AbortSignal.timeout(15000)});
   record.status=r.status;record.durationMs=Math.max(0,now()-started);
   const type=(r.headers.get('content-type')||'').split(';',1)[0].trim().toLowerCase();record.contentKind=type==='application/json'?'json':type==='text/plain'?'text':type==='text/html'?'html':'other';
   // Discard the body. In particular, an unexpected success must never print
   // account data or a credential-bearing provider session response.
   if(!r.ok&&record.contentKind==='json'){
    const reader=r.body?.getReader();let size=0,parts=[];
    if(reader)try{while(size<8192){const part=await reader.read();if(part.done)break;const chunk=part.value.subarray(0,8192-size);parts.push(chunk);size+=chunk.length;}}finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
    const text=Buffer.concat(parts.map(p=>Buffer.from(p))).toString('utf8');let data;try{data=JSON.parse(text);}catch{}
    if(codes.has(data?.error))record.providerCode=data.error;
   }else if(r.body)void r.body.cancel().catch(()=>{});
   record.kind=method==='POST'&&r.ok?'unexpected_acceptance':r.ok?'accepted':'refused';
  }catch(error){record.kind=error?.name==='TimeoutError'||error?.name==='AbortError'?'timeout':'network_failure';record.durationMs=Math.max(0,now()-started);}
  log(record);
 }
 return true;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await checkTransport();
