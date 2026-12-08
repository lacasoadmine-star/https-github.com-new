// SuperwinSupport_bot: an isolated Telegram ingress; Player, Agent, and wallet
// are untouched. The existing support AI stays behind an authenticated binding.
import {websiteAnswer} from './web-support.mjs';
import {readLanguage,saveLanguage} from './preferences.mjs';
const REVISION='superwin-telegram-20261208-r13';
const ROOT='https://superwinn.net/';
const GAMES=ROOT+'?view=games';
const PAY=ROOT+'?view=deposit';
const WITHDRAW=PAY+'&payment=withdraw';
const PROFILE=ROOT+'?view=profile';
const HISTORY=ROOT+'?view=history';
const LOGIN=GAMES+'&auth=login',REGISTER=GAMES+'&auth=register';
const AGENT='https://agentsystem.superwinn.net/';
const PAYMENT_GUIDE=PAY;
const BOT='https://t.me/SuperwinSupport_bot';
const appMenu={type:'web_app',text:'Superwin',web_app:{url:ROOT}};
const isAppMenu=value=>value?.type==='web_app'&&value?.text===appMenu.text&&value?.web_app?.url===ROOT;
const recent=new Map(),inflight=new Map();
const traffic=new Map();
let readinessCache=null,readinessAt=0;
async function botReadiness(env){
 if(readinessCache&&Date.now()-readinessAt<60000)return readinessCache;
 try{const [identity,webhook,menu,installed]=await Promise.all([telegram(env,'getMe',{}),telegram(env,'getWebhookInfo',{}),telegram(env,'getChatMenuButton',{}),telegram(env,'getMyCommands',{})]);readinessCache={identityVerified:identity?.username?.toLowerCase()==='superwinsupport_bot',webhookReady:webhook?.url==='https://superwinn.net/telegram/webhook',appMenuReady:isAppMenu(menu),commandsReady:Array.isArray(installed)&&installed.length===commands.length&&commands.every((entry,i)=>installed[i]?.command===entry.command)};}catch{readinessCache={identityVerified:false,webhookReady:false,appMenuReady:false};}
 readinessAt=Date.now();return readinessCache;
}
const commands=[
 {command:'menu',description:'Open all support buttons'},
 {command:'login',description:'Sign in to your Player account'},
 {command:'register',description:'Create a Player account'},
 {command:'agent',description:'Open the separate Agent sign-in'},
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
  login:'Geli lambarka taleefanka iyo password-ka Player-ka. Agent-ku wuxuu leeyahay bog gaar ah oo username lagu galo.',
  register:'Ka diiwaangeli akoon Player bogga rasmiga ah adigoo adeegsanaya lambarka taleefankaaga. Password-kaaga ha kula wadaagin bot-ka.',
  agent:'Agent System wuxuu leeyahay login gaar ah oo username iyo password lagu galo. Xogta Player-ka halkan laguma geliyo.',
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
  login:'Sign in with your Player phone number and password. Agents use the separate Agent System sign-in.',
  register:'Create your Player account on the official website with your phone number. Never send your password to this bot.',
  agent:'Use your Agent username and password on the separate Agent System website. Player credentials belong on the Player website.',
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
const labels={en:['Deposit','Withdrawal','Browse Games','Player Account','Sign In','Register','Transactions','Balance','AI Assistant','Help','FAQ','Status','Security','Language','Support','Agent System','Cashback','Menu'],so:['Deposit','Withdrawal','Ciyaaraha','Akoonka Player','Geli akoonka','Diiwaangeli','Diiwaanka lacagaha','Hadhaaga','AI Caawiye','Caawimo','Su’aalaha','Xaaladda','Amniga','Luqadda','Taageerada','Agent System','Cashback','Menu']};
const keyboard=(lang='en')=>{const t=labels[lang]||labels.en;return {inline_keyboard:[
 [{text:t[0],url:PAY},{text:t[1],url:WITHDRAW}],
 [{text:t[2],url:GAMES},{text:t[3],url:PROFILE}],
 [{text:t[4],url:LOGIN},{text:t[5],url:REGISTER}],
 [{text:t[6],url:HISTORY},{text:t[7],callback_data:'balance'}],
 [{text:t[8],callback_data:'ai'},{text:t[9],callback_data:'help'}],
 [{text:t[10],callback_data:'faq'},{text:t[11],callback_data:'status'}],
 [{text:t[12],callback_data:'security'},{text:t[13],callback_data:'language'}],
 [{text:t[14],callback_data:'support'},{text:t[15],url:AGENT}],
 [{text:t[16],callback_data:'cashback'}]
]};};
const back=(lang='en')=>({text:(labels[lang]||labels.en)[17],callback_data:'menu'});
const langKeyboard=(lang='en')=>({inline_keyboard:[
 [{text:'English',callback_data:'lang_en'},{text:'Af-Soomaali',callback_data:'lang_so'}],
 [back(lang)]
]});
function topicKeyboard(key,lang){
 if(['start','help','menu','support','faq','ai','status','security'].includes(key))return keyboard(lang);
 if(key==='language')return langKeyboard(lang);
 const urls={login:LOGIN,register:REGISTER,agent:AGENT,games:GAMES,deposit:PAY,withdraw:WITHDRAW,transactions:HISTORY,cashback:HISTORY,account:PROFILE,balance:PROFILE};
 const text={login:'Sign In',register:'Register',agent:'Agent System',games:'Open Games',deposit:'Deposit',withdraw:'Withdrawal',transactions:'Transactions',cashback:'Cashback & History',account:'Player Account',balance:'View balance'};
 return {inline_keyboard:[[{text:text[key]||'Superwin',url:urls[key]||ROOT}],[back(lang)]]};
}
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
async function deliverOnce(update,env){
 const id=update.update_id;
 if(!Number.isSafeInteger(id))return;
 const now=Date.now();for(const [key,at]of recent)if(now-at>300000)recent.delete(key);
 if(recent.has(id))return;
 if(inflight.has(id))return inflight.get(id);
 if(inflight.size>=256)throw Error('BOT_BUSY');
 const promise=handle(update,env);inflight.set(id,promise);
 try{await promise;recent.set(id,Date.now());if(recent.size>5000)recent.delete(recent.keys().next().value);}
 finally{if(inflight.get(id)===promise)inflight.delete(id);}
}
async function handle(update,env){
 const cb=update.callback_query;
 if(cb?.id&&cb?.message?.chat?.id){
  await telegram(env,'answerCallbackQuery',{callback_query_id:cb.id});
  const chat=cb.message.chat.id;
  const lang=cb.data==='lang_so'?'so':cb.data==='lang_en'?'en':await readLanguage(env,chat,language({from:cb.from}));
  if(cb.data==='lang_so'||cb.data==='lang_en'){
   await saveLanguage(env,chat,lang);
   await telegram(env,'sendMessage',reply(chat,S[lang].language,keyboard(lang)));
  }else if(['menu','help','language','ai','faq','status','security','support','balance','cashback'].includes(cb.data)){
   const key=cb.data==='menu'?'help':cb.data;
   await telegram(env,'sendMessage',reply(chat,S[lang][key],topicKeyboard(key,lang)));
  }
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
 const chat=msg.chat.id,lang=await readLanguage(env,chat,language(msg,text)),s=S[lang];
 const key=command.slice(1)==='menu'?'help':command.slice(1);
 if(Object.hasOwn(s,key)&&!(key==='ai'&&text.length>raw.length)){
  await telegram(env,'sendMessage',reply(chat,s[key],topicKeyboard(key,lang)));
  return;
 }
 const q=command==='/ai'?text.slice(raw.length).trim():text.replace(/@superwinsupport_bot/ig,'').trim();
 if(!q)return;
 if(q.length>750){await telegram(env,'sendMessage',reply(chat,s.ai,keyboard(lang)));return;}
 const id=String(chat),now=Date.now(),last=traffic.get(id)||0;
 if(now-last<2000){await telegram(env,'sendMessage',reply(chat,s.slow,keyboard(lang)));return;}
 traffic.set(id,now);if(traffic.size>5000)traffic.clear();
 let answer=null;
 try{answer=await askAI(env,q,lang)}catch{}
 await telegram(env,'sendMessage',reply(chat,answer||s.error,keyboard(lang)));
}
function same(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);
 return n===0;
}
export {commands,keyboard};
async function ensureWebhookAndCommands(env){
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_WEBHOOK_SECRET)return;
 const identity=await telegram(env,'getMe',{});if(identity?.username?.toLowerCase()!=='superwinsupport_bot')throw Error('BOT_IDENTITY_MISMATCH');
 const target='https://superwinn.net/telegram/webhook';
 const info=await telegram(env,'getWebhookInfo',{});
 if(info?.url!==target||info?.max_connections!==64){
  await telegram(env,'setWebhook',{
   url:target,secret_token:env.TELEGRAM_WEBHOOK_SECRET,
   allowed_updates:['message','callback_query'],max_connections:64,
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
    aiConnected:Boolean(env.SUPPORT&&env.TELEGRAM_BRIDGE_SECRET),revision:REVISION,languagePreferences:Boolean(env.BOT_PREFERENCES),navigationButtons:keyboard().inline_keyboard.flat().length},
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
  try{await deliverOnce(update,env);}catch{return new Response('Please retry',{status:503,headers:{'retry-after':'3','cache-control':'no-store'}});}
  return new Response('OK',{headers:{'cache-control':'no-store'}});
 }
};
