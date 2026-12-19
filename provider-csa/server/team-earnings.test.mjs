import {test} from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {createControlCenter} from './control-center.mjs';

test('team report reads actual daily commissions and isolates agent accounts',async()=>{
 const db=new pg.Client('postgres://postgres@127.0.0.1:55432/csa_qa');
 await db.connect();
 try{
  await db.query(`CREATE TEMP TABLE users(id text,role text,status text,public_id bigint,username text);
   INSERT INTO users VALUES ('a','agent','active',1,'A'),('b','agent','active',2,'B'),('o','owner','active',3,'O'),('p','player','active',4,'P');
   CREATE TEMP TABLE sessions AS SELECT id user_id,repeat(id,64) token,9999999999999::bigint expires FROM users;
   CREATE TEMP TABLE audit(id bigint,target text,event text,details jsonb);
   CREATE TEMP TABLE credit_facilities AS SELECT 'a'::text user_id,500 capacity,125 outstanding;
   CREATE TEMP TABLE policies AS SELECT 1 id,NULL::text agent_id,500 deposit_bps,300 withdrawal_bps,now() effective_at;
   CREATE TEMP TABLE commissions(agent_id text,amount bigint,basis text,earned_day date,settlement_id text);
   INSERT INTO commissions VALUES ('a',13,'deposit',(now() AT TIME ZONE 'Africa/Addis_Ababa')::date,null),
    ('a',7,'withdrawal',(now() AT TIME ZONE 'Africa/Addis_Ababa')::date,'done'),('a',15,'deposit',current_date-5,null);`);
  const reportPool={connect:async()=>({release(){},query:(q,args)=>db.query(q.replaceAll('sw_rebuild.','pg_temp.').replaceAll('sw_agent.','pg_temp.'),args)})};
  const app=createControlCenter({reportPool,onError:console.error});
  const get=id=>app(new Request('https://agent.superwinn.net/api/control-center?section=team-earnings',{headers:{cookie:'sw_session='+id.repeat(64)}}));
  const a=await (await get('a')).json();
  assert.deepEqual(a.rows.map(r=>[r.id,r.deposits,r.withdrawals,r.pending,r.capacity,r.used]),[['a','13','7','28','500','125']]);
  assert.deepEqual((await (await get('b')).json()).rows.map(r=>r.id),['b']);
  assert.equal((await get('d')).status,401);
  await db.query("UPDATE sessions SET token=repeat('c',64) WHERE user_id='o';UPDATE sessions SET token=repeat('f',64) WHERE user_id='p'");
  assert.equal((await get('f')).status,403);
  assert.deepEqual((await (await get('c')).json()).rows.map(r=>r.id),['a','b']);
 }finally{await db.end();}
});
