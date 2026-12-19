import test from 'node:test';import assert from 'node:assert/strict';import{randomUUID,createHash}from'node:crypto';
import{createSelfDeposits,installSelfDeposits,selfDepositInput}from'../server/self-deposit.mjs';
import{createWalletActivity}from'../server/wallet-activity.mjs';
import{createPromotionControl}from'../server/promotion-control.mjs';
import{createControlCenter}from'../server/control-center.mjs';import{isolatedDatabase}from'../core-owner-spin-20261210/local-db.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
test('official receipt verification, concurrent canonical credit, replay, rollback and Owner scope',async t=>{
 const db=await isolatedDatabase('verified_deposit'),pool=db.pool,errors=[],tokens={},actors=['owner','master_agent','super_agent','agent','sub_agent','player','foreign'];let calls=0,mutate=x=>x,fetchError=false,providerFailure=null;
 await pool.query(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_agent;CREATE SCHEMA sw_bt;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,public_id bigint GENERATED ALWAYS AS IDENTITY(START WITH 100000),username text,name text,role text,status text,parent_id text,created_at timestamptz DEFAULT now()-interval '1 day');
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint NOT NULL DEFAULT 0);
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,amount bigint,kind text,actor text,notes text,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.ledger(transfer_id text REFERENCES sw_rebuild.transfers(id),wallet_id text,delta bigint,PRIMARY KEY(transfer_id,wallet_id));
 CREATE TABLE sw_rebuild.transfer_funding(transfer_id text PRIMARY KEY REFERENCES sw_rebuild.transfers(id),funding text);
 CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.notifications(id text PRIMARY KEY,user_id text,message text);
 CREATE TABLE sw_rebuild.account_limits(user_id text PRIMARY KEY,max_balance bigint);
 CREATE TABLE sw_rebuild.withdrawals(id text PRIMARY KEY,user_id text,status text);
 CREATE TABLE sw_rebuild.used_receipts(reference text PRIMARY KEY,kind text,request_id text);
 CREATE TABLE sw_bt.deposit_reviews(reference text PRIMARY KEY);
 CREATE TABLE sw_agent.commissions(source_id text,agent_id text,amount bigint,settlement_id text,earned_at timestamptz DEFAULT now());
 INSERT INTO sw_rebuild.wallets(id)VALUES('external-clearing'),('house');`);
 for(const[ix,id]of actors.entries()){tokens[id]=(ix+1).toString(16).repeat(64);await pool.query("INSERT INTO sw_rebuild.users(id,username,name,role,status,parent_id)VALUES($1,$1,$1,$2,'active',$3)",[id,id==='owner'?'owner':id==='player'?'player':'agent',id==='foreign'||id==='owner'?null:id==='master_agent'?'owner':id==='super_agent'?'master_agent':id==='agent'?'super_agent':id==='sub_agent'?'agent':'sub_agent']);await pool.query('INSERT INTO sw_rebuild.wallets(id,balance)VALUES($1,1000)',[id]);await pool.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[hash(tokens[id]),id,Date.now()+3600000]);if(['master_agent','super_agent','sub_agent'].includes(id))await pool.query("INSERT INTO sw_rebuild.audit(actor,event,target,details)VALUES('owner','owner_access_change',$1,$2)",[id,{action:'tier',value:id}]);}
 await installSelfDeposits(pool);
 const check=async(url,opts)=>{calls++;assert.equal(url,'https://api.check.et/api/v1/verify');assert.equal(opts.headers.authorization,'Bearer local-test-key');const b=JSON.parse(opts.body);assert.equal(b.account_number,'251999999482');assert.equal(b.require_receiver_match,true);assert.equal(opts.headers['idempotency-key'],b.client_request_id);if(fetchError)throw Error('fixture timeout');if(providerFailure)return Response.json(providerFailure.body,{status:providerFailure.status});return Response.json(mutate({success:true,exists:true,duplicate:false,code:'verified',checks:{receiver:'match'},data:{bank:'telebirr',transaction_number:b.transaction_number,verification_method:'official',receipt:{status:'completed',currency:'ETB',amount:String(b.expected_amount),receiver_account:'0999999482',payer_account:'0911223344',transaction_date:new Date().toISOString()}}}));};
 const handler=createSelfDeposits({pool,env:{SW_SELF_DEPOSIT_CHECK_KEY:'local-test-key'},fetcher:check,onError:e=>errors.push(e)}),consoleHandler=createControlCenter({pool,onError:e=>errors.push(e)});
 function body(amount='100',purpose='player',ref='REF'+randomUUID().replaceAll('-','').slice(0,15)){return{key:randomUUID(),purpose,amount,receipt:'https://transactioninfo.ethiotelecom.et/receipt/'+ref};}
 async function call(actor='player',b,mode='deposit',query=''){const h=mode==='deposit'?handler:consoleHandler;const r=await h(new Request('https://fixture/api/'+(mode==='deposit'?'self-deposit':'control-center')+query,{method:b?'POST':'GET',headers:{cookie:'sw_session='+(tokens[actor]||''),origin:actor==='player'?'https://superwinn.net':'https://agentsystem.superwinn.net','content-type':'application/json'},...(b?{body:JSON.stringify(b)}:{})}));return{status:r.status,data:await r.json()};}
 const balance=async id=>(await pool.query('SELECT balance::text FROM sw_rebuild.wallets WHERE id=$1',[id])).rows[0].balance;
 try{
 await t.test('public destination and exact server role/amount restrictions',async()=>{for(const id of actors){const r=await call(id);assert.equal(r.status,['player','master_agent','super_agent'].includes(id)?200:403,JSON.stringify(r));}assert.equal((await call('missing')).status,401);for(const b of[body('99.99'),body('1000000.01'),body('9999.99','agent'),body('10000000.01','agent'),{...body(),user_id:'foreign'},body('1e4')])assert.throws(()=>selfDepositInput(b));assert.equal(selfDepositInput(body('10000000','agent')).amount,1000000000n);assert.throws(()=>selfDepositInput({...body(),receipt:'https://evil.invalid/receipt/ABCDEF'}));});
 await t.test('concurrent same key credits once and stable network retry does not reverify',async()=>{const b=body(),before=calls;const replies=await Promise.all(Array.from({length:8},()=>call('player',b)));assert(replies.every(r=>r.status===200),JSON.stringify(replies));assert.equal(new Set(replies.map(r=>r.data.transfer_id)).size,1);assert.equal(calls,before+1);assert.equal(await balance('player'),'11000');assert.equal((await call('player',b)).data.replayed,true);assert.equal(calls,before+1);assert.equal((await call('player',{...b,amount:'101'})).status,409);const row=(await pool.query('SELECT sum(delta)::text total,count(*)::int n FROM sw_rebuild.ledger WHERE transfer_id=$1',[replies[0].data.transfer_id])).rows[0];assert.deepEqual(row,{total:'0',n:2});});
 await t.test('receipt is globally consumed across another key, account and original deposit review',async()=>{const ref=(await pool.query('SELECT reference FROM sw_rebuild.used_receipts LIMIT 1')).rows[0].reference;assert.equal((await call('master_agent',body('10000','agent',ref))).status,409);const b=body('10000','agent');await pool.query('INSERT INTO sw_bt.deposit_reviews VALUES($1)',[selfDepositInput(b).reference]);assert.equal((await call('master_agent',b)).status,409);assert.equal(await balance('master_agent'),'1000');});
 await t.test('official amount, recipient, currency, status, date and duplicate must all match',async()=>{const variants=[p=>{p.data.receipt.amount='101';return p;},p=>{p.data.receipt.receiver_account='0911223344';return p;},p=>{p.data.receipt.currency='USD';return p;},p=>{p.data.verification_method='unofficial';return p;},p=>{p.data.receipt.status='pending';return p;},p=>{p.duplicate=true;return p;},p=>{p.data.receipt.transaction_date='2020-01-01';return p;},p=>{p.checks.receiver='unknown';return p;}];for(const f of variants){await pool.query("UPDATE sw_self_deposit.requests SET created_at=now()-interval '2 minutes' WHERE status='pending'");mutate=f;assert.equal((await call('player',body())).status,409);}mutate=x=>x;assert.equal(await balance('player'),'11000');});
 await t.test('timeout retains original key and can recover without a duplicate credit',async()=>{await pool.query("UPDATE sw_self_deposit.requests SET created_at=now()-interval '2 minutes' WHERE status='pending'");const b=body('10000','agent');fetchError=true;assert.equal((await call('super_agent',b)).status,503);fetchError=false;assert.equal((await call('super_agent',b)).status,200);assert.equal(await balance('super_agent'),'1001000');});
 await t.test('ledger failure rolls back wallet and global receipt claim, then same request can recover',async()=>{await pool.query("UPDATE sw_self_deposit.requests SET created_at=now()-interval '2 minutes' WHERE status='pending'");const b=body();await pool.query(`CREATE FUNCTION sw_rebuild.fail_fixture_ledger()RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture';END $$;CREATE TRIGGER fixture_ledger BEFORE INSERT ON sw_rebuild.ledger FOR EACH ROW EXECUTE FUNCTION sw_rebuild.fail_fixture_ledger();`);assert.equal((await call('player',b)).status,503);assert.equal(await balance('player'),'11000');assert.equal((await pool.query('SELECT 1 FROM sw_rebuild.used_receipts WHERE reference=$1',[selfDepositInput(b).reference])).rowCount,0);await pool.query('DROP TRIGGER fixture_ledger ON sw_rebuild.ledger');assert.equal((await call('player',b)).status,200);});
 await t.test('definite receipt rejection persists without claiming it and provider outages remain pending',async()=>{
  const declined=body('10000','agent'),waiting=body('10000','agent');
  const ref=value=>selfDepositInput(value).reference;
  const before=await balance('master_agent');
  providerFailure={status:422,body:{success:false,code:'receiver_mismatch',retryable:false}};
  try{
   const first=await call('master_agent',declined);
   assert.equal(first.status,409);
   assert.equal(first.data.status,'rejected');
   const after=calls;
   assert.deepEqual(await call('master_agent',declined),first);
   assert.equal(calls,after);
   providerFailure={status:503,body:{success:false,code:'provider_unavailable',retryable:true}};
   assert.equal((await call('master_agent',waiting)).status,503);
  }finally{providerFailure=null;}
  const history=(await call('master_agent')).data.history;
  assert.equal(history.find(row=>row.reference===ref(declined)).status,'rejected');
  assert.equal(history.find(row=>row.reference===ref(waiting)).status,'pending');
  assert.equal((await call('super_agent')).data.history.some(row=>row.reference===ref(declined)),false);
  assert.equal(await balance('master_agent'),before);
  assert.equal((await pool.query('SELECT 1 FROM sw_rebuild.used_receipts WHERE reference=$1',[ref(declined)])).rowCount,0);
 });
 await t.test('approved history exposes verified transaction time without payer details',async()=>{
  const history=(await call('super_agent')).data.history;
  const approved=history.find(row=>row.status==='credited');
  assert.ok(approved.reference);
  assert.ok(Number.isFinite(Date.parse(approved.transaction_date)));
  assert.equal(approved.payer_account,undefined);
  assert.equal((await call('agent',body('10000','agent'))).status,403);
  assert.equal((await call('agent',{})).status,403);
  assert.equal((await call('sub_agent',body('10000','agent'))).status,403);
  assert.equal((await call('sub_agent',{})).status,403);
 });
 await t.test('Owner-only controls, idempotent accounting costs and descendant visibility',async()=>{const control={operation:'control',action:'self_deposit_agent',value:false,key:randomUUID()};assert.equal((await call('master_agent',control,'control')).status,403);assert.equal((await call('owner',control,'control')).status,200);assert.equal((await call('owner',control,'control')).data.replayed,true);assert.equal((await call('master_agent',body('10000','agent'))).status,403);assert.equal((await call('agent',body('10000','agent'))).status,403);const r=await call('super_agent',null,'control');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.profit,null);assert.deepEqual(r.data.accounts.map(a=>a.id).sort(),['super_agent','agent','sub_agent','player'].sort());assert(!r.data.accounts.some(a=>a.id==='foreign'));const cost={operation:'expense',amount:'15.25',category:'provider_fee',description:'Isolated invoice',key:randomUUID()};assert.equal((await call('owner',cost,'control')).status,200);assert.equal((await call('owner',cost,'control')).data.replayed,true);const all=await call('owner',null,'control');assert.equal(all.status,200,JSON.stringify(all));assert.equal(all.data.accounts.length,actors.length);assert.equal(all.data.profit.recorded_costs_minor,'1525');assert.equal(all.data.profit.ggr_minor,'0');assert.equal(all.data.profit.net_after_recorded_costs_minor,'-1525');assert.equal(await balance('owner'),'1000');assert.equal((await call('player',null,'control')).status,403);});
 await t.test('configured linked discussion receives only the channel forward and Owner settings override deployment defaults',async()=>{
  const env={SW_PROMOTION_CONTROL_KEY:'private-local-control',SW_TELEGRAM_PROMOTION_CHANNEL:'@FixtureOfficial',SW_TELEGRAM_PROMOTION_GROUP:'-1001234567890',SW_TELEGRAM_DISCUSSION_VIA_CHANNEL:'true'},h=createPromotionControl({pool,env,now:()=>Date.UTC(2026,11,14,15)});
  const pc=async operation=>(await(await h(new Request('https://fixture/internal/promotions',{method:'POST',headers:{authorization:'Bearer private-local-control','content-type':'application/json'},body:JSON.stringify({operation})}))).json());
  const settings=await pc('settings');assert.equal(settings.channel,env.SW_TELEGRAM_PROMOTION_CHANNEL);assert.equal(settings.group,env.SW_TELEGRAM_PROMOTION_GROUP);
  const ownerView=createControlCenter({pool,env});const view=await(await ownerView(new Request('https://fixture/api/control-center?section=controls',{headers:{cookie:'sw_session='+tokens.owner}}))).json();assert.deepEqual(view.telegram,{channel:env.SW_TELEGRAM_PROMOTION_CHANNEL,group:env.SW_TELEGRAM_PROMOTION_GROUP});
  const claims=await pc('claim');assert.deepEqual(claims.deliveries.map(d=>d.chat_id),['@FixtureOfficial']);assert.equal((await pc('claim')).deliveries.length,0);
  assert.equal((await call('owner',{operation:'telegram',channel:'',group:'',key:randomUUID()},'control')).status,200);const cleared=await pc('settings');assert.equal(cleared.channel,'');assert.equal(cleared.group,'');
 });
 await t.test('daily Telegram contact claims are durable, one per day, opt-out preserving and Owner controlled',async()=>{const h=createPromotionControl({pool,env:{SW_PROMOTION_CONTROL_KEY:'private-local-control'},now:()=>Date.UTC(2026,11,14,15)});const pc=async(b,authorized=true)=>{const r=await h(new Request('https://fixture/internal/promotions',{method:'POST',headers:{authorization:authorized?'Bearer private-local-control':'wrong','content-type':'application/json'},body:JSON.stringify(b)}));return{status:r.status,data:await r.json()};};const original=JSON.stringify((await pool.query('SELECT * FROM sw_rebuild.wallets ORDER BY id')).rows);assert.equal((await pc({operation:'settings'},false)).status,401);assert.equal((await pc({operation:'contact',chat_id:'11111'})).status,200);await pc({operation:'contact',chat_id:'22222',enabled:false});await pc({operation:'contact',chat_id:'22222'});const claims=await Promise.all(Array.from({length:4},()=>pc({operation:'claim'})));assert.equal(claims.flatMap(c=>c.data.deliveries).length,1);assert.equal(claims.flatMap(c=>c.data.deliveries)[0].chat_id,'11111');const delivery=claims.flatMap(c=>c.data.deliveries)[0];assert.equal((await pc({operation:'finish',...delivery,status:'SENT',message_id:'123'})).status,200);assert.equal((await pc({operation:'claim'})).data.deliveries.length,0);await call('owner',{operation:'control',action:'daily_promotions',value:false,key:randomUUID()},'control');await pc({operation:'contact',chat_id:'33333'});assert.equal((await pc({operation:'claim'})).data.deliveries.length,0);assert.equal((await pc({operation:'settings'})).data.allowed,false);assert.equal(JSON.stringify((await pool.query('SELECT * FROM sw_rebuild.wallets ORDER BY id')).rows),original);});

 await t.test('Player wallet history contains older payment credits and excludes game movements',async()=>{
  await pool.query(`INSERT INTO sw_rebuild.transfers(id,sender,recipient,amount,kind,actor,notes)
   VALUES('fixture-game','house','player',400,'win','owner',''),
     ('fixture-cashback','house','player',25,'daily_cashback','owner','');
   INSERT INTO sw_rebuild.ledger(transfer_id,wallet_id,delta)
   VALUES('fixture-game','player',400),('fixture-cashback','player',25)`);
  const history=createWalletActivity({pool});
  const request=(actor,query='?scope=wallet')=>new Request('https://fixture/api/csa/activity'+query,{
   headers:{cookie:'sw_session='+tokens[actor]}
  });
  const response=await history(request('player'));assert.equal(response.status,200);
  const {currency,ledger}=await response.json();assert.equal(currency,'ETB');
  assert(ledger.some(row=>row.kind==='telebirr_deposit'));
  assert(ledger.some(row=>row.kind==='daily_cashback'&&row.delta==='25'));
  assert(!ledger.some(row=>row.kind==='win'||row.delta==='1000000'));
  assert.equal((await history(request('agent'))).status,401);
  assert.equal((await history(request('player','?scope=wallet&user=foreign'))).status,400);
 });
 await t.test('Owner allocation policy persists without moving wallet funds',async()=>{
  const control={operation:'profit-policy',percentage:100,key:randomUUID()};
  assert.equal((await call('agent',control,'control')).status,403);
  assert.equal((await call('owner',control,'control')).status,200);
  assert.equal((await call('owner',control,'control')).data.replayed,true);
  assert.equal((await call('owner',{...control,percentage:50},'control')).status,409);
  const view=await call('owner',null,'control','?section=controls');
  assert.equal(view.status,200,JSON.stringify(view));
  assert.equal(view.data.treasury.defense_mode,true);
  assert.equal(view.data.treasury.projected_owner_share_minor,'0');
  assert.equal(await balance('owner'),'1000');
 });
 await t.test('SMS variants and links resolve one unique reference',()=>{
   for(const receipt of ['Transaction number is Abc12345.','Ref: ABC12345','Ref 099999948 https://transactioninfo.ethiotelecom.et/receipt/abc12345','Reference number: ABC12345'])
    assert.equal(selfDepositInput({...body(),receipt}).reference,'ABC12345');
   for(const receipt of ['Ref 099999948','Ref 0999999482','Transaction ID AA121212 Ref: BB121212','https://transactioninfo.ethiotelecom.et/receipt/abc12345 Ref: OTHER999'])
    assert.throws(()=>selfDepositInput({...body(),receipt}));
 });
 await t.test('Owner operations use immutable transfer IDs, single reserve debits and a durable Telegram claim',async()=>{
   await pool.query(`CREATE SCHEMA sw_csa;
     CREATE TABLE sw_csa.transactions(account_id text,transaction_id text,original_transaction_id text,transfer_id text,player_id text,user_id text,game_id text,currency text,result_status text,amount_minor bigint,rollback boolean,created_at timestamptz);
     INSERT INTO sw_csa.transactions VALUES('a','bet',null,'test-bet','alias','player','jet','ETB','OK',1000,false,now()),('a','win',null,'test-win','alias','player','jet','ETB','OK',900,false,now());
     INSERT INTO sw_rebuild.transfers(id,sender,recipient,kind,amount) VALUES('test-bet','player','house','bet',1000),('test-win','house','player','win',900);
     CREATE SCHEMA sw_support;CREATE TABLE sw_support.verified_rounds(user_id text,account_id text,confirmed boolean,voided boolean,bet_minor bigint,win_minor bigint,ended_at timestamptz);
     INSERT INTO sw_support.verified_rounds VALUES('a','a',true,false,10015,0,now()-interval '1 day'),('b','a',true,false,10000,1,now()-interval '1 day'),('c','a',true,false,5000,0,now()-interval '1 day');
     ALTER TABLE sw_rebuild.withdrawals ADD COLUMN created_at timestamptz;
     INSERT INTO sw_rebuild.withdrawals VALUES('test','c','paid',now()-interval '1 day');
     CREATE TABLE sw_support.round_jobs(user_id text,account_id text,status text,unconfirmed_count integer,day date);
     INSERT INTO sw_support.round_jobs SELECT user_id,'a','DONE',0,(ended_at AT TIME ZONE 'Africa/Addis_Ababa')::date FROM sw_support.verified_rounds;
     CREATE TABLE sw_support.cashback_policy(rate_bps integer,activated_at timestamptz);
     INSERT INTO sw_support.cashback_policy VALUES(500,now());
     CREATE TABLE sw_support.cashback_awards(user_id text,account_id text,day date,transfer_id text);`);
   let sent=0;
   const handle=createControlCenter({pool,env:{CSA_KEY_ID:'a',TELEGRAM_BOT_TOKEN:'fixture'},fetcher:async(url,opts)=>{
    assert.equal(JSON.parse(opts.body).chat_id,'@testchannel');sent++;return Response.json({ok:true,result:{message_id:1}});
   }});
   async function ops(b,who='owner',section='operations'){
    const r=await handle(new Request('https://fixture/api/control-center?section='+section,{method:b?'POST':'GET',headers:{cookie:'sw_session='+tokens[who],origin:'https://agentsystem.superwinn.net','content-type':'application/json'},body:b?JSON.stringify(b):undefined}));
    return {status:r.status,...await r.json()};
   }
   const add={key:randomUUID(),operation:'reserve',amount:'1.25',value:true};
   assert.equal((await ops(null,'agent')).status,403);
   assert.equal((await ops(add,'agent')).status,403);
   assert.equal((await ops({...add,amount:'200'})).status,409);
   const results=await Promise.all([ops(add),ops(add)]);
   assert(results.every(v=>v.ok));assert.equal(await balance('owner'),'875');assert.equal(await balance('house'),'125');
   assert.equal((await ops({...add,amount:'1.30'})).status,409);
   const policy={key:randomUUID(),operation:'limits',percentage:90,amount:99,value:true};
   assert.equal((await ops({...policy,amount:101})).status,400);
   assert.equal((await ops(policy)).ok,true);
   const view=await ops();assert.equal(view.paused,1,JSON.stringify(view));assert.equal(view.games[0].day_wins,'900');
   const cashback=await ops(null,'owner','cashback');assert.equal(cashback.due,'500',JSON.stringify(cashback));assert.equal(cashback.eligible,1);
   assert.equal((await ops({key:randomUUID(),operation:'telegram',channel:'@testchannel',group:''})).ok,true);
   const post={operation:'post',description:'fixture',key:randomUUID(),action:'channel',value:'@testchannel'};
   assert.equal((await ops({...post,value:'@others'})).status,400);
   assert.equal((await ops(post)).status,'Sent');assert.equal((await ops(post)).replayed,true);assert.equal(sent,1);
 });
 assert(errors.every(e=>!JSON.stringify(e).includes('local-test-key')));
 }finally{await db.close();}
});
