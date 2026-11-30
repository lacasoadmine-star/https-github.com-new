// Build separate fresh source releases without changing a route or remote key.
// Retained media descriptors are copied exactly, and must be independently
// checked by the release owner against the current live Worker before promotion.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../../',import.meta.url));
const task=fileURLToPath(new URL('.',import.meta.url));
const source=path.join(root,'codex-work/native72-20261119/changes/next-pair-20261119');
const output=path.resolve(process.argv[2]||path.join(task,'next-pair-built'));
const revision=process.argv[3];
if(revision!=='20261129-r2')throw Error('EXPLICIT_UNPUBLISHED_REVISION_REQUIRED: 20261129-r2');
const {releasePins:previousPins}=await import(pathToFileURL(path.join(task,'release/next-pair-r1-retained-pins.mjs')).href);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const specs=[
 {name:'mh10',release:'zplay-mh10-'+revision,gameId:'fresh_multihot10',seeds:['app.mjs','app.css']},
 {name:'safari',release:'zplay-safari-'+revision,gameId:'fresh_safarisimba',seeds:['startup.mjs','style.css']},
];
const imports=text=>[...new Set([...text.matchAll(/\bfrom\s*['"]([^'"\n]+)['"]|\bimport\s*(?:\(\s*)?['"]([^'"\n]+)['"]/g)].map(match=>match[1]||match[2]))];
const contentType=name=>name.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8';
const retainedPins=[...previousPins.games,...previousPins.retainedGames];
for(const pin of retainedPins){
 if(Buffer.byteLength(pin.inlineManifest)!==pin.manifestSize||sha(pin.inlineManifest)!==pin.manifestSha256)throw Error('RETAINED_MANIFEST_MISMATCH');
}
const report={schema:'zplay/next-pair-package/v1',networkCalls:0,productionTransactions:0,deployed:false,sourceOnly:true,packages:[],uploads:[],checks:[],promotionRequirements:['Reconcile actual active route graph and source HTML before selecting a route wrapper.','Verify every referenced media asset byte length and SHA-256 from current live storage.','Verify route, nonfinancial controls and exact fresh source hashes after publication.']};
await mkdir(output,{recursive:true});
for(const spec of specs){
 const baseBytes=await readFile(path.join(task,'retained-next-pair',spec.name+'-manifest.json'));
 const base=JSON.parse(baseBytes);if(base.gameId!==spec.gameId)throw Error('BASE_GAME_MISMATCH');
 const baseSha256=sha(baseBytes);
 if(!retainedPins.some(pin=>pin.gameId===base.gameId&&pin.release===base.release&&pin.manifestSha256===baseSha256))throw Error('MISSING_RETAINED_BASE');
 const directory=path.join(output,spec.name);await mkdir(directory,{recursive:true});
 const names=new Set(),assets={},edges=[],queue=[...spec.seeds];
 while(queue.length){
  const name=queue.shift();if(names.has(name))continue;names.add(name);
  if(!/^[a-zA-Z0-9_.-]+\.(?:mjs|css)$/.test(name))throw Error('INVALID_SOURCE:'+name);
  const bytes=await readFile(path.join(source,spec.name,name));const text=bytes.toString();
  if(!bytes.length)throw Error('EMPTY_SOURCE:'+name);
  const foreign=spec.name==='mh10'?['fresh_safarisimba','/new74/037-safari-simba/']:['fresh_multihot10','/zplay74/multi-hot-10/'];
  if([...foreign,'multi_hot_5_native','foxy_hot_20_native','habesha_fortune_5_native'].some(id=>text.includes(id)))throw Error('FOREIGN_GAME_SOURCE:'+name);
  if(name.endsWith('.mjs'))for(const dependency of imports(text)){
   edges.push({from:name,to:dependency});
   if(dependency.startsWith('./'))queue.push(dependency.slice(2));
   else if(!base.externalDependencies[dependency])throw Error('UNPINNED_DEPENDENCY:'+dependency);
  }
  const digest=sha(bytes);assets[name]={kvKey:'native72/'+spec.release+'/'+digest,sha256:digest,size:bytes.length,type:contentType(name)};
  await writeFile(path.join(directory,name),bytes);
  report.uploads.push({key:assets[name].kvKey,size:bytes.length,sha256:digest,type:assets[name].type,file:path.join(directory,name)});
 }
 let html=base.htmlTemplate.split('/'+base.release+'/').join('/'+spec.release+'/');
 const externalDependencies={...base.externalDependencies};
 if(spec.name==='safari'){
  if(!html.includes('href="./style.css"'))throw Error('SAFARI_STYLESHEET_ENTRY_CHANGED');
  html=html.replace('href="./style.css"','href="/'+spec.release+'/style.css"');
  delete externalDependencies['/new74/037-safari-simba/style.css'];
 }
 if(html===base.htmlTemplate||html.includes('/'+base.release+'/'))throw Error('STALE_ENTRY_PREFIX');
 const manifest={...base,release:spec.release,htmlTemplate:html,htmlSize:Buffer.byteLength(html),htmlSha256:sha(html),assets:Object.fromEntries(Object.entries(assets).sort(([a],[b])=>a.localeCompare(b))),externalDependencies};
 const bytes=Buffer.from(JSON.stringify(manifest)+'\n'),digest=sha(bytes),file=path.join(output,spec.name+'-manifest.json');
 await writeFile(file,bytes);await writeFile(path.join(directory,'index.html'),html);
 const pin={gameId:spec.gameId,release:spec.release,manifestSha256:digest,manifestKey:'native72/manifests/'+digest,manifestSize:bytes.length,inlineManifest:bytes.toString()};
 report.uploads.push({key:pin.manifestKey,size:bytes.length,sha256:digest,type:'application/json; charset=utf-8',file});
 report.packages.push({name:spec.name,gameId:spec.gameId,route:base.route,release:spec.release,retainedManifestSha256:sha(baseBytes),retainedHtmlPin:base.sourceHtml,htmlSha256:manifest.htmlSha256,manifestFile:file,pin,sourceFiles:Object.keys(assets).length,sourceBytes:Object.values(assets).reduce((sum,item)=>sum+item.size,0),externalAssets:Object.keys(externalDependencies).length,externalAssetsUnchanged:spec.name!=='safari',ownedStylesheet:spec.name==='safari',imports:edges});
}
report.checks.push('All own source imports exist; absolute imports are in exact retained external manifest.','Both packages are isolated to their own game IDs and media routes.','New source and HTML use distinct 20261129 release prefixes; old package names are not overwritten.');
await writeFile(path.join(output,'package-report.json'),JSON.stringify(report,null,2)+'\n');
await writeFile(path.join(output,'kv-uploads.json'),JSON.stringify(report.uploads,null,2)+'\n');
await writeFile(path.join(output,'release-pins.mjs'),'// Exact fresh source manifests; old pins are retained for asset-only requests.\nexport const releasePins = '+JSON.stringify({games:report.packages.map(item=>item.pin),retainedGames:retainedPins})+';\n');
console.log(JSON.stringify({output,packages:report.packages.map(({name,release,route,sourceFiles,sourceBytes,externalAssets,pin})=>({name,release,route,sourceFiles,sourceBytes,externalAssets,manifestSha256:pin.manifestSha256})),uploadCount:report.uploads.length,uploadBytes:report.uploads.reduce((sum,item)=>sum+item.size,0),networkCalls:0,deployed:false},null,2));
