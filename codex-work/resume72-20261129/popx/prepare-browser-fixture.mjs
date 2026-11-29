// Offline package builder. Current public bytes are pinned before the browser
// may fetch them; all gameplay traffic is restricted to the .invalid origin.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { runPopXBrowserFixture } from './browser-fixture-runner.mjs';
import { runPopXAnimationProbe } from './browser-animation-probe.mjs';
import { FIXTURE_MODEL, FIXTURE_ORIGIN } from './browser-fixture-state.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const prefix = '/codex-work/resume72-20261129/popx/';
const hash = value => createHash('sha256').update(value).digest('hex');
const need = (ok, message) => { if (!ok) throw Error(message); };
const mime = name => name.endsWith('.css') ? 'text/css; charset=utf-8' : name.endsWith('.json') ? 'application/json; charset=utf-8' : name.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/javascript; charset=utf-8';

export async function preparePopXBrowserFixture(output, { mobilePresentationOnly = false, nativeAnimations = false } = {}) {
  const artFile = nativeAnimations ? 'native-animated-art.json' : 'native-art.json';
  const artBytes = await readFile(path.join(here, artFile)), art = JSON.parse(artBytes);
  const collection = JSON.parse(await readFile(path.join(here, 'asset-collection.json'), 'utf8'));
  const animationCollection = nativeAnimations ? JSON.parse(await readFile(path.join(here, 'animation-assets/manifest.json'), 'utf8')) : { assets: [] };
  need(art.schema === 'zplay/popx-native-art/v1' && collection.productionTransactions === 0 && collection.sourceScriptsIncluded === false, 'NATIVE_COLLECTION');
  const sources = {}, publicAssets = {}, sourcePins = [];
  function addSource(name, bytes, type = mime(name)) {
    need(name.startsWith('/codex-work/') && !name.split('/').includes('..'), 'SOURCE_PATH');
    const value = { body: bytes.toString('utf8'), bytes: bytes.length, sha256: hash(bytes), type };
    need(Buffer.from(value.body, 'utf8').equals(bytes), 'SOURCE_ENCODING'); sources[name] = value; sourcePins.push({ path: name, bytes: value.bytes, sha256: value.sha256, type });
  }
  async function visit(file) {
    file = path.resolve(file); need(file.startsWith(repo + path.sep), 'IMPORT_OUTSIDE_REPOSITORY');
    const name = '/' + path.relative(repo, file).split(path.sep).join('/'); if (sources[name]) return;
    const bytes = await readFile(file); addSource(name, bytes);
    if (file.endsWith('.mjs')) {
      for (const match of bytes.toString('utf8').matchAll(/(?:from\s*|import\s*)['"](\.[^'"]+)['"]/g)) await visit(path.resolve(path.dirname(file), match[1]));
    }
  }
  await visit(path.join(here, 'popx-app.mjs')); await visit(path.join(here, 'browser-fixture-state.mjs')); await visit(path.join(here, 'popx.css'));
  addSource(prefix + 'native-art.json', artBytes);
  for (const asset of art.assets) {
    const file = asset.file ?? asset.name;
    need(/^(assets|animation-assets)\/[A-Za-z0-9._-]+$/.test(file), 'ART_FILE:' + file);
    const pin = [...collection.assets, ...animationCollection.assets].find(item => item.file === file); need(pin && pin.bytes === asset.bytes && pin.sha256 === asset.sha256 && pin.status === 200, 'ART_COLLECTION_PIN:' + file);
    const bytes = await readFile(path.join(here, file)); need(bytes.length === pin.bytes && hash(bytes) === pin.sha256, 'LOCAL_ART_PIN:' + file);
    const url = new URL(pin.url); need(url.protocol === 'https:' && ['static.ssg-public.com', 'fonts.gstatic.com'].includes(url.hostname) && !url.username && !url.password && !url.hash, 'PUBLIC_ART_ORIGIN');
    publicAssets[prefix + file] = { file, url: url.href, bytes: pin.bytes, sha256: pin.sha256, type: asset.contentType ?? pin.mime ?? pin.type };
  }
  const host = { model: FIXTURE_MODEL, assetBaseURL: FIXTURE_ORIGIN + prefix, endpoints: { statePath: '/qa/state', actionPath: '/qa/action' }, pollMs: 5000,
    rules: ['Place a ticket before its shared round starts.', 'Each panel has its own stake and Auto cashout setting.', 'Use Cash out when the server makes it available.'] };
  const entryPath = prefix + 'browser-fixture.html';
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>PopX isolated controls fixture</title><link rel="stylesheet" href="' + prefix + 'popx.css"></head><body><main id="fixture-root"></main><script type="module">'
    + 'import {mountPopX} from "./popx-app.mjs";import {createBrowserFixture} from "./browser-fixture-state.mjs";'
    + 'window.__POPX_QA_FIXTURE__=createBrowserFixture();try{const manifest=await(await fetch("./native-art.json")).json();'
    + 'window.__POPX_QA__=await mountPopX({root:document.querySelector("#fixture-root"),host:' + JSON.stringify(host) + ',manifest});'
    + '}catch(error){window.__POPX_QA_ERROR__={message:error.message,code:error.code,stack:error.stack};}</script></body></html>';
  addSource(entryPath, Buffer.from(html));
  const data = { origin: FIXTURE_ORIGIN, entryPath, productionTransactions: 0, mobilePresentationOnly: mobilePresentationOnly === true, nativeAnimations: nativeAnimations === true, sources, sourcePins, publicAssets };
  const script = 'async({browser})=>{const run=' + runPopXBrowserFixture.toString()
    + ';const animationProbe=' + (nativeAnimations ? runPopXAnimationProbe.toString() : 'null')
    + ';return await run({browser},' + JSON.stringify(data) + ',animationProbe);}';
  const bytes = Buffer.byteLength(script); need(bytes <= 524288, 'FIXTURE_SCRIPT_BUDGET:' + bytes);
  await mkdir(output, { recursive: true }); await writeFile(path.join(output, 'popx-browser-fixture.js'), script);
  const report = { schema: 'zplay/popx-browser-preparation/v1', origin: FIXTURE_ORIGIN, productionTransactions: 0, sourceOnly: true, preparedAt: new Date().toISOString(),
    scriptBytes: bytes, scriptSha256: hash(script), maximumScriptBytes: 524288, mode: nativeAnimations ? 'native-animations' : mobilePresentationOnly ? 'mobile-presentation-only' : 'full-receipt-controls', sourcePins, assets: Object.values(publicAssets).map(pin => ({ ...pin })), nativeArt: { file: artFile, bytes: artBytes.length, sha256: hash(artBytes) }, status: 'PREPARED_NOT_BROWSER_ACCEPTED' };
  await writeFile(path.join(output, 'popx-browser-preparation.json'), JSON.stringify(report, null, 2) + '\n');
  return { ...report, sourcePins: sourcePins.length, assets: report.assets.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  need(process.argv[2], 'OUTPUT_DIRECTORY_REQUIRED'); console.log(JSON.stringify(await preparePopXBrowserFixture(path.resolve(process.argv[2]), { mobilePresentationOnly: process.argv.includes('--mobile-presentation-only'), nativeAnimations: process.argv.includes('--native-animations') }), null, 2));
}
