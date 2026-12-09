import {WorkerEntrypoint} from 'cloudflare:workers';
import {providerRequest} from './api.mjs';
export class RoundHistory extends WorkerEntrypoint{
 async read({accountId,playerId,offset=0}){
  if(accountId!==this.env.CSA_KEY_ID||typeof playerId!=='string'||!/^[A-Za-z0-9_.@-]{1,64}$/.test(playerId)||!Number.isSafeInteger(offset)||offset<0||offset>100000)throw Error('INVALID_ROUND_SCOPE');
  const data=await providerRequest(this.env,'GET','/v1/players/'+encodeURIComponent(playerId)+'/rounds?currency=ETB&limit=10&offset='+offset);
  if(data.player_id!==playerId||!Array.isArray(data.rounds)||data.rounds.length>10||!Number.isSafeInteger(data.total)||data.total<0)throw Error('ROUND_HISTORY_INVALID');
  return{total:data.total,rounds:data.rounds.map(r=>({round_id:r.round_id,game_id:r.game_id,currency:r.currency,bet:r.bet,win:r.win,rolled_back:r.rolled_back,ended_at:r.settled_at||r.ended_at,confirmed:['SETTLED','COMPLETED'].includes(String(r.status||r.state||'').toUpperCase())&&(r.payout_settled===true||['SETTLED','COMPLETED'].includes(String(r.payout_status||'').toUpperCase()))&&(r.disputed===false||r.dispute_status==='NONE')}))};
 }
}
