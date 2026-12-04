import {readFile} from 'node:fs/promises';
import {inspectDepositLedgerSurface} from './deposits-readiness.mjs';
import {initializeTelegramProof,createTelegramProof,configureTelegram} from './telegram-proof.mjs';
import {createChecketClient,MERCHANTS,phone} from './deposits-core.mjs';
import {createDepositStore} from './deposits-store.mjs';
import {createDeposits} from './deposits-handler.mjs';

const json=value=>Response.json(value,{headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
async function checketCall(env,method,path,body,fetcher){
 const r=await fetcher('https://api.check.et/api/v1'+path,{method,headers:{authorization:'Bearer '+env.CHECK_ET_API_KEY,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('CHECKET_ACCOUNT_ACCESS_UNAVAILABLE');
 const data=await r.json();if(!data||typeof data!=='object')throw Error('CHECKET_ACCOUNT_RESPONSE_INVALID');return data;
}
export async function configureChecketRecipients(env,{fetcher=fetch}={}){
 if(!/^chk_[A-Za-z0-9]+$/.test(env.CHECK_ET_API_KEY||''))throw Error('CHECKET_NOT_CONFIGURED');
 const data=await checketCall(env,'GET','/accounts',null,fetcher);
 if(!Array.isArray(data.accounts))throw Error('CHECKET_ACCOUNT_RESPONSE_INVALID');
 const accounts=data.accounts;
 for(const [bank,merchant]of Object.entries(MERCHANTS)){
  const same=accounts.some(a=>{try{return a.bank===bank&&phone(a.account_number)===merchant.phone;}catch{return false;}});
  if(!same){
   const result=await checketCall(env,'POST','/accounts',{bank,account_number:merchant.phone,label:'Nextwin '+(bank==='telebirr'?'Telebirr':'CBE Birr'),is_primary:false},fetcher);
   try{if(result.account?.bank!==bank||phone(result.account.account_number)!==merchant.phone)throw Error();}catch{throw Error('CHECKET_RECEIVER_NOT_CONFIRMED');}
  }
 }
 return {configured:true,recipients_confirmed:true};
}
export async function createPaymentIntegration({pool,env=process.env,fetcher=fetch}){
 const state={ledger_surface:null,database:false,checket:false,recipients_confirmed:false,telegram:false,automatic_credit:false,reason:'PAYMENT_INITIALIZING'};
 let handler=null,telegram=null;
 try{
  await initializeTelegramProof(pool);
  await pool.query(await readFile(new URL('./deposits-schema.sql',import.meta.url),'utf8'));
  state.database=true;
  state.ledger_surface=await inspectDepositLedgerSurface(pool);
  const client=createChecketClient({env,fetcher});
  // The deployed canonical legacy verification source is currently opaque.
  // Never substitute an unconditional true callback for its global claim guard.
  const store=createDepositStore({pool,legacyReady:false});
  handler=createDeposits({store,client});telegram=createTelegramProof({pool,env,fetcher});
  state.reason='LEGACY_PAYMENT_CLAIM_UNSAFE';
  if(env.SW_DEPOSIT_CONFIGURE_PROVIDER==='true'){
   try{const result=await configureChecketRecipients(env,{fetcher});state.checket=result.configured;state.recipients_confirmed=result.recipients_confirmed;}catch{state.reason='CHECKET_ACCOUNT_ACCESS_UNAVAILABLE';}
  }
  if(env.SW_DEPOSIT_CONFIGURE_BOT==='true'){
   try{const result=await configureTelegram(env,{fetcher});state.telegram=result.configured;}catch{if(state.reason==='PAYMENT_INITIALIZING')state.reason='TELEGRAM_NOT_CONFIRMED';}
  }
 }catch{state.reason='PAYMENT_DATABASE_NOT_READY';}
 return {state,async fetch(request){
  const path=new URL(request.url).pathname;if(!path.startsWith('/api/deposits/'))return null;
  if(path==='/api/deposits/readiness'&&request.method==='GET')return json({...state,currency:'ETB',model:'nextwin-uniform-4-85-v1',model_applied_to_provider_games:false});
  if(!state.database||!handler||!telegram)return Response.json({error:'PAYMENT_UNAVAILABLE'},{status:503,headers:{'cache-control':'no-store'}});
  return await telegram(request)||await handler(request);
 }};
}
