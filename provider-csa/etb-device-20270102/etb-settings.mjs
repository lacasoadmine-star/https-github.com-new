import {providerRequest} from './api.mjs';

// Each active registration coordinator observes account-wide play currency
// settings at most once per hour while resident. No balance, credential,
// session, player, or other currency value leaves the coordinator.
export function observeEtbSettings(env,ctx,{now=Date.now,read=providerRequest,log=console.info}={}){
 let next=0;
 return ()=>{
  if(!ctx?.waitUntil||now()<next)return;
  next=now()+3600000;
  const check=async()=>{
   let state='unavailable';
   try{
    const data=await read(env,'GET','/v1/currencies');
    const enabled=Array.isArray(data.currencies)?data.currencies.includes('ETB'):null;
    const places=data.minor_units?.ETB;
    state=enabled===false?'disabled':enabled===null||places===undefined?'unknown':
      places!==2?'precision_mismatch':data.default==='ETB'?'enabled_two_default':'enabled_two_explicit';
   }catch{}
   log({event:'sw_etb_settings',state});
  };
  try{ctx.waitUntil(check().catch(()=>{}));}catch{}
 };
}
