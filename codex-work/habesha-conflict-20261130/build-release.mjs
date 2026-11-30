// Pure local packaging of a Habesha-only controller repair. No network or wallet.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {releasePins as baselinePins} from '../resume72-20261129/release/habesha-r3-release-pins.mjs';
import {validateReleasePin} from '../native72-20261119/changes/dedicated-resume/deployment/handler.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export const RELEASE="zplay-native-machines-20261130-habesha-r4";
export const OWNED=["controller.mjs","controller-core.mjs","wallet.mjs","lifecycle.mjs","round-conflict.mjs"];
const baselineSha='bf88c9158b2fcb7cde04dafb4e095cd60bc256713e300da4951a664ce0ba640c';
export async function buildRelease(){
 const previous=baselinePins.games.find(p=>p.gameId==='habesha_fortune_5_native');
 assert.equal(previous.release,'zplay-native-machines-20261129-habesha-r3');
 assert.equal(previous.manifestSha256,baselineSha);assert.equal(hash(previous.inlineManifest),baselineSha);
 const manifest=JSON.parse(previous.inlineManifest),assetPins={},resources=[];
 manifest.release=RELEASE;manifest.htmlTemplate=manifest.htmlTemplate.replaceAll(previous.release,RELEASE);
 for(const name of OWNED){
  const source=await readFile(new URL(name,import.meta.url),'utf8'),bytes=Buffer.from(source),sha256=hash(bytes);
  assetPins[name]={kvKey:'native72/'+RELEASE+'/'+sha256,size:bytes.length,sha256,type:'application/javascript; charset=utf-8'};
  manifest.assets[name]=assetPins[name];
  resources.push({name,key:assetPins[name].kvKey,bytes:bytes.length,sha256,source});
 }
 const inlineManifest=JSON.stringify(manifest)+'\n',manifestSha256=hash(inlineManifest);
 const next={...previous,release:RELEASE,manifestKey:'native72/manifests/'+manifestSha256,manifestSha256,manifestSize:Buffer.byteLength(inlineManifest),inlineManifest};
 const pins=structuredClone(baselinePins);pins.retained.games.push(pins.games.find(p=>p.gameId===previous.gameId));pins.games=pins.games.map(p=>p.gameId===previous.gameId?next:p);
 const baselineSource=await readFile(new URL('../resume72-20261129/release/habesha-r3-release-pins.mjs',import.meta.url),'utf8');
 assert.equal(hash(baselineSource),'fdfd4d943b275876ad917185582058b9686f7c218fa844912031f0539a24dfce');
 const override='\n{\n const i=p.games.findIndex(x=>x.gameId===\'habesha_fortune_5_native\'),old=p.games[i];\n if(old?.manifestSha256!=='+JSON.stringify(baselineSha)+')throw Error(\'HABESHA_R3_PIN_CHANGED\');\n const manifest=JSON.parse(old.inlineManifest);manifest.release='+JSON.stringify(RELEASE)+';manifest.htmlTemplate=manifest.htmlTemplate.replaceAll(old.release,manifest.release);\n for(const [name,pin]of Object.entries('+JSON.stringify(assetPins)+'))manifest.assets[name]=pin;\n const inlineManifest=JSON.stringify(manifest)+\'\\n\';\n p.retained.games.push(old);p.games[i]={...old,release:manifest.release,manifestKey:'+JSON.stringify(next.manifestKey)+',manifestSha256:'+JSON.stringify(manifestSha256)+',manifestSize:'+next.manifestSize+',inlineManifest};\n}\nexport{p as releasePins};\n';
 assert.equal(baselineSource.split('export{p as releasePins};').length,2);
 const pinSource=baselineSource.replace('export{p as releasePins};',override);
 const decoded=(await import('data:text/javascript;base64,'+Buffer.from(pinSource).toString('base64'))).releasePins;
 assert.deepEqual(decoded,pins);
 for(const pin of [pins.shared,...pins.games,pins.retained.shared,...pins.retained.games])validateReleasePin(pin,{game:!!pin.gameId});
 assert.deepEqual(pins.shared,baselinePins.shared);
 assert.deepEqual(pins.games.find(p=>p.gameId==='multi_hot_5_deluxe_native'),baselinePins.games.find(p=>p.gameId==='multi_hot_5_deluxe_native'));
 const originalAssets=JSON.parse(previous.inlineManifest).assets;
 for(const [name,pin]of Object.entries(originalAssets))if(!OWNED.includes(name))assert.deepEqual(manifest.assets[name],pin);
 resources.push({name:'habesha-r4-manifest',key:next.manifestKey,bytes:next.manifestSize,sha256:manifestSha256,source:inlineManifest});
 return {release:RELEASE,pins,pinSource,resources,assetPins,manifestPin:{release:RELEASE,key:next.manifestKey,bytes:next.manifestSize,sha256:manifestSha256},pinModule:{name:'native72dedicatedr1/release-pins.mjs',bytes:Buffer.byteLength(pinSource),sha256:hash(pinSource),contentType:'application/javascript+module'},preservedAssets:Object.keys(originalAssets).length-1,productionTransactions:0,deployed:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const out=process.argv[2];assert(out,'OUTPUT_DIRECTORY_REQUIRED');const release=await buildRelease();await mkdir(out,{recursive:true});
 await writeFile(out+'/release-pins.mjs',release.pinSource);
 await writeFile(out+'/habesha-r4-manifest.json',release.resources.at(-1).source);
 await writeFile(out+'/release-plan.json',JSON.stringify({...release,pins:undefined,pinSource:undefined,resources:release.resources.map(({source,...pin})=>pin)},null,2)+'\n');
 console.log(JSON.stringify({release:release.release,pinModule:release.pinModule,manifest:release.manifestPin,resources:release.resources.length,preservedAssets:release.preservedAssets,productionTransactions:0,deployed:false}));
}
