import test from'node:test';import assert from'node:assert/strict';import{readOwnerPaymentKey}from'../native-runtime/owner-payment-key.mjs';
test('legacy stored credentials never override the current server key without a new explicit Owner save',async()=>{
 const env={CHECK_ET_API_KEY:'current-fixture-server-key',TELEBIRR_ACCOUNT:'fixture-receiver',SW_SETTINGS_KEY:'retained-encryption-key'};
 for(const value of[undefined,{}, {key:'old-fixture-ciphertext'}, {owner_managed_key:false,key:'old-fixture-ciphertext'}]){
  const result=await readOwnerPaymentKey({query:async()=>({rows:value?[{value}]:[]})},env,()=>{throw Error('Legacy key must not be decrypted');});assert.equal(result,env);
 }
 const changed=await readOwnerPaymentKey({query:async()=>({rows:[{value:{owner_managed_key:true,key:'new-fixture-ciphertext',account:'stale-receiver'}}]})},env,(value,settings)=>{assert.equal(value,'new-fixture-ciphertext');assert.equal(settings,env);return 'owner-saved-fixture-key';});
 assert.equal(changed.CHECK_ET_API_KEY,'owner-saved-fixture-key');assert.equal(changed.TELEBIRR_ACCOUNT,'fixture-receiver');assert.equal(changed.SW_SETTINGS_KEY,env.SW_SETTINGS_KEY);assert.equal(env.CHECK_ET_API_KEY,'current-fixture-server-key');
 await assert.rejects(()=>readOwnerPaymentKey({query:async()=>({rows:[{value:{owner_managed_key:true,key:'corrupt-fixture'}}]})},env,()=>{throw Error('Cannot decrypt');}),/Cannot decrypt/);
});
