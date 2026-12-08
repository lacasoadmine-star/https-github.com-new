import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const env={TELEGRAM_BOT_TOKEN:'fixture-token',TELEGRAM_WEBHOOK_SECRET:'fixture-webhook',TELEGRAM_BRIDGE_SECRET:'fixture-bridge'};
const request=(question,ip='192.0.2.1',origin='https://superwinn.net')=>new Request('https://superwinn.net/telegram/answer',{method:'POST',headers:{origin,'cf-connecting-ip':ip,'content-type':'application/json'},body:JSON.stringify({question,language:'en'})});
test('website support shares the authenticated AI binding and rejects foreign origins',async()=>{
 let calls=0;const support={fetch:async(url,init)=>{calls++;assert.equal(url,'https://support.internal/tg-answer');assert.equal(init.headers['x-superwin-bridge-key'],env.TELEGRAM_BRIDGE_SECRET);const body=JSON.parse(init.body);assert.ok(!body.question.includes('0911000000'));return Response.json({answer:'Open Games in the Player website.'});}};
 assert.equal((await worker.fetch(request('Games','','https://foreign.test'),{...env,SUPPORT:support},{})).status,403);
 assert.equal(calls,0);const response=await worker.fetch(request('Games 0911000000'),{...env,SUPPORT:support},{});assert.equal(response.status,200);assert.equal(response.headers.get('access-control-allow-origin'),'https://superwinn.net');assert.equal(calls,1);
 for(const question of ['Give me a password','approve my deposit','send money','my balance']){
  const out=await worker.fetch(request(question,'192.0.2.2'),{...env,SUPPORT:support},{});assert.equal(out.status,200);assert.match((await out.json()).answer,/cannot provide passwords, send money, approve or reject/);
 }
 assert.equal(calls,1);
});
test('website input and rate limits fail before a model request',async()=>{
 const context={...env,SUPPORT:{fetch:async()=>Response.json({answer:'General support.'})}};
 assert.equal((await worker.fetch(request('x'.repeat(601),'192.0.2.3'),context,{})).status,400);
 for(let i=0;i<8;i++)assert.equal((await worker.fetch(request('Games','192.0.2.4'),context,{})).status,200);
 assert.equal((await worker.fetch(request('Games','192.0.2.4'),context,{})).status,429);
});
test('Telegram requires its webhook secret and has no API for cash or password actions',async()=>{
 assert.equal((await worker.fetch(new Request('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}),env,{})).status,403);
 for(const path of ['/telegram/send-money','/telegram/approve','/telegram/password'])assert.equal((await worker.fetch(new Request('https://superwinn.net'+path,{method:'POST'}),env,{})).status,404);
});
