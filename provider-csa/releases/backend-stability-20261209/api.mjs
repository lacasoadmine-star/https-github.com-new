const HOST='https://api.casinosoftwareaggregator.com';
const utf8=new TextEncoder();
export class ProviderError extends Error {
 constructor(code,status=502){super(code);this.code=code;this.status=status;}
}
export async function signRequest(secret,timestamp,method,path,body=''){
 const key=await crypto.subtle.importKey('raw',utf8.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,utf8.encode([timestamp,method,path,body].join('\n')));
 return Array.from(new Uint8Array(sig),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function providerRequest(env,method,path,payload,{fetcher=fetch,now=Date.now()}={}){
 if(!env.CSA_KEY_ID||!env.CSA_SECRET)throw new ProviderError('PROVIDER_NOT_CONFIGURED',503);
 if(!/^\/v1\/[a-z0-9_/?=&.%-]+$/i.test(path))throw new ProviderError('INVALID_PROVIDER_PATH',400);
 const body=payload===undefined?'':JSON.stringify(payload),timestamp=String(Math.floor(now/1000));
 const signature=await signRequest(env.CSA_SECRET,timestamp,method,path,body);
 const observe=method==='POST'&&path==='/v1/sessions';
 let r;
 try{r=await fetcher(HOST+path,{method,redirect:'error',headers:{accept:'application/json','content-type':'application/json','user-agent':'Superwin-CSA-Integration/1','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature},body:body||undefined,signal:AbortSignal.timeout(15000)});}
 catch(error){if(observe)reportSessionFailure({kind:['TimeoutError','AbortError'].includes(error?.name)?'timeout':'network_failure'});throw new ProviderError('PROVIDER_CONNECTION_UNAVAILABLE',502);}
 const limit=method==='GET'&&path.split('?')[0]==='/v1/games'?16*1024*1024:1024*1024;
 return readProviderResponse(r,{observe,limit});
}

export function launchUrl(data){
 let u;try{u=new URL(data?.launch_url);}catch{throw new ProviderError('PROVIDER_LAUNCH_INVALID');}
 if(u.protocol!=='https:'||u.username||u.password||!(u.hostname==='api.casinosoftwareaggregator.com'||(u.hostname==='eu-server.ssgportal.com'&&u.pathname==='/GameLauncher/Loader.aspx')))throw new ProviderError('PROVIDER_LAUNCH_INVALID');
 return u.href;
}

const sessionCodes=new Set(['LAUNCH_FAILED','GAME_NOT_FOUND','GAME_NOT_AVAILABLE_IN_COUNTRY','CURRENCY_NOT_ENABLED','CURRENCY_NOT_SUPPORTED_BY_GAME','PLAYER_CONTACT_REQUIRED','INSUFFICIENT_CREDIT','INVALID_SIGNATURE','INVALID_KEY','RATE_LIMITED']);
function reportSessionFailure({response,kind,body='',size=0,code}={}){
 try{
  const mime=(response?.headers.get('content-type')||'').split(';',1)[0].trim().toLowerCase();
  const mimeCategory=!mime?'none':mime==='application/json'||mime.endsWith('+json')?'json':mime==='text/html'?'html':mime.startsWith('text/')?'text':'other';
  const sample=body.slice(0,65536).toLowerCase();
  const bodyClassification=!size?'empty':sample.includes('/cdn-cgi/challenge-platform/')||sample.includes('cf-chl-')?'challenge':/bad gateway|gateway time.?out|^\s*error code:\s*502\s*$/.test(sample)?'gateway':/<!doctype\s+html|<html[\s>]/.test(sample)?'html_document':'unclassified';
  console.warn({event:'csa_provider_session_failure',upstreamStatus:response?.status||0,mimeCategory,bodyBytes:size,bodyClassification,kind,providerCode:sessionCodes.has(code)?code:'unclassified',attempts:1});
 }catch{}
}
async function readProviderResponse(response,{observe=false,limit=1024*1024}={}){
 const reader=response.body?.getReader(),parts=[];let size=0;
 try{
  if(reader)while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel().catch(()=>{});throw Error('BODY_LIMIT');}parts.push(value);}
 }catch(error){if(observe)reportSessionFailure({response,kind:error?.message==='BODY_LIMIT'?'body_limit':'body_read_failed',size});throw new ProviderError('PROVIDER_INVALID_RESPONSE',502);}
 finally{reader?.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
 const text=new TextDecoder().decode(bytes);let data;
 try{data=JSON.parse(text);}catch{
  if(observe)reportSessionFailure({response,kind:'invalid_json',body:text,size});
  const code=response.status===502?'PROVIDER_GATEWAY_UNAVAILABLE':response.status===403?'PROVIDER_ACCESS_REFUSED':'PROVIDER_INVALID_RESPONSE';
  throw new ProviderError(code,response.ok?502:response.status);
 }
 if(!data||typeof data!=='object'||Array.isArray(data)){
  if(observe)reportSessionFailure({response,kind:'invalid_shape',body:text,size});throw new ProviderError('PROVIDER_INVALID_RESPONSE',502);
 }
 if(!response.ok){
  const code=typeof data.error==='string'&&/^[A-Z0-9_]{1,64}$/.test(data.error)?data.error:'PROVIDER_UNAVAILABLE';
  if(observe)reportSessionFailure({response,kind:'provider_refusal',size,code});throw new ProviderError(code,response.status);
 }
 return data;
}
