import {createStandaloneWallet} from './standalone.mjs';
import {verifySignature,readBody,response} from './contract.mjs';
// Request-scoped sockets prevent cross-request Worker I/O ownership errors.
// All funds remain in the original PostgreSQL ledger.
export function createCloudflareWallet({createPool,onError=()=>{}}){
 let initialized=false;
 return{async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(!['/health','/api/csa/wallet','/api/csa/session'].includes(path))return response({error:'NOT_FOUND'},404);
  if(request.method!==(path==='/health'?'GET':'POST'))return response({error:'METHOD_NOT_ALLOWED'},405);
  const failure=()=>path==='/api/csa/wallet'?response({status:'ERROR'}):path==='/health'?response({service:'superwin-csa-wallet',walletReady:false,currency:'ETB'},503):response({error:'CSA_WALLET_UNAVAILABLE'},503);
  if(!env.DATABASE_URL||!env.CSA_KEY_ID||!env.CSA_SECRET||!env.PLAYER_ORIGIN)return failure();
  let database;try{database=new URL(env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(database.protocol)||!database.username||!database.password||database.hostname.endsWith('.railway.internal')||database.searchParams.get('sslmode')==='disable')throw Error();database.searchParams.set('sslmode','verify-full');}catch{return failure();}
  if(path==='/api/csa/session'&&(request.headers.get('origin')!==env.PLAYER_ORIGIN||!request.headers.get('cookie')))return response({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(path==='/api/csa/wallet'){
   try{const bytes=await readBody(request);if(!verifySignature(request.headers,bytes,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET}))return response({status:'ERROR'});request=new Request(request,{body:bytes});}catch{return response({status:'ERROR'});}
  }
  let pool;
  try{
   pool=createPool(database.href);
   const app=await createStandaloneWallet({pool,env,onError,installSchema:!initialized});
   const health=await app.fetch(new Request('https://wallet/health'));if(!health.ok){initialized=false;return failure();}
   // Health verifies connectivity even after an isolate has initialized.
   if(path==='/health'){await pool.query('SELECT 1');initialized=true;return health;}
   initialized=true;return await app.fetch(request);
  }catch{onError({event:'csa_cloudflare_wallet_unavailable'});return failure();}
  finally{if(pool){const closing=Promise.resolve().then(()=>pool.end()).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(closing);else await closing;}}
 }};
}
