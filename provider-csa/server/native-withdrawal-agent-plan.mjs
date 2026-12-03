// Exact-source maintenance of the existing canonical withdrawal API; no second wallet.
import {createHash} from 'node:crypto';
export const WITHDRAWAL_BASELINE_SHA256='b7941f9c47cd2ff7f63831f5d8ba6dbd649c928cc00a46eb12cd08fb48156802';
const sha256=value=>createHash('sha256').update(value).digest('hex');

// Inserted into the original module, where Ee/j are its canonical query/access helpers.
export async function swWithdrawalDepositor(db,playerId){
 const player=await Ee(db,"SELECT * FROM users WHERE id=$1 AND role='player' AND status='active'",[playerId]);
 if(!player)return null;
 // Choose the latest real staff-to-player deposit, not an editable browser address.
 const deposit=await Ee(db,"SELECT sender FROM transfers WHERE recipient=$1 AND kind='agent_transfer' AND actor=sender AND amount>0 ORDER BY created_at DESC,id DESC LIMIT 1",[player.id]);
 if(!deposit)return null;
 const agent=await Ee(db,"SELECT * FROM users WHERE id=$1 AND role IN('owner','agent','cashier') AND status='active'",[deposit.sender]);
 return agent&&await j(db,agent,player,'withdrawals')?agent:null;
}

export const WITHDRAWAL_AGENT_PATCHES=[
 ['async function be(t,e,r){',swWithdrawalDepositor.toString()+'\nasync function be(t,e,r){'],
 ["let c=await Ee(a,\"SELECT id FROM users WHERE id=$1 AND role IN('owner','agent','cashier') AND status='active'\",[o.parent_id]);c||B(\"No active assigned Agent is available\",403);",
  'let c=await swWithdrawalDepositor(a,e.id);c||B("No eligible deposit Agent is available",403);'],
 ["if(a===\"withdrawal-options\"){let f=await A(t,\"SELECT id,public_id,name FROM users WHERE id=$1 AND role IN('owner','agent','cashier') AND status='active'\",[l.parent_id]);if(!f)return u([]);let p=await A(t,\"SELECT value FROM agent_payment_settings WHERE user_id=$1\",[f.id]),w=Ye(p?.value||{});return u(w.mode===\"epos\"&&w.epos_enabled?[{...f,payment:w}]:[])}",
  'if(a==="withdrawal-options"){if(l.role!=="player")return u([]);let f=await swWithdrawalDepositor(t,l.id);if(!f)return u([]);let p=await A(t,"SELECT value FROM agent_payment_settings WHERE user_id=$1",[f.id]),w=Ye(p?.value||{});return u(w.mode==="epos"&&w.epos_enabled?[{id:f.id,public_id:f.public_id,username:f.username,name:f.name,payment:w}]:[])}'],
 ["SELECT id,amount,status,created_at,paid_by FROM withdrawals WHERE user_id=$1 AND method='agent' AND cash_code=$2 ORDER BY created_at DESC LIMIT 1\",[i.id,String(r.code)]",
  "SELECT id,amount,status,created_at,paid_by FROM withdrawals WHERE user_id=$1 AND method='agent' AND cash_code=$2 AND (agent_id=$3 OR agent_id IS NULL AND $3=$4) ORDER BY created_at DESC LIMIT 1\",[i.id,String(r.code),e.id,i.parent_id]"],
 ['await In(i,a,o),String(o.public_id)!==String(r.player_id)&&B("Withdrawal not found",404)',
  'await In(i,a,o),(String(o.public_id)!==String(r.player_id)||String(s.agent_id||o.parent_id)!==String(a.id))&&B("Withdrawal not found",404)'],
 // The original startup QA now records its fixture deposit through the real ledger.
 ["await t.query(\"INSERT INTO wallets(id,balance) VALUES('cash-agent',0),('cash-player',1000)\");",
  "await t.query(\"INSERT INTO wallets(id,balance) VALUES('cash-agent',1000),('cash-player',0)\");await t.transaction(c=>I(c,{id:'qa-cash-original-deposit',sender:'cash-agent',recipient:'cash-player',amount:1000,kind:'agent_transfer',actor:'cash-agent'}));"]
];
export function prepareWithdrawalAgentSource(source){
 if(typeof source!=='string'||sha256(source)!==WITHDRAWAL_BASELINE_SHA256)throw Error('WITHDRAWAL_NATIVE_BASELINE_DRIFT');
 let next=source;
 for(const[from,to]of WITHDRAWAL_AGENT_PATCHES){if(next.split(from).length!==2)throw Error('WITHDRAWAL_NATIVE_ANCHOR_DRIFT');next=next.replace(from,to);}
 let restored=next;for(const[from,to]of [...WITHDRAWAL_AGENT_PATCHES].reverse())restored=restored.replace(to,from);
 if(restored!==source)throw Error('UNRELATED_NATIVE_SOURCE_CHANGED');
 return{source:next,originalSha256:WITHDRAWAL_BASELINE_SHA256,preparedSha256:sha256(next),changedAnchors:WITHDRAWAL_AGENT_PATCHES.length};
}
