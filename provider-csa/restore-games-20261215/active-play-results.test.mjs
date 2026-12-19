import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=process.env.SUPERWIN_PROVIDER_FIXTURE;
if(root){
 const moduleFile=name=>import(pathToFileURL(join(root,name)));
 test('a verified heartbeat slides the 60-minute receipt within the same login and grant',async()=>{
  const {sealPlayReceipt,readPlayReceipt}=await moduleFile('play-receipt.mjs');
  const env={CSA_SECRET:'isolated-receipt-fixture-only'},now=Date.now();
  const request=(receipt='',login='a')=>new Request('https://fixture.invalid/games/csa_demo',{headers:{cookie:'sw_session='+login.repeat(64)+'; '+receipt.split(';')[0]}});
  const game={game_id:'demo',play_id:'12345678-1234-4321-8765-123456789012',launch_url:'https://api.casinosoftwareaggregator.com/play/fixture',game_name:'Fixture'};
  const token=await sealPlayReceipt(request(),env,game,{now});
  assert.match(token,/Max-Age=3600/);
  assert.deepEqual(await readPlayReceipt(request(token),env,'demo',{now:now+3599999}),game);
  assert.equal(await readPlayReceipt(request(token),env,'demo',{now:now+3600000}),null);
  const next=await sealPlayReceipt(request(token),env,game,{now:now+3540000,expires:now+8000000});
  assert.deepEqual(await readPlayReceipt(request(next),env,'demo',{now:now+3600001}),game);
  assert.equal(await readPlayReceipt(request(next),env,'demo',{now:now+7140000}),null);
  assert.equal(await readPlayReceipt(request(token,'b'),env,'demo',{now}),null);
  assert.equal(await readPlayReceipt(request(token),env,'other',{now}),null);
  const renewed=await sealPlayReceipt(request(),env,game,{now,expires:now+9000});
  assert.equal(await readPlayReceipt(request(renewed),env,'demo',{now:now+9000}),null);
 });
 test('public results reject stale days, future timestamps and unmasked identities',async()=>{
  const {readCachedWinnerFeed}=await moduleFile('wallet-backend.mjs');
  const at=Date.parse('2026-12-19T21:00:10Z');
  const row={player:'12****678',game_id:'A',amount_minor:1234,played_at:new Date(at-5000).toISOString()};
  const read=(item,updated=at)=>readCachedWinnerFeed({},'day',{order:'biggest',now:()=>at,read:async()=>Response.json({currency:'ETB',period:'day',updated_at:new Date(updated).toISOString(),winners:[item]})});
  assert.deepEqual((await read(row)).winners,[row]);
  await assert.rejects(read({...row,player:'12345678'}));
  await assert.rejects(read({...row,played_at:new Date(at-15000).toISOString()}));
  await assert.rejects(read(row,at+10000));
 });
}

if(root) test('signed transaction identity always agrees with the forwarded idempotency key',async()=>{
 const {walletDelivery}=await import(pathToFileURL(join(root,'wallet-delivery.mjs')));
 const {createHmac}=await import('node:crypto');
 const env={CSA_KEY_ID:'fixture',CSA_SECRET:'local-test-only'};
 const raw=JSON.stringify({type:'credit',currency:'ETB',player_id:'fixture',transaction_id:'win-A',game_id:'game-A',round_id:'round',amount:100});
 const ts=String(Math.floor(Date.now()/1000)),sig=createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex');
 const request=key=>new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':sig,...key?{'idempotency-key':key}:{}},body:raw});
 let calls=0;
 const send=async(env,path,req)=>{
  calls++;assert.equal(req.headers.get('idempotency-key'),'win-A');assert.equal(await req.text(),raw);
  return Response.json({status:'OK',balance:100});
 };
 assert.equal((await walletDelivery(env,request('other'),send)).status,'ERROR');
 assert.equal(calls,0);
 assert.equal((await walletDelivery(env,request(),send)).status,'OK');
 assert.equal(calls,1);
});

import {winnerReads} from './active-play-results.mjs';
test('winner tabs share each read, recover once from 502, never retry a private route or a refusal',async()=>{
 const seen=[];
 const reader=winnerReads(async(path,init)=>{
  assert.equal(init.credentials,'omit');assert.equal(init.method,undefined);seen.push(path);
  if(path.includes('month'))return new Response(null,{status:403});
  return seen.length===1?new Response(null,{status:502}):Response.json({period:'day'});
 });
 const a=reader.get('day','recent'),b=reader.get('day','recent');
 assert.equal(a,b);
 await assert.rejects(reader.get('month','biggest'));
 assert.deepEqual(await a,{period:'day'});assert.equal(seen.length,3);
 assert.throws(()=>reader.get('wallet','recent'));
 assert.equal(seen.filter(s=>s==='/api/csa/winners?period=day&order=recent').length,2);
 reader.close();
});
test('winner recovery shares one deadline and stops on disposal',async()=>{
 let requests=0;
 const blocked=async(path,{signal})=>new Promise((_,reject)=>{requests++;signal.addEventListener('abort',()=>reject(Error('closed')));});
 const reader=winnerReads(blocked,30);
 await assert.rejects(reader.get('month','recent'),/closed/);
 const pending=reader.get('day','recent');reader.close();
 await assert.rejects(pending,/closed/);
 assert.equal(requests,2);
});

if(root)test('lost acknowledgment and concurrent positive retries keep exact signed bytes, one receipt and the real response',async()=>{
 const {walletDelivery}=await import(pathToFileURL(join(root,'wallet-delivery.mjs')));
 const {createHmac}=await import('node:crypto');
 const env={CSA_KEY_ID:'fixture',CSA_SECRET:'local-test-only'};
 for(const mode of ['lost-before','lost-after','gateway','explicit','unavailable','debit']){
  const raw=JSON.stringify({type:mode==='debit'?'debit':'credit',currency:'ETB',player_id:'local-player',transaction_id:'one-win-'+mode,game_id:'A',round_id:'R',amount:535});
  const ts=String(Math.floor(Date.now()/1000)),sig=createHmac('sha256',env.CSA_SECRET).update(ts+'.'+raw).digest('hex');
  const request=()=>new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{'content-type':'application/json','x-csa-key-id':env.CSA_KEY_ID,'x-csa-timestamp':ts,'x-csa-signature':sig},body:raw});
  const seen=[],receipts=new Set();let effects=0;
  const send=async(env,path,r)=>{
   const id=r.headers.get('idempotency-key');
   seen.push([path,id,await r.text(),r.headers.get('x-csa-signature')]);
   await new Promise(resolve=>setTimeout(resolve,20));
   if(mode==='explicit')return Response.json({status:'ERROR'});
   if(mode==='gateway'&&seen.length===1)return new Response(null,{status:502});
   if(mode==='unavailable'||mode==='debit'||mode==='lost-before'&&seen.length===1)throw Error('socket');
   if(!receipts.has(id)){receipts.add(id);effects++;}
   if(mode==='lost-after'&&seen.length===1)throw Error('lost response');
   return Response.json({status:'OK',balance:1535});
  };
  const replies=await Promise.all(Array.from({length:6},()=>walletDelivery(env,request(),send)));
  assert.equal(seen.length,['explicit','debit'].includes(mode)?1:2,mode);
  for(const v of seen)assert.deepEqual(v,['/api/csa/wallet','one-win-'+mode,raw,sig]);
  const accepted=['lost-before','lost-after','gateway'].includes(mode);
  assert.equal(effects,accepted?1:0);
  for(const reply of replies)assert.deepEqual(reply,accepted?{status:'OK',balance:1535}:{status:'ERROR'});
 }
});

if(root)test('a live-origin credit requires a receipt proof over the exact signed body and committed balance',async()=>{
 const {walletDelivery}=await import(pathToFileURL(join(root,'wallet-delivery.mjs')));
 const {createHmac}=await import('node:crypto');
 const env={CSA_KEY_ID:'one',CSA_SECRET:'unit-local',CSA_WALLET_ORIGIN:'https://fixture.invalid'};
 const raw=JSON.stringify({type:'credit',amount:25,transaction_id:'nonce',currency:'ETB',game_id:'A',round_id:'1',player_id:'u'});
 const ts=String(Math.floor(Date.now()/1000)),mac=s=>createHmac('sha256',env.CSA_SECRET).update(s).digest('hex');
 const send=(body,proof='')=>walletDelivery(env,new Request('https://fixture.invalid/api/csa/wallet',{method:'POST',headers:{
  'content-type':'application/json','x-csa-timestamp':ts,'x-csa-key-id':'one','x-csa-signature':mac(ts+'.'+raw)},body:raw}),
  async()=>Response.json(body,{headers:{'x-sw-credit-proof':proof}}));
 const proof=mac('sw-verified-credit-v1\n100\n'+raw);
 assert.deepEqual(await send({status:'OK',balance:100}),{status:'UNVERIFIED'});
 assert.deepEqual(await send({status:'OK',balance:101},proof),{status:'UNVERIFIED'});
 assert.deepEqual(await send({status:'PENDING',balance:100}),{status:'PENDING'});
 assert.deepEqual(await send({status:'OK',balance:100},proof),{status:'OK',balance:100});
});
