import test from 'node:test';import assert from 'node:assert/strict';
import {readCatalogue} from '../releases/catalog-withdrawal-20261209/catalogue.mjs';
const snapshot={games:[{game_id:'enabled-only'}]};
test('concurrent catalogue readers share one bounded transient KV retry without serving a stale list',async()=>{
 const logs=[],pauses=[];let calls=0;
 const env={SSG_OFFICIAL_REFERENCES:{async get(key,options){assert.equal(key,'csa/catalog-v1');assert.deepEqual(options,{type:'json'});if(++calls===1)throw Error('KV GET failed: 503 PRIVATE_UNTRUSTED_CONTENT');return snapshot;}}};
 const options={log:r=>logs.push(r),pause:async ms=>{pauses.push(ms);}};
 const values=await Promise.all(Array.from({length:100},()=>readCatalogue(env,options)));
 assert.equal(calls,2);assert(values.every(v=>v===snapshot));assert.deepEqual(pauses,[25]);
 assert.deepEqual(logs,[{event:'csa_catalogue_read_failure',cause:'kv_service_error',attempt:1,retry:true}]);
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE_UNTRUSTED_CONTENT|enabled-only/);
});
test('a second failed immutable catalogue read propagates and removes the failed cache entry',async()=>{
 const logs=[];let calls=0;
 const env={SSG_OFFICIAL_REFERENCES:{async get(){calls++;if(calls<=2)throw Error('Network connection lost. PRIVATE_DATA');return snapshot;}}};
 const options={log:r=>logs.push(r),pause:async()=>{}};
 await assert.rejects(readCatalogue(env,options),/Network connection lost/);assert.equal(calls,2);
 assert.deepEqual(logs.map(r=>[r.attempt,r.retry]),[[1,true],[2,false]]);
 assert.equal(await readCatalogue(env,options),snapshot);assert.equal(calls,3);
 assert.doesNotMatch(JSON.stringify(logs),/PRIVATE_DATA/);
});
test('catalogue permission errors, cancellation, unknown failures and invalid snapshots are never silently retried',async()=>{
 for(const message of ['KV GET failed: 403 PRIVATE_DATA','operation canceled','programming failure PRIVATE_DATA']){
  let calls=0;const logs=[],error=Error(message);
  const env={SSG_OFFICIAL_REFERENCES:{async get(){calls++;throw error;}}};
  await assert.rejects(readCatalogue(env,{pause:async()=>{throw Error('UNEXPECTED_RETRY');},log:r=>logs.push(r)}),e=>e===error);
  assert.equal(calls,1);assert.equal(logs[0].retry,false);assert.doesNotMatch(JSON.stringify(logs),/PRIVATE_DATA/);
 }
 let calls=0;await assert.rejects(readCatalogue({SSG_OFFICIAL_REFERENCES:{async get(){calls++;return{games:[]};}}}),/CATALOGUE_UNAVAILABLE/);assert.equal(calls,1);
});
