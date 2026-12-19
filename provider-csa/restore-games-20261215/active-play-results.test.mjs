import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const root=process.env.SUPERWIN_PROVIDER_FIXTURE;
if(root){
 const moduleFile=name=>import(pathToFileURL(join(root,name)));
 test('resume lasts beyond an hour with the same login; a shorter server lease stays authoritative',async()=>{
  const {sealPlayReceipt,readPlayReceipt}=await moduleFile('play-receipt.mjs');
  const env={CSA_SECRET:'isolated-receipt-fixture-only'},now=Date.now();
  const request=(receipt='',login='a')=>new Request('https://fixture.invalid/games/csa_demo',{headers:{cookie:'sw_session='+login.repeat(64)+'; '+receipt.split(';')[0]}});
  const game={game_id:'demo',play_id:'12345678-1234-4321-8765-123456789012',launch_url:'https://api.casinosoftwareaggregator.com/play/fixture',game_name:'Fixture'};
  const token=await sealPlayReceipt(request(),env,game,{now});
  assert.doesNotMatch(token,/Max-Age|fixture/i);
  assert.deepEqual(await readPlayReceipt(request(token),env,'demo',{now:now+7200000}),game);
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
