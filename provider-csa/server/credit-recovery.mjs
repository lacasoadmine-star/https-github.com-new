import {performance} from 'node:perf_hooks';
import {fingerprint,response as json,safeBalance} from './contract.mjs';

// A disconnected COMMIT can leave its durable receipt visible even though
// the original handler could not acknowledge it. Match the exact signed
// credit and both canonical ledger legs in a single committed snapshot.
const committedCredit = `SELECT wallet.balance
 FROM sw_csa.transactions receipt
 JOIN sw_csa.players player ON (player.account_id,player.player_id,player.currency,player.user_id)
   =(receipt.account_id,receipt.player_id,receipt.currency,receipt.user_id) AND player.enabled
 JOIN sw_rebuild.users owner ON owner.id=player.user_id AND owner.role='player' AND owner.status='active'
 JOIN sw_rebuild.wallets wallet ON wallet.id=owner.id
 JOIN sw_rebuild.transfers posting ON posting.id=receipt.transfer_id AND posting.kind='win'
   AND posting.sender='house' AND posting.recipient=owner.id AND posting.amount=receipt.amount_minor
 JOIN sw_rebuild.ledger award ON award.transfer_id=posting.id AND award.wallet_id=owner.id AND award.delta=posting.amount
 JOIN sw_rebuild.ledger reserve ON reserve.transfer_id=posting.id AND reserve.wallet_id='house' AND reserve.delta=-posting.amount
 WHERE receipt.account_id=$1 AND receipt.transaction_id=$2 AND receipt.player_id=$3
   AND receipt.currency='ETB' AND receipt.movement_type='credit' AND NOT receipt.rollback
   AND receipt.result_status='OK' AND receipt.fingerprint=$4 AND receipt.amount_minor=$5::bigint`;

export function createCreditRecovery({pool,accountId,now=()=>performance.now(),report=event=>console.info(JSON.stringify(event))}) {
 let lastReport=-Infinity;
 return async (reply,message,started)=>{
  const elapsed=now()-started;
  if(reply.status!==200||elapsed<5800||elapsed>=7000||!accountId||message.type!=='credit'||
     message.rollback||message.amount<=0||!/^zplay_[a-f0-9]{48}$/.test(message.player_id))return reply;
  try{
   const body=await reply.clone().json();
   if(body?.status!=='ERROR'||Object.keys(body).length!==1)return reply;
   // The dedicated read pool is single-connection. Never queue recovery or
   // compete for a callback transaction slot when the database is slow.
   if(now()-started>=7000||pool.waitingCount||(pool.totalCount&&!pool.idleCount))return reply;
   const {rows}=await pool.query({text:committedCredit,values:[accountId,message.transaction_id,
    message.player_id,fingerprint(message),String(message.amount)],query_timeout:200});
   if(rows.length!==1||now()-started>=7400)return reply;
   const balance=safeBalance(rows[0].balance);
   if(now()-lastReport>=60000){
    lastReport=now();
    try{report({event:'csa_committed_credit_acknowledged',financialWrites:0});}catch{}
   }
   return json({status:'OK',balance});
  }catch{return reply;}
 };
}
