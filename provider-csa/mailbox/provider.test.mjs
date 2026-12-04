import test from 'node:test';import assert from 'node:assert/strict';
import {providerContact,playerMessages} from './provider.mjs';
const id='zplay_'+'a'.repeat(48);
test('existing actual contact is preserved without provisioning another address',async()=>{
 const result=await providerContact({player_id:id,email:'actual@example.org'},{PLAYER_CONTACTS:{provision(){throw Error('should not be used');}}});assert.deepEqual(result,{email:'actual@example.org',managed:false});
});
test('private Messages requires the original canonical session and refuses cross-origin mutations',async()=>{
 let rpc=0,profiles=0;const env={CSA_WALLET:{async handle(request){profiles++;const cookie=request.headers.get('cookie');return cookie==='sw_session=fixture'?Response.json({player_id:id}):Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401});}},PLAYER_CONTACTS:{async notifications(actor,action){rpc++;assert.equal(actor,id);assert.deepEqual(action,{action:'read',id:'provider-mail:'+'b'.repeat(64)});return[];}}};
 const base='https://play.superwinn.net/api/csa/messages';
 assert.equal((await playerMessages(new Request(base),env)).status,401);assert.equal(rpc,0);
 const bad=new Request(base,{method:'POST',headers:{cookie:'sw_session=fixture',origin:'https://other.example','content-type':'application/json'},body:'{}'});assert.equal((await playerMessages(bad,env)).status,403);assert.equal(profiles,1);
 const body={action:'read',id:'provider-mail:'+'b'.repeat(64)},good=()=>new Request(base,{method:'POST',headers:{cookie:'sw_session=fixture',origin:'https://play.superwinn.net','content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await playerMessages(good(),env)).status,200);assert.equal(rpc,1);
 body.player_id='zplay_'+'c'.repeat(48);assert.equal((await playerMessages(good(),env)).status,400);assert.equal(rpc,1);
});
test('only a provisioned, reachable owned inbox can supply a missing provider contact',async()=>{
 let n=0;const profile={player_id:id,email:''},address='game+'+'a'.repeat(48)+'@players.superwinn.net';
 assert.deepEqual(await providerContact(profile,{PLAYER_CONTACTS:{async provision(p){n++;assert.equal(p,id);return{address};}}}),{email:address,managed:true});assert.equal(n,1);assert.equal(profile.email,'');
 for(const provision of [async()=>{throw Error('MAILBOX_TRANSPORT_UNVERIFIED');},async()=>({address:'invented@example.org'})])await assert.rejects(providerContact(profile,{PLAYER_CONTACTS:{provision}}),e=>e.code==='PLAYER_CONTACT_CONNECTION_UNAVAILABLE');
 assert.deepEqual(await providerContact(profile,{}),{managed:false});
});
