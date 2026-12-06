// Source transform for Cloudflare's existing superwin-studio-provider Worker.
// Apply only to the 26-module snapshot from one-tap-20261207-r1.
// Production release: game-clean-20261207-r2.
// This affects only the active Games presentation and Play loading assets.
// It must not change login, provider session authorization, wallet, ledger,
// game artwork, the provider URL, or the Agent/Admin Workers.
export const previousRelease='one-tap-20261207-r1';
export const release='game-clean-20261207-r2';

function once(source,before,after){
 if(typeof source!=='string')throw Error('Missing module');
 const parts=source.split(before);
 if(parts.length!==2)throw Error('Source drift: '+before.slice(0,75));
 return parts.join(after);
}

export function cleanActiveGameLaunch(snapshot){
 if(!snapshot||Object.keys(snapshot).length!==26)throw Error('Unexpected Worker modules');
 const modules={...snapshot};
 const expected={
  'worker.mjs':9,
  'play-shell.mjs':6,
  'dashboard-patch.mjs':3,
  'assets.mjs':7
 };
 for(const [name,count]of Object.entries(expected)){
  if(modules[name].split(previousRelease).length-1!==count)throw Error('Version drift: '+name);
  modules[name]=modules[name].replaceAll(previousRelease,release);
 }
 const prefix='export const assets=';
 if(!modules['assets.mjs'].startsWith(prefix))throw Error('Unexpected asset export');
 const assets=JSON.parse(modules['assets.mjs'].slice(prefix.length).trim().replace(/;$/,''));
 if(Object.keys(assets).length!==24)throw Error('Unexpected asset count');

 // The direct one-tap POST form was introduced by the preceding release.
 // It no longer needs the old iframe-in-modal implementation as a JS dependency.
 assets['preferences.mjs'].body=once(
  assets['preferences.mjs'].body,
  "import {openGame} from '/csa-assets-r3/play-overlay.mjs?v="+release+"';\n",
  ''
 );

 // Avoid eight transient loading cards covering an otherwise empty grid.
 // Existing real cards are still retained during bounded reconnect attempts.
 assets['dashboard-r3.mjs'].body=once(
  assets['dashboard-r3.mjs'].body,
  "function showSkeleton(){clearGrid();for(let i=0;i<8;i++){const card=el('div','csa-card-skeleton');card.setAttribute('aria-hidden','true');grid.append(card);}empty.hidden=true;}",
  "function showSkeleton(){clearGrid();empty.hidden=true;}"
 );

 // No modal overlay stylesheet on any new Dashboard document.
 modules['worker.mjs']=once(
  modules['worker.mjs'],
  '<link rel="stylesheet" href="/csa-assets-r3/play-overlay.css?v='+release+'">',
  ''
 );

 // The Dashboard HTML already includes this stylesheet. Avoid importing it again.
 modules['dashboard-patch.mjs']=once(
  modules['dashboard-patch.mjs'],
  "const dashboardStyle=document.createElement('link');dashboardStyle.rel='stylesheet';dashboardStyle.href='/csa-assets-r3/dashboard-r3.css?v="+release+"';dashboardStyle.dataset.csaDashboard='fast-v1';document.head.append(dashboardStyle);",
  ''
 );
 modules['dashboard-patch.mjs']=once(
  modules['dashboard-patch.mjs'],
  "result=replaceOnce(result,'document.head.append(style);','document.head.append(style,dashboardStyle);');",
  "result=replaceOnce(result,'document.head.append(style);','document.head.append(style);');"
 );
 modules['dashboard-patch.mjs']=once(
  modules['dashboard-patch.mjs'],
  "result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboardStyle.remove();dashboard?.dispose();root?.remove();');",
  "result=replaceOnce(result,'style.remove();root?.remove();shortcut?.remove();','style.remove();dashboard?.dispose();root?.remove();');"
 );

 // This message was hidden, and is not needed in the initial game HTML.
 // Do not remove actual session-validity checks or error handling.
 modules['play-shell.mjs']=once(
  modules['play-shell.mjs'],
  'role="status" hidden>Reconnecting to the game…</p>',
  'role="status" hidden></p>'
 );
 modules['assets.mjs']=prefix+JSON.stringify(assets)+';';

 if(!assets['preferences.mjs'].body.includes("form.method='post';form.action=path")||
    !assets['dashboard-r3.mjs'].body.includes('event.stopImmediatePropagation();openDetails(game,card)')||
    !modules['worker.mjs'].includes("providerRequest(env,'POST','/v1/sessions'")||
    modules['dashboard-patch.mjs'].includes('dashboardStyle'))
  throw Error('Play or cleanup contract missing');

 return modules;
}
