import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {readFileSync} from 'node:fs';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
const token='a'.repeat(64),cookie='sw_session='+token+'; __Host-zplay_presence=fixture-signed-presence';
const CANONICAL='https://superwinn.net',SOURCE='https://nextwin.superwinn.net';
async function fixture(){
 const native=[];
 const root=fileURLToPath(new URL('./',import.meta.url));
 const options={name:'superwin-canonical-fixture',modulesRoot:root,modules:['entry.mjs','worker.mjs','transfer-store.mjs'].map(name=>({type:'ESModule',path:root+name,contents:readFileSync(root+name,'utf8')})),compatibilityDate:'2026-07-01',durableObjects:{HANDOFFS:{className:'PlayerHandoff',useSQLite:true}},bindings:{HANDOFF_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64')},serviceBindings:{PLAYER:async r=>{
  const path=new URL(r.url).pathname;native.push(path);
  if(path==='/api/me')return r.headers.get('cookie')?.includes(token)&&r.headers.get('cookie')?.includes('fixture-signed-presence')?Response.json({id:'fixture-player',role:'player',status:'active'}):Response.json({error:'fixture-sign-in'},{status:401});
  return new Response('native-fixture',{status:202});
 }}};
 const runtime=new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options);
 await runtime.ready;
 const request=(url,c='')=>runtime.dispatchFetch(url,{redirect:'manual',headers:c?{cookie:c}:{}});
 return{runtime,request,native};
}
async function ready(f,source=SOURCE){
 const a=await f.request(source+'/?view=games',cookie);assert.equal(a.status,303);
 const b=await f.request(a.headers.get('location'));assert.equal(b.status,303);
 const nonce=b.headers.getSetCookie().find(x=>x.startsWith('__Host-superwin_transfer_')).split(';')[0];
 const c=await f.request(b.headers.get('location'),cookie);assert.equal(c.status,303);
 return {finish:c.headers.get('location'),nonce};
}
test('actual Workers runtime and SQLite object complete the encrypted browser-bound Player transfer',async()=>{
 const f=await fixture();try{const s=await ready(f);const r=await f.request(s.finish,s.nonce);assert.equal(r.status,303);assert.equal(r.headers.get('location'),CANONICAL+'/');assert(r.headers.getSetCookie().some(x=>x.startsWith('sw_session='+token)));assert(r.headers.getSetCookie().some(x=>x.startsWith('__Host-zplay_presence=fixture-signed-presence')));assert(r.headers.getSetCookie().every(x=>! /Domain=/i.test(x)));assert.equal((await f.request(s.finish,s.nonce)).status,410);assert(f.native.every(path=>path==='/api/me'));}finally{await f.runtime.dispose();}
});
test('actual SQLite redemption has one winner under concurrent requests and rejects a copied URL in another browser',async()=>{
 const f=await fixture();try{const s=await ready(f);assert.equal((await f.request(s.finish)).status,403);const responses=await Promise.all(Array.from({length:30},()=>f.request(s.finish,s.nonce)));assert.equal(responses.filter(r=>r.status===303).length,1);assert.equal(responses.filter(r=>r.status===410).length,29);}finally{await f.runtime.dispose();}
});
test('actual Workers runtime transfers the old public Worker login with a sixty-minute companion cookie',async()=>{
 const f=await fixture();try{const s=await ready(f,'https://superwin-player.apdiy61.workers.dev');const r=await f.request(s.finish,s.nonce);assert.equal(r.status,303);assert.equal(r.headers.get('location'),CANONICAL+'/');assert(r.headers.getSetCookie().some(c=>c.startsWith('__Host-zplay_presence=')&&c.includes('Max-Age=3600')));}finally{await f.runtime.dispose();}
});
