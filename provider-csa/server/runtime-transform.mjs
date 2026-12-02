import {createHash} from 'node:crypto';
const sha=s=>createHash('sha256').update(s).digest('hex');
export const ORIGINAL_FETCH='bindBurnTestFetch(service.fetch, { playerOrigin: process.env.PLAYER_ORIGIN })';
export const CSA_FETCH='await (await import("./native72-batch01/csa-wallet-r1.mjs")).attachCsaWalletFetch('+ORIGINAL_FETCH+', service.pool)';
export function attachCsaRuntime(source){
 if(typeof source!=='string'||source.split('fetch: '+ORIGINAL_FETCH).length!==2||source.includes('csa-wallet-r1.mjs'))throw Error('CSA_CURRENT_FETCH_ANCHOR');
 const after=source.replace('fetch: '+ORIGINAL_FETCH,'fetch: '+CSA_FETCH);
 if(after.replace('fetch: '+CSA_FETCH,'fetch: '+ORIGINAL_FETCH)!==source)throw Error('CSA_ORIGINAL_SOURCE_NOT_RESTORABLE');
 return {source:after,report:{beforeSha256:sha(source),afterSha256:sha(after),oldSourceRestorable:true,onlyChange:'wrap the existing final fetch with the canonical service.pool'}};
}
