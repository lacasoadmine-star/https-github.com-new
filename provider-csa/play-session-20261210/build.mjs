import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assets} from '../releases/video-stability-20261209/assets.mjs';

const destination=process.argv[2];
if (!destination) throw new Error('Pass an empty output directory for the Worker modules');
await mkdir(destination,{recursive:true});
const base=new URL('../releases/video-stability-20261209/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('../video-stability-20261209/module-manifest.json',import.meta.url)));
for (const [name,expectedHash] of Object.entries(manifest.modules)) {
  const bytes=await readFile(new URL(name,base));
  if(createHash('sha256').update(bytes).digest('hex')!==expectedHash) throw Error('Unexpected release module: '+name);
  await mkdir(dirname(join(destination,name)),{recursive:true});
  await writeFile(join(destination,name),bytes,{flag:'wx'});
}
execFileSync('patch',['--batch','--fuzz=0','-p0','-i',fileURLToPath(new URL('runtime.patch',import.meta.url))],{cwd:destination});
await writeFile(join(destination,'directory.mjs'),await readFile(new URL('directory.mjs',import.meta.url)),{flag:'wx'});
await writeFile(join(destination,'scoped-receipt.mjs'),await readFile(new URL('scoped-receipt.mjs',import.meta.url)),{flag:'wx'});
for (const name of ['provider-launch-check.mjs','launch-retry.mjs']) {
  await writeFile(join(destination,name),await readFile(new URL(name,import.meta.url)),{flag:'wx'});
}
const durableEntry=join(destination,'security/durable-entry.mjs');
const persistedDurable=await readFile(durableEntry,'utf8');
const method=' async reservePlayerProbe()';
if(persistedDurable.split(method).length!==2)throw Error('Original request coordinator method changed');
await writeFile(durableEntry,"import {createProviderReadinessCoordinator} from '../provider-launch-check.mjs';\n"+
  persistedDurable.replace(method,` async providerPlayReadiness(){
  this.providerReadiness??=createProviderReadinessCoordinator(this.env);
  return this.providerReadiness();
 }
${method}`));
const updated={...assets};
const dashboard=assets['dashboard-r3.mjs'];
function change(source,from,to){
  if(source.split(from).length!==2)throw Error('Dashboard source changed: '+from);
  return source.replace(from,to);
}
const anchor='statusRow.append(heading,status);';
if(dashboard.body.split(anchor).length!==2)throw Error('Dashboard results row changed');
const link="const directoryLink=el('a','','Full catalogue');directoryLink.href='/csa-assets-r3/catalogue-directory.html';statusRow.append(heading,status,directoryLink);";
let main=change(dashboard.body,anchor,link).replaceAll("'Play Now", "'Play · ETB");
main=change(main,"'superwin:csa:enabled-pages:v4',CACHE_VERSION=4","'superwin:csa:original-etb:v5',CACHE_VERSION=5");
main=change(main," const cover=imageUrl(game.landscape||game.cover);",` const currentId=game.currentGameId||null;
 if(currentId!==null&&!validId('csa_'+currentId))return null;
 const canonical=currentId?'/games/csa_'+currentId:game.accountPath;
 const target=game.playPath===undefined?game.accountPath:game.playPath;
 if(target!==null&&target!==canonical)return null;
 const ready=game.status==='available'&&target!==null;
 const cover=imageUrl(game.landscape||game.cover);`);
main=change(main,"category:String(game.category||'slots').slice(0,50),accountPath:'/games/'+game.id","category:String(game.category||'slots').slice(0,50),currentGameId:currentId,playPath:target,accountPath:game.accountPath");
main=change(main,"group:'all',status:'available',symbols","group:'all',status:ready?'available':'unavailable',symbols");
main=change(main,"if(game.studio==='smartsoft')menuGames.set(game.title.toLowerCase(),game.accountPath)","if(game.studio==='smartsoft'&&game.status==='available')menuGames.set(game.title.toLowerCase(),game.playPath)");
main=change(main,"play.href=g.accountPath;","play.href=g.playPath;");
main=change(main,`const firstPageAt=Date.now(),firstPage=location.pathname==='/'?fetch('/api/csa/lobby?offset=0&filter=all',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(20000)}).then(async response=>{if(!response.ok)throw Error('CATALOGUE_UNAVAILABLE');return pageData(await response.json());}):null;`,
  `const firstPage=firstPageResponse?.then(async response=>{if(!response.ok)throw Error('CATALOGUE_UNAVAILABLE');return pageData(await response.json());});`);
main="import {firstPageAt,firstPageResponse} from '/csa-assets-r3/catalogue-first-page.mjs?v=1';\n"+main;
main=change(main,'dashboard-live.mjs?v=live-20261209-r1','dashboard-live.mjs?v=live-20261210-quiet');
updated['dashboard-catalogue.mjs']={...dashboard,body:main};
const winners=assets['dashboard-live.mjs'];
updated['dashboard-live.mjs']={...winners,body:change(winners.body,
  "status.textContent=stored?'Updates are delayed. Showing the last recorded payouts.':'Winner updates are temporarily unavailable.';retry.hidden=false;",
  "status.textContent=stored?.message||'';retry.hidden=true;")};
updated['play-retry.css']={type:'text/css; charset=utf-8',body:await readFile(new URL('launch-retry.css',import.meta.url),'utf8')};
const shellStyle=assets['play-session.css'];
const overlayStart=shellStyle.body.indexOf('#connection{');
if (overlayStart<0) throw Error('Original game overlay CSS not found');
updated['play-session.css']={...shellStyle,body:shellStyle.body.slice(0,overlayStart)+
  '#connection{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}'+
  '#retry-play:not([hidden]){margin-inline-start:auto;flex-shrink:0;min-height:36px;padding:0 10px}'};
updated['catalogue-directory.css']={type:'text/css; charset=utf-8',body:await readFile(new URL('directory.css',import.meta.url),'utf8')};
// Older catalogue documents can finish loading their stylesheet during rollout.
updated['catalogue-demo.css']=updated['catalogue-directory.css'];
for(const [name,file] of [['catalogue-play.mjs','catalogue-controls.mjs'],['catalogue-first-page.mjs','catalogue-first-page.mjs'],['catalogue-directory.mjs','directory-client.mjs'],['play-session-v3.mjs','session-monitor.mjs'],['play-heartbeat-v3.mjs','../game-session/heartbeat.mjs']]){
  if(Object.hasOwn(updated,name))throw Error('Asset already exists: '+name);
  updated[name]={type:assets['play-session-navigation-v2.mjs'].type,body:await readFile(new URL(file,import.meta.url),'utf8')};
}
// A cached dashboard may still import the old named control. Never create a FUN button.
updated['catalogue-controls.mjs']={...updated['catalogue-play.mjs'],body:updated['catalogue-play.mjs'].body+'\nexport function demoForm(){return document.createDocumentFragment();}\n'};
await writeFile(join(destination,'assets.mjs'),'export const assets='+JSON.stringify(updated)+';\n');
