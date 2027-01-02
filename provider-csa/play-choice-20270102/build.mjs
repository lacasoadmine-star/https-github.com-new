import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,resolve,dirname} from 'node:path';
import {revision} from './games.mjs';
const [root,target]=process.argv.slice(2);
if(!root||!target||resolve(root)===resolve(target))throw Error('Provide v252 source and a separate build directory');
const hashes=JSON.parse(read(new URL('./base.json',import.meta.url)));
const sha=s=>createHash('sha256').update(s).digest('hex');
const modules={};
for(const [k,h] of Object.entries(hashes)){
 const s=read(join(root,k),'utf8');
 if(sha(s)!==h)throw Error('Expected verified v252 module '+k);
 modules[k]=s;
}
const worker='worker.mjs';
function edit(k,a,b,n=1){
 if(modules[k].split(a).length!==n+1)throw Error('Unexpected '+a);
 modules[k]=modules[k].replaceAll(a,b);
}
modules['games.mjs']=read(new URL('./games.mjs',import.meta.url),'utf8');
modules[worker]="import {games,revision as gamesRevision} from './games.mjs';\n"+modules[worker]+"\nconst gameView=games(assets,mobileView);\n";
edit(worker,"const body=name==='catalogue-play.mjs'","const body=v===gamesRevision&&Object.hasOwn(gameView,name)?gameView[name]:name==='catalogue-play.mjs'");
for(const [file,name,old,count] of [
 [worker,'catalogue-first-page.mjs','direct-play-20261214-r1'],
 [worker,'catalogue-controls.mjs','video-etb-20270102-r1',2],
 [worker,'dashboard-r3.css','video-etb-20270102-r1'],
 [worker,'play-resume.mjs','tap-sheet-20261225-r2'],
 ['dashboard-patch.mjs','catalogue-play.mjs','video-etb-20270102-r2'],
 ['dashboard-patch.mjs','preferences.mjs','tap-sheet-20261225-r2']
])edit(file,name+'?v='+old,name+'?v='+revision,count);
edit(worker,'?csa=video-etb-20270102-r2','?csa='+revision);
// Discover the real module graph before the catalogue import chain resolves.
const hints=['preferences.mjs','dashboard-catalogue.mjs','dashboard-live.mjs','catalogue-play.mjs']
 .map(n=>'<link rel="modulepreload" href="/csa-assets-r3/'+n+'?v='+revision+'">').join('');
edit(worker,"e.append('<script type=\"module\" src=\"/csa-assets-r3/play-resume.mjs?", "e.append('"+hints+"<script type=\"module\" src=\"/csa-assets-r3/play-resume.mjs?");
const after={};
for(const [k,s] of Object.entries(modules)){
 const path=join(target,k);
 mkdirSync(dirname(path),{recursive:true});write(path,s);after[k]=sha(s);
}
write(join(target,'manifest.json'),JSON.stringify({before:hashes,after},null,2));
console.log('Compared to v252:',Object.keys(after).filter(k=>after[k]!==hashes[k]));
