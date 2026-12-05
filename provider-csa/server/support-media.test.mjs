import test from 'node:test';import assert from 'node:assert/strict';
import {supportBotResponse,SUPPORT_COMMANDS} from './support-bot.mjs';
import {swSupportJobPayload} from './support-jobs.mjs';
import worker from '../support-assistant/worker.mjs';
import {createHmac} from 'node:crypto';
const db={async query(sql){if(sql.startsWith('SELECT language'))return{rows:[{language:'en'}]};if(sql.includes('RETURNING n'))return{rows:[{n:1}]};return{rows:[],rowCount:0};}};
test('a screenshot enters the private support pipeline without echoing file identifiers to the customer',async()=>{
 const r=await supportBotResponse(db,{message:{chat:{id:123,type:'private'},from:{id:123},photo:[{file_id:'telegram_fixture_photo_small',file_size:300},{file_id:'telegram_fixture_photo_large',file_size:512001}],caption:'The game does not open'}});
 assert.equal(r._support.photo.fileId,'telegram_fixture_photo_small');assert.equal(r._support.question,'The game does not open');assert(!r.text.includes('telegram_fixture'));assert(SUPPORT_COMMANDS.length>=20);
});
test('only bounded Telegram image bytes reach the model consumer; tokens and file IDs remain private',async()=>{
 const secret='fixture-token',calls=[];
 const result=await swSupportJobPayload({id:'fixture',language:'en',question:'[nextwin-photo-v1]'+JSON.stringify({fileId:'telegram_fixture_photo',size:4,caption:'Help 0911000000'})},db,{}, {configuration:async()=>({token:secret,username:'NEXTwinbet_both_24_7_bot'}),decrypt:v=>v,fetcher:async(url)=>{calls.push(url);return url.endsWith('/getFile')?Response.json({ok:true,result:{file_path:'photos/file_1.jpg'}}):new Response(new Uint8Array([255,216,255,217]));}});
 assert.equal(result.image.mimeType,'image/jpeg');assert.equal(result.image.data,'/9j/2Q==');assert(!JSON.stringify(result).includes(secret));assert(!JSON.stringify(result).includes('telegram_fixture'));assert(!result.question.includes('0911000000'));assert.equal(calls.length,2);
});
test('unsafe Telegram file paths never create a second download request',async()=>{
 let calls=0;const r=await swSupportJobPayload({id:'fixture',language:'en',question:'[nextwin-photo-v1]'+JSON.stringify({fileId:'telegram_fixture_photo',size:4})},db,{}, {configuration:async()=>({token:'fixture',username:'NEXTwinbet_both_24_7_bot'}),decrypt:v=>v,fetcher:async()=>{calls++;return Response.json({ok:true,result:{file_path:'../../private'}});}});assert.equal(calls,1);assert(!r.image);assert.match(r.question,/could not be opened/);
});
test('the signed screenshot endpoint invokes vision with an image and only returns the answer',async()=>{
 const secret='fixture-only-support-secret',body=JSON.stringify({question:'What does this show?',language:'en',image:{mimeType:'image/jpeg',data:'/9j/2Q=='}}),ts=String(Math.floor(Date.now()/1000));
 const req=new Request('https://support.test/answer',{method:'POST',headers:{'x-nextwin-time':ts,'x-nextwin-signature':createHmac('sha256',secret).update(ts+'\n/answer\n'+body).digest('hex')},body});
 const r=await worker.fetch(req,{SUPPORT_SECRET:secret,AI:{run:async(model,input)=>{assert.equal(model,'@cf/qwen/qwen3.8-27b');assert.equal(input.messages[1].content[1].type,'image_url');assert.equal(input.store,false);return{choices:[{message:{content:'The game is loading.'}}]};}}});assert.equal(r.status,200);assert.deepEqual(await r.json(),{answer:'The game is loading.'});
});
