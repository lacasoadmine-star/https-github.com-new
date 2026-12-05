#!/usr/bin/env bash
# Run with your existing active Player/Agent cookies. Never paste secret values into source.
# All amounts below are ETB minor units. These commands execute real money actions
# ONLY when RUN_PAID_CHECKS=true is explicitly set by the operator.
set -euo pipefail
: "${BASE_URL:=https://play.superwinn.net}"
curl --fail-with-body --silent --show-error "$BASE_URL/operations" -o /dev/null
curl --silent --show-error -o /dev/null -w 'invalid-signature HTTP %{http_code}\n' \
  -H 'Content-Type: application/json' -d '{}' "$BASE_URL/api/official/callback/debit"
: "${PLAYER_SESSION:?Set the existing Player sw_session cookie value}"
curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" "$BASE_URL/api/local/metrics"
curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" \
  -H "Origin: $BASE_URL" -H 'Content-Type: application/json' \
  -d '{"currency":"ETB","betAmount":"100","count":100,"dryRun":true}' "$BASE_URL/api/local/batch-sim"
if [[ ${RUN_PAID_CHECKS:-false} != true ]]; then exit 0; fi
task_dir=$(mktemp -d)
trap 'rm -rf "$task_dir"' EXIT
chmod 700 "$task_dir"
spin_key=$(node -e 'process.stdout.write(require("node:crypto").randomUUID())')
printf '{"currency":"ETB","betAmount":"100","idempotencyKey":"%s"}' "$spin_key" > "$task_dir/spin.json"
for attempt in 1 2; do
  curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" -H "Origin: $BASE_URL" \
    -H 'Content-Type: application/json' --data-binary "@$task_dir/spin.json" "$BASE_URL/api/local/spin"
done
withdraw_key=$(node -e 'process.stdout.write(require("node:crypto").randomUUID())')
printf '{"operation":"request","currency":"ETB","amount":"20000","idempotencyKey":"%s"}' "$withdraw_key" > "$task_dir/withdraw.json"
curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" -H "Origin: $BASE_URL" \
  -H 'Content-Type: application/json' --data-binary "@$task_dir/withdraw.json" "$BASE_URL/api/withdrawals" > "$task_dir/ticket.json"
# Request replay: same reservation and withdrawal ID, no second debit.
curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" -H "Origin: $BASE_URL" \
  -H 'Content-Type: application/json' --data-binary "@$task_dir/withdraw.json" "$BASE_URL/api/withdrawals"
if [[ ${CONFIRM_TEST_CASH_PAID:-false} == true ]]; then
  : "${AGENT_SESSION:?Use the Agent who actually paid the cash and made the Player deposit}"
  node --input-type=module - "$task_dir" <<'JS'
import fs from 'node:fs';const p=process.argv[2],t=JSON.parse(fs.readFileSync(p+'/ticket.json'));
fs.writeFileSync(p+'/settle.json',JSON.stringify({operation:'settle',id:t.id,code:t.withdrawalCode,confirmCashPaid:true}));
JS
  for attempt in 1 2; do
    curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$AGENT_SESSION" -H "Origin: $BASE_URL" \
      -H 'Content-Type: application/json' --data-binary "@$task_dir/settle.json" "$BASE_URL/api/withdrawals"
  done
else
  # Cleanly refund this test reservation when no actual cash payment was made.
  node --input-type=module - "$task_dir" <<'JS'
import fs from 'node:fs';const p=process.argv[2],t=JSON.parse(fs.readFileSync(p+'/ticket.json'));
fs.writeFileSync(p+'/cancel.json',JSON.stringify({operation:'cancel',id:t.id}));
JS
  curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$PLAYER_SESSION" -H "Origin: $BASE_URL" \
    -H 'Content-Type: application/json' --data-binary "@$task_dir/cancel.json" "$BASE_URL/api/withdrawals"
fi
# Signed official callback: use a genuine provider Player mapping, transaction and round.
# Do not send a fabricated provider credit to production for verification.
if [[ ${RUN_PROVIDER_DEBIT:-false} == true ]]; then
  : "${CSA_KEY_ID:?Set provider key ID}" "${CSA_SECRET:?Set provider signing secret}"
  : "${PROVIDER_PLAYER_ID:?Set existing mapped provider Player ID}"
  : "${PROVIDER_TRANSACTION_ID:?Set unique real provider transaction ID}"
  : "${PROVIDER_ROUND_ID:?Set the real provider round ID}"
  export CSA_KEY_ID CSA_SECRET PROVIDER_PLAYER_ID PROVIDER_TRANSACTION_ID PROVIDER_ROUND_ID
  node --input-type=module - "$task_dir" <<'JS'
import fs from 'node:fs';import{createHmac}from'node:crypto';
const p=process.argv[2],e=process.env,raw=JSON.stringify({action:'debit',playerId:e.PROVIDER_PLAYER_ID,transactionId:e.PROVIDER_TRANSACTION_ID,roundId:e.PROVIDER_ROUND_ID,amount:100,currency:'ETB'}),ts=String(Math.floor(Date.now()/1000));
fs.writeFileSync(p+'/official.json',raw);fs.writeFileSync(p+'/signed.headers','X-CSA-Key-Id: '+e.CSA_KEY_ID+'\nX-CSA-Timestamp: '+ts+'\nX-CSA-Signature: '+createHmac('sha256',e.CSA_SECRET).update(ts+'.'+raw).digest('hex')+'\n');
JS
  curl --fail-with-body --silent --show-error -H 'Content-Type: application/json' -H "@$task_dir/signed.headers" \
    --data-binary "@$task_dir/official.json" "$BASE_URL/api/official/callback/debit"
fi
if [[ -n ${OWNER_SESSION:-} ]]; then
  curl --fail-with-body --silent --show-error -H "Cookie: sw_session=$OWNER_SESSION" "$BASE_URL/api/dashboard/overview?period=day"
fi
