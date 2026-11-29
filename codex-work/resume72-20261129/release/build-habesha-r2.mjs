// Offline, Habesha-only presentation packaging. No remote reads or writes.
// The active shared/Deluxe pins and every historical pin are preserved exactly.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rename,rm,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {releasePins as currentPins} from './dedicated-release-pins.mjs';
import {releasePinsProof,packReleasePins,verifyPackedReleasePins} from './pack-release-pins.mjs';
import {validateReleasePin} from '../../native72-20261119/changes/dedicated-resume/deployment/handler.mjs';

export const HABESHA_R2_RELEASE='zplay-native-machines-20261129-habesha-r2';
export const HABESHA_R3_RELEASE='zplay-native-machines-20261129-habesha-r3';
const verifiedR2Manifest='d25e0837b87e1f03304ff40c3170890707a54b3ff37262c21c96c3d7b2c4ae22';
const releases={habesha:'zplay-native-machines-20261129-habesha-r1',deluxe:'zplay-native-machines-20261129-mh5deluxe-r1',shared:'zplay-native-shared-20261129-r1'};
const gameIds={habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
const editable=new Set(['habesha-renderer.mjs','habesha-layout.mjs','style.css','official-auto-bet-presentation.mjs','official-auto-bet.css','habesha-art.json']);
const textFile=name=>/\.(?:mjs|js|css|json|html|txt|svg)$/i.test(name);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const safeName=name=>{
 // Logical names must match the deployed handler, even when source files live
 // in nested directories. Filesystem-safe paths alone are not routable assets.
 assert(typeof name==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/.test(name)
  &&name!=='.'&&name!=='..','UNSAFE_ASSET_NAME');return name;
};
const types={mjs:'application/javascript; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',
 json:'application/json; charset=utf-8',txt:'text/plain; charset=utf-8',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
 webp:'image/webp',gif:'image/gif',otf:'font/otf',ttf:'font/ttf',woff:'font/woff',woff2:'font/woff2',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav'};
const rewrite=(text,mapping)=>{for(const [before,after]of mapping)text=text.replaceAll(before,after);return text;};
const json=object=>JSON.stringify(object,null,2)+'\n';
const servedHTML=(manifest,presencePath)=>manifest.htmlTemplate.replace('{{GAME}}',manifest.gameId).replace('{{PRESENTATION_GAME}}',manifest.gameId)
 .replace('</body>','<script type="module" src="'+presencePath+'"></script></body>');
async function exists(file){try{await stat(file);return true;}catch(error){if(error.code==='ENOENT')return false;throw error;}}

function validateBaseline(pins,targetRelease){
 assert([HABESHA_R2_RELEASE,HABESHA_R3_RELEASE].includes(targetRelease),'UNSUPPORTED_TARGET_RELEASE');
 releasePinsProof(pins);
 assert(pins.presencePath==='/player-v236/presence.63ed199a80b6c700.mjs','BASELINE_PRESENCE');
 assert(pins.shared.release===releases.shared&&pins.games.length===2&&pins.retained,'BASELINE_RELEASE_SET');
 const active={shared:pins.shared};
 for(const name of ['habesha','deluxe']){
  active[name]=pins.games.find(pin=>pin.gameId===gameIds[name]);
  const expected=name==='habesha'&&targetRelease===HABESHA_R3_RELEASE?HABESHA_R2_RELEASE:releases[name];
  assert(active[name]?.release===expected,'BASELINE_GAME:'+name);
  if(name==='habesha'&&targetRelease===HABESHA_R3_RELEASE)assert(active[name].manifestSha256===verifiedR2Manifest,'UNVERIFIED_R2_BASELINE');
 }
 assert(pins.retained.shared.release==='zplay-native-shared-20261119-r1','BASELINE_RETAINED_SHARED');
 assert(pins.retained.games.some(pin=>pin.gameId===gameIds.habesha)&&pins.retained.games.some(pin=>pin.gameId===gameIds.deluxe),'BASELINE_RETAINED_GAMES');
 return active;
}

async function pinnedChange(item,previous,kind){
 safeName(item?.name);assert(item.name!=='index.html','HTML_IS_GENERATED_FROM_PINNED_TEMPLATE');
 if(kind==='override')assert(previous&&editable.has(item.name),'PROTECTED_OR_MISSING_OVERRIDE:'+item.name);
 else assert(!previous,'EXTRA_ASSET_ALREADY_EXISTS:'+item.name);
 assert(typeof item.file==='string'&&Number.isSafeInteger(item.size)&&item.size>=0&&/^[a-f0-9]{64}$/.test(item.sha256||''),'CHANGE_REQUIRES_EXACT_SOURCE_PIN:'+item.name);
 if(kind==='extra')assert(item.provenance&&typeof item.provenance==='object'&&!Array.isArray(item.provenance),'NEW_ASSET_PROVENANCE_REQUIRED:'+item.name);
 const bytes=await readFile(path.resolve(item.file));assert(bytes.length===item.size&&hash(bytes)===item.sha256,'SOURCE_CHANGED_SINCE_FREEZE:'+item.name);
 const type=item.type||previous?.type||types[path.extname(item.name).slice(1).toLowerCase()];
 assert(typeof type==='string'&&type&&!/[\r\n]/.test(type),'ASSET_CONTENT_TYPE:'+item.name);
 if(previous)assert(type===previous.type,'EXISTING_CONTENT_TYPE_CHANGED:'+item.name);
 return {...item,kind,type,file:path.resolve(item.file),bytes};
}

function verifyLocalReferences(files,shared,targetRelease){
 const dependencies=[];
 for(const [name,bytes]of files){
  if(!/\.(?:mjs|js|css)$/i.test(name))continue;
  const text=bytes.toString('utf8'),specifiers=[];
  if(/\.css$/i.test(name))for(const match of text.matchAll(/url\(\s*['"]?([^)'"\s]+)['"]?\s*\)/g))specifiers.push(match[1]);
  else{
   for(const pattern of [/\b(?:import|export)\s+(?:[^'";]*?\s+from\s*)?['"]([^'"]+)['"]/g,/\bimport\s*\(\s*['"]([^'"]+)['"]/g,
    /\bnew\s+URL\(\s*['"]([^'"]+)['"]\s*,\s*(?:import\.meta\.url|base)\s*\)/g])for(const match of text.matchAll(pattern))specifiers.push(match[1]);
  }
  for(const specifier of new Set(specifiers)){
   if(specifier.startsWith('data:')||specifier==='./')continue;
   assert(!/^(?:https?:|\/\/|blob:)/.test(specifier),'REMOTE_SOURCE_REFERENCE:'+name+':'+specifier);
   const url=new URL(specifier,'https://fixture.invalid/'+targetRelease+'/'+name);
   assert(!url.search&&!url.hash&&!/%/.test(url.pathname),'NONCANONICAL_SOURCE_REFERENCE:'+name+':'+specifier);
   if(url.pathname.startsWith('/'+targetRelease+'/'))assert(files.has(url.pathname.slice(targetRelease.length+2)),'MISSING_LOCAL_REFERENCE:'+name+':'+specifier);
   else if(url.pathname.startsWith('/'+releases.shared+'/'))assert(Object.hasOwn(shared.assets,url.pathname.slice(releases.shared.length+2)),'MISSING_SHARED_REFERENCE:'+name+':'+specifier);
   else assert.fail('FOREIGN_RELEASE_REFERENCE:'+name+':'+specifier);
   dependencies.push({from:name,specifier,path:url.pathname});
  }
 }
 return dependencies;
}

export async function buildHabeshaR2({baselineDir,output,overrides=[],extraAssets=[],baselinePins=currentPins,targetRelease=HABESHA_R2_RELEASE}){
 baselineDir=path.resolve(baselineDir);output=path.resolve(output);
 assert(output!==baselineDir&&!output.startsWith(baselineDir+path.sep)&&!baselineDir.startsWith(output+path.sep),'BASELINE_OUTPUT_OVERLAP');
 assert(!await exists(output),'OUTPUT_ALREADY_EXISTS');
 const active=validateBaseline(baselinePins,targetRelease),baseline=new Map(),verifiedKeys=new Map();
 for(const name of ['habesha','deluxe','shared']){
  const pin=active[name],raw=await readFile(path.join(baselineDir,name+'-manifest.json'));
  assert(raw.length===pin.manifestSize&&hash(raw)===pin.manifestSha256&&raw.toString('utf8')===pin.inlineManifest,'BASELINE_MANIFEST_BYTES:'+name);
  const manifest=JSON.parse(raw),files=new Map();
  for(const [filename,meta]of Object.entries(manifest.assets)){
   safeName(filename);const bytes=await readFile(path.join(baselineDir,name,filename));
   assert(bytes.length===meta.size&&hash(bytes)===meta.sha256,'BASELINE_ASSET_BYTES:'+name+':'+filename);
   assert(typeof meta.kvKey==='string'&&meta.kvKey,'BASELINE_ASSET_KEY:'+filename);
   files.set(filename,bytes);verifiedKeys.set(meta.sha256+'\n'+meta.type,meta.kvKey);
  }
  let html;
  if(name!=='shared'){
   html=await readFile(path.join(baselineDir,name,'index.html'));
   assert(html.equals(Buffer.from(servedHTML(manifest,baselinePins.presencePath))),'BASELINE_HTML_BYTES:'+name);
  }
  baseline.set(name,{pin,raw,manifest,files,html});
 }
 const original=baseline.get('habesha'),changes=new Map();
 for(const [kind,items]of [['override',overrides],['extra',extraAssets]]){
  assert(Array.isArray(items),'INVALID_CHANGE_LIST');
  for(const item of items){assert(!changes.has(item?.name),'DUPLICATE_CHANGE:'+item?.name);changes.set(item.name,await pinnedChange(item,original.manifest.assets[item.name],kind));}
 }
 assert(changes.size>0,'NO_HABESHA_SOURCE_CHANGES');
 const mapping=[[original.pin.release,targetRelease],['zplay-native-shared-20261119-r1',releases.shared],
  ...[4,5,6,7,8].map(version=>['zplay-native-machines-20261119-habesha-r'+version,targetRelease])];
 const files=new Map(),assets={},uploadByKey=new Map(),fileReport=[];
 for(const filename of new Set([...original.files.keys(),...changes.keys()])){
  const previous=original.manifest.assets[filename],change=changes.get(filename),input=change?.bytes||original.files.get(filename),type=change?.type||previous.type;
  const bytes=textFile(filename)?Buffer.from(rewrite(input.toString('utf8'),mapping)):input;
  const sha256=hash(bytes),same=previous&&sha256===previous.sha256&&bytes.length===previous.size;
  const reusedKey=same?previous.kvKey:verifiedKeys.get(sha256+'\n'+type);
  const meta=same?{...previous}:{...(previous||{}),kvKey:reusedKey||'native72/'+targetRelease+'/'+sha256,size:bytes.length,sha256,type};
  if(!previous&&change.provenance.sourceUrl){assert(typeof change.provenance.sourceUrl==='string','INVALID_SOURCE_URL');meta.source=change.provenance.sourceUrl;}
  assets[filename]=meta;files.set(filename,bytes);
  if(!reusedKey)uploadByKey.set(meta.kvKey,{key:meta.kvKey,size:meta.size,sha256,type,file:path.join(output,'habesha',filename)});
  fileReport.push({name:filename,size:bytes.length,sha256,previousSha256:previous?.sha256||null,kvKey:meta.kvKey,
   sameBytes:!!same,reusedVerifiedKey:!!reusedKey,explicitOverride:!!change,sourceFile:change?.file||path.join(baselineDir,'habesha',filename),
   inputSha256:hash(input),...(change?.provenance?{provenance:change.provenance}:{})});
 }
 const dependencies=verifyLocalReferences(files,baseline.get('shared').manifest,targetRelease);
 const manifest={...original.manifest,release:targetRelease,htmlTemplate:rewrite(original.manifest.htmlTemplate,mapping),assets};
 const raw=Buffer.from(JSON.stringify(manifest)+'\n'),manifestSha256=hash(raw),manifestKey='native72/manifests/'+manifestSha256;
 const pin={...original.pin,release:targetRelease,manifestKey,manifestSha256,manifestSize:raw.length,inlineManifest:raw.toString('utf8')};
 const pins={...structuredClone(baselinePins),games:baselinePins.games.map(value=>value.gameId===gameIds.habesha?pin:structuredClone(value)),
  retained:{shared:structuredClone(baselinePins.retained.shared),games:[...structuredClone(baselinePins.retained.games),structuredClone(original.pin)]}};
 assert.deepEqual(pins.shared,baselinePins.shared,'SHARED_PIN_CHANGED');
 assert.deepEqual(pins.games.find(value=>value.gameId===gameIds.deluxe),active.deluxe,'DELUXE_PIN_CHANGED');
 assert.deepEqual(pins.retained.games.slice(0,-1),baselinePins.retained.games,'HISTORICAL_GAME_PINS_CHANGED');
 assert.deepEqual(pins.retained.shared,baselinePins.retained.shared,'HISTORICAL_SHARED_PIN_CHANGED');
 const packed=packReleasePins(pins);await verifyPackedReleasePins(packed.source,pins);
 // This is the real installation boundary, after lossless packing and before
 // writing a candidate. Validate every active and retained release with it.
 const deploymentValidation=[validateReleasePin(pins.shared),...pins.games.map(value=>validateReleasePin(value,{game:true})),
  validateReleasePin(pins.retained.shared),...pins.retained.games.map(value=>validateReleasePin(value,{game:true}))]
  .map(value=>({release:value.release,assets:Object.keys(value.assets).length}));
 const html=Buffer.from(servedHTML(manifest,pins.presencePath));
 uploadByKey.set(manifestKey,{key:manifestKey,size:raw.length,sha256:manifestSha256,type:'application/json; charset=utf-8',file:path.join(output,'habesha-manifest.json')});
 const uploads=[...uploadByKey.values()].sort((a,b)=>a.key.localeCompare(b.key,'en'));
 const report={schema:'zplay/habesha-r2-package/v1',networkCalls:0,productionTransactions:0,deployed:false,sourceOnly:true,
  baselineDirectory:baselineDir,output,gameId:gameIds.habesha,release:targetRelease,
  baselineManifests:Object.fromEntries([...baseline].map(([name,item])=>[name,item.pin.manifestSha256])),
  manifest:{key:manifestKey,size:raw.length,sha256:manifestSha256},html:{size:html.length,sha256:hash(html)},
  retainedReleases:[pins.retained.shared.release,...pins.retained.games.map(value=>value.release)],
  preserved:{sharedRelease:pins.shared.release,sharedManifestSha256:pins.shared.manifestSha256,deluxeRelease:active.deluxe.release,deluxeManifestSha256:active.deluxe.manifestSha256,
   sharedFiles:baseline.get('shared').files.size,deluxeFiles:baseline.get('deluxe').files.size},
  packedPins:{bytes:Buffer.byteLength(packed.source),sha256:hash(packed.source),proof:packed.proof,stats:packed.stats},
  files:fileReport,dependencies,deploymentValidation,uploads,uploadBytes:uploads.reduce((sum,item)=>sum+item.size,0),
  candidateFixture:{release:targetRelease,existingMediaRelease:original.pin.release,sharedRelease:releases.shared,
   inlineOnly:fileReport.filter(item=>!item.sameBytes).map(item=>item.name),unchangedMediaRequiresExactHashAndSize:true}};
 await mkdir(path.dirname(output),{recursive:true});const staging=await mkdtemp(output+'.building-');
 try{
  for(const name of ['habesha','deluxe','shared']){
   const item=baseline.get(name),outputFiles=name==='habesha'?files:item.files;
   for(const [filename,bytes]of outputFiles){const file=path.join(staging,name,filename);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,bytes);}
   await writeFile(path.join(staging,name+'-manifest.json'),name==='habesha'?raw:item.raw);
   if(name!=='shared')await writeFile(path.join(staging,name,'index.html'),name==='habesha'?html:item.html);
  }
  await writeFile(path.join(staging,'release-pins.plain.mjs'),'// Habesha presentation with exact active and retained pins. Generated offline.\nexport const releasePins = '+JSON.stringify(pins)+';\n');
  await writeFile(path.join(staging,'release-pins.mjs'),packed.source);
  await writeFile(path.join(staging,'kv-uploads.json'),json(uploads));
  await writeFile(path.join(staging,'package-report.json'),json(report));
  await rename(staging,output);return report;
 }catch(error){await rm(staging,{recursive:true,force:true});throw error;}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),option=name=>{const at=args.indexOf(name);assert(at>=0&&args[at+1],'MISSING_OPTION:'+name);return args[at+1];};
 const planFile=path.resolve(option('--changes')),plan=JSON.parse(await readFile(planFile,'utf8'));
 // File paths in the explicit frozen input plan are relative to that plan.
 const resolveFiles=items=>(items||[]).map(item=>({...item,file:path.resolve(path.dirname(planFile),item.file)}));
 const targetRelease=args.includes('--target')?option('--target'):HABESHA_R2_RELEASE;
 const baselinePins=args.includes('--pins')?(await import(pathToFileURL(path.resolve(option('--pins'))).href)).releasePins:currentPins;
 const report=await buildHabeshaR2({baselineDir:option('--baseline'),output:option('--out'),overrides:resolveFiles(plan.overrides),extraAssets:resolveFiles(plan.extraAssets),targetRelease,baselinePins});
 console.log(json({output:report.output,release:report.release,manifest:report.manifest,preserved:report.preserved,retainedReleases:report.retainedReleases,
  packedPins:{bytes:report.packedPins.bytes,sha256:report.packedPins.sha256},uploads:report.uploads.length,uploadBytes:report.uploadBytes,networkCalls:0,deployed:false}));
}
