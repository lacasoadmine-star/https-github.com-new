import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {EventEmitter} from 'node:events';
import pg from 'pg';
import {installDatabaseFaultIsolation} from './database-fault-isolation.mjs';

// Use the real pg-pool lifecycle. Only its database socket is a fixture here.
class FixtureClient extends EventEmitter {
  constructor() { super(); this._queryable=true; this._ending=false; }
  connect(callback) { queueMicrotask(()=>callback(null)); }
  end(callback) { this._ending=true; queueMicrotask(()=>{this.emit('end'); callback?.();}); }
  query(statement, ...args) {
    const result={rows:[{ok:1}],statement}, callback=args.at(-1);
    if(typeof callback==='function') { queueMicrotask(()=>callback(null,result)); return; }
    return Promise.resolve(result);
  }
  ref() {}
  unref() {}
}
const records=[];
installDatabaseFaultIsolation(pg.Pool, record=>records.push(record));
function pool() { return new pg.Pool({Client:FixtureClient,max:2,idleTimeoutMillis:0}); }

test('checked-out disconnect no longer terminates the process; another client completes',async()=>{
  const p=pool(), failed=await p.connect(), healthy=await p.connect();
  const fault=Object.assign(new Error('private connection details'),{code:'57P01'});
  failed._queryable=false;
  failed.emit('error',fault);
  assert.deepEqual((await healthy.query('SELECT 1')).rows,[{ok:1}]);
  failed.release(fault); healthy.release();
  assert.equal(p.totalCount,1);
  assert.deepEqual(records.at(-1),{event:'csa_database_connection_fault',phase:'client',code:'57P01'});
  await p.end();
});

test('idle disconnect retains pool removal and existing listeners without crashing',async()=>{
  const p=pool();let originalError;
  p.on('error',error=>{originalError=error;});
  const client=await p.connect();client.release();
  const fault=Object.assign(new Error('private SQL and hostname'),{code:'ECONNRESET'});
  client.emit('error',fault);
  assert.equal(originalError,fault);
  assert.equal(p.totalCount,0);
  assert.deepEqual((await p.query('SELECT 1')).rows,[{ok:1}]);
  await p.end();
});

test('reacquiring and reinstalling never duplicate client listeners',async()=>{
  const p=pool();let client=await p.connect();
  const count=client.listenerCount('error');client.release();
  for(let i=0;i<30;i++) { client=await p.connect(); assert.equal(client.listenerCount('error'),count);client.release(); }
  const connect=pg.Pool.prototype.connect;
  installDatabaseFaultIsolation(pg.Pool,()=>{throw Error('second installer ran');});
  assert.equal(pg.Pool.prototype.connect,connect);
  await p.end();
});

test('callback connection signature remains unchanged',async()=>{
  const p=pool();let calls=0;
  await new Promise((resolve,reject)=>{
    const returned=p.connect((error,client,release)=>{
      if(error)return reject(error);
      try {
        calls++;assert.equal(typeof release,'function');
        assert.equal(client.release,release);release();resolve();
      } catch(error) {reject(error);}
    });
    assert.equal(returned,undefined);
  });
  assert.equal(calls,1);
  await p.end();
});

test('diagnostic never prints arbitrary errors and logger failure cannot spread',async()=>{
  const p=pool(),client=await p.connect();
  client.emit('error',Object.assign(new Error('secret SQL, player and password'),{code:'secret'}));
  assert.deepEqual(records.at(-1),{event:'csa_database_connection_fault',phase:'client',code:'DATABASE_CONNECTION_ERROR'});
  client.release(true);await p.end();
  class SeparatePool extends EventEmitter {
    connect() { const c=new EventEmitter();this.emit('connect',c);return c; }
  }
  installDatabaseFaultIsolation(SeparatePool,()=>{throw Error('diagnostic unavailable');});
  const separate=new SeparatePool(),c=separate.connect();
  assert.doesNotThrow(()=>c.emit('error',new Error('fixture')));
  assert.doesNotThrow(()=>separate.emit('error',new Error('fixture')));
});

test('unprotected regression exits; protected checked-out client survives in a child process',()=>{
  const program=`import {EventEmitter} from 'node:events';import pg from 'pg';
    import {installDatabaseFaultIsolation} from './database-fault-isolation.mjs';
    class C extends EventEmitter{constructor(){super();this._queryable=true;}connect(cb){cb(null);}end(cb){cb?.();}}
    if(process.env.FAULT_FIXTURE_PROTECTED==='yes')installDatabaseFaultIsolation(pg.Pool,()=>{});
    const p=new pg.Pool({Client:C,idleTimeoutMillis:0});const c=await p.connect();
    c._queryable=false;c.emit('error',Object.assign(Error('fixture disconnect'),{code:'57P01'}));
    c.release(true);await p.end();console.log('survived');`;
  const run=enabled=>spawnSync(process.execPath,['--input-type=module','-e',program],{
    cwd:new URL('.',import.meta.url),encoding:'utf8',timeout:10000,
    env:{...process.env,FAULT_FIXTURE_PROTECTED:enabled?'yes':'no'},
  });
  const before=run(false),after=run(true);
  assert.equal(before.status,1);assert.match(before.stderr,/Emitted 'error' event on C instance/);
  assert.equal(after.status,0,after.stderr);assert.match(after.stdout,/survived/);
});

test('actual PostgreSQL termination stays within its checked-out connection',{
  skip:process.env.CSA_LOCAL_FINANCE_FIXTURES!=='1',timeout:15000,
},async()=>{
  const connectionString=process.env.CSA_QA_DATABASE_URL||'postgres://postgres:csa-local-test-only@127.0.0.1:55432/csa_qa';
  assert.ok(['127.0.0.1','localhost','::1'].includes(new URL(connectionString).hostname),'disposable local database required');
  const p=new pg.Pool({connectionString,max:3});
  let failed,healthy;
  try {
    failed=await p.connect();healthy=await p.connect();
    await failed.query('BEGIN');
    const {rows:[{pid}]}=await failed.query('SELECT pg_backend_pid() AS pid');
    const ended=new Promise(resolve=>failed.once('end',resolve));
    await p.query('SELECT pg_terminate_backend($1)',[pid]);
    await ended;
    await assert.rejects(failed.query('SELECT 1'));
    assert.equal((await healthy.query('SELECT 1 AS ok')).rows[0].ok,1);
    failed.release(true);failed=null;
    healthy.release();healthy=null;
    assert.equal((await p.query('SELECT 2 AS ok')).rows[0].ok,2);
  } finally { failed?.release(true);healthy?.release();await p.end(); }
});
