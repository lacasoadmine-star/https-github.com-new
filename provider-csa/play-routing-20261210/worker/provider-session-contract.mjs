import {ProviderError,launchUrl} from './api.mjs';
import {scopeCorrelation,grantCorrelation} from './wallet-trace.mjs';

const gameIdPattern=/^[a-z0-9_-]{1,64}$/;
const failureCodes=new Set(['PROVIDER_CURRENCY_MISMATCH','PROVIDER_SESSION_INVALID','PROVIDER_GAME_MISMATCH','PROVIDER_LAUNCH_INVALID']);

// Numeric JSON IDs are accepted only when lossless; string IDs retain their
// exact spelling so leading zeros and other distinct catalogue IDs stay distinct.
export function normalizedProviderGameId(value){
 if(typeof value==='string'&&gameIdPattern.test(value))return value;
 if(typeof value==='number'&&Number.isSafeInteger(value)&&value>=0)return String(value);
 return null;
}

export function providerGameIdentity(data,requestedGameId){
 if(!Object.hasOwn(data||{},'game_id'))return 'absent';
 const returned=normalizedProviderGameId(data.game_id);
 return returned!==null&&returned===requestedGameId?'match':'mismatch';
}

function destinationEvidence(value){
 try{
  const url=new URL(value);
  if(url.hostname==='eu-server.ssgportal.com')return {providerHost:url.hostname,providerPath:url.pathname==='/GameLauncher/Loader.aspx'?url.pathname:'/[redacted]'};
  if(url.hostname==='api.casinosoftwareaggregator.com')return {providerHost:url.hostname,providerPath:/^\/play\/[^/]+$/.test(url.pathname)?'/play/[redacted]':'/[redacted]'};
 }catch{}
 return {providerHost:'unavailable',providerPath:'unavailable'};
}

export async function providerSessionLaunch(data,{gameId,playerId,playId,env},{log=record=>console.warn(record)}={}){
 let outcome='rejected',failure=null;
 try{
  // Retain the existing currency, demo and Player checks before accepting a URL.
  if(data.currency!==undefined&&data.currency!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
  if(data.demo===true||data.player_id!==undefined&&data.player_id!==playerId)throw new ProviderError('PROVIDER_SESSION_INVALID',502);
  if(providerGameIdentity(data,gameId)==='mismatch')throw new ProviderError('PROVIDER_GAME_MISMATCH',502);
  const url=launchUrl(data);
  outcome='accepted';
  return url;
 }catch(error){
  failure=failureCodes.has(error?.code)?error.code:'PROVIDER_LAUNCH_INVALID';
  throw error;
 }finally{
  // Diagnostics cannot change launch behavior. Never record Player/grant IDs,
  // contact data, URL queries or token-bearing path segments.
  try{
   let correlation=null;
   try{correlation=await grantCorrelation(playId);}catch{}
   let scope=null;
   try{scope=await scopeCorrelation(playerId,env);}catch{}
   log({event:'csa_provider_launch_result',requestedGameId:typeof gameId==='string'&&gameIdPattern.test(gameId)?gameId:'invalid',gameIdentity:providerGameIdentity(data,gameId),playerIdEchoed:data?.player_id!==undefined,playerIdMatches:data?.player_id!==undefined&&data.player_id===playerId,currencyEchoed:data?.currency!==undefined,currencyMatches:data?.currency==='ETB',outcome,failureCode:failure,...destinationEvidence(data?.launch_url),correlation,scopeCorrelation:scope});
  }catch{}
 }
}
