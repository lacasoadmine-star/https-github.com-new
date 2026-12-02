import {providerRequest,ProviderError} from './api.mjs';
const json=async response=>{try{return await response.json();}catch{throw new ProviderError('PLAYER_SESSION_UNAVAILABLE',503);}};
export async function playerSession(request,previous,env,ctx){
 const result=await previous.fetch(new Request(new URL('/api/machine-session',request.url),{headers:request.headers}),env,ctx);
 const session=await json(result);
 if(result.status===401||result.ok&&session.authenticated===false)return null;
 if(!result.ok||session.authenticated!==true)throw new ProviderError('PLAYER_SESSION_UNAVAILABLE',503);
 const profileResponse=await previous.fetch(new Request(new URL('/api/me',request.url),{headers:request.headers}),env,ctx),profile=await json(profileResponse);
 if(!profileResponse.ok||profile.role!=='player')throw new ProviderError('PLAYER_LOGIN_REQUIRED',401);
 const offered=profile.balance;
 if(!['number','string'].includes(typeof offered)||typeof offered==='string'&&!/^\d+$/.test(offered)||!Number.isSafeInteger(Number(offered))||Number(offered)<0)throw new ProviderError('PLAYER_WALLET_UNAVAILABLE',503);
 return {balance_minor:Number(offered)};
}
export async function walletReadiness(env,origin,{provider=providerRequest,fetcher=fetch}={}){
 // Readiness does not create a player, session, transfer or wager.
 const results=await Promise.allSettled([
  provider(env,'GET','/v1/account'),
  (async()=>{if(!env.CSA_WALLET_ORIGIN)return null;const target=new URL('/health',env.CSA_WALLET_ORIGIN);if(target.protocol!=='https:')return null;const r=await fetcher(target,{redirect:'error',signal:AbortSignal.timeout(4000)});if(!r.ok)return null;return r.json();})()
 ]);
 const account=results[0].status==='fulfilled'?results[0].value:null;
 const health=results[1].status==='fulfilled'?results[1].value:null;
 if(!health||health.service!=='superwin-csa-wallet'||health.walletReady!==true||health.currency!=='ETB')return {ready:false,reason:'WALLET_CONNECTION_PENDING'};
 if(!account||account.status!=='active'||account.wallet_url!==origin+'/api/csa/wallet')return {ready:false,reason:'WALLET_CONNECTION_PENDING'};
 if(!(Number(account.credit)>0))return {ready:false,reason:'PROVIDER_CREDIT_REQUIRED'};
 return {ready:true,reason:null};
}
export async function playContext({request,previous,env,ctx,game,provider,fetcher}){
 const session=await playerSession(request,previous,env,ctx),base={game_id:game.game_id,game_name:game.name.trim(),currency:'ETB',authenticated:!!session,balance_minor:session?.balance_minor??null};
 if(!session)return {...base,launch_mode:game.demo?'demo':'blocked',reason:game.demo?null:'DEMO_NOT_AVAILABLE'};
 const readiness=await walletReadiness(env,new URL(request.url).origin,{provider,fetcher});
 return {...base,launch_mode:readiness.ready?'real':'blocked',reason:readiness.reason};
}
