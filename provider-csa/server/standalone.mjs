import {installCsaWallet} from './handler.mjs';
import migrationSql from './migration.sql';
const json=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
// Dedicated receiver: it contains no legacy game runtime and creates no wallet.
export async function createStandaloneWallet({pool,overviewPool=pool,env=process.env,onError=()=>{},installSchema=true}={}){
 let handler=null;
 try{
  if(!pool||!env.CSA_KEY_ID||!env.CSA_SECRET||!env.DATABASE_URL||new URL(env.PLAYER_ORIGIN).protocol!=='https:')throw Error('CSA_CONFIGURATION_REQUIRED');
  handler=await installCsaWallet({fetch:()=>json({error:'NOT_FOUND'},404)},{pool,overviewPool,accountId:env.CSA_KEY_ID,keyId:env.CSA_KEY_ID,secret:env.CSA_SECRET,origin:env.PLAYER_ORIGIN,installSchema,migrationSql,onError,env});
 }catch{onError({event:'csa_wallet_initialization_failed'});}
 return {async fetch(request){
  const path=new URL(request.url).pathname;
  if(path==='/health')return json({service:'superwin-csa-wallet',walletReady:!!handler,currency:'ETB'},handler?200:503);
  if(handler)return handler.fetch(request);
  return path==='/api/csa/wallet'?json({status:'ERROR'}):json({error:'CSA_WALLET_UNAVAILABLE'},503);
 }};
}
