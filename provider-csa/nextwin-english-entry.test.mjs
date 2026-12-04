import test from 'node:test';import assert from 'node:assert/strict';
import {readFile}from'node:fs/promises';import {addEnglishEntry}from'./nextwin-english-entry.mjs';
test('English entry preserves the original guard, original response and original query',async()=>{
 const baseline=await readFile(new URL('./nextwin-player-wrapper-baseline.mjs',import.meta.url),'utf8'),source=addEnglishEntry(baseline);
 const {installStudioGames}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const calls=[],original=new Response('original-root',{headers:{'content-type':'text/plain'}});
 const previous={async fetch(req){calls.push(new URL(req.url));return original;}};
 const studio={async fetch(req){return new URL(req.url).hostname==='gate'?new Response(null,{status:204}):new Response(null,{status:404});}};
 const wrapped=installStudioGames(previous),env={STUDIO_GAMES:studio,PORTAL:'player'};
 const r=await wrapped.fetch(new Request('https://superwin-player.apdiy61.workers.dev/en/?view=games'),env,{});
 assert.equal(r,original);assert.equal(calls.length,1);assert.equal(calls[0].pathname,'/');assert.equal(calls[0].search,'?view=games');
 assert.equal((await wrapped.fetch(new Request('https://superwin-player.apdiy61.workers.dev/en/',{method:'POST'}),env,{})).status,405);
 assert.throws(()=>addEnglishEntry(source));assert.throws(()=>addEnglishEntry('different'));
});
