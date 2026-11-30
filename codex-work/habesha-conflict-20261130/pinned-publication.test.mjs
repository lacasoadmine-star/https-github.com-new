// In-memory Cloudflare and KV only. No endpoint, real wallet or deployment is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PINNED_PUBLICATION_TARGETS, PINNED_PUBLICATION_BASELINES, pinnedRuntimeConfiguration, hashPinnedModuleBase64, hashPinnedModuleBytes,
  parsePinnedWorkerMultipart, createPinnedModulePatchStream, stagePinnedPresentationUpdate,
  verifyPinnedPresentation, publishVerifiedPinnedPresentation, verifyPublishedPinnedPresentation}
  from './pinned-publication.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
// Independent incremental Node implementation of Cloudflare's documented
// DigestStream. It retains only hash state, and rejects oversized writes.
const digestStreams=[];
class NodeDigestStream extends WritableStream {
  static failWrite=null;
  constructor(algorithm){
    assert.equal(algorithm,'SHA-256');
    const hasher=createHash('sha256'),record={bytes:0,chunks:[],closed:false,aborted:false};
    let resolve,reject;const digest=new Promise((yes,no)=>{resolve=yes;reject=no;});
    super({
      write(chunk){
        assert.ok(chunk instanceof Uint8Array);
        assert.ok(chunk.byteLength<=49152,'module hashing must never write more than 48 KiB');
        NodeDigestStream.failWrite?.(chunk,record);
        record.bytes+=chunk.byteLength;record.chunks.push(chunk.byteLength);hasher.update(chunk);
      },
      close(){record.closed=true;const bytes=hasher.digest();resolve(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));},
      abort(error){record.aborted=true;reject(error);},
    });
    this.digest=digest;digestStreams.push(record);
  }
}
Object.defineProperty(crypto,'DigestStream',{value:NodeDigestStream,writable:true,configurable:true});
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const baselineId = '476e7cda-998a-4623-85ee-05f8573819d4';
const baselineDeploymentId = '177cb820-60c8-4fac-8971-36e69c74b2ab';
const verified489 = Object.freeze({id:'c709dac6-bafb-4255-a665-74abc332ec37',number:489,
  deploymentId:'908826dd-6ae5-4620-a2c3-0112ecf1b44b'});
const verified490 = Object.freeze({id:'4e121f6e-c168-4c2c-a311-15efa80b8ed2',number:490,
  deploymentId:'6f767b5d-c33c-461a-8d32-e8149a182e9c'});
const verified491 = Object.freeze({id:'f2144ab1-cb5d-4b67-9479-117ea1678291',number:491,
  deploymentId:'1a4c08ea-13c9-4851-8c2f-d5c978569365'});
const stagedId = '11111111-2222-4333-8444-555555555555';
const publishedId = '66666666-7777-4888-8999-aaaaaaaaaaaa';
const otherId = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
const main = 'requested82pairr1/entry.mjs';
const compact = module => {
  const bytes = Buffer.from(module.content_base64, 'base64');
  return {name: module.name, bytes: bytes.length, sha256: hash(bytes), contentType: module.content_type};
};
const inventoryOf = version => version.modules.map(compact).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const metadata = version => {const copy = structuredClone(version); delete copy.modules; return copy;};
const multipartOf=(modules,{boundary='f8722dcf6468ea02cc43f49bd83889d93cb05a06952b4a59ef30d0b2bb81',metadata=null}={})=>{
  const chunks=[];
  if(metadata!==null)chunks.push(Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(metadata)+'\r\n'));
  for(const module of modules)chunks.push(Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="'+module.name+'"; filename="'+module.name+'"\r\nContent-Type: '+module.content_type+'\r\n\r\n'),
    Buffer.from(module.content_base64,'base64'),Buffer.from('\r\n'));
  chunks.push(Buffer.from('--'+boundary+'--\r\n'));return Buffer.concat(chunks);
};

function fixture(targets = PINNED_PUBLICATION_TARGETS.slice(0, 2), baseline = {id:baselineId,number:488,deploymentId:baselineDeploymentId}) {
  const names = [...PINNED_PUBLICATION_TARGETS, main,
    ...Array.from({length: 427}, (_, index) => 'retained/module-' + index + '.mjs')];
  const old = {id: baseline.id, number: baseline.number, main_module: main, migration_tag: 'local-demo-v1',
    compatibility_date: '2026-10-01', compatibility_flags: [], containers: [],
    observability: {enabled: true}, logpush: false,
    exports: {LocalDemoWallet: {storage: 'sqlite'}, NativeGameResources: {storage: 'sqlite'}, default: {}},
    bindings: [{name: 'SSG_OFFICIAL_REFERENCES', type: 'kv_namespace', namespace_id: 'fixture-kv'},
      ...Array.from({length: 17}, (_, index) => ({name: 'B' + index, type: 'plain_text', text: 'fixture-' + index}))],
    modules: names.map((name, index) => ({name, content_type: 'application/javascript+module',
      content_base64: Buffer.from('export const fixture = ' + index + ';\n').toString('base64')}))};
  const inventory = inventoryOf(old), resources = new Map();
  const resourcePins = ['audio.mjs', 'manifest.json'].map((name, index) => {
    const source = 'explicit isolated resource ' + index, sha256 = hash(source);
    const key = 'native72/' + (index ? 'manifests' : 'resume72-20261129-fixture') + '/' + sha256;
    resources.set(key, source); return {name, key, bytes: Buffer.byteLength(source), sha256};
  });
  const plan = {schema: 'zplay/resume72-pinned-update/v1', sourceCommit: 'a'.repeat(40),
    deploymentId: baseline.deploymentId, maximumBytes: 66967960,
    baseline: {id: baseline.id, number: baseline.number, mainModule: main, moduleCount: 434,
      totalBytes: inventory.reduce((sum, item) => sum + item.bytes, 0),
      inventorySha256: hash(JSON.stringify(inventory)),
      configurationSha256: hash(canonical(pinnedRuntimeConfiguration(old))),
      entrySha256: inventory.find(item => item.name === main).sha256},
    replacements: targets.map((name, index) => {
      const source = 'export const changed = ' + index + '; // presentation-only fixture\n';
      return {name, source, bytes: Buffer.byteLength(source), sha256: hash(source),
        contentType: 'application/javascript+module', previous: inventory.find(item => item.name === name)};
    }), resources: resourcePins};
  const f = {old, plan, resources, requests: [], candidate: null, activeId: baseline.id,
    deploymentId: baseline.deploymentId, latestId: baseline.id, patches: 0, posts: 0,
    failResponse: null, beforeRequest: null, afterRequest: null};
  f.cloudflare = {async request(request) {
    const recorded = request.body instanceof ReadableStream
      ? {...request, body: null, streamed: true} : structuredClone(request);
    f.requests.push(recorded);
    await f.beforeRequest?.(request);
    if (f.failResponse?.(request)) return {success: false, errors: [{message: 'explicit fixture failure'}]};
    let response;
    if (request.method === 'PATCH') {
      assert.ok(request.body instanceof ReadableStream,'the complete PATCH must be a stream, not a second giant JSON string');
      const body = await new Response(request.body).json();
      recorded.body = body;
      f.patches++;
      assert.equal(request.query.deploy, false);
      f.candidate = {...structuredClone(f.old), id: stagedId, number: f.old.number+1, modules: structuredClone(body.modules)};
      delete f.candidate.migration_tag;
      f.latestId = stagedId; response = {success: true, result: {id: stagedId, number: f.candidate.number}};
    } else if (request.method === 'POST') {
      f.posts++; f.activeId = stagedId; f.deploymentId = publishedId;
      f.candidate.migration_tag = f.old.migration_tag;
      response = {success: true, result: {id: publishedId}};
    } else if (request.path.endsWith('/deployments')) {
      response = {success: true, result: {deployments: [{id: f.deploymentId,
        versions: [{version_id: f.activeId, percentage: 100}]}]}};
    } else if (request.path.endsWith('/versions/latest')) {
      response = {success: true, result: {...metadata(f.candidate || f.old), id: f.latestId}};
    } else if (request.path.endsWith('/content/v2')) {
      response = multipartOf(f.old.modules);
    } else if (request.path.endsWith('/versions/' + f.old.id)) {
      response = {success: true, result: request.query?.include === 'modules' ? structuredClone(f.old) : metadata(f.old)};
    } else if (request.path.endsWith('/versions/' + stagedId)) {
      response = {success: true, result: request.query?.include === 'modules' ? structuredClone(f.candidate) : metadata(f.candidate)};
    } else if (request.path.includes('/values/')) {
      response = f.resources.get(request.path.split('/values/')[1]);
    } else throw Error('Unexpected fixture endpoint: ' + request.path);
    await f.afterRequest?.(request, response);
    return response;
  }};
  return f;
}

async function stagedFixture(baseline) {
  const f = fixture(undefined,baseline); f.staged = await stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan);
  f.requests.length = 0; return f;
}
const publish = f => publishVerifiedPinnedPresentation(f.cloudflare, 'fixture-account',
  {staged: f.staged, expectedDeploymentId: f.staged.baselineDeploymentId});
const checkNoActivation = f => assert.equal(f.posts, 0, 'a failed precheck must prevent the deployment POST');

test('streaming digest verifies every byte with bounded writes and all final base64 padding lengths',async()=>{
  for(const size of [0,1,2,3,49151,49152,49153,2*1024*1024+1]){
    const bytes=Buffer.alloc(size);for(let i=0;i<size;i++)bytes[i]=(i*73+Math.floor(i/257))&255;
    const actual=await hashPinnedModuleBase64(bytes.toString('base64'));
    assert.deepEqual(actual,{bytes:size,sha256:hash(bytes)});
    const record=digestStreams.at(-1);
    assert.equal(record.bytes,size);assert.equal(record.closed,true);assert.equal(record.aborted,false);
    assert.equal(record.chunks.reduce((sum,value)=>sum+value,0),size);
    assert.ok(record.chunks.every(size=>size<=49152));
  }
});

test('raw multipart parser returns binary-safe views of the one response buffer and exact part metadata',async()=>{
  const binary=Buffer.from([0,255,13,10,239,187,191,128,0,34]),modules=[
    {name:'a/first.mjs',content_type:'application/javascript+module',content_base64:Buffer.from('const x="ሰላም 😀";\n').toString('base64')},
    {name:'binary.bin',content_type:'application/octet-stream',content_base64:binary.toString('base64')},
    {name:'empty.mjs',content_type:'application/javascript+module',content_base64:''},
  ];
  const raw=multipartOf(modules,{metadata:{main_module:'a/first.mjs'}}),before=hash(raw);
  const parsed=parsePinnedWorkerMultipart(raw,{mainModule:'a/first.mjs',expectedModuleCount:3});
  assert.equal(parsed.rawBytes,raw.length);assert.equal(parsed.metadata.main_module,'a/first.mjs');
  for(let index=0;index<modules.length;index++){
    const actual=parsed.modules[index],expected=modules[index];
    assert.equal(actual.name,expected.name);assert.equal(actual.content_type,expected.content_type);
    assert.equal(actual.content_base64.buffer,raw.buffer,'every body must share the raw response allocation');
    assert.deepEqual(Buffer.from(actual.content_base64),Buffer.from(expected.content_base64,'base64'));
    assert.deepEqual(await hashPinnedModuleBytes(actual.content_base64),{bytes:actual.content_base64.length,sha256:hash(Buffer.from(expected.content_base64,'base64'))});
  }
  assert.equal(hash(raw),before,'parsing and hashing must not mutate the response');
});

test('raw parser ignores boundary-like binary text unless a complete delimiter follows it',()=>{
  const boundary='known-cloudflare-boundary-1234';
  const body=Buffer.from('before\r\n--'+boundary+'X\r\n--'+boundary.slice(0,-1)+'\r\n\r\nbytes\0after');
  const module={name:'retained.bin',content_type:'application/octet-stream',content_base64:body.toString('base64')};
  const parsed=parsePinnedWorkerMultipart(multipartOf([module],{boundary}),{expectedModuleCount:1});
  assert.deepEqual(Buffer.from(parsed.modules[0].content_base64),body);
});

test('raw parser rejects truncated, extra, duplicate, renamed and transformed multipart data',()=>{
  const module={name:'first.mjs',content_type:'application/javascript+module',content_base64:'eA=='},raw=multipartOf([module]);
  const parse=bytes=>parsePinnedWorkerMultipart(bytes,{expectedModuleCount:1});
  for(const value of [raw.subarray(0,raw.length-4),Buffer.concat([raw,Buffer.from('unverified epilogue')]),
    Buffer.from(raw.toString().replace('filename="first.mjs"','filename="other.mjs"')),
    Buffer.from(raw.toString().replace('Content-Type: application/javascript+module','Content-Type: application/javascript+module\r\nContent-Type: application/octet-stream')),
    Buffer.from(raw.toString().replace('Content-Type: application/javascript+module','Content-Type: application/javascript+module\r\nContent-Transfer-Encoding: base64')),
    multipartOf([module,module]),multipartOf([module],{metadata:{main_module:'wrong.mjs'}}),raw.toString()])assert.throws(()=>parse(value));
  assert.throws(()=>parsePinnedWorkerMultipart(raw,{expectedModuleCount:2}),/MODULE_INVENTORY_MISMATCH/);
  assert.throws(()=>parse(Buffer.from(raw.toString().replace('--f8722','--☃8722'))),/MULTIPART_BOUNDARY_INVALID/);
});

test('raw multipart upload is the same complete JSON body with bounded base64 fragments',async()=>{
  const modules=[{name:'large.bin',content_type:'application/octet-stream',content_base64:Buffer.alloc(2*1024*1024+2,171).toString('base64')},
    {name:'changed.mjs',content_type:'application/javascript+module',content_base64:Buffer.from('old').toString('base64')}];
  const raw=multipartOf(modules),parsed=parsePinnedWorkerMultipart(raw,{expectedModuleCount:2});
  const replacement={...modules[1],content_base64:Buffer.from('new').toString('base64')},annotations={message:'complete raw upload'};
  const expected=JSON.stringify({main_module:main,modules:[modules[0],replacement],annotations});
  const replacements=new Map([[replacement.name,replacement]]);
  let maximum=0;
  const stream=createPinnedModulePatchStream({mainModule:main,modules:parsed.modules,replacements,annotations})
    .pipeThrough(new TransformStream({transform(chunk,controller){maximum=Math.max(maximum,chunk.byteLength);controller.enqueue(chunk);}}));
  assert.equal(await new Response(stream).text(),expected);
  assert.ok(maximum<=65536);assert.ok(parsed.modules.every(value=>value===null));assert.equal(replacements.size,0);
});

for(const field of ['activeId','latestId'])test('active-only raw acquisition rejects a changed '+field+' before KV or PATCH',async()=>{
  const f=fixture();f.afterRequest=request=>{if(request.path.endsWith('/content/v2'))f[field]=otherId;};
  await assert.rejects(()=>stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),/BASELINE_LATEST_CHANGED/);
  assert.equal(f.requests.filter(request=>request.path.endsWith('/content/v2')).length,1);
  assert.equal(f.requests.some(request=>request.query?.include==='modules'),false,'staging must not also read a full JSON bundle');
  assert.equal(f.requests.some(request=>request.path.includes('/values/')),false);
  assert.equal(f.patches,0);checkNoActivation(f);
});

test('invalid base64 and partial streamed digest failures cannot yield a module hash',async()=>{
  for(const value of ['abc','AA=A','AAAA!!!!','AA==AAAA',null])await assert.rejects(()=>hashPinnedModuleBase64(value));
  const source=Buffer.alloc(150000,137).toString('base64');
  NodeDigestStream.failWrite=(_chunk,record)=>{if(record.bytes>=49152)throw Error('ISOLATED_HASH_WRITE_FAILURE');};
  try{await assert.rejects(()=>hashPinnedModuleBase64(source),/ISOLATED_HASH_WRITE_FAILURE/);}
  finally{NodeDigestStream.failWrite=null;}
});

test('unavailable streaming digest fails before reading a full bundle or staging',async()=>{
  const f=await stagedFixture();f.requests.length=0;
  const saved=crypto.DigestStream;delete crypto.DigestStream;
  try{
    await assert.rejects(()=>stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),/STREAMING_DIGEST_UNAVAILABLE/);
    await assert.rejects(()=>verifyPinnedPresentation(f.cloudflare,'fixture-account',f.staged),/STREAMING_DIGEST_UNAVAILABLE/);
    assert.equal(f.requests.length,0);checkNoActivation(f);
  }finally{Object.defineProperty(crypto,'DigestStream',{value:saved,writable:true,configurable:true});}
});

test('streamed patch is byte-for-byte the complete JSON body with bounded base64 chunks', async () => {
  const modules = [{name:'large/module.bin',content_type:'application/octet-stream',
    content_base64:Buffer.alloc(1024*1024+7,173).toString('base64'),metadata:{label:'retained \\"quoted\\" UTF-8 Itoobiya—',enabled:true}},
  {name:'changed/module.mjs',content_type:'application/javascript+module',content_base64:Buffer.from('old').toString('base64')}];
  const replacement = {...modules[1],content_base64:Buffer.from('new UTF-8 — source').toString('base64')};
  const replacements = new Map([[replacement.name,replacement]]), annotations = {'workers/message':'unchanged payload shape'};
  const expected = JSON.stringify({main_module:'main.mjs',modules:[modules[0],replacement],annotations});
  const original = structuredClone(modules);
  const stream = createPinnedModulePatchStream({mainModule:'main.mjs',modules,replacements,annotations});
  await Promise.resolve();
  assert.deepEqual(modules,original,'stream construction must not consume or release any module');
  let maximum=0,chunks=0;
  const observed = stream.pipeThrough(new TransformStream({transform(chunk,controller){
    assert.ok(chunk instanceof Uint8Array);maximum=Math.max(maximum,chunk.byteLength);chunks++;controller.enqueue(chunk);
  }}));
  const actual = await new Response(observed).text();
  assert.equal(actual,expected);assert.deepEqual(JSON.parse(actual),JSON.parse(expected));
  assert.ok(chunks>20);assert.ok(maximum<=65536,'a retained base64 string is never serialized into one giant buffer');
  assert.equal(modules.every(module=>module===null),true);assert.equal(replacements.size,0);
});

test('cancelling an upload stream releases retained module bodies without another action', async () => {
  const modules = [{name:'retained.mjs',content_type:'application/javascript+module',content_base64:'eA=='}];
  const replacements = new Map(), stream = createPinnedModulePatchStream({mainModule:'main.mjs',modules,replacements,annotations:{}});
  const reader = stream.getReader();await reader.read();
  assert.equal(modules[0].content_base64,'eA==','header consumption alone does not discard a module');
  await reader.cancel();assert.deepEqual(modules,[null]);assert.equal(replacements.size,0);
});

test('multi-chunk retained binary is fully hashed before staging and remains byte-identical after streaming', async () => {
  const f=fixture(),body=Buffer.alloc(2*1024*1024+1,159);
  f.old.modules[20].content_base64=body.toString('base64');
  const inventory=inventoryOf(f.old);
  f.plan.baseline.totalBytes=inventory.reduce((sum,item)=>sum+item.bytes,0);
  f.plan.baseline.inventorySha256=hash(JSON.stringify(inventory));
  const staged=await stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan);
  assert.equal(hash(Buffer.from(f.candidate.modules[20].content_base64,'base64')),hash(body));
  assert.equal(staged.moduleCount,434);assert.equal(staged.retainedModules,432);checkNoActivation(f);
  const proof=await verifyPinnedPresentation(f.cloudflare,'fixture-account',staged);
  assert.equal(proof.verified,true);
});

test('all 434 module hashes complete before PATCH and verification releases bodies before KV reads',async()=>{
  const f=fixture();let atStart=digestStreams.length,readback=null;
  f.beforeRequest=request=>{if(request.method==='PATCH'){
    const records=digestStreams.slice(atStart);
    assert.equal(records.length,434);assert.ok(records.every(record=>record.closed));
    assert.equal(records.reduce((sum,record)=>sum+record.bytes,0),f.plan.baseline.totalBytes);
  }};
  const staged=await stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan);
  f.beforeRequest=request=>{if(request.path.includes('/values/'))assert.equal(readback.modules.length,0,'verified source bodies must be released before allocating KV readbacks');};
  f.afterRequest=(request,response)=>{if(request.query?.include==='modules')readback=response.result;};
  atStart=digestStreams.length;
  await verifyPinnedPresentation(f.cloudflare,'fixture-account',staged);
  assert.equal(digestStreams.length-atStart,434);assert.equal(readback.modules.length,0);
  assert.equal(f.candidate.modules.length,434,'only the private readback object may be consumed');
  assert.ok(f.candidate.modules.every(module=>typeof module.content_base64==='string'));checkNoActivation(f);
});

test('a failed incremental module hash prevents any PATCH or activation',async()=>{
  const f=fixture();NodeDigestStream.failWrite=()=>{throw Error('ISOLATED_HASH_WRITE_FAILURE');};
  try{await assert.rejects(()=>stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),/ISOLATED_HASH_WRITE_FAILURE/);}
  finally{NodeDigestStream.failWrite=null;}
  assert.equal(f.patches,0);assert.equal(f.requests.some(request=>request.method==='PATCH'),false);checkNoActivation(f);
});

test('missing KV precheck prevents even starting a streamed PATCH or discarding the source fixture', async () => {
  const f=fixture(),before=structuredClone(f.old);
  f.resources.delete(f.plan.resources[1].key);
  await assert.rejects(stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),/RESOURCE_PIN_MISMATCH/);
  assert.equal(f.requests.some(request=>request.method==='PATCH'),false);
  assert.deepEqual(f.old,before);assert.equal(f.patches,0);checkNoActivation(f);
});

test('staging replaces only selected existing module bodies and preserves all other bytes and runtime settings', async () => {
  const f = fixture(), before = structuredClone(f.old);
  const staged = await stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan);
  const patch = f.requests.find(request => request.method === 'PATCH');
  assert.deepEqual(Object.keys(patch.body).sort(), ['annotations', 'main_module', 'modules']);
  assert.equal(patch.streamed,true);
  assert.equal(patch.body.main_module, main); assert.equal(patch.body.modules.length, 434);
  assert.equal(patch.contentType, 'application/merge-patch+json');
  assert.deepEqual(patch.body.modules.filter((item, index) => item.content_base64 !== before.modules[index].content_base64)
    .map(item => item.name), f.plan.replacements.map(item => item.name));
  for (const module of patch.body.modules) if (!f.plan.replacements.some(item => item.name === module.name)) {
    assert.deepEqual(module, before.modules.find(item => item.name === module.name));
  }
  assert.deepEqual(f.old, before); assert.equal(staged.changedModules, 2); assert.equal(staged.retainedModules, 432);
  assert.equal(staged.activated, false); assert.equal(staged.fullReadbackRequired, true); checkNoActivation(f);
  assert.equal(f.requests.filter(request => request.path.includes('/values/')).length, 2);
});

for (const targets of [...PINNED_PUBLICATION_TARGETS.map(name => [name]), [...PINNED_PUBLICATION_TARGETS]]) {
  test('allowlisted existing target subset: ' + targets.join(', '), async () => {
    const f = fixture(targets), staged = await stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan);
    assert.equal(staged.changedModules, targets.length); assert.equal(staged.moduleCount, 434); checkNoActivation(f);
  });
}

for (const failure of ['unknown-target', 'duplicate-target', 'missing-target', 'changed-old-pin', 'changed-new-source',
  'changed-unrelated-module', 'changed-main', 'changed-runtime', 'changed-observability', 'wrong-binding-count',
  'wrong-baseline', 'wrong-budget', 'missing-resource', 'corrupt-resource', 'duplicate-resource', 'nonimmutable-key',
  'initial-deployment', 'initial-latest', 'late-deployment', 'late-latest', 'unsuccessful-get-envelope']) {
  test(failure + ' prevents staging', async () => {
    const f = fixture();
    if (failure === 'unknown-target') f.plan.replacements[0].name = 'other/handler.mjs';
    if (failure === 'duplicate-target') f.plan.replacements.push(structuredClone(f.plan.replacements[0]));
    if (failure === 'missing-target') f.old.modules[0].name = 'missing/handler.mjs';
    if (failure === 'changed-old-pin') f.plan.replacements[0].previous.sha256 = '0'.repeat(64);
    if (failure === 'changed-new-source') f.plan.replacements[0].source += '// altered';
    if (failure === 'changed-unrelated-module') f.old.modules[20].content_base64 = Buffer.from('changed').toString('base64');
    if (failure === 'changed-main') f.old.main_module = 'other/entry.mjs';
    if (failure === 'changed-runtime') f.old.bindings[1].text = 'changed';
    if (failure === 'changed-observability') f.old.observability.enabled = false;
    if (failure === 'wrong-binding-count') f.old.bindings.pop();
    if (failure === 'wrong-baseline') f.plan.baseline.id = otherId;
    if (failure === 'wrong-budget') f.plan.maximumBytes++;
    if (failure === 'missing-resource') f.resources.delete(f.plan.resources[0].key);
    if (failure === 'corrupt-resource') f.resources.set(f.plan.resources[0].key, 'bad');
    if (failure === 'duplicate-resource') f.plan.resources.push(structuredClone(f.plan.resources[0]));
    if (failure === 'nonimmutable-key') f.plan.resources[0].key = 'mutable/latest';
    if (failure === 'initial-deployment') f.deploymentId = otherId;
    if (failure === 'initial-latest') f.latestId = otherId;
    if (failure === 'late-deployment' || failure === 'late-latest') {
      f.afterRequest = request => {if (request.path.includes('/values/')) {
        if (failure === 'late-deployment') f.deploymentId = otherId; else f.latestId = otherId;
      }};
    }
    if (failure === 'unsuccessful-get-envelope') f.failResponse = request => request.path.endsWith('/deployments');
    await assert.rejects(stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan));
    assert.equal(f.patches, 0); checkNoActivation(f);
  });
}

for (const failure of ['retained-module', 'owned-module', 'duplicate-module', 'runtime', 'observability', 'missing-resource',
  'corrupt-resource', 'resource-list', 'explicit-migration', 'pending-migration', 'baseline-migration',
  'active-lease', 'latest-lease', 'late-active-lease', 'late-latest-lease', 'failed-version-envelope']) {
  test(failure + ' prevents activation after staging', async () => {
    const f = await stagedFixture();
    if (failure === 'retained-module') f.candidate.modules[30].content_base64 = Buffer.from('altered').toString('base64');
    if (failure === 'owned-module') f.candidate.modules[0].content_base64 = Buffer.from('altered').toString('base64');
    if (failure === 'duplicate-module') f.candidate.modules[30] = structuredClone(f.candidate.modules[31]);
    if (failure === 'runtime') f.candidate.bindings[1].text = 'altered';
    if (failure === 'observability') f.candidate.observability.enabled = false;
    if (failure === 'missing-resource') f.resources.delete(f.staged.resources[0].key);
    if (failure === 'corrupt-resource') f.resources.set(f.staged.resources[0].key, 'bad');
    if (failure === 'resource-list') f.staged.resources.pop();
    if (failure === 'explicit-migration') f.candidate.migration_tag = 'different-tag';
    if (failure === 'pending-migration') {f.candidate.migration_tag = 'local-demo-v1'; f.candidate.migrations = {new_tag: 'new-schema'};}
    if (failure === 'baseline-migration') delete f.old.migration_tag;
    if (failure === 'active-lease') f.deploymentId = otherId;
    if (failure === 'latest-lease') f.latestId = otherId;
    if (failure === 'late-active-lease' || failure === 'late-latest-lease') {
      f.afterRequest = request => {if (request.path.includes('/values/')) {
        if (failure === 'late-active-lease') f.deploymentId = otherId; else f.latestId = otherId;
      }};
    }
    if (failure === 'failed-version-envelope') f.failResponse = request => request.query?.include === 'modules';
    await assert.rejects(publish(f)); checkNoActivation(f);
  });
}

test('publish verifies all resources and module bytes before a single activation; postcheck is separate', async () => {
  const f = await stagedFixture(), published = await publish(f);
  assert.equal(f.posts, 1); assert.equal(published.preActivationReadback.verified, true);
  assert.equal(published.postActivationReadbackRequired, true); assert.equal(published.trafficPercent, 100);
  assert.equal(f.requests.filter(request => request.path.includes('/values/')).length, 2);
  const postIndex = f.requests.findIndex(request => request.method === 'POST');
  assert.ok(f.requests.findIndex(request => request.query?.include === 'modules') < postIndex);
  assert.ok(f.requests.map((request, index) => request.path.includes('/values/') ? index : -1).every(index => index < postIndex));
  f.requests.length = 0;
  const result = await verifyPublishedPinnedPresentation(f.cloudflare, 'fixture-account', {staged: f.staged, deploymentId: published.deploymentId});
  assert.equal(result.postActivationReadback.verified, true); assert.equal(f.posts, 1);
  assert.equal(f.requests.filter(request => request.path.includes('/values/')).length, 2);
});

test('each phase consumes at most one complete module response', async () => {
  const f = fixture(); let reads = 0;
  f.beforeRequest = request => {if ((request.query?.include === 'modules'||request.path.endsWith('/content/v2')) && ++reads > 1) throw Error('SECOND_FULL_BUNDLE');};
  f.staged = await stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan); assert.equal(reads, 1);
  reads = 0; const published = await publish(f); assert.equal(reads, 1);
  reads = 0; await verifyPublishedPinnedPresentation(f.cloudflare, 'fixture-account', {staged: f.staged, deploymentId: published.deploymentId});
  assert.equal(reads, 1); assert.equal(f.posts, 1);
});

test('failed activation acknowledgement is never reported as verified publication', async () => {
  const f = await stagedFixture(); f.failResponse = request => request.method === 'POST';
  await assert.rejects(publish(f), /ACTIVATION_RESPONSE/);
});

test('postcheck fails on missing deployed migration tag, KV drift, or changed traffic', async () => {
  for (const failure of ['migration', 'resource', 'traffic']) {
    const f = await stagedFixture(), published = await publish(f);
    if (failure === 'migration') delete f.candidate.migration_tag;
    if (failure === 'resource') f.resources.set(f.staged.resources[0].key, 'changed-after-publish');
    if (failure === 'traffic') f.activeId = otherId;
    await assert.rejects(verifyPublishedPinnedPresentation(f.cloudflare, 'fixture-account', {staged: f.staged, deploymentId: published.deploymentId}));
    assert.equal(f.posts, 1, 'postcheck must never reactivate or retry mutation');
  }
});

test('standalone verification is read-only and validates the full staged snapshot', async () => {
  const f = await stagedFixture(), proof = await verifyPinnedPresentation(f.cloudflare, 'fixture-account', f.staged);
  assert.equal(proof.verified, true); assert.equal(proof.immutableResourcePinsVerified, 2);
  assert.equal(f.requests.every(request => request.method === 'GET'), true); checkNoActivation(f);
});

test('baseline allowlist contains only independently verified 488 through 493 triples',()=>{
  assert.deepEqual(PINNED_PUBLICATION_BASELINES,[
    {id:'f303409a-4dc2-4814-bbf0-01dee3d2861a',number:493,deploymentId:'38d357cb-59a9-48c3-a310-fcdff6d8b27a'},
    {id:'ba7caabb-619d-4876-82c5-1f29abe7971d',number:492,deploymentId:'7eda0c42-e8b1-4f16-8b81-8eeacaaed9f3'},
    {id:baselineId,number:488,deploymentId:baselineDeploymentId},verified489,verified490,verified491,
  ]);
  assert.ok(Object.isFrozen(PINNED_PUBLICATION_BASELINES));
  assert.ok(PINNED_PUBLICATION_BASELINES.every(Object.isFrozen));
});

test('saved 490 baseline is exactly 489 plus the two independently published replacement pins',async()=>{
  const [before,after,staged,activation,post]=await Promise.all([
    'baseline-489.json','baseline-490.json','staged-490.json','activation-490.json','post-activation-490.json',
  ].map(async name=>JSON.parse(await readFile(new URL('../resume72-20261129/release/'+name,import.meta.url),'utf8'))));
  const expectedInventorySha256='c18faa642675c5cc2bc1f2607254f76a0d96fc93bd7db5799e27893520331b9a';
  const expectedConfigurationSha256='8350ac8a572c0de42a66d33ce4fe873d3adc129cfe67d67d3815706b9f804ff9';
  const expectedEntrySha256='e2ec875958d25aac7d0eafc08cdedfc67f287c87b548c1b781e6201ed7e2b491';
  assert.equal(before.baseline.id,verified489.id);assert.equal(before.baseline.number,489);
  assert.equal(hash(JSON.stringify(before.inventory)),before.baseline.inventorySha256);
  assert.equal(staged.baselineId,verified489.id);assert.equal(staged.baselineNumber,489);
  assert.equal(staged.baselineDeploymentId,verified489.deploymentId);
  assert.equal(staged.id,verified490.id);assert.equal(staged.number,490);
  assert.equal(staged.maximumBytes,66967960);assert.equal(staged.changedModules,2);assert.equal(staged.retainedModules,432);
  assert.deepEqual(staged.replacementPins.map(pin=>pin.name),[
    'native74nextpairr1/handler.mjs','native74nextpairr1/release-pins.mjs',
  ]);
  const replacements=new Map(staged.replacementPins.map(pin=>[pin.name,pin]));
  assert.deepEqual(after.inventory,before.inventory.map(pin=>replacements.get(pin.name)||pin));
  assert.equal(after.inventory.length,434);assert.equal(new Set(after.inventory.map(pin=>pin.name)).size,434);
  assert.deepEqual(after.inventory.map(pin=>pin.name),before.inventory.map(pin=>pin.name));
  assert.equal(hash(JSON.stringify(after.inventory)),expectedInventorySha256);
  assert.equal(after.inventory.reduce((sum,pin)=>sum+pin.bytes,0),66956367);
  assert.equal(hash(JSON.stringify(before.inventory.filter(pin=>!replacements.has(pin.name)))),staged.retainedInventorySha256);
  assert.deepEqual(after.baseline,{id:verified490.id,number:490,mainModule:main,moduleCount:434,totalBytes:66956367,
    inventorySha256:expectedInventorySha256,configurationSha256:expectedConfigurationSha256,entrySha256:expectedEntrySha256});
  assert.equal(before.baseline.configurationSha256,expectedConfigurationSha256);
  assert.equal(before.baseline.entrySha256,expectedEntrySha256);
  assert.equal(after.inventory.find(pin=>pin.name===main).sha256,expectedEntrySha256);
  for(const [envelope,proof]of [[activation,activation.preActivationReadback],[post,post.postActivationReadback]]){
    assert.equal(envelope.activated,true);assert.equal(envelope.trafficPercent,100);assert.equal(envelope.deploymentId,verified490.deploymentId);
    assert.equal(proof.verified,true);assert.equal(proof.id,verified490.id);assert.equal(proof.version,490);
    assert.equal(proof.moduleCount,434);assert.equal(proof.totalBytes,66956367);assert.equal(proof.retainedModuleCount,432);
    assert.equal(proof.inventorySha256,expectedInventorySha256);assert.equal(proof.runtimeSha256,expectedConfigurationSha256);
    assert.equal(proof.immutableResourcePinsVerified,staged.resources.length);assert.equal(proof.resourceSetSha256,staged.resourceSetSha256);
  }
  assert.equal(after.verifiedAt,post.postActivationReadback.verifiedAt);
});

test('saved 491 baseline is exactly 490 plus the independently verified dedicated release pin',async()=>{
  const [before,after,staged,activation,post]=await Promise.all([
    'baseline-490.json','baseline-491.json','staged-491.json','activation-491.json','post-activation-491.json',
  ].map(async name=>JSON.parse(await readFile(new URL('../resume72-20261129/release/'+name,import.meta.url),'utf8'))));
  const replacement={name:'native72dedicatedr1/release-pins.mjs',bytes:34694,
    sha256:'5fedb62479dc1fcdb0b0eaffccbcf95fbe0b20b090130a8b62736990b34740f5',contentType:'application/javascript+module'};
  const inventorySha256='c852ff8dfd971c3cee45d995409a20fca5de3becd35c8aae49d63064f5fa540c';
  const runtimeSha256='8350ac8a572c0de42a66d33ce4fe873d3adc129cfe67d67d3815706b9f804ff9';
  const entrySha256='e2ec875958d25aac7d0eafc08cdedfc67f287c87b548c1b781e6201ed7e2b491';
  assert.equal(before.baseline.id,verified490.id);assert.equal(before.baseline.number,490);
  assert.equal(hash(JSON.stringify(before.inventory)),before.baseline.inventorySha256);
  assert.equal(staged.sourceCommit,'59b060a0d27d4ff0130617cad4098f4cc1c710d3');
  assert.equal(staged.baselineId,verified490.id);assert.equal(staged.baselineNumber,490);
  assert.equal(staged.baselineDeploymentId,verified490.deploymentId);
  assert.equal(staged.id,verified491.id);assert.equal(staged.number,491);
  assert.equal(staged.maximumBytes,66967960);assert.equal(staged.changedModules,1);assert.equal(staged.retainedModules,433);
  assert.deepEqual(staged.replacementPins,[replacement]);
  assert.deepEqual(after.inventory,before.inventory.map(pin=>pin.name===replacement.name?replacement:pin));
  assert.equal(after.inventory.length,434);assert.equal(new Set(after.inventory.map(pin=>pin.name)).size,434);
  assert.deepEqual(after.inventory.map(pin=>pin.name),before.inventory.map(pin=>pin.name));
  assert.equal(after.inventory.reduce((sum,pin)=>sum+pin.bytes,0),66959729);
  assert.equal(hash(JSON.stringify(after.inventory)),inventorySha256);
  assert.equal(hash(JSON.stringify(before.inventory.filter(pin=>pin.name!==replacement.name))),staged.retainedInventorySha256);
  assert.deepEqual(after.baseline,{id:verified491.id,number:491,mainModule:main,moduleCount:434,totalBytes:66959729,
    inventorySha256,configurationSha256:runtimeSha256,entrySha256});
  assert.equal(before.baseline.configurationSha256,runtimeSha256);assert.equal(before.baseline.entrySha256,entrySha256);
  assert.equal(after.inventory.find(pin=>pin.name===main).sha256,entrySha256);
  for(const [envelope,proof]of [[activation,activation.preActivationReadback],[post,post.postActivationReadback]]){
    assert.equal(envelope.activated,true);assert.equal(envelope.trafficPercent,100);assert.equal(envelope.deploymentId,verified491.deploymentId);
    assert.equal(proof.verified,true);assert.equal(proof.id,verified491.id);assert.equal(proof.version,491);
    assert.equal(proof.moduleCount,434);assert.equal(proof.totalBytes,66959729);assert.equal(proof.retainedModuleCount,433);
    assert.equal(proof.inventorySha256,inventorySha256);assert.equal(proof.runtimeSha256,runtimeSha256);
    assert.equal(proof.immutableResourcePinsVerified,39);assert.equal(staged.resources.length,39);
    assert.equal(proof.resourceSetSha256,staged.resourceSetSha256);
  }
  assert.equal(after.verifiedAt,post.postActivationReadback.verifiedAt);
});

for(const phase of ['staging','activation'])for(const timing of ['initial','after-resource-check']){
test('491 '+phase+' rejects a borrowed 490 deployment lease '+timing+' even with the correct active version',async()=>{
  const f=fixture(['native72dedicatedr1/release-pins.mjs'],verified491);
  if(phase==='activation'){
    f.staged=await stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan);f.requests.length=0;
  }
  if(timing==='initial')f.deploymentId=verified490.deploymentId;
  else f.afterRequest=request=>{if(request.path.includes('/values/'))f.deploymentId=verified490.deploymentId;};
  const error=phase==='activation'?/PUBLISH_LEASE_CHANGED/:timing==='initial'?/BASELINE_DEPLOYMENT_CHANGED/:/STAGING_LEASE_CHANGED/;
  await assert.rejects(()=>phase==='activation'?publish(f):stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),error);
  assert.equal(f.activeId,verified491.id,'a matching active version must not substitute for the exact deployment lease');
  assert.equal(f.patches,phase==='activation'?1:0);checkNoActivation(f);
  assert.ok(f.requests.every(request=>request.method==='GET'),'the failed phase must remain read-only');
  assert.equal(f.requests.filter(request=>request.path.includes('/values/')).length,timing==='initial'?0:f.plan.resources.length);
});
}

for(const verified of [verified489,verified490,verified491]){
const adjacent=verified===verified490?verified489:verified490;
test('verified baseline '+verified.number+' progresses to '+(verified.number+1)+' with full staging, activation and independent post-read proofs',async()=>{
  const target=verified.number>=490?'native72dedicatedr1/release-pins.mjs':'native74nextpairr1/release-pins.mjs';
  const f=fixture([target],verified),original=structuredClone(f.old);
  const start=digestStreams.length;
  f.staged=await stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan);
  assert.equal(digestStreams.length-start,434);
  assert.equal(f.staged.baselineId,verified.id);assert.equal(f.staged.baselineNumber,verified.number);
  assert.equal(f.staged.baselineDeploymentId,verified.deploymentId);assert.equal(f.staged.number,verified.number+1);
  assert.equal(f.staged.moduleCount,434);assert.equal(f.staged.changedModules,1);assert.equal(f.staged.retainedModules,433);
  assert.equal(f.staged.maximumBytes,66967960);assert.equal(f.staged.activated,false);
  assert.deepEqual(f.old,original);
  assert.equal(f.requests.filter(request=>request.path.endsWith('/content/v2')).length,1);
  assert.equal(f.requests.some(request=>request.query?.include==='modules'),false);
  assert.equal(f.requests.filter(request=>request.path.includes('/values/')).length,f.plan.resources.length);
  f.requests.length=0;
  const publication=await publish(f);
  assert.equal(publication.preActivationReadback.version,verified.number+1);assert.equal(publication.preActivationReadback.moduleCount,434);
  assert.equal(publication.preActivationReadback.retainedModuleCount,433);
  assert.equal(publication.preActivationReadback.immutableResourcePinsVerified,f.plan.resources.length);
  assert.equal(f.posts,1);assert.equal(publication.postActivationReadbackRequired,true);
  assert.ok(f.requests.some(request=>request.path.endsWith('/versions/'+verified.id)&&!request.query?.include),'omitted staged migration tag must be checked against the exact baseline');
  f.requests.length=0;
  const final=await verifyPublishedPinnedPresentation(f.cloudflare,'fixture-account',{staged:f.staged,deploymentId:publication.deploymentId});
  assert.equal(final.postActivationReadback.version,verified.number+1);assert.equal(final.postActivationReadback.verified,true);
  assert.equal(final.postActivationReadback.inventorySha256,f.staged.inventorySha256);
  assert.equal(f.requests.filter(request=>request.query?.include==='modules').length,1);assert.equal(f.posts,1);
});

test(verified.number+' plan rejects unknown and mixed identity/number/deployment triples before any request',async()=>{
  for(const change of [
    f=>{f.plan.baseline.id=otherId;},
    f=>{f.plan.baseline.number=verified.number-1;},
    f=>{f.plan.baseline.number=verified.number+1;},
    f=>{f.plan.deploymentId=baselineDeploymentId;},
    f=>{f.plan.deploymentId=otherId;},
    f=>{f.plan.baseline.id=baselineId;},
    f=>{f.plan.baseline.id=adjacent.id;},
    f=>{f.plan.deploymentId=adjacent.deploymentId;},
  ]){
    const f=fixture(undefined,verified);change(f);
    await assert.rejects(()=>stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan),/PUBLICATION_PLAN/);
    assert.equal(f.requests.length,0);assert.equal(f.patches,0);checkNoActivation(f);
  }
});

test(verified.number+' progression retains full module, runtime, KV, byte-budget and live-lease stage guards',async()=>{
  for(const change of [
    f=>{f.old.modules[20].content_base64=Buffer.from('changed retained body').toString('base64');},
    f=>{f.old.modules.pop();},
    f=>{f.old.bindings[1].text='runtime changed';},
    f=>{f.old.bindings.pop();},
    f=>{f.resources.delete(f.plan.resources[0].key);},
    f=>{f.plan.maximumBytes++;},
    f=>{f.activeId=baselineId;f.deploymentId=baselineDeploymentId;},
    f=>{f.old.number=488;},
  ]){
    const f=fixture(undefined,verified);change(f);
    await assert.rejects(()=>stagePinnedPresentationUpdate(f.cloudflare,'fixture-account',f.plan));
    assert.equal(f.patches,0);checkNoActivation(f);
  }
});

test(verified.number+' expected records reject mismatched ancestry, baseline reuse and non-forward version numbers',async()=>{
  for(const change of [
    f=>{f.staged.baselineNumber=488;},
    f=>{f.staged.baselineDeploymentId=baselineDeploymentId;},
    f=>{f.staged.baselineId=otherId;},
    f=>{f.staged.id=verified.id;},
    f=>{f.staged.number=verified.number;},
    f=>{f.staged.baselineNumber=adjacent.number;},
    f=>{f.staged.baselineDeploymentId=adjacent.deploymentId;},
  ]){
    const f=await stagedFixture(verified);change(f);
    await assert.rejects(()=>publish(f),/PUBLICATION_EXPECTED/);
    assert.equal(f.requests.length,0);checkNoActivation(f);
  }
});

test(verified.number+' activation retains full retained-body, configuration, resource and current-baseline checks',async()=>{
  for(const change of [
    f=>{f.candidate.modules[30].content_base64=Buffer.from('altered retained body').toString('base64');},
    f=>{f.candidate.observability.enabled=false;},
    f=>{f.resources.set(f.staged.resources[0].key,'corrupt resource');},
    f=>{f.staged.baselineId=baselineId;f.staged.baselineNumber=488;f.staged.baselineDeploymentId=baselineDeploymentId;},
  ]){
    const f=await stagedFixture(verified);change(f);
    await assert.rejects(()=>publish(f));checkNoActivation(f);
  }
});
}
