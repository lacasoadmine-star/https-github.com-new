import test from 'node:test';
import assert from 'node:assert/strict';
import {telegramPromotions} from './telegram-promotions.mjs';
import {promotionImages} from './promotion-image.mjs';

function fixture({uncertain=false,imageFailure=false}={}){
 const operations=[],messages=[],original=[],pending=[];
 const env={SW_PROMOTION_CONTROL_KEY:'fixture-control',TELEGRAM_BOT_TOKEN:'fixture-token',TELEGRAM_WEBHOOK_SECRET:'fixture-hook',TELEGRAM_BRIDGE_SECRET:'fixture-bridge',SUPPORT:{async fetch(){return imageFailure?new Response(null,{status:503}):Response.json({day:'2026-12-14',photo:'https://superwinn.net/telegram/promotion/2026-12-14.jpg',caption:'Superwin games'});}}};
 const ctx={waitUntil(p){pending.push(p);}};
 const previous={async fetch(r){original.push(r);return new Response('original');},async scheduled(){original.push('scheduled');}};
 const fetcher=async(url,options)=>{
  assert.equal(options.redirect,'manual');const body=JSON.parse(options.body);
  if(url.endsWith('/internal/promotions')){assert.equal(options.headers.authorization,'Bearer fixture-control');operations.push(body);return Response.json(body.operation==='claim'?{allowed:true,day:'2026-12-14',deliveries:[{chat_id:'12345',day:'2026-12-14'}]}:body.operation==='settings'?{allowed:true}:{ok:true});}
  if(url.endsWith('/getMe'))return Response.json({ok:true,result:{id:1,username:'SuperwinSupport_bot'}});
  if(url.endsWith('/sendPhoto')){messages.push(body);if(uncertain)throw Error('fixture network disconnect');return Response.json({ok:true,result:{message_id:88}});}
  if(url.endsWith('/sendMessage')){messages.push(body);return Response.json({ok:true,result:{message_id:89}});}
  throw Error('Unexpected request');
 };
 return{app:telegramPromotions(previous,{fetcher}),env,ctx,operations,messages,original,async flush(){while(pending.length)await Promise.all(pending.splice(0));}};
}

test('existing bot requests and support commands retain the original handler',async()=>{
 const f=fixture(),request=new Request('https://superwinn.net/telegram/webhook',{method:'POST',body:'{}'});
 assert.equal(await(await f.app.fetch(request,f.env,f.ctx)).text(),'original');assert.equal(f.original[0],request);assert.equal(f.operations.length,0);
 const support=new Request('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'x-telegram-bot-api-secret-token':'fixture-hook'},body:JSON.stringify({message:{chat:{id:12345,type:'private'},from:{is_bot:false},text:'/help'}})});
 await f.app.fetch(support,f.env,f.ctx);await f.flush();assert.equal(f.original.at(-1),support);assert.equal(f.messages.length,0);assert.equal(f.operations[0].operation,'contact');
});

test('promotion opt-out stops only images and remains recognized on the existing bot',async()=>{
 const f=fixture();await f.app.fetch(new Request('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'x-telegram-bot-api-secret-token':'fixture-hook'},body:JSON.stringify({message:{chat:{id:12345,type:'private'},from:{is_bot:false},text:'/unsubscribe'}})}),f.env,f.ctx);await f.flush();
 assert(f.operations.some(x=>x.operation==='contact'&&x.enabled===false));assert.equal(f.messages.length,1);assert.match(f.messages[0].text,/Support remains available/);assert(!f.messages.some(x=>x.photo));
});

test('daily image dispatch has durable sent, failed and unknown outcomes',async()=>{
 for(const options of [{},{uncertain:true},{imageFailure:true}]){
  const f=fixture(options);await f.app.scheduled({cron:'* 15-20 * * *'},f.env,f.ctx);await f.flush();
  const receipt=f.operations.find(x=>x.operation==='finish');assert.equal(receipt.status,options.uncertain?'UNKNOWN':options.imageFailure?'FAILED':'SENT');assert.equal(f.messages.length,options.imageFailure?0:1);assert.equal(f.original.length,0);
 }
 const f=fixture();await f.app.scheduled({cron:'*/10 * * * *'},f.env,f.ctx);await f.flush();assert(f.original.includes('scheduled'));
});

test('daily artwork is cached and remains isolated from accounts and wallet permissions',async()=>{
 const cache=new Map();let generated=0;const env={TELEGRAM_BRIDGE_SECRET:'fixture-bridge',AI:{async run(){generated++;return{image:Buffer.from([255,216,255,217]).toString('base64')};}},PROMO_ASSETS:{async get(k){return cache.get(k)||null;},async put(k,v){cache.set(k,v);}}},app=promotionImages({fetch:async()=>new Response('original')}),req=()=>new Request('https://support.internal/tg-promotion',{method:'POST',headers:{'x-superwin-bridge-key':'fixture-bridge'}});
 assert.equal((await app.fetch(new Request('https://support.internal/tg-promotion',{method:'POST'}),env,{})).status,401);
 const first=await(await app.fetch(req(),env,{})).json(),second=await(await app.fetch(req(),env,{})).json();assert.equal(generated,1);assert.equal(first.photo,second.photo);assert(!JSON.stringify(first).includes('fixture-bridge'));
});
