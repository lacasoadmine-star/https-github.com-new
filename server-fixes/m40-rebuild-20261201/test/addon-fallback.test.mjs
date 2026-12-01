import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import * as fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {applyM40AddonSafely,installM40AddonModules} from '../prepare-outer-wrapper.mjs';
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
