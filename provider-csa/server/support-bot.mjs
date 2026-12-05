import {swCleanSupportText,swAnswerQueue,swDeliverSupportAnswer} from './support-jobs.mjs';
// Runs inside the original canonical API. Private chat identity comes only from
// its existing, expiring, website-generated Telegram linking token.
export const SUPPORT_ORIGIN='https://nextwin.superwinn.net';
export const SUPPORT_URL=SUPPORT_ORIGIN+'/?signed_out=1';
export const SUPPORT_CHAT_URL='https://t.me/Nextwinsupportofficail';
export const SUPPORT_COMMANDS=[['start','Open menu'],['play','Browse games'],['casino','Open casino'],['deposit','Telebirr and CBE Birr'],['withdraw','Withdrawal and cash code'],['balance','Your linked wallet'],['transactions','Your transactions'],['bets','Your recent bets'],['profile','Your linked account'],['language','Choose language'],['promotions','Published promotions'],['subscribe','Subscribe to promotions'],['unsubscribe','Stop promotions'],['support','Contact support on Telegram'],['help','Get support']];
export function supportIntent(text){
 const s=String(text||'').trim().toLowerCase();const command=s.match(/^\/(\w+)(?:@\w+)?(?:\s|$)/)?.[1];if(command)return command==='casino'?'play':command;
 if(/somali|af soomaali|af somali/.test(s))return 'somali';if(/english/.test(s))return 'english';
 if(/are you (?:an? )?(?:ai|bot|human)|artificial intelligence/.test(s))return 'identity';
 if(/support chat|human support|contact support/.test(s))return 'support';
 if(/deposit|telebirr|cbe|payment|receipt|sms/.test(s))return 'deposit';if(/withdraw|cash.?out|cash code/.test(s))return 'withdraw';if(/balance|wallet/.test(s))return 'balance';if(/transaction|history/.test(s))return 'transactions';if(/profile|account/.test(s))return 'profile';if(/promotion|bonus/.test(s))return 'promotions';if(/bet/.test(s))return 'bets';if(/casino|games|play/.test(s))return 'play';return 'assistant';
}
export function supportKeyboard(language='en'){
 const so=language==='so';return{inline_keyboard:[[{text:so?'Ciyaaraha':'🎮 Games',web_app:{url:SUPPORT_URL}},{text:'Casino',web_app:{url:SUPPORT_URL}}],[{text:'💳 Deposit',callback_data:'deposit'}],[{text:'🏧 Withdraw',callback_data:'withdraw'},{text:so?'Hadhaaga':'💰 Balance',callback_data:'balance'}],[{text:so?'Dhaqdhaqaaqa':'📋 Transactions',callback_data:'transactions'},{text:so?'Ciyaarihii':'🎟 My bets',callback_data:'bets'}],[{text:so?'Akoonkayga':'👤 My profile',callback_data:'profile'},{text:so?'Xayaysiisyada':'🎁 Promotions',callback_data:'promotions'}],[{text:'🌐 Language',callback_data:'language'},{text:so?'Caawin':'❓ Help',callback_data:'help'}],[{text:so?'La hadal taageerada':'Support chat',url:SUPPORT_CHAT_URL}],[{text:'Nextwin.bet · Play',url:SUPPORT_URL}]]};
}
export async function supportBotResponse(db,update,{link,answer,now=Date.now}={}){
 const message=update?.message,callback=update?.callback_query,chat=message?.chat||callback?.message?.chat,from=message?.from||callback?.from;
 if(chat?.type!=='private'||!Number.isSafeInteger(chat.id)||from?.id!==chat.id)return {ok:true};
 const input=String(callback?.data||message?.text||'').slice(0,4000),start=input.match(/^\/start(?:@\w+)?\s+([a-f0-9]{64})$/);
 if(start){const ok=await link(start[1],chat.id);return{method:'sendMessage',chat_id:chat.id,text:ok?'Your website account is connected.':'This link has expired or was used. Open your website account and create a new Telegram link.',reply_markup:supportKeyboard()};}
 await db.query('INSERT INTO sw_support.chats(chat_id) VALUES($1) ON CONFLICT DO NOTHING',[String(chat.id)]);
 let state=(await db.query('SELECT language FROM sw_support.chats WHERE chat_id=$1',[String(chat.id)])).rows[0];let intent=supportIntent(input);
 if(['somali','english'].includes(intent)){const language=intent==='somali'?'so':'en';await db.query('UPDATE sw_support.chats SET language=$1 WHERE chat_id=$2',[language,String(chat.id)]);state={language};intent='start';}
 if(intent==='assistant'){const budget=(await db.query("INSERT INTO limits(key,n,expires) VALUES($1,1,$2) ON CONFLICT(key) DO UPDATE SET n=limits.n+1 RETURNING n",['support:'+chat.id+':'+Math.floor(now()/60000),now()+120000])).rows[0];if(Number(budget.n)>10)intent='help';}
 const language=state?.language||'en',so=language==='so';
 const u=(await db.query("SELECT u.id,u.public_id::text,u.username,u.status,w.balance::text FROM telegram_links l JOIN users u ON u.id=l.user_id JOIN wallets w ON w.id=u.id WHERE l.chat_id=$1 AND u.role='player' AND u.status='active'",[String(chat.id)])).rows[0];
 const money=v=>{const n=BigInt(v||0);return(n/100n).toLocaleString('en-US')+'.'+String(n%100n).padStart(2,'0')+' ETB';};
 let text=so?'Nextwin.bet Support\nDooro adeegga aad rabto.':'Nextwin.bet Support\nChoose an option below.',keyboard=supportKeyboard(language);
 const needsAccount=['balance','transactions','bets','profile','subscribe','unsubscribe'];
 if(needsAccount.includes(intent)&&!u)text=so?'Akoonkaaga website-ka gal, kadib ku xidh Telegram si aad xogtaada u aragto.':'Sign in on the player website and connect Telegram from your account to view your private information. Never send your password here.';
 else if(intent==='deposit'){const p=(await db.query('SELECT telebirr_account,cbebirr_account,account_name FROM sw_bt.settings WHERE id=1')).rows[0];text='Deposit\nTelebirr: '+p.telebirr_account+'\nCBE Birr: '+p.cbebirr_account+'\n'+p.account_name+'\n'+(so?'Website-ka geli SMS-ka lacag-bixinta. Rasiidka waa la xaqiijinayaa, kadib maamulka ayaa aqbalaya ama diidaya.':'Open Deposit on the player website and paste your payment SMS. Official receipt verification is followed by administrator acceptance or rejection. Your wallet is credited once after acceptance.');}
 else if(intent==='withdraw'){
  text=so?'Withdrawal\nWebsite-ka ka dooro Withdraw. Agent-kii deposit-ka kuu sameeyey ayaa lagu aqoonsanayaa. Code-ka u sheeg Agent-kaaga keliya marka aad lacagta qaadanayso.':'Withdrawal\nOpen Withdraw on the player website. Your eligible deposit agent is identified automatically. Share your cash code only with that agent when collecting your money. A pending request is not a completed cash payment.';
  if(u){const rows=(await db.query("SELECT amount::text,status,cash_code FROM withdrawals WHERE user_id=$1 AND method='agent' ORDER BY created_at DESC LIMIT 1",[u.id])).rows;if(rows[0])text+='\n'+(so?'Codsigii ugu dambeeyey: ':'Latest request: ')+money(rows[0].amount)+' · '+rows[0].status+(rows[0].status==='pending'&&rows[0].cash_code?'\nCode: '+rows[0].cash_code:'');}
 }
 else if(intent==='balance')text=(so?'Hadhaaga: ':'Available balance: ')+money(u.balance);
 else if(intent==='profile')text='Nextwin.bet\n'+(so?'Akoon: ':'Account: ')+u.public_id+'\n'+(so?'Xaalad: firfircoon':'Status: Active');
 else if(intent==='transactions'){const rows=(await db.query('SELECT kind,amount::text,created_at FROM transfers WHERE sender=$1 OR recipient=$1 ORDER BY created_at DESC LIMIT 10',[u.id])).rows;text=(so?'Dhaqdhaqaaqyadii ugu dambeeyey':'Recent transactions')+'\n'+(rows.length?rows.map(r=>r.kind.replaceAll('_',' ')+' · '+money(r.amount)+' · '+new Date(r.created_at).toLocaleDateString('en-GB',{timeZone:'Africa/Addis_Ababa'})).join('\n'):(so?'Weli ma jiraan.':'No transactions yet.'));}
 else if(intent==='bets'){const rows=(await db.query('SELECT game,bet::text,payout::text,created_at FROM rounds WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',[u.id])).rows;text=(so?'Ciyaarihii u dambeeyey':'Recent recorded game rounds')+'\n'+(rows.length?rows.map(r=>r.game+' · '+money(r.bet)+' → '+money(r.payout)).join('\n'):(so?'Weli wareeg lama diiwaangelin.':'No completed rounds are available in this history. Open the player website for provider game history.'));}
 else if(intent==='language'){text='Choose your language.';keyboard={inline_keyboard:[[{text:'English',callback_data:'english'},{text:'Soomaali',callback_data:'somali'}]]};}
 else if(intent==='subscribe'||intent==='unsubscribe'){const subscribed=intent==='subscribe';await db.query('UPDATE sw_support.chats SET promotions=$1 WHERE chat_id=$2',[subscribed,String(chat.id)]);text=so?(subscribed?'Xayaysiisyada waad ku biirtay.':'Xayaysiisyada waa la joojiyey.'):(subscribed?'You are subscribed to published promotions. Use /unsubscribe to stop.':'Promotional messages are stopped. Account transaction notifications use your website notification settings.');}
 else if(intent==='promotions'){const rows=(await db.query('SELECT message FROM sw_support.campaigns WHERE published_at IS NOT NULL ORDER BY published_at DESC LIMIT 3')).rows;text=rows.length?rows.map(r=>r.message).join('\n\n'):(so?'Hadda xayaysiis la daabacay ma jiro.':'No promotion has been published. Current funded offers are available on the player website.');}
 else if(intent==='support'){text=so?'Taabo si aad ula hadasho taageerada Nextwin.bet.':'Tap below to contact Nextwin.bet support.';keyboard={inline_keyboard:[[{text:'@Nextwinsupportofficail',url:SUPPORT_CHAT_URL}]]};}
 else if(intent==='identity')text=so?'Waxaan ahay caawiyaha tooska ah ee Nextwin.bet. Ma ihi qof bini’aadam ah.':'I am the Nextwin.bet automated support assistant. I can help with games, deposits, withdrawals and account navigation.';
 else if(intent==='play')text=so?'Ciyaaraha ka fur badhanka hoose.':'Open Games below, choose a game and tap Play. Use the same website account and ETB wallet.';
 else if(intent==='assistant'&&answer){text=await answer(input,language)||text;}
 else if(intent==='help'||intent==='assistant')text=so?'Waxaan kaa caawin karaa Deposit, Withdrawal, hadhaaga iyo ciyaaraha. Dooro badhanka ama qor dhibaatada. Ha soo dirin password ama PIN.':'How can we help? Choose Deposit, Withdraw, Balance or Games, or describe the problem. Never send your password, OTP or mobile money PIN. Account and payment actions are completed securely on the player website.';
 if(intent==='deposit'||intent==='withdraw')keyboard.inline_keyboard.unshift([{text:intent==='deposit'?'Open Deposit':'Open Withdraw',web_app:{url:SUPPORT_URL}}]);
 return{method:'sendMessage',chat_id:chat.id,text:text.slice(0,4000),reply_markup:keyboard,link_preview_options:{is_disabled:true},...(intent==='assistant'?{_support:{question:input,language}}:{})};
}
export async function swSupportWebhook(request,db,env){
 if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405});
 const config=await Vr(db);if(!config?.token)return Response.json({error:'Bot unavailable'},{status:503});
 const secret=Un(Qe(config.token,env),env),given=request.headers.get('x-telegram-bot-api-secret-token')||'';
 if(given.length!==secret.length||!Dc(Buffer.from(given),Buffer.from(secret)))return Response.json({error:'Invalid webhook secret'},{status:403});
 const reader=request.body?.getReader();if(!reader)return Response.json({error:'Invalid update'},{status:400});let length=0,chunks=[];try{while(true){const{value,done}=await reader.read();if(done)break;length+=value.length;if(length>16384){await reader.cancel();return Response.json({error:'Payload too large'},{status:413});}chunks.push(value);}}finally{reader.releaseLock();}
 let update;try{update=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return Response.json({error:'Invalid JSON'},{status:400});}if(!Number.isSafeInteger(update.update_id))return Response.json({error:'Invalid update'},{status:400});
 const result=await db.transaction(async c=>{if(!(await c.query('INSERT INTO telegram_updates(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id',[update.update_id])).rowCount)return {ok:true};const reply=await supportBotResponse(c,update,{link:(code,chat)=>Dn({query:(...args)=>c.query(...args),transaction:fn=>fn(c)},code,chat)});if(reply._support){const q=reply._support;delete reply._support;await c.query("INSERT INTO sw_support.ai_jobs(id,chat_id,question,language)VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",['telegram:'+update.update_id,String(reply.chat_id),swCleanSupportText(q.question),q.language]);reply.text=q.language==='so'?'Su’aashaada waa la helay. Jawaabta waxaa laguu soo dirayaa halkan.':'Your support question is queued. The reply will appear here.';}return reply;});
 // End the callback spinner independently; it has no account or money authority.
 if(update.callback_query?.id)try{await fetch('https://api.telegram.org/bot'+Qe(config.token,env)+'/answerCallbackQuery',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({callback_query_id:update.callback_query.id}),signal:AbortSignal.timeout(3000)});}catch{}
 return Response.json(result);
}
export async function swConfigureSupportBot(db,env){
 if(env.SW_CONNECT_TELEGRAM!=='true')return{configured:false};const settings=await Vr(db);if(!settings?.token)return{configured:false};const token=Qe(settings.token,env);
 const api=async(method,body)=>{const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});const out=await r.json();if(!r.ok||out.ok!==true)throw Error('TELEGRAM_CONFIGURATION_FAILED');return out.result;};
 const me=await api('getMe',{});if(String(me.username).toLowerCase()!==String(settings.username).toLowerCase())throw Error('TELEGRAM_BOT_IDENTITY_MISMATCH');
 await api('setMyCommands',{commands:SUPPORT_COMMANDS.map(([command,description])=>({command,description}))});
 await api('setMyName',{name:'Nextwin.bet Support'});
 await api('setMyShortDescription',{short_description:'Nextwin.bet player services. Support chat: @Nextwinsupportofficail'});
 await api('setMyDescription',{description:'Play Nextwin games, view your linked ETB wallet and get help with deposits and withdrawals. Account actions use the player website. Never share passwords, PINs or OTPs.'});
 await api('setChatMenuButton',{menu_button:{type:'web_app',text:'Nextwin.bet',web_app:{url:SUPPORT_URL}}});
 const webhook=await api('getWebhookInfo',{});return{configured:true,username:me.username,commands:SUPPORT_COMMANDS.length,playerUrl:SUPPORT_URL,callbackUpdates:!!webhook.allowed_updates?.includes('callback_query')};
}
export async function swDispatchChannel(db,env){
 if(env.SW_CONNECT_TELEGRAM!=='true')return;
 const config=await Vr(db);if(!config?.token||config.username?.toLowerCase()!=='nextwinbet_both_24_7_bot')return;
 const token=Qe(config.token,env);
 await db.query("UPDATE sw_bt.channel_posts SET status='UNKNOWN',updated_at=now() WHERE status='SENDING' AND updated_at<now()-interval '2 minutes'");
 const job=(await db.query("UPDATE sw_bt.channel_posts p SET status='SENDING',updated_at=now() FROM (SELECT p.id FROM sw_bt.channel_posts p JOIN sw_bt.channels c USING(chat_id) WHERE p.status='QUEUED' AND c.enabled ORDER BY p.created_at FOR UPDATE OF p SKIP LOCKED LIMIT 1) next WHERE p.id=next.id RETURNING p.id,p.chat_id,p.message")).rows[0];
 if(!job)return;
 const api=async(method,body)=>{const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(10000)});const v=await r.json();if(!r.ok||v.ok!==true)throw Object.assign(Error('Telegram rejected request'),{definite:r.status>=400&&r.status<500});return v.result;};
 let status='FAILED',messageId=null,submitting=false;
 try{const member=await api('getChatMember',{chat_id:job.chat_id,user_id:Number(token.split(':')[0])});
 if(member.status!=='creator'&&(member.status!=='administrator'||member.can_post_messages===false))throw Error('Publishing permission required');
 if(!(await db.query('SELECT 1 FROM sw_bt.channels WHERE chat_id=$1 AND enabled',[job.chat_id])).rowCount)status='CANCELLED';
 else{submitting=true;const sent=await api('sendMessage',{chat_id:job.chat_id,text:job.message,reply_markup:{inline_keyboard:[[{text:'Nextwin.bet',url:SUPPORT_URL}]]}});messageId=sent.message_id;status='SENT';}
 }catch(e){if(submitting&&!e.definite)status='UNKNOWN';}
 await db.query("UPDATE sw_bt.channel_posts SET status=$2,message_id=$3,updated_at=now() WHERE id=$1 AND status='SENDING'",[job.id,status,messageId]);
}
export function serializedSupportBot(){return'const SUPPORT_ORIGIN='+JSON.stringify(SUPPORT_ORIGIN)+';const SUPPORT_URL='+JSON.stringify(SUPPORT_URL)+';const SUPPORT_CHAT_URL='+JSON.stringify(SUPPORT_CHAT_URL)+';const SUPPORT_COMMANDS='+JSON.stringify(SUPPORT_COMMANDS)+';\n'+[supportIntent,supportKeyboard,supportBotResponse,swCleanSupportText,swAnswerQueue,swDeliverSupportAnswer,swSupportWebhook,swConfigureSupportBot,swDispatchChannel].map(f=>f.toString()).join('\n');}
