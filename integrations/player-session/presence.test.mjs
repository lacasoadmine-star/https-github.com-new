import test from 'node:test';
import assert from 'node:assert/strict';
import {TTL,issue,verify,sessionGate,decorateSession} from './presence.mjs';
const origin='https://superwinn.net',token='a'.repeat(64),secret='isolated-presence-key-with-more-than-32-characters',now=1796780000000;
const env={PLAYER_PRESENCE_KEY:secret};
const request=(path,lease,method='GET')=>new Request(origin+path,{method,headers:{origin,cookie:'sw_session='+token+(lease?'; __Host-zplay_presence='+lease:'')}});
const previous={fetch:()=>assert.fail('Presence renewal must not create an account, wallet, game or wager')};
test('native Player login survives a day away with an expired or absent presence cookie',async()=>{
 assert.equal(TTL,3600000);const lease=await issue(token,secret,now);
 assert.equal(await verify(lease,token,secret,now+50*60000),true);
 assert.equal(await sessionGate(request('/api/me',lease),env,previous,{}, {now:now+50*60000}),null);
 assert.equal(await verify(lease,token,secret,now+TTL),false);
 const at=now+24*TTL,calls=[];
 const native={fetch:async req=>{
  calls.push([req.method,new URL(req.url).pathname]);
  assert.equal(req.headers.get('cookie'),'sw_session='+token);
  return Response.json({user:{id:'existing-player',role:'player',status:'active'}});
 }};
 for(const stale of [lease,'']){
  const active=await sessionGate(request('/api/me',stale),env,native,{}, {now:at});
  assert.equal(active.status,200);assert.equal((await active.json()).user.id,'existing-player');
  const cookies=active.headers.getSetCookie();assert.equal(cookies.length,1);
  assert.doesNotMatch(cookies[0],/sw_session=/);
  assert.equal(await verify(cookies[0].split(';')[0].slice('__Host-zplay_presence='.length),token,secret,at),true);
 }
 assert.deepEqual(calls,[['GET','/api/me'],['GET','/api/me']]);
});
test('presence renews the existing session with a matching sixty-minute cookie and no new identity',async()=>{
 const lease=await issue(token,secret,now),at=now+49*60000;
 const r=await sessionGate(request('/_player/presence',lease,'POST'),env,previous,{}, {now:at});
 assert.equal(r.status,200);assert.equal((await r.json()).expiresAt,at+TTL);
 const cookie=r.headers.get('set-cookie');assert.match(cookie,/Max-Age=3600/);assert.doesNotMatch(cookie,/sw_session=/);
 const renewed=cookie.split(';')[0].split('=').slice(1).join('=');
 assert.equal(await verify(renewed,token,secret,at+50*60000),true);
 assert.equal(await verify(renewed,'b'.repeat(64),secret,at),false);
});
test('still-valid five-minute leases are accepted and renewed during a rolling deployment',async()=>{
 // The original production signer uses the same key and wire format.
 const {issue:oldIssue}=await import('../../provider-csa/portal-boundary/fixtures/player-session-v236.mjs');
 const lease=await oldIssue(token,secret,now);
 const r=await sessionGate(request('/_player/presence',lease,'POST'),env,previous,{}, {now:now+60000});
 assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Max-Age=3600/);
 assert.equal(await verify(lease,token,secret,now+300000),false);
});
test('forged leases, foreign tokens and foreign-origin renewal remain refused',async()=>{
 const lease=await issue(token,secret,now);
 for(const bad of [lease+'x',await issue('b'.repeat(64),secret,now)]){
  assert.equal((await sessionGate(request('/_player/presence',bad,'POST'),env,previous,{}, {now})).status,401);
 }
 const q=request('/_player/presence',lease,'POST'),headers=new Headers(q.headers);headers.set('origin','https://attacker.invalid');
 assert.equal((await sessionGate(new Request(q,{headers}),env,previous,{}, {now})).status,403);
});
test('recovery preserves native revocation, staff and blocked-user refusal, and transient errors never clear login',async()=>{
 for(const result of [new Response(null,{status:401}),Response.json({id:'staff',role:'agent'}),Response.json({authenticated:false,id:'inactive',role:'player'}),Response.json({id:'blocked',role:'player',status:'blocked'})]){
  const refused=await sessionGate(request('/_player/presence','','POST'),env,{fetch:async()=>result},{},{now});
  assert.equal(refused.status,401);assert.equal(refused.headers.get('x-zplay-session'),'expired');
 }
 for(const result of [new Response(null,{status:503}),Response.json({ok:true})]){
  const failed=await sessionGate(request('/_player/presence','','POST'),env,{fetch:async()=>result},{},{now});
  assert.equal(failed.status,503);assert.equal(failed.headers.get('set-cookie'),null);
 }
});
test('recovery runs one authorized original action after a canonical read and rejects a foreign origin before either',async()=>{
 const calls=[];
 const native={fetch:async req=>{
  calls.push([req.method,new URL(req.url).pathname]);
  if(req.method==='GET')return Response.json({id:'existing-player',role:'player'});
  assert.deepEqual(await req.json(),{action:'heartbeat',id:'the-current-game'});
  return Response.json({active:true});
 }};
 const action=foreign=>new Request(origin+'/api/csa/play-session',{method:'POST',headers:{
  origin:foreign?'https://foreign.invalid':origin,cookie:'sw_session='+token,'content-type':'application/json',
 },body:JSON.stringify({action:'heartbeat',id:'the-current-game'})});
 assert.equal((await sessionGate(action(true),env,native,{}, {now})).status,403);
 assert.deepEqual(calls,[]);
 const requestOnce=action(false);
 assert.equal(await sessionGate(requestOnce,env,native,{}, {now}),null);
 assert.deepEqual(calls,[['GET','/api/me']]);
 const result=await decorateSession(requestOnce,await native.fetch(requestOnce),env,{now});
 assert.deepEqual(await result.json(),{active:true});
 assert.equal(result.headers.getSetCookie().length,1);
 assert.deepEqual(calls,[['GET','/api/me'],['POST','/api/csa/play-session']]);
});
test('only the checked request can renew after the machine router succeeds, without overriding rotation',async()=>{
 const native={fetch:async()=>Response.json({id:'existing',role:'player',status:'active'})};
 const next=()=>request('/api/machine-session','');
 for(const response of [new Response(null,{status:401}),new Response(null,{status:503}),
    new Response(null,{headers:{'set-cookie':'sw_session=; Max-Age=0'}}),Response.json({ok:true})]){
  const checked=next();
  assert.equal(await sessionGate(checked,env,native,{}, {now}),null);
  assert.equal((await decorateSession(next(),Response.json({}),env,{now})).headers.has('set-cookie'),false);
  const actual=await decorateSession(checked,response,env,{now});
  if(response.ok&&!response.headers.has('set-cookie'))assert.match(actual.headers.get('set-cookie'),/^__Host-zplay_presence=/);
  else assert.equal(actual,response);
 }
 const duplicate=new Request(origin+'/api/me',{headers:{cookie:'sw_session='+token+'; sw_session='+'b'.repeat(64)}});
 assert.equal((await sessionGate(duplicate,env,previous,{}, {now})).status,401);
});
test('a wallet or game refusal does not delete a valid canonical login',async()=>{
 const lease=await issue(token,secret,now);
 for(const path of ['/api/csa/play-session','/api/csa/launch','/api/wallet/status','/api/machine-session','/api/slots/session']){
  const upstream=Response.json({error:'PLAY_SESSION_EXPIRED'},{status:401});
  const r=await decorateSession(request(path,lease),upstream,env,{now});
  assert.equal(r,upstream);assert.equal(r.status,401);assert.equal(r.headers.get('set-cookie'),null);
 }
});
test('canonical revocation and explicit logout still clear both cookies',async()=>{
 const revoked=await decorateSession(request('/api/me',''),new Response(null,{status:401}),env,{now});
 assert.equal(revoked.headers.get('x-zplay-session'),'expired');assert.equal(revoked.headers.getSetCookie().length,2);
 const r=await decorateSession(request('/api/logout','','POST'),new Response(null,{status:200}),env,{now});
 assert.equal(r.headers.get('x-zplay-session'),'expired');assert.match(r.headers.get('set-cookie'),/Max-Age=0/);
});
test('original password login issues a secure host-only companion without changing its native session',async()=>{
 const response=Response.json({ok:true},{headers:{'set-cookie':'sw_session='+token+'; Secure; HttpOnly; Path=/; Max-Age=86400'}});
 const r=await decorateSession(new Request(origin+'/api/login',{method:'POST'}),response,env,{now});
 assert.equal(r.status,200);assert.equal(r.headers.get('x-zplay-session'),'started');
 assert.equal(r.headers.getSetCookie()[0],'sw_session='+token+'; Secure; HttpOnly; Path=/; Max-Age=86400');
 assert.match(r.headers.getSetCookie()[1],/Max-Age=3600/);assert.doesNotMatch(r.headers.getSetCookie()[1],/Domain=/i);
});
