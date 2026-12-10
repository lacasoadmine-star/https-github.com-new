import test from'node:test';import assert from'node:assert/strict';import{installManagementBoundary}from'./boundary.mjs';
test('new management edge retains all existing routes and independently checks staff identity',async()=>{
 let role='owner',calls=0,forwards=[];const previous={async fetch(r){calls++;return new URL(r.url).pathname==='/api/me'?Response.json({role,status:'active'}):new Response('retained');}};
 const worker=installManagementBoundary(previous,{fetcher:async r=>{forwards.push(r);return Response.json({ok:true});}}),env={PORTAL:'agent'};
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
