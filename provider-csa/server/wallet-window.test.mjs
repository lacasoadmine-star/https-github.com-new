import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createWalletHttpServer} from './node-http.mjs';
import {createWalletExpressServer} from './express-server.mjs';
import {WALLET_WAIT_MS} from './wallet-window.mjs';
import {verifySignature} from './contract.mjs';
import {withBalanceSnapshots} from './balance-snapshot.mjs';
import {createCallbackQueue} from './callback-queue.mjs';

test('both server entry points allow one hour for a completed wallet request',()=>{
 assert.equal(WALLET_WAIT_MS,3600000);
 for(const server of [createWalletHttpServer({}),createWalletExpressServer({fetch:async()=>Response.json({})},{})]){
  assert.equal(server.timeout,3600000);
  assert(server.requestTimeout<=10000&&server.headersTimeout<=10000);
 }
});

test('minute 60 in a verified queue preserves exact bytes and keys, while old public signatures stay invalid',async()=>{
 const start=Date.now(),secret='isolated-test',keyId='fixture',env={CSA_SECRET:secret,CSA_KEY_ID:keyId,DATABASE_URL:'isolated'};
 const pool={connect(){throw Error('no database access')}};
 for(const kind of ['debit','credit','rollback','balance']){
  let clock=start, seen=0;
  const now=()=>clock;
  const queue=createCallbackQueue({concurrency:1});
  let release;
  const held=queue.run('other',()=>new Promise(resolve=>release=resolve));
  const raw=Buffer.from(' '+JSON.stringify({type:kind==='rollback'?'debit':kind,player_id:'player',currency:'ETB',
   amount:1405,transaction_id:kind,game_id:'game',round_id:'1',rollback:kind==='rollback'})+'\n');
  const ts=String(Math.floor(start/1000));
  const request=new Request('https://test.invalid/api/csa/wallet',{method:'POST',body:raw,headers:{
   'content-type':'application/json','idempotency-key':kind,'x-csa-key-id':keyId,'x-csa-timestamp':ts,
   'x-csa-signature':createHmac('sha256',secret).update(ts+'.').update(raw).digest('hex')}});
  const app=withBalanceSnapshots({async fetch(r){
   seen++;
   const bytes=Buffer.from(await r.arrayBuffer());
   assert.deepEqual(bytes,raw);
   assert.equal(r.headers.get('idempotency-key'),kind);
   assert(verifySignature(r.headers,bytes,{secret,keyId,now}));
   return Response.json({status:'OK',balance:1});
  }},{env,now,pool,queue,movementQueue:queue,movementPool:pool});
  const result=app.fetch(request);
  await new Promise(setImmediate);
  assert.equal(queue.stats().pending,1);
  clock+=WALLET_WAIT_MS-1000;
  assert.equal(verifySignature(request.headers,raw,{keyId,secret,now}),false);
  release();await held;
  assert.equal((await (await result).json()).status,'OK');
  assert.equal(seen,1);
 }
});
