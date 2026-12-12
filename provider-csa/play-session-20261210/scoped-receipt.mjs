// Only a successful launch changes the selector. Replies from an older tab
// can renew or expire only their own encrypted, login-bound game receipt.
import {sealPlayReceipt, readPlayReceipt, clearPlayReceipt, RECEIPT_COOKIE} from './play-receipt.mjs';

const selector = '__Host-sw_play_active_v2';
const prefix = '__Host-sw_play_grant_v2_';
const attributes = '; Path=/; Secure; HttpOnly; SameSite=Lax';
const isId = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
function cookie(request, name) {
  const item = (request.headers.get('cookie') || '').split(';').find(pair => pair.trimStart().startsWith(name+'='));
  return item?.trimStart().slice(name.length+1);
}
export async function readReceipt(request, env, game) {
  const id = cookie(request, selector);
  if (id === undefined) return readPlayReceipt(request, env, game);
  if (!isId(id)) return null;
  const sealed = cookie(request, prefix+id);
  if (!sealed) return null;
  // Keep the original AEAD contract and login/origin/game binding.
  const headers = new Headers(request.headers);
  const login = cookie(request, 'sw_session');
  headers.set('cookie', 'sw_session='+(login || '')+'; '+RECEIPT_COOKIE+'='+sealed);
  const receipt = await readPlayReceipt(new Request(request.url,{headers}), env, game);
  return receipt?.play_id === id ? receipt : null;
}
export async function launchCookies(request, env, data) {
  const sealed = await sealPlayReceipt(request, env, data);
  if (!sealed) return [];
  const old = cookie(request, selector);
  const id = data.play_id;
  // A browser can still reach the previous Worker during propagation or a rollback.
  // Only explicit launches issue this compatibility copy on the new code path.
  const cookies = [selector+'='+id+attributes, sealed.replace(RECEIPT_COOKIE+'=',prefix+id+'='), sealed];
  if (isId(old) && old !== id) cookies.push(prefix+old+'='+attributes+'; Max-Age=0');
  return cookies;
}
export async function renewReceipt(request, env, receipt, expires) {
  const sealed = await sealPlayReceipt(request, env, receipt, {expires});
  if (!sealed || cookie(request,selector) === undefined) return sealed;
  return sealed.replace(RECEIPT_COOKIE+'=', prefix+receipt.play_id+'=');
}
export function expireReceipt(request, id) {
  return cookie(request,selector) === undefined ? clearPlayReceipt() : prefix+id+'='+attributes+'; Max-Age=0';
}
export function expireReadReceipt(request, id) {
  // A delayed GET must not clear the legacy shared cookie or a newer grant.
  return cookie(request,selector) === id ? expireReceipt(request,id) : null;
}
