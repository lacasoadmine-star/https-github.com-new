import test from'node:test';import assert from'node:assert/strict';import{DatabaseSync}from'node:sqlite';
import{normalizeIp,networkIdentity,classifyIntel,handleRequestGate,RequestGuardCoordinator}from'../releases/catalog-withdrawal-20261209/security/gate.mjs';
const ip='203.0.113.7',secret='fixture-guard-secret-at-least-thirty-two-bytes',token='fixture-intel-token-not-production';
const env={CF_INTEL_ACCOUNT_ID:'a'.repeat(32),CF_INTEL_TOKEN:token,REQUEST_GUARD_SECRET:secret};
function memory(){const db=new DatabaseSync(':memory:');return{db,storage:{sql:{exec(s,...args){if(/^\s*(CREATE|DROP|PRAGMA)/i.test(s)){db.exec(s);return{toArray:()=>[]};}const statement=db.prepare(s),rows=/^\s*SELECT/i.test(s)?statement.all(...args): (statement.run(...args),[]);return{toArray:()=>rows};}},transactionSync(fn){db.exec('BEGIN IMMEDIATE');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}}};}
const intel=(address=ip,lists=null,type='isp')=>({success:true,result:[{ip:address,ip_lists:lists,belongs_to_ref:{type,description:'Organization VPN words are not evidence'}}]});
const input=(path='/api/me',method='GET')=>({ip,path,method});
function fixture(){let now=1764648000000,calls=0,result=intel(),fail=false;const state=memory(),fetcher=async(url,options)=>{calls++;assert.equal(new URL(url).origin,'https://api.cloudflare.com');assert.equal(new URL(url).searchParams.get('ipv4'),ip);assert.equal(options.headers.Authorization,'Bearer '+token);assert.equal(options.headers.Cookie,undefined);assert.equal(options.headers.Origin,undefined);if(fail)throw Error('fixture unavailable');await new Promise(r=>setTimeout(r,5));return Response.json(result);};return{state,guard:new RequestGuardCoordinator(state,env,{fetcher,now:()=>now}),get calls(){return calls},setNow:n=>{now=n},advance:n=>{now+=n},setResult:r=>{result=r},setFail:f=>{fail=f},fetcher,now:()=>now};}
const cases=[];const check=(name,fn)=>test(name,async()=>{await fn();cases.push(name);});
check('twenty thousand confirmed Players fit the shared-network admission budgets without weakening their individual limits',async()=>{
 const f=fixture();for(let i=0;i<20000;i++)assert.equal(f.guard.reservePlayerProbe(),true);
 const scope=i=>i.toString(16).padStart(64,'0');
 for(let i=0;i<20000;i++)assert.equal((await f.guard.check({...input('/api/csa/play-session','POST'),scope:scope(i)})).status,204);
 for(let i=1;i<120;i++)assert.equal((await f.guard.check({...input('/api/csa/play-session','POST'),scope:scope(0)})).status,204);
 assert.equal((await f.guard.check({...input('/api/csa/play-session','POST'),scope:scope(0)})).status,429);
 assert.equal((await f.guard.check({...input('/api/csa/play-session','POST'),scope:scope(1)})).status,204);
});
check('edge IP canonicalization rejects chains, whitespace, bad octets and normalizes IPv6',async()=>{assert.equal(normalizeIp(ip),ip);assert.equal(normalizeIp('2001:0DB8:0:0:0:0:0:1'),'2001:db8::1');for(const value of['1.2.3.999','01.2.3.4','1.2.3.4, 5.6.7.8',' 1.2.3.4','example.test','::1%eth0'])assert.equal(normalizeIp(value),null);assert.equal(await networkIdentity(secret,ip),await networkIdentity(secret,ip));assert.notEqual(await networkIdentity(secret,ip),await networkIdentity(secret,'203.0.113.8'));});
check('only Cloudflare positive VPN/proxy/Tor and threat lists block; hosting ASN is not VPN evidence',async()=>{for(const category of['vpn','tor','anonymizer','open_proxies'])assert.equal(classifyIntel(intel(ip,[{name:category}]),ip).error,'VPN_OR_PROXY_NOT_ALLOWED');assert.equal(classifyIntel(intel(ip,['malware']),ip).error,'NETWORK_REPUTATION_BLOCKED');assert.equal(classifyIntel(intel(ip,null,'hosting_provider'),ip).blocked,false);assert.equal(classifyIntel(intel(ip,[{name:'Unverified broad category'}],'hosting_provider'),ip).blocked,false);});
check('mismatched or unreadable Intel data cannot become a clean network verdict',async()=>{for(const data of[{success:false,result:[]},{success:true,result:[]},intel('203.0.113.9'),intel(ip,{vpn:false})])assert.throws(()=>classifyIntel(data,ip));});
check('a verified clean network is cached without storing raw IP, cookie or API credential',async()=>{const f=fixture();assert.equal((await f.guard.check(input())).status,204);assert.equal((await f.guard.check(input('/api/me'))).status,204);assert.equal(f.calls,1);const stored=JSON.stringify(f.state.db.prepare('SELECT * FROM request_guard_state').all());assert(!stored.includes(ip));assert(!stored.includes(token));assert(!stored.includes(secret));});
check('twenty simultaneous cold requests coalesce into one bounded Intel request',async()=>{const f=fixture();const r=await Promise.all(Array.from({length:20},()=>f.guard.check(input())));assert(r.every(x=>x.status===204));assert.equal(f.calls,1);});
check('positive VPN result is denied and remains cached for one hour',async()=>{const f=fixture();f.setResult(intel(ip,['vpn']));assert.equal((await f.guard.check(input())).status,403);f.advance(3599000);assert.equal((await f.guard.check(input('/api/login','POST'))).status,403);assert.equal(f.calls,1);});
check('expired clean evidence becomes unclassified during an outage, not a site-wide lockout or fabricated cache',async()=>{const f=fixture();await f.guard.check(input());f.setFail(true);f.advance(600001);assert.equal((await f.guard.check(input())).status,204);f.advance(86400000);assert.deepEqual(await f.guard.check(input()),{status:204,coverage:'unclassified'});assert(f.guard.get('reputation').expiresAt<f.now());});
check('stale positive VPN remains blocked during an Intel outage',async()=>{const f=fixture();f.setResult(intel(ip,['tor']));await f.guard.check(input());f.setFail(true);f.advance(3600001);assert.deepEqual(await f.guard.check(input()),{status:403,error:'VPN_OR_PROXY_NOT_ALLOWED'});});
check('new network Intel outage defers to original account authorization without inventing a clean verdict',async()=>{const f=fixture();f.setFail(true);const r=await f.guard.check(input());assert.deepEqual(r,{status:204,coverage:'unclassified'});assert.equal(f.guard.get('reputation'),undefined);for(let i=0;i<5;i++)assert.equal((await f.guard.check(input('/api/login','POST'))).status,204);assert.equal(f.calls,1);f.advance(30001);assert.equal((await f.guard.check(input())).coverage,'unclassified');assert.equal(f.calls,2);});
check('SQLite restart retains reputation and auth-rate counters without another lookup',async()=>{const f=fixture();for(let i=0;i<60;i++)assert.equal((await f.guard.check(input('/api/login','POST'))).status,204);const second=new RequestGuardCoordinator(f.state,env,{fetcher:f.fetcher,now:f.now});assert.equal((await second.check(input('/api/login','POST'))).status,429);assert.equal((await second.check(input('/api/me'))).status,204);assert.equal(f.calls,1);});
check('rate windows recover normally and keep auth stricter than page reads',async()=>{const f=fixture();for(let i=0;i<61;i++)await f.guard.check(input('/api/register','POST'));assert.equal((await f.guard.check(input('/api/register','POST'))).status,429);f.advance(60000);assert.equal((await f.guard.check(input('/api/register','POST'))).status,204);assert.equal((await f.guard.check(input('/'))).status,204);});
check('signed-wallet callback exemption preserves settlement even if gate or network service is unavailable',async()=>{const r=await handleRequestGate(new Request('https://gate/api/csa/wallet',{method:'POST',headers:{origin:'https://provider.test','content-length':'999999999'}}),{});assert.equal(r.status,204);assert.equal((await handleRequestGate(new Request('https://gate/api/csa/wallet'),{})).status,503);});
check('foreign unsafe browser origins and originless cross-site requests fail before IP lookup',async()=>{let calls=0;const e={...env,REQUEST_GUARD:{getByName(){calls++;throw Error()}}};for(const headers of[{origin:'https://attacker.example'},{'sec-fetch-site':'cross-site'},{origin:'null'}]){const r=await handleRequestGate(new Request('https://gate/api/login',{method:'POST',headers}),e);assert.equal(r.status,403);}assert.equal(calls,0);});
check('caller-controlled VPN and forwarded-IP headers cannot override the edge IP verdict',async()=>{let inputSeen,name;const e={...env,REQUEST_GUARD:{getByName(n){name=n;return{check:async input=>{inputSeen=input;return{status:403,error:'VPN_OR_PROXY_NOT_ALLOWED'}}}}}};const r=await handleRequestGate(new Request('https://gate/',{headers:{'cf-connecting-ip':ip,'x-forwarded-for':'1.1.1.1','x-vpn':'false',cookie:'private-cookie',accept:'text/html'}}),e);assert.equal(r.status,403);assert.equal(inputSeen.ip,ip);assert.equal('cookie'in inputSeen,false);assert(!name.includes(ip));const body=await r.text();assert(!body.includes(ip));assert(!body.includes('private-cookie'));assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);});
check('declared body bounds reject malformed/oversized auth input without consuming original bytes',async()=>{for(const [declared,status]of[['bad',400],['16385',413]]){const r=await handleRequestGate(new Request('https://gate/api/login',{method:'POST',headers:{origin:'https://play.superwinn.net','x-guard-content-length':declared}}),env);assert.equal(r.status,status);}});
check('missing trusted edge metadata keeps APIs unavailable and does not trust X-Forwarded-For',async()=>{const r=await handleRequestGate(new Request('https://gate/api/me',{headers:{'x-forwarded-for':ip,'x-real-ip':ip}}),env);assert.equal(r.status,503);assert.equal(r.headers.get('retry-after'),'5');});
check('corrupt cached reputation is never used as verified evidence during an outage',async()=>{const f=fixture();f.guard.put('reputation',{checkedAt:f.now(),expiresAt:f.now()+3600000});f.setFail(true);assert.deepEqual(await f.guard.check(input()),{status:204,coverage:'unclassified'});assert.equal(f.guard.get('reputation').blocked,undefined);});
check('reputation redirects are rejected without forwarding the Intel token or fabricating clean evidence',async()=>{const state=memory();let called=0;const guard=new RequestGuardCoordinator(state,env,{fetcher:async(url,options)=>{called++;assert.equal(options.redirect,'manual');return new Response(null,{status:302,headers:{location:'https://attacker.example'}})}});assert.deepEqual(await guard.check(input()),{status:204,coverage:'unclassified'});assert.equal(guard.get('reputation'),undefined);assert.equal(called,1);});
check('server-signed bypass is limited to authenticated original read paths, cookie identity and30seconds',async()=>{
 const {internalReadRequest,verifyInternalRead}=await import('../releases/catalog-withdrawal-20261209/security/gate.mjs');const now=1764648000000,source=new Request('https://superwin-player.apdiy61.workers.dev/api/me',{headers:{cookie:'original-cookie'}}),signed=await internalReadRequest(source,env,{now:()=>now});
 assert.equal(await verifyInternalRead(signed,env,{now:()=>now}),true);assert.equal(await verifyInternalRead(signed,env,{now:()=>now+31000}),false);
 const gate=new Request('https://gate/api/me',{headers:signed.headers});assert.equal(await verifyInternalRead(gate,env,{now:()=>now}),true);
 assert.equal(await verifyInternalRead(new Request('https://gate/api/me',{headers:{...Object.fromEntries(signed.headers),cookie:'another-cookie'}}),env,{now:()=>now}),false);
 assert.equal(await verifyInternalRead(new Request('https://gate/api/slots/spin',{headers:signed.headers}),env,{now:()=>now}),false);
 assert.equal(await verifyInternalRead(new Request('https://gate/api/me?other=1',{headers:signed.headers}),env,{now:()=>now}),false);
 await assert.rejects(()=>internalReadRequest(new Request('https://gate/api/withdrawal',{method:'POST'}),env),/INTERNAL_GUARD_PATH_NOT_ALLOWED/);
 const current=await internalReadRequest(source,env);assert.equal((await handleRequestGate(new Request('https://gate/api/me',{headers:current.headers}),env)).status,204);
 const forged=new Headers(current.headers);forged.set('x-superwin-internal-read-proof','0'.repeat(64));assert.equal((await handleRequestGate(new Request('https://gate/api/me',{headers:forged}),env)).status,503);
});

check('actual Cloudflare singular risk_type schema is recognized without guessing ASN reputation',async()=>{
 const publicTorFixture={success:true,result:[{ip:'171.25.193.25',ip_lists:['tor'],risk_type:[{id:117,name:'Malware'},{id:21,name:'Security threats'}]}]};
 assert.equal(classifyIntel(publicTorFixture,'171.25.193.25').error,'VPN_OR_PROXY_NOT_ALLOWED');
 assert.equal(classifyIntel({success:true,result:[{ip,ip_lists:null,risk_type:[{id:117,name:'Malware'}]}]},ip).error,'NETWORK_REPUTATION_BLOCKED');
});
check('public requests cannot forge the private preflight content-length declaration',async()=>{
 const r=await handleRequestGate(new Request('https://superwin-player.apdiy61.workers.dev/api/login',{method:'POST',headers:{origin:'https://superwin-player.apdiy61.workers.dev','content-length':'16385','x-guard-content-length':'0'}}),env);
 assert.equal(r.status,413);
});
check('public dashboard and game HTML never wait for slow Intel; classified VPN remains blocked',async()=>{
 const state=memory(),background=[];state.waitUntil=p=>background.push(p);let release;
 const guard=new RequestGuardCoordinator(state,env,{fetcher:()=>new Promise(resolve=>{release=resolve;})});
 assert.deepEqual(await guard.check(input('/')), {status:204,coverage:'unclassified'});
 assert.equal(background.length,1);assert.equal(guard.get('reputation'),undefined);
 release(Response.json(intel(ip,['vpn'])));await Promise.all(background);
 assert.equal((await guard.check(input('/games/csa_58059'))).status,403);
});
check('public HTML shell remains accessible during a gate outage while APIs and mutations stay guarded',async()=>{
 const broken={...env,REQUEST_GUARD:{getByName(){throw Error('fixture RPC unavailable')}}};
 for(const path of['/','/games/csa_58059'])assert.equal((await handleRequestGate(new Request('https://gate'+path,{headers:{'cf-connecting-ip':ip,accept:'text/html'}}),broken)).status,204);
 for(const [path,method]of[['/api/me','GET'],['/api/login','POST'],['/api/agent-withdrawal-request','POST']])assert.equal((await handleRequestGate(new Request('https://gate'+path,{method,headers:{'cf-connecting-ip':ip}}),broken)).status,503);
});
check('remaining genuine security refusals are English and branded, without the obsolete Somali network page',async()=>{
 const e={...env,REQUEST_GUARD:{getByName(){return{check:async()=>({status:403,error:'VPN_OR_PROXY_NOT_ALLOWED'})}}}};
 const r=await handleRequestGate(new Request('https://gate/',{headers:{'cf-connecting-ip':ip,accept:'text/html'}}),e),html=await r.text();
 assert.equal(r.status,403);assert.match(html,/lang="en"/);assert.match(html,/Superwinn.net/);assert.doesNotMatch(html,/ZPLAY|Hubinta|xidhiidh|Mar kale/);
});

check('thirty server-confirmed Players sharing one network retain independent heartbeat budgets',async()=>{
 const f=fixture();for(let n=0;n<121;n++)await f.guard.check(input('/api/csa/play-session','POST'));
 const e={...env,REQUEST_GUARD:{getByName:()=>f.guard}};let probes=0;
 const fetcher=async(q,init)=>{probes++;assert.equal(q.url,'https://superwin-player.apdiy61.workers.dev/api/me');assert.equal(init.redirect,'error');const {verifyInternalRead}=await import('../releases/catalog-withdrawal-20261209/security/gate.mjs');assert.equal(await verifyInternalRead(q,e,{now:f.now}),true);return Response.json({id:'private-player-'+q.headers.get('cookie').slice(11,75),role:'player',status:'active'});};
 for(let player=1;player<=30;player++)for(let n=0;n<3;n++){
  const cookie='sw_session='+player.toString(16).padStart(64,'0')+'; __Host-zplay_presence=fixture-signed-companion';
  const r=await handleRequestGate(new Request('https://gate/api/csa/play-session',{method:'POST',headers:{origin:'https://superwinn.net','cf-connecting-ip':ip,cookie}}),e,{fetcher,now:f.now});assert.equal(r.status,204);
 }
 assert.equal(probes,30);assert.equal(f.calls,1);const stored=JSON.stringify(f.state.db.prepare('SELECT * FROM request_guard_state').all());assert.doesNotMatch(stored,/private-player|sw_session|fixture-signed-companion/);
});
check('concurrent rate recovery coalesces the canonical identity probe for the same session',async()=>{
 const f=fixture();for(let n=0;n<121;n++)await f.guard.check(input('/api/csa/play-session','POST'));
 const e={...env,REQUEST_GUARD:{getByName:()=>f.guard}};let probes=0;
 const fetcher=async()=>{probes++;await new Promise(resolve=>setTimeout(resolve,10));return Response.json({id:'private-fixture-player',role:'player',status:'active'});};
 const replies=await Promise.all(Array.from({length:20},()=>handleRequestGate(new Request('https://gate/api/csa/play-session',{method:'POST',headers:{origin:'https://superwinn.net','cf-connecting-ip':ip,cookie:'sw_session='+'a'.repeat(64)+'; __Host-zplay_presence=fixture'}}),e,{fetcher,now:f.now})));
 assert(replies.every(r=>r.status===204));assert.equal(probes,1);
});
check('forged caller scope, refused canonical identity and bounded probe exhaustion cannot evade a network rate limit',async()=>{
 for(const fail of ['anonymous','canonical-refused','staff','probe-exhausted']){
  const f=fixture();for(let n=0;n<121;n++)await f.guard.check(input('/api/csa/play-session','POST'));
  const e={...env,REQUEST_GUARD:{getByName:()=>f.guard}};let calls=0;if(fail==='probe-exhausted'){for(let n=0;n<24000;n++)assert.equal(f.guard.reservePlayerProbe(),true);assert.equal(f.guard.reservePlayerProbe(),false);}
  const headers={origin:'https://superwinn.net','cf-connecting-ip':ip,'x-superwin-rate-scope':'b'.repeat(64)};
  if(fail!=='anonymous')headers.cookie='sw_session='+'a'.repeat(64)+'; __Host-zplay_presence=fixture';
  const r=await handleRequestGate(new Request('https://gate/api/csa/play-session',{method:'POST',headers}),e,{now:f.now,fetcher:async()=>{calls++;return fail==='staff'?Response.json({id:'private-staff',role:'owner',status:'active'}):Response.json({error:'PLAYER_LOGIN_REQUIRED'},{status:401});}});
  assert.equal(r.status,429);assert.equal(r.headers.get('set-cookie'),null);assert.equal(calls,['anonymous','probe-exhausted'].includes(fail)?0:1);
 }
});
check('confirmed Player fairness preserves positive VPN refusal and original password-login burst limits',async()=>{
 const f=fixture();for(let n=0;n<121;n++)await f.guard.check(input('/api/csa/play-session','POST'));
 f.guard.put('reputation',{blocked:true,error:'VPN_OR_PROXY_NOT_ALLOWED',categories:['vpn'],checkedAt:f.now(),expiresAt:f.now()+3600000});
 const e={...env,REQUEST_GUARD:{getByName:()=>f.guard}},headers={origin:'https://superwinn.net','cf-connecting-ip':ip,cookie:'sw_session='+'a'.repeat(64)+'; __Host-zplay_presence=fixture'};
 const fetcher=async()=>Response.json({id:'private-player',role:'player',status:'active'});
 assert.equal((await handleRequestGate(new Request('https://gate/api/csa/play-session',{method:'POST',headers}),e,{fetcher,now:f.now})).status,403);
 const g=fixture();for(let n=0;n<61;n++)await g.guard.check(input('/api/login','POST'));e.REQUEST_GUARD.getByName=()=>g.guard;
 assert.equal((await handleRequestGate(new Request('https://gate/api/login',{method:'POST',headers}),e,{now:g.now,fetcher:()=>assert.fail('Auth limits must not use Player fairness')})).status,429);
});
