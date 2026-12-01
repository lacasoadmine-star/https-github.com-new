import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createM40PresentationHandler,buildM40PlayerEntry,buildM40PresentationEntry,M40_UI_PREFIX,M40_KV_PREFIX} from '../ssg72/multi-hot-40/worker.mjs';

const bytes=value=>new TextEncoder().encode(value);
const digest=value=>createHash('sha256').update(value).digest('hex');
function pin(path,body,url){return {path:M40_UI_PREFIX+path,sha256:digest(body),bytes:body.length,mime:'application/javascript',...(url?{url}:{})};}
const upstream='https://static.ssg-public.com/cache/b1/SlotsDemo/Content/Scripts/MultiHot40.js';
class KV{
 values=new Map();puts=[];
 async get(key,options){assert.deepEqual(options,{type:'arrayBuffer'});return this.values.get(key)?.slice().buffer??null;}
 async put(key,body,options){this.puts.push({key,options});this.values.set(key,new Uint8Array(body));}
}
const request=(path,options)=>new Request('https://superwin.example'+path,options);

test('M40 presentation fetches only a fixed pinned resource, verifies bytes, deduplicates and preserves HEAD/ETag',async()=>{
 const body=bytes('export const m40=true;'),resource=pin('Content/Scripts/MultiHot40.js',body,upstream),kv=new KV(),calls=[];
 const handle=createM40PresentationHandler({manifest:[resource],fetchUpstream:async(url,options)=>{calls.push({url,options});return new Response(body);}});
 const env={OLD70_ART:kv},responses=await Promise.all([handle(request(resource.path+'?url=https://untrusted.example'),env),handle(request(resource.path),env)]);
 assert.equal(calls.length,1);assert.equal(calls[0].url,upstream);assert.equal(calls[0].options.redirect,'error');
 assert.equal(kv.puts.length,1);assert.equal(kv.puts[0].key,M40_KV_PREFIX+resource.sha256);
 for(const response of responses){assert.equal(response.status,200);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),body);assert.match(response.headers.get('cache-control'),/immutable/);assert.match(response.headers.get('content-security-policy'),/connect-src 'self';/);}
 const head=await handle(request(resource.path,{method:'HEAD'}),env);assert.equal(await head.text(),'');assert.equal(head.headers.get('content-length'),String(body.length));
 const unchanged=await handle(request(resource.path,{headers:{'if-none-match':'W/"'+resource.sha256+'"'}}),env);assert.equal(unchanged.status,304);assert.equal(await unchanged.text(),'');assert.equal(calls.length,1);
});

test('M40 presentation refuses corrupted assets and never caches a changed or redirected upstream body',async()=>{
 const body=bytes('original'),resource=pin('Content/test.js',body,upstream),kv=new KV();let calls=0;
 const handle=createM40PresentationHandler({manifest:[resource],fetchUpstream:async()=>{calls++;return new Response('changed');}});
 assert.equal((await handle(request(resource.path),{OLD70_ART:kv})).status,502);assert.equal(kv.puts.length,0);assert.equal(calls,1);
 kv.values.set(M40_KV_PREFIX+resource.sha256,bytes('poisoned'));
 assert.equal((await handle(request(resource.path),{OLD70_ART:kv})).status,502);assert.equal(calls,1);
 const redirect=createM40PresentationHandler({manifest:[resource],fetchUpstream:async()=>new Response(null,{status:302,headers:{location:'https://untrusted.example'}})});
 assert.equal((await redirect(request(resource.path),{OLD70_ART:new KV()})).status,502);
});

test('M40 presentation owns only its prefix and rejects arbitrary resources, actions and provider financial clients',async()=>{
 const body=bytes('<main>native</main>'),resource={...pin('Slots/MultiHot40/Game.aspx',body),mime:'text/html; charset=utf-8'};
 const handle=createM40PresentationHandler({manifest:[resource],files:{[resource.path]:body},fetchUpstream:()=>{throw Error('must not fetch');}});
 assert.equal(await handle(request('/api/native-families/action',{method:'POST'}),{}),null);
 assert.equal(await handle(request('/native-ui/another-game/a.js'),{}),null);
 assert.equal((await handle(request(M40_UI_PREFIX+'unknown?url='+upstream),{})).status,404);
 assert.equal((await handle(request(resource.path,{method:'POST'}),{})).status,405);
 assert.equal(await (await handle(request(resource.path),{})).text(),'<main>native</main>');
 for(const path of ['Content/data.js','Content/integration.js'])assert.throws(()=>createM40PresentationHandler({manifest:[pin(path,body,upstream)]}),/M40_RESOURCE_PIN/);
 assert.throws(()=>createM40PresentationHandler({manifest:[pin('a.js',body,'https://untrusted.example/a.js')]}),/M40_FIXED_PUBLIC_UPSTREAM/);
 assert.throws(()=>createM40PresentationHandler({manifest:[pin('a.js',body,upstream.replace('MultiHot40.js','integration.js'))]}),/M40_FIXED_PUBLIC_UPSTREAM/);
 assert.throws(()=>createM40PresentationHandler({manifest:[],files:{[resource.path]:body}}),/M40_UNPINNED_EMBEDDED_RESOURCE/);
});

async function fixture(run){
 const directory=await mkdtemp(join(tmpdir(),'m40-worker-'));
 try{
  await writeFile(join(directory,'previous.mjs'),`export class DurableMarker{};const prior=Object.create({prototypeMarker:'original'});Object.defineProperty(prior,'nonEnumerable',{value:42});prior[Symbol.for('preserved')]=73;prior.scheduled=function(){return this.nonEnumerable;};Object.defineProperty(prior,'fetch',{configurable:false,writable:false,enumerable:true,value:async function(request,env,ctx){env.observed={request,ctx,self:this};return new Response('delegated:'+request.method+':'+new URL(request.url).pathname,{status:207,headers:{'x-original':'yes'}});}});export default prior;`);
  await writeFile(join(directory,'m40-catalogue-20261201.mjs'),await readFile(new URL('../ssg72/multi-hot-40/catalogue.mjs',import.meta.url)));
  const previous=await import(pathToFileURL(join(directory,'previous.mjs')).href);
  await run(directory,previous);
 }finally{await rm(directory,{recursive:true,force:true});}
}
function preserved(worker,previous){
 assert.equal(Object.getPrototypeOf(worker),Object.getPrototypeOf(previous));
 assert.deepEqual(Object.getOwnPropertyDescriptor(worker,'nonEnumerable'),Object.getOwnPropertyDescriptor(previous,'nonEnumerable'));
 assert.equal(worker[Symbol.for('preserved')],73);assert.equal(worker.scheduled,previous.scheduled);assert.equal(worker.scheduled(),42);
 const descriptor=Object.getOwnPropertyDescriptor(worker,'fetch');assert.equal(descriptor.configurable,false);assert.equal(descriptor.writable,false);assert.equal(descriptor.enumerable,true);
}

test('M40 main entry fits its byte budget and preserves named exports, descriptors and every other route',()=>fixture(async(directory,previous)=>{
 const source=buildM40PlayerEntry({previousModule:'./previous.mjs'});assert.ok(Buffer.byteLength(source)<3000);
 assert.ok(Buffer.byteLength(buildM40PlayerEntry())<3000);
 await writeFile(join(directory,'player.mjs'),source);const module=await import(pathToFileURL(join(directory,'player.mjs')).href),worker=module.default;
 assert.equal(module.DurableMarker,previous.DurableMarker);preserved(worker,previous.default);
 const env={},ctx={};
 for(const path of ['/games/ssg72_multi_hot_40_v1']){
  const response=await worker.fetch(request(path),env,ctx);assert.equal(response.status,200);assert.match(await response.text(),/src="\/native-ui\/m40\/r2\/Slots\/MultiHot40\/Game.aspx"/);assert.equal(env.observed,undefined);
  assert.equal(await (await worker.fetch(request(path,{method:'HEAD'}),env,ctx)).text(),'');
 }
 for(const path of ['/games/multi_hot_5_native','/games/foxy_hot_20_native','/games/habeshafortune5_native','/api/machine-session','/native-ui/m40/r2/test.js','/']){
  const req=request(path),response=await worker.fetch(req,env,ctx);assert.equal(response.status,207);assert.equal(env.observed.request,req);assert.equal(env.observed.ctx,ctx);assert.equal(env.observed.self,previous.default);
 }
 for(const method of ['GET','HEAD']){const r=await worker.fetch(request('/games/multihot40_native',{method}),env,ctx);assert.equal(r.status,302);assert.equal(r.headers.get('location'),'/games/ssg72_multi_hot_40_v1');assert.equal(await r.text(),'');}
 assert.equal((await worker.fetch(request('/games/multihot40_native',{method:'POST'}),env,ctx)).status,207);
}));

test('M40 presentation entry delegates legacy surfaces and preserves all original Worker exports',()=>fixture(async(directory,previous)=>{
 const resource={...pin('Slots/MultiHot40/Game.aspx',bytes('native')),mime:'text/html'};
 await writeFile(join(directory,'config.mjs'),'export const manifest='+JSON.stringify([resource])+';export const files='+JSON.stringify({[resource.path]:'native'})+';');
 await writeFile(join(directory,'runtime.mjs'),'export {createM40PresentationHandler} from '+JSON.stringify(new URL('../ssg72/multi-hot-40/worker.mjs',import.meta.url).href)+';');
 await writeFile(join(directory,'entry.mjs'),buildM40PresentationEntry({previousModule:'./previous.mjs',runtimeModule:'./runtime.mjs',configModule:'./config.mjs'}));
 const module=await import(pathToFileURL(join(directory,'entry.mjs')).href),worker=module.default;assert.equal(module.DurableMarker,previous.DurableMarker);preserved(worker,previous.default);
 assert.equal(await (await worker.fetch(request(resource.path),{},{})).text(),'native');
 const req=request('/native-ui/existing/untouched.js'),env={},ctx={};assert.equal((await worker.fetch(req,env,ctx)).status,207);assert.equal(env.observed.request,req);assert.equal(env.observed.self,previous.default);
}));
