import test from 'node:test';import assert from 'node:assert/strict';import{randomUUID,createHash}from'node:crypto';
import{createOwnerManagement}from'../server/owner-management.mjs';import{isolatedDatabase}from'../core-owner-spin-20261210/local-db.mjs';
const tokens={owner:'a'.repeat(64),agent:'b'.repeat(64),player:'c'.repeat(64)},hash=s=>createHash('sha256').update(s).digest('hex');
test('Owner management uses real PostgreSQL with unchanged canonical money and unrelated accounts',async t=>{
 const db=await isolatedDatabase('management'),p=db.pool,errors=[];const handle=createOwnerManagement({pool:p,env:{CSA_SECRET:'isolated-management-test-secret',CSA_KEY_ID:'fixture'},onError:e=>errors.push(e)});
 await p.query(`CREATE SCHEMA sw_rebuild;CREATE SCHEMA sw_csa;CREATE SCHEMA sw_bt;
 CREATE TABLE sw_rebuild.users(id text PRIMARY KEY,public_id bigint UNIQUE,username text,name text,role text,status text,parent_id text,address text,phone text,country text,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.sessions(token text PRIMARY KEY,user_id text,expires bigint);
 CREATE TABLE sw_rebuild.credit_facilities(user_id text PRIMARY KEY,capacity bigint,outstanding bigint);
 CREATE TABLE sw_rebuild.wallets(id text PRIMARY KEY,balance bigint);
 CREATE TABLE sw_rebuild.agent_payment_settings(user_id text PRIMARY KEY,value jsonb);
 CREATE TABLE sw_rebuild.audit(id bigserial PRIMARY KEY,actor text,event text,target text,details jsonb,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.transfers(id text PRIMARY KEY,sender text,recipient text,actor text,amount bigint,kind text,notes text,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_rebuild.ledger(id bigint,delta bigint,transfer_id text,wallet_id text);
 CREATE TABLE sw_rebuild.deposits(id text,user_id text,amount bigint,status text,review_state text,created_at timestamptz DEFAULT now(),verified_at timestamptz,reason text);
 CREATE TABLE sw_rebuild.withdrawals(id text,user_id text,agent_id text,paid_by text,amount bigint,status text,method text,created_at timestamptz DEFAULT now());
 CREATE TABLE sw_bt.deposit_reviews(deposit_id text,reviewed_by text,transfer_id text,bank text,closed_at timestamptz);
 CREATE TABLE sw_bt.staff(user_id text,can_review boolean,can_withdraw boolean);
 CREATE TABLE sw_csa.transactions(account_id text,transaction_id text,original_transaction_id text,user_id text,player_id text,transfer_id text,amount_minor bigint,currency text,movement_type text,result_status text,rollback boolean,game_id text,round_id text,created_at timestamptz DEFAULT now());
 INSERT INTO sw_rebuild.users(id,public_id,username,name,role,status,parent_id)VALUES('owner',100002,'lacaso','Owner','owner','active',null),('agent',100010,'agent_one','Agent One','agent','active','owner'),('player',100020,'251911000000','Player','player','active','agent'),('second',100030,'agent_two','Agent Two','agent','active','owner');
 INSERT INTO sw_rebuild.wallets VALUES('owner',100000),('agent',2000),('player',3000),('second',4000);
 INSERT INTO sw_rebuild.ledger(id,delta) VALUES(1,-5000),(2,2000),(3,3000);
 INSERT INTO sw_rebuild.transfers(id,sender,recipient,actor,amount,kind)VALUES('d1','agent','player','agent',100,'agent_transfer'),('d2','second','player','second',200,'agent_transfer'),('w1','escrow','agent','agent',50,'agent_cash_withdrawal');
 INSERT INTO sw_rebuild.withdrawals VALUES('pending','player','second',null,50,'pending','agent',now());
 INSERT INTO sw_rebuild.deposits(id,user_id,amount,status,review_state) VALUES('review','player',100,'pending','VERIFIED');
 INSERT INTO sw_rebuild.agent_payment_settings VALUES('agent','{"address":"Agent office","api_key":"secret-never-return"}');
 INSERT INTO sw_csa.transactions(account_id,transaction_id,user_id,player_id,amount_minor,currency,movement_type,result_status,rollback,game_id,round_id,created_at)VALUES('fixture','bet-r1','player','provider-player',100,'ETB','debit','OK',false,'g1','r1',now()),('fixture','bet-r2','player','provider-player',100,'ETB','debit','OK',false,'g1','r2',now()-interval '2 days');
 INSERT INTO sw_rebuild.audit(actor,event,target,details)VALUES('owner','private_setting','owner','{"token":"must-never-be-returned"}');`);
 for(const [who,token]of Object.entries(tokens))await p.query('INSERT INTO sw_rebuild.sessions VALUES($1,$2,$3)',[hash(token),who,Date.now()+3600000]);
 const finance=async()=>JSON.stringify({wallets:(await p.query('SELECT * FROM sw_rebuild.wallets ORDER BY id')).rows,ledger:(await p.query('SELECT * FROM sw_rebuild.ledger ORDER BY id')).rows,transfers:(await p.query('SELECT * FROM sw_rebuild.transfers ORDER BY id')).rows});const before=await finance();
 const call=async(path,{who='owner',body,origin='https://agentsystem.superwinn.net',method=body?'POST':'GET'}={})=>{const r=await handle(new Request('https://fixture/api/owner/'+path,{method,headers:{cookie:'sw_session='+(tokens[who]||''),origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return{status:r.status,data:await r.json(),headers:r.headers};};
 const input=(action='status',value='blocked')=>({action,value,user_id:'agent',confirmed:true,confirm_username:'agent_one',reason:'Owner selected this account',request_id:randomUUID()});
 try{
 await t.test('all private routes require an active Owner and never leak credentials',async()=>{for(const path of['directory','summary','payment-history','audit','transactions','performance','payment-records']){for(const who of['agent','player','guest'])assert.equal((await call(path,{who})).status,who==='guest'?401:403);}const a=await call('audit');assert.equal(a.status,200);assert(!JSON.stringify(a.data).includes('must-never-be-returned'));assert.equal(a.headers.get('cache-control'),'private, no-store');});
 await t.test('global directory searches beyond 500 original users, cursor is stable and grants are exact',async()=>{await p.query("INSERT INTO sw_rebuild.users(id,public_id,username,name,role,status,parent_id) SELECT 'extra-'||i,200000+i,'extra_'||i,'Extra','agent','active','owner' FROM generate_series(1,510)i");await p.query("INSERT INTO sw_bt.staff VALUES('extra-510',true,false)");const found=await call('directory?role=staff&q=extra_510');assert.equal(found.status,200);assert.equal(found.data.accounts[0].id,'extra-510');assert.equal(found.data.accounts[0].can_review,true);assert.equal(found.data.accounts[0].can_withdraw,false);assert.equal((await call('directory?user_id=extra-510')).data.accounts.length,1);assert(!JSON.stringify((await call('directory?q=agent_one')).data).includes('secret-never-return'));assert(!JSON.stringify((await call('payment-history')).data).includes('secret-never-return'));const first=(await call('directory')).data,second=(await call('directory?after='+first.next)).data;assert.equal(first.accounts.length,100);assert(!second.accounts.some(a=>first.accounts.some(b=>a.id===b.id)));assert.equal((await call('directory?role=owner')).status,400);assert.equal((await call('directory?role=agent&role=player')).status,400);});
 await t.test('Owner history sees both Agents and correct target filter',async()=>{const all=await call('payment-history');assert.equal(all.status,200);assert.equal(all.data.deposits.length,3);assert.equal(all.data.withdrawals[0].agent_username,'agent_two');const scoped=await call('payment-history?user_id=agent');assert.equal(scoped.data.deposits.length,1);assert.equal(scoped.data.withdrawals.length,0);});
 await t.test('summary counts actual registrations, valid sessions and distinct active days',async()=>{const r=await call('summary');assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.counts.players,1);assert.equal(r.data.counts.signed_in,1);assert.equal(r.data.activity.returning_players,1);assert.equal(r.data.activity.regular_players,0);assert.equal(r.data.pending.find(p=>p.type==='withdrawal').count,'1');});
 await t.test('twelve concurrent retries block only the chosen Agent and audit once',async()=>{const b=input(),r=await Promise.all(Array.from({length:12},()=>call('access',{body:b})));assert(r.every(r=>r.status===200));assert.equal(r.filter(r=>!r.data.replayed).length,1);const rows=(await p.query("SELECT id,status FROM sw_rebuild.users WHERE id IN('owner','agent','player','second') ORDER BY id")).rows;assert.equal(rows.find(r=>r.id==='agent').status,'blocked');assert(rows.filter(r=>r.id!=='agent').every(r=>r.status==='active'));assert.equal((await p.query('SELECT count(*)::int n FROM sw_rebuild.sessions')).rows[0].n,3);assert.equal((await call('access',{body:{...b,value:'disabled'}})).status,409);assert.equal(await finance(),before);});
 await t.test('tier edits retain the base Agent role and current permissions',async()=>{assert.equal((await call('access',{body:input('tier','master_agent')})).status,200);const row=(await call('directory?q=agent_one')).data.accounts[0];assert.equal(row.tier,'master_agent');assert.equal(row.role,'agent');assert.equal((await call('access',{body:{...input('tier','super_agent'),user_id:'player',confirm_username:'251911000000'}})).status,409);assert.equal(await finance(),before);});
 await t.test('cross-site, unconfirmed, Owner-target and Agent initiated edits are denied',async()=>{assert.equal((await call('access',{body:input(),origin:'https://foreign.invalid'})).status,403);assert.equal((await call('access',{body:{...input(),confirmed:false}})).status,400);assert.equal((await call('access',{body:{...input(),user_id:'owner',confirm_username:'lacaso'}})).status,403);assert.equal((await call('access',{body:input(),who:'agent'})).status,403);assert.equal((await call('access',{body:{...input(),permissions:{all:true}}})).status,400);assert.equal(await finance(),before);});

 await t.test('complete payment reports paginate beyond 500 without games, pending money or duplicate bank receipts',async()=>{
  await p.query(`INSERT INTO sw_rebuild.transfers(id,sender,recipient,actor,amount,kind,created_at) SELECT 'bulk-'||lpad(i::text,4,'0'),'agent','player','agent',100,'agent_transfer',now()-interval '1 hour'+i*interval '1 millisecond' FROM generate_series(1,620)i;
   INSERT INTO sw_rebuild.transfers(id,sender,recipient,actor,amount,kind) VALUES('game','player','house','player',999999,'bet'),('deposit:bank','external-clearing','player','owner',800,'telebirr_deposit'),('agent-payout:paid','escrow','agent','agent',250,'agent_cash_withdrawal'),('admin','house','owner','owner',99999999,'admin_credit_allocation');
   INSERT INTO sw_rebuild.deposits(id,user_id,amount,status,review_state,verified_at) VALUES('bank','player',800,'verified','APPROVED',now()),('reject','player',700,'pending','REJECTED',null);
   INSERT INTO sw_bt.deposit_reviews VALUES('bank','owner','deposit:bank','telebirr',now());
   INSERT INTO sw_rebuild.withdrawals VALUES('paid','player','agent','agent',250,'paid','agent',now());
   INSERT INTO sw_rebuild.ledger VALUES(4,-100,'bulk-0620','agent'),(5,100,'bulk-0620','player');`);
  const snapshot=await finance();
  const first=await call('payment-records?type=deposit&size=100');assert.equal(first.status,200,JSON.stringify(first));assert.equal(first.data.total,'625');assert.equal(first.data.totals.completed_count,'623');assert.equal(first.data.totals.completed_amount,'63100');assert.equal(first.data.rows.length,100);
  const ids=new Set();for(let page=1;page<=7;page++){const r=await call('payment-records?type=deposit&size=100&page='+page+'&as_of='+encodeURIComponent(first.data.as_of));for(const row of r.data.rows){assert(!ids.has(row.id));ids.add(row.id);}}assert.equal(ids.size,625);
  const reject=await call('payment-records?type=deposit&filters='+encodeURIComponent(JSON.stringify({status:'Rejected'})));assert.equal(reject.data.total,'1');assert.equal(reject.data.totals.completed_amount,'0');
  const search=await call('payment-records?type=deposit&q=bulk-0001');assert.equal(search.data.total,'1');
  const report=await call('performance?scope=players');assert.equal(report.status,200,JSON.stringify(report));assert.equal(report.data.totals.deposit_count,'623');assert.equal(report.data.totals.deposit_amount,'63100');assert.equal(report.data.totals.withdrawal_count,'1');assert.equal(report.data.totals.withdrawal_amount,'250');assert.equal(report.data.rows[0].ftd_count,'1');
  const agents=await call('performance?scope=agents&q=agent_one');assert.equal(agents.data.totals.deposit_count,'621');
  const tx=await call('transactions?size=100');assert.equal(tx.status,200,JSON.stringify(tx));assert.equal(tx.data.totals.deposit_amount,'63100');assert.equal(tx.data.totals.withdrawal_amount,'300');assert(!tx.data.rows.some(r=>r.kind==='bet'));assert.equal(tx.data.rows.find(r=>r.id==='bulk-0620').participant_count,2);
  const filtered=await call('transactions?participant_2_type=player&participant_1_id=100010&kind=agent_transfer');assert.equal(filtered.data.totals.transactions,'621');
  const sorted=await call('transactions?sort=amount&direction=asc&size=10');assert.equal(sorted.status,200,JSON.stringify(sorted));assert.equal(sorted.data.rows[0].amount,'50');
  const historySorted=await call('payment-records?sort=Amount&direction=desc');assert.equal(historySorted.status,200,JSON.stringify(historySorted));assert.equal(historySorted.data.rows[0].amount,'800');
  const ranked=await call('performance?scope=agents&sort=depositAmount&direction=desc');assert.equal(ranked.status,200,JSON.stringify(ranked));assert.equal(ranked.data.rows[0].id,'agent');assert.equal(ranked.data.rows[0].level,1);
  const summary=await call('summary?period=all');assert.equal(summary.data.payment_totals.deposit_amount,'63100');assert.equal(summary.data.payment_totals.withdrawal_amount,'250');
  for(const path of ['transactions?size=999','performance?scope=owner','transactions?from=invalid','payment-records?filters=[]','transactions?page=0','performance?from=2026-12-12&to=2026-12-01'])assert.equal((await call(path)).status,400,path);
  assert.equal(await finance(),snapshot);
 });
 await t.test('one posted automatic player credit appears in both Owner views and payment history',async()=>{
  await p.query("INSERT INTO sw_rebuild.transfers(id,sender,recipient,actor,amount,kind) VALUES('self-deposit:fixture','external-clearing','player','player',12345,'telebirr_deposit')");
  for(const path of ['transactions?q=self-deposit','payment-records?type=deposit&q=self-deposit','payment-history']){
   const data=(await call(path)).data;
   const rows=(data.rows||data.deposits).filter(r=>r.transaction_id==='self-deposit:fixture');
   assert.equal(rows.length,1);assert.equal(rows[0].display_status,'Auto-Credited');
   assert.equal(rows[0].amount,'12345');assert(rows[0].created_at);assert(rows[0].player_external_id);
  }
 });
 assert.deepEqual(errors,[]);
 }finally{await db.close();}
});
