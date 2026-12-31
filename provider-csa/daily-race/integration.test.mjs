import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {patchBoundary,patchAgent,patchPanel,patchProvider} from './build.mjs';
import {prizeTable,allocations,openSlots,dayMs} from '../server/daily-pool.mjs';
const source=async p=>readFile(new URL('../'+p,import.meta.url),'utf8');

test('all 1,000 available entries cost exactly 300,000 ETB and ignore deposits',()=>{
 assert.equal(prizeTable.reduce((a,b)=>a+b),300000);
 assert.deepEqual(prizeTable.slice(-7),Array(7).fill(200));
 assert.equal(prizeTable[978],2200);
 assert.equal(prizeTable[61],20000);
 const rows=Array.from({length:1100},(_,i)=>({user_id:String(i),first_win:i,score:1}));
 const result=allocations(rows,0,dayMs-1);
 assert.equal(result.total,300000);
 assert.equal(result.chosen.size,1000);
 assert.equal(result.chosen.get('0').amount,15000);
 assert.deepEqual(result,allocations(rows.map((row,i)=>({...row,deposit_minor:i%2?1:999999})),0,dayMs-1));
 assert.equal(openSlots(0,0),1);assert.equal(openSlots(0,43200000),501);
});

test('Winners keeps both original tabs and cleans up the race on dismissal',async()=>{
 const sourceText=await source('daily-winners/panel.mjs');
 const revised=patchPanel(sourceText);
 for(const marker of ['data-period="day"','data-period="month"','competition.dispose()','/api/csa/daily-race'])assert(revised.includes(marker));
 assert.throws(()=>patchPanel(revised));
 assert.throws(()=>patchPanel('unrecognized release'));
 const boundary='enhancements-20261214/boundary.mjs';
 const modules={[boundary]:await source(boundary),'assets.mjs':'export const assets='+JSON.stringify({'dashboard-live.mjs':{body:sourceText}})+';\n','worker.mjs':'keep'};
 const next=patchProvider(modules);
 assert.equal(next['worker.mjs'],'keep');
 assert(next['assets.mjs'].includes('mountRace'));
 assert.throws(()=>patchProvider(next));
});

test('race reads reuse the authenticated activity boundary and no write is forwarded',async()=>{
 const code=patchBoundary(await source('enhancements-20261214/boundary.mjs'));
 const {enhancedBoundary}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const req=(path,method='GET')=>new Request('https://superwinn.net/api/csa/'+path,{method});
 let role='player',called=0;
 const handler=enhancedBoundary({fetch:async r=>new URL(r.url).pathname==='/api/me'?Response.json({role,status:'active'}):new Response('untouched')},
  {fetcher:async r=>{called++;assert.equal(r.method,'GET');return Response.json({ok:true})}});
 assert.equal((await handler.fetch(req('daily-race','POST'))).status,405);
 role='agent';assert.equal((await handler.fetch(req('daily-race'))).status,403);assert.equal(called,0);
 role='player';const res=await handler.fetch(req('daily-race'));assert.equal(res.status,200);
 assert.match(res.headers.get('cache-control'),/no-store/);
 assert.equal((await handler.fetch(req('activity?scope=wallet'))).status,200);
 assert.equal(await (await handler.fetch(req('winners'))).text(),'untouched');assert.equal(called,2);
});

test('only the owner section is updated and unknown releases fail closed',async()=>{
 const ui='enhancements-20261214/ui.mjs',workspace='agent-workspace/ui.mjs';
 const modules={[ui]:await source(ui),[workspace]:"export const WORKSPACE_REVISION = 'abc';"};
 const revised=patchAgent(modules);
 assert(revised[ui].includes("source:'games_reserve'"));
 assert(revised[ui].includes('planSection,'));
 assert.throws(()=>patchAgent(revised));
});
