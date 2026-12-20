import {createCallbackQueue} from './callback-queue.mjs';
import {performance} from 'node:perf_hooks';
import {fingerprint,response as json,safeBalance} from './contract.mjs';

// The wire status alone cannot distinguish a refused credit from a lost
// acknowledgment. Match the exact signed credit and both canonical ledger
// legs in a single committed snapshot. Never submit the movement again.
// Limit planning work on cold connections by separating the single
// authorized receipt from its posting. Both use one read-only snapshot.
const committedCredit = `WITH matched AS MATERIALIZED (
 SELECT wallet.balance,receipt.transfer_id,receipt.amount_minor,owner.id AS user_id
 FROM sw_csa.transactions receipt
 JOIN sw_csa.players player ON (player.account_id,player.player_id,player.currency,player.user_id)
   =(receipt.account_id,receipt.player_id,receipt.currency,receipt.user_id) AND player.enabled
 JOIN sw_rebuild.users owner ON owner.id=player.user_id AND owner.role='player' AND owner.status='active'
 JOIN sw_rebuild.wallets wallet ON wallet.id=owner.id
 WHERE receipt.account_id=$1 AND receipt.transaction_id=$2 AND receipt.player_id=$3
   AND receipt.currency='ETB' AND receipt.movement_type='credit' AND NOT receipt.rollback
   AND receipt.result_status='OK' AND receipt.fingerprint=$4 AND receipt.amount_minor=$5::bigint
   AND receipt.game_id IS NOT DISTINCT FROM $6 AND receipt.round_id IS NOT DISTINCT FROM $7
   AND receipt.balance_after-receipt.balance_before=receipt.amount_minor
   AND NOT EXISTS (
    SELECT 1 FROM sw_csa.transactions r
    WHERE r.account_id=receipt.account_id AND r.user_id=receipt.user_id
     AND r.player_id=receipt.player_id AND r.currency=receipt.currency
     AND r.movement_type='debit' AND r.rollback AND r.result_status='OK'
     AND (r.original_transaction_id=receipt.transaction_id OR
      (r.original_transaction_id IS NULL AND r.round_id IS NOT DISTINCT FROM receipt.round_id
       AND (r.game_id IS NULL OR r.game_id=receipt.game_id))))
)
SELECT matched.balance FROM matched
 JOIN sw_rebuild.transfers posting ON posting.id=matched.transfer_id AND posting.kind='win'
   AND posting.sender='house' AND posting.recipient=matched.user_id AND posting.amount=matched.amount_minor
 JOIN sw_rebuild.ledger award ON award.transfer_id=posting.id AND award.wallet_id=matched.user_id AND award.delta=posting.amount
 JOIN sw_rebuild.ledger reserve ON reserve.transfer_id=posting.id AND reserve.wallet_id='house' AND reserve.delta=-posting.amount`;

export function createCreditRecovery({pool,accountId,now=()=>performance.now(),report=event=>console.info(JSON.stringify(event))}) {
 // The read pool is dedicated to proofs. Wait in memory
 // for its turn so pg's connection timer applies to establishing a socket
 // without rejecting other players during a previous lookup.
 const checks=createCallbackQueue({concurrency:Math.max(1,Math.min(pool.options?.max||1,4))});
 let lastReport=-Infinity;
 // Store only recent fingerprints as lookup hints. The current account,
 // original movement and both immutable ledger legs are checked on every
 // replay. No cached success or old balance is ever returned to a caller.
 const posted=new Set();
 const eligible=m=>accountId&&m.type==='credit'&&!m.rollback&&m.amount>0&&/^zplay_[a-f0-9]{48}$/.test(m.player_id);
 function remember(m){
  if(!eligible(m))return;
  if(posted.size>=4096)posted.delete(posted.values().next().value);
  posted.add(fingerprint(m));
 }
 async function lookup(message){
  if(!eligible(message))return;
  try{
   // This dedicated read-only pool has its own short connection and query
   // budgets. Time spent waiting for the original reply never rejects proof.
   // The client deadline includes a cold checkout (350ms) and the read-only
   // statement (150ms). Neither PostgreSQL budget changes.
   const {rows}=await checks.run(message.player_id,()=>pool.query({text:committedCredit,values:[accountId,message.transaction_id,
    message.player_id,fingerprint(message),String(message.amount),message.game_id,message.round_id],query_timeout:750}));
   if(rows.length!==1)return;
   const balance=safeBalance(rows[0].balance);
   remember(message);
   if(now()-lastReport>=60000){
    lastReport=now();
    try{report({event:'csa_committed_credit_acknowledged',financialWrites:0});}catch{}
   }
   return json({status:'OK',balance});
  }catch{return;}
 }
 async function recover(reply,message){
  if(!eligible(message))return reply;
  try{
   if(reply.status===200){
    const body=await reply.clone().json();
    if(body?.status==='OK'){remember(message);return reply;}
    if(body?.status!=='ERROR'||Object.keys(body).length!==1)return reply;
   }else if(![502,503,504].includes(reply.status))return reply;
   return await lookup(message)||reply;
  }catch{return reply;}
 }
 recover.repeat=message=>eligible(message)&&posted.has(fingerprint(message))?lookup(message):undefined;
 recover.lookup=lookup;
 return recover;
}
