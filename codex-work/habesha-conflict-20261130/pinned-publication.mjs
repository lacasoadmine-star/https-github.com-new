/** Exact, bounded presentation-only publication from verified Player baselines.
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
// Add a baseline only after its independent post-activation readback succeeds.
// These identity/number/deployment triples are inseparable; recognizing an ID
// alone must never allow an arbitrary deployment or a future unverified number.
export const PINNED_PUBLICATION_BASELINES = Object.freeze([
  Object.freeze({id: 'f303409a-4dc2-4814-bbf0-01dee3d2861a', number: 493,
    deploymentId: '38d357cb-59a9-48c3-a310-fcdff6d8b27a'}),
  Object.freeze({id: 'ba7caabb-619d-4876-82c5-1f29abe7971d', number: 492,
    deploymentId: '7eda0c42-e8b1-4f16-8b81-8eeacaaed9f3'}),
  Object.freeze({id: '476e7cda-998a-4623-85ee-05f8573819d4', number: 488,
    deploymentId: '177cb820-60c8-4fac-8971-36e69c74b2ab'}),
  Object.freeze({id: 'c709dac6-bafb-4255-a665-74abc332ec37', number: 489,
    deploymentId: '908826dd-6ae5-4620-a2c3-0112ecf1b44b'}),
  Object.freeze({id: '4e121f6e-c168-4c2c-a311-15efa80b8ed2', number: 490,
    deploymentId: '6f767b5d-c33c-461a-8d32-e8149a182e9c'}),
  Object.freeze({id: 'f2144ab1-cb5d-4b67-9479-117ea1678291', number: 491,
    deploymentId: '1a4c08ea-13c9-4851-8c2f-d5c978569365'}),
]);
const publicationKnownBaseline = (id, number, deploymentId) => PINNED_PUBLICATION_BASELINES
  .some(baseline => baseline.id === id && baseline.number === number && baseline.deploymentId === deploymentId);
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

function publicationStreamingDigestAvailable() {
  if (typeof crypto.DigestStream !== 'function') throw Error('STREAMING_DIGEST_UNAVAILABLE');
}

/** Hash every module byte without allocating a complete decoded module or the
 * additional whole-input copy made by subtle.digest. Cloudflare DigestStream
 * retains no input; each awaited write applies backpressure to one <=48KiB
 * decoded chunk. This deliberately fails closed when the extension is absent.
 */
export async function hashPinnedModuleBase64(value) {
  publicationStreamingDigestAvailable();
  if (typeof value !== 'string' || value.length % 4 !== 0) throw Error('MODULE_BASE64_INVALID');
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const expectedBytes = value.length / 4 * 3 - padding;
  const stream = new crypto.DigestStream('SHA-256'), writer = stream.getWriter();
  // Abort may reject this promise before the error path reaches it.
  stream.digest.catch(() => {});
  let written = 0;
  try {
    for (let offset = 0; offset < value.length; offset += 65536) {
      const decoded = atob(value.slice(offset, offset + 65536));
      const chunk = new Uint8Array(decoded.length);
      for (let index = 0; index < decoded.length; index++) chunk[index] = decoded.charCodeAt(index);
      written += chunk.length;
      await writer.write(chunk);
    }
    if (written !== expectedBytes) throw Error('MODULE_BASE64_INVALID');
    await writer.close();
    const digest = new Uint8Array(await stream.digest);
    if (digest.byteLength !== 32) throw Error('MODULE_DIGEST_INVALID');
    return {bytes: written, sha256: Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')};
  } catch (error) {
    await writer.abort(error).catch(() => {});
    throw error;
  } finally { writer.releaseLock(); }
}

/** Hash a raw multipart view without copying it or retaining decoded chunks. */
export async function hashPinnedModuleBytes(value) {
  publicationStreamingDigestAvailable();
  if (!(value instanceof Uint8Array)) throw Error('MODULE_BYTES_INVALID');
  const stream = new crypto.DigestStream('SHA-256'), writer = stream.getWriter();
  stream.digest.catch(() => {});
  try {
    for (let offset = 0; offset < value.length; offset += 49152) await writer.write(value.subarray(offset, offset + 49152));
    await writer.close();
    const digest = new Uint8Array(await stream.digest);
    if (digest.byteLength !== 32) throw Error('MODULE_DIGEST_INVALID');
    return {bytes: value.length, sha256: Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('')};
  } catch (error) { await writer.abort(error).catch(() => {}); throw error; }
  finally { writer.releaseLock(); }
}

/** Parse the observed Cloudflare content/v2 multipart response without a text
 * conversion or body copies. Every module body is a subarray of the one raw
 * response buffer. Names/types are retained exactly for the inventory proof.
 * The active-only endpoint must be bracketed by baseline leases by its caller.
 */
export function parsePinnedWorkerMultipart(raw, {mainModule = PUBLICATION_MAIN, expectedModuleCount = PUBLICATION_MODULE_COUNT} = {}) {
  if (!(raw instanceof Uint8Array) || !Number.isSafeInteger(expectedModuleCount)
    || expectedModuleCount < 1 || expectedModuleCount > PUBLICATION_MODULE_COUNT
    || raw.byteLength > PUBLICATION_MAX_BYTES + PUBLICATION_MODULE_COUNT * 8192) throw Error('MULTIPART_INPUT_INVALID');
  const firstEnd = raw.indexOf(13);
  if (firstEnd < 3 || firstEnd > 72 || raw[firstEnd + 1] !== 10 || raw[0] !== 45 || raw[1] !== 45) throw Error('MULTIPART_BOUNDARY_INVALID');
  const boundary = String.fromCharCode(...raw.subarray(2, firstEnd));
  if (!/^[A-Za-z0-9'()+_,./:=?-]{1,70}$/.test(boundary)) throw Error('MULTIPART_BOUNDARY_INVALID');
  const marker = publicationEncoder.encode('\r\n--' + boundary), modules = [], names = new Set();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let cursor = firstEnd + 2, metadata = null;
  const delimiter = start => {
    for (let at = raw.indexOf(13, start); at >= 0; at = raw.indexOf(13, at + 1)) {
      let matched = true;
      for (let index = 1; index < marker.length; index++) if (raw[at + index] !== marker[index]) { matched = false; break; }
      if (!matched) continue;
      const after = at + marker.length;
      if ((raw[after] === 13 && raw[after + 1] === 10) || (raw[after] === 45 && raw[after + 1] === 45)) return at;
    }
    throw Error('MULTIPART_CLOSING_BOUNDARY_MISSING');
  };
  while (cursor < raw.length) {
    let headerEnd = -1;
    for (let at = cursor, limit = Math.min(raw.length - 3, cursor + 65536); at < limit; at++) {
      if (raw[at] === 13 && raw[at + 1] === 10 && raw[at + 2] === 13 && raw[at + 3] === 10) { headerEnd = at; break; }
    }
    if (headerEnd < 0) throw Error('MULTIPART_HEADERS_INVALID');
    const text = decoder.decode(raw.subarray(cursor, headerEnd));
    if (!/^[\x20-\x7e\r\n]+$/.test(text)) throw Error('MULTIPART_HEADERS_INVALID');
    const headers = new Map();
    for (const line of text.split('\r\n')) {
      const match = /^([A-Za-z0-9-]+):[ \t]*([^\r\n]*)$/.exec(line);
      if (!match || headers.has(match[1].toLowerCase())) throw Error('MULTIPART_HEADERS_INVALID');
      headers.set(match[1].toLowerCase(), match[2].trim());
    }
    const disposition = /^form-data;[ \t]*name="([^"\\\r\n]+)"(?:;[ \t]*filename="([^"\\\r\n]+)")?$/.exec(headers.get('content-disposition') || '');
    const type = headers.get('content-type');
    if (!disposition || !type || !/^[^\s/]+\/[^\s/]+(?:;[^\r\n]+)?$/.test(type)) throw Error('MULTIPART_PART_INVALID');
    const name = disposition[1];
    if (name.length > 1024 || (disposition[2] !== undefined && disposition[2] !== name)) throw Error('MULTIPART_FILENAME_MISMATCH');
    if (headers.has('content-transfer-encoding') && headers.get('content-transfer-encoding') !== 'binary') throw Error('MULTIPART_TRANSFER_ENCODING');
    if (names.has(name)) throw Error('MULTIPART_DUPLICATE_PART');
    names.add(name);
    const bodyStart = headerEnd + 4, bodyEnd = delimiter(bodyStart), body = raw.subarray(bodyStart, bodyEnd);
    if (headers.has('content-length') && headers.get('content-length') !== String(body.length)) throw Error('MULTIPART_LENGTH_MISMATCH');
    if (name === 'metadata' && type === 'application/json' && disposition[2] === undefined) {
      if (body.length > 65536) throw Error('MULTIPART_METADATA_INVALID');
      metadata = JSON.parse(decoder.decode(body));
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || metadata.main_module !== mainModule) throw Error('MULTIPART_METADATA_INVALID');
    } else {
      // This internal body view is encoded as JSON base64 only when uploaded.
      modules.push({name, content_type: type, content_base64: body});
      if (modules.length > expectedModuleCount) throw Error('MODULE_INVENTORY_MISMATCH');
    }
    cursor = bodyEnd + marker.length;
    if (raw[cursor] === 45 && raw[cursor + 1] === 45) {
      cursor += 2;
      if (raw[cursor] === 13 && raw[cursor + 1] === 10) cursor += 2;
      if (cursor !== raw.length) throw Error('MULTIPART_TRAILING_DATA');
      if (modules.length !== expectedModuleCount) throw Error('MODULE_INVENTORY_MISMATCH');
      return {modules, metadata, boundary, rawBytes: raw.byteLength};
    }
    cursor += 2;
  }
  throw Error('MULTIPART_CLOSING_BOUNDARY_MISSING');
}

function* publicationModuleBase64Fragments(value) {
  if (typeof value === 'string') {
    for (let offset = 0; offset < value.length; offset += 65536) yield value.slice(offset, offset + 65536);
  } else if (value instanceof Uint8Array) {
    // 49,152 is divisible by three, so only the final piece can have padding.
    // There is never a module-sized base64 string or decoded buffer.
    for (let offset = 0; offset < value.length; offset += 49152) {
      const end = Math.min(value.length, offset + 49152); let binary = '';
      for (let index = offset; index < end; index++) binary += String.fromCharCode(value[index]);
      yield btoa(binary);
    }
  } else throw Error('MODULE_BODY_MISSING');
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
            // Both JSON-read strings and raw multipart views were fully
            // SHA-checked before construction; encode only bounded fragments.
            yield (first ? '' : ',') + JSON.stringify(key) + ':"';
            first = false;
            yield* publicationModuleBase64Fragments(value);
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
    || !publicationKnownBaseline(plan.baseline?.id, plan.baseline?.number, plan.deploymentId)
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
    || !PUBLICATION_UUID.test(expected.id || '') || expected.id === expected.baselineId
    || !publicationKnownBaseline(expected.baselineId, expected.baselineNumber, expected.baselineDeploymentId)
    || !Number.isSafeInteger(expected.number) || expected.number <= expected.baselineNumber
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

async function publicationInventory(version, {releaseBodies = false} = {}) {
  if (!Array.isArray(version.modules) || version.modules.length !== PUBLICATION_MODULE_COUNT
    || new Set(version.modules.map(item => item.name)).size !== PUBLICATION_MODULE_COUNT) throw Error('MODULE_INVENTORY_MISMATCH');
  const inventory = [];
  for (const module of version.modules) {
    if (typeof module.name !== 'string' || typeof module.content_type !== 'string'
      || (typeof module.content_base64 !== 'string' && !(module.content_base64 instanceof Uint8Array))) throw Error('MODULE_BODY_MISSING');
    const {bytes, sha256} = typeof module.content_base64 === 'string'
      ? await hashPinnedModuleBase64(module.content_base64) : await hashPinnedModuleBytes(module.content_base64);
    inventory.push({name: module.name, bytes, sha256, contentType: module.content_type});
    // Staging must retain exact source bodies for its complete streamed PATCH.
    // Verification-only calls need only the proven inventory after hashing.
    if (releaseBodies) module.content_base64 = null;
  }
  if (releaseBodies) version.modules.length = 0;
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
  publicationStreamingDigestAvailable();
  const paths = publicationPaths(accountId), targets = publicationTargets(plan.replacements);
  const resources = publicationResources(plan.resources);
  if (!publicationTraffic(await publicationCurrent(cloudflare, paths), plan.deploymentId, plan.baseline.id)) {
    throw Error('BASELINE_DEPLOYMENT_CHANGED');
  }
  // Metadata is version-addressed. The raw content endpoint is active-only,
  // so its complete inventory is checked against this exact baseline and its
  // acquisition is bracketed by current/latest deployment leases.
  const old = publicationResult(await cloudflare.request({method: 'GET', path: paths.versions + plan.baseline.id}), 'BASELINE');
  publicationMetadata(old, plan.baseline);
  const configurationSha256 = await publicationHashValue(pinnedRuntimeConfiguration(old));
  if (configurationSha256 !== plan.baseline.configurationSha256) throw Error('BASELINE_RUNTIME_CHANGED');
  const initialLatest = await publicationLatest(cloudflare, paths);
  if (initialLatest.id !== old.id || await publicationHashValue(pinnedRuntimeConfiguration(initialLatest)) !== configurationSha256) {
    throw Error('BASELINE_LATEST_CHANGED');
  }
  publicationMetadata(initialLatest, plan.baseline);
  let raw = await cloudflare.request({method: 'GET', path: paths.root + '/workers/scripts/superwin-player/content/v2'});
  old.modules = parsePinnedWorkerMultipart(raw, {mainModule: old.main_module}).modules;
  // Only the part views own the response now. The upload stream releases each
  // view and finally the backing buffer before an API response is processed.
  raw = null;
  const before = await publicationInventory(old);
  if (before.totalBytes !== plan.baseline.totalBytes || before.inventorySha256 !== plan.baseline.inventorySha256
    || before.inventory.find(item => item.name === PUBLICATION_MAIN)?.sha256 !== plan.baseline.entrySha256) {
    throw Error('BASELINE_INVENTORY_CHANGED');
  }
  const latest = await publicationLatest(cloudflare, paths);
  if (latest.id !== old.id || await publicationHashValue(pinnedRuntimeConfiguration(latest)) !== configurationSha256
    || !publicationTraffic(await publicationCurrent(cloudflare, paths), plan.deploymentId, old.id)) {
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
  publicationStreamingDigestAvailable();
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
  const snapshot = await publicationInventory(version, {releaseBodies: true}), targets = publicationTargets(expected.replacementPins);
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
