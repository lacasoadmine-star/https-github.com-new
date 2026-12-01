import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MODEL,sha} from '../model.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));

test('public host artifact contains only three pinned new modules and source-only transform',async()=>{
  const bytes=await readFile(new URL('../release/public-host.json',import.meta.url)),artifact=JSON.parse(bytes);
  assert.equal(artifact.schema,'superwin/m40-public-host/v1');assert.equal(artifact.mathSha256,MODEL.mathSha256);
  assert.equal(artifact.includesPrivateRuntime,false);assert.equal(artifact.includesPrivateInputs,false);assert.equal(artifact.productionEnabledByArtifact,false);
  assert.equal(artifact.files.length,3);assert.equal(artifact.transformSha256,sha(artifact.transformSource));
  assert.ok(!bytes.includes(Buffer.from('m20TransportArchive')));
  for(const file of artifact.files){
    assert.equal(file.bytes,Buffer.byteLength(file.source));assert.equal(file.sha256,sha(file.source));
    const name=file.path.match(/^native72-batch01\/m40-rebuild-(reference|model|binding)\.mjs$/)?.[1];assert.ok(name);
    const current=(await readFile(new URL('../'+name+'.mjs',import.meta.url),'utf8')).replaceAll("'./reference.mjs'","'./m40-rebuild-reference.mjs'").replaceAll("'./model.mjs'","'./m40-rebuild-model.mjs'");
    assert.equal(file.source,current,'Public module must match the currently verified source.');
  }
});
test('outer-wrapper preparation requires exact immutable URL/source pins and never executes the runtime',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'m40-wrapper-proof-'));
  try{
    const source="async function fetchM20PublicArtifact(){}\nawait mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});\n";
    const current=path.join(directory,'current.mjs'),out=path.join(directory,'candidate.mjs');await writeFile(current,source);
    const args=[path.join(here,'../prepare-outer-wrapper.mjs'),'--current',current,'--expected-current-sha256',sha(source),
      '--artifact-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'0'.repeat(40)+'/isolated-fixture.json',
      '--artifact-bytes','123','--artifact-sha256','a'.repeat(64),'--out',out];
    const report=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'}));assert.equal(report.executedRuntime,false);assert.equal(report.enabled,false);assert.equal(report.gambleEnabled,false);
    execFileSync(process.execPath,['--check',out]);const candidate=await readFile(out,'utf8');assert.ok(candidate.includes('M40_REBUILD_PINNED_PUBLIC_HOST'));
    assert.ok(candidate.includes('enabled:false,gambleEnabled:false'));
    const bad=[...args];bad[bad.indexOf('--expected-current-sha256')+1]='b'.repeat(64);
    assert.notEqual(spawnSync(process.execPath,bad,{encoding:'utf8'}).status,0);
    const badUrl=[...args];badUrl[badUrl.indexOf('--artifact-url')+1]='https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/main/fixture.json';
    assert.notEqual(spawnSync(process.execPath,badUrl,{encoding:'utf8'}).status,0);
  }finally{await rm(directory,{recursive:true,force:true});}
});
