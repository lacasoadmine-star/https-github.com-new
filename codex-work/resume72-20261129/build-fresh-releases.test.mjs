import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {buildFreshReleases,releases} from './build-fresh-releases.mjs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(t){
 const root=await mkdtemp(path.join(tmpdir(),'zplay-fresh-release-')),input=path.join(root,'input'),output=path.join(root,'output');
 t.after(()=>rm(root,{recursive:true,force:true}));
 const original={},pins={presencePath:'/existing-presence.mjs',games:[]},uploads=[];
 for(const [name,gameId]of [['habesha','habesha_fortune_5_native'],['deluxe','multi_hot_5_deluxe_native'],['shared',null]]){
  const release='old-'+name,directory=path.join(input,name);await mkdir(directory,{recursive:true});
  const files=name==='shared'?{'controller-core.mjs':Buffer.from('export const source="new reviewed source";\n')}:{'controller.mjs':Buffer.from('import "/old-shared/controller-core.mjs"; fetch("/'+release+'/image.png");\n'),'image.png':Buffer.from([0,255,12,0,1])};
  const assets={};for(const [filename,bytes]of Object.entries(files)){
   const sha256=digest(bytes),meta={kvKey:'native72/'+release+'/'+sha256,size:bytes.length,sha256,type:filename.endsWith('.png')?'image/png':'application/javascript; charset=utf-8'};
   assets[filename]=meta;await writeFile(path.join(directory,filename),bytes);
   if(name==='shared')uploads.push({key:meta.kvKey,sha256,size:bytes.length,type:meta.type,file:path.join(directory,filename)});
  }
  const manifest={release,...(gameId?{gameId,htmlTemplate:'<html><head><script type="module" src="/'+release+'/controller.mjs"></script></head><body data-game="{{PRESENTATION_GAME}}" data-machine="{{GAME}}"></body></html>'}:{}),assets};
  const raw=JSON.stringify(manifest)+'\n',sha256=digest(raw);original[name]={raw,files,manifest};await writeFile(path.join(input,name+'-manifest.json'),raw);
  const pin={release,...(gameId?{gameId}:{}),manifestKey:'native72/manifests/'+sha256,manifestSha256:sha256,manifestSize:Buffer.byteLength(raw),inlineManifest:raw};
  if(name==='shared')pins.shared=pin;else pins.games.push(pin);
 }
 await writeFile(path.join(input,'kv-uploads.json'),JSON.stringify(uploads));return {input,output,original,pins};
}

test('new URLs pin the complete closure while retaining exact old manifests and media',async t=>{
 const f=await fixture(t),report=await buildFreshReleases({input:f.input,output:f.output,retainedPins:f.pins});
 const {releasePins}=await import(pathToFileURL(path.join(f.output,'release-pins.mjs')).href);
 assert.deepEqual(releasePins.retained,{shared:f.pins.shared,games:f.pins.games});assert.equal(releasePins.presencePath,f.pins.presencePath);
 for(const name of ['habesha','deluxe','shared']){
  assert.equal(await readFile(path.join(f.input,name+'-manifest.json'),'utf8'),f.original[name].raw,'inputs must not be changed');
  const manifest=JSON.parse(await readFile(path.join(f.output,name+'-manifest.json'),'utf8'));assert.equal(manifest.release,releases[name]);
  for(const [filename,meta]of Object.entries(manifest.assets)){
   const bytes=await readFile(path.join(f.output,name,filename));assert.equal(digest(bytes),meta.sha256);assert.equal(bytes.length,meta.size);
   if(filename.endsWith('.png')){assert.deepEqual(bytes,f.original[name].files[filename]);assert.equal(meta.kvKey,f.original[name].manifest.assets[filename].kvKey);}
   else {assert.doesNotMatch(bytes.toString(),/old-(?:shared|habesha|deluxe)/);}
  }
  const pin=name==='shared'?releasePins.shared:releasePins.games.find(pin=>pin.gameId===manifest.gameId);
  assert.equal(digest(pin.inlineManifest),pin.manifestSha256);assert.deepEqual(JSON.parse(pin.inlineManifest),manifest);
 }
 assert.equal(report.files.length,5);assert.equal(report.productionTransactions,0);assert.equal(report.networkCalls,0);
 assert.ok(report.uploads.some(item=>item.key===f.original.shared.manifest.assets['controller-core.mjs'].kvKey),'new input code without rewritten URLs must stay in upload plan');
 assert.ok(!report.uploads.some(item=>item.type==='image/png'),'unchanged existing media do not need upload');
});

test('corrupt input bytes fail without removing a previously built output',async t=>{
 const f=await fixture(t);await mkdir(f.output);await writeFile(path.join(f.output,'existing'),'preserve');
 await writeFile(path.join(f.input,'deluxe','image.png'),'corrupt');
 await assert.rejects(buildFreshReleases({input:f.input,output:f.output,retainedPins:f.pins}),/INPUT_ASSET_MISMATCH/);
 assert.equal(await readFile(path.join(f.output,'existing'),'utf8'),'preserve');
});

test('wrong game identity or altered retained manifest prevents packaging',async t=>{
 const f=await fixture(t),bad=structuredClone(f.pins);bad.shared.inlineManifest+=' ';
 await assert.rejects(buildFreshReleases({input:f.input,output:f.output,retainedPins:bad}),/RETAINED_MANIFEST_MISMATCH/);
 const manifest={...f.original.deluxe.manifest,gameId:'habesha_fortune_5_native'};await writeFile(path.join(f.input,'deluxe-manifest.json'),JSON.stringify(manifest));
 await assert.rejects(buildFreshReleases({input:f.input,output:f.output,retainedPins:f.pins}),/GAME_IDENTITY_MISMATCH/);
});
