import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildM40PinnedPresentationEntry,buildM40PinnedPresentationModules,M40_PRESENTATION_NAMESPACE} from '../ssg72/multi-hot-40/scripts/build-presentation-integration.mjs';

const pin=Object.freeze({url:'https://raw.githubusercontent.com/lacasoadmine-star/https-github.com-new/'+'a'.repeat(40)+'/player-machines/ssg72/multi-hot-40/release/client-config.json',bytes:1536,sha256:'b'.repeat(64)});
const req=(path,method='GET')=>new Request('https://superwin.invalid'+path,{method,...(method==='POST'?{body:'canonical-existing-request'}:{})});

test('M40 integration emits only four namespaced modules and a small immutable pin',async()=>{
 const result=await buildM40PinnedPresentationModules({pin:{...pin,privateValue:'must-not-enter-source'}});
 assert.equal(result.mainModule,'m40-20261201/entry.mjs');
 assert.deepEqual(Object.keys(result.files),['entry.mjs','worker.mjs','pinned-worker.mjs','config-pin.mjs'].map(name=>M40_PRESENTATION_NAMESPACE+name));
 assert.equal(result.files[M40_PRESENTATION_NAMESPACE+'worker.mjs'],await readFile(new URL('../ssg72/multi-hot-40/worker.mjs',import.meta.url),'utf8'));
 assert.equal(result.files[M40_PRESENTATION_NAMESPACE+'pinned-worker.mjs'],await readFile(new URL('../ssg72/multi-hot-40/pinned-worker.mjs',import.meta.url),'utf8'));
 assert.equal(result.files[result.mainModule],buildM40PinnedPresentationEntry());
 assert.ok(result.modules[0].bytes<3000);assert.ok(result.modules[3].bytes<1024);
 assert.doesNotMatch(result.files[M40_PRESENTATION_NAMESPACE+'config-pin.mjs'],/privateValue|must-not-enter-source|manifest|files/);
 for(const metadata of result.modules){const source=result.files[metadata.name];assert.equal(metadata.type,'application/javascript+module');assert.equal(metadata.bytes,Buffer.byteLength(source));assert.equal(metadata.sha256,createHash('sha256').update(source).digest('hex'));}
});

async function fixture(run){
 const directory=await mkdtemp(join(tmpdir(),'m40-presentation-integration-'));
 try{
  const built=await buildM40PinnedPresentationModules({pin});
  for(const [name,source]of Object.entries(built.files)){const file=join(directory,name);await mkdir(dirname(file),{recursive:true});await writeFile(file,source);}
  await writeFile(join(directory,'old70-entry.mjs'),`
export class LegacyRoom{};export const namedMarker={original:true};
const prior=Object.create({inheritedValue:19});
Object.defineProperty(prior,'hidden',{value:41,enumerable:false,configurable:false,writable:false});
Object.defineProperty(prior,'derived',{get(){return this.hidden+1;},enumerable:false,configurable:false});
Object.defineProperty(prior,Symbol.for('m40-integration-preserved'),{value:'symbol-value',enumerable:false});
prior.scheduled=function(){return this.derived;};prior.queue=function(){return this.inheritedValue;};
Object.defineProperty(prior,'fetch',{configurable:false,enumerable:false,writable:false,value:async function(request,env,ctx){env.previousCalls.push({request,env,ctx,self:this});return env.previousResponse;}});
export default prior;
`);
  // These fakes test wrapper boundaries, independently of the pinned loader's
  // own integrity/cache tests. They perform no request or infrastructure write.
  await writeFile(join(directory,M40_PRESENTATION_NAMESPACE+'worker.mjs'),'export const M40_UI_PREFIX="/native-ui/m40/r2/";\n');
  await writeFile(join(directory,M40_PRESENTATION_NAMESPACE+'pinned-worker.mjs'),`export const calls=[],receivedPins=[];export function createM40PinnedPresentationHandler(pin){receivedPins.push(pin);return async(request,env,ctx)=>{calls.push({request,env,ctx});return env.pinnedResponse;};}\n`);
  const previous=await import(pathToFileURL(join(directory,'old70-entry.mjs')).href);
  const wrapped=await import(pathToFileURL(join(directory,built.mainModule)).href);
  const pinned=await import(pathToFileURL(join(directory,M40_PRESENTATION_NAMESPACE+'pinned-worker.mjs')).href);
  await run({wrapped,previous,pinned});
 }finally{await rm(directory,{recursive:true,force:true});}
}

test('M40 integration preserves named exports, prototype, all non-fetch descriptors and handler identities',()=>fixture(async({wrapped,previous,pinned})=>{
 assert.equal(wrapped.LegacyRoom,previous.LegacyRoom);assert.equal(wrapped.namedMarker,previous.namedMarker);
 assert.equal(Object.getPrototypeOf(wrapped.default),Object.getPrototypeOf(previous.default));
 for(const key of Reflect.ownKeys(previous.default)){
  const before=Object.getOwnPropertyDescriptor(previous.default,key),after=Object.getOwnPropertyDescriptor(wrapped.default,key);
  if(key==='fetch'){for(const flag of ['configurable','enumerable','writable'])assert.equal(after[flag],before[flag]);assert.notEqual(after.value,before.value);}
  else assert.deepEqual(after,before);
 }
 assert.equal(wrapped.default.scheduled,previous.default.scheduled);assert.equal(wrapped.default.queue,previous.default.queue);
 assert.equal(wrapped.default.scheduled(),42);assert.equal(wrapped.default.queue(),19);
 assert.deepEqual(pinned.receivedPins,[pin]);assert.equal(pinned.calls.length,0);
}));

test('M40 integration sends every unrelated route unchanged to the previous service without invoking its pin handler',()=>fixture(async({wrapped,previous,pinned})=>{
 const context={originalContext:true},env={previousCalls:[],previousResponse:new Response('legacy',{status:207,headers:{'x-legacy':'retained'}}),pinnedResponse:new Response('must-not-handle')};
 for(const [path,method]of [
  ['/','GET'],['/games/multi_hot_5_native','GET'],['/games/foxy_hot_20_native','GET'],['/games/habeshafortune5_native','GET'],
  ['/api/machine-session','GET'],['/api/slots/spin','POST'],['/api/slots/gamble','POST'],['/agent','GET'],['/admin','HEAD'],
  ['/native-ui/legacy/a.js','GET'],['/native-ui/m40/r0/a.js','GET'],['/native-ui/m40/r1-other/a.js','GET'],['/native-ui/m40/r1','GET']
 ]){
  const request=req(path,method),response=await wrapped.default.fetch(request,env,context),call=env.previousCalls.at(-1);
  assert.equal(response,env.previousResponse);assert.equal(response.status,207);assert.equal(response.headers.get('x-legacy'),'retained');
  assert.equal(call.request,request);assert.equal(call.env,env);assert.equal(call.ctx,context);assert.equal(call.self,previous.default);
  assert.equal(request.bodyUsed,false);if(method==='POST')assert.equal(await request.text(),'canonical-existing-request');
 }
 assert.equal(pinned.calls.length,0);
}));

test('M40 integration intercepts only the exact versioned namespace and retains null-response delegation',()=>fixture(async({wrapped,previous,pinned})=>{
 const context={},env={previousCalls:[],previousResponse:new Response('legacy',{status:207}),pinnedResponse:new Response('pinned',{status:202})};
 for(const method of ['GET','HEAD','POST']){
  const request=req('/native-ui/m40/r2/Content/a.js?url=https://untrusted.invalid',method),response=await wrapped.default.fetch(request,env,context),call=pinned.calls.at(-1);
  assert.equal(response,env.pinnedResponse);assert.equal(call.request,request);assert.equal(call.env,env);assert.equal(call.ctx,context);assert.equal(env.previousCalls.length,0);
 }
 env.pinnedResponse=null;const request=req('/native-ui/m40/r2/not-handled');assert.equal(await wrapped.default.fetch(request,env,context),env.previousResponse);assert.equal(env.previousCalls.length,1);assert.equal(env.previousCalls[0].request,request);assert.equal(env.previousCalls[0].self,previous.default);
}));

test('M40 integration refuses missing, mutable or foreign configuration pins before producing modules',async()=>{
 await assert.rejects(buildM40PinnedPresentationModules(),/M40_PUBLIC_CONFIGURATION_PIN/);
 for(const changed of [{url:pin.url.replace('/'+'a'.repeat(40)+'/', '/main/')},{url:pin.url.replace('lacasoadmine-star','someone-else')},{sha256:'invalid'},{bytes:0}])await assert.rejects(buildM40PinnedPresentationModules({pin:{...pin,...changed}}),/M40_PUBLIC_CONFIGURATION_PIN/);
});
