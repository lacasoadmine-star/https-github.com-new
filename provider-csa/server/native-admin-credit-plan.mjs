// Maintenance preparation only; not imported by HTTP/startup entries.
// Original SW_ADMIN_CREDIT hook, exact10bETB Owner amounts, and the scoped existing negative-clearing floor repair.
import{createHash}from'node:crypto';
import{RESERVE_FLOOR_REPAIR_SQL}from'./native-reserve-floor-repair.mjs';
export const ORIGINAL_NATIVE_SHA256="f1791ae1a7b8e6db0a82454556a0fb0514294e8714fde5995083089ec6fff81a";
export const NATIVE_ADMIN_PATCHES=Object.freeze([
  ["SET search_path TO sw_rebuild;\n", "SET search_path TO sw_rebuild;\n"+RESERVE_FLOOR_REPAIR_SQL],
  [
    "async function Bn(t,e,r=Date.now()){let i=Number(e.public_id),s=x(e.amount),n=Date.parse(e.expires_at);",
    "function swOwnerMoney(t,e=false,r=1000000000000n){let v=String(t);if(!/^\\d{1,14}(?:\\.\\d{1,2})?$/.test(v))throw Object.assign(Error(\"Enter an Owner amount with at most two decimal places\"),{status:400});let[w,f=\"\"]=v.split(\".\"),n=BigInt(w)*100n+BigInt(f.padEnd(2,\"0\"));if(n<(e?0n:1n)||n>r||n>BigInt(Number.MAX_SAFE_INTEGER))throw Object.assign(Error(\"Owner amount is outside the allowed range\"),{status:400});return Number(n)}async function Bn(t,e,r=Date.now()){let i=Number(e.public_id),s=swOwnerMoney(e.amount),n=Date.parse(e.expires_at);"
  ],
  [
    "let u=\"admin-credit:\"+e.key,c=(await a.query(\"SELECT id FROM transfers WHERE id=$1\",[u])).rows.length>0;await I(a,",
    "let u=\"admin-credit:\"+e.key,c=(await a.query(\"SELECT id FROM transfers WHERE id=$1\",[u])).rows.length>0;if(!c){let w=(await a.query(\"SELECT id,balance FROM wallets WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE\",[[o.id,\"external-clearing\"]])).rows,b=w.find(v=>v.id===o.id);if(w.length!==2||!b)throw Error(\"Canonical owner and clearing wallets required\");let before=BigInt(b.balance);if(before<0n||before+BigInt(s)>BigInt(Number.MAX_SAFE_INTEGER))throw Error(\"Owner balance exceeds safe ledger range\");if(e.expected_balance!==undefined&&before!==BigInt(swOwnerMoney(e.expected_balance,true,BigInt(Number.MAX_SAFE_INTEGER))))throw Error(\"Administrative balance changed; read current balance before applying\")}await I(a,"
  ],
  [
    "let i=r.limit===\"0\"||r.limit===\"0.00\"?0:x(r.limit);return t.transaction(async s=>{let n=await W(s,\"SELECT * FROM users WHERE public_id=$1 AND role IN('agent','cashier')\",[r.public_id]);",
    "let i=r.limit===\"0\"||r.limit===\"0.00\"?0:e.role===\"owner\"?swOwnerMoney(r.limit):x(r.limit);return t.transaction(async s=>{let n=await W(s,\"SELECT * FROM users WHERE public_id=$1 AND role IN('agent','cashier')\",[r.public_id]);"
  ],
  [
    "if(a===\"transfer\"&&o){E||_(\"Agent access required\",403);let f=x(c.amount),",
    "if(a===\"transfer\"&&o){E||_(\"Agent access required\",403);let f=m?swOwnerMoney(c.amount):x(c.amount),"
  ],
  [
    "if(a===\"agent-withdraw\"&&o){E||_(\"Agent access required\",403);let f=x(c.amount),",
    "if(a===\"agent-withdraw\"&&o){E||_(\"Agent access required\",403);let f=m?swOwnerMoney(c.amount):x(c.amount),"
  ],
  [
    "if(a===\"reserve\"&&o){m||_(\"Owner access required\",403);let f=x(c.amount),",
    "if(a===\"reserve\"&&o){m||_(\"Owner access required\",403);let f=swOwnerMoney(c.amount),"
  ],
  [
    "function Rc(t){if(t===\"\"||t===null||t===void 0)return null;let e=String(t);/^\\d{1,10}(\\.\\d{1,2})?$/.test(e)||Ie(\"Limits require a non-negative amount with at most two decimals\");let[r,i=\"\"]=e.split(\".\"),s=Number(r)*100+Number(i.padEnd(2,\"0\"));return(!Number.isSafeInteger(s)||s>1e12)&&Ie(\"Limit exceeds the allowed range\"),s}",
    "function Rc(t){return t===\"\"||t===null||t===void 0?null:swOwnerMoney(t,true)}"
  ]
]);

export const sha256=source=>createHash('sha256').update(source).digest('hex');
export function prepareNativeAdminSource(source){
 if(typeof source!=='string'||sha256(source)!==ORIGINAL_NATIVE_SHA256)throw Error('NATIVE_BASELINE_CHANGED_REVIEW_REQUIRED');
 let next=source;for(const[from,to]of NATIVE_ADMIN_PATCHES){if(next.split(from).length!==2)throw Error('NATIVE_ADMIN_ANCHOR_CHANGED');next=next.replace(from,to);}
 let restored=next;for(const[from,to]of [...NATIVE_ADMIN_PATCHES].reverse())restored=restored.replace(to,from);if(restored!==source)throw Error('UNRELATED_NATIVE_SOURCE_CHANGED');
 return{source:next,originalSha256:ORIGINAL_NATIVE_SHA256,preparedSha256:sha256(next),changedAnchors:NATIVE_ADMIN_PATCHES.length};
}
