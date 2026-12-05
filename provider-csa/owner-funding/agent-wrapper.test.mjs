import test from 'node:test';import assert from 'node:assert/strict';
import {installOwnerFunding} from './agent-wrapper.mjs';
const origin='https://superwin-agent.apdiy61.workers.dev';
test('funding uses original gate and only forwards session/origin/content-type to canonical backend',async()=>{
 let gate=0,backend=0;
 const app=installOwnerFunding({fetch(){throw Error('legacy must not handle funding');}},{fetchBackend:async r=>{backend++;assert.equal(r.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app/api/owner-funding');assert.equal(r.redirect,'manual');assert.equal(r.headers.get('cookie'),'sw_session=fixture');assert.equal(r.headers.get('authorization'),null);assert.equal(await r.text(),'{}');return Response.json({ok:true});}});
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async r=>{gate++;assert.equal(r.url,'https://gate/api/owner-funding');return new Response(null,{status:204});}}};
 const r=await app.fetch(new Request(origin+'/api/owner-funding',{method:'POST',headers:{origin,cookie:'sw_session=fixture','content-type':'application/json',authorization:'unrelated'},body:'{}'}),env);
 assert.equal(r.status,200);assert.equal(gate,1);assert.equal(backend,1);assert.equal(r.headers.get('cache-control'),'private, no-store');
});
test('backend redirects cannot forward the owner session or appear successful',async()=>{
 let calls=0;
 const app=installOwnerFunding({},{fetchBackend:async request=>{calls++;assert.equal(request.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://other.example/'}});}});
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
 const response=await app.fetch(new Request(origin+'/api/owner-funding',{headers:{cookie:'sw_session=fixture'}}),env);
 assert.equal(response.status,503);assert.equal(response.headers.get('location'),null);assert.equal(calls,1);
});
test('bad origins, player portal and gate refusal never reach the funding backend',async()=>{
 let calls=0;const app=installOwnerFunding({},{fetchBackend:()=>{calls++;}}),env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response('blocked',{status:403})}};
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding',{method:'POST',body:'{}'}),env)).status,403);
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding'),{...env,PORTAL:'player'})).status,404);
 assert.equal((await app.fetch(new Request(origin+'/api/owner-funding'),env)).status,403);assert.equal(calls,0);
});
test('owned Agent hostname keeps original Lacaso session and canonical write origin',async()=>{
 const alias='https://agentsystem.superwinn.net';let calls=0;
 const app=installOwnerFunding({},{fetchBackend:async request=>{calls++;assert.equal(request.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app/api/owner-funding');assert.equal(request.headers.get('origin'),origin);assert.equal(request.headers.get('cookie'),'sw_session=fixture');assert.equal(await request.text(),'{"confirmed":true}');return Response.json({ok:true});}});
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
 const good=await app.fetch(new Request(alias+'/api/owner-funding',{method:'POST',headers:{origin:alias,cookie:'sw_session=fixture','content-type':'application/json'},body:'{"confirmed":true}'}),env);
 assert.equal(good.status,200);assert.equal(calls,1);
 assert.equal((await app.fetch(new Request(alias+'/api/owner-funding',{method:'POST',headers:{origin:'https://foreign.test'},body:'{}'}),env)).status,403);assert.equal(calls,1);
});
test('administrative overview is GET-only, keeps query/session, and strips operator/provider proofs at the browser boundary',async()=>{
 let calls=0;const app=installOwnerFunding({fetch:async request=>{assert.equal(new URL(request.url).pathname,'/api/me');return Response.json({role:'owner',status:'active'});}},{fetchBackend:async request=>{calls++;assert.equal(request.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app/api/dashboard/overview?period=month');assert.equal(request.headers.get('cookie'),'sw_session=fixture');assert.equal(request.headers.get('x-operator-signature'),null);assert.equal(request.headers.get('x-csa-signature'),null);return Response.json({status:'OK'});}});
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async r=>{assert.equal(r.url,'https://gate/api/dashboard/overview');return new Response(null,{status:204});}}};
 assert.equal((await app.fetch(new Request('https://agentsystem.superwinn.net/api/dashboard/overview?period=month',{headers:{cookie:'sw_session=fixture','x-operator-signature':'not-forwarded','x-csa-signature':'not-forwarded'}}),env)).status,200);
 assert.equal((await app.fetch(new Request('https://agentsystem.superwinn.net/api/dashboard/overview',{method:'POST',body:'{}'}),env)).status,405);assert.equal(calls,1);
});
