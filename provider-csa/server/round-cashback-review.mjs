import {createHash} from 'node:crypto';
import {accountIdentity, validateMessage} from './contract.mjs';

const recordedRound = `
  SELECT count(*)::text AS legs,
         coalesce(sum(t.amount_minor) FILTER (WHERE t.movement_type='debit'),0)::text AS bet,
         coalesce(sum(t.amount_minor) FILTER (WHERE t.movement_type='credit'),0)::text AS win,
         coalesce(bool_or(t.rollback),false) AS rolled_back
  FROM sw_csa.players p
  JOIN sw_csa.transactions t ON t.account_id=p.account_id AND t.user_id=p.user_id
       AND t.player_id=p.player_id AND t.currency=p.currency
  WHERE p.account_id=$1 AND p.player_id=$2 AND p.currency='ETB'
    AND t.game_id=$3 AND t.round_id=$4 AND t.result_status='OK'`;

// Use a server-retrieved entry from the provider's round history. An ended_at
// timestamp and matching amounts support review, but do not guarantee finality
// while provider credits and reversals are still eligible for delivery.
export async function reviewRoundCashback(db, {accountId, playerId, round}) {
  accountIdentity(accountId);
  if (!round?.game_id || !round.round_id || !Number.isSafeInteger(round.win) || round.win < 0 ||
      !Number.isSafeInteger(round.legs) || round.legs < 1 || typeof round.rolled_back !== 'boolean') {
    throw Error('INVALID_PROVIDER_ROUND');
  }
  const movement = validateMessage({type:'debit', player_id:playerId, currency:round.currency,
    transaction_id:round.round_id, round_id:round.round_id, game_id:round.game_id, amount:round.bet});
  const key = [accountId, movement.player_id, movement.game_id, movement.round_id];
  const reference = createHash('sha256').update(JSON.stringify(['csa-round-cashback-v1','ETB',...key])).digest('hex');
  const result = (status, cashbackMinor = null) => ({reference, currency:'ETB', status, cashbackMinor});
  if (round.rolled_back) return result('ROLLED_BACK', '0');
  const endedAt = typeof round.ended_at === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(round.ended_at)
    ? Date.parse(round.ended_at.replace(' ', 'T') + 'Z') : NaN;
  if (!Number.isFinite(endedAt)) return result('AWAITING_ROUND_END');
  const {rows:[stored]} = await db.query({text:recordedRound, values:key, query_timeout:1000});
  if (!stored || stored.rolled_back || stored.legs !== String(round.legs) ||
      stored.bet !== String(round.bet) || stored.win !== String(round.win)) {
    return result('NEEDS_RECONCILIATION');
  }
  const loss = BigInt(round.bet) - BigInt(round.win);
  if (loss <= 0n) return result('NO_LOSS', '0');
  return result('AWAITING_FINAL_SETTLEMENT', (loss / 5n).toString());
}
