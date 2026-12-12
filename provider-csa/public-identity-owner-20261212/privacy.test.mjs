import {test} from 'node:test';
import assert from 'node:assert/strict';
import {privateAgent} from './private-agent.mjs';
test('management pages and private JSON remain unindexed while original auth and financial responses pass through',async()=>{
 for(const status of [200,401,403,503]){
  const request=new Request('https://agentsystem.superwinn.net/api/owner-funding',{method:'POST',headers:{cookie:'fixture=retained','content-type':'application/json'},body:'{"amount":"10.01"}'}),env={fixture:true},ctx={};
  const handler=privateAgent({async fetch(r,e,c){assert.equal(r,request);assert.equal(e,env);assert.equal(c,ctx);assert.equal(await r.text(),'{"amount":"10.01"}');return new Response('{"original":true}',{status,headers:{'content-type':'application/json','cache-control':'private, no-store','set-cookie':'fixture=retained; Secure; HttpOnly'}});}});
  const r=await handler.fetch(request,env,ctx);assert.equal(r.status,status);assert.equal(await r.text(),'{"original":true}');assert.equal(r.headers.get('x-robots-tag'),'noindex, nofollow, noarchive');assert.equal(r.headers.get('set-cookie'),'fixture=retained; Secure; HttpOnly');assert.equal(r.headers.get('cache-control'),'private, no-store');
 }
});
