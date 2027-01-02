import {ProviderError,launchUrl} from './api.mjs';

// A title's capability is not the device that requested it.
export function clientDevice(request,hint){
 const ua=request.headers.get('user-agent')||'';
 const mobile=request.headers.get('sec-ch-ua-mobile');
 if(mobile==='?1'||/Android|iPhone|iPad|iPod|Mobile/i.test(ua))return 'mobile';
 if(mobile==='?0'||/Windows NT|Macintosh|Linux x86_64|CrOS/i.test(ua))return 'desktop';
 return hint==='mobile'?'mobile':'desktop';
}
export function launchDevice(game,request,hint){
 return game.mobile===true?clientDevice(request,hint):'desktop';
}

// No tokens, URLs, identifiers for people, contacts or balances are logged.
export function checkLaunch(data,payload,strict){
 const url=new URL(launchUrl(data));
 const label=(present,ok)=>ok?'match':present?'mismatch':'absent';
 const money=label(data.currency!==undefined,data.currency==='ETB');
 const owner=label(data.player_id!==undefined,data.player_id===payload.player_id);
 const real=label(data.demo!==undefined,data.demo===false);
 const game=label(data.game_id!==undefined,String(data.game_id)===payload.game_id);
 const session=typeof data.session_id==='string'&&data.session_id.length>0;
 let wrongMoney=false,wrongMode=false;
 for(const [k,v] of url.searchParams){
  if(/^(?:currency|currency_code|currencyCode|walletCurrency)$/i.test(k)&&v.toUpperCase()!=='ETB')wrongMoney=true;
  if(/^demo$/i.test(k)&&/^(?:1|true)$/i.test(v)||/^(?:mode|playmode)$/i.test(k)&&/^(?:demo|fun|free|practice)$/i.test(v))wrongMode=true;
 }
 if(/^\/(?:v1\/)?demo(?:\/|$)/i.test(url.pathname))wrongMode=true;
 const code=[money,owner,real,game,session?'session':'no_session',wrongMoney?'foreign':'clean',wrongMode?'demo':'normal'].join('_');
 if(!strict||['69877','x2d95704a31638fb'].includes(payload.game_id)||money!=='match'||owner!=='match'||real!=='match'||game==='mismatch'||wrongMoney||wrongMode)
  console.info({event:'sw_etb_launch_contract',code,device:payload.device,gameId:payload.game_id});
 if(money==='mismatch'||wrongMoney||strict&&money!=='match')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
 if(wrongMode||game==='mismatch'||real==='mismatch'||owner==='mismatch'||strict&&(real!=='match'||owner!=='match'))
  throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 return url.href;
}
