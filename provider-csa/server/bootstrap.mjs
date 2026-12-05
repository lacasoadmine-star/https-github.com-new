import{DASHBOARD_OVERVIEW_PATH}from'./dashboard-contract.mjs';
import { installCsaWallet } from './handler.mjs';
import migrationSql from './migration.sql';
import {officialWalletPath} from './route-contract.mjs';

// Called only around the existing fully constructed fetch handler and its
// canonical pool. Failure leaves that original handler serving old routes.
export async function attachCsaWalletFetch(previousFetch, pool, env = process.env) {
  try {
    if (typeof env.CSA_KEY_ID !== 'string' || !env.CSA_KEY_ID ||
        typeof env.CSA_SECRET !== 'string' || !env.CSA_SECRET ||
        typeof env.PLAYER_ORIGIN !== 'string' || !env.PLAYER_ORIGIN) throw Error('CSA_CONFIGURATION_REQUIRED');
    const app = await installCsaWallet({ fetch: previousFetch }, { pool,
      accountId: env.CSA_KEY_ID, keyId: env.CSA_KEY_ID, secret: env.CSA_SECRET,
      origin: env.PLAYER_ORIGIN, installSchema: true, migrationSql,
      onError: error => console.warn(JSON.stringify(error)),
    });
    console.info(JSON.stringify({ event: 'csa_wallet_ready', currency: 'ETB', canonicalWallet: true }));
    return app.fetch;
  } catch {
    console.error(JSON.stringify({ event: 'csa_wallet_unavailable', originalHandlerRetained: true }));
    return (request, ...context) => {
      const path = new URL(request.url).pathname;
      if (path === '/api/csa/wallet') return Response.json({ status: 'ERROR' }, { headers: { 'cache-control': 'private, no-store' } });
      if (path === '/api/csa/session') return Response.json({ error: 'CSA_WALLET_UNAVAILABLE' }, { status: 503, headers: { 'cache-control': 'private, no-store' } });
      if(officialWalletPath(path)||path===DASHBOARD_OVERVIEW_PATH)return Response.json({status:'ERROR',error:'WALLET_UNAVAILABLE'},{status:503,headers:{'cache-control':'private, no-store'}});
      return previousFetch(request, ...context);
    };
  }
}
