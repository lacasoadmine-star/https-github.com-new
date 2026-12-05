import {supportLogos} from './support-logos.mjs';
import {patchDepositUi} from './deposit-ui-patch.mjs';
const mobileCss='.player-support{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 16px}.player-support .nextwin-support-contact{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:4px 10px;color:inherit;text-decoration:none}.nextwin-support-contact img{flex:0 0 32px;width:32px;height:32px;border-radius:50%;object-fit:cover}.player-support .nextwin-support-contact:focus-visible{outline:2px solid #2aabee;outline-offset:3px}html{touch-action:pan-x pan-y;-webkit-text-size-adjust:100%;text-size-adjust:100%;overflow-x:clip}button,a,input,textarea,select{touch-action:manipulation}input,textarea,select{font-size:16px!important}.payment-page{min-width:0}.nextwin-sms-deposit form{display:grid;gap:16px}.nextwin-sms-deposit label{display:grid;gap:8px}.nextwin-sms-deposit input,.nextwin-sms-deposit textarea{box-sizing:border-box;width:100%;min-height:44px}.deposit-receiving-account{font-size:24px;display:block;overflow-wrap:anywhere}';
import {providerRequest,ProviderError,launchUrl} from './api.mjs';
import {playContext,walletReadiness} from './play-context.mjs';
import {readCatalogue as catalog,lobbyPage,invalidateCatalogue,gameDto} from './catalogue.mjs';
import {handleRequestGate} from './security/gate.mjs';
import {walletBackend,readWinnerFeed} from './wallet-backend.mjs';
import {assets} from './assets.mjs';
import {patchDashboardSource} from './dashboard-patch.mjs';
import {patchWithdrawalUi,patchVideoAccountUi} from './withdrawal-code/ui-patch.mjs';
import {createWithdrawalBridgeHandler} from './withdrawal-code/durable-bridge.mjs';
import {stripPublicPortalLinks} from './nextwin-brand/portal-links.mjs';
import {providerContact,playerMessages} from './mailbox/provider.mjs';
import {patchPlayerMailbox} from './mailbox/ui-patch.mjs';
import {officialWalletPath} from './server/route-contract.mjs';
const PREFIXES=['/csa-assets-r2/','/csa-assets-r3/'],WALLET='/api/csa/wallet';
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export function retiredDashboardScript(path){
 return ['/native-library/existing-new/20261110-official-covers-r1/covers.mjs','/zplaybet-v232/gallery.js','/csa-assets-r1/lobby.mjs'].includes(path)||/^\/_zplay\/requested82-pair\/[a-f0-9]+\/app\.[a-f0-9]+\.mjs$/.test(path);
}
export async function refreshCatalog(env){
 const [catalogue,studios]=await Promise.all([providerRequest(env,'GET','/v1/games'),providerRequest(env,'GET','/v1/studios')]);
 if(!Array.isArray(catalogue.games)||!catalogue.games.length||!Array.isArray(studios.studios))throw new ProviderError('CATALOGUE_INVALID');
 const games=catalogue.games.filter(g=>typeof g.game_id==='string'&&typeof g.name==='string'&&typeof g.studio==='string'&&g.images&&typeof g.images==='object');
 if(games.length!==catalogue.games.length||new Set(games.map(g=>g.game_id)).size!==games.length)throw new ProviderError('CATALOGUE_INVALID');
 const value={games,studios:studios.studios,updated_at:new Date().toISOString()};
 await env.SSG_OFFICIAL_REFERENCES.put('csa/catalog-v1',JSON.stringify(value));invalidateCatalogue(env.SSG_OFFICIAL_REFERENCES);
 return {games:games.length,studios:studios.studios.length,updated_at:value.updated_at};
}
export function installCsa(previous){
 const retained=Object.fromEntries(Object.entries(previous).map(([k,v])=>[k,typeof v==='function'?v.bind(previous):v]));
 async function realSession(request,env,ctx,b){
  const url=new URL(request.url);
  const [catalogue,probe]=await Promise.all([
   catalog(env),
   previous.fetch(new Request(new URL('/api/machine-session',url.origin),{headers:request.headers}),env,ctx)
  ]);
  const g=catalogue.games.find(game=>game.game_id===b.game_id);
  if(!g)return json({error:'GAME_NOT_FOUND'},404);
  if(probe.status===401)return json({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(!probe.ok)return json({error:'PLAYER_SESSION_UNAVAILABLE'},503);
  const session=await probe.json().catch(()=>null);
  if(session?.authenticated===false)return json({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(session?.authenticated!==true)return json({error:'PLAYER_SESSION_UNAVAILABLE'},503);
  const payload={game_id:g.game_id,currency:'ETB',lang:'en',device:b.device==='mobile'?'mobile':'desktop',return_url:url.origin+'/?view=games'};
  const readiness=await walletReadiness(env,url.origin);if(!readiness.ready)return json({error:readiness.reason},readiness.reason==='PROVIDER_CREDIT_REQUIRED'?402:503);
  if(b.profile!==undefined)return json({error:'INVALID_PROFILE'},400);
  const profileResponse=await walletBackend(env,'/api/csa/session',{method:'POST',headers:{cookie:request.headers.get('cookie')||'',origin:env.PLAYER_ORIGIN||url.origin,'content-type':'application/json'},body:'{}'});
  const profile=await profileResponse.json();if(!profileResponse.ok||!profile.player_id)return json({error:profile.error||'PLAYER_PROFILE_INCOMPLETE',...(profile.error==='PLAYER_CONTACT_REQUIRED'&&Array.isArray(profile.missing)?{missing:profile.missing.filter(k=>['email','phone'].includes(k))}:{})},profileResponse.ok?422:profileResponse.status);
  const contact=await providerContact(profile,env);
  Object.assign(payload,{player_id:profile.player_id,...(contact.email?{email:contact.email}:{}),phone:profile.phone,...(profile.country?{country:profile.country}:{})});
  const data=await providerRequest(env,'POST','/v1/sessions',payload);return json({launch_url:launchUrl(data),demo:false,currency:'ETB',game_name:g.name.trim(),phone_only:!profile.email});
 }

 return {...retained,async fetch(request,env,ctx){
  if(env.PORTAL!=='player')return previous.fetch(request,env,ctx);
  const url=new URL(request.url),path=url.pathname,read=['GET','HEAD'].includes(request.method);
  if(url.hostname==='gate'||path==='/api/csa/security-check')return handleRequestGate(request,env);
  if(env.SECURITY_ENFORCE==='true'&&(path.startsWith('/api/')||/^\/games\//.test(path))){const checked=await handleRequestGate(request,env);if(checked.status!==204)return checked;}
  if(officialWalletPath(path)){
   try{return await walletBackend(env,path,request);}
   catch{return json({status:'ERROR',error:'WALLET_UNAVAILABLE'},503);}
  }
  if(path==='/_csa/presentation'&&request.method==='POST'){
   const source=await request.text();if(source.length>524288)return json({error:'BODY_TOO_LARGE'},413);
   const target=url.searchParams.get('path'),lobby='/zplay-player-20261119-play-now-r1/lobby.mjs',apps=['/zplay-player-20261119-play-now-r1/player-app.mjs','/assets/agent-reference-v2134.js'];
   try{
    const headers=new Headers(request.headers);for(const key of['content-length','content-encoding','host','cf-ray','cf-connecting-ip'])headers.delete(key);headers.set('cache-control','no-store');
    if(target===lobby){headers.set('content-type','application/javascript; charset=utf-8');return new Response(patchDashboardSource(source),{headers});}
    if(apps.includes(target)){headers.set('content-type','application/javascript; charset=utf-8');const patched=patchWithdrawalUi(stripPublicPortalLinks(source));return new Response(target===apps[0]?patchDepositUi(patchPlayerMailbox(patchVideoAccountUi(patched))):patched,{headers});}
    if(target!=='/'||!headers.get('content-type')?.includes('text/html'))return json({error:'NOT_FOUND'},404);
    const policy=headers.get('content-security-policy');if(policy)headers.set('content-security-policy',policy.replace(/(img-src[^;]*)/g,'$1 https://cdn.imagesai.org'));
    return new HTMLRewriter().on('meta[name=viewport]',{element(e){e.setAttribute('content','width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover');}}).on('head',{element(e){e.append('<style>'+mobileCss+'</style>',{html:true});}}).on('html',{element(e){e.setAttribute('class',((e.getAttribute('class')||'')+' nextwin-labels').trim());}}).on('title',{element(e){e.setInnerContent('Nextwin.bet');}}).on('head',{element(e){e.append('<link rel=\"stylesheet\" href=\"/csa-assets-r3/brand.css?v=video-touch-20261205-r1\"><link rel=\"preconnect\" href=\"https://cdn.imagesai.org\" crossorigin><link rel=\"modulepreload\" href=\"/csa-assets-r3/dashboard-r3.mjs?v=dashboard-clean-20261205-r1\"><link rel=\"stylesheet\" href=\"/csa-assets-r3/dashboard-r3.css?v=dashboard-clean-20261205-r1\"><link rel=\"stylesheet\" href=\"/csa-assets-r3/withdrawal.css?v=video-touch-20261205-r1\"><script type=\"module\" src=\"/csa-assets-r3/dashboard-r3.mjs?v=dashboard-clean-20261205-r1\"></script>',{html:true});e.append('<script type="module" src="/csa-assets-r3/play-resume.mjs?v=games-entry-20261205-r2"></script>',{html:true});}}).on('link[href]',{element(e){try{const p=new URL(e.getAttribute('href'),request.url).pathname;if(p==='/csa-assets-r3/nextwin-player.css')e.remove();}catch{}}}).on('script[src]',{element(e){try{const u=new URL(e.getAttribute('src'),request.url),p=u.pathname;if(u.origin===url.origin&&(retiredDashboardScript(p)||p==='/csa-assets-r3/nextwin-player.mjs')){e.remove();return;}if(u.origin===url.origin&&p==='/zplay-ui-v194.js'){e.setAttribute('src','/csa-assets-r3/brand.mjs?v=video-touch-20261205-r1');e.setAttribute('type','module');return;}if(u.origin===url.origin&&p==='/zplaybet-v232/shell.js'){e.setAttribute('src','/csa-assets-r3/brand-shell.mjs?v=video-touch-20261205-r1');e.setAttribute('type','module');return;}if(p===lobby)e.setAttribute('src',p+'?csa=dashboard-clean-20261205-r1');else if(apps.includes(p))e.setAttribute('src',p+'?csa=managed-inbox-20261205-r1');}catch{}}}).transform(new Response(source,{headers}));
   }catch{return json({error:'PRESENTATION_SOURCE_CHANGED'},503);}
  }
  if(path==='/_csa/patch-app'&&request.method==='POST'){
   const source=await request.text();if(source.length>524288)return json({error:'BODY_TOO_LARGE'},413);
   try{return new Response(patchWithdrawalUi(source),{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});}catch{return json({error:'WITHDRAWAL_UI_SOURCE_CHANGED'},503);}
  }
  if(/^\/api\/(?:agent-withdrawal-(?:request|lookup|settle)|withdrawal-code-ticket|history)$/.test(path)){
   try{return await createWithdrawalBridgeHandler({namespace:env.WITHDRAWAL_CODES,allowedOrigins:[env.PLAYER_ORIGIN,env.AGENT_ORIGIN,'https://nextwin.superwinn.net','https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net','https://agent.superwinn.net','https://agentsystem.superwinn.net'],canonicalOrigins:{'https://nextwin.superwinn.net':env.PLAYER_ORIGIN,'https://superwinn.net':env.PLAYER_ORIGIN,'https://www.superwinn.net':env.PLAYER_ORIGIN,'https://play.superwinn.net':env.PLAYER_ORIGIN,'https://agent.superwinn.net':env.AGENT_ORIGIN,'https://agentsystem.superwinn.net':env.AGENT_ORIGIN}})(request)||json({error:'NOT_FOUND'},404);}catch{return json({error:'WITHDRAWAL_UNAVAILABLE'},503);}
  }
  if(path==='/_csa/patch-dashboard'&&request.method==='POST'){
   const source=await request.text();if(source.length>65536)return json({error:'BODY_TOO_LARGE'},413);
   try{return new Response(patchDashboardSource(source),{headers:{'content-type':'application/javascript; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});}catch{return json({error:'DASHBOARD_SOURCE_CHANGED'},503);}
  }
  if(path==='/provider-games/'||path==='/provider-games')return Response.redirect(url.origin+'/?view=games',302);
  const gamePage=/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/.test(path);
  let launchProblem=null;
  // A genuine document navigation hands the original authenticated session to
  // the provider directly. Prefetch/HEAD/API reads never create a session.
  // The original Player service boundary can rewrite Fetch Metadata. Preserve
  // HTML navigation intent while retaining the full synthetic API/auth gate.
  const htmlNavigation=request.headers.get('sec-fetch-mode')==='navigate'&&request.headers.get('sec-fetch-dest')==='document'||/(?:^|,)\s*text\/html(?:\s*[;,]|$)/i.test(request.headers.get('accept')||'');
  if(gamePage&&request.method==='GET'&&htmlNavigation&&!/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||''))){
   try{
    const id=path.match(/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/)[1];
    const mobile=request.headers.get('sec-ch-ua-mobile')==='?1'||/Android|iPhone|Mobile/i.test(request.headers.get('user-agent')||'');
    if(env.SECURITY_ENFORCE==='true'){
     const body=JSON.stringify({game_id:id,mode:'real',device:mobile?'mobile':'desktop'}),headers=new Headers(request.headers);headers.set('origin',url.origin);headers.set('content-type','application/json');headers.delete('content-length');headers.delete('content-encoding');headers.set('content-length',String(new TextEncoder().encode(body).length));
     const checked=await handleRequestGate(new Request(new URL('/api/csa/launch',url),{method:'POST',headers,body}),env);if(checked.status!==204)return checked;
    }
    const result=await realSession(request,env,ctx,{game_id:id,mode:'real',device:mobile?'mobile':'desktop'}),data=await result.json();
    if(result.ok)return new Response(null,{status:303,headers:{location:data.launch_url,'cache-control':'private, no-store','referrer-policy':'strict-origin-when-cross-origin','x-content-type-options':'nosniff'}});
    launchProblem=data.error||'GAME_CONNECTION_UNAVAILABLE';
    if(result.status===401&&['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(launchProblem)){
      const destination=new URL('/',url.origin);
      destination.searchParams.set('view','games');
      destination.searchParams.set('return_to',path);
      return new Response(null,{status:303,headers:{location:destination.href,'cache-control':'no-store','referrer-policy':'same-origin'}});
    }
   }catch(error){launchProblem=error instanceof ProviderError?error.code:'PROVIDER_CONNECTION_UNAVAILABLE';}
  }
  const supportLogoName=path.startsWith('/csa-assets-r3/')?path.slice('/csa-assets-r3/'.length):'';
  if(read&&Object.hasOwn(supportLogos,supportLogoName))return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(supportLogos[supportLogoName]),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
  const assetPrefix=PREFIXES.find(prefix=>path.startsWith(prefix));
  if(assetPrefix||gamePage){
   if(!read)return json({error:'METHOD_NOT_ALLOWED'},405);
   const name=gamePage?'game.html':path.slice(assetPrefix.length);const a=Object.hasOwn(assets,name)?assets[name]:null;if(!a)return json({error:'NOT_FOUND'},404);
   const headers={'content-type':a.type,'cache-control':name==='index.html'?'no-store':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'};
   if(name.endsWith('.html')){headers['cache-control']='no-store';headers['content-security-policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-src https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";}
   let body=a.body;
   if(gamePage&&launchProblem){const login=['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(launchProblem),state=login?'login':'idle',code=/^[A-Z0-9_]{1,64}$/.test(launchProblem)?launchProblem:'GAME_CONNECTION_UNAVAILABLE';body=body.replace('<body data-state="loading">','<body data-state="'+state+'" data-initial-state="'+state+'" data-initial-error="'+code+'">');}
   return new Response(request.method==='HEAD'?null:body,{headers});
  }
  if(path.startsWith('/api/csa/')){
   try{
    if(path==='/api/csa/messages')return await playerMessages(request,env);
    if(path==='/api/csa/wallet-status'&&request.method==='GET'){
     try{const r=await walletBackend(env,'/health'),b=await r.json();const ready=r.ok&&b.service==='superwin-csa-wallet'&&b.walletReady===true&&b.currency==='ETB';return json({currency:'ETB',walletReady:ready},ready?200:503);}catch{return json({currency:'ETB',walletReady:false},503);}
    }
    if(path==='/api/csa/refresh'){
     if(request.method!=='POST'||!env.CSA_REFRESH_SECRET)return json({error:'NOT_FOUND'},404);
     const offered=request.headers.get('X-Csa-Refresh-Token')||'';
     const digest=async s=>new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
     const a=await digest(offered),b=await digest(env.CSA_REFRESH_SECRET);let difference=0;for(let i=0;i<a.length;i++)difference|=a[i]^b[i];
     if(difference)return json({error:'FORBIDDEN'},403);
     return json(await refreshCatalog(env));
    }
    if(path===WALLET){
     // No browser session is needed for signed server-to-server callbacks.
     try{
      const r=await walletBackend(env,WALLET,request);if(!r.ok)return json({status:'ERROR'});
      const body=await r.json();if(!['OK','INSUFFICIENT_FUNDS','ERROR'].includes(body?.status))return json({status:'ERROR'});
      if((body.status==='OK'||body.balance!==undefined)&&(!Number.isSafeInteger(body.balance)||body.balance<0))return json({status:'ERROR'});
      return json({status:body.status,...(body.balance!==undefined?{balance:body.balance}:{})});
     }catch{return json({status:'ERROR'});}
    }
    if(request.method==='GET'&&path==='/api/csa/lobby'){
     const c=await catalog(env);return json(lobbyPage(c,url));
    }
    if(request.method==='GET'&&path==='/api/csa/winners'){
     const period=url.searchParams.get('period')||'month';if(!['day','month'].includes(period)||[...url.searchParams.keys()].some(k=>k!=='period')||url.searchParams.getAll('period').length>1)return json({error:'INVALID_WINNERS_PERIOD'},400);
     const response=await readWinnerFeed(env,period);if(!response.ok)return json({error:'WINNERS_UNAVAILABLE'},503);const data=await response.json();
     if(data?.currency!=='ETB'||data.period!==period||!Array.isArray(data.winners)||data.winners.length>10)return json({error:'WINNERS_UNAVAILABLE'},503);
     const c=await catalog(env),admitted=new Map(c.games.map(g=>[g.game_id,g]));
     const winners=data.winners.flatMap(w=>{const game=admitted.get(w.game_id);return game&&typeof w.player==='string'&&/^\d{2}\*{4}\d{3}$/.test(w.player)&&Number.isSafeInteger(w.amount_minor)&&w.amount_minor>0&&typeof w.played_at==='string'&&Number.isFinite(Date.parse(w.played_at))?[{player:w.player,amount_minor:w.amount_minor,played_at:w.played_at,game:gameDto(game)}]:[];});
     return json({currency:'ETB',period,winners});
    }
    if(request.method==='GET'&&path==='/api/csa/games'){
     const c=await catalog(env),studio=url.searchParams.get('studio')||'',category=url.searchParams.get('category')||'',q=(url.searchParams.get('q')||'').slice(0,100).toLowerCase();
     const raw=Number(url.searchParams.get('offset')||0),offset=Number.isSafeInteger(raw)&&raw>=0?raw:0;
     const games=c.games.filter(g=>(!studio||g.studio===studio)&&(!category||g.category===category)&&(!q||(g.name+' '+g.studio_name).toLowerCase().includes(q)));
     return json({total:games.length,offset,limit:48,games:games.slice(offset,offset+48),studios:c.studios,updated_at:c.updated_at,currency:'ETB'});
    }
    if(request.method==='GET'&&path==='/api/csa/dashboard-catalog'){
     const c=await catalog(env);return json({games:c.games.map(g=>({id:'csa_'+g.game_id,title:g.name.trim(),edition:g.studio_name,category:g.category,group:'all',status:'available',accountPath:'/games/csa_'+g.game_id,cover:g.images.square||g.images.landscape||g.images.portrait,landscape:g.images.landscape||g.images.square||g.images.portrait,portrait:g.images.portrait||g.images.square,studioLogo:g.studio_logo,featured:g.featured===true,new:g.new===true,mobile:g.mobile===true,symbols:[],hue:145,studio:g.studio,providerGameId:g.game_id})),studios:c.studios,total:c.games.length});
    }
    if(request.method==='GET'&&path==='/api/csa/play-context'){
     const id=url.searchParams.get('game_id'),c=await catalog(env),g=c.games.find(g=>g.game_id===id);if(!g)return json({error:'GAME_NOT_FOUND'},404);
     return json(await playContext({request,previous,env,ctx,game:g}));
    }
    if(request.method==='POST'&&path==='/api/csa/launch'){
     if(request.headers.get('origin')!==url.origin)return json({error:'INVALID_ORIGIN'},403);
     if(!request.headers.get('content-type')?.includes('application/json'))return json({error:'JSON_REQUIRED'},415);
     const text=await request.text();if(text.length>4096)return json({error:'BODY_TOO_LARGE'},413);
     let b;try{b=JSON.parse(text);}catch{return json({error:'INVALID_JSON'},400);}
     if(!b||typeof b.game_id!=='string'||b.mode!=='real')return json({error:'REAL_PLAY_REQUIRED'},400);
     return await realSession(request,env,ctx,b);
    }
    return json({error:'NOT_FOUND'},404);
   }catch(e){return json({error:e instanceof ProviderError?e.code:'PROVIDER_CONNECTION_UNAVAILABLE',...(path==='/api/csa/refresh'&&env.CSA_REFRESH_SECRET&&request.headers.get('X-Csa-Refresh-Token')===env.CSA_REFRESH_SECRET?{diagnostic:e.diagnostic||'Provider response error'}:{})},e instanceof ProviderError?e.status:502);}
  }
  const response=await previous.fetch(request,env,ctx);
  return response;
 }};
}
