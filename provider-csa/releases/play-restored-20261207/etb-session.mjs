import {ProviderError,providerRequest,launchUrl} from './api.mjs';

// A requested currency is not evidence of the currency actually opened.
// Preserve the provider URL; never rewrite its balance, token or currency.
export function realEtbLaunch(data,playerId){
 if(data?.currency!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
 if(data.demo!==false||data.player_id!==playerId)throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 const target=launchUrl(data),url=new URL(target);
 for(const [key,value] of url.searchParams){
  if(/^(?:currency|currency_code|currencycode|curr|ccy)$/i.test(key)&&value.toUpperCase()!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
  if(/^(?:demo|is_demo|isDemo)$/i.test(key)&&/^(?:true|1|yes)$/i.test(value))throw new ProviderError('PROVIDER_SESSION_INVALID',502);
  if(/^(?:token|portalname|mode)$/i.test(key)&&/^demo$/i.test(value))throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 }
 if(/^\/demo(?:\/|$)/i.test(url.pathname))throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 return target;
}

const currencyCache=new WeakMap();
export async function currencyStatus(env,{provider=providerRequest,now=Date.now}={}){
 const cached=currencyCache.get(env);
 if(cached&&cached.until>now())return cached.promise;
 const entry={until:Infinity,promise:null};
 entry.promise=(async()=>{
  const data=await provider(env,'GET','/v1/currencies');
  if(!Array.isArray(data?.currencies))throw new ProviderError('PROVIDER_INVALID_RESPONSE',502);
  const enabled=data.currencies.includes('ETB'),units=data.minor_units?.ETB;
  const reason=!enabled?'CURRENCY_NOT_ENABLED':units!==2?'PROVIDER_CURRENCY_PRECISION_MISMATCH':null;
  entry.until=now()+60000;
  return {currency:'ETB',enabled,minor_units:Number.isInteger(units)?units:null,ready:reason===null,reason};
 })().catch(error=>{if(currencyCache.get(env)===entry)currencyCache.delete(env);throw error;});
 currencyCache.set(env,entry);return entry.promise;
}

// Share only requests that are still running for the same authenticated
// browser, game, device and grant. Completed launch URLs are never cached.
const launches=new WeakMap();
export async function coalesceLaunch(env,request,body,direct,action){
 let pending=launches.get(env);if(!pending){pending=new Map();launches.set(env,pending);}
 const cookie=request.headers.get('cookie')||'';
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(cookie));
 const identity=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const key=JSON.stringify([new URL(request.url).origin,identity,body.game_id,body.play_id||null,body.device||'desktop',direct,body.profile!==undefined]);
 let result=pending.get(key);
 if(!result){
  if(pending.size>=256)return action();
  result=(async()=>{const response=await action();return {status:response.status,statusText:response.statusText,headers:[...response.headers],body:await response.arrayBuffer()};})();
  pending.set(key,result);
  result.then(()=>{if(pending.get(key)===result)pending.delete(key);},()=>{if(pending.get(key)===result)pending.delete(key);});
 }
 const response=await result;
 return new Response(response.body.slice(0),response);
}
