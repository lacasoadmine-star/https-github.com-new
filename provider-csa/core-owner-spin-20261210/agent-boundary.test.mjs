import test from'node:test';import assert from'node:assert/strict';import{installOwnerAccountApi}from'./agent-boundary.mjs';
const origin='https://agentsystem.superwinn.net',path='/api/owner/account';
test('Owner boundary retains exact original requests and requires the independent active-owner check',async()=>{
 let role='agent',status='active',upstream=0,gates=0,identityHeaders;
 const previous={async fetch(r){if(new URL(r.url).pathname==='/api/me'){identityHeaders=r.headers;return Response.json({role,status});}return new Response('original');}};
 const env={PORTAL:'agent',STUDIO_GAMES:{async fetch(){gates++;return new Response(null,{status:204});}}};
 const body=' {"action":"profile", "reason":"Fixture only"} ';
 const handler=installOwnerAccountApi(previous,{async fetcher(r){upstream++;assert.equal(new URL(r.url).origin,'https://superwin-csa-wallet-runtime-staging.up.railway.app');assert.equal(r.headers.get('origin'),'https://superwin-agent.apdiy61.workers.dev');assert.equal(await r.text(),body);return Response.json({ok:true});}});
 const request=extra=>new Request(origin+path,{method:'POST',headers:{origin,cookie:'sw_session='+'a'.repeat(64),'content-type':'application/json','cf-connecting-ip':'192.0.2.3',...extra},body});
 assert.equal((await handler.fetch(request(),env,{})).status,403);assert.equal(upstream,0);
 role='owner';status='blocked';assert.equal((await handler.fetch(request(),env,{})).status,403);status='active';assert.equal((await handler.fetch(request({origin:'https://foreign.invalid'}),env,{})).status,403);
 assert.equal((await handler.fetch(request(),env,{})).status,200);assert.equal(upstream,1);assert.equal(gates,1);assert.equal(identityHeaders.get('cf-connecting-ip'),'192.0.2.3');assert.equal(identityHeaders.get('content-type'),null);
 const originalRequest=new Request(origin+'/api/transfer',{method:'POST',body:'original-signed-bytes'});const passthrough=installOwnerAccountApi({fetch(r){assert.equal(r,originalRequest);return new Response('retained');}});assert.equal(await(await passthrough.fetch(originalRequest,env,{})).text(),'retained');
});
test('an uncertain account POST is never replayed and guard failures remain failures',async()=>{
 let calls=0;const previous={fetch:async()=>Response.json({role:'owner',status:'active'})},env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
 const h=installOwnerAccountApi(previous,{fetcher:async()=>{calls++;throw Error('uncertain');}}),req=()=>new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
 assert.equal((await h.fetch(req(),env,{})).status,503);assert.equal(calls,1);
 env.STUDIO_GAMES.fetch=async()=>Response.json({error:'guard'}, {status:429});assert.equal((await h.fetch(req(),env,{})).status,429);assert.equal(calls,1);
});
test('credit, payment and provider-read bridges retain scope, query and exact one-shot bodies',async()=>{
 let role='owner';const calls=[];
 const env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
 const handler=installOwnerAccountApi({fetch:async()=>Response.json({role,status:'active'})},{fetcher:async request=>{
  calls.push({url:request.url,method:request.method,body:request.method==='POST'?await request.text():null,cookie:request.headers.get('cookie')});
  return Response.json({ok:true});
 }});
 const request=(p,method='GET')=>new Request(origin+p,{method,headers:{origin,cookie:'sw_session=fixture','content-type':'application/json'},...(method==='POST'?{body:' {"action":"fixture-readback"} '}:{})});
 for(const p of['/api/owner-funding','/api/bt-management']){
  assert.equal((await handler.fetch(request(p),env,{})).status,200);
  assert.equal((await handler.fetch(request(p,'POST'),env,{})).status,200);
 }
 assert.equal((await handler.fetch(request('/api/dashboard/overview?period=month'),env,{})).status,200);
 assert.equal(new URL(calls.at(-1).url).search,'?period=month');
 assert.equal(calls.length,5);assert(calls.every(c=>c.cookie==='sw_session=fixture'));
 assert(calls.filter(c=>c.method==='POST').every(c=>c.body===' {"action":"fixture-readback"} '));
 role='agent';
 for(const p of['/api/owner-funding','/api/bt-management','/api/dashboard/overview?period=day'])assert.equal((await handler.fetch(request(p),env,{})).status,403);
 assert.equal(calls.length,5);
 assert.equal((await handler.fetch(request('/api/bt-management?unexpected=1'),env,{})).status,403);
 assert.equal((await handler.fetch(request('/api/dashboard/overview','POST'),env,{})).status,405);
});
