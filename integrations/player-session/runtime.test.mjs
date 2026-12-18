import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {TTL} from './presence.mjs';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const root=fileURLToPath(new URL('./',import.meta.url));
const entry=`import {sessionGate,decorateSession} from './presence.mjs';
const token='a'.repeat(64);
const native={fetch:async request=>Response.json({id:'fixture-existing-player',role:'player',status:'active',authenticated:true})};
export default {async fetch(request,env,ctx){
 const u=new URL(request.url),now=Number(u.searchParams.get('now'));
 if(u.pathname==='/api/login')return decorateSession(request,Response.json({ok:true},{headers:{'set-cookie':'sw_session='+token+'; Path=/; Secure; HttpOnly'}}),env,{now});
 const gate=await sessionGate(request,env,native,ctx,{now});if(gate)return gate;
 const r=u.pathname==='/api/csa/play-session'?Response.json({error:'PLAY_SESSION_EXPIRED'},{status:401}):await native.fetch(request);
 return decorateSession(request,r,env,{now});
}};`;
test('actual Workers runtime recovers the same native login without a fresh presence cookie',async()=>{
 const options={modulesRoot:root,compatibilityDate:'2026-10-01',bindings:{PLAYER_PRESENCE_KEY:'isolated-runtime-presence-key-with-32-characters'},modules:[{type:'ESModule',path:root+'fixture.mjs',contents:entry},{type:'ESModule',path:root+'presence.mjs',contents:readFileSync(new URL('./presence.mjs',import.meta.url),'utf8')}]};
 const mf=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options),origin='https://superwinn.net',at=1796780000000;
 try{
  const login=await mf.dispatchFetch(origin+'/api/login?now='+at,{method:'POST',headers:{origin}});assert.equal(login.status,200);
  const cookies=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');assert.match(cookies,/sw_session=/);assert.match(cookies,/__Host-zplay_presence=/);
  const read=await mf.dispatchFetch(origin+'/api/me?now='+(at+50*60000),{headers:{cookie:cookies}});assert.equal(read.status,200);assert.equal((await read.json()).id,'fixture-existing-player');
  const heartbeat=await mf.dispatchFetch(origin+'/_player/presence?now='+(at+50*60000),{method:'POST',headers:{origin,cookie:cookies}});assert.equal(heartbeat.status,200);assert.match(heartbeat.headers.get('set-cookie'),/Max-Age=3600/);
  const failure=await mf.dispatchFetch(origin+'/api/csa/play-session?now='+(at+50*60000),{method:'POST',headers:{origin,cookie:cookies}});assert.equal(failure.status,401);assert.equal(failure.headers.get('set-cookie'),null);
  for(const stale of [cookies,'sw_session='+'a'.repeat(64)]){
   const recovered=await mf.dispatchFetch(origin+'/api/me?now='+(at+24*TTL),{headers:{cookie:stale}});
   assert.equal(recovered.status,200);assert.equal((await recovered.json()).id,'fixture-existing-player');
   assert.equal(recovered.headers.getSetCookie().length,1);
   assert.match(recovered.headers.get('set-cookie'),/^__Host-zplay_presence=.*Max-Age=3600/);
  }
 }finally{await mf.dispose();}
});
