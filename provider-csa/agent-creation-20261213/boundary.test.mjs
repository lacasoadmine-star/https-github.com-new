import test from 'node:test';import assert from 'node:assert/strict';
import {installAgentCreation} from './boundary.mjs';
test('new Agent boundary forwards only its operation and preserves original requests',async()=>{
 const calls=[],body='{"request_id":"same-request","tier":"agent"}',previous={fetch:async request=>{calls.push(request);return new URL(request.url).pathname==='/api/me'?Response.json({id:'fixture',role:'agent',status:'active'}):new Response('original');}};
 const backend=[],guards=[];const worker=installAgentCreation(previous,{fetcher:async request=>{backend.push(request);return Response.json({ok:true});}}),env={PORTAL:'agent',STUDIO_GAMES:{fetch:async request=>{guards.push(request);return new Response(null,{status:204});}}};
 for(const path of['/','/api/transfer','/api/login','/api/operations','/games/csa_58069']){const request=new Request('https://agentsystem.superwinn.net'+path);assert.equal(await(await worker.fetch(request,env,{})).text(),'original');assert.equal(calls.at(-1),request);}
 const request=new Request('https://agentsystem.superwinn.net/api/agent-creation',{method:'POST',headers:{origin:'https://agentsystem.superwinn.net',cookie:'sw_session='+'a'.repeat(64),'content-type':'application/json','cf-connecting-ip':'192.0.2.1'},body});
 assert.equal((await worker.fetch(request,env,{})).status,200);assert.equal(backend.length,1);assert.equal(await backend[0].text(),body);assert.equal(backend[0].redirect,'manual');assert.equal(calls.at(-1).headers.get('cf-connecting-ip'),'192.0.2.1');
 assert.equal(guards.length,1);assert.equal(new URL(guards[0].url).pathname,'/api/users');assert.equal(guards[0].headers.get('origin'),'https://superwin-agent.apdiy61.workers.dev');
 const refused={...env,STUDIO_GAMES:{fetch:async()=>Response.json({error:'fixture-rate-limit'},{status:429})}};
 assert.equal((await worker.fetch(new Request(request.url,{method:'POST',headers:{origin:'https://agentsystem.superwinn.net','content-type':'application/json'},body}),refused,{})).status,429);
 assert.equal((await worker.fetch(new Request(request.url),{PORTAL:'player'},{})).status,404);
 assert.equal((await worker.fetch(new Request(request.url,{method:'POST',headers:{origin:'https://foreign.invalid'}}),env,{})).status,403);
 assert.equal((await worker.fetch(new Request(request.url,{method:'DELETE'}),env,{})).status,405);
 assert.equal(backend.length,1);
});
test('unsupported redirects and failed identity never reach a new operation',async()=>{
 const url='https://agentsystem.superwinn.net/api/agent-creation',env={PORTAL:'agent'};let reads=0;
 const previous={fetch:async()=>Response.json({id:'fixture',role:'owner',status:'active'})};
 const worker=installAgentCreation(previous,{fetcher:async()=>{reads++;return new Response(null,{status:302,headers:{location:'https://foreign.invalid'}});}});
 assert.equal((await worker.fetch(new Request(url),env,{})).status,503);assert.equal(reads,1);
 const denied=installAgentCreation({fetch:async()=>new Response(null,{status:401})},{fetcher:async()=>{throw Error('must not forward');}});
 assert.equal((await denied.fetch(new Request(url),env,{})).status,401);
});
