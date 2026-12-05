import { CALLBACK_PATH, PROFILE_PATH, CsaWalletError, readBody, verifySignature, validateMessage, response, fail } from './contract.mjs';
import { createCsaPostgresStore } from './postgres.mjs';
import {OFFICIAL_CALLBACK_ACTIONS,OFFICIAL_CLIENT_PATHS,officialCallback} from './route-contract.mjs';
import {officialMovement,officialResponse} from './official-contract.mjs';
import {createDashboardOverview}from'./dashboard-overview.mjs';

export function createCsaWalletHandler({ store, keyId, secret, origin, now = Date.now, onError = () => {} } = {}) {
  if (!store || typeof store.apply !== 'function' || typeof store.profile !== 'function') throw Error('CSA_STORE_REQUIRED');
  const report = error => { try { onError({ event: 'csa_request_failed', code: error?.code || 'INTERNAL_ERROR' }); } catch {} };
  async function handle(request) {
    const path = new URL(request.url).pathname;
    if (path !== CALLBACK_PATH && path !== PROFILE_PATH&&!officialCallback(path)&&!OFFICIAL_CLIENT_PATHS.includes(path)) return null;
    if(OFFICIAL_CLIENT_PATHS.includes(path)){
      if(request.method!=='GET')return response({status:'ERROR',error:'METHOD_NOT_ALLOWED'},405);
      try{return response(await store.clientBalance(request));}catch(error){report(error);return response({status:'ERROR',error:['PLAYER_LOGIN_REQUIRED','ACTIVE_PLAYER_SESSION_REQUIRED'].includes(error.code)?'PLAYER_LOGIN_REQUIRED':'WALLET_UNAVAILABLE'},error.status||503);}
    }
    if (path === CALLBACK_PATH||officialCallback(path)) {
      const strict=officialCallback(path),invalid=(error,status)=>strict?response({status:'ERROR',error},status):response({status:'ERROR'});
      // Provider contract uses HTTP200 for accepted, refused and failed legs.
      if (request.method !== 'POST') return invalid('METHOD_NOT_ALLOWED',405);
      try {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) fail('JSON_REQUIRED');
        const raw = await readBody(request);
        if (!verifySignature(request.headers, raw, { keyId, secret, now })) fail('INVALID_SIGNATURE', 401);
        let parsed; try { parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { fail('INVALID_JSON'); }
        if(strict){const alias=path.startsWith('/api/official/');if(alias&&parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){if(parsed.userId!==undefined&&parsed.playerId!==undefined)fail('AMBIGUOUS_PLAYER_FIELD');if(parsed.playerId!==undefined){parsed.userId=parsed.playerId;delete parsed.playerId;}}const {message,options}=officialMovement(parsed,OFFICIAL_CALLBACK_ACTIONS[path]);const result=await store.apply(message,{...options,...(alias?{originalDebitOnly:true}:{})});return response(officialResponse(result,message.round_id,OFFICIAL_CALLBACK_ACTIONS[path],message.amount),result.status==='INSUFFICIENT_FUNDS'?409:200);}
        return response(await store.apply(validateMessage(parsed)));
      } catch (error) { report(error);const known=error instanceof CsaWalletError;return invalid(known?error.code:'WALLET_UNAVAILABLE',known?error.status:503); }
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
  const { pool, overviewPool=pool, installSchema = false, migrationSql, ...configuration } = options;
  if (installSchema) {
    if (typeof migrationSql !== 'string' || !migrationSql.includes('CREATE SCHEMA IF NOT EXISTS sw_csa;')) throw Error('CSA_MIGRATION_REQUIRED');
    const client = await pool.connect();
    try { await client.query(migrationSql); } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
  }
  const store = createCsaPostgresStore({ pool, ...configuration });
  const handler = createCsaWalletHandler({ store, ...configuration });
  const overview=createDashboardOverview({pool:overviewPool,...configuration});
  return Object.freeze({ ...previous,
    async fetch(request, ...context) {
      const result = await overview(request)??await handler.handle(request);
      return result ?? previous.fetch(request, ...context);
    },
  });
}
