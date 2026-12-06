export const directPlayRevision = 'direct-play-20261206-r6';
const oldRelease = 'superwinnbet-play-20261206-r5';
const oldPreferences = 'preferences.mjs?v=play-session-20261206-r3';
const prefix = 'export const assets=';

function change(source,before,after,count=1) {
  const pieces=source.split(before);
  if(pieces.length!==count+1)throw Error('Direct Play source drift: '+before.slice(0,80));
  return pieces.join(after);
}
const preferences = source=>change(source,oldPreferences,'preferences.mjs?v='+directPlayRevision);

export function updateDirectPlay(modules) {
  const raw=modules['assets.mjs'];
  if(!raw.startsWith(prefix))throw Error('Unexpected Provider asset format');
  const assets=JSON.parse(raw.slice(prefix.length).trim().replace(/;$/,''));
  let bundle=raw;
  function edit(name,transform) {
    const body=assets[name].body;
    bundle=change(bundle,JSON.stringify(body),JSON.stringify(transform(body)));
  }

  edit('preferences.mjs', body=>{
    body=change(body,'value?.path===path&&value.until>Date.now()','value?.path===path');
    body=change(body,'export function beginPlay(path){','export function beginPlay(path,mode="real"){');
    body=change(body,'if(!permitted(path))return Promise.reject','if(!permitted(path)||!["real","free"].includes(mode))return Promise.reject');
    body=change(body,'playInFlight=launchPlay(path).catch','playInFlight=launchPlay(path,mode).catch');
    const start=body.indexOf('async function launchPlay(path){');
    const end=body.indexOf('export function preparePlayLink(link){',start);
    if(start<0||end<start)throw Error('Unexpected Play navigation function');
    const launch=`async function launchPlay(path,mode){
 // A form navigation creates and opens the authorised launch on the server.
 // Session storage records the requested route for login. It carries no authority.
 if(mode==='real')try{sessionStorage.setItem(PENDING_PLAY,JSON.stringify({path}));}catch{}
 const form=document.createElement('form');
 form.method='post';form.action=path;form.hidden=true;
 const input=document.createElement('input');input.type='hidden';input.name='mode';input.value=mode;
 form.append(input);document.body.append(form);
 try{form.submit();}catch(error){form.remove();throw error;}
}
`;
    body=change(body.slice(0,start)+launch+body.slice(end),'export function preparePlayLink(link){','export function preparePlayLink(link,mode="real"){');
    return change(body,'await beginPlay(new URL(link.href,location.href).pathname)','await beginPlay(new URL(link.href,location.href).pathname,mode)');
  });
  edit('play-resume.mjs',preferences);
  edit('game.mjs',preferences);
  edit('play-recover.mjs',preferences);
  edit('play-session.mjs',body=>"try{sessionStorage.removeItem('nextwin:pending-play:v1');}catch{}\n"+body);
  edit('game.html',body=>change(body,'game.mjs?v=play-spin-20261206-r4','game.mjs?v='+directPlayRevision));
  edit('dashboard-r3.mjs',body=>{
    body=change(preferences(body),'CACHE_VERSION=2','CACHE_VERSION=3');
    body=change(body,'hue:145,new:game.new===true,featured:game.featured===true','hue:145,new:game.new===true,featured:game.featured===true,demo:game.demo===true');
    return change(body,`const play=el('a','csa-hero-play','Play Now');play.href=g.accountPath;play.setAttribute('aria-label','Play '+g.title);preparePlayLink(play);`,
      `const play=el('a','csa-hero-play',g.demo?'Play Free':'Play with ETB');play.href=g.accountPath;play.setAttribute('aria-label',(g.demo?'Play Free · ':'Play with ETB · ')+g.title);preparePlayLink(play,g.demo?'free':'real');`);
  });
  edit('dashboard-r3.css',body=>body+`
.csa-dashboard-r3 .restored-sheet-actions.has-free-play{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;align-items:stretch}
.csa-dashboard-r3 .restored-sheet-actions.has-free-play>.restored-sheet-play{min-width:0;min-height:44px;width:100%;box-sizing:border-box;text-align:center}
.csa-dashboard-r3 .restored-sheet-actions.has-free-play [data-sheet-launch=account]{background:#1f344c!important;color:#fff!important;border:1px solid #51718c}
.csa-dashboard-r3 .restored-sheet-actions.has-free-play [data-play-error]{grid-column:1/-1}
`);

  let dashboard=preferences(modules['dashboard-patch.mjs']);
  dashboard=change(dashboard,'dashboard-r3.mjs?v='+oldRelease,'dashboard-r3.mjs?v='+directPlayRevision);
  dashboard=change(dashboard,'dashboard-r3.css?v=support-flow-20261206-r1','dashboard-r3.css?v='+directPlayRevision);
  dashboard=change(dashboard,`"if(account){preparePlayLink(account);account.dataset.sheetLaunch='account';"`,
    `"if(account){if(game.demo){const free=linkFor(game,game.accountPath,'Play Free','restored-sheet-play');free.dataset.sheetLaunch='free';free.setAttribute('aria-label','Play Free · '+game.title);preparePlayLink(free,'free');actions.classList.add('has-free-play');actions.append(free);}account.textContent='Play with ETB';preparePlayLink(account);account.dataset.sheetLaunch='account';"`);
  dashboard=change(dashboard,' result=replaceOnce(result,\'document.head.append(style);\'',
    " result=replaceOnce(result,\"Play Now · \$\{game.title\} · ETB\",\"Play with ETB · \$\{game.title\}\");\n result=replaceOnce(result,'document.head.append(style);'");

  const catalogue=change(modules['catalogue.mjs'],'featured:g.featured===true,new:g.new===true,mobile:g.mobile===true',
    'featured:g.featured===true,new:g.new===true,mobile:g.mobile===true,demo:g.demo===true');
  let shell=modules['play-shell.mjs'].replaceAll('?v='+oldRelease,'?v='+directPlayRevision);
  shell=shell.replaceAll("'referrer-policy':'no-referrer'","'referrer-policy':'same-origin'");
  shell=change(shell,"form-action 'none'","form-action 'self'");
  shell=change(shell," const message=code==='PROVIDER_CURRENCY_MISMATCH'?",
    " const message=code==='FREE_PLAY_UNAVAILABLE'?'Free Play is unavailable for this game.':code==='PROVIDER_CURRENCY_MISMATCH'?");
  shell+=`
export function freeGameShell({url,title}){
 const studioOrigin=new URL(url).origin;
 return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="preconnect" href="'+escape(studioOrigin)+'"><title>'+escape(title)+' · Superwinnbet</title><link rel="stylesheet" href="/csa-assets-r3/play-session.css?v=${directPlayRevision}"></head><body><header><a id="exit" href="/?view=games" aria-label="Exit game">← Games</a><span>'+escape(title)+' · Free Play</span></header><main><iframe title="'+escape(title)+'" src="'+escape(url)+'" allow="autoplay; fullscreen" referrerpolicy="no-referrer" allowfullscreen></iframe></main></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; style-src 'self'; frame-src https:; base-uri 'none'; frame-ancestors 'self'; form-action 'none'"}});
}
`;

  let worker=modules['worker.mjs'];
  worker=change(worker,"import {playShell,playFailure} from './play-shell.mjs';","import {playShell,playFailure,freeGameShell} from './play-shell.mjs';");
  worker=change(worker,'async function realSession(request,env,ctx,b){','async function realSession(request,env,ctx,b,{direct=false}={}){');
  worker=change(worker,"  const [catalogue,probe,readiness]=await Promise.all([\n   catalog(env),\n   previous.fetch(new Request(new URL('/api/machine-session',url.origin),{headers:request.headers}),env,ctx),",
    "  const identityHeaders=new Headers(request.headers);\n  for(const name of ['content-length','content-type','content-encoding'])identityHeaders.delete(name);\n  const [catalogue,probe,readiness]=await Promise.all([\n   catalog(env),\n   previous.fetch(new Request(new URL('/api/machine-session',url.origin),{headers:identityHeaders}),env,ctx),");
  const payloadLine=worker.split('\n').find(line=>line.includes("const payload={game_id:g.game_id,currency:'ETB'"));
  if(!payloadLine)throw Error('Missing signed provider launch payload');
  worker=change(worker,payloadLine+'\n','');
  worker=change(worker,"  if(typeof b.play_id!=='string'||!/^[0-9a-f-]{36}$/.test(b.play_id))return json({error:'PLAY_SESSION_EXPIRED'},410);",
    `  // Complete the one-use play grant inside the same explicit, authenticated request.
  if(direct){
   const created=await playAction(request,env,{action:'create',game_id:g.game_id});
   const grant=await created.json().catch(()=>null);
   if(!created.ok)return json({error:grant?.error||'PLAY_SESSION_UNAVAILABLE'},created.status);
   b={...b,play_id:grant?.id};
  }
  if(typeof b.play_id!=='string'||!/^[0-9a-f-]{36}$/.test(b.play_id))return json({error:'PLAY_SESSION_EXPIRED'},410);
`+payloadLine);
  worker=change(worker,`  if(gamePage&&request.method==='GET'&&htmlNavigation&&!/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||''))){`,
    `  const directPlay=gamePage&&request.method==='POST';
  if(directPlay||gamePage&&request.method==='GET'&&htmlNavigation&&!/prefetch|prerender/i.test((request.headers.get('purpose')||'')+' '+(request.headers.get('sec-purpose')||''))){
`);
  worker=change(worker,`    const playId=url.searchParams.get('launch');
    if(!playId||!/^[0-9a-f-]{36}$/.test(playId))return Response.redirect(url.origin+'/?view=games',303);
    const mobile=request.headers.get('sec-ch-ua-mobile')==='?1'||/Android|iPhone|Mobile/i.test(request.headers.get('user-agent')||'');
    if(env.SECURITY_ENFORCE==='true'){`,
    `    const playId=url.searchParams.get('launch');
    const mobile=request.headers.get('sec-ch-ua-mobile')==='?1'||/Android|iPhone|Mobile/i.test(request.headers.get('user-agent')||'');
    if(directPlay){
     if(request.headers.get('origin')!==url.origin||!/^application\\/x-www-form-urlencoded(?:\\s*;|$)/i.test(request.headers.get('content-type')||''))return playFailure('INVALID_PLAY_ORIGIN',403);
     const choice=await request.text();
     if(choice!=='mode=real'&&choice!=='mode=free')return playFailure('INVALID_PLAY_MODE',400);
     if(choice==='mode=free'){
      const games=await catalog(env);
      const game=games.games.find(g=>g.game_id===id);
      if(!game||game.demo!==true)return playFailure('FREE_PLAY_UNAVAILABLE',404);
      const result=await providerRequest(env,'POST','/v1/demo',{game_id:id,lang:'en',device:mobile?'mobile':'desktop',return_url:url.origin+'/?view=games'});
      if(result.demo===false)throw new ProviderError('PROVIDER_DEMO_REQUIRED',502);
      return freeGameShell({url:launchUrl(result),title:game.name.trim()});
     }
    }else if(!playId||!/^[0-9a-f-]{36}$/.test(playId))return Response.redirect(url.origin+'/?view=games',303);
    if(!directPlay&&env.SECURITY_ENFORCE==='true'){`);
  worker=change(worker,`device:mobile?'mobile':'desktop'}),data=await result.json();`,
    `device:mobile?'mobile':'desktop'},{direct:directPlay}),data=await result.json();`);
  worker=change(worker,'dashboard-r3.mjs?v='+oldRelease,'dashboard-r3.mjs?v='+directPlayRevision,2);
  worker=change(worker,'dashboard-r3.css?v=support-flow-20261206-r2','dashboard-r3.css?v='+directPlayRevision);
  worker=change(worker,'play-resume.mjs?v=play-session-20261206-r3','play-resume.mjs?v='+directPlayRevision);
  worker=change(worker,"'?csa=play-session-20261206-r3'","'?csa="+directPlayRevision+"'");
  worker=change(worker,'play-recover.mjs?v='+oldRelease,'play-recover.mjs?v='+directPlayRevision);
  worker=change(worker,'play-exit.mjs?v='+oldRelease,'play-exit.mjs?v='+directPlayRevision);
  // The same-origin return page also allows the explicit Resume form to submit.
  worker=change(worker,"connect-src 'self'; frame-ancestors 'self'; base-uri 'none'","connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
  worker=change(worker,"'referrer-policy':'no-referrer','content-security-policy':\"default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'\"",
    "'referrer-policy':'same-origin','content-security-policy':\"default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'\"");
  return {'worker.mjs':worker,'assets.mjs':bundle,'catalogue.mjs':catalogue,'dashboard-patch.mjs':dashboard,'play-shell.mjs':shell};
}
