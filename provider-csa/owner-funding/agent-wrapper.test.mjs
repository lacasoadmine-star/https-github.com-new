import test from 'node:test';import assert from 'node:assert/strict';
import {installOwnerFunding} from './agent-wrapper.mjs';
const origin='https://superwin-agent.apdiy61.workers.dev';
test('funding uses original gate and only forwards session/origin/content-type to canonical backend',async()=>{
 let gate=0,backend=0;
 const app=installOwnerFunding({fetch(){throw Error('legacy must not handle funding');}},{fetchBackend:async r=>{backend++;assert.equal(r.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app/api/owner-funding');assert.equal(r.headers.get('cookie'),'sw_session=fixture');assert.equal(r.headers.get('authorization'),null);assert.equal(await r.text(),'{}');return Response.json({ok:true});}});
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async r=>{gate++;assert.equal(r.url,'https://gate/api/owner-funding');return new Response(null,{status:204});}}};
 const r=await app.fetch(new Request(origin+'/api/owner-funding',{method:'POST',headers:{origin,cookie:'sw_session=fixture','content-type':'application/json',authorization:'unrelated'},body:'{}'}),env);
 assert.equal(r.status,200);assert.equal(gate,1);assert.equal(backend,1);assert.equal(r.headers.get('cache-control'),'private, no-store');
});
test('bad origins, player portal and gate refusal never reach the funding backend',async()=>{
 let calls=0;const app=installOwnerFunding({},{fetchBackend:()=>{calls++;}}),env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response('blocked',{status:403})}};
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding',{method:'POST',body:'{}'}),env)).status,403);
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding'),{...env,PORTAL:'player'})).status,404);
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding'),env)).status,403);assert.equal(calls,0);
});
