import {ProviderError, providerRequest} from './api.mjs';

const knownGood = new WeakMap();
const unavailable = {ready:false,reason:'WALLET_CONNECTION_PENDING'};
const validForMs = 3000;
const shards = 8;

function accountReader(env){
  return ()=>providerRequest(env,'GET','/v1/account',undefined,{
    fetcher:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(1800)})
  });
}

async function checkAccount(canonical,read) {
  for (let attempt=0;attempt<2;attempt++) {
    let account;
    try {
      account=await read();
    } catch (error) {
      const temporary=error instanceof ProviderError &&
        [502,503,504].includes(error.status) && error.code!=='PROVIDER_NOT_CONFIGURED';
      if (attempt===0 && temporary) continue;
      return unavailable;
    }
    if (account?.status!=='active' ||
        ![canonical.replace(/\/$/,'')+'/api/csa/wallet','https://superwinn.net/api/csa/wallet'].includes(account.wallet_url)) {
      return unavailable;
    }
    if (!(Number(account.credit)>0)) {
      return {ready:false,reason:'PROVIDER_CREDIT_REQUIRED'};
    }
    return {ready:true,reason:null};
  }
}

// This shared promise stays inside its Durable Object. It contains only a
// short-lived account verdict and is never used as a Player or Play grant.
export function createProviderReadinessCoordinator(env,{now=Date.now,read=accountReader(env)}={}){
  const canonical=env.PLAYER_ORIGIN;
  let snapshot,pending;
  return async ()=>{
    if(!canonical)return {...unavailable,until:0};
    if(snapshot?.until>now())return snapshot;
    if(!pending){
      pending=checkAccount(canonical,read).then(result=>{
        snapshot={...result,until:now()+(result.ready?validForMs:750)};
        return snapshot;
      }).finally(()=>{pending=null;});
    }
    return pending;
  };
}

// Real launches validate the provider registration before create/open. The
// existing authenticated wallet and studio session remain authoritative.
export async function providerLaunchReadiness(env,origin,{now=Date.now,read=accountReader(env),slot}={}){
  const canonical=env.PLAYER_ORIGIN||origin;
  const cached=knownGood.get(env);
  if(cached?.canonical===canonical&&cached.until>now())return cached.result;
  if(Number.isSafeInteger(slot)&&env.PLAYER_ORIGIN&&env.REQUEST_GUARD?.getByName){
    try{
      const verdict=await env.REQUEST_GUARD.getByName('provider-play-readiness:v1:'+slot%shards).providerPlayReadiness();
      if(verdict?.ready===true&&verdict.reason===null&&verdict.until>now()&&verdict.until<=now()+validForMs){
        const result={ready:true,reason:null};
        knownGood.set(env,{canonical,until:verdict.until,result});
        return result;
      }
      if(verdict?.ready===false&&verdict.reason==='PROVIDER_CREDIT_REQUIRED')return {ready:false,reason:verdict.reason};
      return unavailable;
    }catch(error){
      // The previous version can still serve a coordinator during rollout.
      if(!/no such method|does not implement|does not exist|not a function/i.test(String(error?.message)))return unavailable;
    }
  }
  const result=await checkAccount(canonical,read);
  if(result.ready)knownGood.set(env,{canonical,until:now()+validForMs,result});
  else knownGood.delete(env);
  return result;
}
