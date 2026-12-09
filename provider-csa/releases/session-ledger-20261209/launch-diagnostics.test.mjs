import test from 'node:test';import assert from 'node:assert/strict';
import {reportLaunchStageFailure} from './worker.mjs';import {ProviderError} from './api.mjs';
test('launch-stage diagnostics expose only fixed phases and exception categories without raw errors or player data',()=>{
 const records=[],secret='PRIVATE-PLAYER-COOKIE-TOKEN-URL';
 reportLaunchStageFailure('native_identity',new TypeError(secret),r=>records.push(r));
 reportLaunchStageFailure('play_open',new SyntaxError(secret),r=>records.push(r));
 reportLaunchStageFailure(secret,{name:secret,message:secret,code:secret},r=>records.push(r));
 reportLaunchStageFailure('provider_session',new ProviderError('PROVIDER_INVALID_RESPONSE',502),r=>records.push(r));
 assert.deepEqual(records.map(r=>[r.stage,r.kind,r.providerError]),[['native_identity','TypeError',false],['play_open','SyntaxError',false],['unclassified','unclassified',false],['provider_session','Error',true]]);
 assert.doesNotMatch(JSON.stringify(records),/PRIVATE|COOKIE|TOKEN|URL|message|stack/);
 assert.doesNotThrow(()=>reportLaunchStageFailure('native_identity',new Error(secret),()=>{throw Error(secret);}));
});
