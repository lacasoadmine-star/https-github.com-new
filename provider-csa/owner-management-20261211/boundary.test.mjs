import test from'node:test';import assert from'node:assert/strict';import{installManagementBoundary}from'./boundary.mjs';
test('new management edge retains all existing routes and independently checks staff identity',async()=>{
 let role='owner',calls=0,forwards=[];const previous={async fetch(r){calls++;return new URL(r.url).pathname==='/api/me'?Response.json({role,status:'active'}):new Response('retained');}};
 const worker=installManagementBoundary(previous,{fetcher:async r=>{forwards.push(r);return Response.json({ok:true});}}),env={PORTAL:'agent',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}};
 const get=path=>worker.fetch(new Request('https://agentsystem.superwinn.net'+path,{headers:{cookie:'sw_session='+'a'.repeat(64)}}),env,{});
 assert.equal(await(await get('/games/existing')).text(),'retained');assert.equal(forwards.length,0);
 assert.equal((await get('/api/owner/directory?q=test')).status,200);assert.equal(new URL(forwards.at(-1).url).search,'?q=test');
 role='agent';for(const p of['/api/owner/directory','/api/owner/summary','/api/owner/audit'])assert.equal((await get(p)).status,403);
 assert.equal((await get('/api/owner-payment-review')).status,200);assert.equal(new URL(forwards.at(-1).url).pathname,'/api/bt-management');
 role='player';assert.equal((await get('/api/owner-payment-review')).status,403);
 role='owner';const req=origin=>new Request('https://agentsystem.superwinn.net/api/owner/access',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'});
 assert.equal((await worker.fetch(req('https://foreign.invalid'),env,{})).status,403);
 assert.equal((await worker.fetch(req('https://agentsystem.superwinn.net'),env,{})).status,200);
 assert.equal((await worker.fetch(new Request('https://foreign.invalid/api/owner/summary'),env,{})).status,404);
});
test('management preserves the existing client identity and financial preflight without replaying a POST',async()=>{
 const origin='https://agentsystem.superwinn.net',cookie='sw_session='+'a'.repeat(64),body=' {"operation":"reject","id":"fixture","key":"same-request"} ';
 let calls=0,gateStatus=204,uncertain=false;
 const previous={async fetch(r){
  assert.equal(r.method,'GET');assert.equal(new URL(r.url).pathname,'/api/me');
  assert.equal(r.headers.get('cookie'),cookie);assert.equal(r.headers.get('cf-connecting-ip'),'192.0.2.3');
  assert.equal(r.headers.get('user-agent'),'Existing Agent browser');assert.equal(r.headers.get('origin'),origin);
  for(const key of ['content-type','content-length','content-encoding','x-guard-content-length'])assert.equal(r.headers.get(key),null);
  return Response.json({role:'agent',status:'active'});
 }};
 const env={PORTAL:'agent',STUDIO_GAMES:{async fetch(r){
  assert.equal(r.url,'https://gate/api/bt-management');assert.equal(r.method,'POST');
  assert.equal(r.headers.get('cf-connecting-ip'),'192.0.2.3');assert.equal(r.headers.get('origin'),'https://superwin-agent.apdiy61.workers.dev');
  assert.equal(r.headers.get('x-guard-content-length'),String(body.length));
  return gateStatus===204?new Response(null,{status:204}):Response.json({error:'RATE_LIMITED'},{status:gateStatus});
 }}};
 const worker=installManagementBoundary(previous,{async fetcher(r){calls++;assert.equal(await r.text(),body);assert.equal(r.headers.get('cookie'),cookie);if(uncertain)throw Error('Uncertain result');return Response.json({ok:true});}});
 const request=()=>new Request(origin+'/api/owner-payment-review',{method:'POST',headers:{origin,cookie,'cf-connecting-ip':'192.0.2.3','user-agent':'Existing Agent browser','content-type':'application/json','content-length':String(body.length),'x-guard-content-length':'999'},body});
 assert.equal((await worker.fetch(request(),env,{})).status,200);assert.equal(calls,1);
 gateStatus=429;assert.equal((await worker.fetch(request(),env,{})).status,429);assert.equal(calls,1);
 gateStatus=204;uncertain=true;assert.equal((await worker.fetch(request(),env,{})).status,503);assert.equal(calls,2);
});
