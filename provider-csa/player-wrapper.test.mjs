import test from 'node:test';import assert from 'node:assert/strict';import {installStudioGames,canonicalPortalRequest,brandedPortalRedirect}from'./player-wrapper.mjs';
test('new provider requests use the binding with exactly their original request',async()=>{const seen=[],old=[];const app=installStudioGames({fetch:r=>{old.push(r);return new Response('old');}});const env={PORTAL:'player',STUDIO_GAMES:{fetch:r=>{seen.push(r);return new Response('provider');}}};for(const path of ['/api/csa/games','/api/csa/launch','/api/csa/wallet','/provider-games/','/csa-assets-r2/game.mjs','/games/csa_123']){const r=new Request('https://player.test'+path);assert.equal(await(await app.fetch(r,env,{})).text(),'provider');assert.equal(seen.at(-1),r);}assert.equal(old.length,0);});
test('old authentication, wallet, existing game and lifecycle retain their implementation',async()=>{const seen=[];const old={identity:34,fetch(r){seen.push(r);return new Response('retained');},scheduled(){return this.identity;}};const app=installStudioGames(old);for(const path of ['/api/config','/api/machine-session','/games/multi_hot_5_native','/games/foxy_hot_20_native','/games/habesha_fortune_5_native']){const r=new Request('https://player.test'+path);assert.equal(await(await app.fetch(r,{PORTAL:'player',STUDIO_GAMES:{fetch:async()=>new Response(null,{status:204})}},{})).text(),'retained');assert.equal(seen.at(-1),r);}assert.equal(app.scheduled(),34);});
test('edge gate sees trusted declaration without consuming the original money request',async()=>{let gate,original;const app=installStudioGames({fetch:r=>{original=r;return new Response('original');}}),request=new Request('https://player.test/api/withdrawal',{method:'POST',headers:{origin:'https://player.test','content-type':'application/json','content-length':'15','x-guard-content-length':'0'},body:'{"amount":"10"}'});const response=await app.fetch(request,{PORTAL:'player',STUDIO_GAMES:{fetch:async r=>{gate=r;return new Response(null,{status:204});}}},{});assert.equal(await response.text(),'original');assert.equal(original,request);assert.equal(await original.text(),'{"amount":"10"}');assert.equal(gate.url,'https://gate/api/withdrawal');assert.equal(gate.headers.has('content-length'),false);assert.equal(gate.headers.get('x-guard-content-length'),'15');assert.equal(gate.body,null);});
test('VPN/rate rejection stops original authentication or financial handlers',async()=>{let touched=false;const app=installStudioGames({fetch:()=>{touched=true;return new Response('old')}});const r=await app.fetch(new Request('https://player.test/api/login',{method:'POST',body:'{}'}),{PORTAL:'player',STUDIO_GAMES:{fetch:async()=>Response.json({error:'VPN_OR_PROXY_NOT_ALLOWED'},{status:403})}},{});assert.equal(r.status,403);assert.equal(touched,false);});
test('network classification availability never authenticates a session or authorizes an original wallet request',async()=>{
 const {handleRequestGate}=await import('./security/gate.mjs');let originalCalls=0;
 const app=installStudioGames({fetch:r=>{originalCalls++;assert.equal(r.headers.get('cookie'),'unchanged-original-cookie');return Response.json({error:'LOGIN_REQUIRED'},{status:401});}});
 const e={PORTAL:'player',STUDIO_GAMES:{fetch:r=>handleRequestGate(r,{REQUEST_GUARD_SECRET:'isolated-guard-secret-at-least-thirty-two-bytes',REQUEST_GUARD:{getByName(){return{check:async()=>({status:204,coverage:'unclassified'})}}}})}};
 for(const path of['/api/me','/api/login','/api/withdrawal']){const r=await app.fetch(new Request('https://superwinn.net'+path,{method:path==='/api/me'?'GET':'POST',headers:{origin:'https://superwinn.net','cf-connecting-ip':'203.0.113.7',cookie:'unchanged-original-cookie'},...(path==='/api/me'?{}:{body:'{}'})}),e,{});assert.equal(r.status,401);assert.equal((await r.json()).error,'LOGIN_REQUIRED');}
 assert.equal(originalCalls,3);
});

const aliases=[
 ['player','https://superwinn.net','https://superwin-player.apdiy61.workers.dev'],
 ['player','https://www.superwinn.net','https://superwin-player.apdiy61.workers.dev'],
 ['player','https://play.superwinn.net','https://superwin-player.apdiy61.workers.dev'],
 ['agent','https://agent.superwinn.net','https://superwin-agent.apdiy61.workers.dev'],
 ['agent','https://agentsystem.superwinn.net','https://superwin-agent.apdiy61.workers.dev']
];
test('owned aliases use the unchanged portal login implementation with exact cookie, referrer and body bytes',async()=>{
 for(const [portal,origin,canonical]of aliases){
  let received,gate;const bytes=Uint8Array.from([0,255,10,13,34,92,128,123,125]);
  const path='/api/login?next=%2Fgames%2Fcsa_123&value=a+b#keep';
  const request=new Request(origin+path,{method:'POST',headers:{origin,cookie:'sw_session=fixture; other=unchanged',referer:origin+'/?view=games','content-type':'application/octet-stream','content-length':String(bytes.length),'x-csa-signature':'fixture-signature'},body:bytes});
  const app=installStudioGames({fetch:r=>{received=r;return new Response('retained');}});
  await app.fetch(request,{PORTAL:portal,STUDIO_GAMES:{fetch:async r=>{gate=r;return new Response(null,{status:204});}}},{});
  assert.equal(received.url,canonical+path);assert.equal(received.method,'POST');
  assert.equal(received.headers.get('origin'),canonical);assert.equal(received.headers.get('cookie'),'sw_session=fixture; other=unchanged');
  assert.equal(received.headers.get('referer'),origin+'/?view=games');assert.equal(received.headers.get('x-csa-signature'),'fixture-signature');
  assert.deepEqual(new Uint8Array(await received.arrayBuffer()),bytes);
  assert.equal(gate.url,'https://gate/api/login');assert.equal(gate.body,null);assert.equal(gate.headers.get('origin'),canonical);
  assert.equal(gate.headers.get('x-guard-content-length'),String(bytes.length));
 }
});
test('unknown hosts, other portals, plaintext and nonstandard ports do not gain the alias',()=>{
 for(const [portal,url]of [
  ['player','https://superwinn.net.attacker.test/api/login'],['player','https://agent.superwinn.net/api/login'],
  ['agent','https://superwinn.net/api/login'],['player','http://superwinn.net/api/login'],
  ['player','https://superwinn.net:8443/api/login'],['unknown','https://superwinn.net/api/login']
 ]){const request=new Request(url);assert.equal(canonicalPortalRequest(request,portal),request);}
});
test('a foreign origin stays rejected rather than receiving the owned alias',async()=>{
 for(const foreign of ['https://attacker.test','https://agent.superwinn.net','null']){
  let touched=false;const request=new Request('https://superwinn.net/api/login',{method:'POST',headers:{origin:foreign},body:'{}'});
  const app=installStudioGames({fetch:()=>{touched=true;return new Response('old');}});
  const response=await app.fetch(request,{PORTAL:'player',STUDIO_GAMES:{fetch:r=>{assert.equal(r.headers.get('origin'),foreign);return Response.json({error:'ORIGIN_NOT_ALLOWED'},{status:403});}}},{});
  assert.equal(response.status,403);assert.equal(touched,false);
 }
 const request=new Request('https://superwinn.net/api/me',{headers:{referer:'https://superwinn.net/'}});
 const canonical=canonicalPortalRequest(request,'player');assert.equal(canonical.headers.has('origin'),false);assert.equal(canonical.headers.get('referer'),'https://superwinn.net/');
});
test('provider public origins and signed callback requests remain the exact original request',async()=>{
 const seen=[];const app=installStudioGames({fetch:()=>{throw Error('legacy unexpectedly used');}});
 for(const [portal,origin]of aliases){
  const paths=portal==='player'?['/api/csa/launch','/api/csa/wallet','/games/csa_123','/provider-games/','/api/history']:['/api/agent-withdrawal-settle'];
  for(const path of paths){
   const request=new Request(origin+path,{method:'POST',headers:{origin,'x-csa-signature':'exact-signature','content-type':'application/json'},body:' { "raw" : 1 }\n'});
   const response=await app.fetch(request,{PORTAL:portal,STUDIO_GAMES:{fetch:r=>{seen.push(r);return new Response('provider');}}},{});
   assert.equal(await response.text(),'provider');assert.equal(seen.at(-1),request);assert.equal(request.headers.get('origin'),origin);
   assert.equal(await request.text(),' { "raw" : 1 }\n');
  }
 }
});
test('presentation uses the incoming public origin while the old page renderer receives its canonical origin',async()=>{
 const requests=[],old=[];const app=installStudioGames({fetch:r=>{old.push(r);return new Response('<html>retained</html>',{headers:{'content-type':'text/html'}});}});
 const response=await app.fetch(new Request('https://superwinn.net/?view=games'),{PORTAL:'player',STUDIO_GAMES:{fetch:async r=>{requests.push(r);return new URL(r.url).hostname==='gate'?new Response(null,{status:204}):new Response('patched');}}},{});
 assert.equal(await response.text(),'patched');assert.equal(old[0].url,'https://superwin-player.apdiy61.workers.dev/?view=games');
 assert.equal(requests[1].url,'https://superwinn.net/_csa/presentation?path=/');assert.equal(await requests[1].text(),'<html>retained</html>');
});
test('only same-portal redirect destinations return to the incoming branded origin',async()=>{
 for(const [portal,origin,canonical]of aliases){
  for(const destination of [canonical+'/games/csa_123?return=a%2Fb#round',(portal==='player'?'https://play.superwinn.net':'https://agent.superwinn.net')+'/games/csa_123?return=a%2Fb#round']){
   const app=installStudioGames({fetch:()=>new Response('retained',{status:302,headers:{location:destination,'set-cookie':'sw_session=fixture; Path=/; HttpOnly; Secure'}})});
   const response=await app.fetch(new Request(origin+'/api/login'),{PORTAL:portal,STUDIO_GAMES:{fetch:()=>new Response(null,{status:204})}},{});
   assert.equal(response.headers.get('location'),origin+'/games/csa_123?return=a%2Fb#round');assert.equal(response.headers.get('set-cookie'),'sw_session=fixture; Path=/; HttpOnly; Secure');assert.equal(await response.text(),'retained');
  }
  for(const destination of ['/login?next=games',portal==='player'?'https://superwin-agent.apdiy61.workers.dev/':'https://superwin-player.apdiy61.workers.dev/','https://provider.test/session']){
   const original=new Response(null,{status:302,headers:{location:destination}}),app=installStudioGames({fetch:()=>original});
   const response=await app.fetch(new Request(origin+'/api/login'),{PORTAL:portal,STUDIO_GAMES:{fetch:()=>new Response(null,{status:204})}},{});
   assert.equal(response,original);assert.equal(response.headers.get('location'),destination);
  }
 }
});
test('optional public document redirects never redirect APIs, assets, callbacks, foreign origins or writes',()=>{
 for(const [portal,origin,branded]of [['player','https://superwin-player.apdiy61.workers.dev','https://superwinn.net'],['agent','https://superwin-agent.apdiy61.workers.dev','https://agentsystem.superwinn.net']]){
  for(const method of ['GET','HEAD'])for(const path of ['/?view=games#keep','/games/csa_123?x=a%2Fb#round']){
   const response=brandedPortalRedirect(new Request(origin+path,{method}),portal);assert.equal(response.status,302);assert.equal(response.headers.get('location'),branded+path);
  }
  for(const path of ['/api/login','/api/me','/api/csa/wallet','/assets/app.js','/csa-assets-r3/game.mjs'])assert.equal(brandedPortalRedirect(new Request(origin+path),portal),null);
  assert.equal(brandedPortalRedirect(new Request(origin+'/',{method:'POST',body:'{}'}),portal),null);
  assert.equal(brandedPortalRedirect(new Request(branded+'/'),portal),null);
  assert.equal(brandedPortalRedirect(new Request('https://attacker.test/'),portal),null);
 }
});

test('retired native outcomes are refused before original handlers',async()=>{let called=false;const app=installStudioGames({fetch(){called=true;return new Response('bad');}});for(const path of ['/api/slots/spin','/api/slots/gamble'])assert.equal((await app.fetch(new Request('https://player.test'+path),{PORTAL:'player'},{})).status,410);assert.equal(called,false);});
