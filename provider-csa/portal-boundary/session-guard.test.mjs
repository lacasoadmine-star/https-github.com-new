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
