import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const {Miniflare}=await import(process.env.MINIFLARE_MODULE||'miniflare');

test('actual Workers runtime forwards one native creation receipt, preserves limits and refuses cross-portal origin',async()=>{
 let calls=0;const originalBodies=[];
 const runtime=new Miniflare({name:'isolated-player-registration',modules:true,scriptPath:fileURLToPath(new URL('./release/worker.mjs',import.meta.url)),compatibilityDate:'2026-07-01',serviceBindings:{PLAYER:async request=>{
  calls++;assert.equal(new URL(request.url).pathname,'/api/register');assert.equal(request.headers.get('cf-connecting-ip'),'192.0.2.10');
  originalBodies.push(await request.text());
  return calls===1?Response.json({ok:true},{status:201}):Response.json({error:'fixture-native-limit'},{status:429,headers:{'retry-after':'60'}});
 }}});
 try{
  await runtime.ready;
  const options={method:'POST',headers:{origin:'https://superwinn.net','content-type':'application/json','cf-connecting-ip':'192.0.2.10'},body:'{"username":"isolated-only","adult":true}'};
  const created=await runtime.dispatchFetch('https://superwinn.net/api/register',options);
  assert.equal(created.status,201);assert.equal(created.headers.has('set-cookie'),false);assert.deepEqual(await created.json(),{ok:true});assert.equal(calls,1);
  const limited=await runtime.dispatchFetch('https://superwinn.net/api/register',options);
  assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'60');assert.equal((await limited.json()).error,'fixture-native-limit');assert.equal(calls,2);
  const denied=await runtime.dispatchFetch('https://superwinn.net/api/register',{...options,headers:{...options.headers,origin:'https://agentsystem.superwinn.net'}});
  assert.equal(denied.status,403);assert.equal(calls,2);assert.deepEqual(originalBodies,[options.body,options.body]);
 }finally{await runtime.dispose();}
});
