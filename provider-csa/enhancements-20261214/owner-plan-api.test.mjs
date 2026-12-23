import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createControlCenter} from '../server/control-center.mjs';
import {isolatedDatabase} from '../core-owner-spin-20261210/local-db.mjs';
const p={period:'daily',rounds:10000,winBps:5000,lossBps:2000,rtpBps:9500,feeBps:1700,betsMinor:'10000000',profitTargetMinor:'215000',winTimeMinor:'100000',cashbackMinor:'0',commissionMinor:'0',operatingMinor:'100000'};
test('Railway image includes the module imported by control-center',()=>{
 const docker=readFileSync(new URL('../server/Dockerfile',import.meta.url),'utf8');
 const copy=docker.split('\n').filter(l=>/^COPY\s/.test(l)&&!l.includes('--from=')).join(' ');
 assert.match(copy,/(?:^|\s)owner-plan\.mjs(?:\s|$)/);
});
test('real PostgreSQL Owner planning keeps edits durable, rejects stale changes and never moves funds',async t=>{
 const db=await isolatedDatabase('owner_planning'),{pool}=db,errors=[],tokens={};
 const handler=createControlCenter({pool,onError:e=>errors.push(e)});
 try{
  await pool.query(`CREATE SCHEMA sw_rebuild;
   CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,public_id bigint UNIQUE,username text,role text,status text);
   CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text REFERENCES sw_rebuild.users(id),expires bigint);
   CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb,created_at timestamptz DEFAULT now());
   CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint);
   CREATE TABLE sw_rebuild.ledger(id bigint PRIMARY KEY,amount bigint);
   INSERT INTO sw_rebuild.wallets VALUES('owner',500000),('player',25000);
   INSERT INTO sw_rebuild.ledger VALUES(1,25000);`);
  const actors=[['owner',100002,'lacaso','owner','active'],['agent',100003,'agent','agent','active'],['player',100004,'player','player','active'],['blocked',100005,'blocked','owner','blocked'],['other_owner',100006,'other','owner','active']];
  for(const row of actors){const token=randomUUID().replaceAll('-','').repeat(2);tokens[row[0]]=token;await pool.query('INSERT INTO sw_rebuild.users VALUES($1,$2,$3,$4,$5)',row);await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[createHash('sha256').update(token).digest('hex'),row[0],Date.now()+3600000]);}
  const before=(await pool.query('SELECT * FROM sw_rebuild.wallets ORDER BY id')).rows;
  const call=async(actor,body,extra={})=>{
   const r=await handler(new Request('https://agentsystem.superwinn.net/api/control-center?section=owner-plan',{method:body?'POST':'GET',headers:{cookie:'sw_session='+(tokens[actor]||''),origin:'https://agentsystem.superwinn.net','content-type':'application/json',...extra},...(body?{body:JSON.stringify(body)}:{})}));return{status:r.status,data:await r.json()};
  };
  await t.test('only the existing active Lacaso owner may use the plan',async()=>{
   assert.equal((await call('missing')).status,401);
   for(const actor of ['agent','player','blocked','other_owner'])assert.equal((await call(actor)).status,403,actor);
   assert.equal((await call('owner')).data.state,'not_configured');
   const b={operation:'save',expectedRevision:0,key:randomUUID(),plan:p};
   assert.equal((await call('owner',b,{origin:'https://untrusted.invalid'})).status,403);
   assert.equal((await call('owner',b,{'content-type':'text/plain'})).status,415);
  });
  await t.test('same request sent concurrently stores exactly one plan',async()=>{
   const b={operation:'save',expectedRevision:0,key:randomUUID(),plan:p};
   const responses=await Promise.all(Array.from({length:6},()=>call('owner',b)));
   assert.ok(responses.every(r=>r.status===200),JSON.stringify(responses));
   assert.equal(responses.filter(r=>!r.data.replayed).length,1);
   assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.audit')).rows[0].n,1);
   assert.equal((await call('owner')).data.projection.profitMinor,'215000');
   assert.equal((await call('owner',{...b,plan:{...p,rtpBps:9800}})).status,409);
  });
  await t.test('a new handler sees the saved record and two conflicting edits cannot overwrite each other',async()=>{
   const restarted=createControlCenter({pool});
   const response=await restarted(new Request('https://agentsystem.superwinn.net/api/control-center?section=owner-plan',{headers:{cookie:'sw_session='+tokens.owner}}));
   assert.equal((await response.json()).revision,1);
   const b={operation:'save',expectedRevision:1,plan:{...p,rtpBps:9800}};
   const replies=await Promise.all([call('owner',{...b,key:randomUUID()}),call('owner',{...b,key:randomUUID()})]);
   assert.deepEqual(replies.map(r=>r.status).sort(),[200,409]);
   assert.equal((await call('owner')).data.projection.profitMinor,'-34000');
  });
  await t.test('start, pause, resume and stop preserve the plan and record each operation',async()=>{
   let revision=2;
   for(const [operation,state] of [['start','monitoring'],['pause','paused'],['resume','monitoring'],['stop','stopped']]){
    const r=await call('owner',{operation,expectedRevision:revision,key:randomUUID()});
    assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.state,state);revision++;
   }
   const r=await call('owner');assert.equal(r.data.revision,6);assert.equal(r.data.history.length,6);
   assert.deepEqual((await pool.query('SELECT * FROM sw_rebuild.wallets ORDER BY id')).rows,before);
   assert.equal((await pool.query('SELECT count(*)::int n FROM sw_rebuild.ledger')).rows[0].n,1);
   assert.deepEqual(errors,[]);
  });
 }finally{await db.close();}
});
