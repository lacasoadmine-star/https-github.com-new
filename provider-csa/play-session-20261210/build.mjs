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
const policyRoot=new URL('../payment-scope-20261210/',import.meta.url);
await mkdir(join(destination,'payment-scope'),{recursive:true});
for(const file of ['provider-entry.mjs','provider-boundary.mjs','player-client.mjs']){
  await writeFile(join(destination,'payment-scope',file),await readFile(new URL(file,policyRoot)),{flag:'wx'});
}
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
updated['dashboard-catalogue.mjs']={...dashboard,body:main};
updated['catalogue-directory.css']={type:'text/css; charset=utf-8',body:await readFile(new URL('directory.css',import.meta.url),'utf8')};
// Older catalogue documents can finish loading their stylesheet during rollout.
updated['catalogue-demo.css']=updated['catalogue-directory.css'];
for(const [name,file] of [['catalogue-play.mjs','catalogue-controls.mjs'],['catalogue-directory.mjs','directory-client.mjs'],['play-session-v3.mjs','session-monitor.mjs'],['play-heartbeat-v3.mjs','../game-session/heartbeat.mjs']]){
  if(Object.hasOwn(updated,name))throw Error('Asset already exists: '+name);
  updated[name]={type:assets['play-session-navigation-v2.mjs'].type,body:await readFile(new URL(file,import.meta.url),'utf8')};
}
// A cached dashboard may still import the old named control. Never create a FUN button.
updated['catalogue-controls.mjs']={...updated['catalogue-play.mjs'],body:updated['catalogue-play.mjs'].body+'\nexport function demoForm(){return document.createDocumentFragment();}\n'};
const shellPath=join(destination,'play-shell.mjs');
let shell=await readFile(shellPath,'utf8');
shell=change(shell,"</span></header><main>",'</span><button type="button" id="reconnect-studio">Reconnect</button></header><main>');
shell=change(shell,'play-session-v3.mjs?v=session-20261210','play-session-v4.mjs?v=studio-reconnect');
shell=change(shell,'play-session.css?v=unified-back-20261206-r8','play-session-recovery.css?v=studio-reconnect');
await writeFile(shellPath,shell);
updated['play-session-v4.mjs']=updated['play-session-v3.mjs'];
const playStyle=assets['play-session.css'];
updated['play-session-recovery.css']={...playStyle,body:playStyle.body+
  'header>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#reconnect-studio{position:static;flex:0 0 auto;margin:0;padding:4px 8px;min-height:32px;background:transparent;color:inherit;border:1px solid currentColor;border-radius:5px;font:inherit;cursor:pointer}#reconnect-studio[hidden]{display:none}'};
await writeFile(join(destination,'assets.mjs'),'export const assets='+JSON.stringify(updated)+';\n');
