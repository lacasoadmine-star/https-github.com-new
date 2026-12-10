import {ProviderError, providerRequest} from './api.mjs';

const knownGood = new WeakMap();
const unavailable = {ready:false,reason:'WALLET_CONNECTION_PENDING'};

// Real launches validate the provider's wallet registration here, then execute
// create/open against the wallet. A separate readiness probe is not a grant.
export async function providerLaunchReadiness(env, origin, {
  now=Date.now,
  read=()=>providerRequest(env,'GET','/v1/account',undefined,{
    fetcher:(url,init)=>fetch(url,{...init,signal:AbortSignal.timeout(1800)})
  })
}={}) {
  const canonical=env.PLAYER_ORIGIN||origin;
  const cached=knownGood.get(env);
  if (cached?.canonical===canonical && cached.until>now()) return cached.result;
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
      knownGood.delete(env);
      return unavailable;
    }
    if (!(Number(account.credit)>0)) {
      knownGood.delete(env);
      return {ready:false,reason:'PROVIDER_CREDIT_REQUIRED'};
    }
    const result={ready:true,reason:null};
    knownGood.set(env,{canonical,until:now()+3000,result});
    return result;
  }
}
