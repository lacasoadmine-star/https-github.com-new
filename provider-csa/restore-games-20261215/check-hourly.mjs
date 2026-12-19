// node check-hourly.mjs <built assistant> <built bot>. Network is disabled.
import assert from 'node:assert/strict';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const load=(base,name)=>import(pathToFileURL(path.resolve(base,'enhancements-20261214',name+'.mjs')).href);
const {promotionImages}=await load(process.argv[2],'promotion-image');
const {telegramPromotions}=await load(process.argv[3],'telegram-promotions');
const date=Date.now,network=globalThis.fetch;
globalThis.fetch=()=>{throw Error('network prohibited')};
try{
 let now=Date.parse('2026-12-18T18:00:00Z');
 Date.now=()=>now;
 const store=new Map(),sent=[],fallback=[],unexpected=[];
 const kv={async get(key){return store.get(key)?.value},async getWithMetadata(key){return store.get(key)||{}},async put(key,value,opt){store.set(key,{value,metadata:opt?.metadata})},async list(){return {keys:[],list_complete:true}}};
 const env={SW_PROMOTION_CONTROL_KEY:'test',TELEGRAM_BOT_TOKEN:'test',TELEGRAM_BRIDGE_SECRET:'test',PROMO_ASSETS:kv};
 const server=promotionImages({});
 env.SUPPORT={async fetch(url,init){return server.fetch(new Request(url,init),env,{})}};
 const jpeg=new Uint8Array(10000);jpeg.set([255,216,255,192,0,16,8,7,128,5,0,3,1,1]);
 env.STUDIO_REPORTS={async hourlyHighlight(){return fallback.length?null:{minor:5000,time:now-5000,title:'Multihot5'}}};
 let draws=0;
 env.PROMO_IMAGES={input(){return {transform(){return this},draw(){draws++;return this},async output(){return {response:()=>new Response(jpeg)}}}}};
 const fetcher=async(url,options)=>{
  if(url.endsWith('/internal/promotions')){
   const {operation}=JSON.parse(options.body);
   if(!['claim','settings'].includes(operation))unexpected.push(operation);
   return Response.json({allowed:true,channel:'@channel',group:'@group',deliveries:[]});
  }
  const reply=result=>Response.json({ok:true,result});
  if(url.endsWith('/getMe'))return reply({username:'SuperwinSupport_bot',id:8});
  if(url.endsWith('/getChat'))return reply(JSON.parse(options.body).chat_id==='@channel'?{id:-12,type:'channel',linked_chat_id:-13}:{id:-13,type:'supergroup',linked_chat_id:-12});
  if(url.endsWith('/getChatMember'))return reply({status:'administrator',can_post_messages:true});
  if(url.endsWith('/sendPhoto')){
   const f=options.body;
   assert.equal(f.get('chat_id'),'-12');
   assert.equal(f.get('photo').type,'image/jpeg');
   assert.equal(f.has('clip')||f.has('media'),false);
   const txt=f.get('caption'),links=JSON.parse(f.get('caption_entities'));
   const link=links.find(item=>item.url==='https://superwinn.net/');
   const winner=links.find(item=>item.url==='https://superwinn.net/?view=winners');
   if(process.argv.includes('--live-winners')){
    assert.ok(winner);
    assert.equal(txt.slice(winner.offset,winner.offset+winner.length),txt.split('  ·  ')[1].split('\n')[0]);
   }
   assert.equal(txt.slice(link.offset,link.offset+link.length),'Superwin');
   assert.equal(link.url,'https://superwinn.net/');
   assert.doesNotMatch(txt,/\b(?:ai|automatic|automatically)\b/i);
   sent.push(txt);
   return reply({message_id:sent.length,chat:{id:-12},photo:[{file_id:'aabbccdd0012'}]});
  }
  unexpected.push('unexpected route');
  throw Error('unrecognized fixture');
 };
 const bot=telegramPromotions({},{fetcher});
 const tick=async()=>{
  const jobs=[];
  await bot.scheduled({scheduledTime:now},env,{waitUntil(job){jobs.push(job)}});
  await Promise.all(jobs);
 };
 const prefix='support/promotions/superwin-social-v1/';
 for(let i=0;i<24*12;i++){
  const minute=new Date(now).getUTCMinutes(),hour=Math.floor(now/3600000);
  if(minute===5){
   const id=Math.floor((now+25*60000)/1500000);
   await kv.put(prefix+'print25-'+id,jpeg,{metadata:{art:'original',state:'portrait'}});
  }
  if(i>265)fallback.push(true);
  await Promise.all([tick(),tick()]);
  if(minute===30){
   assert.equal(sent.length,Math.floor(i/12)+1);
   const album=JSON.parse(await kv.get(prefix+'album-'+hour));
   assert.equal(album.video,undefined);
   assert.equal(album.photo,'aabbccdd0012');
   assert.equal(await kv.get(prefix+'ack-'+hour+'-channel'),'confirmed');
   assert.equal(await kv.get(prefix+'sent-'+hour+'-group'),undefined);
   if(fallback.length)assert.doesNotMatch(sent.at(-1),/ETB/);
   else assert.match(sent.at(-1),/50 ETB/);
  }
  now+=300000;
 }
 assert.deepEqual(unexpected,[]);
 assert.equal(sent.length,24);assert.equal(draws,22);
 console.log('PASS 24 slots, duplicate triggers, single linked delivery, acknowledgments, amount and no-data fallback');
}finally{Date.now=date;globalThis.fetch=network}
