// Shared by Node and the original Cloudflare gateway; exact paths only.
export const OFFICIAL_CALLBACK_ACTIONS=Object.freeze(Object.fromEntries(
 ['wallet','official'].flatMap(group=>['debit','credit','rollback','cancel'].map(action=>[
  '/api/'+group+'/callback/'+action,action==='cancel'?'rollback':action
 ]))
));
export const OFFICIAL_CLIENT_PATHS=Object.freeze(['/api/wallet/balance','/api/wallet/status']);
export const officialCallback=path=>Object.hasOwn(OFFICIAL_CALLBACK_ACTIONS,path);
export const officialWalletPath=path=>officialCallback(path)||OFFICIAL_CLIENT_PATHS.includes(path);
