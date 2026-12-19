import {AsyncLocalStorage} from 'node:async_hooks';

// Internal-only. A queued movement must still resolve to the exact grant
// chosen at admission when the wallet creates its canonical journal entry.
export const settlementContext=new AsyncLocalStorage();
export function assertCreditGrant(grant,user,m){
 const job=settlementContext.getStore();
 if(!job)return;
 if(Date.now()>=job.expires||grant!==job.play_session_id||user!==job.user_id||m.transaction_id!==job.transaction_id||
   m.type!=='credit'||m.rollback||m.amount!==job.amount||m.game_id!==job.game_id||
   m.player_id!==job.player_id||m.round_id!==job.round_id)throw Error('CREDIT_BINDING_CHANGED');
}
