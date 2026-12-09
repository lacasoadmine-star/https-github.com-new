import test from 'node:test';import assert from 'node:assert/strict';import{readFile,mkdir,writeFile}from'node:fs/promises';import{performance}from'node:perf_hooks';
import pg from '../server/node_modules/pg/lib/index.js';
import {boundedHistorySql,repairHistoryRuntime,originalHistoryExpression} from '../native-runtime/history-query.mjs';
if(process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1')throw Error('LOCAL_FINANCE_FIXTURE_OPT_IN_REQUIRED');
const pool=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa',max:2});
const group="CASE WHEN t.kind IN('bet','win') THEN regexp_replace(t.id,':(bet|win)$','') ELSE t.id END",visibility='($1::boolean OR t.actor=$2 OR t.sender=$2 OR t.recipient=$2)';
const original=filters=>'WITH visible AS (SELECT t.*,'+group+' group_id FROM transfers t WHERE '+visibility+'), matched AS (SELECT t.id,t.group_id FROM visible t WHERE '+filters+') SELECT t.*,NOT EXISTS(SELECT 1 FROM matched m WHERE m.id=t.id) related FROM visible t WHERE EXISTS(SELECT 1 FROM matched m WHERE m.id=t.id OR ($3::boolean AND m.group_id=t.group_id)) ORDER BY t.created_at DESC,t.id DESC LIMIT 500';
try{
 await pool.query('DROP SCHEMA IF EXISTS qa_video_history CASCADE;CREATE SCHEMA qa_video_history');
 const c=await pool.connect();try{
  await c.query('SET search_path=qa_video_history');await c.query('CREATE TABLE transfers(id text PRIMARY KEY,actor text,sender text,recipient text,kind text,created_at timestamptz,notes text)');
  await c.query("INSERT INTO transfers SELECT 'round-'||g||':'||kind,CASE WHEN g%2=0 THEN 'agent-a' ELSE 'agent-b' END,'player-'||(g%10),'house',kind,'2026-12-09'::timestamptz+g*interval '1 second','fixture' FROM generate_series(1,600) g CROSS JOIN unnest(ARRAY['bet','win']) kind");
  await c.query('CREATE INDEX ON transfers(created_at,id)');
  await test('bounded history preserves exact visibility, filters, related flags, ordering and limit',async()=>{
   for(const owner of[true,false])for(const related of[false,true])for(const filter of["true","t.kind='bet'","t.id='round-400:bet'","t.id='missing'","t.created_at>='2026-12-09T00:06:00Z' AND t.created_at<='2026-12-09T00:08:00Z'"]){
    const args=[owner,'agent-a',related],old=(await c.query(original(filter),args)).rows,next=(await c.query(boundedHistorySql(group,visibility,filter,'$3',related),args)).rows;
    assert.deepEqual(next,old,JSON.stringify({owner,related,filter}));assert(next.length<=500);if(!owner)assert(next.every(r=>r.actor==='agent-a'));
   }
  });
  await test('large default history uses the ordered index and retains the original 500-row result ceiling',async()=>{
   await c.query("INSERT INTO transfers SELECT 'extra-'||g,'agent-a','player-a','house','bet','2026-12-09'::timestamptz+g*interval '1 second','fixture' FROM generate_series(1000,323000) g");await c.query('ANALYZE transfers');
   const query=boundedHistorySql(group,visibility,'true','$3',false),start=performance.now(),rows=(await c.query(query,[true,'owner',false])).rows,ms=performance.now()-start;
   const plan=JSON.stringify((await c.query('EXPLAIN (FORMAT JSON) '+query,[true,'owner',false])).rows);
   assert.equal(rows.length,500);assert.match(plan,/Index Scan.*Backward/);assert(ms<2000);
   await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/history-query.json',import.meta.url),JSON.stringify({fixtureRows:324202,returned:rows.length,durationMs:ms,orderedIndex:true,productionFinancialWrites:0},null,2)+'\n');
  });
 }finally{c.release();}
 await test('private runtime repair fails closed on drift and changes only the report function and its SQL deadline',()=>{
  const stub='prefix;async function qt(t,e,r,i){let s=[],p="false",Sc="group",n="visible",y="filter",w="$1",'+originalHistoryExpression+'}async function Mr(t,e,r,i){return "untouched"}suffix';
  const fixed=repairHistoryRuntime(stub);assert.match(fixed,/SET TRANSACTION READ ONLY/);assert.match(fixed,/statement_timeout='2000ms'/);assert(fixed.endsWith('async function Mr(t,e,r,i){return "untouched"}suffix'));assert.throws(()=>repairHistoryRuntime(stub.replace('LIMIT 500','LIMIT 499')),/SOURCE_CHANGED/);assert.throws(()=>repairHistoryRuntime(fixed),/SOURCE_CHANGED/);
 });
}finally{await pool.query('DROP SCHEMA IF EXISTS qa_video_history CASCADE');await pool.end();}
