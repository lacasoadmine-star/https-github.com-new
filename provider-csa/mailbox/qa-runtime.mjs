// Real local workerd + SQLite actors. Canonical IDs, mail and time advance are
// isolated fixtures; this does not provision a production address or provider.
import{Miniflare}from'/workspace/superwin/provider-csa/withdrawal-code/node_modules/miniflare/dist/src/index.js';
import assert from'node:assert/strict';import{writeFile,mkdir}from'node:fs/promises';
const mailbox=new URL('./release/mailbox.mjs',import.meta.url).pathname;
const harness=`export default{async fetch(request,env){try{const p=await request.json(),box=env.INBOX.get(env.INBOX.idFromName(p.id));let result;switch(p.op){case 'provision':result=await env.MAIL.provision(p.id);break;case 'deliver':result=await box.deliver(p.other||p.id,p.record);break;case 'list':result=await env.MAIL.notifications(p.id,p.action);break;case 'expire':await box.prune(Date.now()+31*86400000);result={expired:true};break;default:throw Error('INVALID_TEST_OPERATION');}return Response.json(result);}catch(e){return Response.json({error:e.message},{status:400});}}};`;
const make=ready=>new Miniflare({workers:[{name:'inbox',modules:true,scriptPath:mailbox,compatibilityDate:'2026-07-30',durableObjects:{INBOX:{className:'PlayerInbox',useSQLite:true}},bindings:{MAIL_DOMAIN:'players.superwinn.net',MAIL_TRANSPORT_READY:ready?'true':'false'}},{name:'harness',modules:true,script:harness,compatibilityDate:'2026-07-30',serviceBindings:{MAIL:{name:'inbox',entrypoint:'PlayerContacts'}},durableObjects:{INBOX:{className:'PlayerInbox',scriptName:'inbox',useSQLite:true}}}]});
const a='zplay_'+'a'.repeat(48),b='zplay_'+'b'.repeat(48),message=i=>({id:'provider-mail:'+i.toString(16).padStart(64,'0'),title:'ISOLATED MESSAGE '+i,message:'Plain fixture body'}),out='/workspace/recovery/managed-inbox-runtime';await mkdir(out,{recursive:true});
let mf=make(false);const call=async p=>{const harness=await mf.getWorker('harness'),r=await harness.fetch('https://harness.test/',{method:'POST',body:JSON.stringify(p)});return{status:r.status,body:await r.json()};};
try{const locked=await call({op:'provision',id:a});assert.equal(locked.status,400);assert.match(locked.body.error,/MAILBOX_TRANSPORT_UNVERIFIED/);}finally{await mf.dispose();}
mf=make(true);
try{
 for(const id of[a,b]){const r=await call({op:'provision',id});assert.equal(r.status,200);assert.equal(r.body.address,'game+'+id.slice(6)+'@players.superwinn.net');}
 assert.equal((await call({op:'deliver',id:a,other:b,record:message(1)})).status,400);
 await call({op:'deliver',id:a,record:message(1)});await call({op:'deliver',id:a,record:{...message(1),message:'DUPLICATE MUST NOT REPLACE'}});
 let rows=(await call({op:'list',id:a})).body;assert.equal(rows.length,1);assert.equal(rows[0].message,'Plain fixture body');assert.equal((await call({op:'list',id:b})).body.length,0);
 rows=(await call({op:'list',id:a,action:{action:'read',id:message(1).id}})).body;assert.ok(rows[0].read_at);
 assert.equal((await call({op:'list',id:a,action:{action:'archive',id:message(1).id}})).body.length,0);
 assert.equal((await call({op:'list',id:a,action:{action:'restore',ids:[message(1).id]}})).body.length,1);
 for(let i=2;i<=35;i++)assert.equal((await call({op:'deliver',id:a,record:message(i)})).status,200);
 assert.equal((await call({op:'list',id:a})).body.length,30);assert.equal((await call({op:'list',id:b})).body.length,0);
 assert.equal((await call({op:'expire',id:a})).status,200);assert.equal((await call({op:'list',id:a})).body.length,0);
 const report={passed:true,localWorkerd:true,sqliteActors:true,fixtureOnly:true,transportUnverifiedRefusesProvisioning:true,perPlayerRecipients:true,crossPlayerAccessRejected:true,deduplication:true,readArchiveRestore:true,messageLimit:30,retentionExpiry:true,productionRequests:0,providerRequests:0,productionMoneyMovements:0};await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await mf.dispose();}
