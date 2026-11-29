import { modelIdentity } from './shared-round-contract.mjs';

const json = value => JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
/** Source-only packaging boundary. Explicit host config is mandatory. */
export function renderPopXPage({ host, basePath = '/codex-work/resume72-20261129/popx/', fixture = false }) {
  modelIdentity(host?.model);
  const origin = new URL(host.assetBaseURL).origin;
  if (!basePath.startsWith('/') || basePath.startsWith('//') || !basePath.endsWith('/') || /[<>"'\\]/.test(basePath)) throw Error('POPX_PAGE_PATH');
  if (fixture && !new URL(origin).hostname.endsWith('.invalid')) throw Error('POPX_FIXTURE_REQUIRES_INVALID_ORIGIN');
  if (!host.endpoints?.statePath || !host.endpoints?.actionPath) throw Error('POPX_PAGE_ENDPOINTS_REQUIRED');
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>PopX · ZPLAY</title><link rel="stylesheet" href="${basePath}popx.css"></head><body><main id="popx-root"></main>${fixture ? '<div style="position:fixed;z-index:20;bottom:0;left:0;font:9px sans-serif;background:#171225;color:#efcf82;padding:2px 4px;pointer-events:none">INTERNAL FIXTURE · VIRTUAL BALANCE</div>' : ''}<script type="module">import {mountPopX} from ${json(basePath + 'popx-app.mjs')};const host=${json(host)};const response=await fetch(${json(basePath + 'native-art.json')},{cache:'no-store'});if(!response.ok)throw Error('POPX_ART_MANIFEST_HTTP');const manifest=await response.json();globalThis.__POPX_VIEW__=await mountPopX({root:document.querySelector('#popx-root'),host,manifest});</script></body></html>`;
}
