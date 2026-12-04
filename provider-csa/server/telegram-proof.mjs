import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';

export const TELEGRAM_BOT_USERNAME='NEXTwinbet_both_24_7_bot';
export const TELEGRAM_LINK_PATH='/api/deposits/telegram/link';
export const TELEGRAM_STATUS_PATH='/api/deposits/telegram/status';
export const TELEGRAM_WEBHOOK_PATH='/api/deposits/telegram/webhook';
export const TELEGRAM_LINK_TTL_MS=10*60*1000;
const PUBLIC_ORIGIN='https://superwin-player.apdiy61.workers.dev';
const ORIGINS=new Set([PUBLIC_ORIGIN,'https://superwinn.net','https://www.superwinn.net','https://play.superwinn.net']);
const hash=value=>createHash('sha256').update(value).digest('hex');
const fail=(code,status=400)=>{throw Object.assign(Error(code),{code,status});};
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});
const id=value=>Number.isSafeInteger(value)&&value>0?String(value):null;
const TOKEN=/^[A-Za-z0-9_-]{43}$/;

export const TELEGRAM_PROOF_SCHEMA=String.raw`
CREATE SCHEMA IF NOT EXISTS sw_deposits;
CREATE TABLE IF NOT EXISTS sw_deposits.verified_payers(
 user_id text PRIMARY KEY,
 phone text NOT NULL UNIQUE CHECK(phone ~ '^251[79][0-9]{8}$'),
 telegram_user_id text NOT NULL UNIQUE,
 verified_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS sw_deposits.telegram_links(
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 user_id text NOT NULL,
 telegram_user_id text,
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz,
 revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS telegram_links_user_idx ON sw_deposits.telegram_links(user_id);
CREATE INDEX IF NOT EXISTS telegram_links_pending_idx ON sw_deposits.telegram_links(telegram_user_id,expires_at);
CREATE TABLE IF NOT EXISTS sw_deposits.telegram_updates(
 update_id bigint PRIMARY KEY,
 received_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS sw_deposits.telegram_outbox(
 id text PRIMARY KEY,
 update_id bigint NOT NULL REFERENCES sw_deposits.telegram_updates(update_id),
 chat_id text NOT NULL,
 message_text text NOT NULL,
 reply_markup jsonb,
 sent_at timestamptz
);`;

export async function initializeTelegramProof(pool){await pool.query(TELEGRAM_PROOF_SCHEMA);}

export function normalizeEthiopianPhone(value){
 if(typeof value!=='string'||value.length>40||!/^\+?[0-9 ()-]+$/.test(value.trim()))return '';
 let digits=value.replace(/\D/g,'');
 if(/^0[79]\d{8}$/.test(digits))digits='251'+digits.slice(1);
 return /^251[79]\d{8}$/.test(digits)?digits:'';
}
export function validTelegramSecret(offered,expected){
 if(typeof expected!=='string'||!/^[A-Za-z0-9_-]{32,256}$/.test(expected)||typeof offered!=='string'||offered.length>256)return false;
 const a=Buffer.from(hash(offered),'hex'),b=Buffer.from(hash(expected),'hex');
 return timingSafeEqual(a,b);
}
export function privateTelegramMessage(update,{now=Date.now}={}){
 if(!update||!Number.isSafeInteger(update.update_id)||update.update_id<0)return null;
 const m=update.message;
 if(!m||m.chat?.type!=='private'||!id(m.from?.id)||id(m.from.id)!==id(m.chat.id)||m.from.is_bot!==false)return null;
 if(m.forward_origin||m.forward_from||m.forward_date||m.via_bot)return null;
 if(!Number.isSafeInteger(m.date)||m.date*1000<now()-TELEGRAM_LINK_TTL_MS||m.date*1000>now()+60000)return null;
 return m;
}
export function ownTelegramContact(message){
 if(!message?.contact||id(message.from?.id)!==id(message.contact.user_id)||id(message.from?.id)!==id(message.chat?.id))return '';
 return normalizeEthiopianPhone(message.contact.phone_number);
}
function publicOrigin(env){
 const offered=env.DEPOSIT_PUBLIC_ORIGIN||PUBLIC_ORIGIN;
 let url;try{url=new URL(offered);}catch{fail('TELEGRAM_PUBLIC_ORIGIN_INVALID',503);}
 if(!ORIGINS.has(url.origin)||url.href!==url.origin+'/')fail('TELEGRAM_PUBLIC_ORIGIN_INVALID',503);
 return url.origin;
}
function configured(env){
 return typeof env.TELEGRAM_BOT_TOKEN==='string'&&/^\d+:[A-Za-z0-9_-]{30,}$/.test(env.TELEGRAM_BOT_TOKEN)&&validTelegramSecret(env.TELEGRAM_WEBHOOK_SECRET,env.TELEGRAM_WEBHOOK_SECRET);
}
async function telegramCall(env,method,body,{fetcher=fetch}={}){
 if(!configured(env))fail('TELEGRAM_NOT_CONFIGURED',503);
 let response,payload;
 try{
  response=await fetcher('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/'+method,{
   method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body||{}),
   redirect:'error',signal:AbortSignal.timeout(6000)
  });
  if(Number(response.headers.get('content-length')||0)>131072)fail('TELEGRAM_RESPONSE_INVALID',502);
  const reader=response.body?.getReader();if(!reader)fail('TELEGRAM_RESPONSE_INVALID',502);
  const chunks=[];let length=0;
  try{while(true){const{done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>131072){await reader.cancel();fail('TELEGRAM_RESPONSE_INVALID',502);}chunks.push(value);}}
  finally{reader.releaseLock();}
  payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{fail('TELEGRAM_UNAVAILABLE',502);}
 if(!response.ok||payload?.ok!==true)fail('TELEGRAM_REQUEST_REJECTED',502);
 return payload.result;
}
export async function configureTelegram(env,{fetcher=fetch}={}){
 const origin=publicOrigin(env),bot=await telegramCall(env,'getMe',{}, {fetcher});
 if(bot?.is_bot!==true||typeof bot.username!=='string'||bot.username.toLowerCase()!==TELEGRAM_BOT_USERNAME.toLowerCase())fail('TELEGRAM_BOT_IDENTITY_MISMATCH',409);
 const webhook=origin+'/api/csa'+TELEGRAM_WEBHOOK_PATH.slice(4);
 await telegramCall(env,'setMyDescription',{description:'Nextwin: open your account and verify your own payment phone securely. Deposits are credited only after payment verification.'},{fetcher});
 await telegramCall(env,'setMyShortDescription',{short_description:'Nextwin account access and payment phone verification.'},{fetcher});
 await telegramCall(env,'setChatMenuButton',{menu_button:{type:'web_app',text:'Open Nextwin',web_app:{url:origin+'/en/'}}},{fetcher});
 await telegramCall(env,'setWebhook',{url:webhook,secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message'],drop_pending_updates:false,max_connections:8},{fetcher});
 const info=await telegramCall(env,'getWebhookInfo',{}, {fetcher});
 if(info?.url!==webhook)fail('TELEGRAM_WEBHOOK_NOT_CONFIRMED',502);
 return {configured:true,username:TELEGRAM_BOT_USERNAME,url:'https://t.me/'+TELEGRAM_BOT_USERNAME,webhook};
}
async function boundedJson(request,limit){
 const reader=request.body?.getReader();if(!reader)fail('INVALID_JSON');
 let length=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>limit){await reader.cancel();fail('BODY_TOO_LARGE',413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('INVALID_JSON');}
}
async function transaction(pool,work){
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  await client.query("SET LOCAL lock_timeout='1500ms'");
  await client.query("SET LOCAL statement_timeout='4000ms'");
  const result=await work(client);await client.query('COMMIT');return result;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally{client.release();}
}
export async function authenticateTelegramPlayer(client,request,now=Date.now){
 const token=request.headers.get('cookie')?.match(/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)fail('PLAYER_LOGIN_REQUIRED',401);
 const result=await client.query("SELECT u.id,u.role,u.status FROM sw_rebuild.sessions s JOIN sw_rebuild.users u ON u.id=s.user_id WHERE s.token=ANY($1::text[]) AND s.expires>$2 FOR SHARE OF s,u",[[token,hash(token)],now()]);
 if(result.rowCount!==1||result.rows[0].role!=='player'||result.rows[0].status!=='active')fail('ACTIVE_PLAYER_SESSION_REQUIRED',401);
 return String(result.rows[0].id);
}
async function queueReply(client,updateId,chatId,text,replyMarkup=null){
 await client.query("INSERT INTO sw_deposits.telegram_outbox(id,update_id,chat_id,message_text,reply_markup) VALUES($1,$2,$3,$4,$5::jsonb) ON CONFLICT(id) DO NOTHING",
  ['telegram-reply:'+updateId,String(updateId),chatId,text,replyMarkup?JSON.stringify(replyMarkup):null]);
}
async function processUpdate(client,update,message,{now,origin}){
 const updateId=update.update_id,tg=id(message.from.id),created=new Date(now());
 const inserted=await client.query('INSERT INTO sw_deposits.telegram_updates(update_id,received_at) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING update_id',[String(updateId),created]);
 if(!inserted.rowCount)return {replayed:true};
 const text=typeof message.text==='string'?message.text:'',start=text.match(/^\/start(?:@NEXTwinbet_both_24_7_bot)?\s+verify_([A-Za-z0-9_-]{43})$/i);
 if(start){
  const tokenHash=hash(start[1]);
  const found=await client.query('SELECT token_hash,user_id,telegram_user_id,created_at,expires_at,consumed_at,revoked_at FROM sw_deposits.telegram_links WHERE token_hash=$1 FOR UPDATE',[tokenHash]);
  const link=found.rows[0];
  if(!link||link.consumed_at||link.revoked_at||new Date(link.expires_at).getTime()<=now()||message.date*1000+1000<new Date(link.created_at).getTime()||(link.telegram_user_id&&link.telegram_user_id!==tg)){
   await queueReply(client,updateId,tg,'This verification link is invalid or expired. Open Deposit on the website and create a new link.');return {accepted:false};
  }
  const user=await client.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role='player' AND status='active' FOR SHARE",[link.user_id]);
  if(user.rowCount!==1)return {accepted:false};
  await client.query('UPDATE sw_deposits.telegram_links SET revoked_at=$1 WHERE telegram_user_id=$2 AND token_hash<>$3 AND consumed_at IS NULL AND revoked_at IS NULL',[created,tg,tokenHash]);
  await client.query('UPDATE sw_deposits.telegram_links SET telegram_user_id=$1 WHERE token_hash=$2',[tg,tokenHash]);
  await queueReply(client,updateId,tg,'Share your own phone number using the button below to verify the payment phone for this account.',{
   keyboard:[[{text:'Share my own phone',request_contact:true}]],resize_keyboard:true,one_time_keyboard:true
  });
  return {accepted:true};
 }
 if(message.contact){
  const phone=ownTelegramContact(message);
  if(!phone){await queueReply(client,updateId,tg,'Use the Share my own phone button. Forwarded or other people’s contacts cannot verify your account.');return {accepted:false};}
  const found=await client.query('SELECT token_hash,user_id,created_at,expires_at FROM sw_deposits.telegram_links WHERE telegram_user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>$2 ORDER BY created_at DESC LIMIT 2 FOR UPDATE',[tg,created]);
  if(found.rowCount!==1){await queueReply(client,updateId,tg,'Open Deposit on the website and start a fresh verification link first.');return {accepted:false};}
  const link=found.rows[0];
  if(message.date*1000+1000<new Date(link.created_at).getTime())return {accepted:false};
  const user=await client.query("SELECT id FROM sw_rebuild.users WHERE id=$1 AND role='player' AND status='active' FOR SHARE",[link.user_id]);
  if(user.rowCount!==1)return {accepted:false};
  // Serialize identities before checking uniqueness; no phone/Telegram identity
  // can silently move from one authenticated player to another.
  for(const lock of ['phone:'+phone,'telegram:'+tg,'user:'+link.user_id].sort())await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['nextwin-proof:'+lock]);
  const old=await client.query('SELECT user_id,phone,telegram_user_id FROM sw_deposits.verified_payers WHERE user_id=$1 OR phone=$2 OR telegram_user_id=$3 FOR UPDATE',[link.user_id,phone,tg]);
  if(old.rows.some(row=>row.user_id!==link.user_id||row.phone!==phone||row.telegram_user_id!==tg)){
   await client.query('UPDATE sw_deposits.telegram_links SET revoked_at=$1 WHERE token_hash=$2',[created,link.token_hash]);
   await queueReply(client,updateId,tg,'This phone or Telegram account is already linked. No account binding was changed.');return {accepted:false};
  }
  await client.query('INSERT INTO sw_deposits.verified_payers(user_id,phone,telegram_user_id,verified_at) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET verified_at=excluded.verified_at',[link.user_id,phone,tg,created]);
  await client.query('UPDATE sw_deposits.telegram_links SET consumed_at=$1 WHERE token_hash=$2',[created,link.token_hash]);
  await queueReply(client,updateId,tg,'Your own payment phone is verified. Return to Deposit on the website. Payment receipts still need independent verification.',{remove_keyboard:true});
  return {accepted:true,verified:true};
 }
 if(/^\/start(?:@NEXTwinbet_both_24_7_bot)?$/.test(text))await queueReply(client,updateId,tg,'Open your existing Nextwin account. To verify a payment phone, begin from Deposit on the website.',{inline_keyboard:[[{text:'Open Nextwin',url:origin+'/en/'}]]});
 return {accepted:false};
}
async function deliverReply(pool,env,updateId,fetcher){
 // Advisory lock prevents simultaneous webhook retries from sending this reply
 // twice. A network acknowledgement loss can replay a harmless reply; proof
 // creation itself is committed once before any Telegram message is sent.
 return transaction(pool,async client=>{
  const lock=await client.query('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',['nextwin-reply:'+updateId]);
  if(lock.rows[0]?.locked!==true)return;
  const found=await client.query('SELECT id,chat_id,message_text,reply_markup FROM sw_deposits.telegram_outbox WHERE update_id=$1 AND sent_at IS NULL FOR UPDATE',[String(updateId)]);
  for(const row of found.rows){
   await telegramCall(env,'sendMessage',{chat_id:row.chat_id,text:row.message_text,...(row.reply_markup?{reply_markup:row.reply_markup}:{})},{fetcher});
   await client.query('UPDATE sw_deposits.telegram_outbox SET sent_at=now() WHERE id=$1',[row.id]);
  }
 });
}
export function createTelegramProof({pool,env=process.env,fetcher=fetch,now=Date.now}={}){
 if(!pool?.connect)fail('TELEGRAM_POOL_REQUIRED',503);
 return async request=>{
  const path=new URL(request.url).pathname;
  if(![TELEGRAM_LINK_PATH,TELEGRAM_STATUS_PATH,TELEGRAM_WEBHOOK_PATH].includes(path))return null;
  try{
   if(path===TELEGRAM_WEBHOOK_PATH){
    if(request.method!=='POST')return json({error:'METHOD_NOT_ALLOWED'},405);
    if(!configured(env)||!validTelegramSecret(request.headers.get('X-Telegram-Bot-Api-Secret-Token'),env.TELEGRAM_WEBHOOK_SECRET))return json({error:'NOT_FOUND'},404);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return json({error:'JSON_REQUIRED'},415);
    const update=await boundedJson(request,16384),message=privateTelegramMessage(update,{now});
    if(!message)return json({ok:true});
    const result=await transaction(pool,client=>processUpdate(client,update,message,{now,origin:publicOrigin(env)}));
    try{await deliverReply(pool,env,update.update_id,fetcher);}catch{return json({error:'TELEGRAM_REPLY_PENDING'},503);}
    return json({ok:true,...(result.replayed?{replayed:true}:{})});
   }
   if((path===TELEGRAM_LINK_PATH&&request.method!=='POST')||(path===TELEGRAM_STATUS_PATH&&request.method!=='GET'))return json({error:'METHOD_NOT_ALLOWED'},405);
   if(path===TELEGRAM_LINK_PATH){
    if(!ORIGINS.has(request.headers.get('origin')))fail('INVALID_ORIGIN',403);
    if(!configured(env))fail('TELEGRAM_NOT_CONFIGURED',503);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail('JSON_REQUIRED',415);
    const body=await boundedJson(request,1024);
    if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length)fail('INVALID_LINK_REQUEST');
   }
   if(!/(?:^|;\s*)sw_session=([a-f0-9]{64})(?:;|$)/.test(request.headers.get('cookie')||''))fail('PLAYER_LOGIN_REQUIRED',401);
   return await transaction(pool,async client=>{
    const userId=await authenticateTelegramPlayer(client,request,now);
    if(path===TELEGRAM_STATUS_PATH){
     const proof=await client.query('SELECT phone,verified_at FROM sw_deposits.verified_payers WHERE user_id=$1',[userId]);
     return json({configured:configured(env),verified:proof.rowCount===1,...(proof.rowCount?{phone:proof.rows[0].phone,verified_at:proof.rows[0].verified_at}:{})});
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['nextwin-proof-link:'+userId]);
    const created=new Date(now()),recent=await client.query('SELECT count(*)::int AS count FROM sw_deposits.telegram_links WHERE user_id=$1 AND created_at>$2',[userId,new Date(now()-60000)]);
    if(recent.rows[0].count>=5)fail('VERIFY_LINK_RATE_LIMIT',429);
    await client.query('UPDATE sw_deposits.telegram_links SET revoked_at=$1 WHERE user_id=$2 AND consumed_at IS NULL AND revoked_at IS NULL',[created,userId]);
    const nonce=randomBytes(32).toString('base64url');
    if(!TOKEN.test(nonce))fail('VERIFY_LINK_UNAVAILABLE',503);
    const expires=new Date(now()+TELEGRAM_LINK_TTL_MS);
    await client.query('INSERT INTO sw_deposits.telegram_links(token_hash,user_id,created_at,expires_at) VALUES($1,$2,$3,$4)',[hash(nonce),userId,created,expires]);
    return json({url:'https://t.me/'+TELEGRAM_BOT_USERNAME+'?start=verify_'+nonce,expires_at:expires.toISOString()});
   });
  }catch(error){return json({error:error.status?error.code:'TELEGRAM_VERIFICATION_UNAVAILABLE'},error.status||503);}
 };
}
