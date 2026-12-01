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
    const source="async function fetchM20PublicArtifact(){}\nawait mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});\nconsole.info('ZPLAY_M20_R7_BOOTSTRAP_APPLIED_20261123');\n";
    const current=path.join(directory,'current.mjs'),out=path.join(directory,'candidate.mjs');await writeFile(current,source);
    const args=[path.join(here,'../prepare-outer-wrapper.mjs'),'--current',current,'--expected-current-sha256',sha(source),
      '--artifact-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'0'.repeat(40)+'/isolated-fixture.json',
      '--artifact-bytes','123','--artifact-sha256','a'.repeat(64),'--loader-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'0'.repeat(40)+'/addon-loader.mjs','--loader-bytes','5769','--loader-sha256','b'.repeat(64),'--out',out];
    const report=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'}));assert.equal(report.executedRuntime,false);assert.equal(report.enabled,false);assert.equal(report.gambleEnabled,false);
    execFileSync(process.execPath,['--check',out]);const candidate=await readFile(out,'utf8');assert.ok(candidate.includes('M40_REBUILD_PINNED_PUBLIC_HOST'));
    assert.ok(candidate.includes('enabled:false,gambleEnabled:false'));
    const bad=[...args];bad[bad.indexOf('--expected-current-sha256')+1]='b'.repeat(64);
    assert.notEqual(spawnSync(process.execPath,bad,{encoding:'utf8'}).status,0);
    const badUrl=[...args];badUrl[badUrl.indexOf('--artifact-url')+1]='https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/main/fixture.json';
    assert.notEqual(spawnSync(process.execPath,badUrl,{encoding:'utf8'}).status,0);
  }finally{await rm(directory,{recursive:true,force:true});}
});

test('small-loader wrapper fits a real single Linux argument and rejects oversized source before writing output',async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),'m40-argv-budget-'));
 try{
  const skeleton="async function fetchM20PublicArtifact(){}\nawait mkdir(new URL('./native72-batch01/',import.meta.url),{recursive:true,mode:0o700});\nconsole.info('ZPLAY_M20_R7_BOOTSTRAP_APPLIED_20261123');\n";
  const original='//'+'x'.repeat(94579-Buffer.byteLength(skeleton)-3)+'\n'+skeleton;assert.equal(Buffer.byteLength(original),94579);
  const current=path.join(directory,'current.mjs'),out=path.join(directory,'candidate.mjs');await writeFile(current,original);
  const args=[path.join(here,'../prepare-outer-wrapper.mjs'),'--current',current,'--expected-current-sha256',sha(original),'--artifact-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/server-fixes/m40-rebuild-20261201/release/public-host.json','--artifact-bytes','35634','--artifact-sha256','b'.repeat(64),'--loader-url','https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/server-fixes/m40-rebuild-20261201/release/addon-loader.mjs','--loader-bytes','5769','--loader-sha256','c'.repeat(64),'--out',out];
  const report=JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8'})),candidate=await readFile(out),encoded=candidate.toString('base64');
  assert.ok(report.outputBytes<=98000);assert.ok(candidate.length-94579<=3400);assert.equal(report.base64ArgumentBytes,encoded.length);assert.ok(encoded.length<131072);
  execFileSync(process.execPath,['-e','if(Buffer.from(process.argv[1],"base64").length!=='+candidate.length+')process.exit(1)',encoded]);
  const huge='//'+ 'z'.repeat(98000)+'\n'+skeleton;await writeFile(current,huge);const rejected=[...args];rejected[rejected.indexOf('--expected-current-sha256')+1]=sha(huge);rejected[rejected.indexOf('--out')+1]=path.join(directory,'must-not-exist.mjs');
  const failure=spawnSync(process.execPath,rejected,{encoding:'utf8'});assert.notEqual(failure.status,0);assert.match(failure.stderr,/M40_OUTER_SOURCE_BUDGET/);await assert.rejects(readFile(rejected[rejected.indexOf('--out')+1]),{code:'ENOENT'});
  const badLoader=[...args];badLoader[badLoader.indexOf('--loader-url')+1]='https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/main/addon-loader.mjs';assert.notEqual(spawnSync(process.execPath,badLoader,{encoding:'utf8'}).status,0);
 }finally{await rm(directory,{recursive:true,force:true});}
});
