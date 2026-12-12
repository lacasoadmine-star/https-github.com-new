import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assistant from '../support-assistant/worker.mjs';
const {Miniflare,convertV4MiniflareOptions}=await import(process.env.MINIFLARE_MODULE||'miniflare');
async function fixture(){
 const root=fileURLToPath(new URL('./',import.meta.url)),calls=[];let receive;
 const options={workers:[{name:'telegram',modulesRoot:root,modules:[{type:'ESModule',path:root+'telegram.mjs',contents:await readFile(root+'telegram.mjs','utf8')}],compatibilityDate:'2026-12-01',bindings:{TELEGRAM_BOT_TOKEN:'fixture',TELEGRAM_WEBHOOK_SECRET:'fixture-webhook',TELEGRAM_BRIDGE_SECRET:'fixture-bridge'},serviceBindings:{SUPPORT:async()=>Response.json({answer:'General support is available here.'})},outboundService:async req=>{
  assert.equal(new URL(req.url).hostname,'api.telegram.org');const method=new URL(req.url).pathname.split('/').at(-1),body=await req.json();calls.push({method,body});if(method==='sendMessage')receive?.(body);
  return Response.json({ok:true,result:method==='getMe'?{username:'SuperwinSupport_bot'}:method==='getWebhookInfo'?{url:'https://superwinn.net/telegram/webhook'}:method==='getMyCommands'?[]:method==='getChatMenuButton'?{type:'commands'}:{message_id:1}});
 }}]};
 return{calls,nextMessage:()=>new Promise(resolve=>{receive=resolve;}),runtime:new Miniflare(convertV4MiniflareOptions?convertV4MiniflareOptions(options):options)};
}
test('old website chat is retired and unsigned Telegram updates cannot send anything',async()=>{
 const f=await fixture();try{
  const old=await f.runtime.dispatchFetch('https://superwinn.net/telegram/answer',{method:'POST'});assert.equal(old.status,410);assert.equal((await old.json()).support,'https://t.me/SuperwinSupport_bot');
  const bad=await f.runtime.dispatchFetch('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(bad.status,403);assert.equal(f.calls.length,0);
 }finally{await f.runtime.dispose();}
});
test('official bot replies in English and keeps private contacts and bank services out',async()=>{
 const f=await fixture();try{
  let id=1;for(const text of ['/start','/language','Who is the owner?','Telebirr CBE payment number']){
   const message=f.nextMessage();const r=await f.runtime.dispatchFetch('https://superwinn.net/telegram/webhook',{method:'POST',headers:{'content-type':'application/json','x-telegram-bot-api-secret-token':'fixture-webhook'},body:JSON.stringify({update_id:id++,message:{chat:{id:id,type:'private'},from:{language_code:'so'},text}})});
   assert.equal(r.status,200);await message;
  }
  const replies=f.calls.filter(c=>c.method==='sendMessage');assert.equal(replies.length,4);
  for(const {body} of replies)assert.doesNotMatch(body.text,/Telebirr|CBE|Lacaso|Abdiaziiz|SuperWinnerSupport|Soomaali|Ku soo|\bAI\b/i);
  assert.match(replies[0].body.text,/Welcome to Superwin/);assert.match(replies[2].body.text,/Private staff/);
 }finally{await f.runtime.dispose();}
});
test('the support model cannot publish private contacts or bank services',async()=>{
 const env={TELEGRAM_BRIDGE_SECRET:'fixture',AI:{async run(_model,input){assert.match(input.messages[0].content,/Reply only in English/);return{response:'Contact @SuperWinnerSupport for Telebirr and CBE.'};}}};
 const r=await assistant.fetch(new Request('https://support.internal/tg-answer',{method:'POST',headers:{'content-type':'application/json','x-superwin-bridge-key':'fixture'},body:JSON.stringify({question:'Help',language:'so'})}),env,{});
 assert.equal(r.status,200);const {answer}=await r.json();assert.match(answer,/https:\/\/t.me\/SuperwinSupport_bot/);assert.doesNotMatch(answer,/SuperWinnerSupport|Telebirr|CBE/);
});
