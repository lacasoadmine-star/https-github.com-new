import test from 'node:test';
import assert from 'node:assert/strict';
import {flights, firstPage} from '../restore-games-20261215/handoff.mjs';

const source = text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');
const {coalesceLaunch}=await import(source(flights));
const request=(login,origin='https://player.invalid')=>new Request(origin+'/games/csa_58069',{
  headers:{cookie:'sw_session='+login.toString(16).padStart(64,'0')}
});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const pending=()=>{
 let wake;
 const job=new Promise(resolve=>{wake=resolve});
 return {job,wake};
};
async function until(ready){
 for(let n=0;n<1000&&!ready();n++)await tick();
 assert.ok(ready());
}

test('independent logins still fold concurrent duplicate Plays after 256 slow sessions',async()=>{
 const gate=pending(),env={},calls=[];
 const act=i=>async()=>{
  calls.push(i);
  await gate.job;
  return Response.json({player:i});
 };
 const play=i=>coalesceLaunch(env,request(i),{game_id:'58069'},true,act(i));
 const slow=Array.from({length:275},(_,i)=>play(i));
 await until(()=>calls.length===275);
 const more=Array.from({length:60},()=>play(274));
 const fast=await coalesceLaunch(env,request(276),{game_id:'58069'},true,async()=>Response.json({player:276}));
 assert.deepEqual(await fast.json(),{player:276});
 await new Promise(resolve=>setTimeout(resolve,30));
 gate.wake();
 const results=await Promise.all([...slow,...more]);
 for(const [i,r] of results.entries())assert.deepEqual(await r.json(),{player:Math.min(i,274)});
 assert.equal(calls.length,275);
 await play(274);assert.equal(calls.length,276);
});

test('per-login burst pressure cannot block another title on a different account',async()=>{
 const env={},gate=pending(),calls=[];
 const play=(login,id,grant)=>coalesceLaunch(env,request(login),{game_id:id,play_id:grant},false,async()=>{
  calls.push(id);
  if(login===1)await gate.job;
  return Response.json({id,grant});
 });
 const slow=['1','2','3','4'].map(g=>play(1,g,'g'+g));
 await until(()=>calls.length===4);
 assert.equal((await play(1,'5','g5')).status,429);
 const dup=play(1,'1','g1');
 assert.deepEqual(await (await play(2,'1','g2')).json(),{id:'1',grant:'g2'});
 gate.wake();await Promise.all(slow);assert.equal((await dup).status,200);
 assert.equal(calls.length,5);assert.equal((await play(1,'5','g5')).status,200);
});
test('failed launch is released, other origins or grants never see its response',async()=>{
 const env={},gate=pending(),game={game_id:'58069',play_id:'one'};
 const before=coalesceLaunch(env,request(1),game,false,async()=>{await gate.job;throw Error('offline')});
 const ok=async()=>Response.json({ok:true});
 const checks=Promise.all([
   coalesceLaunch(env,request(1,'https://other.invalid'),game,false,ok),
   coalesceLaunch(env,request(1),{...game,play_id:'two'},false,ok)
 ]);
 for(const r of await checks)assert.ok(r.ok);
 gate.wake();await assert.rejects(before,/offline/);
 assert.ok((await coalesceLaunch(env,request(1),game,false,ok)).ok);
});

test('public GET recovers once, obeys server backoff and never retries a refusal',async()=>{
 const original=globalThis.fetch;
 globalThis.location={pathname:'/'};
 const code=firstPage("export const firstPageResponse=location.pathname==='/' ? fetch('/api/csa/lobby?offset=0&filter=all',{}) : null;");
 try{
  for(const [status,headers,count] of [[502,{},2],[503,{'retry-after':'5'},1],[403,{},1],[429,{},1]]){
   let calls=0;
   globalThis.fetch=async(path,options)=>{
    assert.equal(path,'/api/csa/lobby?offset=0&filter=all');
    assert.equal(options.credentials,'omit');assert.equal(options.method,undefined);
    return new Response('',{status:++calls===1?status:200,headers});
   };
   const result=await (await import(source(code+'\n//'+status))).firstPageResponse;
   assert.equal(calls,count);assert.equal(result.status,count===2?200:status);
  }
 }finally{globalThis.fetch=original;delete globalThis.location;}
});
