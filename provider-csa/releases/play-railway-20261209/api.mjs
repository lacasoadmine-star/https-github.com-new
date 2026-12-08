import {reportProviderFailure,networkFailureKind} from './provider-failure.mjs';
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
 const headers={accept:'application/json','content-type':'application/json','user-agent':'Superwin-CSA-Integration/1','X-Key-Id':env.CSA_KEY_ID,'X-Timestamp':timestamp,'X-Signature':signature};
 let target=HOST+path;
 if(observe&&env.CSA_WALLET_ORIGIN){
  if(env.CSA_WALLET_ORIGIN!=='https://superwin-csa-wallet-runtime-staging.up.railway.app')throw new ProviderError('PROVIDER_NOT_CONFIGURED',503);
  target=env.CSA_WALLET_ORIGIN+'/api/csa/play-session';
  headers['X-Superwin-Transport-Signature']=await signRequest(env.CSA_SECRET,timestamp,'POST','/internal/csa/sessions',signature+'\n'+body);
 }
 let r;try{r=await fetcher(target,{method,redirect:'error',headers,body:body||undefined,signal:AbortSignal.timeout(15000)});}catch(e){if(observe)await reportProviderFailure({kind:networkFailureKind(e)});const error=new ProviderError('PROVIDER_CONNECTION_UNAVAILABLE',502);error.diagnostic=String(e?.message||'Network request failed').slice(0,200);throw error;}
 const failure=observe&&!r.ok?r.clone():null;
 let data;try{data=await r.json();}catch{if(observe)await reportProviderFailure({response:failure,kind:'invalid_response'});throw new ProviderError(r.status===403?'PROVIDER_ACCESS_REFUSED':'PROVIDER_INVALID_RESPONSE',502);}
 if(!r.ok){if(failure)await reportProviderFailure({response:failure,kind:'invalid_response'});throw new ProviderError(typeof data.error==='string'&&/^[A-Z0-9_]+$/.test(data.error)?data.error:'PROVIDER_UNAVAILABLE',r.status);}
 return data;
}
export function launchUrl(data){
 let u;try{u=new URL(data?.launch_url);}catch{throw new ProviderError('PROVIDER_LAUNCH_INVALID');}
 if(u.protocol!=='https:'||u.username||u.password||!(u.hostname==='api.casinosoftwareaggregator.com'||(u.hostname==='eu-server.ssgportal.com'&&u.pathname==='/GameLauncher/Loader.aspx')))throw new ProviderError('PROVIDER_LAUNCH_INVALID');
 return u.href;
}
