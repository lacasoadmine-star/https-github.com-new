import { PROTOCOL, HASH, fail } from './shared-round-contract.mjs';

/** Explicit endpoints only: this module does not enable a dormant live route. */
export function createPopXTransport({ statePath, actionPath, origin = globalThis.location?.origin, fetcher = globalThis.fetch, timeoutMs = 20000, maximumBytes = 131072 } = {}) {
  let base;
  try { base = new URL(origin); } catch { throw fail('POPX_TRANSPORT_ORIGIN'); }
  if (!['https:', 'http:'].includes(base.protocol) || base.origin !== origin || typeof fetcher !== 'function' || !Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000 || !Number.isSafeInteger(maximumBytes) || maximumBytes < 1024 || maximumBytes > 1048576) throw fail('POPX_TRANSPORT_CONFIG');
  function path(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) throw fail('POPX_TRANSPORT_PATH');
    const url = new URL(value, origin);
    if (url.origin !== origin || url.hash || url.username || url.password) throw fail('POPX_TRANSPORT_PATH');
    return url.href;
  }
  const stateURL = path(statePath), actionURL = path(actionPath);
  async function body(response) {
    if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') ?? '')) throw fail('POPX_RESPONSE_TYPE');
    const announced = Number(response.headers.get('content-length'));
    if (announced > maximumBytes) throw fail('POPX_RESPONSE_SIZE');
    if (!response.body?.getReader) throw fail('POPX_RESPONSE_BODY');
    const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
    let length = 0, text = '';
    try {
      while (true) {
        const next = await reader.read(); if (next.done) break;
        length += next.value.byteLength;
        if (length > maximumBytes) throw fail('POPX_RESPONSE_SIZE');
        text += decoder.decode(next.value, { stream: true });
      }
      text += decoder.decode();
      try { return JSON.parse(text); } catch { throw fail('POPX_RESPONSE_JSON'); }
    } catch (error) { await reader.cancel().catch(() => {}); throw error; }
    finally { reader.releaseLock(); }
  }
  async function request(url, command, sessionId) {
    if (sessionId !== null && !HASH.test(sessionId ?? '')) throw fail('POPX_TRANSPORT_SESSION');
    const controller = new AbortController(); let timer;
    const timedOut = new Promise((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(fail('POPX_REQUEST_TIMEOUT', { requestMayHaveCommitted: command !== null })); }, timeoutMs); });
    const operation = (async () => {
      const response = await fetcher(url, { method: command === null ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', signal: controller.signal,
        headers: { accept: 'application/json', ...(sessionId ? { 'X-Zplay-Library-Session': sessionId } : {}), ...(command ? { 'content-type': 'application/json' } : {}) },
        ...(command ? { body: JSON.stringify(command) } : {}) });
      if (response.redirected) throw fail('POPX_RESPONSE_REDIRECT');
      const raw = await body(response);
      // Correlated structured refusals are validated by the client, not inferred
      // from HTTP 400/409 alone. Ordinary errors never erase a pending command.
      if (!response.ok && !(command && [400, 402, 409, 422].includes(response.status) && raw?.protocol === PROTOCOL)) {
        const code = typeof raw?.error === 'string' && /^[A-Z][A-Z0-9_]{0,95}$/.test(raw.error) ? raw.error : 'POPX_HTTP_' + response.status;
        throw fail(code, { status: response.status, requestMayHaveCommitted: command !== null });
      }
      return raw;
    })();
    try { return await Promise.race([operation, timedOut]); }
    finally { clearTimeout(timer); }
  }
  return Object.freeze({
    state: ({ sessionId = null } = {}) => request(stateURL, null, sessionId),
    send: (command, { sessionId, replayOnly = false } = {}) => request(actionURL, { ...command, ...(replayOnly ? { replayOnly: true } : {}) }, sessionId),
  });
}
