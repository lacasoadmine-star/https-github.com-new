/**
 * Narrow migration path for Superwin CSA wallet URL, December 2026.
 *
 * Production baseline: superwin-studio-provider
 *   cbcf4a98-8879-4062-bd15-f624513d5ae9
 *
 * The canonical https://superwinn.net/api/csa/wallet and the legacy
 * https://superwin-player.apdiy61.workers.dev/api/csa/wallet both route to
 * the same signed, ETB-only wallet callback in superwin-player.
 *
 * Allow BOTH explicit destinations in the existing provider readiness check.
 * Do not modify: provider account status, positive prepaid credit requirement,
 * game-session validation, signed callbacks, balances, debit/credit/refund,
 * user authentication, wallet implementation or Agent portal.
 */
export const BASELINE_VERSION="cbcf4a98-8879-4062-bd15-f624513d5ae9";
export const SCRIPT_NAME="superwin-studio-provider";
export const TARGET_FILE="play-context.mjs";
export const CANONICAL_URL="https://superwinn.net/api/csa/wallet";

const FIND="if(!account||account.status!=='active'||account.wallet_url!==(env.PLAYER_ORIGIN||origin)+'/api/csa/wallet')return {ready:false,reason:'WALLET_CONNECTION_PENDING'};";
const REPLACEMENT=[
 "const existingWalletUrl=(env.PLAYER_ORIGIN||origin).replace(/\\/$/,'')+'/api/csa/wallet';",
 "const registeredWalletUrl=account?.wallet_url;",
 "const walletUrlAllowed=registeredWalletUrl===existingWalletUrl||registeredWalletUrl==='https://superwinn.net/api/csa/wallet';",
 "if(!account||account.status!=='active'||!walletUrlAllowed)return {ready:false,reason:'WALLET_CONNECTION_PENDING'};"
].join("\n ");

export function patchWalletUrlAlias(moduleSource){
 if(typeof moduleSource!=="string")throw new TypeError("Expected JavaScript module text");
 const halves=moduleSource.split(FIND);
 if(halves.length!==2)throw new Error("Source baseline changed; refuse patch");
 const updated=halves.join(REPLACEMENT);
 for(const required of [
  "if(!(Number(account.credit)>0))return {ready:false,reason:'PROVIDER_CREDIT_REQUIRED'};",
  "if(!health||health.service!=='superwin-csa-wallet'||health.walletReady!==true||health.currency!=='ETB')",
  "const session=await playerSession(",
  "return {...base,launch_mode:readiness.ready?'real':'blocked',reason:readiness.reason};"
 ])if(!updated.includes(required))throw new Error("Safety gate missing: "+required.slice(0,52));
 if(updated.includes(FIND)||updated.split("walletUrlAllowed").length!==3)
   throw new Error("Patch verification failed");
 return updated;
}

export function isRegisteredWalletUrlAllowed(registered,legacyOrigin){
 const allowedLegacy=String(legacyOrigin||"").replace(/\/$/,"")+"/api/csa/wallet";
 return registered===allowedLegacy||registered===CANONICAL_URL;
}
