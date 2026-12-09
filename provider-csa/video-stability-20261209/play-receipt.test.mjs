import test from 'node:test';import assert from 'node:assert/strict';
import {sealPlayReceipt,readPlayReceipt,clearPlayReceipt} from '../releases/video-stability-20261209/play-receipt.mjs';
const env={CSA_SECRET:'isolated-receipt-test-only-secret'},origin='https://superwinn.net',now=1800000000000;
const data={game_id:'fixture',play_id:'11111111-1111-4111-8111-111111111111',launch_url:'https://api.casinosoftwareaggregator.com/play/PRIVATE_PROVIDER_TOKEN',game_name:'Original game'};
const request=(cookie='sw_session='+'a'.repeat(64),host=origin)=>new Request(host+'/games/csa_fixture',{headers:{cookie}});
test('receipt hides the provider URL, is bound to native login/game/origin, and has a sixty-minute ceiling',async()=>{
 const cookie=await sealPlayReceipt(request(),env,data,{now,expires:now+24*3600000});assert.match(cookie,/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600$/);assert.doesNotMatch(cookie,/PRIVATE_PROVIDER_TOKEN|Original game/);
 const header='sw_session='+'a'.repeat(64)+'; '+cookie.split(';')[0];
 assert.deepEqual(await readPlayReceipt(request(header),env,'fixture',{now:now+3500000}),data);
 const altered=header.slice(0,-3)+(header.at(-3)==='A'?'B':'A')+header.slice(-2);
 for(const [req,game,at]of[[request(header),'other',now],[request(header.replace('a'.repeat(64),'b'.repeat(64))),'fixture',now],[request(header,'https://play.superwinn.net'),'fixture',now],[request(header),'fixture',now+3600000],[request(header),'fixture',now-10000],[request(altered),'fixture',now]])assert.equal(await readPlayReceipt(req,env,game,{now:at}),null);
 assert.equal(await sealPlayReceipt(request(''),env,data,{now}),null);assert.match(clearPlayReceipt(),/Max-Age=0$/);
});
test('only an explicitly authorized native heartbeat can supply the renewed lease; a short native expiry stays short',async()=>{
 const cookie=await sealPlayReceipt(request(),env,data,{now,expires:now+10000});assert.match(cookie,/Max-Age=10$/);
 assert.equal(await readPlayReceipt(request('sw_session='+'a'.repeat(64)+'; '+cookie.split(';')[0]),env,'fixture',{now:now+10001}),null);
 await assert.rejects(sealPlayReceipt(request(),env,{...data,launch_url:'https://attacker.invalid/game'},{now}),/PROVIDER_LAUNCH_INVALID/);
});
