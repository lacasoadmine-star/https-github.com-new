import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {installPortalBoundary} from './session-guard.mjs';

// Retained native renderer: registration creates the account; the next,
// separate login request must prove its password and acquire a session.
const nativeFile=process.env.SUPERWIN_NATIVE_APP;
const nativeSource=nativeFile?readFileSync(nativeFile,'utf8'):null;
const retained='async function p1(c,{register:f=!1,request:d=ie,refresh:r}){f&&await d("register",{...c,adult:!0});const h=await d("login",c);if(!await r())throw new Gn("Sign-in could not be confirmed. Please check your connection and try again.");return h}';
if(nativeSource)assert(nativeSource.includes(retained),'Retained native auth continuation changed');
const authenticate=Function('Gn',retained+';return p1;')(Error);
const origin='https://superwinn.net',token='a'.repeat(64),fixturePassword='isolated-password-only';
const player={id:'isolated-player',role:'player',status:'active'};

function fixture(){
 const accounts=new Map(),calls=[];let registered=0;
 const original={fetch:async request=>{
  const path=new URL(request.url).pathname;calls.push(path);
  if(path==='/api/register'){
   registered++;const body=await request.json();assert.equal(body.adult,true);
   if(accounts.has(body.username))return Response.json({error:'Account already exists'},{status:409});
   accounts.set(body.username,body.password);
   return Response.json({ok:true},{status:201});
  }
  if(path==='/api/login'){
   const body=await request.json();if(accounts.get(body.username)!==body.password)return Response.json({error:'Invalid credentials'},{status:401});
   const headers=new Headers();headers.append('set-cookie','sw_session='+token+'; Secure; HttpOnly; Path=/');headers.append('set-cookie','__Host-zplay_presence=isolated-proof; Secure; HttpOnly; Path=/');
   return Response.json({ok:true},{headers});
  }
  assert.equal(path,'/api/me');assert.equal(request.headers.get('cookie'),'sw_session='+token+'; __Host-zplay_presence=isolated-proof');return Response.json(player);
 }};
 const boundary=installPortalBoundary(original,{portal:'player'});let cookies='';
 const request=async(path,body)=>{
  const reply=await boundary.fetch(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,'content-type':'application/json',cookie:cookies},body:body?JSON.stringify(body):undefined}));
  const value=await reply.json();if(!reply.ok)throw Object.assign(Error(value.error),{status:reply.status});
  const issued=reply.headers.getSetCookie();if(issued.length)cookies=issued.map(x=>x.split(';')[0]).join('; ');
  return value;
 };
 return{request,calls,accounts,registered:()=>registered};
}

test('native create-then-login continuation succeeds once when registration intentionally issues no session',async()=>{
 const f=fixture();
 await authenticate({username:'isolated-phone',password:fixturePassword,confirm_password:fixturePassword},{register:true,request:f.request,refresh:()=>f.request('me')});
 assert.equal(f.registered(),1);assert.equal(f.accounts.size,1);
 assert.deepEqual(f.calls,['/api/register','/api/login','/api/me','/api/me']);
 if(nativeSource)console.info('Retained renderer SHA256 '+createHash('sha256').update(nativeSource).digest('hex'));
});

test('a cookie-free creation receipt grants no session and does not trust body role claims',async()=>{
 let calls=0;const boundary=installPortalBoundary({fetch:async()=>{calls++;return Response.json({ok:true,role:'owner',authenticated:true},{status:201});}},{portal:'player'});
 const response=await boundary.fetch(new Request(origin+'/api/register',{method:'POST',headers:{origin},body:'{}'}));
 assert.equal(response.status,201);assert.equal(calls,1);assert.equal(response.headers.has('set-cookie'),false);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
});

test('server rate-limit response, wait time and duplicate-account errors stay authoritative with no automatic retry',async()=>{
 for(const status of [409,429]){
  let calls=0;const boundary=installPortalBoundary({fetch:async()=>{calls++;return Response.json({error:'fixture-original-error'},{status,headers:{'retry-after':'60'}});}},{portal:'player'});
  const response=await boundary.fetch(new Request(origin+'/api/register',{method:'POST',headers:{origin},body:'{}'}));
  assert.equal(response.status,status);assert.equal(response.headers.get('retry-after'),'60');assert.equal((await response.json()).error,'fixture-original-error');assert.equal(calls,1);
 }
});

test('login still refuses a missing session, and staff registration never uses the public Player continuation',async()=>{
 for(const [portal,path] of [['player','login'],['agent','register']]){
  const boundary=installPortalBoundary({fetch:async()=>Response.json({ok:true},{status:201})},{portal});
  const response=await boundary.fetch(new Request(origin+'/api/'+path,{method:'POST',headers:{origin},body:'{}'}));
  assert.equal(response.status,401);assert.equal(response.headers.has('set-cookie'),false);
 }
});

test('a malformed or incomplete authentication cookie on registration is still refused',async()=>{
 for(const cookie of ['sw_session=invalid','__Host-zplay_presence=unconfirmed']){
  const boundary=installPortalBoundary({fetch:async()=>Response.json({ok:true},{status:201,headers:{'set-cookie':cookie}})},{portal:'player'});
  const response=await boundary.fetch(new Request(origin+'/api/register',{method:'POST',headers:{origin},body:'{}'}));
  assert.equal(response.status,401);assert.equal(response.headers.has('set-cookie'),false);
 }
});
