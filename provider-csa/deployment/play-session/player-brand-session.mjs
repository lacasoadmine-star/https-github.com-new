// The Provider service handles the public presentation of the existing Player and Agent.
export const release = 'superwinnbet-play-20261206-r5';
const oldShell = 'play-spin-20261206-r4';
const oldBrand = 'support-flow-20261206-r2';
const displayName = 'Superwinnbet';
const assetRoot = '/csa-assets-r3/';
const prefix = 'export const assets=';

function once(source, old, replacement) {
  const parts = source.split(old);
  if (parts.length !== 2) throw Error('Unexpected Provider source: '+old.slice(0,78));
  return parts.join(replacement);
}

const label = source => source.replaceAll('Superwin.bet',displayName)
  .replaceAll('Superwin games',displayName+' games')
  .replaceAll('Superwin-casino',displayName+'-casino');

export function updatePlayer(modules, heartbeat) {
  let worker = modules['worker.mjs'];
  const raw = modules['assets.mjs'];
  if (!raw.startsWith(prefix)) throw Error('Unexpected Provider assets');
  const assets = JSON.parse(raw.slice(prefix.length).trim().replace(/;$/,''));
  let bundle = raw;
  function edit(name, transform) {
    const original = assets[name].body;
    const next = transform(original);
    if (next !== original) bundle = once(bundle, JSON.stringify(original), JSON.stringify(next));
  }

  edit('brand.mjs', body=>label(body).replace('brand-promo.svg?v=superwin-text-20261206-r1','brand-promo.svg?v='+release));
  edit('brand.css', body=>label(body).replace('brand-promo.svg?v=superwin-text-20261206-r1','brand-promo.svg?v='+release));
  edit('brand-shell.mjs', body=>label(body).replaceAll('SUPERWIN JETX','SUPERWINNBET JETX').replaceAll('Superwin JETX','Superwinnbet JETX'));
  edit('brand-promo.svg', body=>label(body).replace('font-size="112"','font-size="100"'));
  edit('game.html', body=>label(body));
  edit('play-session.mjs', ()=>heartbeat);
  edit('play-recover.mjs', body=>once(body,'await beginPlay(location.pathname);','await beginPlay(document.body.dataset.gamePath || location.pathname);'));
  edit('play-exit.mjs', body=>once(once(body,"type:'nextwin.exit'","type:'nextwin.returned'"),"else location.replace('/?view=games');","else document.body.dataset.returned = 'true';"));
  edit('dashboard-r3.mjs', body=>once(body,'NEXTWIN|SUPERWIN|ZPLAY','NEXTWIN|SUPERWINNBET|SUPERWIN|ZPLAY'));
  // Keep the same public controller in the card grid and the surrounding lobby.
  const dashboardPatch = once(modules['dashboard-patch.mjs'], "dashboard-r3.mjs?v=play-session-20261206-r3",
    'dashboard-r3.mjs?v='+release);

  for (const name of ['brand.css','brand.mjs','brand-shell.mjs']) {
    worker = once(worker,name+'?v='+oldBrand,name+'?v='+release);
  }
  worker = once(worker,"setInnerContent('Superwin.bet')",`setInnerContent('${displayName}')`);
  if (worker.split('dashboard-r3.mjs?v=play-session-20261206-r3').length !== 3) throw Error('Unexpected dashboard imports');
  worker = worker.replaceAll('dashboard-r3.mjs?v=play-session-20261206-r3','dashboard-r3.mjs?v='+release);
  worker = once(worker,"return_url:url.origin+'/api/csa/play-exit?id='+encodeURIComponent(b.play_id||'')",
    "return_url:url.origin+'/api/csa/play-exit?id='+encodeURIComponent(b.play_id||'')+'&game_id='+encodeURIComponent(g.game_id)");
  worker = once(worker,"{await playAction(request,env,{action:'end',id:b.play_id});return json({error:'PLAY_SESSION_EXPIRED'},410);}",
    "return json({error:'PLAY_SESSION_EXPIRED'},410);");
  // Launch remains one-use and signed. Transport errors must not close an already-open game.
  worker = once(worker,"  try{const data=await providerRequest(env,'POST','/v1/sessions',payload);",
    "  {const data=await providerRequest(env,'POST','/v1/sessions',payload);");
  worker = once(worker,"\n  catch(error){await playAction(request,env,{action:'end',id:b.play_id}).catch(()=>{});throw error;}",'');
  worker = once(worker,'     const response=await playAction(request,env,body);return json(await response.json(),response.status);',
    "     if(body.action==='end'&&request.headers.get('x-play-exit')!=='explicit')return json({error:'PLAY_EXIT_INTENT_REQUIRED'},409);\n     const response=await playAction(request,env,body);return json(await response.json(),response.status);");

  const exitStart = worker.indexOf("    if(path==='/api/csa/play-exit'&&request.method==='GET'){");
  const exitEnd = worker.indexOf("    if(path==='/api/csa/wallet-status'",exitStart);
  if (exitStart<0||exitEnd<exitStart) throw Error('Unexpected provider return route');
  const returnRoute = `    if(path==='/api/csa/play-exit'&&request.method==='GET'){
     const id=url.searchParams.get('id')||'';
     if(!/^[0-9a-f-]{36}$/.test(id))return Response.redirect(url.origin+'/?view=games',303);
     const game=url.searchParams.get('game_id')||'';
     const path=/^[a-z0-9_-]{1,64}$/.test(game)?'/games/csa_'+game:'';
     const resume=path?'<button id="retry-play" type="button">Resume game</button><script type="module" src="${assetRoot}play-recover.mjs?v=${release}"></script> ':'';
     return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${displayName}</title><script type="module" src="${assetRoot}play-exit.mjs?v=${release}"></script></head><body data-play-id="'+id+'" data-game-path="'+path+'"><p id="connection" role="status">The game returned to the lobby.</p>'+resume+'<a href="/?view=games">Games</a></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','content-security-policy':"default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'"}});
    }
`;
  worker = worker.slice(0,exitStart)+returnRoute+worker.slice(exitEnd);

  const priorShell = modules['play-shell.mjs'];
  if (priorShell.split('?v='+oldShell).length!==5) throw Error('Unexpected game shell asset imports');
  const shell = label(priorShell).replaceAll('?v='+oldShell,'?v='+release)
    .replaceAll('· Superwin</title>','· '+displayName+'</title>')
    .replaceAll('Reopen game','Resume game').replaceAll('Game session expired','Game connection paused')
    .replaceAll('Reopen the game to continue.','Select Resume game to continue.');
  return {'worker.mjs':worker,'play-shell.mjs':shell,'assets.mjs':bundle,'dashboard-patch.mjs':dashboardPatch};
}
