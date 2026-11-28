/** Exact, bounded presentation-only publication for the recovered Player488.
 * Importing this module performs no I/O. Call staging, activation and final
 * readback separately so one connector invocation reads one full bundle only.
 * It never uploads KV, changes account/wallet APIs or changes runtime settings.
 */
export const PINNED_PUBLICATION_TARGETS = Object.freeze([
  'native72dedicatedr1/handler.mjs',
  'native72dedicatedr1/release-pins.mjs',
  'native74nextpairr1/handler.mjs',
  'native74nextpairr1/release-pins.mjs',
  'native72mh40r3/entry.mjs',
  'native72deluxefix20261121/entry.mjs',
]);
const PUBLICATION_BASELINE_ID = '476e7cda-998a-4623-85ee-05f8573819d4';
const PUBLICATION_DEPLOYMENT_ID = '177cb820-60c8-4fac-8971-36e69c74b2ab';
const PUBLICATION_MAIN = 'requested82pairr1/entry.mjs';
const PUBLICATION_MODULE_COUNT = 434;
// Stay within the exact byte budget of the currently accepted live version.
// The account's reported uncompressed limit is lower than the generic limit.
const PUBLICATION_MAX_BYTES = 66967960;
const PUBLICATION_SHA = /^[a-f0-9]{64}$/;
const PUBLICATION_UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const publicationEncoder = new TextEncoder();
const publicationCanonical = value => JSON.stringify(value, (_, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
const publicationSort = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
const publicationHash = async bytes => Array.from(new Uint8Array(
  await crypto.subtle.digest('SHA-256', bytes)), n => n.toString(16).padStart(2, '0')).join('');
const publicationHashValue = value => publicationHash(publicationEncoder.encode(publicationCanonical(value)));

function publicationDecodeBase64(value) {
  // Uint8Array.from(string, mapper) first collects the string iterator into a
  // large list. Decode bounded chunks directly into the final byte buffer.
  if (value.length % 4 !== 0) throw Error('MODULE_BASE64_INVALID');
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array(value.length / 4 * 3 - padding);
  let written = 0;
  for (let offset = 0; offset < value.length; offset += 65536) {
    const decoded = atob(value.slice(offset, offset + 65536));
    for (let index = 0; index < decoded.length; index++) bytes[written++] = decoded.charCodeAt(index);
  }
  if (written !== bytes.length) throw Error('MODULE_BASE64_INVALID');
  return bytes;
}

/** Serialize the complete modules array without another bundle-sized JSON
 * string. The already-verified response array is consumed and released as its
 * bytes are pulled. Call only after every precheck; construction itself is lazy.
 * Metadata keys and all unselected module bodies retain their exact values.
 */
export function createPinnedModulePatchStream({mainModule, modules, replacements, annotations}) {
  const release = () => { modules.fill(null); replacements.clear(); };
  function* fragments() {
    try {
      yield '{"main_module":' + JSON.stringify(mainModule) + ',"modules":[';
      for (let index = 0; index < modules.length; index++) {
        let module = replacements.get(modules[index].name) || modules[index];
        const name = module.name;
        yield index ? ',{' : '{';
        let first = true;
        for (const key of Object.keys(module)) {
          const value = module[key];
          if (key === 'content_base64') {
            // Base64 needs no JSON escaping. It was decoded and SHA-checked
            // before this stream was built; do not copy its entire string.
            yield (first ? '' : ',') + JSON.stringify(key) + ':"';
            first = false;
            for (let offset = 0; offset < value.length; offset += 65536) yield value.slice(offset, offset + 65536);
            yield '"';
          } else {
            const encoded = JSON.stringify(value);
            if (encoded === undefined) continue;
            yield (first ? '' : ',') + JSON.stringify(key) + ':' + encoded;
            first = false;
          }
        }
        yield '}';
        modules[index] = null; replacements.delete(name); module = null;
      }
      yield '],"annotations":' + JSON.stringify(annotations) + '}';
    } finally { release(); }
  }
  const iterator = fragments();
  return new ReadableStream({
    pull(controller) {
      try {
        const next = iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(publicationEncoder.encode(next.value));
      } catch (error) { release(); controller.error(error); }
    },
    cancel() { iterator.return(); release(); },
  }, {highWaterMark: 0});
}

// Use this same exported normalizer when preparing the plan. Additional
// presentation changes must preserve observability and tail/log configuration.
export function pinnedRuntimeConfiguration(value) {
  return Object.fromEntries([
    'assets', 'bindings', 'cache_options', 'compatibility_date', 'compatibility_flags',
    'containers', 'exports', 'limits', 'logpush', 'observability', 'package_dependencies',
    'placement', 'tags', 'tail_consumers', 'usage_model',
  ].map(key => [key,
    key === 'bindings' ? [...(value[key] || [])].sort(publicationSort)
      : ['compatibility_flags', 'containers'].includes(key) ? value[key] || []
        : value[key] ?? null]));
}

function publicationResult(response, label) {
  if (response?.success !== true || response.isError === true || !response.result) {
    throw Error(label + '_RESPONSE');
  }
  return response.result;
}

function publicationPaths(accountId) {
  if (typeof accountId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(accountId)) throw Error('PUBLICATION_ACCOUNT');
  const root = '/accounts/' + accountId;
  return {root, versions: root + '/workers/workers/superwin-player/versions/',
    deployments: root + '/workers/scripts/superwin-player/deployments'};
}

function publicationPin(pin) {
  return pin && typeof pin.name === 'string' && PUBLICATION_SHA.test(pin.sha256 || '')
    && Number.isSafeInteger(pin.bytes) && pin.bytes > 0
    && pin.contentType === 'application/javascript+module';
}

function publicationResources(resources) {
  if (!Array.isArray(resources) || resources.length < 1 || resources.length > 4096
    || new Set(resources.map(item => item?.key)).size !== resources.length
    || resources.some(item => !item || typeof item.name !== 'string' || !item.name || item.name.length > 256
      || !PUBLICATION_SHA.test(item.sha256 || '') || !Number.isSafeInteger(item.bytes)
      || item.bytes < 1 || item.bytes > 25 * 1024 * 1024
      || typeof item.key !== 'string'
      || !/^native72\/[a-z0-9][a-z0-9_-]{0,127}\/[a-f0-9]{64}$/.test(item.key)
      || !item.key.endsWith('/' + item.sha256))) throw Error('PUBLICATION_RESOURCES');
  return resources.map(({name, key, bytes, sha256}) => ({name, key, bytes, sha256}))
    .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

function publicationTargets(replacements) {
  if (!Array.isArray(replacements) || replacements.length < 1
    || replacements.length > PINNED_PUBLICATION_TARGETS.length
    || new Set(replacements.map(item => item?.name)).size !== replacements.length
    || replacements.some(item => !publicationPin(item) || !PINNED_PUBLICATION_TARGETS.includes(item.name))) {
    throw Error('PUBLICATION_TARGETS');
  }
  return replacements.map(item => item.name);
}

function publicationPlan(plan) {
  if (plan?.schema !== 'zplay/resume72-pinned-update/v1'
    || !/^[a-f0-9]{40}$/.test(plan.sourceCommit || '')
    || plan.deploymentId !== PUBLICATION_DEPLOYMENT_ID
    || plan.baseline?.id !== PUBLICATION_BASELINE_ID || plan.baseline.number !== 488
    || plan.baseline.mainModule !== PUBLICATION_MAIN || plan.baseline.moduleCount !== PUBLICATION_MODULE_COUNT
    || !Number.isSafeInteger(plan.baseline.totalBytes) || plan.baseline.totalBytes < 1
    || plan.baseline.totalBytes > PUBLICATION_MAX_BYTES || plan.maximumBytes !== PUBLICATION_MAX_BYTES
    || !PUBLICATION_SHA.test(plan.baseline.inventorySha256 || '')
    || !PUBLICATION_SHA.test(plan.baseline.configurationSha256 || '')
    || !PUBLICATION_SHA.test(plan.baseline.entrySha256 || '')) throw Error('PUBLICATION_PLAN');
  publicationTargets(plan.replacements);
  if (plan.replacements.some(item => typeof item.source !== 'string' || !publicationPin(item.previous)
    || item.previous.name !== item.name || item.sha256 === item.previous.sha256)) throw Error('PUBLICATION_REPLACEMENTS');
  publicationResources(plan.resources);
}

function publicationExpected(expected) {
  if (expected?.schema !== 'zplay/resume72-pinned-staged/v1'
    || !/^[a-f0-9]{40}$/.test(expected.sourceCommit || '')
    || !PUBLICATION_UUID.test(expected.id || '') || expected.id === PUBLICATION_BASELINE_ID
    || expected.baselineId !== PUBLICATION_BASELINE_ID || expected.baselineNumber !== 488
    || expected.baselineDeploymentId !== PUBLICATION_DEPLOYMENT_ID
    || !Number.isSafeInteger(expected.number) || expected.number <= 488
    || expected.mainModule !== PUBLICATION_MAIN || expected.moduleCount !== PUBLICATION_MODULE_COUNT
    || expected.maximumBytes !== PUBLICATION_MAX_BYTES || !Number.isSafeInteger(expected.totalBytes)
    || expected.totalBytes < 1 || expected.totalBytes > PUBLICATION_MAX_BYTES
    || typeof expected.namespaceId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(expected.namespaceId)
    || !['inventorySha256', 'retainedInventorySha256', 'configurationSha256', 'entrySha256', 'resourceSetSha256']
      .every(key => PUBLICATION_SHA.test(expected[key] || ''))
    || ![false, true].includes(expected.activated) || expected.fullReadbackRequired !== true) throw Error('PUBLICATION_EXPECTED');
  const names = publicationTargets(expected.replacementPins);
  if (expected.changedModules !== names.length || expected.retainedModules !== PUBLICATION_MODULE_COUNT - names.length) {
    throw Error('PUBLICATION_COUNTS');
  }
  publicationResources(expected.resources);
}

function publicationMetadata(version, {id, number, staged = false}) {
  if (version.id !== id || version.number !== number || version.main_module !== PUBLICATION_MAIN
    || !Array.isArray(version.bindings) || version.bindings.length !== 18
    || new Set(version.bindings.map(item => item.name)).size !== 18
    || version.exports?.LocalDemoWallet?.storage !== 'sqlite'
    || version.exports?.NativeGameResources?.storage !== 'sqlite') throw Error('VERSION_METADATA_MISMATCH');
  if (version.migrations && Object.keys(version.migrations).length) throw Error('VERSION_MIGRATION_MISMATCH');
  if (version.migration_tag !== 'local-demo-v1' && (!staged || version.migration_tag != null)) {
    throw Error('VERSION_MIGRATION_MISMATCH');
  }
}

async function publicationInventory(version) {
  if (!Array.isArray(version.modules) || version.modules.length !== PUBLICATION_MODULE_COUNT
    || new Set(version.modules.map(item => item.name)).size !== PUBLICATION_MODULE_COUNT) throw Error('MODULE_INVENTORY_MISMATCH');
  const inventory = [];
  for (const module of version.modules) {
    if (typeof module.name !== 'string' || typeof module.content_type !== 'string'
      || typeof module.content_base64 !== 'string') throw Error('MODULE_BODY_MISSING');
    const bytes = publicationDecodeBase64(module.content_base64);
    inventory.push({name: module.name, bytes: bytes.length, sha256: await publicationHash(bytes), contentType: module.content_type});
  }
  inventory.sort(publicationSort);
  return {inventory, totalBytes: inventory.reduce((sum, item) => sum + item.bytes, 0),
    // Field ordering matches the existing retained inventory format.
    inventorySha256: await publicationHash(publicationEncoder.encode(JSON.stringify(inventory)))};
}

async function publicationCurrent(cloudflare, paths) {
  return publicationResult(await cloudflare.request({method: 'GET', path: paths.deployments,
    query: {per_page: 1}}), 'DEPLOYMENTS').deployments?.[0];
}

function publicationTraffic(current, deploymentId, versionId) {
  return current?.id === deploymentId && current.versions?.length === 1
    && current.versions[0].version_id === versionId && current.versions[0].percentage === 100;
}

async function publicationLatest(cloudflare, paths) {
  return publicationResult(await cloudflare.request({method: 'GET', path: paths.versions + 'latest'}), 'LATEST');
}

async function publicationReadResources(cloudflare, paths, namespaceId, resources) {
  for (const pin of resources) {
    const raw = await cloudflare.request({method: 'GET', path: paths.root
      + '/storage/kv/namespaces/' + namespaceId + '/values/' + pin.key});
    const bytes = typeof raw === 'string' ? publicationEncoder.encode(raw)
      : raw instanceof Uint8Array ? raw : raw instanceof ArrayBuffer ? new Uint8Array(raw) : null;
    if (!bytes || bytes.byteLength !== pin.bytes || await publicationHash(bytes) !== pin.sha256) {
      throw Error('RESOURCE_PIN_MISMATCH:' + pin.name);
    }
  }
}

/** Stage a version only after exact baseline/runtime/KV verification. No traffic activation. */
export async function stagePinnedPresentationUpdate(cloudflare, accountId, plan) {
  publicationPlan(plan);
  const paths = publicationPaths(accountId), targets = publicationTargets(plan.replacements);
  const resources = publicationResources(plan.resources);
  if (!publicationTraffic(await publicationCurrent(cloudflare, paths), plan.deploymentId, plan.baseline.id)) {
    throw Error('BASELINE_DEPLOYMENT_CHANGED');
  }
  const old = publicationResult(await cloudflare.request({method: 'GET', path: paths.versions + plan.baseline.id,
    query: {include: 'modules'}}), 'BASELINE');
  publicationMetadata(old, plan.baseline);
  const configurationSha256 = await publicationHashValue(pinnedRuntimeConfiguration(old));
  if (configurationSha256 !== plan.baseline.configurationSha256) throw Error('BASELINE_RUNTIME_CHANGED');
  const before = await publicationInventory(old);
  if (before.totalBytes !== plan.baseline.totalBytes || before.inventorySha256 !== plan.baseline.inventorySha256
    || before.inventory.find(item => item.name === PUBLICATION_MAIN)?.sha256 !== plan.baseline.entrySha256) {
    throw Error('BASELINE_INVENTORY_CHANGED');
  }
  const latest = await publicationLatest(cloudflare, paths);
  if (latest.id !== old.id || await publicationHashValue(pinnedRuntimeConfiguration(latest)) !== configurationSha256) {
    throw Error('BASELINE_LATEST_CHANGED');
  }
  publicationMetadata(latest, plan.baseline);
  const encoded = new Map(), replacementPins = [];
  for (const replacement of plan.replacements) {
    const previous = before.inventory.find(item => item.name === replacement.name);
    const bytes = publicationEncoder.encode(replacement.source);
    if (publicationCanonical(previous) !== publicationCanonical(replacement.previous)
      || bytes.length !== replacement.bytes || await publicationHash(bytes) !== replacement.sha256) {
      throw Error('REPLACEMENT_PIN_MISMATCH');
    }
    let raw = ''; for (const byte of bytes) raw += String.fromCharCode(byte);
    encoded.set(replacement.name, {...old.modules.find(item => item.name === replacement.name), content_base64: btoa(raw)});
    replacementPins.push({name: replacement.name, bytes: replacement.bytes, sha256: replacement.sha256, contentType: replacement.contentType});
  }
  const nextInventory = before.inventory.map(item => replacementPins.find(pin => pin.name === item.name) || item);
  const totalBytes = nextInventory.reduce((sum, item) => sum + item.bytes, 0);
  if (totalBytes > plan.maximumBytes) throw Error('PUBLICATION_SIZE_LIMIT');
  const namespaceId = old.bindings.find(item => item.name === 'SSG_OFFICIAL_REFERENCES' && item.type === 'kv_namespace')?.namespace_id;
  if (typeof namespaceId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(namespaceId)) throw Error('PUBLICATION_NAMESPACE');
  await publicationReadResources(cloudflare, paths, namespaceId, resources);
  const finalLatest = await publicationLatest(cloudflare, paths);
  if (!publicationTraffic(await publicationCurrent(cloudflare, paths), plan.deploymentId, old.id)
    || finalLatest.id !== old.id || await publicationHashValue(pinnedRuntimeConfiguration(finalLatest)) !== configurationSha256) {
    throw Error('STAGING_LEASE_CHANGED');
  }
  const body = createPinnedModulePatchStream({mainModule: old.main_module, modules: old.modules, replacements: encoded,
    annotations: {'workers/message': 'Resume existing isolated game presentations; source ' + plan.sourceCommit
      + '; exactly ' + targets.length + ' pinned modules changed; runtime and remaining modules retained',
    'workers/tag': 'resume72-presentation-20261129'}});
  const staged = publicationResult(await cloudflare.request({method: 'PATCH', path: paths.versions + 'latest',
    query: {deploy: false}, contentType: 'application/merge-patch+json', body}), 'STAGING');
  if (!PUBLICATION_UUID.test(staged.id || '') || staged.id === old.id
    || !Number.isSafeInteger(staged.number) || staged.number <= old.number) throw Error('STAGING_NOT_ACKNOWLEDGED');
  return {schema: 'zplay/resume72-pinned-staged/v1', sourceCommit: plan.sourceCommit,
    baselineId: old.id, baselineNumber: old.number, baselineDeploymentId: plan.deploymentId,
    id: staged.id, number: staged.number, mainModule: old.main_module, moduleCount: PUBLICATION_MODULE_COUNT,
    changedModules: targets.length, retainedModules: PUBLICATION_MODULE_COUNT - targets.length,
    totalBytes, maximumBytes: plan.maximumBytes, configurationSha256,
    inventorySha256: await publicationHash(publicationEncoder.encode(JSON.stringify(nextInventory))),
    retainedInventorySha256: await publicationHash(publicationEncoder.encode(JSON.stringify(before.inventory.filter(item => !targets.includes(item.name))))),
    entrySha256: plan.baseline.entrySha256, namespaceId, replacementPins, resources,
    resourceSetSha256: await publicationHashValue(resources), fullReadbackRequired: true, activated: false};
}

/** One full module response; other version lookups are metadata only. */
export async function verifyPinnedPresentation(cloudflare, accountId, expected) {
  publicationExpected(expected);
  const paths = publicationPaths(accountId), resources = publicationResources(expected.resources);
  if (await publicationHashValue(resources) !== expected.resourceSetSha256) throw Error('RESOURCE_SET_CHANGED');
  const version = publicationResult(await cloudflare.request({method: 'GET', path: paths.versions + expected.id,
    query: {include: 'modules'}}), 'VERSION');
  publicationMetadata(version, {id: expected.id, number: expected.number, staged: expected.activated === false});
  if (version.migration_tag == null) {
    const baseline = publicationResult(await cloudflare.request({method: 'GET', path: paths.versions + expected.baselineId}), 'BASELINE');
    publicationMetadata(baseline, {id: expected.baselineId, number: expected.baselineNumber});
    if (await publicationHashValue(pinnedRuntimeConfiguration(baseline)) !== expected.configurationSha256) throw Error('BASELINE_RUNTIME_CHANGED');
  }
  if (await publicationHashValue(pinnedRuntimeConfiguration(version)) !== expected.configurationSha256) throw Error('RUNTIME_CHANGED');
  const snapshot = await publicationInventory(version), targets = publicationTargets(expected.replacementPins);
  if (snapshot.inventorySha256 !== expected.inventorySha256 || snapshot.totalBytes !== expected.totalBytes
    || snapshot.inventory.find(item => item.name === PUBLICATION_MAIN)?.sha256 !== expected.entrySha256) throw Error('MODULE_INVENTORY_MISMATCH');
  for (const pin of expected.replacementPins) {
    if (publicationCanonical(snapshot.inventory.find(item => item.name === pin.name)) !== publicationCanonical(pin)) throw Error('OWNED_MODULE_PIN');
  }
  const retained = snapshot.inventory.filter(item => !targets.includes(item.name));
  if (await publicationHash(publicationEncoder.encode(JSON.stringify(retained))) !== expected.retainedInventorySha256) throw Error('RETAINED_MODULE_CHANGED');
  const namespaceId = version.bindings.find(item => item.name === 'SSG_OFFICIAL_REFERENCES' && item.type === 'kv_namespace')?.namespace_id;
  if (namespaceId !== expected.namespaceId) throw Error('PUBLICATION_NAMESPACE_CHANGED');
  await publicationReadResources(cloudflare, paths, namespaceId, resources);
  return {verified: true, verifiedAt: new Date().toISOString(), id: version.id, version: version.number,
    moduleCount: PUBLICATION_MODULE_COUNT, totalBytes: snapshot.totalBytes, retainedModuleCount: retained.length,
    runtimeSha256: expected.configurationSha256, inventorySha256: expected.inventorySha256,
    immutableResourcePinsVerified: resources.length, resourceSetSha256: expected.resourceSetSha256};
}

/** Full verification and activation are inseparable inside one connector call. */
export async function publishVerifiedPinnedPresentation(cloudflare, accountId, {staged, expectedDeploymentId} = {}) {
  publicationExpected(staged);
  if (staged.activated !== false || expectedDeploymentId !== staged.baselineDeploymentId) throw Error('PUBLISH_INPUT');
  const paths = publicationPaths(accountId);
  const lease = async () => {
    const current = await publicationCurrent(cloudflare, paths), latest = await publicationLatest(cloudflare, paths);
    if (!publicationTraffic(current, expectedDeploymentId, staged.baselineId) || latest.id !== staged.id) {
      throw Error('PUBLISH_LEASE_CHANGED');
    }
  };
  await lease();
  const proof = await verifyPinnedPresentation(cloudflare, accountId, staged);
  await lease();
  const activation = publicationResult(await cloudflare.request({method: 'POST', path: paths.deployments,
    body: {strategy: 'percentage', versions: [{version_id: staged.id, percentage: 100}]}}), 'ACTIVATION');
  if (!PUBLICATION_UUID.test(activation.id || '') || activation.id === expectedDeploymentId) throw Error('ACTIVATION_NOT_ACKNOWLEDGED');
  const after = await publicationCurrent(cloudflare, paths);
  if (!publicationTraffic(after, activation.id, staged.id)) throw Error('ACTUAL_TRAFFIC_CHANGED');
  return {preActivationReadback: proof, postActivationReadbackRequired: true,
    deploymentId: after.id, trafficPercent: 100, activated: true};
}

/** Run in a fresh connector invocation after activation, never folded into publish. */
export async function verifyPublishedPinnedPresentation(cloudflare, accountId, {staged, deploymentId} = {}) {
  publicationExpected(staged);
  if (!PUBLICATION_UUID.test(deploymentId || '') || deploymentId === staged.baselineDeploymentId) throw Error('POSTCHECK_INPUT');
  const paths = publicationPaths(accountId);
  if (!publicationTraffic(await publicationCurrent(cloudflare, paths), deploymentId, staged.id)) throw Error('ACTUAL_TRAFFIC_CHANGED');
  const proof = await verifyPinnedPresentation(cloudflare, accountId, {...staged, activated: true});
  if (!publicationTraffic(await publicationCurrent(cloudflare, paths), deploymentId, staged.id)) throw Error('ACTUAL_TRAFFIC_CHANGED');
  return {postActivationReadback: proof, deploymentId, trafficPercent: 100, activated: true};
}
