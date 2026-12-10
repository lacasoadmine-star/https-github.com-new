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
const updated={...assets};
const dashboard=assets['dashboard-r3.mjs'];
const anchor='statusRow.append(heading,status);';
if(dashboard.body.split(anchor).length!==2)throw Error('Dashboard results row changed');
const link="const directoryLink=el('a','','Full catalogue');directoryLink.href='/csa-assets-r3/catalogue-directory.html';statusRow.append(heading,status,directoryLink);";
updated['dashboard-catalogue.mjs']={...dashboard,body:dashboard.body.replace(anchor,link).replaceAll("'Play Now", "'Play · ETB")};
updated['catalogue-directory.css']={type:'text/css; charset=utf-8',body:await readFile(new URL('directory.css',import.meta.url),'utf8')};
// Older catalogue documents can finish loading their stylesheet during rollout.
updated['catalogue-demo.css']=updated['catalogue-directory.css'];
for(const [name,file] of [['catalogue-play.mjs','catalogue-controls.mjs'],['catalogue-directory.mjs','directory-client.mjs'],['play-session-v3.mjs','session-monitor.mjs'],['play-heartbeat-v3.mjs','../game-session/heartbeat.mjs']]){
  if(Object.hasOwn(updated,name))throw Error('Asset already exists: '+name);
  updated[name]={type:assets['play-session-navigation-v2.mjs'].type,body:await readFile(new URL(file,import.meta.url),'utf8')};
}
// A cached dashboard may still import the old named control. Never create a FUN button.
updated['catalogue-controls.mjs']={...updated['catalogue-play.mjs'],body:updated['catalogue-play.mjs'].body+'\nexport function demoForm(){return document.createDocumentFragment();}\n'};
await writeFile(join(destination,'assets.mjs'),'export const assets='+JSON.stringify(updated)+';\n');
