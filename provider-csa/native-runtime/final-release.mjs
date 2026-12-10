// Run AFTER all three unchanged private inline preloads and their existing
// source guards. An unrelated bootstrap change must fail before app startup.
import{createHash}from'node:crypto';import{gunzipSync,gzipSync}from'node:zlib';
import{repairHistoryRuntime}from'./history-query.mjs';import{repairPortalInstallRuntime}from'./portal-session-install.mjs';
import{repairNativeSchemaRuntime,repairActivityAlias}from'./repeat-schema.mjs';
import{repairWinnerPlanRuntime}from'./winners-plan.mjs';
import{repairOfficialOperationRounds}from'./official-operation-rounds.mjs';
import{repairOwnerPaymentKey}from'./owner-payment-key.mjs';
import{repairNativeAuthRate}from'./auth-rate-subject.mjs';
import{repairPaymentScopeRuntime}from'./payment-scope-runtime.mjs';
const original=gunzipSync(Buffer.from([1,2,3,4].map(n=>process.env['SW_SERVER_'+n]||'').join(''),'base64'));
if(createHash('sha256').update(original).digest('hex')!=='48cae53778ed42cc3a55f65fa672c5adde8ccaed2bfb97b465203beab08e6670')throw Error('NATIVE_FINAL_SOURCE_DRIFT');
const revised=repairPaymentScopeRuntime(repairNativeAuthRate(repairOwnerPaymentKey(repairOfficialOperationRounds(repairWinnerPlanRuntime(repairActivityAlias(repairNativeSchemaRuntime(repairPortalInstallRuntime(repairHistoryRuntime(original.toString('utf8')))))))))),packed=gzipSync(Buffer.from(revised)).toString('base64'),width=Math.ceil(packed.length/4);
const effectiveSha256=createHash('sha256').update(revised).digest('hex');if(effectiveSha256!=='22ce74a64316ca6ccd3d5e23d7ae177137b067afb49558ab158bc96e3cdf362e')throw Error('NATIVE_PAYMENT_SCOPE_OUTPUT_DRIFT');
for(let n=1;n<=4;n++)process.env['SW_SERVER_'+n]=packed.slice((n-1)*width,n*width);
console.info(JSON.stringify({event:'native_history_query_bounded',statementTimeoutMs:2000,originalPreloadsVerified:true,portalInstallGuard:true,financialWrites:0}));
console.info(JSON.stringify({event:'native_repeat_schema_guard',catalogExistenceChecks:true,activityDateAliasFixed:true,originalMissingObjectDdlRetained:true,financialWrites:0}));
console.info(JSON.stringify({event:'native_payment_scope_installed',effectiveSha256,prospectiveConsent:true,originalTransferEngine:true,recordedPendingWithdrawalsPreserved:true}));
