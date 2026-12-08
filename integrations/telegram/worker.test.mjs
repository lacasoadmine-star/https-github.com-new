import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{commands} from './worker.mjs';
const env={TELEGRAM_BOT_TOKEN:'fixture-token',TELEGRAM_WEBHOOK_SECRET:'fixture-webhook',TELEGRAM_BRIDGE_SECRET:'fixture-bridge'};
const request=(question,ip='192.0.2.1',origin='https://superwinn.net')=>new Request('https://superwinn.net/telegram/answer',{method:'POST',headers:{origin,'cf-connecting-ip':ip,'content-type':'application/json'},body:JSON.stringify({question,language:'en'})});
test('scheduled menu setup is idempotent, uses only the official Player entrance and preserves the webhook',async()=>{
 const original=globalThis.fetch,calls=[],jobs=[];let menu={type:'commands'};
 globalThis.fetch=async(url,init)=>{const method=String(url).split('/').at(-1),body=JSON.parse(init.body);calls.push({method,body});let result;
  if(method==='getMe')result={username:'SuperwinSupport_bot'};
  else if(method==='getWebhookInfo')result={url:'https://superwinn.net/telegram/webhook'};
  else if(method==='getMyCommands')result=commands;
  else if(method==='getChatMenuButton')result=menu;
  else if(method==='setChatMenuButton'){menu=body.menu_button;result=true;}
  else throw Error('Unexpected Telegram mutation '+method);
  return Response.json({ok:true,result});
 };
 try{
  await worker.scheduled({},env,{waitUntil:job=>jobs.push(job)});await Promise.all(jobs);
  assert.deepEqual(menu,{type:'web_app',text:'Superwin',web_app:{url:'https://superwinn.net/'}});
  await worker.scheduled({},env,{waitUntil:job=>jobs.push(job)});await Promise.all(jobs);
  assert.equal(calls.filter(call=>call.method==='setChatMenuButton').length,1);
  const status=await (await worker.fetch(new Request('https://superwinn.net/telegram/health'),env,{})).json();
  assert.equal(status.appMenuReady,true);assert.equal(status.identityVerified,true);assert.equal(status.webhookReady,true);
 }finally{globalThis.fetch=original;}
});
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
test('Telegram withdrawal opens the explicit native withdrawal intent without a money API',async()=>{
 const previous=globalThis.fetch,calls=[],jobs=[];globalThis.fetch=async(url,init)=>{assert.ok(String(url).startsWith('https://api.telegram.org/botfixture-token/sendMessage'));calls.push(JSON.parse(init.body));return Response.json({ok:true,result:{message_id:1}});};
 try{const response=await worker.fetch(new Request('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':env.TELEGRAM_WEBHOOK_SECRET},body:JSON.stringify({update_id:910001,message:{message_id:1,chat:{id:900001,type:'private'},from:{language_code:'en'},text:'/withdraw'}})}),env,{waitUntil:job=>jobs.push(job)});assert.equal(response.status,200);await Promise.all(jobs);assert.equal(calls.length,1);assert.equal(calls[0].reply_markup.inline_keyboard[0][0].url,'https://superwinn.net/?view=deposit&payment=withdraw');assert.match(calls[0].text,/cannot authorize or complete payouts/);}finally{globalThis.fetch=previous;}
});
