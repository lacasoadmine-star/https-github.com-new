import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {applyM40AddonSafely,installM40AddonModules,prepareOuterWrapper,attachM40FromPublicLoader} from '../prepare-outer-wrapper.mjs';
import {attachM40AddonSafely,transformM40ExistingHost} from '../runtime-transform.mjs';
import {sha} from '../model.mjs';

function outerFixture(){
  const source='globalThis.legacyBoot={healthy:true,financialWrites:0};';
  const runtime={path:'native-slot-runtime.mjs',source,bytes:Buffer.byteLength(source),sha256:sha(source)};
  const old={path:'native72-batch01/retained-native.mjs',source:'retained original module',bytes:24,sha256:'old-pin'};
  const files=[runtime,old],transformSource='export function transformM40ExistingHost(){}';
  const artifact={schema:'superwin/m40-public-host/v1',gameId:'ssg72_multi_hot_40_v1',
    includesPrivateRuntime:false,includesPrivateInputs:false,productionEnabledByArtifact:false,
    transformSource,transformSha256:sha(transformSource),expectedRuntime:{bytes:runtime.bytes,sha256:runtime.sha256},
    files:['reference','model','binding'].map(name=>{const source='// public M40 '+name;return{path:'native72-batch01/m40-rebuild-'+name+'.mjs',source,bytes:Buffer.byteLength(source),sha256:sha(source)};})};
  return {files,runtime,old,artifact,loadTransform:async()=>({transformM40ExistingHost:({runtimeSource})=>({runtimeSource:runtimeSource+'\n// M40 attached'})})};
}
test('addon network, immutable pin, module pin and transform failures retain exact old bytes and healthy legacy boot',async()=>{
  for(const failure of ['network','whole-artifact-pin','module-pin','transform-load','transform-execution','partial-append']){
    const f=outerFixture(),before=structuredClone(f.files),references=[...f.files];let notices=0;
    if(failure==='module-pin')f.artifact.files[2].sha256='0'.repeat(64);
    if(failure==='partial-append'){let count=0;Object.defineProperty(f.files,'push',{value:file=>{Array.prototype.push.call(f.files,file);if(++count===2)throw Error('INJECTED_APPEND_FAILURE');return f.files.length;}});}
    const fetchArtifact=async()=>{if(failure==='network')throw Error('FETCH_TIMEOUT');if(failure==='whole-artifact-pin')throw Error('M20_TRANSPORT_HASH_MISMATCH');return Buffer.from(JSON.stringify(f.artifact));};
    const loadTransform=async source=>{if(failure==='transform-load')throw Error('IMPORT_FAILED');if(failure==='transform-execution')return{transformM40ExistingHost(){throw Error('SOURCE_ANCHOR_MISMATCH');}};return f.loadTransform(source);};
    const result=await applyM40AddonSafely({files:f.files,fetchArtifact,loadTransform,enabled:true,gambleEnabled:true,onUnavailable:()=>{notices++;}});
    assert.equal(result.attached,false);assert.equal(result.m40Enabled,false);assert.equal(notices,1);assert.deepEqual(f.files,before);
    assert.equal(f.files[0],references[0]);assert.equal(f.files[1],references[1]);assert.ok(!f.files.some(file=>file.path.includes('m40-rebuild-')));
    const context={};vm.runInNewContext(f.runtime.source,context);assert.equal(context.legacyBoot.healthy,true);assert.equal(context.legacyBoot.financialWrites,0);
  }
});
test('successful outer addon adds only its three files and never executes boot or changes another module',async()=>{
  const f=outerFixture(),oldSource=f.old.source;
  const result=await applyM40AddonSafely({files:f.files,fetchArtifact:async()=>Buffer.from(JSON.stringify(f.artifact)),loadTransform:f.loadTransform,enabled:false,gambleEnabled:false});
  assert.equal(result.attached,true);assert.equal(result.m40Enabled,false);assert.equal(f.files.length,5);assert.equal(f.files[1],f.old);assert.equal(f.old.source,oldSource);
  assert.equal(f.runtime.sha256,sha(f.runtime.source));assert.equal(f.runtime.bytes,Buffer.byteLength(f.runtime.source));
});
test('addon file-write failure restores prior M40 bytes, removes only new M40 files and keeps old runtime exact',async()=>{
  const directory=await fs.mkdtemp(path.join(tmpdir(),'m40-install-failure-'));
  try{
    const f=outerFixture(),baseUrl=pathToFileURL(path.join(directory,'bootstrap.mjs')).href;
    await fs.mkdir(path.join(directory,'native72-batch01'));
    await fs.writeFile(path.join(directory,'native-slot-runtime.mjs'),f.runtime.source);
    const prior=path.join(directory,'native72-batch01/m40-rebuild-reference.mjs');await fs.writeFile(prior,'prior unused addon bytes');
    const before=structuredClone(f.files);let writes=0;
    const fixtureIo={...fs,writeFile:async(...args)=>{if(++writes===2)throw Error('INJECTED_ADDON_DISK_FAILURE');return fs.writeFile(...args);}};
    const result=await applyM40AddonSafely({files:f.files,fetchArtifact:async()=>Buffer.from(JSON.stringify(f.artifact)),loadTransform:f.loadTransform,
      installFiles:files=>installM40AddonModules({files,baseUrl,fixtureIo}),enabled:true});
    assert.equal(result.attached,false);assert.deepEqual(f.files,before);
    assert.equal(await fs.readFile(prior,'utf8'),'prior unused addon bytes');
    assert.equal(await fs.readFile(path.join(directory,'native-slot-runtime.mjs'),'utf8'),f.runtime.source);
    assert.deepEqual(await fs.readdir(path.join(directory,'native72-batch01')),['m40-rebuild-reference.mjs']);
  }finally{await fs.rm(directory,{recursive:true,force:true});}
});
test('constructor or module availability failure yields identity catalogue and fail-closed M40 without financial callbacks',async()=>{
  const games=[{id:'retained-original'}];let writes=0;
  for(const create of [async()=>{throw Error('MODULE_MISSING');},async()=>{throw Error('CONSTRUCTOR_FAILURE');},async()=>({})]){
    const binding=await attachM40AddonSafely(create,()=>{throw Error('LOGGING_MUST_NOT_BLOCK_LEGACY');});
    assert.equal(binding.publicGames(games),games);assert.equal(binding.handles('ssg72_multi_hot_40_v1'),false);
    assert.equal(binding.releaseInfo().enabled,false);assert.equal(binding.releaseInfo().gambleEnabled,false);
    for(const key of ['state','spin','gamble'])assert.throws(()=>binding[key](),error=>error.status===503&&error.code==='M40_ADDON_UNAVAILABLE');
    const legacy=()=>{writes++;return 'old operation preserved';};
    assert.equal(binding.handles('retained-original')?binding.spin():legacy(),'old operation preserved');
  }
  assert.equal(writes,3);
});
test('actual transformed constructor uses isolated dynamic import and catches missing final facade or constructor errors',async()=>{
  const host=`import {createNative72Batch01Binding} from "./native72-batch01/new90-m20-release-entry.mjs";
    }:null});
  async function transaction(fn) {
const games = native72Batch01.publicGames().map(g2=>({enabled: accepting && (!expanded.isAdditionalGame(g2.id))}));
const health={requested90: requested90?.releaseInfo()??null, native72Batch01:null};
      if (req.method === "GET" && path.startsWith("/api/state/")) {
        if (path === "/api/spin" && native72Batch01.handles(body?.gameId)){}
`;
  const transformed=transformM40ExistingHost({runtimeSource:host,expectedSha256:sha(host)}).runtimeSource;
  assert.ok(!transformed.includes('import {createM40Binding} from'));
  const start=transformed.indexOf('  function unavailableM40Binding('),end=transformed.indexOf('  async function transaction(fn)',start);
  assert.ok(start>=0&&end>start);
  // Instrument only the module-loader boundary in the ACTUAL generated code;
  // all constructor/facade guards and fallback logic execute unchanged.
  const attachment=transformed.slice(start,end).replace('await import("./native72-batch01/m40-rebuild-binding.mjs")','await loadModule()');
  const AsyncFunction=Object.getPrototypeOf(async()=>{}).constructor;
  const create=new AsyncFunction('requested90','loadModule','origin','console',attachment+'\nreturn m40;');
  const facade={legacyDependencies:{sentinel:true},guardLegacy(){},guardLegacyAction(){}};
  let imported=0;
  const log={warn(){}};
  const missing=await create(null,async()=>{imported++;throw Error('Should not import');},'https://fixture.invalid',log);assert.equal(imported,0);assert.equal(missing.releaseInfo().enabled,false);
  const broken=await create(facade,async()=>({createM40Binding(){throw Error('DEPENDENCY_UNAVAILABLE');}}),'https://fixture.invalid',log);assert.equal(broken.releaseInfo().enabled,false);
  const missingModule=await create(facade,async()=>{throw Error('ERR_MODULE_NOT_FOUND');},'https://fixture.invalid',log);assert.equal(missingModule.releaseInfo().enabled,false);
});

test('addon diagnostics expose only safe enum/hash/timing metadata while preserving the same fallback',async()=>{
 for(const [error,expected]of [[Error('M20_TRANSPORT_TIMEOUT'),'M20_TRANSPORT_TIMEOUT'],[Error('M40_MODULE_INTEGRITY'),'M40_MODULE_INTEGRITY'],[Error('https://private.invalid/?token=do-not-log'),'M40_ADDON_FAILURE'],[Object.assign(Error('private details'),{code:'EACCES'}),'M40_ADDON_FAILURE']]){
  const f=outerFixture(),before=structuredClone(f.files);
  const result=await applyM40AddonSafely({files:f.files,fetchArtifact:async()=>{await new Promise(resolve=>setTimeout(resolve,2));throw error;},enabled:true});
  assert.equal(result.code,expected);assert.equal(result.attached,false);assert.equal(result.m40Enabled,false);assert.equal(result.beforeRuntimeSha256,sha(before[0].source));assert.ok(result.fetchDurationMs>=0);assert.ok(result.durationMs>=result.fetchDurationMs);assert.ok(!JSON.stringify(result).includes('private'));assert.deepEqual(f.files,before);
 }
 const f=outerFixture(),r=await applyM40AddonSafely({files:f.files,fetchArtifact:async()=>Buffer.from(JSON.stringify(f.artifact)),loadTransform:f.loadTransform,enabled:true});
 assert.equal(r.code,'M40_ADDON_ATTACHED');assert.equal(r.attached,true);assert.equal(r.beforeRuntimeSha256,f.artifact.expectedRuntime.sha256);
});
test('wrapper adds only guarded addon and post-import diagnostic insertions; removing both restores every original byte',async()=>{
 const directory=await fs.mkdtemp(path.join(tmpdir(),'m40-wrapper-diagnostic-'));
 try{
  const anchor="await mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});",post="console.info('ZPLAY_M20_R7_BOOTSTRAP_APPLIED_20261123');";
  const original="// exact retained fixture\nasync function fetchM20PublicArtifact(){}\n"+anchor+"\nawait import(new URL('./native-slot-runtime.mjs',import.meta.url).href);\n"+post+"\n";
  const current=path.join(directory,'current.mjs'),out=path.join(directory,'candidate.mjs');await fs.writeFile(current,original);
  await prepareOuterWrapper(['--current',current,'--expected-current-sha256',sha(original),'--artifact-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/server-fixes/m40-rebuild-20261201/release/public-host.json','--artifact-bytes','35634','--artifact-sha256','b'.repeat(64),'--loader-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/server-fixes/m40-rebuild-20261201/release/addon-loader.mjs','--loader-bytes','5769','--loader-sha256','c'.repeat(64),'--out',out]);
  const source=await fs.readFile(out,'utf8');assert.equal(source.split('// M40_REBUILD_PINNED_PUBLIC_HOST:').length,2);assert.equal(source.split('// M40_REBUILD_BOOTSTRAP_RESULT:').length,2);
  assert.ok(source.includes(',5000)'));assert.ok(source.indexOf("event:'m40_bootstrap_result'")>source.indexOf(post));assert.ok(source.indexOf(post)>source.indexOf("await import(new URL('./native-slot-runtime.mjs'"));
  const start=source.indexOf('// M40_REBUILD_PINNED_PUBLIC_HOST:'),end=source.indexOf(anchor,start);
  const restored=(source.slice(0,start)+source.slice(end)).replace(/\n\/\/ M40_REBUILD_BOOTSTRAP_RESULT[^\n]*\nconsole\.info\(JSON\.stringify\(\{event:'m40_bootstrap_result',[^\n]*\n/,'');
  assert.equal(restored,original);assert.equal(sha(restored),sha(original));
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});

test('outer loader fetch/pin/import/API failures leave the old runtime and every original module untouched',async()=>{
 for(const kind of ['network','pin','import','api']){
  const f=outerFixture(),before=structuredClone(f.files),references=[...f.files];let artifactReads=0;
  const result=await attachM40FromPublicLoader({files:f.files,enabled:true,gambleEnabled:true,
   fetchLoader:async()=>{if(kind==='network')throw Error('M20_TRANSPORT_TIMEOUT');if(kind==='pin')throw Error('M20_TRANSPORT_HASH_MISMATCH');return Buffer.from('public fixture');},
   loadModule:async()=>{if(kind==='import')throw Error('private import details');return {};},
   fetchArtifact:async()=>{artifactReads++;throw Error('must not reach artifact');},baseUrl:'file:///fixture/bootstrap.mjs'});
  assert.equal(artifactReads,0);assert.equal(result.attached,false);assert.equal(result.m40Enabled,false);assert.equal(result.beforeRuntimeSha256,sha(before[0].source));
  assert.equal(result.code,kind==='network'?'M20_TRANSPORT_TIMEOUT':kind==='pin'?'M20_TRANSPORT_HASH_MISMATCH':kind==='api'?'M40_LOADER_API_INVALID':'M40_ADDON_FAILURE');
  assert.deepEqual(f.files,before);assert.ok(f.files.every((file,i)=>file===references[i]));assert.ok(!JSON.stringify(result).includes('private'));
  const context={};vm.runInNewContext(f.runtime.source,context);assert.equal(context.legacyBoot.healthy,true);
 }
});
test('the actual public data-URI loader installs only its three verified files and keeps artifact failures isolated',async()=>{
 const directory=await fs.mkdtemp(path.join(tmpdir(),'m40-public-loader-'));
 try{
  const source=await fs.readFile(new URL('../release/addon-loader.mjs',import.meta.url));
  assert.ok(!source.includes(Buffer.from('m20TransportArchive')));assert.ok(!source.includes(Buffer.from('process.argv')));
  for(const broken of [false,true]){
   const f=outerFixture(),before=structuredClone(f.files);f.artifact.transformSource="export function transformM40ExistingHost({runtimeSource}){return {runtimeSource:runtimeSource+'\\n// M40 attached'};}";f.artifact.transformSha256=sha(f.artifact.transformSource);
   const baseUrl=pathToFileURL(path.join(directory,broken?'failed/bootstrap.mjs':'success/bootstrap.mjs')).href;
   const result=await attachM40FromPublicLoader({files:f.files,fetchLoader:async()=>source,fetchArtifact:async()=>{if(broken)throw Error('M20_TRANSPORT_TIMEOUT');return Buffer.from(JSON.stringify(f.artifact));},enabled:true,gambleEnabled:true,baseUrl});
   assert.equal(result.attached,!broken);assert.equal(result.m40Enabled,!broken);assert.equal(result.beforeRuntimeSha256,sha(before[0].source));assert.ok(result.durationMs>=result.loaderFetchDurationMs);
   if(broken){assert.deepEqual(f.files,before);await assert.rejects(fs.stat(new URL('./native72-batch01/',baseUrl)),{code:'ENOENT'});}
   else{assert.equal(f.files.length,2);assert.equal(f.old.source,before[1].source);assert.match(f.runtime.source,/M40 attached/);for(const file of f.artifact.files)assert.equal(await fs.readFile(new URL('./'+file.path,baseUrl),'utf8'),file.source);}
  }
 }finally{await fs.rm(directory,{recursive:true,force:true});}
});
