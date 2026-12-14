import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {queueFailure,repairSupportDiagnostics,swInvalidRoundRecord} from './support-diagnostics.mjs';

test('queue diagnostics never record free-form messages, account data or request inputs',()=>{
  assert.deepEqual(queueFailure({message:'private receipt, password or account content'}),{event:'support_queue_failure',type:'Error'});
  assert.deepEqual(queueFailure({name:'ReferenceError',message:'missingHelper is not defined'}),{event:'support_queue_failure',type:'ReferenceError',symbol:'missingHelper'});
  assert.equal(queueFailure(Object.assign(new Error('private database detail'),{code:'23505'})).code,'23505');
  assert.deepEqual(queueFailure({message:'ROUND_INVALID',status:400,stack:'Error: private\n    at checkRound (/private/account/key.mjs:1:2)'}),{event:'support_queue_failure',type:'Error',reason:'ROUND_INVALID',status:400,frames:['checkRound']});
  assert.equal(queueFailure({message:'private_account_100000'}).reason,undefined);
  const round=swInvalidRoundRecord({currency:'ETB',round_id:'private-round',game_id:15,bet:10,win:'20',rolled_back:false});
  assert.equal(round.roundFields.gameIdType,'number');assert.equal(round.roundFields.winValid,false);
  assert.ok(!JSON.stringify(queueFailure(round)).includes('private-round'));
});
test('existing queue result and original thrown error are preserved',async()=>{
  const logs=[];const sandbox=vm.createContext({console:{info:()=>{},warn:message=>logs.push(JSON.parse(message))}});
  const source='async function swAnswerQueue(request,db,env){if(request.fail)throw request.fail;return {request,db,env}}';
  vm.runInContext(repairSupportDiagnostics(source),sandbox);
  const request={id:'private'};const result=await sandbox.swAnswerQueue(request,2,3);
  assert.equal(result.request,request);assert.equal(result.db,2);assert.equal(result.env,3);
  const failure=new TypeError("Cannot read properties of undefined (reading 'day')");
  await assert.rejects(sandbox.swAnswerQueue({fail:failure}),error=>error===failure);
  assert.equal(logs[0].type,'TypeError');assert.equal(logs[0].subject,'undefined');assert.equal(logs[0].property,'day');
  assert.ok(!JSON.stringify(logs).includes('private'));
  assert.throws(()=>repairSupportDiagnostics(''),/SOURCE_DRIFT/);
  assert.throws(()=>repairSupportDiagnostics(repairSupportDiagnostics(source)),/SOURCE_DRIFT/);
});
