import test from 'node:test';
import assert from 'node:assert/strict';
import {installPortalBoundary,hostOnlySessionCookie,portalIdentityAllowed} from './session-guard.mjs';
const token='a'.repeat(64),base='https://superwinn.net';
const user=role=>({id:'isolated-'+role,role,status:'active'});

test('each portal accepts only server-confirmed account roles',()=>{
  for(const role of ['player','agent','cashier','owner']) {
    assert.equal(portalIdentityAllowed(user(role),'player'),role==='player');
    assert.equal(portalIdentityAllowed(user(role),'agent'),role!=='player');
    assert.equal(portalIdentityAllowed({...user(role),status:'blocked'},role==='player'?'player':'agent'),false);
  }
  for(const unknown of [null,{},user(''),{authenticated:true},{role:'owner'},user('unexpected')])
    assert.equal(portalIdentityAllowed(unknown,'player'),false);
});

test('session cookie is host-only, secure and preserves expiry and explicit logout',()=>{
  const value=hostOnlySessionCookie('sw_session='+token+'; Domain=.superwinn.net; Path=/old; Max-Age=34560000; Expires=Wed, 09 Dec 2026 00:00:00 GMT; SameSite=None');
  assert.ok(!/domain=/i.test(value));assert.ok(value.includes('Max-Age=34560000'));
  assert.ok(value.endsWith('; Path=/; Secure; HttpOnly; SameSite=Lax'));
  assert.ok(hostOnlySessionCookie('sw_session=; Max-Age=0; Domain=superwinn.net').includes('Max-Age=0'));
  assert.equal(hostOnlySessionCookie('other=unchanged; Domain=superwinn.net'),'other=unchanged; Domain=superwinn.net');
});

for(const portal of ['player','agent']) {
  test(portal+' login confirms the new cookie; body claims cannot grant access',async()=>{
    for(const role of ['player','agent','owner']) {
      const received=[];
      const previous={fetch:async request=>{
        received.push(request);
        if(new URL(request.url).pathname==='/api/login') {
          assert.deepEqual(await request.json(),{username:'fixture',password:'fixture-only'});
          return Response.json({ok:true,role:portal==='player'?'player':'owner'}, {headers:{'set-cookie':'sw_session='+token+'; Domain=superwinn.net; Path=/; Max-Age=34560000'}});
        }
        assert.equal(request.headers.get('cookie'),'sw_session='+token);
        assert.equal(request.headers.get('cf-connecting-ip'),'192.0.2.10');
        assert.equal(request.headers.has('content-type'),false);
        return Response.json(user(role));
      }};
      const response=await installPortalBoundary(previous,{portal}).fetch(new Request(base+'/api/login',{method:'POST',headers:{origin:base,'content-type':'application/json','cf-connecting-ip':'192.0.2.10'},body:JSON.stringify({username:'fixture',password:'fixture-only'})}));
      const allowed=portalIdentityAllowed(user(role),portal);
      assert.equal(response.status,allowed?200:401);
      assert.equal(response.headers.has('set-cookie'),allowed);
      assert.equal(received.length,2);
      if(allowed)assert.ok(!/Domain=/i.test(response.headers.get('set-cookie')));
      else assert.equal((await response.json()).role,undefined);
    }
  });
  test(portal+' rejects wrong-portal identity reads without exposing account data',async()=>{
    const wrong=portal==='player'?'owner':'player';
    const response=await installPortalBoundary({fetch:async()=>Response.json({...user(wrong),balance:'fixture-private'},{headers:{'set-cookie':'sw_session='+token}})},{portal}).fetch(new Request(base+'/api/me'));
    assert.equal(response.status,401);assert.equal(response.headers.has('set-cookie'),false);
    assert.equal((await response.json()).balance,undefined);
  });
}

test('foreign-origin login is rejected before the credential body reaches the original service',async()=>{
  let calls=0;const response=await installPortalBoundary({fetch:async()=>{calls++;}},{portal:'player'}).fetch(new Request(base+'/api/login',{method:'POST',headers:{origin:'https://other.invalid'},body:'fixture-only'}));
  assert.equal(response.status,403);assert.equal(calls,0);
});

test('login missing a new session or with unavailable confirmation fails closed',async()=>{
  for(const cookie of [null,'sw_session='+token]){
    const original={fetch:async request=>new URL(request.url).pathname==='/api/me'?Response.json({error:'fixture-unavailable'},{status:503}):Response.json({ok:true},{headers:cookie?{'set-cookie':cookie}:{}})};
    const response=await installPortalBoundary(original,{portal:'player'}).fetch(new Request(base+'/api/login',{method:'POST',headers:{origin:base},body:'{}'}));
    assert.equal(response.status,401);assert.equal(response.headers.has('set-cookie'),false);
  }
});

test('all game, callback and payment requests retain the same object and bytes',async()=>{
  for(const path of ['/games/csa_58051','/api/csa/launch','/api/csa/wallet','/api/wallet/callback/credit','/api/spin','/api/transfer','/api/agent-withdrawal-settle']){
    for(const portal of ['player','agent']){
      const request=new Request(base+path,{method:'POST',body:'original-fixture-bytes'}),reply=new Response('fixture-result',{status:202}),env={original:true},ctx={original:true};let calls=0;
      const previous={marker:'export-preserved',fetch:async(actual,e,c)=>{calls++;assert.equal(actual,request);assert.equal(e,env);assert.equal(c,ctx);assert.equal(await actual.text(),'original-fixture-bytes');return reply;}};
      const wrapped=installPortalBoundary(previous,{portal});assert.equal(wrapped.marker,previous.marker);
      assert.equal(await wrapped.fetch(request,env,ctx),reply);assert.equal(calls,1);
    }
  }
});

test('Player confirmation retains the newly issued signed companion cookie instead of the stale browser cookie',async()=>{
 const issued=['sw_session='+token+'; Path=/; HttpOnly; Secure','__Host-zplay_presence=fresh-signed-fixture; Path=/; Secure; HttpOnly; Max-Age=300'];let probes=0;
 const previous={fetch:async request=>{
  if(new URL(request.url).pathname==='/api/login'){const headers=new Headers();for(const cookie of issued)headers.append('set-cookie',cookie);return Response.json({ok:true},{headers});}
  probes++;assert.equal(request.headers.get('cookie'),'sw_session='+token+'; __Host-zplay_presence=fresh-signed-fixture');
  return Response.json(user('player'));
 }};
 const request=new Request(base+'/api/login',{method:'POST',headers:{origin:base,cookie:'sw_session=stale; __Host-zplay_presence=stale'},body:'{}'});
 const response=await installPortalBoundary(previous,{portal:'player'}).fetch(request);
 assert.equal(response.status,200);assert.equal(probes,1);assert.equal(response.headers.getSetCookie().length,2);
 assert(response.headers.getSetCookie().some(cookie=>cookie.startsWith('__Host-zplay_presence=fresh-signed-fixture;')));
});

test('a valid signed Player presence lease passes the retained production session gate during login confirmation',async()=>{
 const {pathToFileURL}=await import('node:url');
 const {issue,sessionGate}=await import(process.env.SUPERWIN_PRESENCE_SOURCE?pathToFileURL(process.env.SUPERWIN_PRESENCE_SOURCE):new URL('../../integrations/player-session/presence.mjs',import.meta.url));
 const env={PLAYER_PRESENCE_KEY:'isolated-presence-fixture-key-at-least-32-characters'};
 const previous={fetch:async request=>{
  if(new URL(request.url).pathname==='/api/login'){
   const headers=new Headers();headers.append('set-cookie','sw_session='+token+'; Path=/; Secure; HttpOnly');
   headers.append('set-cookie','__Host-zplay_presence='+await issue(token,env.PLAYER_PRESENCE_KEY)+'; Path=/; Secure; HttpOnly');
   return Response.json({ok:true},{headers});
  }
  return await sessionGate(request,env,{fetch:async()=>Response.json(user('player'))})||Response.json(user('player'));
 }};
 const reply=await installPortalBoundary(previous,{portal:'player'}).fetch(new Request(base+'/api/login',{method:'POST',headers:{origin:base},body:'{}'}),env,{});
 assert.equal(reply.status,200);assert.equal(reply.headers.getSetCookie().length,2);
 const missingLease=await sessionGate(new Request(base+'/api/me',{headers:{cookie:'sw_session='+token}}),env,previous,{});
 assert.equal(missingLease.status,200);assert.match(missingLease.headers.get('set-cookie'),/^__Host-zplay_presence=/);
});

test('Player registration keeps the original native payload and both fresh cookies on its own host',async()=>{
 let profileCalls=0;const original={fetch:async request=>{
  if(new URL(request.url).pathname==='/api/register'){
   assert.deepEqual(await request.json(),{username:'fixture-phone',password:'fixture-only',confirm_password:'fixture-only',currency:'ETB'});
   const headers=new Headers();headers.append('set-cookie','sw_session='+token+'; Domain=.superwinn.net; Path=/; Secure; HttpOnly');headers.append('set-cookie','__Host-zplay_presence=fresh-fixture; Path=/; Secure; HttpOnly');return Response.json({ok:true},{headers});
  }
  profileCalls++;assert.equal(request.headers.get('cookie'),'sw_session='+token+'; __Host-zplay_presence=fresh-fixture');return Response.json(user('player'));
 }};
 for(const host of ['superwinn.net','nextwin.superwinn.net','play.superwinn.net','www.superwinn.net']){
  const origin='https://'+host,request=new Request(origin+'/api/register',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({username:'fixture-phone',password:'fixture-only',confirm_password:'fixture-only',currency:'ETB'})});
  const response=await installPortalBoundary(original,{portal:'player'}).fetch(request);assert.equal(response.status,200);assert(!response.headers.getSetCookie().some(c=>/Domain=/i.test(c)));assert.equal(response.headers.getSetCookie().length,2);
 }
 assert.equal(profileCalls,4);
});

test('foreign-origin registration is refused before the native service can create an account',async()=>{
 const original={fetch:()=>assert.fail('No account must be created')};
 const r=await installPortalBoundary(original,{portal:'player'}).fetch(new Request(base+'/api/register',{method:'POST',headers:{origin:'https://agentsystem.superwinn.net'},body:'{}'}));assert.equal(r.status,403);
});
