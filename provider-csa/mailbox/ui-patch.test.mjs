import test from 'node:test';import assert from 'node:assert/strict';import{readFile}from'node:fs/promises';
import{swProviderNotifications,patchPlayerMailbox}from'./ui-patch.mjs';
const mailId='provider-mail:'+'a'.repeat(64),nativeId='native-notification';
const apiFor=ce=>new Function('ce','return ('+swProviderNotifications.toString()+')')(ce);
test('existing Messages combines native wallet records with private provider messages, retaining dates',async()=>{
 const calls=[],api=apiFor(async(path,body)=>{calls.push({path,body});return path==='notifications'?[{id:nativeId,created_at:'2026-12-04T20:00:00Z'}]:[{id:mailId,created_at:'2026-12-04T21:00:00Z'}];});
 const rows=await api();assert.deepEqual(rows.map(r=>r.id),[mailId,nativeId]);assert.deepEqual(calls.map(r=>r.path),['notifications','csa/messages']);
});
test('read/archive/restore never send provider record IDs to the financial notification API',async()=>{
 const calls=[],api=apiFor(async(path,body)=>{calls.push({path,body});return[];});
 await api({action:'archive',id:mailId});assert.deepEqual(calls.filter(c=>c.body),[{path:'csa/messages',body:{action:'archive',id:mailId}}]);calls.length=0;
 await api({action:'restore',ids:[mailId,nativeId]});assert.deepEqual(calls.filter(c=>c.body),[{path:'notifications',body:{action:'restore',ids:[nativeId]}},{path:'csa/messages',body:{action:'restore',ids:[mailId]}}]);calls.length=0;
 await api({read_all:true});assert.equal(calls.filter(c=>c.body).length,2);assert.deepEqual(calls.filter(c=>c.body).map(c=>c.path),['notifications','csa/messages']);
});
test('patch preserves existing Notifications controls and keeps staff on the original route',async t=>{
 let original;try{original=await readFile('/workspace/recovery/video-20261205-player-app.private.mjs','utf8');}catch(e){if(e.code==='ENOENT'){t.skip('Run with retained private public renderer');return;}throw e;}
 const after=patchPlayerMailbox(original);assert.equal(patchPlayerMailbox(after),after);assert.match(after,/providerInbox:!be/);assert.match(after,/swPlayerInbox\?swProviderNotifications/);assert.match(after,/notifications",payload/);
 for(const route of ['agent-withdrawal-request','agent-withdrawal-settle','login','register'])assert.equal(after.split('"'+route+'"').length,original.split('"'+route+'"').length);
 assert.throws(()=>patchPlayerMailbox(original.replace('function T1({action:c}){','function otherInbox(){')),/ANCHOR_DRIFT/);
});
