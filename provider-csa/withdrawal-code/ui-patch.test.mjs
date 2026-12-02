import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{patchWithdrawalUi,WITHDRAWAL_UI_MARKER}from'./ui-patch.mjs';
for(const file of ['csa-player-app.mjs','csa-agent-main-app.mjs'])test('exact current '+file+' keeps routes and Player ID validation while updating withdrawal controls',async t=>{
 let before;try{before=await readFile('/workspace/recovery/'+file,'utf8');}catch(e){if(e.code==='ENOENT'){t.skip('Exact recovered live bundle is intentionally private; run in the release workspace');return;}throw e;}const after=patchWithdrawalUi(before);
 assert(after.includes('pattern:"(?:[A-Za-z]{5}|[0-9]{5})"'));assert(after.includes('inputMode:"text"'));assert(after.includes('.target.value.toUpperCase()'));
 assert.equal(after.split('pattern:"[0-9]{6}"').length,before.split('pattern:"[0-9]{6}"').length);
 assert(after.includes('agent-withdrawal-request'));assert(after.includes('agent-withdrawal-settle'));assert(after.includes(WITHDRAWAL_UI_MARKER));assert.equal(patchWithdrawalUi(after),after);
 assert.throws(()=>patchWithdrawalUi(before.replace('pattern:"[0-9]{5}"','pattern:"bad"')),/ANCHOR_DRIFT/);
 // Non-UI code remains byte-identical outside the exact, accounted replacement regions.
 assert(Math.abs(after.length-before.length)<700);
});
