// Maintenance preparation only; not imported by any HTTP or startup entry.
// Owner management amounts use the already-existing exact10bETB parser. Other roles keep x().
// Uses the PRE-EXISTING SW_ADMIN_CREDIT feature. No new trigger or money endpoint.
import{createHash}from'node:crypto';
export const ORIGINAL_NATIVE_SHA256='f1791ae1a7b8e6db0a82454556a0fb0514294e8714fde5995083089ec6fff81a';
export const NATIVE_ADMIN_PATCHES=Object.freeze([
 ['async function Bn(t,e,r=Date.now()){let i=Number(e.public_id),s=x(e.amount),n=Date.parse(e.expires_at);',
  'async function Bn(t,e,r=Date.now()){let i=Number(e.public_id),s=Xo(e.amount),n=Date.parse(e.expires_at);'],
 ['let u="admin-credit:"+e.key,c=(await a.query("SELECT id FROM transfers WHERE id=$1",[u])).rows.length>0;await I(a,',
  'let u="admin-credit:"+e.key,c=(await a.query("SELECT id FROM transfers WHERE id=$1",[u])).rows.length>0;if(!c&&e.expected_balance!==undefined){let w=(await a.query("SELECT id,balance FROM wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE",[[o.id,"external-clearing"]])).rows,b=w.find(v=>v.id===o.id);if(w.length!==2||!b||Number(b.balance)!==Xo(e.expected_balance,true))throw Error("Administrative balance changed; read current balance before applying")}await I(a,'],
 ['let i=r.limit==="0"||r.limit==="0.00"?0:x(r.limit);return t.transaction(async s=>{let n=await W(s,"SELECT * FROM users WHERE public_id=$1 AND role IN(\'agent\',\'cashier\')",[r.public_id]);',
  'let i=r.limit==="0"||r.limit==="0.00"?0:e.role==="owner"?Xo(r.limit):x(r.limit);return t.transaction(async s=>{let n=await W(s,"SELECT * FROM users WHERE public_id=$1 AND role IN(\'agent\',\'cashier\')",[r.public_id]);'],
 ['if(a==="transfer"&&o){E||_("Agent access required",403);let f=x(c.amount),',
  'if(a==="transfer"&&o){E||_("Agent access required",403);let f=m?Xo(c.amount):x(c.amount),'],
 ['if(a==="agent-withdraw"&&o){E||_("Agent access required",403);let f=x(c.amount),',
  'if(a==="agent-withdraw"&&o){E||_("Agent access required",403);let f=m?Xo(c.amount):x(c.amount),'],
 ['if(a==="reserve"&&o){m||_("Owner access required",403);let f=x(c.amount),',
  'if(a==="reserve"&&o){m||_("Owner access required",403);let f=Xo(c.amount),']
]);
export const sha256=source=>createHash('sha256').update(source).digest('hex');
export function prepareNativeAdminSource(source){
 if(typeof source!=='string'||sha256(source)!==ORIGINAL_NATIVE_SHA256)throw Error('NATIVE_BASELINE_CHANGED_REVIEW_REQUIRED');
 let next=source;
 for(const[from,to]of NATIVE_ADMIN_PATCHES){if(next.split(from).length!==2)throw Error('NATIVE_ADMIN_ANCHOR_CHANGED');next=next.replace(from,to);}
 let restored=next;for(const[from,to]of [...NATIVE_ADMIN_PATCHES].reverse())restored=restored.replace(to,from);
 if(restored!==source)throw Error('UNRELATED_NATIVE_SOURCE_CHANGED');
 return{source:next,originalSha256:ORIGINAL_NATIVE_SHA256,preparedSha256:sha256(next),changedAnchors:NATIVE_ADMIN_PATCHES.length};
}
