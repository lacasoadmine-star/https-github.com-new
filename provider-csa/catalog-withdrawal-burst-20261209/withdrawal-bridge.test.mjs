import test from 'node:test';import assert from 'node:assert/strict';import{DatabaseSync}from'node:sqlite';import{writeFile,mkdir}from'node:fs/promises';
import{WithdrawalCodeCoordinator,createWithdrawalBridgeHandler,CANONICAL_API}from'../releases/catalog-withdrawal-20261209/withdrawal-code/durable-bridge.mjs';
const secret='isolated-durable-bridge-test-key-over-thirty-two-bytes',origin='https://player.test',agentOrigin='https://agent.test';
test('a busy authenticated Agent keeps a finite aggregate quota without ten requests blocking other Players',async()=>{
 const rate=new WithdrawalCodeCoordinator(sqliteState(),{WITHDRAWAL_CODE_SECRET:secret});
 for(let i=0;i<12;i++)assert.equal((await rate.coordinate({op:'rate',agentId:'agent'})).status,200);
 const first=new WithdrawalCodeCoordinator(sqliteState(),{WITHDRAWAL_CODE_SECRET:secret}),second=new WithdrawalCodeCoordinator(sqliteState(),{WITHDRAWAL_CODE_SECRET:secret});
 const input=id=>({op:'lookup',actorId:'agent',agentId:'agent',publicId:id,body:{player_id:id,code:'AAAAA'},cookie:'fixture',origin});
 for(let i=0;i<5;i++)assert.equal((await first.coordinate(input('123456'))).status,404);
 assert.equal((await first.coordinate(input('123456'))).status,429);assert.equal((await second.coordinate(input('654321'))).status,404);
 for(let i=12;i<6000;i++)assert.equal((await rate.coordinate({op:'rate',agentId:'agent'})).status,200);
 assert.equal((await rate.coordinate({op:'rate',agentId:'agent'})).status,429);
});
function sqliteState(){const db=new DatabaseSync(':memory:');return {db,storage:{sql:{exec(sql,...bindings){const stmt=db.prepare(sql),rows=stmt.all(...bindings);return {toArray:()=>rows};}},transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}}};}
function fixture({balanceMinor=1000000,minMinor=50000,maxMinor=3000000,staffRole='agent'}={}){
 let now=Date.now(),playerBalance=balanceMinor,cashPaid=0,issueCalls=0,settleCalls=0,lookupCalls=0,failAfterIssue=false,failAfterSettle=false,historyKeys=true,terminal='settled';
 const tickets=new Map(),states=new Map(),instances=new Map();
 const profiles={player:{id:'player',public_id:'123456',role:'player',status:'active'},agent:{id:'agent',role:staffRole,status:'active'},wrong:{id:'wrong-agent',role:staffRole,status:'active'}};
 const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
 const backend=async(url,options)=>{
  assert.equal(new URL(url).origin,CANONICAL_API);assert.equal(options.redirect,'manual');
  const actor=profiles[options.headers.cookie],path=new URL(url).pathname,body=options.body?JSON.parse(options.body):null;
  if(!actor)return response({error:'LOGIN_REQUIRED'},401);
  if(path==='/api/me')return response(actor);
  if(path==='/api/lookup')return actor.id==='agent'&&new URL(url).searchParams.get('q')==='123456'?response({...profiles.player,withdrawal_agent_ids:['agent']}):response({error:'PLAYER_NOT_FOUND'},404);
  if(path==='/api/history')return response({withdrawals:[...tickets.values()].map(t=>{const row={...t};if(!historyKeys)delete row.key;return row;})});
  if(path==='/api/agent-withdrawal-request'){
   issueCalls++;assert.equal(actor.role,'player');assert.deepEqual(Object.keys(body).sort(),['agent_id','amount','key']);
   if(body.agent_id!=='agent')return response({error:'AGENT_NOT_AUTHORIZED'},403);
   const amount=Math.round(Number(body.amount)*100);if(amount<minMinor||amount>maxMinor)return response({error:'OUTSIDE_LIMITS'},422);if(amount>playerBalance)return response({error:'INSUFFICIENT_FUNDS'},409);
   const ticket={id:'original-'+(tickets.size+1),amount,status:'pending',agent_id:'agent',cash_code:'97381',key:body.key,player_id:'123456'};tickets.set(ticket.id,ticket);playerBalance-=amount;
   if(failAfterIssue)throw Error('simulated lost response after original reserve');return response(ticket);
  }
  if(path==='/api/agent-withdrawal-lookup'||path==='/api/agent-withdrawal-settle'){
   if(path.endsWith('lookup'))lookupCalls++;
   if(!['owner','agent','cashier'].includes(actor.role)||actor.id!=='agent'||body.player_id!=='123456'||body.code!=='97381')return response({error:'INVALID_WITHDRAWAL_CODE'},404);
   const ticket=[...tickets.values()].find(t=>!body.id||t.id===body.id);if(!ticket)return response({error:'NOT_FOUND'},404);
   if(path.endsWith('settle')){settleCalls++;assert.equal(body.confirm_cash_paid,true);if(ticket.status==='pending'){ticket.status=terminal;cashPaid+=ticket.amount;}if(failAfterSettle)throw Error('lost settle response');}
   return response({...ticket,available_balance:playerBalance,can_settle:ticket.status==='pending'});
  }
  throw Error('unexpected canonical route '+path);
 };
 const env={WITHDRAWAL_CODE_SECRET:secret,__withdrawalTestFetch:backend,__withdrawalTestNow:()=>now};
 const ns={getByName(name){if(!states.has(name))states.set(name,sqliteState());if(!instances.has(name))instances.set(name,new WithdrawalCodeCoordinator(states.get(name),env));return instances.get(name);}};
 const handler=createWithdrawalBridgeHandler({namespace:ns,allowedOrigins:[origin,agentOrigin],fetcher:backend});
 async function call(path,body,cookie='player',extra={}){const request=new Request(origin+'/api/'+path,{method:body===undefined?'GET':'POST',headers:Object.fromEntries(Object.entries({origin:cookie==='player'?origin:agentOrigin,cookie,'content-type':'application/json',...extra}).filter(([,v])=>v!==null)),...(body===undefined?{}:{body:JSON.stringify(body)})});const r=await handler(request);return {status:r.status,body:await r.json()};}
 const issue=(key='request-key-1',extra={})=>call('agent-withdrawal-request',{amount:'500',agent_id:'agent',key,...extra});
 return {call,issue,ns,states,tickets,env,profiles,backend,counts:()=>({playerBalance,cashPaid,issueCalls,settleCalls,lookupCalls}),restart(){instances.clear();},advance(ms){now+=ms;},lostIssue(hideKeys=false){failAfterIssue=true;historyKeys=!hideKeys;},lostSettle(){failAfterSettle=true;},terminal(value){terminal=value;}};
}
const cases=[];
const check=(name,fn)=>test(name,async()=>{await fn();cases.push(name);});
await check('200–1000000ETB boundaries apply before reserve; a500ETB wallet can withdraw500ETB with one five-letter ticket',async()=>{
 for(const amount of['199.99','1000000.01']){const f=fixture();assert.equal((await f.issue('boundary-request',{amount})).status,422);assert.equal(f.counts().issueCalls,0);}
 for(const amount of['200','500','1000000']){const minor=Number(amount)*100,f=fixture({balanceMinor:minor,minMinor:20000,maxMinor:100000000}),r=await f.issue('boundary-request',{amount});assert.equal(r.status,200);assert.match(r.body.cash_code,/^[A-Z]{5}$/);assert.equal(f.counts().playerBalance,0);const paid=await f.call('agent-withdrawal-settle',{id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true},'agent');assert.equal(paid.status,200);assert.equal(f.counts().cashPaid,minor);}
 const f=fixture({balanceMinor:50000,minMinor:20000,maxMinor:100000000});assert.equal((await f.issue('overdraw-request',{amount:'501'})).status,409);assert.equal(f.counts().playerBalance,50000);
});
await check('assigned original Owner, Agent and Cashier sessions can look up and settle the same five-letter ticket once',async()=>{
 for(const staffRole of['owner','agent','cashier']){
  const f=fixture({staffRole}),r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};assert.equal(r.status,200);
  assert.equal((await f.call('agent-withdrawal-lookup',data,'agent')).status,200);assert.equal((await f.call('agent-withdrawal-lookup',data,'wrong')).status,404);
  assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).status,200);assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).status,200);assert.equal(f.counts().settleCalls,1);assert.equal(f.counts().cashPaid,50000);assert.equal(f.counts().issueCalls,1);
 }
});
await check('blocked staff, unknown roles and Player sessions never reach original cash settlement',async()=>{
 for(const staffRole of['owner','agent','cashier','system']){const f=fixture({staffRole}),r=await f.issue(),body={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};if(staffRole!=='system')f.profiles.agent.status='blocked';assert.equal((await f.call('agent-withdrawal-settle',body,'agent')).status,401);assert.equal(f.counts().settleCalls,0);assert.equal((await f.call('agent-withdrawal-settle',body,'player')).status,401);}
});
await check('Durable SQLite bridge keeps original reserve POST exact, returns five letters and stores no raw codes',async()=>{const f=fixture(),r=await f.issue();assert.equal(r.status,200);assert.match(r.body.cash_code,/^[A-Z]{5}$/);assert.equal(r.body.code_format,'letters');assert.equal(f.counts().playerBalance,950000);for(const s of f.states.values()){const text=JSON.stringify(s.db.prepare('SELECT * FROM cash_state').all());assert(!text.includes('97381'));assert(!text.includes(r.body.cash_code));}});
await check('twenty concurrent Confirm retries invoke original financial route once',async()=>{const f=fixture(),all=await Promise.all(Array.from({length:20},()=>f.issue()));assert(all.every(r=>r.status===200));assert.equal(new Set(all.map(r=>r.body.cash_code)).size,1);assert.equal(f.counts().issueCalls,1);assert.equal(f.counts().playerBalance,950000);});
await check('changed amount with accepted request key rejects and never repeats debit',async()=>{const f=fixture();await f.issue();assert.equal((await f.issue('request-key-1',{amount:'501'})).status,409);assert.equal(f.counts().issueCalls,1);});
await check('eviction/restart retains letter mapping and original reserved balance',async()=>{const f=fixture(),r=await f.issue();f.restart();const retry=await f.issue();assert.equal(retry.body.cash_code,r.body.cash_code);assert.equal(f.counts().issueCalls,1);});
await check('Agent letter lookup and settlement use original authentication, hierarchy and numeric code only server-side',async()=>{const f=fixture(),r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code.toLowerCase(),confirm_cash_paid:true};const lookup=await f.call('agent-withdrawal-lookup',data,'agent');assert.equal(lookup.status,200);assert.equal(lookup.body.cash_code,undefined);const settled=await f.call('agent-withdrawal-settle',data,'agent');assert.equal(settled.body.status,'settled');assert.equal(f.counts().playerBalance,950000);assert.equal(f.counts().cashPaid,50000);assert.equal(f.counts().settleCalls,1);});
await check('five concurrent Agent confirmations settle original reserved funds once',async()=>{const f=fixture(),r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};const all=await Promise.all(Array.from({length:5},()=>f.call('agent-withdrawal-settle',data,'agent')));assert(all.every(r=>r.status===200));assert.equal(f.counts().settleCalls,1);assert.equal(f.counts().cashPaid,50000);});
await check('lost reserve response recovers read-only by exact original request identity, without repost',async()=>{const f=fixture();f.lostIssue();assert.equal((await f.issue()).status,503);f.restart();const recovery=await f.issue();assert.equal(recovery.status,200);assert.match(recovery.body.cash_code,/^[A-Z]{5}$/);assert.equal(f.counts().issueCalls,1);});
await check('ambiguous reserve without provable history identity stays blocked rather than double debit',async()=>{const f=fixture();f.lostIssue(true);for(let i=0;i<3;i++)assert.equal((await f.issue()).status,503);assert.equal(f.counts().issueCalls,1);assert.equal(f.counts().playerBalance,950000);});
await check('lost cash settlement response recovers by canonical lookup after restart, never reposts cash payment',async()=>{const f=fixture(),r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};f.lostSettle();assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).status,503);f.restart();assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).body.status,'settled');assert.equal(f.counts().settleCalls,1);assert.equal(f.counts().cashPaid,50000);});
await check('legacy numeric tickets continue through original routes without a second wallet',async()=>{const f=fixture(),r=await f.issue();const result=await f.call('agent-withdrawal-lookup',{player_id:'123456',code:'97381'},'agent');assert.equal(result.status,200);assert.equal(result.body.id,r.body.id);assert.equal(f.counts().playerBalance,950000);});
await check('code expiry requires authenticated Player refresh and never reserves again',async()=>{const f=fixture(),r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};f.advance(21*60000);assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).status,409);const refresh=await f.call('withdrawal-code-ticket',{id:r.body.id,agent_id:'agent'});assert.equal(refresh.status,200);assert.match(refresh.body.cash_code,/^[A-Z]{5}$/);assert.notEqual(refresh.body.cash_code,r.body.cash_code);assert.equal(f.counts().issueCalls,1);});
await check('new ticket history replaces upstream numeric secret with five letters, keeps unrelated history',async()=>{const f=fixture(),r=await f.issue();const history=await f.call('history');assert.equal(history.status,200);assert.equal(history.body.withdrawals[0].cash_code,r.body.cash_code);assert.equal(history.body.withdrawals[0].code_format,'letters');});
await check('wrong Agent, invalid role and untrusted origins cannot access withdrawal mapping',async()=>{const f=fixture(),r=await f.issue(),data={player_id:'123456',code:r.body.cash_code};assert.equal((await f.call('agent-withdrawal-lookup',data,'wrong')).status,404);assert.equal((await f.call('agent-withdrawal-lookup',data,'player')).status,401);assert.equal((await f.call('agent-withdrawal-lookup',data,'agent',{origin:'https://evil.test'})).status,403);assert.equal(f.counts().settleCalls,0);});
await check('wrong-code rate limits persist in SQLite across object restart',async()=>{const f=fixture(),r=await f.issue();for(let i=0;i<5;i++)assert.equal((await f.call('agent-withdrawal-lookup',{player_id:'123456',code:'123AB'},'agent')).status,404);f.restart();assert.equal((await f.call('agent-withdrawal-lookup',{player_id:'123456',code:r.body.cash_code},'agent')).status,429);assert.equal(f.counts().lookupCalls,0);});
await check('accepted canonical ticket mismatch cannot expose a letter token',async()=>{const f=fixture();f.env.__withdrawalTestFetch=async(url,opts)=>{const r=await f.backend(url,opts);if(url.endsWith('/api/agent-withdrawal-request')){const b=await r.json();return new Response(JSON.stringify({...b,amount:90000}),{status:200});}return r;};assert.equal((await f.issue()).status,503);assert.equal(f.counts().issueCalls,1);});
await check('same-origin browser GET history works without Origin and rejects cross-site reads',async()=>{const f=fixture(),r=await f.issue();assert.equal((await f.call('history',undefined,'player',{origin:null})).body.withdrawals[0].cash_code,r.body.cash_code);assert.equal((await f.call('history',undefined,'player',{origin:null,'sec-fetch-site':'cross-site'})).status,403);});
await check('canonical paid vocabulary is preserved and an already paid ticket never dispatches again',async()=>{const f=fixture();f.terminal('paid');const r=await f.issue(),data={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).body.status,'paid');assert.equal((await f.call('agent-withdrawal-settle',data,'agent')).body.status,'paid');assert.equal(f.counts().settleCalls,1);assert.equal(f.counts().cashPaid,50000);});
await check('code index is reserved before original financial dispatch and duplicate code allocation refuses before debit',async()=>{const original=Object.getOwnPropertyDescriptor(crypto.subtle,'sign');Object.defineProperty(crypto.subtle,'sign',{value:async()=>new Uint8Array(32).buffer,configurable:true});try{const f=fixture();assert.equal((await f.issue()).status,200);assert.equal((await f.issue('request-key-2')).status,503);assert.equal(f.counts().issueCalls,1);const state=[...f.states.values()].find(s=>s.db.prepare("SELECT count(*) n FROM cash_events").get().n>0);assert.throws(()=>state.db.exec("DELETE FROM cash_events"),/WITHDRAWAL_AUDIT_IS_IMMUTABLE/);}finally{if(original)Object.defineProperty(crypto.subtle,'sign',original);else delete crypto.subtle.sign;}});
await check('canonical JSON503 after a reservation is uncertain and recovered read-only without repost',async()=>{const f=fixture();f.env.__withdrawalTestFetch=async(url,options)=>{const r=await f.backend(url,options);return url.endsWith('/api/agent-withdrawal-request')?new Response(JSON.stringify({error:'UPSTREAM_UNAVAILABLE'}),{status:503}):r;};assert.equal((await f.issue()).status,503);f.restart();assert.equal((await f.issue()).status,200);assert.equal(f.counts().issueCalls,1);});
await mkdir(new URL('./evidence/',import.meta.url),{recursive:true});await writeFile(new URL('./evidence/durable-bridge-results.json',import.meta.url),JSON.stringify({schema:'withdrawal-durable-sqlite-qa-v1',passed:cases.length,cases,storage:'real node:sqlite; Cloudflare RPC API adapter fixture',originalApi:'isolated canonical protocol fixture; not production financial acceptance',productionWithdrawals:0},null,2)+'\n');

test('branded public origin keeps original cookie and canonical backend Origin without loosening foreign origins',async()=>{
 const f=fixture(),alias='https://play.superwinn.net',seen=[];
 const handle=createWithdrawalBridgeHandler({namespace:f.ns,allowedOrigins:[origin,agentOrigin,alias],canonicalOrigins:{[alias]:origin},fetcher:async(url,options)=>{seen.push(options.headers.origin);return f.backend(url,options);}});
 const call=host=>handle(new Request(alias+'/api/agent-withdrawal-request',{method:'POST',headers:{origin:host,cookie:'player','content-type':'application/json'},body:JSON.stringify({amount:'500',agent_id:'agent',key:'branded-origin-1'})}));
 const r=await call(alias);assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),alias);assert.match((await r.json()).cash_code,/^[A-Z]{5}$/);assert(seen.every(v=>v===origin));assert.equal(f.counts().issueCalls,1);assert.equal((await call('https://foreign.example')).status,403);assert.equal(f.counts().issueCalls,1);
});
