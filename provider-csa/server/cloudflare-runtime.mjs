import{DASHBOARD_OVERVIEW_PATH}from'./dashboard-contract.mjs';
import{verifyOverviewOperator}from'./dashboard-overview.mjs';
import {createStandaloneWallet} from './standalone.mjs';
import {verifySignature,readBody,response} from './contract.mjs';
import {officialWalletPath,officialCallback,OFFICIAL_CLIENT_PATHS} from './route-contract.mjs';
// Request-scoped sockets prevent cross-request Worker I/O ownership errors.
// All funds remain in the original PostgreSQL ledger.
export function createCloudflareWallet({createPool,onError=()=>{}}){
 let initialized=false;
 return{async fetch(request,env,ctx){
  const path=new URL(request.url).pathname;
  if(!['/health','/api/csa/wallet','/api/csa/session'].includes(path)&&!officialWalletPath(path)&&path!==DASHBOARD_OVERVIEW_PATH)return response({error:'NOT_FOUND'},404);
  const methods=path==='/health'||path===DASHBOARD_OVERVIEW_PATH||OFFICIAL_CLIENT_PATHS.includes(path)?['GET']:path==='/api/csa/session'?['GET','POST']:['POST'];
  if(!methods.includes(request.method))return path==='/api/csa/wallet'?response({status:'ERROR'}):response({status:'ERROR',error:'METHOD_NOT_ALLOWED'},405);
  const failure=()=>path==='/api/csa/wallet'?response({status:'ERROR'}):path==='/health'?response({service:'superwin-csa-wallet',walletReady:false,currency:'ETB'},503):officialWalletPath(path)?response({status:'ERROR',error:'WALLET_UNAVAILABLE'},503):response({error:'CSA_WALLET_UNAVAILABLE'},503);
  if(!env.DATABASE_URL||!env.CSA_KEY_ID||!env.CSA_SECRET||!env.PLAYER_ORIGIN)return failure();
  let database;try{database=new URL(env.DATABASE_URL);if(!['postgres:','postgresql:'].includes(database.protocol)||!database.username||!database.password||database.hostname.endsWith('.railway.internal')||database.searchParams.get('sslmode')==='disable')throw Error();database.searchParams.set('sslmode','verify-full');}catch{return failure();}
  if((path==='/api/csa/session'||OFFICIAL_CLIENT_PATHS.includes(path))&&(!request.headers.get('cookie')||request.method==='POST'&&request.headers.get('origin')!==env.PLAYER_ORIGIN))return response({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(path===DASHBOARD_OVERVIEW_PATH&&!request.headers.get('cookie')&&!verifyOverviewOperator(request,env.SW_OPERATOR_INSPECT_SECRET,Date.now()))return response({error:'LOGIN_REQUIRED'},401);
  if(path==='/api/csa/wallet'||officialCallback(path)){
   const refused=()=>officialCallback(path)?response({status:'ERROR',error:'INVALID_SIGNATURE'},401):response({status:'ERROR'});
   try{const bytes=await readBody(request);if(!verifySignature(request.headers,bytes,{keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET}))return refused();request=new Request(request,{body:bytes});}catch(error){return officialCallback(path)&&error.code==='BODY_TOO_LARGE'?response({status:'ERROR',error:'BODY_TOO_LARGE'},413):refused();}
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
