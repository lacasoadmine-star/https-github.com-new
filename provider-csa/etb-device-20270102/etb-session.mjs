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

// A registration in ETB can still contain a conflicting play or display
// currency. Only inspect explicit fields. Never reinterpret the settlement
// currency, infer a conversion or modify an opaque studio token.
// Only named player-facing fields count. Settlement currency, exchange-rate
// tables and the list of currencies a studio supports are separate concepts.
function moneySignals(data,url){
 let mismatch=false,explicitDisplay=false;
 const normal=k=>k.toLowerCase().replace(/[_-]/g,'');
 const playerScope=/^(?:wallet|balance|display|game|play|bet|player|account|wager|stake)$/;
 function visit(entries,scope='',depth=0){
  for(const [k,v] of entries){
   const name=normal(k);
   if(v&&typeof v==='object'&&!Array.isArray(v)&&depth<3&&
      (playerScope.test(name)||name==='session'||name==='launch')){
    visit(Object.entries(v),name,depth+1);
    continue;
   }
   const field=/^(wallet|balance|display|game|play|bet|player|account|wager|stake)?currency(?:code)?$/.exec(name);
   if(!field)continue;
   if(typeof v!=='string'||v.toUpperCase()!=='ETB')mismatch=true;
   if(/^(display|game|play|bet|balance|wager|stake)$/.test(field[1]||scope))explicitDisplay=true;
  }
 }
 visit(Object.entries(data));
 visit(url.searchParams);
 if(url.hash.includes('=')){
  const fragment=url.hash.slice(1);
  visit(new URLSearchParams(fragment.slice(fragment.indexOf('?')+1)));
 }
 return {wrongMoney:mismatch,displaySignal:mismatch?'conflict':explicitDisplay?'etb_reported':'unspecified'};
}
function conflicts(data){
 const url=new URL(launchUrl(data));
 const {wrongMoney,displaySignal}=moneySignals(data,url);
 let wrongMode=false;
 function inspect(key,value){
  const name=key.toLowerCase().replace(/[_-]/g,'');
  if(/^(?:is)?demo$/.test(name)&&/^(?:1|true|yes)$/i.test(value)||
     /^(?:mode|playmode|gamemode)$/.test(name)&&/^(?:demo|fun|free|practice)$/i.test(value))wrongMode=true;
 }
 for(const [k,v] of Object.entries(data))inspect(k,v);
 for(const [k,v] of url.searchParams)inspect(k,v);
 if(url.hash.includes('=')){
  const fragment=url.hash.slice(1);
  for(const [k,v] of new URLSearchParams(fragment.slice(fragment.indexOf('?')+1)))inspect(k,v);
 }
 if(/^\/(?:v1\/)?demo(?:\/|$)/i.test(url.pathname))wrongMode=true;
 return {url,wrongMoney,wrongMode,displaySignal};
}

export function resumedUrl(receipt){
 const {url,wrongMoney,wrongMode}=conflicts({launch_url:receipt.launch_url});
 if(wrongMoney)throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
 if(wrongMode)throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 return url.href;
}

// No tokens, URLs, identifiers for people, contacts or balances are logged.
export function checkLaunch(data,payload,strict){
 const {url,wrongMoney,wrongMode,displaySignal}=conflicts(data);
 const label=(present,ok)=>ok?'match':present?'mismatch':'absent';
 const money=label(data.currency!==undefined,data.currency==='ETB');
 const owner=label(data.player_id!==undefined,data.player_id===payload.player_id);
 const real=label(data.demo!==undefined,data.demo===false);
 const game=label(data.game_id!==undefined,String(data.game_id)===payload.game_id);
 const session=typeof data.session_id==='string'&&data.session_id.trim().length>0;
 const code=[money,owner,real,game,session?'session':'no_session',wrongMoney?'foreign':'clean',wrongMode?'demo':'normal'].join('_');
 console.info({event:'sw_etb_launch_contract',code,displaySignal,device:payload.device,gameId:payload.game_id,
   route:url.hostname==='eu-server.ssgportal.com'?'studio':'aggregator'});
 if(money==='mismatch'||wrongMoney||strict&&money!=='match')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
 if(wrongMode||game==='mismatch'||real==='mismatch'||owner==='mismatch'||strict&&(!session||real!=='match'||owner!=='match'))
  throw new ProviderError('PROVIDER_SESSION_INVALID',502);
 return url.href;
}
