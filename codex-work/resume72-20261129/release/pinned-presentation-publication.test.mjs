// In-memory Cloudflare and KV only. No endpoint, real wallet or deployment is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PINNED_PUBLICATION_TARGETS, pinnedRuntimeConfiguration, createPinnedModulePatchStream, stagePinnedPresentationUpdate,
  verifyPinnedPresentation, publishVerifiedPinnedPresentation, verifyPublishedPinnedPresentation}
  from './pinned-presentation-publication.mjs';

const hash = value => createHash('sha256').update(value).digest('hex');
const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const baselineId = '476e7cda-998a-4623-85ee-05f8573819d4';
const baselineDeploymentId = '177cb820-60c8-4fac-8971-36e69c74b2ab';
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

function fixture(targets = PINNED_PUBLICATION_TARGETS.slice(0, 2)) {
  const names = [...PINNED_PUBLICATION_TARGETS, main,
    ...Array.from({length: 427}, (_, index) => 'retained/module-' + index + '.mjs')];
  const old = {id: baselineId, number: 488, main_module: main, migration_tag: 'local-demo-v1',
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
    deploymentId: baselineDeploymentId, maximumBytes: 66967960,
    baseline: {id: baselineId, number: 488, mainModule: main, moduleCount: 434,
      totalBytes: inventory.reduce((sum, item) => sum + item.bytes, 0),
      inventorySha256: hash(JSON.stringify(inventory)),
      configurationSha256: hash(canonical(pinnedRuntimeConfiguration(old))),
      entrySha256: inventory.find(item => item.name === main).sha256},
    replacements: targets.map((name, index) => {
      const source = 'export const changed = ' + index + '; // presentation-only fixture\n';
      return {name, source, bytes: Buffer.byteLength(source), sha256: hash(source),
        contentType: 'application/javascript+module', previous: inventory.find(item => item.name === name)};
    }), resources: resourcePins};
  const f = {old, plan, resources, requests: [], candidate: null, activeId: baselineId,
    deploymentId: baselineDeploymentId, latestId: baselineId, patches: 0, posts: 0,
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
      f.candidate = {...structuredClone(f.old), id: stagedId, number: 489, modules: structuredClone(body.modules)};
      delete f.candidate.migration_tag;
      f.latestId = stagedId; response = {success: true, result: {id: stagedId, number: 489}};
    } else if (request.method === 'POST') {
      f.posts++; f.activeId = stagedId; f.deploymentId = publishedId;
      f.candidate.migration_tag = f.old.migration_tag;
      response = {success: true, result: {id: publishedId}};
    } else if (request.path.endsWith('/deployments')) {
      response = {success: true, result: {deployments: [{id: f.deploymentId,
        versions: [{version_id: f.activeId, percentage: 100}]}]}};
    } else if (request.path.endsWith('/versions/latest')) {
      response = {success: true, result: {...metadata(f.candidate || f.old), id: f.latestId}};
    } else if (request.path.endsWith('/versions/' + baselineId)) {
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

async function stagedFixture() {
  const f = fixture(); f.staged = await stagePinnedPresentationUpdate(f.cloudflare, 'fixture-account', f.plan);
  f.requests.length = 0; return f;
}
const publish = f => publishVerifiedPinnedPresentation(f.cloudflare, 'fixture-account',
  {staged: f.staged, expectedDeploymentId: baselineDeploymentId});
const checkNoActivation = f => assert.equal(f.posts, 0, 'a failed precheck must prevent the deployment POST');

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
  f.beforeRequest = request => {if (request.query?.include === 'modules' && ++reads > 1) throw Error('SECOND_FULL_BUNDLE');};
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
