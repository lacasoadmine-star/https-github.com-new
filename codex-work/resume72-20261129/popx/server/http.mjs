import { HASH } from '../shared-round-contract.mjs';
import { need, serverError, validateActor } from './authority.mjs';

/** Reuses the signed native boundary; all identity/guard functions are injected. */
export function createRetainedPopXAuthenticator({ sharedWallet, verifyNative, engineSecret, resolveSessionUser, accountScopeFor, currentSessionGuard } = {}) {
  need(sharedWallet && [verifyNative, resolveSessionUser, accountScopeFor, currentSessionGuard].every(fn => typeof fn === 'function'), 'POPX_EXISTING_AUTH_REQUIRED');
  return async (request, raw) => {
    const subject = await verifyNative(request, raw, engineSecret);
    if (!subject || subject === '@system') throw serverError('UNAUTHORIZED', 401);
    const userId = await resolveSessionUser(sharedWallet, subject);
    const sessionId = await currentSessionGuard(request, { userId, subject });
    const guard = request.headers.get('X-Zplay-Library-Session');
    if (!HASH.test(sessionId ?? '') || request.method === 'POST' && guard !== sessionId || guard !== null && guard !== sessionId) throw serverError('UNAUTHORIZED', 401);
    return validateActor({ userId, sessionId, account_scope: await accountScopeFor(userId) });
  };
}

/** Explicit route factory only. It is not imported into an existing deployment. */
export function createPopXHttpHandler({ service, authenticate, readNativeBody, statePath, actionPath, previous, maximumBodyBytes = 16384 } = {}) {
  need(service && typeof authenticate === 'function' && typeof readNativeBody === 'function' && typeof previous === 'function', 'POPX_HTTP_DEPENDENCIES');
  const validPath = path => typeof path === 'string' && /^\/[a-zA-Z0-9/_-]+$/.test(path) && !path.startsWith('//') && !path.includes('..');
  need(validPath(statePath) && validPath(actionPath) && statePath !== actionPath, 'POPX_EXPLICIT_ROUTES_REQUIRED');
  need(Number.isSafeInteger(maximumBodyBytes) && maximumBodyBytes >= 1024 && maximumBodyBytes <= 131072, 'POPX_BODY_LIMIT');
  const reply = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  return async request => {
    const path = new URL(request.url).pathname;
    if (path !== statePath && path !== actionPath) return previous(request);
    if (request.method !== (path === statePath ? 'GET' : 'POST')) return reply({ error: 'METHOD_NOT_ALLOWED' }, 405);
    try {
      if (request.method === 'POST' && request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw serverError('JSON_REQUIRED', 415);
      const size = request.headers.get('content-length');
      if (size !== null && (!/^\d+$/.test(size) || Number(size) > maximumBodyBytes)) throw serverError('BODY_TOO_LARGE', 413);
      const raw = await readNativeBody(request);
      need(typeof raw === 'string' && new TextEncoder().encode(raw).byteLength <= maximumBodyBytes, 'BODY_TOO_LARGE', 413);
      const actor = await authenticate(request, raw);
      if (path === statePath) return reply(await service.state(actor));
      let command; try { command = JSON.parse(raw); } catch { throw serverError('INVALID_JSON', 400); }
      return reply(await service.action(actor, command));
    } catch (error) {
      const code = [error?.code, error?.message].find(value => typeof value === 'string' && /^[A-Z][A-Z0-9_]{0,95}$/.test(value)) ?? 'RETRY_SAME_REQUEST';
      const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? error.status : 503;
      return reply({ error: code }, status);
    }
  };
}
