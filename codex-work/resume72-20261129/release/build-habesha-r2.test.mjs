import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm,stat} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {buildHabeshaR2,HABESHA_R2_RELEASE,HABESHA_R3_RELEASE} from './build-habesha-r2.mjs';
import {assertReleasePinsEquivalent} from './pack-release-pins.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const releases={habesha:'zplay-native-machines-20261129-habesha-r1',deluxe:'zplay-native-machines-20261129-mh5deluxe-r1',shared:'zplay-native-shared-20261129-r1'};
const ids={habesha:'habesha_fortune_5_native',deluxe:'multi_hot_5_deluxe_native'};
const presencePath='/player-v236/presence.63ed199a80b6c700.mjs';
const type=name=>name.endsWith('.png')?'image/png':name.endsWith('.css')?'text/css; charset=utf-8':'application/javascript; charset=utf-8';
function pin(manifest){const inlineManifest=JSON.stringify(manifest)+'\n',manifestSha256=sha(inlineManifest);return{release:manifest.release,...(manifest.gameId?{gameId:manifest.gameId}:{}),manifestKey:'native72/manifests/'+manifestSha256,manifestSha256,manifestSize:Buffer.byteLength(inlineManifest),inlineManifest};}
async function fixture(t){
 const dir=await mkdtemp(path.join(os.tmpdir(),'habesha-r2-package-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const baselineDir=path.join(dir,'baseline'),output=path.join(dir,'out'),sources=path.join(dir,'source');await mkdir(sources,{recursive:true});
 const files={
  habesha:{'controller.mjs':"import './habesha-renderer.mjs';\n",'habesha-renderer.mjs':"import './habesha-layout.mjs';import {helper} from '/"+releases.shared+"/controller-core.mjs';\n",
   'habesha-layout.mjs':'export const width=420;\n','registry.mjs':"export const RELEASE='"+releases.habesha+"';\n",'habesha-model.mjs':"export const mathVersion='unchanged';\n",
   'style.css':".game{background:url('./art.png')}\n",'art.png':Buffer.from([137,80,78,71,13,10])},
  deluxe:{'controller.mjs':"import {helper} from '/"+releases.shared+"/controller-core.mjs';export const deluxe=true;\n"},
  shared:{'controller-core.mjs':'export const helper=1;\n'}
 },pins={};
 for(const name of ['habesha','deluxe','shared']){
  const assets={};await mkdir(path.join(baselineDir,name),{recursive:true});
  for(const [filename,value]of Object.entries(files[name])){const bytes=Buffer.from(value),sha256=sha(bytes);assets[filename]={kvKey:'native72/'+releases[name]+'/'+sha256,size:bytes.length,sha256,type:type(filename)};await writeFile(path.join(baselineDir,name,filename),bytes);}
  const manifest={release:releases[name],...(ids[name]?{gameId:ids[name],htmlTemplate:'<!doctype html><body data-game="{{GAME}}" data-machine="{{PRESENTATION_GAME}}"><script type="module" src="/'+releases[name]+'/controller.mjs"></script></body>'}:{}),assets};
  pins[name]=pin(manifest);await writeFile(path.join(baselineDir,name+'-manifest.json'),pins[name].inlineManifest);
  if(ids[name])await writeFile(path.join(baselineDir,name,'index.html'),manifest.htmlTemplate.replace('{{GAME}}',ids[name]).replace('{{PRESENTATION_GAME}}',ids[name]).replace('</body>','<script type="module" src="'+presencePath+'"></script></body>'));
 }
 const historical=(name,release)=>pin({...JSON.parse(pins[name].inlineManifest),release});
 const baselinePins={presencePath,shared:pins.shared,games:[pins.habesha,pins.deluxe],retained:{shared:historical('shared','zplay-native-shared-20261119-r1'),games:[historical('habesha','zplay-native-machines-20261119-habesha-r8'),historical('deluxe','zplay-native-machines-20261119-mh5deluxe-r2')]}};
 async function change(name,content,extra={}){const bytes=Buffer.from(content),file=path.join(sources,name);await mkdir(path.dirname(file),{recursive:true});await writeFile(file,bytes);return{name,file,size:bytes.length,sha256:sha(bytes),...extra};}
 return {dir,baselineDir,output,sources,files,pins,baselinePins,change};
}

test('Habesha R2 preserves shared/Deluxe bytes and every prior immutable route, and losslessly packs pins',async t=>{
 const f=await fixture(t),override=await f.change('habesha-renderer.mjs',"import './habesha-layout.mjs';import './habesha-win-summary.mjs';import {helper} from '/zplay-native-shared-20261119-r1/controller-core.mjs';\n");
 const module=await f.change('habesha-win-summary.mjs',"export const art=new URL('./habesha-win.png',import.meta.url);\n",{provenance:{kind:'authored',purpose:'test receipt display'}});
 const sprite=await f.change('habesha-win.png',Buffer.from([137,80,78,71,0,1,2]),{provenance:{sourceUrl:'https://official.invalid/Habesha/Win.png'}});
 const report=await buildHabeshaR2({...f,overrides:[override],extraAssets:[module,sprite]});
 assert.equal(report.release,HABESHA_R2_RELEASE);assert.equal(report.networkCalls,0);assert.equal(report.deployed,false);
 for(const name of ['shared','deluxe']){
  assert.deepEqual(await readFile(path.join(f.output,name+'-manifest.json')),await readFile(path.join(f.baselineDir,name+'-manifest.json')));
  for(const filename of Object.keys(f.files[name]))assert.deepEqual(await readFile(path.join(f.output,name,filename)),await readFile(path.join(f.baselineDir,name,filename)));
 }
 assert.deepEqual(await readFile(path.join(f.output,'deluxe','index.html')),await readFile(path.join(f.baselineDir,'deluxe','index.html')));
 const manifest=JSON.parse(await readFile(path.join(f.output,'habesha-manifest.json'),'utf8')),before=JSON.parse(f.pins.habesha.inlineManifest);
 for(const name of ['art.png','habesha-model.mjs','habesha-layout.mjs'])assert.deepEqual(manifest.assets[name],before.assets[name]);
 assert.equal(manifest.assets['habesha-win.png'].source,sprite.provenance.sourceUrl);
 assert.match(await readFile(path.join(f.output,'habesha','registry.mjs'),'utf8'),new RegExp(HABESHA_R2_RELEASE));
 assert.match(await readFile(path.join(f.output,'habesha','habesha-renderer.mjs'),'utf8'),new RegExp(releases.shared));
 assert.match(await readFile(path.join(f.output,'habesha','index.html'),'utf8'),new RegExp('/'+HABESHA_R2_RELEASE+'/controller.mjs'));
 const packed=(await import(pathToFileURL(path.join(f.output,'release-pins.mjs')).href)).releasePins;
 const plain=(await import(pathToFileURL(path.join(f.output,'release-pins.plain.mjs')).href)).releasePins;
 assertReleasePinsEquivalent(plain,packed);assert.deepEqual(packed.shared,f.pins.shared);assert.deepEqual(packed.games[1],f.pins.deluxe);
 assert.deepEqual(packed.retained.shared,f.baselinePins.retained.shared);assert.deepEqual(packed.retained.games.slice(0,2),f.baselinePins.retained.games);
 assert.deepEqual(packed.retained.games.at(-1),f.pins.habesha);
 assert.deepEqual(report.deploymentValidation.map(value=>value.release),[
  packed.shared.release,...packed.games.map(value=>value.release),packed.retained.shared.release,...packed.retained.games.map(value=>value.release),
 ]);
 const uploads=JSON.parse(await readFile(path.join(f.output,'kv-uploads.json'),'utf8'));
 assert(!uploads.some(item=>[f.pins.shared.manifestKey,f.pins.deluxe.manifestKey,before.assets['art.png'].kvKey].includes(item.key)));
 for(const item of uploads){const bytes=await readFile(item.file);assert.equal(bytes.length,item.size);assert.equal(sha(bytes),item.sha256);}
 assert.equal(report.packedPins.sha256,sha(await readFile(path.join(f.output,'release-pins.mjs'))));
 assert.equal(report.candidateFixture.unchangedMediaRequiresExactHashAndSize,true);
});

test('stale source pins fail before any candidate directory is created',async t=>{
 const f=await fixture(t),override=await f.change('style.css','.changed{color:gold}\n');await writeFile(override.file,'.changed{color:red}\n');
 await assert.rejects(buildHabeshaR2({...f,overrides:[override]}),/SOURCE_CHANGED_SINCE_FREEZE/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
});

test('a protected model cannot be changed through either override or extra-asset inputs',async t=>{
 const f=await fixture(t),change=await f.change('habesha-model.mjs','export const mathVersion="wrong";\n',{provenance:{kind:'test'}});
 await assert.rejects(buildHabeshaR2({...f,overrides:[change]}),/PROTECTED_OR_MISSING_OVERRIDE/);
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[change]}),/EXTRA_ASSET_ALREADY_EXISTS/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
});

test('new assets require provenance and exact input hashes; a missing local module fails closed',async t=>{
 const f=await fixture(t),module=await f.change('habesha-win-summary.mjs',"import './missing.mjs';\n");
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[module]}),/NEW_ASSET_PROVENANCE_REQUIRED/);
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[{...module,sha256:undefined,provenance:{kind:'test'}}]}),/CHANGE_REQUIRES_EXACT_SOURCE_PIN/);
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[{...module,provenance:{kind:'test'}}]}),/MISSING_LOCAL_REFERENCE/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
});

test('corrupted baseline media prevents packaging even when source overrides are valid',async t=>{
 const f=await fixture(t),override=await f.change('style.css','.changed{color:gold}\n');await writeFile(path.join(f.baselineDir,'habesha','art.png'),'wrong');
 await assert.rejects(buildHabeshaR2({...f,overrides:[override]}),/BASELINE_ASSET_BYTES/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
});

test('existing output and the baseline directory cannot be overwritten',async t=>{
 const f=await fixture(t),override=await f.change('style.css','.changed{color:gold}\n');
 await assert.rejects(buildHabeshaR2({...f,output:f.baselineDir,overrides:[override]}),/BASELINE_OUTPUT_OVERLAP/);
 await mkdir(f.output);await writeFile(path.join(f.output,'sentinel'),'preserve');
 await assert.rejects(buildHabeshaR2({...f,overrides:[override]}),/OUTPUT_ALREADY_EXISTS/);
 assert.equal(await readFile(path.join(f.output,'sentinel'),'utf8'),'preserve');
});

test('input plans reject duplicate names, traversal and foreign game/source imports',async t=>{
 const f=await fixture(t),override=await f.change('style.css','.changed{color:gold}\n');
 await assert.rejects(buildHabeshaR2({...f,overrides:[override,override]}),/DUPLICATE_CHANGE/);
 await assert.rejects(buildHabeshaR2({...f,overrides:[{...override,name:'../style.css'}]}),/UNSAFE_ASSET_NAME/);
 const foreign=await f.change('habesha-win-summary.mjs',"import '/zplay-native-machines-20261129-mh5deluxe-r1/controller.mjs';\n",{provenance:{kind:'test'}});
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[foreign]}),/FOREIGN_RELEASE_REFERENCE/);
});

test('nested logical sprite names fail the handler boundary while flat names may retain nested physical sources',async t=>{
 const f=await fixture(t),sprite=await f.change('assets/current-win/footer-win.png',Buffer.from([137,80,78,71,0,1,2]),
  {provenance:{sourceUrl:'https://official.invalid/Habesha/Win.png'}});
 await assert.rejects(buildHabeshaR2({...f,extraAssets:[sprite]}),/UNSAFE_ASSET_NAME/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
 const flat={...sprite,name:'habesha-win-footer-win.png'},report=await buildHabeshaR2({...f,extraAssets:[flat]});
 const manifest=JSON.parse(await readFile(path.join(f.output,'habesha-manifest.json'),'utf8'));
 assert.equal(manifest.assets[flat.name].sha256,sprite.sha256);assert.equal(manifest.assets[sprite.name],undefined);
 assert.deepEqual(await readFile(path.join(f.output,'habesha',flat.name)),await readFile(sprite.file));
 assert.equal(report.deploymentValidation.length,7);
});


test('R3 requires the verified deployed R2 predecessor and refuses invented target releases',async t=>{
 const f=await fixture(t),change=await f.change('style.css','.popup{color:gold}\n');
 await assert.rejects(buildHabeshaR2({...f,overrides:[change],targetRelease:'zplay-native-machines-20261129-habesha-r99'}),/UNSUPPORTED_TARGET_RELEASE/);
 await assert.rejects(buildHabeshaR2({...f,overrides:[change],targetRelease:HABESHA_R3_RELEASE}),/BASELINE_GAME:habesha/);
 const unverified=structuredClone(f.baselinePins);
 unverified.games[0]=pin({...JSON.parse(f.pins.habesha.inlineManifest),release:HABESHA_R2_RELEASE});
 await assert.rejects(buildHabeshaR2({...f,baselinePins:unverified,overrides:[change],targetRelease:HABESHA_R3_RELEASE}),/UNVERIFIED_R2_BASELINE/);
 await assert.rejects(stat(f.output),{code:'ENOENT'});
});
