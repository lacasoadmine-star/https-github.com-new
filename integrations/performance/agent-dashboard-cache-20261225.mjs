// Cache only the reviewed, public Agent program after existing presentation.
// Every private panel, API, login, game, write and unknown revision passes through.
export const AGENT_SCRIPT = Object.freeze({
  path: '/assets/agent-reference-v2134.js',
  query: '?workspace=superwin-owner-20261218-r1',
  sha256: '8a18a444c285e2c1c60913b73ec3b3753152995561c642d5773abacdcefc0f92',
  bytes: 1276221,
  seconds: 60,
});

export function installAgentAssetCache(previous, options = {}) {
  const approved = options.approved || AGENT_SCRIPT;
  const now = options.now || Date.now;
  const expiresHeader = 'x-superwin-agent-program-expires';
  const hashHeader = 'x-superwin-agent-program-sha256';
  const cacheHeader = 'x-superwin-agent-program-cache';
  const etag = '"' + approved.sha256 + '"';
  function publicHeaders(response, remaining, state) {
    const headers = new Headers(response.headers);
    for (const name of ['content-encoding', 'content-length', 'last-modified', 'age']) headers.delete(name);
    headers.set('cache-control', 'public, max-age=' + remaining + ', must-revalidate');
    headers.set('etag', etag);
    headers.set(cacheHeader, state);
    headers.set('x-content-type-options', 'nosniff');
    return headers;
  }
  function deliver(response, request, remaining, state) {
    const headers = publicHeaders(response, remaining, state);
    const tags = (request.headers.get('if-none-match') || '').split(',').map(tag => tag.trim().replace(/^W\//, ''));
    if (tags.includes(etag) || tags.includes('*')) return new Response(null, {status: 304, headers});
    return new Response(response.body, {status: 200, headers});
  }
  function safe(response) {
    return response.status === 200 &&
      /^(?:application|text)\/javascript(?:;|$)/i.test(response.headers.get('content-type') || '') &&
      !response.headers.has('set-cookie') &&
      !response.headers.has('content-range') &&
      (response.headers.get('vary') || '').split(',').every(value => ['', 'accept-encoding'].includes(value.trim().toLowerCase()));
  }
  return {...previous, async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.protocol !== 'https:' ||
        !['agentsystem.superwinn.net', 'agent.superwinn.net'].includes(url.hostname) ||
        url.pathname !== approved.path || url.search !== approved.query ||
        request.headers.has('range') || request.headers.has('if-range')) {
      return previous.fetch(request, env, ctx);
    }
    let cache;
    try { cache = options.cache || (typeof caches === 'undefined' ? undefined : caches.default); } catch {}
    const keyUrl = new URL(url);
    keyUrl.searchParams.set('__sw_public_sha256', approved.sha256);
    const key = new Request(keyUrl, {method: 'GET'});
    const revalidate = /(?:^|,)\s*(?:no-cache|no-store|max-age\s*=\s*0)\b/i.test(request.headers.get('cache-control') || '') ||
      /no-cache/i.test(request.headers.get('pragma') || '');
    if (cache && !revalidate) {
      try {
        const hit = await cache.match(key);
        const remaining = hit && Math.floor((Number(hit.headers.get(expiresHeader)) - now()) / 1000);
        if (hit && safe(hit) && hit.headers.get(hashHeader) === approved.sha256 && remaining > 0 && remaining <= approved.seconds) {
          return deliver(hit, request, remaining, 'HIT');
        }
      } catch { /* Cache failures must not prevent Agent access. */ }
    }
    const response = await previous.fetch(request, env, ctx);
    if (!safe(response)) return response;
    try {
      const bytes = await response.clone().arrayBuffer();
      if (bytes.byteLength !== approved.bytes) return response;
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      const hash = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      if (hash !== approved.sha256) return response;
      const headers = publicHeaders(response, approved.seconds, 'MISS');
      headers.set(expiresHeader, String(now() + approved.seconds * 1000));
      headers.set(hashHeader, hash);
      const stored = new Response(bytes, {status: 200, headers});
      if (cache && ctx?.waitUntil) {
        try { ctx.waitUntil(Promise.resolve(cache.put(key, stored.clone())).catch(() => {})); } catch {}
      }
      return deliver(stored, request, approved.seconds, 'MISS');
    } catch { return response; }
  }};
}
