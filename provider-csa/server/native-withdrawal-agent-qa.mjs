// Disposable loopback database only. No production authentication, funding or cash payment.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
if(!process.argv[2]?.startsWith('/workspace/recovery/'))throw Error('EXPLICIT_ISOLATED_MODULE_REQUIRED');
const {createCanonicalDb,createCanonicalRouter,installCanonicalSchema,canonicalSchema,runCanonicalStartupQa}=await import(pathToFileURL(process.argv[2]));
const url='postgres://postgres:csa-local-test-only@127.0.0.1:55432/withdraw_depositor_qa';
const admin=new pg.Pool({connectionString:'postgres://postgres:csa-local-test-only@127.0.0.1:55432/postgres',max:1});
if(!(await admin.query("SELECT 1 FROM pg_database WHERE datname='withdraw_depositor_qa'")).rowCount)await admin.query('CREATE DATABASE withdraw_depositor_qa');
await admin.end();
const db=createCanonicalDb(url),router=createCanonicalRouter(db,{}),report={at:new Date().toISOString(),database:'loopback withdraw_depositor_qa only',productionRequests:0,productionMoneyMovements:0,checks:[]};
const users=[['owner','owner',null],['agent','agent','owner'],['cashier','cashier','agent'],['player','player','cashier'],['wrong-owner','owner',null]].map(([id,role,parent_id])=>({id,role,parent_id,username:id,name:id,password:'not-a-login',salt:'fixture',created_at:new Date().toISOString()}));
const tokens=Object.fromEntries(users.map((u,i)=>[u.id,String(i+1).repeat(64)]));
const balance=async id=>BigInt((await db.query('SELECT balance::text FROM wallets WHERE id=$1',[id])).rows[0].balance);
async function call(actor,path,body){const r=await router(new Request('https://qa.local/api/'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://qa.local',cookie:'sw_session='+tokens[actor],'content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})}),actor==='player'?'player':'agent');return{status:r.status,body:await r.json()};}
const deposit=(actor,key,amount='500')=>call(actor,'transfer',{recipient:'player',amount,key,funding:'balance'});
const issue=(agent_id,key,amount='200')=>call('player','agent-withdrawal-request',{agent_id,key,amount});
let publicId;
try{
 await db.query('DROP SCHEMA IF EXISTS sw_rebuild CASCADE');await installCanonicalSchema(db,canonicalSchema,users);
 for(const u of users)await db.query('INSERT INTO sessions(token,user_id,expires,created_at)VALUES($1,$2,$3,now())',[createHash('sha256').update(tokens[u.id]).digest('hex'),u.id,Date.now()+3600000]);
 await db.query("UPDATE wallets SET balance=2000000 WHERE id IN('owner','agent','cashier')");
 for(const id of ['owner','agent','cashier'])await db.query('INSERT INTO agent_payment_settings(user_id,value)VALUES($1,$2)',[id,JSON.stringify({mode:'epos',epos_enabled:true,min_amount:20000,max_amount:100000000,address:id+' office',city:'Fixture city'})]);
 await db.query('INSERT INTO account_permissions(user_id,value)VALUES($1,$2)',['agent',JSON.stringify({non_direct_players:true,non_direct_transactions_players:true,deposit_players:true,withdraw_players:true})]);
 publicId=String((await db.query("SELECT public_id FROM users WHERE id='player'")).rows[0].public_id);
 assert.deepEqual((await call('player','withdrawal-options')).body,[]);assert.equal((await issue('cashier','no-deposit-fixture-key')).status,403);report.checks.push('No invented deposit relationship or arbitrary browser-selected Agent');
 assert.equal((await deposit('owner','owner-original-deposit-key')).status,200);
 const ownerOptions=await call('player','withdrawal-options');assert.equal(ownerOptions.status,200);assert.equal(ownerOptions.body.length,1);assert.equal(ownerOptions.body[0].id,'owner');assert.equal(ownerOptions.body[0].username,'owner');assert.equal(ownerOptions.body[0].payment.address,'owner office');assert(!JSON.stringify(ownerOptions.body).includes('password'));report.checks.push('Actual latest Owner deposit selects its original address despite a different parent; safe public fields only');
 const before=await balance('player'),wrong=await issue('cashier','stale-agent-fixture-key');assert.equal(wrong.status,409);assert.equal(await balance('player'),before);report.checks.push('Stale/mismatched address rejected before reserving ETB');
 const all=await Promise.all(Array.from({length:12},()=>issue('owner','owner-withdrawal-fixture-key')));assert(all.every(r=>r.status===200));assert.equal(new Set(all.map(r=>r.body.id)).size,1);const ticket=all[0].body;assert.equal(ticket.agent_id,'owner');assert.equal(await balance('player'),before-20000n);assert.equal((await db.query('SELECT count(*)::int n FROM transfers WHERE id=$1',['hold:'+ticket.id])).rows[0].n,1);report.checks.push('Twelve matching requests reserve once in the SAME original Player wallet');
 const cashBody={id:ticket.id,player_id:publicId,code:ticket.cash_code,confirm_cash_paid:true};
 for(const other of ['wrong-owner','agent','cashier']){assert.equal((await call(other,'agent-withdrawal-lookup',cashBody)).status,404);assert.equal((await call(other,'agent-withdrawal-settle',cashBody)).status,404);}report.checks.push('Even another Owner with hierarchy access cannot redeem a ticket issued to a different Agent');
 assert.equal((await deposit('cashier','cashier-new-deposit-key')).status,200);assert.equal((await call('player','withdrawal-options')).body[0].id,'cashier');assert.equal((await call('owner','agent-withdrawal-lookup',cashBody)).status,200);report.checks.push('Later deposits update the next withdrawal address without reassigning an existing ticket');
 const ownerBefore=await balance('owner'),paid=await Promise.all(Array.from({length:12},()=>call('owner','agent-withdrawal-settle',cashBody)));assert(paid.every(r=>r.status===200&&r.body.status==='paid'));assert.equal(await balance('owner'),ownerBefore+20000n);assert.equal((await db.query('SELECT count(*)::int n FROM transfers WHERE id=$1',['agent-payout:'+ticket.id])).rows[0].n,1);report.checks.push('Only the issued Agent settles cash once; concurrent replay cannot pay twice');
 assert.equal((await issue('owner','outdated-owner-address-key')).status,409);const cashierTicket=await issue('cashier','cashier-withdrawal-key');assert.equal(cashierTicket.status,200);report.checks.push('The actual cashier deposit works with its existing staff role and payment policy');
 assert.equal((await deposit('agent','ancestor-agent-deposit-key')).status,200);assert.equal((await call('player','withdrawal-options')).body[0].id,'agent');report.checks.push('An authorized ancestor Agent deposit is recognized through original account permissions');
 await db.query("UPDATE users SET status='blocked' WHERE id='agent'");assert.deepEqual((await call('player','withdrawal-options')).body,[]);assert.equal((await issue('cashier','blocked-latest-depositor-key')).status,403);await db.query("UPDATE users SET status='active' WHERE id='agent'");report.checks.push('A blocked latest depositor cannot fall back silently to an older unrelated payout address');
 const legacy=await issue('agent','legacy-fixture-ticket-key');assert.equal(legacy.status,200);await db.query('UPDATE withdrawals SET agent_id=NULL WHERE id=$1',[legacy.body.id]);const legacyBody={id:legacy.body.id,player_id:publicId,code:legacy.body.cash_code,confirm_cash_paid:true};assert.equal((await call('owner','agent-withdrawal-lookup',legacyBody)).status,404);assert.equal((await call('cashier','agent-withdrawal-lookup',legacyBody)).status,200);report.checks.push('Historical unassigned numeric tickets remain limited to their actual parent Agent');
 assert.equal((await db.query('SELECT sum(delta)::text net FROM ledger')).rows[0].net,'0');report.checks.push('Every fixture deposit, hold and cash settlement has balanced original ledger legs');
 report.originalStartupQa=await runCanonicalStartupQa(url,canonicalSchema);assert.equal(report.originalStartupQa.passed,true);report.checks.push('Complete original startup QA passes with a genuine fixture deposit, not a policy bypass');
 report.passed=true;await writeFile(new URL('./evidence/native-withdrawal-agent-qa.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report));
}finally{await db.close();}
