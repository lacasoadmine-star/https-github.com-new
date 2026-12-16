import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker,{appPath,lobbyPath,patch} from './player-entry.mjs';
const fixture='function mount(){ye(""),ce("config").then(f)};const account={read:()=>ce("me"),update:r};';
const script=patch(appPath,fixture);
function simulated(responses){
 let reads=0;
 const ctx={Response,window:{removeEventListener(){}},location:{hostname:'superwinn.net',pathname:'/'},navigator:{onLine:true},
  AbortController,r(){},ye(){},f(){},clearTimeout,
  setTimeout(fn,ms){if(ms<5000)return setTimeout(fn,0);},
  fetch:async(path,init)=>{assert.equal(path,'/api/config');assert.equal(init.cache,'no-store');reads++;return responses.shift();}};
 vm.createContext(ctx);vm.runInContext(script,ctx);
 return {ctx,count:()=>reads};
}
test('both modules start exactly one live config read and no payments',async()=>{
 const {ctx,count}=simulated([Response.json({portal:'player',games:[]})]);
 vm.runInContext(patch(lobbyPath,'export const firstPageResponse=null').split('export const')[0],ctx);
 const config=await ctx.swEntryRead('config',async()=>assert.fail('unexpected read'));
 assert.equal(config.portal,'player');assert.equal(count(),1);
});
test('temporary config failure recovers, account refusal is final',async()=>{
 const {ctx}=simulated([new Response('',{status:503})]);let calls=0;
 const config=await ctx.swEntryRead('config',async()=>{calls++;return {portal:'player',games:[]}});
 assert.equal(config.portal,'player');assert.equal(calls,1);
 await assert.rejects(ctx.swEntryRead('me',async()=>{calls++;throw Object.assign(Error('login'),{status:401})}));
 assert.equal(calls,2);
});
test('upstream drift, unrelated paths, POST and non-player hosts pass through',async()=>{
 assert.equal(patch(appPath,'unknown'),'unknown');
 assert.equal(patch(appPath,script),script);
 for(const [host,path,method] of [['superwinn.net','/api/self-deposit','POST'],['superwinn.net',appPath,'POST'],['agent.superwinn.net',appPath,'GET']]){
  const request=new Request('https://'+host+path,{method});
  const original=new Response(fixture);
  assert.equal(await worker.fetch(request,{PLAYER:{fetch(req){assert.equal(req,request);return original;}}}),original);
 }
});
test('secondary catalogue uses only its own game arrays without another config request',async()=>{
 const {ctx,count}=simulated([Response.json({portal:'player',games:[{id:'a'}],other:'ignored'})]);
 const code=patch('/native-library/expansion/r1/lobby.mjs',"fetch('/api/config',{credentials:'same-origin',cache:'no-store',headers:{accept:'application/json'}})");
 const reply=await vm.runInContext(code,ctx);
 assert.deepEqual(await reply.json(),{games:[{id:'a'}]});
 assert.equal(count(),1);
});
