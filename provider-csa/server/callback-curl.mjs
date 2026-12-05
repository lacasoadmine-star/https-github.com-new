// Generates and executes an actual signed curl invocation; no shell interpolation
// and no credentials in command arguments. Use ONLY a disposable fixture account.
import{createHmac}from'node:crypto';
import{spawnSync}from'node:child_process';
const [action='debit',transactionId='example-debit',amountText='100',originalTransactionId]=process.argv.slice(2);
if(!process.env.CSA_CALLBACK_TEST_BASE||!process.env.CSA_TEST_PLAYER_ID||!process.env.CSA_KEY_ID||!process.env.CSA_SECRET)throw Error('TEST_BASE_PLAYER_AND_PROVIDER_CREDENTIALS_REQUIRED');
if(process.env.CSA_ALLOW_TEST_MUTATIONS!=='owned-disposable-fixture')throw Error('DISPOSABLE_FIXTURE_ONLY');
if(!['debit','credit','rollback','cancel'].includes(action))throw Error('INVALID_ACTION');
const amount=Number(amountText);if(!Number.isSafeInteger(amount)||amount<=0)throw Error('POSITIVE_MINOR_UNITS_REQUIRED');
const raw=JSON.stringify({action,userId:process.env.CSA_TEST_PLAYER_ID,currency:'ETB',amount,transactionId,roundId:'curl-round-1',...(originalTransactionId?{originalTransactionId}:{})}),timestamp=String(Math.floor(Date.now()/1000));
const signature=process.env.CSA_TEST_INVALID_HMAC==='true'?'0'.repeat(64):createHmac('sha256',process.env.CSA_SECRET).update(timestamp+'.'+raw).digest('hex');
const quote=v=>JSON.stringify(v);
const config=['silent','show-error','include','request = "POST"','url = '+quote(new URL('/api/wallet/callback/'+action,process.env.CSA_CALLBACK_TEST_BASE).href),'header = "Content-Type: application/json"','header = '+quote('X-CSA-Key-Id: '+process.env.CSA_KEY_ID),'header = '+quote('X-CSA-Timestamp: '+timestamp),'header = '+quote('X-CSA-Signature: '+signature),'data-binary = '+quote(raw)].join('\n');
const child=spawnSync('curl',['--config','-'],{input:config,encoding:'utf8'});process.stdout.write(child.stdout||'');process.stderr.write(child.stderr||'');process.exitCode=child.status||0;
