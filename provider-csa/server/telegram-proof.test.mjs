import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {normalizeEthiopianPhone,validTelegramSecret,privateTelegramMessage,ownTelegramContact,configureTelegram,createTelegramProof,initializeTelegramProof,TELEGRAM_BOT_USERNAME,TELEGRAM_WEBHOOK_PATH,TELEGRAM_LINK_PATH,TELEGRAM_STATUS_PATH} from './telegram-proof.mjs';

const now=()=>Date.UTC(2026,11,4,12,0,0);
const origin='https://superwin-player.apdiy61.workers.dev';
const env={TELEGRAM_BOT_TOKEN:'1000000000:'+('A'.repeat(35)),TELEGRAM_WEBHOOK_SECRET:'Q'.repeat(48)};
const message=(extra={})=>({message_id:1,date:now()/1000,from:{id:123,is_bot:false},chat:{id:123,type:'private'},...extra});
const update=m=>({update_id:10,message:m});
const request=(path,{body={},cookie,secret=env.TELEGRAM_WEBHOOK_SECRET,method='POST',origin:offeredOrigin=origin}={})=>new Request('http://wallet.internal'+path,{method,headers:{'content-type':'application/json','origin':offeredOrigin,...(cookie?{cookie}:{}),...(secret?{'X-Telegram-Bot-Api-Secret-Token':secret}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});
function unusedPool(){
 const pool={calls:0,connect(){this.calls++;throw Error('MUST_NOT_TOUCH_DATABASE');}};
 return pool;
}
test('strict Ethiopian payer phones accept complete domestic/international numbers only',()=>{
 for(const phone of ['0999999138','+251999999138','251999999138','+251 999 999 138'])assert.equal(normalizeEthiopianPhone(phone),'251999999138');
 assert.equal(normalizeEthiopianPhone('0712345678'),'251712345678');
 for(const phone of ['999999138','25199***9138','****9138','0111234567','+1 2125551234','251999999138<script>','',null,251999999138])assert.equal(normalizeEthiopianPhone(phone),'');
});
test('webhook proof requires a configured high entropy secret and exact header',()=>{
 assert.equal(validTelegramSecret('Q'.repeat(48),env.TELEGRAM_WEBHOOK_SECRET),true);
 for(const value of ['',null,'Q'.repeat(47),'Q'.repeat(49),'a'.repeat(300)])assert.equal(validTelegramSecret(value,env.TELEGRAM_WEBHOOK_SECRET),false);
 assert.equal(validTelegramSecret('short','short'),false);
});
test('only current private non-bot messages are admitted',()=>{
 assert.ok(privateTelegramMessage(update(message()),{now}));
 const cases=[
  {chat:{id:123,type:'group'}},{chat:{id:124,type:'private'}},{from:{id:123,is_bot:true}},
  {date:now()/1000-601},{date:now()/1000+61},{forward_origin:{type:'user'}},{via_bot:{id:5}}
 ];
 for(const extra of cases)assert.equal(privateTelegramMessage(update(message(extra)),{now}),null);
 assert.equal(privateTelegramMessage({update_id:'10',message:message()},{now}),null);
 assert.equal(privateTelegramMessage({update_id:1,edited_message:message()},{now}),null);
});
test('a typed or different user contact never becomes ownership proof',()=>{
 const own=message({contact:{user_id:123,phone_number:'+251999999138'}});
 assert.equal(ownTelegramContact(own),'251999999138');
 assert.equal(ownTelegramContact(message({contact:{user_id:124,phone_number:'+251999999138'}})),'');
 assert.equal(ownTelegramContact(message({contact:{phone_number:'+251999999138'}})),'');
 assert.equal(ownTelegramContact(message({contact:{user_id:123,phone_number:'****9138'}})),'');
});
test('missing webhook secret, bad methods and unauthenticated links make no database calls',async()=>{
 const pool=unusedPool(),handler=createTelegramProof({pool,env,now});
 let r=await handler(request(TELEGRAM_WEBHOOK_PATH,{secret:'bad',body:update(message())}));assert.equal(r.status,404);
 r=await handler(request(TELEGRAM_WEBHOOK_PATH,{method:'GET'}));assert.equal(r.status,405);
 r=await handler(request(TELEGRAM_LINK_PATH));assert.equal(r.status,401);
 r=await handler(request(TELEGRAM_LINK_PATH,{origin:'https://attacker.example'}));assert.equal(r.status,403);
 r=await handler(request(TELEGRAM_LINK_PATH,{body:{user_id:'victim',phone:'0999999138'}}));assert.equal(r.status,400);
 r=await handler(request(TELEGRAM_WEBHOOK_PATH,{body:{update_id:1,message:message({chat:{id:-1,type:'group'}})}}));assert.equal(r.status,200);
 assert.equal(pool.calls,0);
});
test('bot configuration validates identity before changing any bot settings',async()=>{
 const methods=[],fetcher=async(url,init)=>{
  methods.push(url.split('/').pop());assert.equal(init.redirect,'error');
  return Response.json({ok:true,result:{is_bot:true,username:'unrelated_bot'}});
 };
 await assert.rejects(configureTelegram(env,{fetcher}),{code:'TELEGRAM_BOT_IDENTITY_MISMATCH'});
 assert.deepEqual(methods,['getMe']);
});
test('configuration sets only this bot, preserves queued updates and verifies webhook readback',async()=>{
 const calls=[],fetcher=async(url,init)=>{
  const method=url.split('/').pop(),body=JSON.parse(init.body);calls.push({method,body});
  return Response.json({ok:true,result:method==='getMe'?{is_bot:true,username:TELEGRAM_BOT_USERNAME}:method==='getWebhookInfo'?{url:origin+'/api/csa'+TELEGRAM_WEBHOOK_PATH.slice(4)}:true});
 };
 const result=await configureTelegram(env,{fetcher});
 assert.equal(result.configured,true);
 assert.equal(result.username,TELEGRAM_BOT_USERNAME);
 assert.equal(calls.find(c=>c.method==='setWebhook').body.drop_pending_updates,false);
 assert.deepEqual(calls.find(c=>c.method==='setWebhook').body.allowed_updates,['message']);
 assert.equal(calls.find(c=>c.method==='setChatMenuButton').body.menu_button.web_app.url,origin+'/en/');
 assert.equal(JSON.stringify(result).includes(env.TELEGRAM_BOT_TOKEN),false);
 assert.equal(JSON.stringify(result).includes(env.TELEGRAM_WEBHOOK_SECRET),false);
});
test('transport failures never expose a bot token in public errors',async()=>{
 const fetcher=async url=>{throw Error('connection failed '+url);};
 const error=await configureTelegram(env,{fetcher}).catch(e=>e);
 assert.equal(error.code,'TELEGRAM_UNAVAILABLE');
 assert.equal(error.message.includes(env.TELEGRAM_BOT_TOKEN),false);
 const pool=unusedPool(),handler=createTelegramProof({pool,env:{},now});
 const r=await handler(request(TELEGRAM_LINK_PATH,{cookie:'sw_session='+'a'.repeat(64)}));
 assert.equal(r.status,503);assert.equal(pool.calls,0);
});

const qaUrl=process.env.TELEGRAM_QA_DATABASE_URL;
test('canonical session, one-time phone proof, replay and identity binding on disposable PostgreSQL',{skip:!qaUrl},async t=>{
 const target=new URL(qaUrl);
 assert.ok(['127.0.0.1','localhost','::1','[::1]'].includes(target.hostname),'QA must use loopback');
 assert.equal(decodeURIComponent(target.pathname.slice(1)),'nextwin_telegram_qa','QA requires its dedicated disposable database');
 const {default:pg}=await import('pg'),pool=new pg.Pool({connectionString:qaUrl,max:6,connectionTimeoutMillis:1000});
 t.after(()=>pool.end());
 // This fixture is unreachable without the explicit guarded QA database URL.
 await pool.query('DROP SCHEMA IF EXISTS sw_deposits CASCADE; DROP SCHEMA IF EXISTS sw_rebuild CASCADE; CREATE SCHEMA sw_rebuild; CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,role text,status text); CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text REFERENCES sw_rebuild.users(id),expires bigint)');
 await initializeTelegramProof(pool);
 const a='a'.repeat(64),b='b'.repeat(64),owner='c'.repeat(64),hash=s=>createHash('sha256').update(s).digest('hex');
 await pool.query("INSERT INTO sw_rebuild.users VALUES('player-a','player','active'),('player-b','player','active'),('owner','owner','active')");
 await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3),($4,$5,$3),($6,$7,$3)',[hash(a),'player-a',now()+3600000,b,'player-b',owner,'owner']);
 const sent=[],fetcher=async(url,init)=>{sent.push({method:url.split('/').pop(),body:JSON.parse(init.body)});return Response.json({ok:true,result:{message_id:sent.length}});};
 const handler=createTelegramProof({pool,env,fetcher,now}),cookies={a:'sw_session='+a,b:'sw_session='+b,owner:'sw_session='+owner};
 const link=async cookie=>{
  const r=await handler(request(TELEGRAM_LINK_PATH,{cookie}));assert.equal(r.status,200);
  const data=await r.json(),nonce=new URL(data.url).searchParams.get('start').slice('verify_'.length);
  assert.match(nonce,/^[A-Za-z0-9_-]{43}$/);return{nonce,data};
 };
 const webhook=async(updateId,m)=>{
  const r=await handler(request(TELEGRAM_WEBHOOK_PATH,{body:{update_id:updateId,message:m}}));assert.equal(r.status,200);return r.json();
 };
 await t.test('owner and inactive/expired sessions are excluded',async()=>{
  let r=await handler(request(TELEGRAM_LINK_PATH,{cookie:cookies.owner}));assert.equal(r.status,401);
  await pool.query("UPDATE sw_rebuild.users SET status='blocked' WHERE id='player-b'");
  r=await handler(request(TELEGRAM_LINK_PATH,{cookie:cookies.b}));assert.equal(r.status,401);
  await pool.query("UPDATE sw_rebuild.users SET status='active' WHERE id='player-b'");
 });
 let first;
 await t.test('link nonce is hashed and cannot be used with another Telegram account',async()=>{
  first=await link(cookies.a);
  const rows=await pool.query("SELECT token_hash,user_id FROM sw_deposits.telegram_links WHERE user_id='player-a'");
  assert.equal(rows.rows[0].token_hash,hash(first.nonce));
  assert.equal(JSON.stringify(rows.rows).includes(first.nonce),false);
  await webhook(100,message({text:'/start verify_'+first.nonce}));
  await webhook(101,message({from:{id:456,is_bot:false},chat:{id:456,type:'private'},text:'/start verify_'+first.nonce}));
  const bound=await pool.query('SELECT telegram_user_id FROM sw_deposits.telegram_links WHERE token_hash=$1',[hash(first.nonce)]);
  assert.equal(bound.rows[0].telegram_user_id,'123');
 });
 await t.test('forged contacts and replayed updates never grant a proof',async()=>{
  await webhook(102,message({contact:{user_id:456,phone_number:'+251999999138'}}));
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM sw_deposits.verified_payers')).rows[0].count,0);
  const result=await webhook(102,message({contact:{user_id:123,phone_number:'+251999999138'}}));
  assert.equal(result.replayed,true);
  assert.equal((await pool.query('SELECT count(*)::int AS count FROM sw_deposits.verified_payers')).rows[0].count,0);
 });
 await t.test('own contact writes exactly one proof and consumes link',async()=>{
  await webhook(103,message({contact:{user_id:123,phone_number:'+251999999138'}}));
  await webhook(103,message({contact:{user_id:123,phone_number:'+251999999138'}}));
  const proof=await pool.query('SELECT user_id,phone,telegram_user_id FROM sw_deposits.verified_payers');
  assert.deepEqual(proof.rows,[{user_id:'player-a',phone:'251999999138',telegram_user_id:'123'}]);
  const stored=await pool.query('SELECT consumed_at FROM sw_deposits.telegram_links WHERE token_hash=$1',[hash(first.nonce)]);
  assert.ok(stored.rows[0].consumed_at);
  const status=await handler(request(TELEGRAM_STATUS_PATH,{cookie:cookies.a,method:'GET'}));
  assert.equal((await status.json()).verified,true);
  assert.equal(sent.filter(m=>m.body.text.startsWith('Your own payment phone')).length,1);
 });
 await t.test('another player cannot steal or reassign the existing phone or Telegram identity',async()=>{
  const second=await link(cookies.b);
  await webhook(104,message({text:'/start verify_'+second.nonce}));
  await webhook(105,message({contact:{user_id:123,phone_number:'+251999999138'}}));
  const proof=await pool.query('SELECT user_id,phone,telegram_user_id FROM sw_deposits.verified_payers');
  assert.deepEqual(proof.rows,[{user_id:'player-a',phone:'251999999138',telegram_user_id:'123'}]);
 });
 await t.test('creating a new link invalidates prior pending links and does not move funds',async()=>{
  const second=await link(cookies.b),third=await link(cookies.b);
  await webhook(106,message({from:{id:456,is_bot:false},chat:{id:456,type:'private'},text:'/start verify_'+second.nonce}));
  await webhook(107,message({from:{id:456,is_bot:false},chat:{id:456,type:'private'},contact:{user_id:456,phone_number:'+251986227776'}}));
  assert.equal((await pool.query("SELECT count(*)::int AS count FROM sw_deposits.verified_payers WHERE user_id='player-b'")).rows[0].count,0);
  await webhook(108,message({from:{id:456,is_bot:false},chat:{id:456,type:'private'},text:'/start verify_'+third.nonce}));
  await webhook(109,message({from:{id:456,is_bot:false},chat:{id:456,type:'private'},contact:{user_id:456,phone_number:'+251986227776'}}));
  assert.equal((await pool.query("SELECT phone FROM sw_deposits.verified_payers WHERE user_id='player-b'")).rows[0].phone,'251986227776');
  const relations=await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema='sw_rebuild' ORDER BY table_name");
  assert.deepEqual(relations.rows.map(r=>r.table_name),['sessions','users']);
 });
});
