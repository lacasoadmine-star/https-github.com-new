import test from 'node:test';import assert from 'node:assert/strict';
import {providerContact} from './provider.mjs';
const id='zplay_'+'a'.repeat(48);
test('existing actual contact is preserved without provisioning another address',async()=>{
 const result=await providerContact({player_id:id,email:'actual@example.org'},{PLAYER_CONTACTS:{provision(){throw Error('should not be used');}}});assert.deepEqual(result,{email:'actual@example.org',managed:false});
});
test('only a provisioned, reachable owned inbox can supply a missing provider contact',async()=>{
 let n=0;const profile={player_id:id,email:''},address='game+'+'a'.repeat(48)+'@players.superwinn.net';
 assert.deepEqual(await providerContact(profile,{PLAYER_CONTACTS:{async provision(p){n++;assert.equal(p,id);return{address};}}}),{email:address,managed:true});assert.equal(n,1);assert.equal(profile.email,'');
 for(const provision of [async()=>{throw Error('MAILBOX_TRANSPORT_UNVERIFIED');},async()=>({address:'invented@example.org'})])await assert.rejects(providerContact(profile,{PLAYER_CONTACTS:{provision}}),e=>e.code==='PLAYER_CONTACT_CONNECTION_UNAVAILABLE');
 assert.deepEqual(await providerContact(profile,{}),{managed:false});
});
