import {providerCatalogueSnapshot} from './catalogue-snapshot.mjs';
import {readabilityCss} from './readability.mjs';
import {supportLogos} from './support-logos.mjs';
import {patchDepositUi} from './deposit-ui-patch.mjs';
const mobileCss='.player-support{display:flex;flex-wrap:wrap;justify-content:center;gap:8px 16px}.player-support .nextwin-support-contact{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:4px 10px;color:inherit;text-decoration:none}.nextwin-support-contact img{flex:0 0 32px;width:32px;height:32px;border-radius:50%;object-fit:cover}.player-support .nextwin-support-contact:focus-visible{outline:2px solid #2aabee;outline-offset:3px}html{touch-action:pan-x pan-y;-webkit-text-size-adjust:100%;text-size-adjust:100%;overflow-x:clip}button,a,input,textarea,select{touch-action:manipulation}input,textarea,select{font-size:16px!important}.payment-page{min-width:0}.nextwin-sms-deposit form{display:grid;gap:16px}.nextwin-sms-deposit label{display:grid;gap:8px}.nextwin-sms-deposit input,.nextwin-sms-deposit textarea{box-sizing:border-box;width:100%;min-height:44px}.deposit-receiving-account{font-size:24px;display:block;overflow-wrap:anywhere}';
import {gameEntryDocument,playableGame,playableLobby} from './directory.mjs';
import {providerRequest,ProviderError,launchUrl} from './api.mjs';
import {coalesceLaunch} from './launch-coalescing.mjs';
import {playContext} from './play-context.mjs';
import {providerLaunchReadiness} from './provider-launch-check.mjs';
import {retryPlayDocument} from './launch-retry.mjs';
import {readCatalogue as catalog,invalidateCatalogue,gameDto,findOfficialGame,officialGamePath} from './catalogue.mjs';
import {handleRequestGate} from './security/gate.mjs';
import {walletBackend,readCachedWinnerFeed} from './wallet-backend.mjs';
import {assets} from './assets.mjs';
import {patchDashboardSource} from './dashboard-patch.mjs';
import {patchWithdrawalUi,patchVideoAccountUi} from './withdrawal-code/ui-patch.mjs';
import {createWithdrawalBridgeHandler} from './withdrawal-code/durable-bridge.mjs';
import {stripPublicPortalLinks} from './nextwin-brand/portal-links.mjs';
import {providerContact,playerMessages} from './mailbox/provider.mjs';
import {patchPlayerMailbox} from './mailbox/ui-patch.mjs';
import {officialWalletPath} from './server/route-contract.mjs';
import {playShell,playFailure} from './play-shell.mjs';
import {readReceipt,launchCookies,renewReceipt,expireReceipt,expireReadReceipt} from './scoped-receipt.mjs';
import {patchPortalEntry,portalStartupCss} from './portal-entry.mjs';
const PREFIXES=['/csa-assets-r2/','/csa-assets-r3/'],WALLET='/api/csa/wallet';
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
export function reportLaunchStageFailure(stage,error,log=record=>console.warn(record)){
 try{
  const stages=['catalogue','native_identity','native_identity_body','play_create','play_open','provider_contact','provider_session'];
  const names=['Error','TypeError','SyntaxError','TimeoutError','AbortError','ProviderError'];
  log({event:'csa_launch_stage_failure',stage:stages.includes(stage)?stage:'unclassified',kind:names.includes(error?.name)?error.name:'unclassified',providerError:error instanceof ProviderError});
 }catch{}
}
export function retiredDashboardScript(path){
 return ['/native-library/existing-new/20261110-official-covers-r1/covers.mjs','/zplaybet-v232/gallery.js','/csa-assets-r1/lobby.mjs'].includes(path)||/^\/_zplay\/requested82-pair\/[a-f0-9]+\/app\.[a-f0-9]+\.mjs$/.test(path);
}
export async function refreshCatalog(env){
 const [catalogue,studios]=await Promise.all([providerRequest(env,'GET','/v1/games'),providerRequest(env,'GET','/v1/studios')]);
 if(!Array.isArray(catalogue.games)||!catalogue.games.length||!Array.isArray(studios.studios))throw new ProviderError('CATALOGUE_INVALID');
 const value=providerCatalogueSnapshot(catalogue,studios);
 await env.SSG_OFFICIAL_REFERENCES.put('csa/catalog-v1',JSON.stringify(value));invalidateCatalogue(env.SSG_OFFICIAL_REFERENCES);
 return {games:value.games.length,studios:value.studios.length,updated_at:value.updated_at};
}
export function installCsa(previous){
 const retained=Object.fromEntries(Object.entries(previous).map(([k,v])=>[k,typeof v==='function'?v.bind(previous):v]));
 async function playAction(request,env,body){
  return walletBackend(env,'/api/csa/play-session',{method:'POST',headers:{cookie:request.headers.get('cookie')||'',origin:env.PLAYER_ORIGIN||new URL(request.url).origin,'content-type':'application/json'},body:JSON.stringify(body)});
 }
 async function checkExistingPlay(request,env,id){
  const started=Date.now();
  for(let attempt=0;attempt<2;attempt++){
   try{
    const response=await playAction(request,env,{action:'heartbeat',id});
    const lease=await response.json().catch(()=>null);
    if(attempt===0&&Date.now()-started<700&&([502,503,504].includes(response.status)||response.ok&&!lease))continue;
    return {response,lease};
   }catch(error){
    if(attempt!==0||Date.now()-started>=700)throw error;
   }
  }
 }
 async function realSession(request,env,ctx,b,{direct=false}={}){return coalesceLaunch(env,request,b,direct,()=>createRealSession(request,env,ctx,b,{direct}));}
 async function createRealSession(request,env,ctx,b,{direct=false}={}){
  let stage='catalogue';try{
  const url=new URL(request.url);
  const identityHeaders=new Headers(request.headers);
  for(const name of ['content-length','content-type','content-encoding'])identityHeaders.delete(name);
  const catalogue=await catalog(env),g=findOfficialGame(catalogue,b.game_id);
  if(!g)return json({error:'GAME_NOT_FOUND'},404);
  stage='native_identity';
  // An authenticated launch can overlap these reads. A guest should reach login
  // as soon as the native session check finishes, even when the studio is slow.
  const login=identityHeaders.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  const pendingReadiness=login?providerLaunchReadiness(env,url.origin,{slot:parseInt(login.at(-1),16)}).catch(()=>null):null;
  const probe=await previous.fetch(new Request(new URL('/api/machine-session',url.origin),{headers:identityHeaders}),env,ctx);
  if(probe.status===401)return json({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(!probe.ok)return json({error:'PLAYER_SESSION_UNAVAILABLE'},503);
  stage='native_identity_body';const session=await probe.json().catch(()=>null);
  if(session?.authenticated===false)return json({error:'PLAYER_LOGIN_REQUIRED'},401);
  if(session?.authenticated!==true)return json({error:'PLAYER_SESSION_UNAVAILABLE'},503);
  const readiness=await (pendingReadiness||providerLaunchReadiness(env,url.origin));
  if(!readiness)return json({error:'WALLET_CONNECTION_PENDING'},503);
  if(!readiness.ready)return json({error:readiness.reason},readiness.reason==='PROVIDER_CREDIT_REQUIRED'?402:503);
  if(b.profile!==undefined)return json({error:'INVALID_PROFILE'},400);
  // Complete the one-use play grant inside the same explicit, authenticated request.
  if(direct){
   stage='play_create';
   const created=await playAction(request,env,{action:'create',game_id:g.game_id});
   const grant=await created.json().catch(()=>null);
   if(!created.ok)return json({error:grant?.error||'PLAY_SESSION_UNAVAILABLE'},created.status);
   b={...b,play_id:grant?.id};
  }
  if(typeof b.play_id!=='string'||!/^[0-9a-f-]{36}$/.test(b.play_id))return json({error:'PLAY_SESSION_EXPIRED'},410);
  const payload={game_id:g.game_id,currency:'ETB',lang:'en',device:b.device==='mobile'?'mobile':'desktop',return_url:url.origin+'/api/csa/play-exit?id='+encodeURIComponent(b.play_id||'')+'&game_id='+encodeURIComponent(g.game_id)};
  stage='play_open';const profileResponse=await playAction(request,env,{action:'open',id:b.play_id});
  const profile=await profileResponse.json();if(!profileResponse.ok||!profile.player_id)return json({error:profile.error||'PLAYER_PROFILE_INCOMPLETE',...(profile.error==='PLAYER_CONTACT_REQUIRED'&&Array.isArray(profile.missing)?{missing:profile.missing.filter(k=>['email','phone'].includes(k))}:{})},profileResponse.ok?422:profileResponse.status);
  if(profile.game_id!==g.game_id)return json({error:'PLAY_SESSION_EXPIRED'},410);
  const stablePlayerId=profile.account_player_id;
  if(typeof stablePlayerId!=='string'||!/^zplay_[a-f0-9]{48}$/.test(stablePlayerId))throw new ProviderError('PROVIDER_PLAYER_ID_UNAVAILABLE',503);
  stage='provider_contact';const contact=await providerContact({...profile,player_id:stablePlayerId},env);
  Object.assign(payload,{player_id:stablePlayerId,...(contact.email?{email:contact.email}:{}),phone:profile.phone,...(profile.country?{country:profile.country}:{})});
  stage='provider_session';
  const studioStarted=performance.now();
  const data=await providerRequest(env,'POST','/v1/sessions',payload);
  if(data.currency!==undefined&&data.currency!=='ETB')throw new ProviderError('PROVIDER_CURRENCY_MISMATCH',502);
  if(data.demo===true||data.player_id!==undefined&&data.player_id!==payload.player_id)throw new ProviderError('PROVIDER_SESSION_INVALID',502);
  const response=json({launch_url:launchUrl(data),play_id:b.play_id,demo:false,currency:'ETB',game_name:g.name.trim(),phone_only:!profile.email});
  response.headers.set('server-timing','studio-session;dur='+Math.ceil(performance.now()-studioStarted));
  return response;
  }catch(error){reportLaunchStageFailure(stage,error);throw error;}
 }

 return {...retained,async fetch(request,env,ctx){
  if(env.PORTAL!=='player')return previous.fetch(request,env,ctx);
  const url=new URL(request.url),path=url.pathname,read=['GET','HEAD'].includes(request.method);
  if(/^\/(?:csa-assets-r[123]\/catalogue-(?:directory|demo)\.html|api\/csa\/dashboard-catalog)\/?$/.test(path))return new Response(null,{status:404,headers:{'cache-control':'no-store'}});
  if(url.hostname==='gate'||path==='/api/csa/security-check')return handleRequestGate(request,env);
  if(env.SECURITY_ENFORCE==='true'&&(path.startsWith('/api/')||/^\/games\//.test(path))){const checked=await handleRequestGate(request,env);if(checked.status!==204)return checked;}
  if(path==='/api/csa/activity')return json({error:'NOT_FOUND'},404);
  if(officialWalletPath(path)){
   try{return await walletBackend(env,path,request);}
   catch{return json({status:'ERROR',error:'WALLET_UNAVAILABLE'},503);}
  }
  if(path==='/_csa/presentation'&&request.method==='POST'){
   const source=await request.text();if(source.length>524288)return json({error:'BODY_TOO_LARGE'},413);
   const target=url.searchParams.get('path'),lobby='/zplay-player-20261119-play-now-r1/lobby.mjs',apps=['/zplay-player-20261119-play-now-r1/player-app.mjs','/assets/agent-reference-v2134.js'];
   try{
    const headers=new Headers(request.headers);for(const key of['content-length','content-encoding','etag','last-modified','host','cf-ray','cf-connecting-ip'])headers.delete(key);headers.set('cache-control','no-store');
    if(target===lobby){headers.set('content-type','application/javascript; charset=utf-8');return new Response(patchDashboardSource(source),{headers});}
    if(apps.includes(target)){headers.set('content-type','application/javascript; charset=utf-8');const patched=patchWithdrawalUi(stripPublicPortalLinks(source)),body=target===apps[0]?patchDepositUi(patchPlayerMailbox(patchVideoAccountUi(patched))).replace('Ra(f.created_at)," · ",f.transfer_id','Ra(f.created_at)'):patched;return new Response(patchPortalEntry(body,{player:target===apps[0]}),{headers});}
    if(target!=='/'||!headers.get('content-type')?.includes('text/html'))return json({error:'NOT_FOUND'},404);
    const policy=headers.get('content-security-policy');if(policy)headers.set('content-security-policy',policy.replace(/(img-src[^;]*)/g,'$1 https://cdn.imagesai.org'));
    return new HTMLRewriter().on('meta[name=viewport]',{element(e){e.setAttribute('content','width=device-width,initial-scale=1,viewport-fit=cover');}}).on('head',{element(e){e.prepend('<script type="module" async src="/csa-assets-r3/catalogue-first-page.mjs?v=etb-20261211"></script>',{html:true});e.append('<style>'+mobileCss+portalStartupCss+readabilityCss+'</style>',{html:true});}}).on('html',{element(e){e.setAttribute('class',((e.getAttribute('class')||'')+' nextwin-labels csa-dashboard-r3').trim());}}).on('body',{element(e){e.setAttribute('data-portal-view',new URL(request.url).searchParams.get('view')||'games');}}).on('title',{element(e){e.setInnerContent('Superwinnbet');}}).on('head',{element(e){e.append('<link rel=\"stylesheet\" href=\"/csa-assets-r3/brand.css?v=superwin-only-brand-20261207-r6\"><link rel=\"preconnect\" href=\"https://cdn.imagesai.org\" crossorigin><link rel=\"modulepreload\" href=\"/csa-assets-r3/catalogue-controls.mjs?v=games-20261211\"><link rel=\"stylesheet\" href=\"/csa-assets-r3/dashboard-r3.css?v=live-dashboard-20261209-r2\"><link rel=\"stylesheet\" href=\"/csa-assets-r3/withdrawal.css?v=support-flow-20261206-r2\"><script type=\"module\" src=\"/csa-assets-r3/catalogue-controls.mjs?v=games-20261211\"></script>',{html:true});e.append('<script type="module" src="/csa-assets-r3/play-resume.mjs?v=unified-back-20261206-r8"></script>',{html:true});}}).on('link[href]',{element(e){try{const p=new URL(e.getAttribute('href'),request.url).pathname;if(p==='/csa-assets-r3/nextwin-player.css')e.remove();}catch{}}}).on('script[src]',{element(e){try{const u=new URL(e.getAttribute('src'),request.url),p=u.pathname;if(u.origin===url.origin&&(retiredDashboardScript(p)||p==='/csa-assets-r3/nextwin-player.mjs')){e.remove();return;}if(u.origin===url.origin&&p==='/zplay-ui-v194.js'){e.setAttribute('src','/csa-assets-r3/brand.mjs?v=superwin-only-brand-20261207-r6');e.setAttribute('type','module');return;}if(u.origin===url.origin&&p==='/zplaybet-v232/shell.js'){e.setAttribute('src','/csa-assets-r3/brand-shell.mjs?v=superwin-only-brand-20261207-r6');e.setAttribute('type','module');return;}if(p===lobby)e.setAttribute('src',p+'?csa=games-20261211');else if(apps.includes(p))e.setAttribute('src',p+'?csa=player-history-20261211-r2');}catch{}}}).transform(new Response(source,{headers}));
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
  // A genuine document navigation hands the original authenticated session to
  // the provider directly. Prefetch/HEAD/API reads never create a session.
  // The original Player service boundary can rewrite Fetch Metadata. Preserve
  // HTML navigation intent while retaining the full synthetic API/auth gate.
  const htmlNavigation=request.headers.get('sec-fetch-mode')==='navigate'&&request.headers.get('sec-fetch-dest')==='document'||/(?:^|,)\s*text\/html(?:\s*[;,]|$)/i.test(request.headers.get('accept')||'');
  const directPlay=gamePage&&request.method==='POST';
  if(directPlay||gamePage&&request.method==='GET'&&htmlNavigation&&!/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||''))){

   const requestedId=path.match(/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/)[1];
   let id=requestedId;
   let title='Play · ETB';
   const retry=(code,status,resume=false)=>retryPlayDocument({path:officialGamePath(id),title,code,status,resume})||playFailure(code,status);
   const listing=async()=>playableGame(await catalog(env),env.SSG_OFFICIAL_REFERENCES,requestedId);
   try{
    const playId=url.searchParams.get('launch');
    const mobile=request.headers.get('sec-ch-ua-mobile')==='?1'||/Android|iPhone|Mobile/i.test(request.headers.get('user-agent')||'');
    if(directPlay){
     if(request.headers.get('origin')!==url.origin||!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return playFailure('INVALID_PLAY_ORIGIN',403);
     const choice=await request.text();
     // Old demo forms must return to an explicit ETB choice before creating a wallet session.
     if(choice==='mode=demo')return gameEntryDocument(await listing());
     if(choice!=='mode=real')return playFailure('REAL_PLAY_REQUIRED',400);
    }else if(!playId||!/^[0-9a-f-]{36}$/.test(playId)){
     const receipt=await readReceipt(request,env,id);
     if(!receipt)return gameEntryDocument(await listing());
     // The original authenticated heartbeat rejects expired/ended/revoked or
     // foreign grants. Reload never creates/opens/replays a provider session.
     title=receipt.game_name;
     let check,lease;
     try{({response:check,lease}=await checkExistingPlay(request,env,receipt.play_id));}
     catch{return retry('PLAY_CHECK_UNAVAILABLE',503,true);}
     if(check.status===410||check.ok&&lease?.active===false){
      const response=retry('PLAY_SESSION_EXPIRED',410);
      const expired=expireReadReceipt(request,receipt.play_id);
      if(expired)response.headers.append('set-cookie',expired);
      return response;
     }
     if(!check.ok)return retry(lease?.error||'PLAY_CHECK_UNAVAILABLE',check.status,check.status>=500);
     if(lease?.active!==true)return retry('PLAY_CHECK_UNAVAILABLE',503,true);
     const response=playShell({url:receipt.launch_url,id:receipt.play_id,title:receipt.game_name,serverChecked:true});
     const renewalCookies=await renewReceipt(request,env,receipt,lease.expires);for(const cookie of renewalCookies||[])response.headers.append('set-cookie',cookie);
     return response;
    }
    const game=await listing();
    if(!game)return gameEntryDocument(null);
    id=game.game_id;
    title=game.name.trim();
    if(!directPlay&&env.SECURITY_ENFORCE==='true'){
     const body=JSON.stringify({game_id:id,mode:'real',device:mobile?'mobile':'desktop'}),headers=new Headers(request.headers);headers.set('origin',url.origin);headers.set('content-type','application/json');headers.delete('content-length');headers.delete('content-encoding');headers.set('content-length',String(new TextEncoder().encode(body).length));
     const checked=await handleRequestGate(new Request(new URL('/api/csa/launch',url),{method:'POST',headers,body}),env);if(checked.status!==204)return checked;
    }
    const playStarted=performance.now();
    const result=await realSession(request,env,ctx,{game_id:id,play_id:playId,mode:'real',device:mobile?'mobile':'desktop'},{direct:directPlay}),data=await result.json();
    if(result.ok){
     const timing=['etb-launch;dur='+Math.ceil(performance.now()-playStarted),result.headers.get('server-timing')].filter(Boolean).join(', ');
     const cookies=await launchCookies(request,env,{...data,game_id:id});
     if(cookies.length){
      const headers=new Headers({location:url.origin+officialGamePath(id),'cache-control':'private, no-store','referrer-policy':'same-origin','x-content-type-options':'nosniff'});
      for(const cookie of cookies)headers.append('set-cookie',cookie);
      headers.set('server-timing',timing);
      return new Response(null,{status:303,headers});
     }
     console.warn({event:'csa_play_document_receipt_unavailable',legacyLaunchRetained:true,providerAttempts:1});
     const response=playShell({url:data.launch_url,id:data.play_id,title:data.game_name});
     response.headers.set('server-timing',timing);
     return response;
    }
    if(result.status===410)return retry('PLAY_SESSION_EXPIRED',410);
    const launchProblem=data.error||'GAME_CONNECTION_UNAVAILABLE';
    if(result.status===404&&launchProblem==='GAME_NOT_FOUND')return gameEntryDocument(null);
    if(result.status===401&&['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(launchProblem)){
      const destination=new URL('/',url.origin);
      destination.searchParams.set('view','games');
      destination.searchParams.set('return_to',officialGamePath(id));
      return new Response(null,{status:303,headers:{location:destination.href,'cache-control':'no-store','referrer-policy':'same-origin'}});
    }
    return retry(launchProblem,result.status);
   }catch(error){return retry(error instanceof ProviderError?error.code:'PROVIDER_CONNECTION_UNAVAILABLE',error.status||503);}
  }
  const supportLogoName=path.startsWith('/csa-assets-r3/')?path.slice('/csa-assets-r3/'.length):'';
  const promo=/^\/csa-assets-r3\/promotions\/(20\d{2}-\d{2}-\d{2})\.jpg$/.exec(path);
  if(promo&&read){const bytes=await env.SSG_OFFICIAL_REFERENCES.get('support/promotions/'+promo[1]+'.jpg','arrayBuffer');return bytes?new Response(request.method==='HEAD'?null:bytes,{headers:{'content-type':'image/jpeg','cache-control':'public, max-age=86400','x-content-type-options':'nosniff'}}):new Response(null,{status:404,headers:{'cache-control':'no-store'}});}
  if(read&&Object.hasOwn(supportLogos,supportLogoName))return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(supportLogos[supportLogoName]),c=>c.charCodeAt(0)),{headers:{'content-type':'image/jpeg','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
  const assetPrefix=PREFIXES.find(prefix=>path.startsWith(prefix));
  if(gamePage){
   if(!read)return json({error:'METHOD_NOT_ALLOWED'},405);
   const id=path.match(/^\/games\/csa_([a-z0-9_-]{1,64})\/?$/)[1];
   try{
    return gameEntryDocument(await playableGame(await catalog(env),env.SSG_OFFICIAL_REFERENCES,id),{head:request.method==='HEAD'});
   }catch{
    return request.method==='HEAD'?new Response(null,{status:503,headers:{'cache-control':'no-store'}}):playFailure('PROVIDER_CONNECTION_UNAVAILABLE',503);
   }
  }
  if(assetPrefix){
   if(!read)return json({error:'METHOD_NOT_ALLOWED'},405);
   const name=path.slice(assetPrefix.length);const a=Object.hasOwn(assets,name)?assets[name]:null;if(!a)return json({error:'NOT_FOUND'},404);
   const headers={'content-type':a.type,'cache-control':name==='index.html'?'no-store':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'};
   if(name.endsWith('.html')){headers['cache-control']='no-store';headers['content-security-policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https: data:; connect-src 'self'; frame-src https:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";}
   return new Response(request.method==='HEAD'?null:a.body,{headers});
  }
  if(path.startsWith('/api/csa/')){
   try{
    if(path==='/api/csa/play-intent'||path==='/api/csa/play-session'){
     if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
     if(request.headers.get('origin')!==url.origin||!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return json({error:'INVALID_ORIGIN_OR_CONTENT_TYPE'},403);
     const raw=await request.text();if(raw.length>1024)return json({error:'BODY_TOO_LARGE'},413);
     let body;try{body=JSON.parse(raw);}catch{return json({error:'INVALID_JSON'},400);}
     if(path==='/api/csa/play-intent'){
      if(!body||Object.keys(body).some(k=>k!=='game_id')||typeof body.game_id!=='string')return json({error:'INVALID_GAME'},400);
      const c=await catalog(env);if(!findOfficialGame(c,body.game_id))return json({error:'GAME_NOT_FOUND'},404);
      const response=await playAction(request,env,{action:'create',game_id:body.game_id}),data=await response.json();
      if(!response.ok)return json({error:data.error||'PLAY_SESSION_UNAVAILABLE'},response.status);
      return json({launch_path:officialGamePath(body.game_id)+'?launch='+data.id});
     }
     if(!body||!['heartbeat','end'].includes(body.action)||typeof body.id!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.id))return json({error:'INVALID_PLAY_SESSION'},400);
     if(body.action==='end'&&request.headers.get('x-play-exit')!=='explicit')return json({error:'PLAY_EXIT_INTENT_REQUIRED'},409);
     const response=await playAction(request,env,body),data=await response.json(),reply=json(data,response.status);
     // Existing shells provide their own game path. Cookie renewal is optional
     // and never changes the native heartbeat/end result or its authorization.
     const game=request.headers.get('referer')?.match(/^https:\/\/[^/]+\/games\/csa_([a-z0-9_-]{1,64})(?:[/?#]|$)/)?.[1];
     if(game){const receipt=await readReceipt(request,env,game);if(receipt?.play_id===body.id){
      if(response.ok&&body.action==='heartbeat'&&data.active===true){const renewalCookies=await renewReceipt(request,env,receipt,data.expires);for(const cookie of renewalCookies||[])reply.headers.append('set-cookie',cookie);}
      else if(body.action==='end'&&response.ok||[401,410].includes(response.status))reply.headers.append('set-cookie',expireReceipt(request,body.id));
     }}
     return reply;
    }
    if(path==='/api/csa/messages')return await playerMessages(request,env);
    if(path==='/api/csa/play-exit'&&request.method==='GET'){
     if(request.headers.get('sec-fetch-dest')==='document')return new Response(null,{status:303,headers:{location:url.origin+'/?view=games','cache-control':'private, no-store'}});
     const id=url.searchParams.get('id')||'';
     if(!/^[0-9a-f-]{36}$/.test(id))return Response.redirect(url.origin+'/?view=games',303);
     const game=url.searchParams.get('game_id')||'';
     const path=/^[a-z0-9_-]{1,64}$/.test(game)?officialGamePath(game):'';
     const resume=path?'<button id="retry-play" type="button">Resume game</button><script type="module" src="/csa-assets-r3/play-recover.mjs?v=unified-back-20261206-r8"></script> ':'';
     return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Superwinnbet</title><script type="module" src="/csa-assets-r3/play-exit.mjs?v=unified-back-20261206-r8"></script></head><body data-play-id="'+id+'" data-game-path="'+path+'"><p id="connection" role="status"></p>'+resume+'<a href="/?view=games">Games</a></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'same-origin','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'"}});
    }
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
     const c=await catalog(env);return json(playableLobby(c,url));
    }
    if(request.method==='GET'&&path==='/api/csa/winners'){
     const period=url.searchParams.get('period')||'month';if(!['day','month'].includes(period)||[...url.searchParams.keys()].some(k=>k!=='period')||url.searchParams.getAll('period').length>1)return json({error:'INVALID_WINNERS_PERIOD'},400);
     let data;try{data=await readCachedWinnerFeed(env,period);}catch{return json({error:'WINNERS_UNAVAILABLE'},503);}
     if(data?.currency!=='ETB'||data.period!==period||!Array.isArray(data.winners)||data.winners.length>10)return json({error:'WINNERS_UNAVAILABLE'},503);
     const c=await catalog(env);
     const winners=data.winners.flatMap(w=>{const game=findOfficialGame(c,w.game_id);return game&&typeof w.player==='string'&&/^\d{2}\*{4}\d{3}$/.test(w.player)&&Number.isSafeInteger(w.amount_minor)&&w.amount_minor>0&&typeof w.played_at==='string'&&Number.isFinite(Date.parse(w.played_at))?[{player:w.player,amount_minor:w.amount_minor,played_at:w.played_at,game:{...gameDto(game),playPath:officialGamePath(game.game_id)}}]:[];});
     return json({currency:'ETB',period,winners,...(data.updated_at?{updated_at:data.updated_at}:{})});
    }
    if(request.method==='GET'&&path==='/api/csa/games'){
     const c=await catalog(env),studio=url.searchParams.get('studio')||'',category=url.searchParams.get('category')||'',q=(url.searchParams.get('q')||'').slice(0,100).toLowerCase();
     const raw=Number(url.searchParams.get('offset')||0),offset=Number.isSafeInteger(raw)&&raw>=0?raw:0;
     const games=c.games.filter(g=>(!studio||g.studio===studio)&&(!category||g.category===category)&&(!q||(g.name+' '+g.studio_name).toLowerCase().includes(q)));
     return json({total:games.length,offset,limit:48,games:games.slice(offset,offset+48).map(game=>({...game,demo:false})),studios:c.studios,updated_at:c.updated_at,currency:'ETB'});
    }
    if(request.method==='GET'&&path==='/api/csa/play-context'){
     const id=url.searchParams.get('game_id'),c=await catalog(env),g=findOfficialGame(c,id);if(!g)return json({error:'GAME_NOT_FOUND'},404);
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
