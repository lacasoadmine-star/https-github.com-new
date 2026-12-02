import { CALLBACK_PATH, PROFILE_PATH, readBody, verifySignature, validateMessage, response, fail } from './contract.mjs';
import { createCsaPostgresStore } from './postgres.mjs';

export function createCsaWalletHandler({ store, keyId, secret, origin, now = Date.now, onError = () => {} } = {}) {
  if (!store || typeof store.apply !== 'function' || typeof store.profile !== 'function') throw Error('CSA_STORE_REQUIRED');
  const report = error => { try { onError({ event: 'csa_request_failed', code: error?.code || 'INTERNAL_ERROR' }); } catch {} };
  async function handle(request) {
    const path = new URL(request.url).pathname;
    if (path !== CALLBACK_PATH && path !== PROFILE_PATH) return null;
    if (path === CALLBACK_PATH) {
      // Provider contract uses HTTP200 for accepted, refused and failed legs.
      if (request.method !== 'POST') return response({ status: 'ERROR' });
      try {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail('JSON_REQUIRED');
        const raw = await readBody(request);
        if (!verifySignature(request.headers, raw, { keyId, secret, now })) fail('INVALID_SIGNATURE', 401);
        let parsed; try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { fail('INVALID_JSON'); }
        return response(await store.apply(validateMessage(parsed)));
      } catch (error) { report(error); return response({ status: 'ERROR' }); }
    }
    try {
      if (!['GET', 'POST'].includes(request.method)) return response({ error: 'METHOD_NOT_ALLOWED' }, 405);
      let submitted = {};
      if (request.method === 'POST') {
        if (typeof origin !== 'string' || !origin || request.headers.get('origin') !== origin) fail('ORIGIN_NOT_ALLOWED', 403);
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail('JSON_REQUIRED');
        const raw = await readBody(request, 4096);
        try { submitted = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { fail('INVALID_JSON'); }
      }
      return response(await store.profile(request, { register: request.method === 'POST', submitted }));
    } catch (error) {
      report(error);
      const details=error?.code==='PLAYER_CONTACT_REQUIRED'&&error.profile?{profile:error.profile,missing:error.missing}:{};
      return response({ error: error?.code || 'CSA_PROFILE_UNAVAILABLE',...details }, error?.status || 503);
    }
  }
  return Object.freeze({ handle });
}

/** Appends only /api/csa/wallet and /api/csa/session to the existing service.
 * Secrets stay in server configuration; no client response includes them.
 */
export async function installCsaWallet(previous, options = {}) {
  if (!previous || typeof previous.fetch !== 'function') throw Error('CSA_EXISTING_FETCH_REQUIRED');
  const { pool, installSchema = false, migrationSql, ...configuration } = options;
  if (installSchema) {
    if (typeof migrationSql !== 'string' || !migrationSql.includes('CREATE SCHEMA IF NOT EXISTS sw_csa;')) throw Error('CSA_MIGRATION_REQUIRED');
    const client = await pool.connect();
    try { await client.query(migrationSql); } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  const store = createCsaPostgresStore({ pool, ...configuration });
  const handler = createCsaWalletHandler({ store, ...configuration });
  return Object.freeze({ ...previous,
    async fetch(request, ...context) {
      const result = await handler.handle(request);
      return result ?? previous.fetch(request, ...context);
    },
  });
}
