import {officialWalletPath} from './server/route-contract.mjs';
// Credentials cross only the private account-owned service binding.
// A caller cannot select a wallet destination or supply adapter credentials.
export async function walletBackend(env,path,init={},fetcher=fetch){
 if(!['/health','/api/csa/wallet','/api/csa/session','/api/csa/play-session'].includes(path)&&!officialWalletPath(path))throw Error('WALLET_PATH_NOT_ALLOWED');
 if(env.CSA_WALLET?.handle)return env.CSA_WALLET.handle(new Request('https://wallet'+path,init),{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:env.PLAYER_ORIGIN});
 if(!env.CSA_WALLET_ORIGIN)throw Error('WALLET_NOT_CONFIGURED');
 const url=new URL(path,env.CSA_WALLET_ORIGIN);if(url.protocol!=='https:')throw Error('WALLET_ORIGIN_INVALID');
 const response=await fetcher(new Request(url,init),{redirect:'manual',signal:AbortSignal.timeout(path==='/health'?4000:7500)});
 if(response.status>=300&&response.status<400)throw Error('WALLET_REDIRECT_REFUSED');
 return response;
}

// Read-only public results use a separate path-bound proof, never a player
// cookie or the provider callback signature format.
export async function readWinnerFeed(env,period,{fetcher=fetch,now=Date.now()}={}){
 if(!['day','month'].includes(period)||!env.CSA_WALLET_ORIGIN||!env.CSA_SECRET)throw Error('WINNERS_NOT_CONFIGURED');
 const path='/api/csa/winners?period='+period,url=new URL(path,env.CSA_WALLET_ORIGIN);if(url.protocol!=='https:')throw Error('WALLET_ORIGIN_INVALID');
 const ts=String(Math.floor(now/1000)),bytes=new TextEncoder(),key=await crypto.subtle.importKey('raw',bytes.encode(env.CSA_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,bytes.encode('superwin-public-winners-v1\n'+ts+'\nGET\n'+path)),proof=Array.from(new Uint8Array(signature),x=>x.toString(16).padStart(2,'0')).join('');
 const response=await fetcher(new Request(url,{headers:{'x-sw-winners-time':ts,'x-sw-winners-proof':proof}}),{redirect:'manual',signal:AbortSignal.timeout(4500)});
 if(response.status>=300&&response.status<400)throw Error('WINNERS_REDIRECT_REFUSED');
 return response;
}
