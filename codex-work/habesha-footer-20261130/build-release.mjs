// Exact, local-only packaging; no network or wallet operations.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {releasePins as baselinePins} from '../habesha-conflict-20261130/release-pins.mjs';
import {validateReleasePin} from '../native72-20261119/changes/dedicated-resume/deployment/handler.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
export const RELEASE='zplay-native-machines-20261130-habesha-r5';
export async function buildRelease(){
 const previous=baselinePins.games.find(x=>x.gameId==='habesha_fortune_5_native');
 assert.equal(previous.manifestSha256,'519242ef3b9004ab74b4bd4de443d02786cb5f83791d98b96a770a850f6d4212');
 assert.equal(hash(previous.inlineManifest),previous.manifestSha256);
 const baselineSource=await readFile(new URL('../habesha-conflict-20261130/release-pins.mjs',import.meta.url),'utf8');
 assert.equal(hash(baselineSource),'23e54fae37c4556bafa29ab90f63cb28034eeba07ac636445d5cea95391d0c8e');
 const m=JSON.parse(previous.inlineManifest),oldAssets=structuredClone(m.assets),assetPins={},resources=[];
 m.release=RELEASE;m.htmlTemplate=m.htmlTemplate.replaceAll(previous.release,RELEASE);
 for(const [name,type]of [['style.css','text/css; charset=utf-8'],['habesha-renderer.mjs','application/javascript; charset=utf-8'],['habesha-portrait-footer-native.png','image/png']]){
  const bytes=await readFile(new URL(name,import.meta.url)),sha256=hash(bytes);
  if(name.endsWith('.png'))assert.equal(sha256,'80043eacfc5fd2d5d8b989b4473449ea1ef806ac30a4a56f60269a08ed5cfd3d');
  const pin={kvKey:'native72/'+RELEASE+'/'+sha256,size:bytes.length,sha256,type};assetPins[name]=pin;m.assets[name]=pin;
  resources.push({name,key:pin.kvKey,bytes:bytes.length,sha256,contentType:type});
 }
 const inlineManifest=JSON.stringify(m)+'\n',manifestSha256=hash(inlineManifest),next={...previous,release:RELEASE,manifestKey:'native72/manifests/'+manifestSha256,manifestSha256,manifestSize:Buffer.byteLength(inlineManifest),inlineManifest};
 const override='\n{\n const i=p.games.findIndex(x=>x.gameId===\'habesha_fortune_5_native\'),old=p.games[i];\n if(old?.manifestSha256!=='+JSON.stringify(previous.manifestSha256)+')throw Error(\'HABESHA_R4_PIN_CHANGED\');\n const manifest=JSON.parse(old.inlineManifest);manifest.release='+JSON.stringify(RELEASE)+';manifest.htmlTemplate=manifest.htmlTemplate.replaceAll(old.release,manifest.release);\n for(const [name,pin]of Object.entries('+JSON.stringify(assetPins)+'))manifest.assets[name]=pin;\n const inlineManifest=JSON.stringify(manifest)+\'\\n\';\n p.retained.games.push(old);p.games[i]={...old,release:manifest.release,manifestKey:'+JSON.stringify(next.manifestKey)+',manifestSha256:'+JSON.stringify(next.manifestSha256)+',manifestSize:'+next.manifestSize+',inlineManifest};\n}\nexport{p as releasePins};\n';
 assert.equal(baselineSource.split('export{p as releasePins};').length,2);
 const pinSource=baselineSource.replace('export{p as releasePins};',override),decoded=(await import('data:text/javascript;base64,'+Buffer.from(pinSource).toString('base64'))).releasePins;
 const expected=structuredClone(baselinePins);expected.retained.games.push(expected.games.find(x=>x.gameId===previous.gameId));expected.games=expected.games.map(x=>x.gameId===previous.gameId?next:x);assert.deepEqual(decoded,expected);
 for(const pin of [decoded.shared,...decoded.games,decoded.retained.shared,...decoded.retained.games])validateReleasePin(pin,{game:!!pin.gameId});
 for(const [name,pin]of Object.entries(oldAssets))if(!Object.hasOwn(assetPins,name))assert.deepEqual(m.assets[name],pin);
 assert.equal(Object.keys(oldAssets).length,249);assert.equal(Object.keys(m.assets).length,250);
 const totalBytes=66962400-37365+Buffer.byteLength(pinSource);assert.ok(totalBytes<=66967960,'EXISTING_WORKER_BUDGET');
 resources.push({name:'habesha-r5-manifest',key:next.manifestKey,bytes:next.manifestSize,sha256:next.manifestSha256,contentType:'application/json; charset=utf-8'});
 return {release:RELEASE,assetPins,manifestPin:{key:next.manifestKey,bytes:next.manifestSize,sha256:manifestSha256},inlineManifest,pinSource,pinModule:{name:'native72dedicatedr1/release-pins.mjs',bytes:Buffer.byteLength(pinSource),sha256:hash(pinSource),contentType:'application/javascript+module'},resources,totalBytes,preservedAssets:247,productionFinancialActions:0,deployed:false};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const out=process.argv[2];assert(out,'OUTPUT_REQUIRED');const r=await buildRelease();await mkdir(out,{recursive:true});
 await writeFile(out+'/release-pins.mjs',r.pinSource);await writeFile(out+'/habesha-r5-manifest.json',r.inlineManifest);
 const report={...r,pinSource:undefined,inlineManifest:undefined};await writeFile(out+'/release-plan.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}
