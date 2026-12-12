// SuperwinSupport_bot: an isolated Telegram ingress; Player, Agent, and wallet
// are untouched. The existing support AI stays behind an authenticated binding.
const ROOT='https://superwinn.net/';
const GAMES=ROOT+'?view=games';
const PAY=ROOT+'?view=deposit';
const WITHDRAW=PAY+'&payment=withdraw';
const PROFILE=ROOT+'?view=profile';
const HISTORY=ROOT+'?view=history';
const PAYMENT_GUIDE=PAY;
const BOT='https://t.me/SuperwinSupport_bot';
const recent=new Map();
const traffic=new Map();
let readinessCache=null,readinessAt=0;
async function botReadiness(env){
 if(readinessCache&&Date.now()-readinessAt<60000)return readinessCache;
 try{const [identity,webhook,menu,installed]=await Promise.all([telegram(env,'getMe',{}),telegram(env,'getWebhookInfo',{}),telegram(env,'getChatMenuButton',{}),telegram(env,'getMyCommands',{})]);readinessCache={identityVerified:identity?.username?.toLowerCase()==='superwinsupport_bot',webhookReady:webhook?.url==='https://superwinn.net/telegram/webhook',menuCommands:menu?.type==='commands',commandsVerified:Array.isArray(installed)&&installed.length===commands.length&&commands.every((entry,i)=>installed[i]?.command===entry.command&&installed[i]?.description===entry.description)};}catch{readinessCache={identityVerified:false,webhookReady:false,menuCommands:false,commandsVerified:false};}
 readinessAt=Date.now();return readinessCache;
}
const commands=[
 {command:'start',description:'Start Superwin support'},
 {command:'help',description:'Commands and support options'},
 {command:'games',description:'Open Superwin games'},
 {command:'account',description:'Open your Player profile'},
 {command:'balance',description:'View your balance in your account'},
 {command:'transactions',description:'View your recorded transactions'},
 {command:'support',description:'Get support in this bot'},
 {command:'status',description:'Support service information'},
 {command:'security',description:'Protect your account'}
];
const S={en:{
 start:'Welcome to Superwin Support. Get help in this Telegram bot or open your account on the official website. Never share passwords, PINs, OTPs or payment credentials.',
 help:'Superwin Support: /games, /account, /balance, /transactions, /support, /status and /security. Send your question here for general assistance.',
 games:'Browse the Superwin games on our official website.',
 account:'Sign in to your Player account to view your profile and account information.',
 balance:'View your ETB balance in your signed-in Player account. This bot cannot access or change your wallet.',
 transactions:'Open your signed-in Player History to view your recorded transactions. Pending requests are not confirmed funds.',
 deposit:'Open your signed-in Player account for the available deposit options. This bot cannot receive, confirm or approve payments.',
 withdraw:'Open your signed-in Player account for the available withdrawal options. This bot cannot send or approve payments.',
 cashback:'See the published promotion terms and your recorded credits inside your Player account.',
 support:'Send your general support question in this bot. For private account information, use your signed-in Player account.',
 language:'Superwin Support is available here in English.',
 ai:'Send your general support question here.',
 faq:'Use /games for games, /account for your profile, /transactions for recorded transactions, and /security for account protection.',
 status:'This is the official Superwin support bot. Open your account for game availability and recorded transaction status.',
 security:'Never share passwords, PINs, OTPs, tokens or payment credentials. View private information only in your signed-in Player account.',
 error:'Support could not answer at the moment. Your account and the available commands remain accessible.',
 slow:'Please send your question in one message and allow a moment for a reply.'
}};
const keyboard=()=>({inline_keyboard:[
 [{text:'Open Games',url:GAMES},{text:'Player Account',url:PROFILE}],
 [{text:'Transactions',url:HISTORY},{text:'Help',callback_data:'help'}]
]});
const langKeyboard=keyboard;
const safeText=s=>String(s||'').slice(0,4000);
const reply=(chat,text,markup=keyboard())=>({chat_id:chat,text:safeText(text),disable_web_page_preview:true,reply_markup:markup});
function language(){return 'en';}
function redact(text){
 return text.slice(0,750).replace(/\b\d{6,}\b/g,'[number]')
  .replace(/\b(?:OTP|PIN|passcode|password)\s*(?:is|:|=)?\s*\S+/gi,'[private]')
  .replace(/\b(?:sk_|sk-|chk_|Bearer\s+)[a-zA-Z0-9_-]+/gi,'[private]')
  .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi,'[email]');
}
async function telegram(env,method,data){
 const url='https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method;
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},
  body:JSON.stringify(data),signal:AbortSignal.timeout(13000)});
 const v=await r.json().catch(()=>null);
 if(!r.ok||v?.ok!==true)throw Error('TELEGRAM_DELIVERY_FAILED');
 return v.result;
}
async function askAI(env,question,lang){
 if(/\b(?:telebirr|cbe(?:birr)?|bank account|payment destination)\b/i.test(question))return 'Use the available options in your signed-in Player account. Support is provided in this bot.';
 if(/\b(?:owner|founder|lacaso|abdiaziiz|personal telegram|human contact)\b/i.test(question))return 'Support is provided in this Telegram bot. Private staff and internal management details are not available.';
 if(/password|passcode|otp|pin\b|send money|approve|reject|my (?:balance|deposit|withdrawal)/i.test(question))return 'Support cannot provide passwords, send money or approve payments. View your recorded transactions in your signed-in Player account.';
 if(!env.SUPPORT||!env.TELEGRAM_BRIDGE_SECRET)return null;
 const r=await env.SUPPORT.fetch('https://support.internal/tg-answer',{
  method:'POST',headers:{'content-type':'application/json','x-superwin-bridge-key':env.TELEGRAM_BRIDGE_SECRET},
  body:JSON.stringify({question:redact(question),language:'en'}),signal:AbortSignal.timeout(18000)
 });
 const data=await r.json().catch(()=>null);
 if(!r.ok||typeof data?.answer!=='string')return null;
 const answer=data.answer.slice(0,2500);
 if(/telebirr|cbe(?:birr)?|superwinnersupport|nextwinsupportofficail|lacaso|abdiaziiz|built by|developed by/i.test(answer))return S.en.support;
 return answer;
}
function accepted(updateId){
 if(!Number.isSafeInteger(updateId))return false;
 const now=Date.now();
 for(const [key,at] of recent)if(now-at>300000)recent.delete(key);
 if(recent.has(updateId))return false;
 recent.set(updateId,now);
 if(recent.size>1000)recent.delete(recent.keys().next().value);
 return true;
}
async function handle(update,env){
 const cb=update.callback_query;
 if(cb?.id&&cb?.message?.chat?.id){
  const lang='en';
  await telegram(env,'answerCallbackQuery',{callback_query_id:cb.id});
  if(cb.data==='lang_so'||cb.data==='lang_en')
   await telegram(env,'sendMessage',reply(cb.message.chat.id,S[lang].language));
  else if(cb.data==='help')
   await telegram(env,'sendMessage',reply(cb.message.chat.id,S[lang].help));
  else if(cb.data==='language')
   await telegram(env,'sendMessage',reply(cb.message.chat.id,S[lang].language,langKeyboard()));
  return;
 }
 const msg=update.message;
 if(!msg?.chat?.id||msg.from?.is_bot||typeof msg.text!=='string')return;
 const text=msg.text.trim();if(!text)return;
 const raw=text.split(/\s+/)[0];
 let command=/^\/[A-Za-z_]+(?:@[A-Za-z0-9_]+)?$/.test(raw)?
  raw.split('@')[0].toLowerCase():'';
 if(command==='/start'){const payload=text.split(/\s+/)[1];if(['deposit','withdraw','cashback','transactions','account','games'].includes(payload))command='/'+payload;}
 const isGroup=msg.chat.type!=='private';
 if(isGroup&&!command&&!text.toLowerCase().includes('@superwinsupport_bot'))return;
 if(isGroup&&command&&raw.includes('@')&&!raw.toLowerCase().endsWith('@superwinsupport_bot'))return;
 const chat=msg.chat.id,lang=language(msg,text),s=S[lang];
 const quick={
  '/start':['start',keyboard()],
  '/help':['help',keyboard()],
  '/menu':['help',keyboard()],
  '/games':['games', {inline_keyboard:[[{text:'Open Games',url:GAMES}]]}],
  '/deposit':['deposit',{inline_keyboard:[[{text:'Player Account',url:PROFILE}]]}],
  '/withdraw':['withdraw',{inline_keyboard:[[{text:'Player Account',url:PROFILE}]]}],
  '/transactions':['transactions',{inline_keyboard:[[{text:'Transactions',url:HISTORY}]]}],
  '/cashback':['cashback',{inline_keyboard:[[{text:'Cashback & History',url:HISTORY}]]}],
  '/account':['account',{inline_keyboard:[[{text:'Player account',url:PROFILE}]]}],
  '/balance':['balance',{inline_keyboard:[[{text:'View balance',url:PROFILE}]]}],
  '/support':['support',keyboard()],
  '/faq':['faq',keyboard()],
  '/status':['status',keyboard()],
  '/security':['security',keyboard()],
  '/language':['language',langKeyboard()],
  '/ai':text.length<=raw.length?['ai',keyboard()]:null
 };
 if(Object.hasOwn(quick,command)&&quick[command]){
  const [key,kb]=quick[command];
  await telegram(env,'sendMessage',reply(chat,s[key],kb));
  return;
 }
 const q=command==='/ai'?text.slice(raw.length).trim():text.replace(/@superwinsupport_bot/ig,'').trim();
 if(!q)return;
 if(q.length>750){await telegram(env,'sendMessage',reply(chat,s.ai));return;}
 const id=String(chat),now=Date.now(),last=traffic.get(id)||0;
 if(now-last<2000){await telegram(env,'sendMessage',reply(chat,s.slow));return;}
 traffic.set(id,now);if(traffic.size>5000)traffic.clear();
 let answer=null;
 try{answer=await askAI(env,q,lang)}catch{}
 await telegram(env,'sendMessage',reply(chat,answer||s.error));
}
function same(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);
 return n===0;
}
export {commands};
async function ensureWebhookAndCommands(env){
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_WEBHOOK_SECRET)return;
 const identity=await telegram(env,'getMe',{});if(identity?.username?.toLowerCase()!=='superwinsupport_bot')throw Error('BOT_IDENTITY_MISMATCH');
 const target='https://superwinn.net/telegram/webhook';
 const info=await telegram(env,'getWebhookInfo',{});
 if(info?.url!==target){
  await telegram(env,'setWebhook',{
   url:target,secret_token:env.TELEGRAM_WEBHOOK_SECRET,
   allowed_updates:['message','callback_query'],max_connections:20,
   drop_pending_updates:false
  });
 }
 const current=await telegram(env,'getMyCommands',{});
 if(!Array.isArray(current) || current.length!==commands.length || current.some((x,i)=>x.command!==commands[i].command||x.description!==commands[i].description)){
  await telegram(env,'setMyCommands',{commands});
  await telegram(env,'setMyShortDescription',{short_description:'Superwin Support | Games and account assistance. Official Telegram bot.'});
  await telegram(env,'setMyDescription',{description:'Official Superwin support bot. Open games, view your account and get general help here. Never share passwords, PINs, OTPs or payment credentials.'});
 }
}

// Temporary checkpoint compensation. Remove after the verified scheduled receipt.
const CHECKPOINT_MENU_RESTORE_UNTIL=Date.parse('2026-12-09T00:30:00Z');
async function restoreCheckpointMenu(env){
 if(Date.now()>CHECKPOINT_MENU_RESTORE_UNTIL)return;
 const identity=await telegram(env,'getMe',{});
 if(identity?.username?.toLowerCase()!=='superwinsupport_bot')throw Error('BOT_IDENTITY_MISMATCH');
 const before=await telegram(env,'getChatMenuButton',{});
 const laterMenu=before?.type==='web_app'&&before?.text==='Superwin'&&before?.web_app?.url===ROOT;
 if(laterMenu)await telegram(env,'setChatMenuButton',{menu_button:{type:'commands'}});
 else if(before?.type!=='commands'){
  console.log(JSON.stringify({event:'superwin_support_checkpoint_restoration',checkpoint:'telegram-v11',status:'skipped_unrecognized_menu'}));
  return;
 }
 const [menu,installed]=await Promise.all([telegram(env,'getChatMenuButton',{}),telegram(env,'getMyCommands',{})]);
 const commandsVerified=Array.isArray(installed)&&installed.length===commands.length&&commands.every((entry,i)=>installed[i]?.command===entry.command&&installed[i]?.description===entry.description);
 const menuVerified=menu?.type==='commands';
 console.log(JSON.stringify({event:'superwin_support_checkpoint_restoration',checkpoint:'telegram-v11',status:menuVerified&&commandsVerified?'verified':'unverified',menuCommands:menuVerified,commandsVerified,commandCount:commands.length,changedMenu:laterMenu}));
}

export default {
 async scheduled(event,env,ctx){ctx.waitUntil((async()=>{await ensureWebhookAndCommands(env);await restoreCheckpointMenu(env);})().catch(()=>{console.log(JSON.stringify({event:'superwin_support_checkpoint_restoration',checkpoint:'telegram-v11',status:'failed'}));}));},
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==='/telegram/answer')return Response.json({support:BOT},{status:410,headers:{'cache-control':'no-store'}});
  if((url.pathname==='/health'||url.pathname==='/telegram/health')&&request.method==='GET')
   return Response.json({...await botReadiness(env),service:'superwin-telegram-support',
    configured:Boolean(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_WEBHOOK_SECRET),
    bot:'SuperwinSupport_bot'},
    {headers:{'cache-control':'no-store'}});
  if(url.pathname!=='/telegram/webhook'||request.method!=='POST')
   return new Response('Not found',{status:404});
  if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_WEBHOOK_SECRET)
   return new Response('Not configured',{status:503});
  if(!same(request.headers.get('x-telegram-bot-api-secret-token')||'',env.TELEGRAM_WEBHOOK_SECRET))
   return new Response('Unauthorized',{status:403});
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))
   return new Response('Unsupported media type',{status:415});
  const body=await request.text();
  if(new TextEncoder().encode(body).length>16000)return new Response('Too large',{status:413});
  let update;try{update=JSON.parse(body)}catch{return new Response('Bad JSON',{status:400})}
  if(!accepted(update.update_id))return new Response('OK');
  ctx.waitUntil(handle(update,env).catch(()=>{}));
  return new Response('OK',{headers:{'cache-control':'no-store'}});
 }
};
