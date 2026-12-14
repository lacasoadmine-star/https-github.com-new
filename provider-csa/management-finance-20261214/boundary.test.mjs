import test from 'node:test';import assert from 'node:assert/strict';
import {installFinanceBoundary} from './boundary.mjs';
test('only authenticated staff GET reaches the read-only report; original bodies pass through intact',async()=>{
 let identity={role:'agent',status:'active'},identityStatus=200,redirect=false,original,upstream,calls=0;
 const previous={async fetch(request){if(new URL(request.url).pathname==='/api/me'){assert.equal(request.headers.get('x-forwarded-for'),'192.0.2.1');return Response.json(identity,{status:identityStatus});}original=request;return new Response('original');}};
 const app=installFinanceBoundary(previous,{fetcher:async request=>{calls++;upstream=request;return redirect?new Response(null,{status:302,headers:{location:'https://foreign.invalid'}}):Response.json({ok:true});}}),env={PORTAL:'agent'};
 const req=(method='GET',origin='https://agentsystem.superwinn.net')=>new Request(origin+'/api/management-finance?summary=1',{method,headers:{cookie:'sw_session=fixture','x-forwarded-for':'192.0.2.1'},...method==='POST'?{body:'opaque'}:{}});
 assert.equal((await app.fetch(req(),env)).status,200);assert.equal(upstream.method,'GET');assert.equal(upstream.url,'https://superwin-csa-wallet-runtime-staging.up.railway.app/api/management-finance?summary=1');assert.equal(upstream.headers.get('cookie'),'sw_session=fixture');assert.equal(upstream.redirect,'manual');
 for(const method of['POST','PUT','DELETE'])assert.equal((await app.fetch(req(method),env)).status,405);
 assert.equal(calls,1);identity.role='player';assert.equal((await app.fetch(req(),env)).status,403);identity.role='owner';identity.status='blocked';assert.equal((await app.fetch(req(),env)).status,403);identity.status='active';identityStatus=401;assert.equal((await app.fetch(req(),env)).status,401);identityStatus=200;
 assert.equal((await app.fetch(req('GET','https://superwinn.net'),env)).status,404);assert.equal((await app.fetch(req(),{PORTAL:'player'})).status,404);
 redirect=true;assert.equal((await app.fetch(req(),env)).status,503);
 const unchanged=new Request('https://agentsystem.superwinn.net/api/original',{method:'POST',body:new Uint8Array([0,255,7,9])});await app.fetch(unchanged,env);assert.equal(original,unchanged);assert.deepEqual([...new Uint8Array(await original.arrayBuffer())],[0,255,7,9]);
});

test('original Worker compatibility date supports the finance route and redirect rejection',async()=>{
 const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
 const script=`const previous={fetch:async request=>new URL(request.url).pathname==='/api/me'?Response.json({role:'agent',status:'active'}):new Response('original')};const install=${installFinanceBoundary.toString()};export default install(previous,{fetcher:async request=>new URL(request.url).searchParams.has('redirect')?new Response(null,{status:302}):Response.json({ok:true,method:request.method,query:new URL(request.url).search})});`;
 const options={workers:[{name:'finance-fixture',modules:true,script,compatibilityDate:'2026-10-17',bindings:{PORTAL:'agent'}}]};
 const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 try{const r=await mf.dispatchFetch('https://agentsystem.superwinn.net/api/management-finance?summary=1');assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,method:'GET',query:'?summary=1'});assert.equal((await mf.dispatchFetch('https://agentsystem.superwinn.net/api/management-finance?redirect=1')).status,503);}finally{await mf.dispose();}
});
