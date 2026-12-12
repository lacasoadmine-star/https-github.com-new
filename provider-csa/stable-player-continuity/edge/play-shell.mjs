const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function playShell({url,id,title,serverChecked=false}){
 if(!/^[0-9a-f-]{36}$/.test(id))throw Error('INVALID_PLAY_ID');
 const studioOrigin = new URL(url).origin;
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="preconnect" href="' + escape(studioOrigin) + '"><title>' + escape(title) + ' · Superwinnbet</title><link rel="stylesheet" href="/csa-assets-r3/play-session.css?v=game-20261210-quiet"><script type="module" src="/csa-assets-r3/play-session-v3.mjs?v=stable-player-continuity-v1"></script><script type="module" src="/csa-assets-r3/play-recover.mjs?v=unified-back-20261206-r8"></script></head><body data-play-id="'+escape(id)+'"'+(serverChecked?' data-session-checked="true"':'')+'><header><a id="exit" href="/?view=games" aria-label="Exit game">← Games</a><span>'+escape(title)+'</span><p id="connection" role="status" hidden></p><button id="retry-play" type="button" hidden>Resume game</button></header><main><iframe title="'+escape(title)+'" src="'+escape(url)+'" allow="autoplay; fullscreen" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-orientation-lock" referrerpolicy="no-referrer" allowfullscreen></iframe></main></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','referrer-policy':'same-origin','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-src https:; base-uri 'none'; frame-ancestors 'self'; form-action 'self'"}});
}
export function playFailure(code,status=503){
 try{
  console.warn({event:'csa_game_launch_failure',code:typeof code==='string'&&/^[A-Z0-9_]{1,64}$/.test(code)?code:'UNCLASSIFIED',status:Number.isInteger(status)&&status>=100&&status<=599?status:503});
 }catch{}
 if(code==='PLAY_SESSION_EXPIRED'){
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Game connection paused</title><script type="module" src="/csa-assets-r3/play-recover.mjs?v=unified-back-20261206-r8"></script></head><body><h1>Game connection paused</h1><p id="connection" role="status">Select Resume game to continue.</p><button id="retry-play" type="button">Resume game</button> <a href="/?view=games">Return to Games</a></body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'self'"}});
 }
 const messages={
  PROVIDER_GATEWAY_UNAVAILABLE:'The studio did not respond to the launch request. You can return to Games and try again.',
  PROVIDER_CONNECTION_UNAVAILABLE:'The studio connection was interrupted. You can return to Games and try again.',
  WALLET_CONNECTION_PENDING:'The ETB wallet is temporarily unavailable. Please try again shortly.',
  PLAY_CHECK_UNAVAILABLE:'Your session could not be checked. Please try again shortly.',
  PROVIDER_CURRENCY_MISMATCH:'The studio did not open this game in ETB. Please choose another game.',
  CURRENCY_NOT_SUPPORTED_BY_GAME:'The studio does not support ETB for this game.',
  GAME_NOT_AVAILABLE_IN_COUNTRY:'The studio does not offer this game in your region.',
  PROVIDER_CREDIT_REQUIRED:'The operator must enable real-money play with the studio. Please contact support.',
  INSUFFICIENT_CREDIT:'The operator must enable real-money play with the studio. Please contact support.',
  RATE_LIMITED:'The studio is receiving too many requests. Please try again shortly.'
 };
 const message=Object.hasOwn(messages,code)?messages[code]:'The game could not start. Return to Games to try again.';
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Superwinnbet games</title></head><body><h1>Game unavailable</h1><p>'+message+'</p><a href="/?view=games">Return to Games</a></body></html>',{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'self'"}});
}
