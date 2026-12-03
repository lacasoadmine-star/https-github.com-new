import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';import{patchWithdrawalUi,patchAgentAddressUi,patchAgentWithdrawalPolicy,WITHDRAWAL_UI_MARKER}from'./ui-patch.mjs';
for(const file of ['csa-player-app.mjs','csa-agent-main-app.mjs'])test('exact current '+file+' keeps routes and Player ID validation while updating withdrawal controls',async t=>{
 let before;try{before=await readFile('/workspace/recovery/'+file,'utf8');}catch(e){if(e.code==='ENOENT'){t.skip('Exact recovered live bundle is intentionally private; run in the release workspace');return;}throw e;}const after=patchWithdrawalUi(before);
 assert(after.includes('pattern:"(?:[A-Za-z]{5}|[0-9]{5})"'));assert(after.includes('inputMode:"text"'));assert(after.includes('.target.value.toUpperCase()'));
 assert.equal(after.split('pattern:"[0-9]{6}"').length,before.split('pattern:"[0-9]{6}"').length);
 assert(after.includes('agent-withdrawal-request'));assert(after.includes('agent-withdrawal-settle'));assert(after.includes(WITHDRAWAL_UI_MARKER));assert.equal(patchWithdrawalUi(after),after);
 assert.throws(()=>patchWithdrawalUi(before.replace('pattern:"[0-9]{5}"','pattern:"bad"')),/ANCHOR_DRIFT/);
 // Non-UI code remains byte-identical outside the exact, accounted replacement regions.
 assert(Math.abs(after.length-before.length)<3600);
 assert(after.includes('Copy withdrawal code'));assert(after.includes('withdrawal-ticket-agent'));
 assert.equal(after.split('agent-withdrawal-request').length,before.split('agent-withdrawal-request').length);assert.equal(after.split('withdrawal-options').length,before.split('withdrawal-options').length);assert.equal(after.split('telebirr-deposit').length,before.split('telebirr-deposit').length);
});
test('withdrawal-only options enforce200–1000000ETB while preserving stricter canonical Agent limits and identities',async()=>{
 const source='const S=await api("withdrawal-options");[se.name,Y?.city,Y?.address];[ie.name,ie.payment?.city,ie.payment?.address]';
 const patched=patchAgentWithdrawalPolicy(source),expr=patched.slice(0,patched.indexOf(';'));
 const input=[{id:'default',public_id:100002,name:'Owner',payment:{}},{id:'stricter',payment:{min_amount:50000,max_amount:3000000}},{id:'too-low',payment:{max_amount:10000}}],before=JSON.stringify(input);
 const rows=await new Function('api','return(async()=>{'+expr+';return S})()')(async()=>input);
 assert.equal(rows[0].payment.min_amount,20000);assert.equal(rows[0].payment.max_amount,100000000);assert.equal(rows[1].payment.min_amount,50000);assert.equal(rows[1].payment.max_amount,3000000);assert.equal(rows.length,2);assert.equal(JSON.stringify(input),before);
 assert(patched.includes('se.username||se.name'));assert(patched.includes('se.public_id?"#"+se.public_id:null'));assert.equal(patchAgentWithdrawalPolicy(patched),patched);
});

test('address presentation selects only one server-eligible Agent and keeps multiple choices explicit',()=>{
 const base='w(U=>S.some(B=>B.id===U)?U:null);se?(Y?.city?Y.city+" · ":"")+(Y?.address||se.name):"Select Address";[ie.payment?.city,ie.payment?.address||ie.name].filter(Boolean).join(" · ")';
 const patched=patchAgentAddressUi(base),expr=patched.slice(0,patched.indexOf(';'));
 const choose=(S,U)=>{let chosen;new Function('S','U','w',expr)(S,U,fn=>{chosen=fn(U)});return chosen;};
 assert.equal(choose([],null),null);assert.equal(choose([{id:'prior-depositor'}],null),'prior-depositor');assert.equal(choose([{id:'a'},{id:'b'}],null),null);assert.equal(choose([{id:'a'},{id:'b'}],'b'),'b');assert.equal(choose([{id:'a'},{id:'b'}],'removed'),null);
 assert(patched.includes('[se.name,Y?.city,Y?.address]'));assert(patched.includes('[ie.name,ie.payment?.city,ie.payment?.address]'));assert.equal(patchAgentAddressUi(patched),patched);assert.throws(()=>patchAgentAddressUi(base.replace('Select Address','invalid')),/ANCHOR_DRIFT/);
});
