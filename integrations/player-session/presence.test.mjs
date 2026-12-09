import test from 'node:test';
import assert from 'node:assert/strict';
import {TTL,issue,verify,sessionGate,decorateSession} from './presence.mjs';
const origin='https://superwinn.net',token='a'.repeat(64),secret='isolated-presence-key-with-more-than-32-characters',now=1796780000000;
const env={PLAYER_PRESENCE_KEY:secret};
const request=(path,lease,method='GET')=>new Request(origin+path,{method,headers:{origin,cookie:'sw_session='+token+(lease?'; __Host-zplay_presence='+lease:'')}});
const previous={fetch:()=>assert.fail('Presence renewal must not create an account, wallet, game or wager')};
test('the same signed login survives a fifty-minute interruption and retains a finite expiry',async()=>{
 assert.equal(TTL,3600000);const lease=await issue(token,secret,now);
 assert.equal(await verify(lease,token,secret,now+50*60000),true);
 assert.equal(await sessionGate(request('/api/me',lease),env,previous,{}, {now:now+50*60000}),null);
 assert.equal(await verify(lease,token,secret,now+TTL),false);
 const expired=await sessionGate(request('/api/me',lease),env,previous,{}, {now:now+TTL});
 assert.equal(expired.status,401);assert.equal(expired.headers.get('x-zplay-session'),'expired');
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
 for(const bad of [lease+'x',await issue('b'.repeat(64),secret,now),'']){
  assert.equal((await sessionGate(request('/_player/presence',bad,'POST'),env,previous,{}, {now})).status,401);
 }
 const q=request('/_player/presence',lease,'POST'),headers=new Headers(q.headers);headers.set('origin','https://attacker.invalid');
 assert.equal((await sessionGate(new Request(q,{headers}),env,previous,{}, {now})).status,403);
});
test('a wallet or game refusal does not delete a valid canonical login',async()=>{
 const lease=await issue(token,secret,now);
 for(const path of ['/api/csa/play-session','/api/csa/launch','/api/wallet/status']){
  const upstream=Response.json({error:'PLAY_SESSION_EXPIRED'},{status:401});
  const r=await decorateSession(request(path,lease),upstream,env,{now});
  assert.equal(r,upstream);assert.equal(r.status,401);assert.equal(r.headers.get('set-cookie'),null);
 }
});
test('canonical revocation and explicit logout still clear both cookies',async()=>{
 for(const path of ['/api/me','/api/machine-session','/api/slots/session']){
  const r=await decorateSession(request(path,''),new Response(null,{status:401}),env,{now});
  assert.equal(r.headers.get('x-zplay-session'),'expired');assert.equal(r.headers.getSetCookie().length,2);
 }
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
