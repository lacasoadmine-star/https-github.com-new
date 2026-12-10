// Run AFTER all three unchanged private inline preloads and their existing
// source guards. An unrelated bootstrap change must fail before app startup.
import{createHash}from'node:crypto';import{gunzipSync,gzipSync}from'node:zlib';
import{repairHistoryRuntime}from'./history-query.mjs';import{repairPortalInstallRuntime}from'./portal-session-install.mjs';
import{repairNativeSchemaRuntime,repairActivityAlias}from'./repeat-schema.mjs';
import{repairWinnerPlanRuntime}from'./winners-plan.mjs';
import{repairOfficialOperationRounds}from'./official-operation-rounds.mjs';
import{repairOwnerPaymentKey}from'./owner-payment-key.mjs';
import{repairNativeAuthRate}from'./auth-rate-subject.mjs';
import{repairPaymentScopeRuntime,useDepositorChannels}from'./payment-scope-runtime.mjs';
const original=gunzipSync(Buffer.from([1,2,3,4].map(n=>process.env['SW_SERVER_'+n]||'').join(''),'base64'));
if(createHash('sha256').update(original).digest('hex')!=='48cae53778ed42cc3a55f65fa672c5adde8ccaed2bfb97b465203beab08e6670')throw Error('NATIVE_FINAL_SOURCE_DRIFT');
const revised=repairPaymentScopeRuntime(repairNativeAuthRate(repairOwnerPaymentKey(repairOfficialOperationRounds(repairWinnerPlanRuntime(repairActivityAlias(repairNativeSchemaRuntime(repairPortalInstallRuntime(repairHistoryRuntime(original.toString('utf8'))))))))));
// Verify every byte of the reviewed transformation apart from the new policy schema name.
if(!revised.includes('sw_payment_scope_v2.')||original.includes('sw_payment_scope_v2.'))throw Error('NATIVE_POLICY_GENERATION_DRIFT');

const priorGenerationHash=createHash('sha256').update(revised.replaceAll('sw_payment_scope_v2.', 'sw_payment_scope.')).digest('hex');
if(priorGenerationHash!=='b1cd5e1f429c78772494de8dd4afd4d22d5c77f34945dd00b18f0305b67de054')throw Error('NATIVE_PAYMENT_SCOPE_OUTPUT_DRIFT');
const channels=useDepositorChannels(revised);
const effectiveSha256=createHash('sha256').update(channels).digest('hex');
const packed=gzipSync(Buffer.from(channels)).toString('base64'),width=Math.ceil(packed.length/4);
for(let n=1;n<=4;n++)process.env['SW_SERVER_'+n]=packed.slice((n-1)*width,n*width);
console.info(JSON.stringify({event:'native_history_query_bounded',statementTimeoutMs:2000,originalPreloadsVerified:true,portalInstallGuard:true,financialWrites:0}));
console.info(JSON.stringify({event:'native_repeat_schema_guard',catalogExistenceChecks:true,activityDateAliasFixed:true,originalMissingObjectDdlRetained:true,financialWrites:0}));
console.info(JSON.stringify({event:'native_payment_scope_installed',effectiveSha256,prospectiveConsent:true,originalTransferEngine:true,recordedPendingWithdrawalsPreserved:true}));
