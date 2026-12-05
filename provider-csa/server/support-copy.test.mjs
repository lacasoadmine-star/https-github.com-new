import test from 'node:test';
import assert from 'node:assert/strict';
import {supportBotResponse,SUPPORT_COMMANDS} from './support-bot.mjs';

test('customer commands and pending guidance never describe administrator decisions',async()=>{
 let language='en';
 const db={async query(sql,args){
  if(sql.startsWith('SELECT language')) return {rows:[{language}]};
  if(sql.startsWith('SELECT telebirr_account')) return {rows:[{telebirr_account:'fixture-account',cbebirr_account:'fixture-cbe',account_name:'Fixture'}]};
  if(sql.startsWith('UPDATE sw_support.chats SET language')) language=args[0];
  return {rows:[],rowCount:0};
 }};
 const update=text=>({message:{chat:{id:123,type:'private'},from:{id:123},text}});
 for(const lang of ['en','so']){
  language=lang;
  for(const command of SUPPORT_COMMANDS.map(([name])=>'/'+name).concat('/accept','/reject','/unknown')){
   const reply=await supportBotResponse(db,update(command));
   assert.doesNotMatch(reply.text,/administrator|acceptance|rejection|queued|maamulka|aqbalaya|diidaya/i,command);
  }
 }
 language='en';
 assert.match((await supportBotResponse(db,update('/deposit'))).text,/verification is complete/);
 assert.equal(language,'en');
});
