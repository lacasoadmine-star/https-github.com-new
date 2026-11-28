// Repackage verified, dedicated game closures at genuinely new public URLs.
// Existing keys may be reused only for byte-identical assets; changed imports
// receive new content-addressed keys. No network, account or wallet calls occur.
import {readFile,writeFile,mkdir,rm,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

export const releases=Object.freeze({
 shared:'zplay-native-shared-20261129-r1',
 habesha:'zplay-native-machines-20261129-habesha-r1',
 deluxe:'zplay-native-machines-20261129-mh5deluxe-r1'
});
const gameIds={habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
const digest=value=>createHash('sha256').update(value).digest('hex');
const safeName=name=>{
 if(!name||path.posix.isAbsolute(name)||name.includes('\\')||name.split('/').some(part=>!part||part==='.'||part==='..'))throw Error('INVALID_ASSET_NAME:'+name);
 return name;
};
const textFile=name=>/\.(?:mjs|js|css|json|html|txt|svg)$/i.test(name);
const rewrite=(text,mapping)=>{for(const [before,after]of mapping)text=text.replaceAll(before,after);return text;};

function validateRetainedPins(pins){
 if(!pins?.shared||pins.games?.length!==2)throw Error('RETAINED_PINS_INCOMPLETE');
 for(const pin of [pins.shared,...pins.games]){
  if(typeof pin.inlineManifest!=='string'||Buffer.byteLength(pin.inlineManifest)!==pin.manifestSize||digest(pin.inlineManifest)!==pin.manifestSha256)throw Error('RETAINED_MANIFEST_MISMATCH:'+pin.release);
  const manifest=JSON.parse(pin.inlineManifest);
  if(manifest.release!==pin.release||manifest.gameId!==pin.gameId)throw Error('RETAINED_IDENTITY_MISMATCH:'+pin.release);
 }
 if(!Object.values(gameIds).every(id=>pins.games.some(pin=>pin.gameId===id)))throw Error('RETAINED_GAME_IDS_MISMATCH');
}

export async function buildFreshReleases({input,output,retainedPins}){
 input=path.resolve(input);output=path.resolve(output);
 if(input===output||input.startsWith(output+path.sep)||output.startsWith(input+path.sep))throw Error('INPUT_OUTPUT_OVERLAP');
 const names=['habesha','deluxe','shared'],manifests=new Map(),mapping=[];
 for(const name of names){
  const raw=await readFile(path.join(input,name+'-manifest.json'));
  const manifest=JSON.parse(raw);
  if(!manifest.release||!manifest.assets||typeof manifest.assets!=='object')throw Error('INVALID_INPUT_MANIFEST:'+name);
  if(name==='shared'?manifest.gameId!==undefined:manifest.gameId!==gameIds[name])throw Error('GAME_IDENTITY_MISMATCH:'+name);
  if(manifest.release===releases[name])throw Error('INPUT_ALREADY_USES_NEW_RELEASE:'+name);
  manifests.set(name,{manifest,sha256:digest(raw)});mapping.push([manifest.release,releases[name]]);
 }
 if(new Set(mapping.map(([value])=>value)).size!==names.length)throw Error('INPUT_RELEASE_COLLISION');
 if(retainedPins)validateRetainedPins(retainedPins);
 const scratch=output+'.building';await rm(scratch,{recursive:true,force:true});await mkdir(scratch,{recursive:true});
 const report={schema:1,productionTransactions:0,networkCalls:0,packages:[],uploads:[],files:[]};
 const uploads=new Map(),activePins=new Map(),presencePath=retainedPins?.presencePath||'/player-v236/presence.63ed199a80b6c700.mjs';
 try{
  for(const name of names){
   const {manifest:previous,sha256:inputManifestSha256}=manifests.get(name),release=releases[name],directory=path.join(scratch,name),assets={};
   await mkdir(directory,{recursive:true});let rewrittenAssets=0,assetBytes=0;
   for(const [filename,meta]of Object.entries(previous.assets).sort(([a],[b])=>a.localeCompare(b,'en'))){
    safeName(filename);
    if(!meta.sha256||!meta.kvKey||!Number.isSafeInteger(meta.size)||meta.size<0)throw Error('UNPINNED_INPUT_ASSET:'+name+':'+filename);
    const original=await readFile(path.join(input,name,filename));
    if(original.length!==meta.size||digest(original)!==meta.sha256)throw Error('INPUT_ASSET_MISMATCH:'+name+':'+filename);
    const bytes=textFile(filename)?Buffer.from(rewrite(original.toString('utf8'),mapping)):original;
    const sha256=digest(bytes),changed=sha256!==meta.sha256;
    if(changed)rewrittenAssets++;
    assets[filename]={...meta,...(changed?{kvKey:'native72/'+release+'/'+sha256,size:bytes.length,sha256}:{} )};
    const destination=path.join(directory,filename);await mkdir(path.dirname(destination),{recursive:true});await writeFile(destination,bytes);assetBytes+=bytes.length;
    if(changed)uploads.set(assets[filename].kvKey,{key:assets[filename].kvKey,size:bytes.length,sha256,type:meta.type,file:path.join(output,name,filename)});
    report.files.push({package:name,name:filename,size:bytes.length,sha256,inputSha256:meta.sha256,rewritten:changed,kvKey:assets[filename].kvKey});
   }
   const manifest={...previous,release,assets};
   if(previous.htmlTemplate){
    manifest.htmlTemplate=rewrite(previous.htmlTemplate,mapping);
    const served=manifest.htmlTemplate.replace('{{GAME}}',manifest.gameId).replace('{{PRESENTATION_GAME}}',manifest.gameId).replace('</body>','<script type="module" src="'+presencePath+'"></script></body>');
    await writeFile(path.join(directory,'index.html'),served);
   }
   const manifestBytes=Buffer.from(JSON.stringify(manifest)+'\n'),manifestSha256=digest(manifestBytes),manifestKey='native72/manifests/'+manifestSha256;
   await writeFile(path.join(scratch,name+'-manifest.json'),manifestBytes);
   activePins.set(name,{release,...(manifest.gameId?{gameId:manifest.gameId}:{}),manifestKey,manifestSha256,manifestSize:manifestBytes.length,inlineManifest:manifestBytes.toString('utf8')});
   uploads.set(manifestKey,{key:manifestKey,size:manifestBytes.length,sha256:manifestSha256,type:'application/json; charset=utf-8',file:path.join(output,name+'-manifest.json')});
   report.packages.push({name,release,...(manifest.gameId?{gameId:manifest.gameId}:{}),inputRelease:previous.release,inputManifestSha256,manifestKey,manifestSha256,manifestBytes:manifestBytes.length,manifestFile:path.join(output,name+'-manifest.json'),assets:Object.keys(assets).length,assetBytes,rewrittenAssets});
  }
  // Include newly built inputs too: unchanged bytes can be new reviewed code,
  // so publication must not assume that every retained key is already in KV.
  const inputUploads=JSON.parse(await readFile(path.join(input,'kv-uploads.json'),'utf8'));
  const byKey=new Map(report.files.map(file=>[file.kvKey,file]));
  for(const item of inputUploads){const file=byKey.get(item.key);if(file&&!uploads.has(item.key))uploads.set(item.key,{...item,file:path.join(output,file.package,file.name)});}
  report.uploads=[...uploads.values()].sort((a,b)=>a.key.localeCompare(b.key,'en'));
  const releasePins={presencePath,shared:activePins.get('shared'),games:[activePins.get('habesha'),activePins.get('deluxe')],...(retainedPins?{retained:{shared:retainedPins.shared,games:retainedPins.games}}:{})};
  await writeFile(path.join(scratch,'release-pins.mjs'),'// Fresh game URLs plus exact retained asset-route pins. Generated offline.\nexport const releasePins = '+JSON.stringify(releasePins)+';\n');
  await writeFile(path.join(scratch,'package-report.json'),JSON.stringify(report,null,2)+'\n');
  await writeFile(path.join(scratch,'kv-uploads.json'),JSON.stringify(report.uploads,null,2)+'\n');
  await rm(output,{recursive:true,force:true});await rename(scratch,output);return report;
 }catch(error){await rm(scratch,{recursive:true,force:true});throw error;}
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),option=name=>{const index=args.indexOf(name);if(index<0||!args[index+1])throw Error('MISSING_OPTION:'+name);return args[index+1];};
 let retainedPins;
 if(args.includes('--retained-pins')){
  ({releasePins:retainedPins}=await import(pathToFileURL(path.resolve(option('--retained-pins'))).href));
 }
 const report=await buildFreshReleases({input:option('--input'),output:option('--out'),retainedPins});
 console.log(JSON.stringify({packages:report.packages,uploads:report.uploads.length,newBytes:report.uploads.reduce((sum,item)=>sum+item.size,0),verifiedFiles:report.files.length},null,2));
}
