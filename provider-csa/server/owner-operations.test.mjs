import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {games,paused} from './owner-operations.mjs';
test('owner game totals verify accounts, times, transfer direction and linked reversals',async()=>{
 const base=new URL('postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa');
 const root=new pg.Pool({connectionString:base.href,max:1});
 const db='game_totals_'+randomUUID().replaceAll('-','');await root.query('CREATE DATABASE '+db);base.pathname='/'+db;
 const c=new pg.Pool({connectionString:base.href,max:1});
 try{
  await c.query(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;
   CREATE TABLE sw_rebuild.transfers(id text primary key,kind text, amount bigint,sender text,recipient text);
   CREATE TABLE sw_csa.transactions(account_id text,player_id text,user_id text,game_id text,transaction_id text,
     transfer_id text,amount_minor bigint,created_at timestamptz,rollback boolean,result_status text,
     original_transaction_id text,currency text default 'ETB');
   CREATE INDEX day_filter ON sw_csa.transactions(account_id,created_at);
   CREATE UNIQUE INDEX reversal ON sw_csa.transactions(account_id,original_transaction_id)
    WHERE original_transaction_id IS NOT NULL AND result_status='OK'`);
  const at=Date.parse('2026-12-19T11:11:00Z');
  async function movement(id,kind,value,time,account='A',original=null,receiver='user',game='game'){
   await c.query('INSERT INTO sw_rebuild.transfers VALUES($1,$2,$3,$4,$5)',[id,kind,value,kind==='bet'?'user':'house',kind==='win'?receiver:'house']);
   await c.query("INSERT INTO sw_csa.transactions VALUES($1,'player','user',$2,$3,$3,$4,$5,$6,'OK',$7,'ETB')",
    [account,game,id,value,new Date(at+time*60000),Boolean(original),original]);
  }
  await movement('old','win',50000,-852);
  await movement('start','bet',1200,-851);
  await movement('new','bet',500,-10);
  await movement('win','win',550,-7);
  await movement('ignored','win',9999,-3,'B');
  await movement('foreign','bet',500,-2,'B','win');
  await movement('bad','win',999,-1,'A',null,'other');
  await movement('rev','win',12345,-80);
  await movement('undo','bet',12345,-3,'A','rev');
  await movement('later','win',12000,1);
  await movement('other','bet',910,-1,'A',null,'user','second');
  const rows=await games(c,'A',at);
  assert.deepEqual(rows,[{game_id:'game',day_bets:'1700',day_wins:'550',hour_bets:'500',hour_wins:'550'},
   {game_id:'second',day_bets:'910',day_wins:'0',hour_bets:'910',hour_wins:'0'}]);
  assert.equal(paused(rows[0],{enabled:true,hour:110,day:100}),true);
  assert.equal(paused(rows[0],{enabled:true,hour:111,day:100}),false);
  assert.equal(paused(rows[1],{enabled:true,hour:100,day:100}),false);
 }finally{await c.end();await root.query('DROP DATABASE '+db);await root.end();}
});

test('operations keeps owner authentication and releases the funding connection before reports',async()=>{
 const {createControlCenter}=await import('./control-center.mjs');
 let role='agent',released=false,reads=0;
 const c={query:async sql=>sql.startsWith('SELECT u.id')?{rows:[{id:'test',role,status:'active'}],rowCount:1}:{rows:[]},release(){released=true;}};
 const operationsPool={query:async()=>{assert.equal(released,true);reads++;return {rows:[]};}};
 const app=createControlCenter({pool:{connect:async()=>c},operationsPool,env:{CSA_KEY_ID:'test'}});
 const get=()=>app(new Request('https://fixture.invalid/api/control-center?section=operations',{headers:{cookie:'sw_session='+'a'.repeat(64)}}));
 assert.equal((await get()).status,403);assert.equal(reads,0);
 role='owner';released=false;
 assert.equal((await get()).status,200);assert(reads>0);
});
