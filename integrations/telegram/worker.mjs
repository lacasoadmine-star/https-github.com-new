// SuperwinSupport_bot: an isolated Telegram ingress; Player, Agent, and wallet
// are untouched. The existing support AI stays behind an authenticated binding.
import {websiteAnswer} from './web-support.mjs';
const ROOT='https://superwinn.net/';
const GAMES=ROOT+'?view=games';
const PAY=ROOT+'?view=deposit';
const WITHDRAW=PAY+'&payment=withdraw';
const PROFILE=ROOT+'?view=profile';
const HISTORY=ROOT+'?view=history';
const PAYMENT_GUIDE=PAY;
const BOT='https://t.me/SuperwinSupport_bot';
const appMenu={type:'web_app',text:'Superwin',web_app:{url:ROOT}};
const isAppMenu=value=>value?.type==='web_app'&&value?.text===appMenu.text&&value?.web_app?.url===ROOT;
const recent=new Map();
const traffic=new Map();
let readinessCache=null,readinessAt=0;
async function botReadiness(env){
 if(readinessCache&&Date.now()-readinessAt<60000)return readinessCache;
 try{const [identity,webhook,menu]=await Promise.all([telegram(env,'getMe',{}),telegram(env,'getWebhookInfo',{}),telegram(env,'getChatMenuButton',{})]);readinessCache={identityVerified:identity?.username?.toLowerCase()==='superwinsupport_bot',webhookReady:webhook?.url==='https://superwinn.net/telegram/webhook',appMenuReady:isAppMenu(menu)};}catch{readinessCache={identityVerified:false,webhookReady:false,appMenuReady:false};}
 readinessAt=Date.now();return readinessCache;
}
const commands=[
 {command:'start',description:'Start Superwin support'},
 {command:'help',description:'Commands and support options'},
 {command:'games',description:'Open all Superwin games'},
 {command:'deposit',description:'Deposit through your Player account'},
 {command:'withdraw',description:'Withdraw through your Player account'},
 {command:'transactions',description:'View your wallet transactions'},
 {command:'cashback',description:'5% daily cashback and verified credits'},
 {command:'account',description:'Open your Player profile'},
 {command:'balance',description:'View balance inside Player account'},
 {command:'support',description:'Contact Superwin support'},
 {command:'language',description:'Somali and English help'},
 {command:'ai',description:'Ask the Superwin assistant'},
 {command:'faq',description:'Frequently asked questions'},
 {command:'status',description:'Support service information'},
 {command:'security',description:'Protect your account'}
];
const S={
 so:{
  transactions:'Diiwaanka lacagaha iyo cashback-ka ka eeg History adigoo galay akoonka Player-ka. Lacag pending ah lama xaqiijin.',
  cashback:'5% daily cashback waxaa loogu talagalay players-ka u qalma. Shuruudaha iyo lacagta dhab ahaan lagu daray ka eeg History gudaha akoonka Player-ka. Support-ku lacag ma diro mana ansixiyo.',
  start:'Ku soo dhowow Superwin Support. Ciyaaraha, akoonka, lacag-dhigista iyo lacag-bixinta waxaad ka geli kartaa website-ka rasmiga ah. Ha noo soo dirin password, PIN, OTP ama xogta lacag-bixinta.',
  help:'Adeegga Superwin Support: /games, /deposit, /withdraw, /account, /balance, /support, /language, /faq, /status, /security, iyo /ai oo su’aal lagu daray. Akoonnada iyo lacagaha waxaa maamula website-ka rasmiga ah.',
  games:'Dhammaan ciyaaraha Superwin ka fur bogga rasmiga ah.',
  deposit:'Deposit-ka waxaad ka samayn kartaa akoonka Player-ka. Ka eeg gudaha website-ka qaataha iyo tilmaamaha hadda jira. Bot-ku lacag ma xaqiijiyo.',
  withdraw:'Geli website-ka Player-ka, fur qaybta Deposit/Payments, kadibna taabo Withdrawal oo login samee haddii lagu weydiiyo. Bot-ku ma ansixiyo lacag-bixin ama ma beddelo balance.',
  account:'Aqoonsigaaga iyo xogtaada akoonka ka eeg Player-ka adigoo login galay.',
  balance:'Hadhaaga ETB waxaa lagu eegaa gudaha Player-ka. Bot-kan ma arko ama ma beddelo wallet-ka.',
  support:'Su’aalaha guud halkan ku qor, AI-ga taageeraduna wuu ka jawaabaa. Dhibaato lacag ama akoon gaar ah kala xiriir taageerada gudaha website-ka.',
  language:'Waxaad adeegsan kartaa Af-Soomaali ama English. Jawaabaha guud ku weydii luqadda aad rabto; xogta gaarka ah ee akoonka ka eeg website-ka.',
  error:'AI-ga jawaabtiisa hadda lama heli karo. Amarrada Games, Account, Deposit iyo Withdraw weli way shaqaynayaan.',
  slow:'Codsiyo badan ayaa is xigay. Fadlan ku qor su’aashaada hal fariin.',
  ai:'Su’aal guud weydii: /ai Sideen u furaa ciyaaraha?',
  faq:'Su’aalaha caadiga ah: /games — ciyaaraha, /account — aqoonsiga, /deposit — lacag-dhigista, /withdraw — lacag-bixinta, /security — amniga. Su’aal kale u qor /ai.',
  status:'Bogga ciyaaraha iyo lacagaha ka eeg website-ka rasmiga ah. Bot-kan ma xaqiijiyo natiijooyinka ciyaaraha ama lacag-bixinnada.',
  security:'Ha dirin password, PIN, OTP, token ama rasiid leh xog xasaasi ah. Hadhaaga ETB iyo codsiyada lacagta ka eeg akoonka Player-ka.'
 },
 en:{
  transactions:'Sign in to Player History to see your own wallet transactions and cashback credits. Pending payments are not confirmed funds.',
  cashback:'5% daily cashback is available to eligible players under the published terms. Open Player History for verified credits. Support cannot approve, reject or credit funds.',
  start:'Welcome to Superwin Support. Access your Player account, games, deposits and withdrawals through our official website. For general assistance, send a message or use /help. Please do not share passwords, PINs, OTPs or payment credentials.',
  help:'Superwin Support commands: /games, /account, /balance, /deposit, /withdraw, /support, /language, /faq, /status, /security and /ai followed by your question. Account access and transactions are available only on the official Player website.',
  games:'Browse the Superwin game catalogue on our official Player website. Sign in where required to access a game.',
  deposit:'To make a deposit, open the Player payments page and follow the payment instructions displayed there. Always verify the current payment details in your account. This bot cannot receive or confirm payments.',
  withdraw:'To request a withdrawal, open Player Payments, select Withdrawal and sign in if prompted. Requests are processed through your account; this bot cannot authorize or complete payouts.',
  account:'Open the official Player website and sign in to access your profile and account settings.',
  balance:'Your ETB wallet balance is available after signing in to the Player website. For privacy and security, this bot cannot access or change balances.',
  support:'Our assistant can answer general questions about navigation and supported services. For an issue involving your account or a payment, use the support options within the official Player website.',
  language:'Support is available in English and Somali. Write your question in your preferred language, or select a language below for immediate guidance.',
  error:'The automated assistant is temporarily unavailable. You can still use the buttons below to access Games, Account and Payments on our official website.',
  slow:'Please allow a moment between messages so we can respond to each question.',
  ai:'For general assistance, enter /ai followed by your question. Example: /ai How do I find a game?',
  faq:'Frequently asked questions: /games to browse games; /account for your profile; /deposit or /withdraw for payments; /security for account safety. Ask anything else with /ai.',
  status:'Open the Player website for current game availability and payment information. This bot cannot verify account balances, payment approvals or game results.',
  security:'Never share passwords, PINs, OTP codes, bot tokens or payment credentials in chat. Access your wallet and payment history only through the official Player website.'
 }
};
const keyboard=()=>({inline_keyboard:[
 [{text:'Deposit',url:PAY},{text:'Withdrawal',url:WITHDRAW}],
 [{text:'Browse Games',url:GAMES},{text:'Player Account',url:PROFILE}],
 [{text:'Transactions & Cashback',url:HISTORY},{text:'Help',callback_data:'help'}],
 [{text:'Language',callback_data:'language'}]
]});
const langKeyboard=()=>({inline_keyboard:[
 [{text:'English',callback_data:'lang_en'},{text:'Af-Soomaali',callback_data:'lang_so'}],
 [{text:'Open Games',url:GAMES}]
]});
const safeText=s=>String(s||'').slice(0,4000);
const reply=(chat,text,markup=keyboard())=>({chat_id:chat,text:safeText(text),disable_web_page_preview:true,reply_markup:markup});
function language(message,text=''){
 const data=message?.from?.language_code||'';
 if(/\b(sidee|xagee|halkee|maxaa|waan|waxaan|ciyaar|lacag|akhbaar|rabaa|somali|soomaali)\b/i.test(text)||/[^\x00-\x7F]/.test(text)&&/\b(wax|lagu|ka|iyo|in)/i.test(text))return 'so';
 return data.toLowerCase().startsWith('so')?'so':'en';
}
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
 if(/password|passcode|otp|pin\b|send money|approve|reject|my (?:balance|deposit|withdrawal)|lacagtayda|hadhaag|passwordkayga/i.test(question))return lang==='so'?'Taageeradu password ma bixiso, lacag ma dirto mana ansixiso. Xaaladda lacagahaaga ka eeg Transactions gudaha akoonkaaga Player-ka.':'Support cannot provide passwords, send money, approve or reject payments. View your recorded payment status in your signed-in Player transactions.';
 if(!env.SUPPORT||!env.TELEGRAM_BRIDGE_SECRET)return null;
 const r=await env.SUPPORT.fetch('https://support.internal/tg-answer',{
  method:'POST',headers:{'content-type':'application/json','x-superwin-bridge-key':env.TELEGRAM_BRIDGE_SECRET},
  body:JSON.stringify({question:redact(question),language:lang}),signal:AbortSignal.timeout(18000)
 });
 const data=await r.json().catch(()=>null);
 if(!r.ok||typeof data?.answer!=='string')return null;
 return data.answer.slice(0,2500);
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
  const lang=cb.data==='lang_so'?'so':cb.data==='lang_en'?'en':language({from:cb.from});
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
  '/deposit':['deposit',{inline_keyboard:[[{text:'Deposit',url:PAY}]]}],
  '/withdraw':['withdraw',{inline_keyboard:[[{text:'Withdrawal',url:WITHDRAW}]]}],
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
  await telegram(env,'setMyShortDescription',{short_description:'Superwin Support | Games, account guidance and payments. English & Somali.'});
  await telegram(env,'setMyDescription',{description:'Superwin Support provides secure links to Player Games, account and payment services. Ask our assistant general questions in English or Somali. For your protection, never share passwords, OTP codes or payment credentials.'});
 }
 const menu=await telegram(env,'getChatMenuButton',{});
 if(!isAppMenu(menu))await telegram(env,'setChatMenuButton',{menu_button:appMenu});
 readinessCache=null;
}

export default {
 async scheduled(event,env,ctx){ctx.waitUntil(ensureWebhookAndCommands(env).catch(()=>{}));},
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  if(url.pathname==='/telegram/answer')return websiteAnswer(request,env,askAI);
  if((url.pathname==='/health'||url.pathname==='/telegram/health')&&request.method==='GET')
   return Response.json({...await botReadiness(env),service:'superwin-telegram-support',
    configured:Boolean(env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_WEBHOOK_SECRET),
    aiConnected:Boolean(env.SUPPORT&&env.TELEGRAM_BRIDGE_SECRET)},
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
