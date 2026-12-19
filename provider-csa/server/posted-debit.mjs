// Hints contain just a digest of an already authorized request. A hint never
// authorizes a transfer or supplies a balance. Recheck the immutable journal,
// original account, posting, both legs and current wallet in one snapshot.
// Only for exact repeats of positive non-reversal debits in the signed CSA lane.
import {fingerprint, safeBalance, response} from './contract.mjs';
const proof=`SELECT w.balance
 FROM sw_csa.transactions t
 JOIN sw_csa.players p ON (p.account_id,p.player_id,p.currency,p.user_id)=(t.account_id,t.player_id,t.currency,t.user_id) AND p.enabled
 JOIN sw_rebuild.users u ON u.id=p.user_id AND u.role='player' AND u.status='active'
 JOIN sw_rebuild.wallets w ON w.id=u.id
 JOIN sw_rebuild.transfers x ON x.id=t.transfer_id AND x.kind='bet' AND x.amount=t.amount_minor AND x.sender=u.id AND x.recipient='house'
 JOIN sw_rebuild.ledger d ON d.wallet_id=u.id AND d.transfer_id=x.id AND d.delta=-x.amount
 JOIN sw_rebuild.ledger h ON h.wallet_id='house' AND h.transfer_id=x.id AND h.delta=x.amount
 WHERE t.account_id=$1 AND t.transaction_id=$2 AND t.player_id=$3 AND t.currency='ETB'
 AND t.movement_type='debit' AND t.result_status='OK' AND NOT t.rollback AND t.fingerprint=$4
 AND t.game_id=$5 AND t.round_id=$6 AND t.amount_minor=$7 AND t.balance_before-t.balance_after=t.amount_minor`;
export function postedDebits(){
 const hints=new Set();
 return {
  remember(key){
   if(!key)return;
   if(hints.size>=4096)hints.delete(hints.values().next().value);
   hints.add(key);
  },
  async read(key,pool,account,m){
   if(!hints.has(key)||!m.game_id||!m.round_id||m.rollback||m.type!=='debit'||m.amount<=0||m.player_id.startsWith('nw_s_'))return;
   try{
    const result=await pool.query({name:'sw_debit_replay_v1',text:proof,query_timeout:250,
     values:[account,m.transaction_id,m.player_id,fingerprint(m),m.game_id,m.round_id,m.amount]});
    if(result.rowCount===1)return response({status:'OK',balance:safeBalance(result.rows[0].balance)});
   }catch{/* Fall through to the original authenticated handler. */}
  }
 };
}
