// Shared by Node and the original Cloudflare gateway; exact paths only.
export const OFFICIAL_CALLBACK_ACTIONS=Object.freeze({
 '/api/wallet/callback/debit':'debit',
 '/api/wallet/callback/credit':'credit',
 '/api/wallet/callback/rollback':'rollback',
 '/api/wallet/callback/cancel':'rollback'
 ,'/api/official/callback/debit':'debit'
 ,'/api/official/callback/credit':'credit'
 ,'/api/official/callback/rollback':'rollback'
 ,'/api/official/callback/cancel':'rollback'
});
export const OFFICIAL_CLIENT_PATHS=Object.freeze(['/api/wallet/balance','/api/wallet/status']);
export const officialCallback=path=>Object.hasOwn(OFFICIAL_CALLBACK_ACTIONS,path);
export const officialWalletPath=path=>officialCallback(path)||OFFICIAL_CLIENT_PATHS.includes(path);
