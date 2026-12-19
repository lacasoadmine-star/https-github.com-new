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
