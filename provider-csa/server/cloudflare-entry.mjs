import pg from 'pg';
import {WorkerEntrypoint} from 'cloudflare:workers';
import {createCloudflareWallet} from './cloudflare-runtime.mjs';
const wallet=createCloudflareWallet({
 createPool:connectionString=>{const pool=new pg.Pool({connectionString,max:2,connectionTimeoutMillis:2000,idleTimeoutMillis:1000});pool.on('error',()=>{});return pool;},
 onError:event=>console.error(JSON.stringify(event))
});
export class CsaWallet extends WorkerEntrypoint {
 handle(request,configuration){
  return wallet.fetch(request,{...this.env,CSA_KEY_ID:configuration?.keyId,CSA_SECRET:configuration?.secret,PLAYER_ORIGIN:configuration?.origin},this.ctx);
 }
}
// Never expose the private RPC methods through a public HTTP listener.
export default{fetch(){return new Response('Not found',{status:404});}};
