import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {queueFailure,repairSupportDiagnostics} from './support-diagnostics.mjs';

test('queue diagnostics never record free-form messages, account data or request inputs',()=>{
  assert.deepEqual(queueFailure(new Error('private receipt, password or account content')),{event:'support_queue_failure',type:'Error'});
  assert.deepEqual(queueFailure(new ReferenceError('missingHelper is not defined')),{event:'support_queue_failure',type:'ReferenceError',symbol:'missingHelper'});
  assert.equal(queueFailure(Object.assign(new Error('private database detail'),{code:'23505'})).code,'23505');
});
test('existing queue result and original thrown error are preserved',async()=>{
  const logs=[];const sandbox=vm.createContext({console:{warn:message=>logs.push(JSON.parse(message))}});
  const source='async function swAnswerQueue(request,db,env){if(request.fail)throw request.fail;return {request,db,env}}';
  vm.runInContext(repairSupportDiagnostics(source),sandbox);
  const request={id:'private'};const result=await sandbox.swAnswerQueue(request,2,3);
  assert.equal(result.request,request);assert.equal(result.db,2);assert.equal(result.env,3);
  const failure=new TypeError("Cannot read properties of undefined (reading 'day')");
  await assert.rejects(sandbox.swAnswerQueue({fail:failure}),error=>error===failure);
  assert.deepEqual(logs,[{event:'support_queue_failure',type:'TypeError',subject:'undefined',property:'day'}]);
  assert.throws(()=>repairSupportDiagnostics(''),/SOURCE_DRIFT/);
  assert.throws(()=>repairSupportDiagnostics(repairSupportDiagnostics(source)),/SOURCE_DRIFT/);
});
