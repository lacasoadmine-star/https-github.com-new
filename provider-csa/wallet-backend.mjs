// Credentials cross only the private account-owned service binding.
// A caller cannot select a wallet destination or supply adapter credentials.
export async function walletBackend(env,path,init={},fetcher=fetch){
 if(!['/health','/api/csa/wallet','/api/csa/session'].includes(path))throw Error('WALLET_PATH_NOT_ALLOWED');
 if(env.CSA_WALLET?.handle)return env.CSA_WALLET.handle(new Request('https://wallet'+path,init),{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:env.PLAYER_ORIGIN});
 if(!env.CSA_WALLET_ORIGIN)throw Error('WALLET_NOT_CONFIGURED');
 const url=new URL(path,env.CSA_WALLET_ORIGIN);if(url.protocol!=='https:')throw Error('WALLET_ORIGIN_INVALID');
 return fetcher(new Request(url,init),{redirect:'error',signal:AbortSignal.timeout(path==='/health'?4000:7500)});
}
