import {officialWalletPath} from './server/route-contract.mjs';
// Credentials cross only the private account-owned service binding.
// A caller cannot select a wallet destination or supply adapter credentials.
export async function walletBackend(env,path,init={},fetcher=fetch){
 if(!['/health','/api/csa/wallet','/api/csa/session','/api/csa/play-session'].includes(path)&&!officialWalletPath(path))throw Error('WALLET_PATH_NOT_ALLOWED');
 if(env.CSA_WALLET?.handle)return env.CSA_WALLET.handle(new Request('https://wallet'+path,init),{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:env.PLAYER_ORIGIN});
 if(!env.CSA_WALLET_ORIGIN)throw Error('WALLET_NOT_CONFIGURED');
 const url=new URL(path,env.CSA_WALLET_ORIGIN);if(url.protocol!=='https:')throw Error('WALLET_ORIGIN_INVALID');
 return fetcher(new Request(url,init),{redirect:'error',signal:AbortSignal.timeout(path==='/health'?4000:7500)});
}

// Read-only public results use a separate path-bound proof, never a player
// cookie or the provider callback signature format.
export async function readWinnerFeed(env,period,{fetcher=fetch,now=Date.now()}={}){
 if(!['day','month'].includes(period)||!env.CSA_WALLET_ORIGIN||!env.CSA_SECRET)throw Error('WINNERS_NOT_CONFIGURED');
 const path='/api/csa/winners?period='+period,url=new URL(path,env.CSA_WALLET_ORIGIN);if(url.protocol!=='https:')throw Error('WALLET_ORIGIN_INVALID');
 const ts=String(Math.floor(now/1000)),bytes=new TextEncoder(),key=await crypto.subtle.importKey('raw',bytes.encode(env.CSA_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('HMAC',key,bytes.encode('superwin-public-winners-v1\n'+ts+'\nGET\n'+path)),proof=Array.from(new Uint8Array(signature),x=>x.toString(16).padStart(2,'0')).join('');
 return fetcher(new Request(url,{headers:{'x-sw-winners-time':ts,'x-sw-winners-proof':proof}}),{redirect:'error',signal:AbortSignal.timeout(4500)});
}

// Public, masked settled payouts only. Personal sessions, balances and movement
// callbacks never use this cache. Each environment and period has its own slot.
const winnerFeeds=new WeakMap();
export async function readCachedWinnerFeed(env,period,{read=readWinnerFeed,now=Date.now}={}){
 if(!['day','month'].includes(period))throw Error('INVALID_WINNERS_PERIOD');
 let cache=winnerFeeds.get(env);if(!cache){cache=new Map();winnerFeeds.set(env,cache);}
 const bucket=new Date(now()+3*3600000).toISOString().slice(0,period==='day'?10:7);
 let entry=cache.get(period);
 if(!entry||entry.bucket!==bucket||entry.until<=now()){
  entry={bucket,until:Infinity,promise:null};const current=entry;
  entry.promise=(async()=>{
   const response=await read(env,period);if(!response.ok)throw Error('WINNERS_UNAVAILABLE');
   const data=await response.json();if(data?.currency!=='ETB'||data.period!==period||!Array.isArray(data.winners)||data.winners.length>10)throw Error('WINNERS_INVALID');
   const winners=data.winners.flatMap(w=>typeof w.game_id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(w.game_id)&&typeof w.player==='string'&&/^\d{2}\*{4}\d{3}$/.test(w.player)&&Number.isSafeInteger(w.amount_minor)&&w.amount_minor>0&&typeof w.played_at==='string'&&Number.isFinite(Date.parse(w.played_at))?[{game_id:w.game_id,player:w.player,amount_minor:w.amount_minor,played_at:w.played_at}]:[]);
   const value={currency:'ETB',period,winners,...(typeof data.updated_at==='string'&&Number.isFinite(Date.parse(data.updated_at))?{updated_at:data.updated_at}:{})};
   current.until=now()+15000;return value;
  })().catch(error=>{if(cache.get(period)===current)cache.delete(period);throw error;});cache.set(period,entry);
 }
 return entry.promise;
}
