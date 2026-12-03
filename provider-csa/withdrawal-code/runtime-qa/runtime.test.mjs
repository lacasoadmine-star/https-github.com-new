import test from 'node:test';import assert from 'node:assert/strict';import{mkdtemp,rm,writeFile}from'node:fs/promises';import{tmpdir}from'node:os';import{join}from'node:path';
import{Miniflare}from'miniflare';import{build}from'esbuild';
const persist=await mkdtemp(join(tmpdir(),'sw-cash-workerd-'));
const script=(await build({entryPoints:[new URL('./worker.mjs',import.meta.url).pathname],bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022',external:['cloudflare:workers']})).outputFiles[0].text;
let issueCalls=0,settleCalls=0,lostIssue=false,nowTicket=0,currentAssignedAgent='agent';
const tickets=new Map();
const canonical=async request=>{
 assert.equal(new URL(request.url).origin,'https://zplay-rebuild-api-staging.up.railway.app');
 const role=request.headers.get('cookie'),body=request.method==='POST'?await request.json():null,path=new URL(request.url).pathname;
 if(path==='/api/me')return Response.json(role==='player'?{id:'player',public_id:'123456',role:'player',status:'active'}:['owner','agent','cashier'].includes(role)?{id:role,role,status:'active'}:{error:'LOGIN_REQUIRED'},{status:['player','owner','agent','cashier'].includes(role)?200:401});
 if(path==='/api/history')return Response.json({withdrawals:[...tickets.values()]});
 if(path==='/api/agent-withdrawal-request'){
  if(body.agent_id!==currentAssignedAgent)return Response.json({error:'WRONG_AGENT'},{status:403});
  issueCalls++;const ticket={id:'canonical-'+(++nowTicket),amount:50000,agent_id:body.agent_id,player_id:'123456',status:'pending',cash_code:String(97380+nowTicket),key:body.key};tickets.set(ticket.id,ticket);
  if(lostIssue)return new Response('upstream response lost',{status:503});return Response.json(ticket);
 }
 if(path==='/api/agent-withdrawal-lookup'||path==='/api/agent-withdrawal-settle'){
  if(!['owner','agent','cashier'].includes(role)||body.player_id!=='123456'||!/^\d{5}$/.test(body.code||''))return Response.json({error:'INVALID_CODE'},{status:404});
  const ticket=[...tickets.values()].find(t=>t.cash_code===body.code&&(!body.id||t.id===body.id)&&t.agent_id===role);if(!ticket)return Response.json({error:'MISSING'},{status:404});
  if(path.endsWith('settle')){settleCalls++;ticket.status='settled';}
  return Response.json({...ticket,available_balance:950000,can_settle:ticket.status==='pending'});
 }
 throw Error('unexpected outbound '+path);
};
const options={name:'cash-runtime-qa',modules:true,script,compatibilityDate:'2026-08-06',bindings:{WITHDRAWAL_CODE_SECRET:'isolated-workerd-test-secret-at-least-thirty-two-bytes'},durableObjects:{WITHDRAWAL_CODES:{className:'WithdrawalCodes',useSQLite:true}},durableObjectsPersist:persist,outboundService:canonical};
let mf;
async function call(path,body,cookie='player'){const response=await mf.dispatchFetch('https://bridge.test/api/'+path,{method:body===undefined?'GET':'POST',headers:{cookie,origin:cookie==='player'?'https://player.test':'https://agent.test','content-type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});return {status:response.status,body:await response.json()};}
const issue=(key,agentId='agent')=>call('agent-withdrawal-request',{key,amount:'500',agent_id:agentId});
const results=[];
try{
 mf=new Miniflare(options);
 await test('real Workers runtime: SQLite DO, WebCrypto, RPC and canonical bridge',async t=>{
  await t.test('twenty concurrent HTTP Confirm requests share one original financial dispatch',async()=>{const all=await Promise.all(Array.from({length:20},()=>issue('runtime-key-1')));assert(all.every(x=>x.status===200));assert.equal(new Set(all.map(x=>x.body.cash_code)).size,1);assert.match(all[0].body.cash_code,/^[A-Z]{5}$/);assert.equal(issueCalls,1);results.push('twenty concurrent HTTP issue requests; one financial dispatch');});
  const accepted=await issue('runtime-key-1'),code=accepted.body.cash_code,id=accepted.body.id;
  await t.test('actual SQLite storage contains verifier/encryption and no raw codes',async()=>{const response=await mf.dispatchFetch('https://bridge.test/__inspect?name='+encodeURIComponent('cash-player:'+JSON.stringify(['agent','123456'])));const rows=await response.json(),text=JSON.stringify(rows);assert(rows.some(r=>r.key.startsWith('intent:')));assert(rows.some(r=>r.key.startsWith('code:')));assert(!text.includes('97381'));assert(!text.includes(code));results.push('SQLite verified ciphertext/hash persistence');});
  await t.test('RPC identities have isolated SQLite storage',async()=>{const response=await mf.dispatchFetch('https://bridge.test/__inspect?name=unrelated-object');assert.deepEqual(await response.json(),[]);results.push('per-entity RPC SQLite isolation');});
  await t.test('process shutdown and restart preserve the exact accepted ticket and code',async()=>{await mf.dispose();mf=new Miniflare(options);const retry=await issue('runtime-key-1');assert.equal(retry.status,200);assert.equal(retry.body.cash_code,code);assert.equal(issueCalls,1);results.push('actual workerd restart durability');});
  await t.test('new history translates numeric legacy secret to same five-letter code',async()=>{const history=await call('history');assert.equal(history.body.withdrawals[0].cash_code,code);results.push('original history translation through real RPC');});
  await t.test('five concurrent Agent confirmations settle once without a second Player reserve',async()=>{const all=await Promise.all(Array.from({length:5},()=>call('agent-withdrawal-settle',{id,player_id:'123456',code,confirm_cash_paid:true},'agent')));assert(all.every(x=>x.status===200));assert(all.every(x=>x.body.status==='settled'));assert.equal(settleCalls,1);assert.equal(issueCalls,1);results.push('five concurrent original settlement confirmations; one settlement');});
  for(const role of['owner','cashier'])await t.test('original '+role+' account settles its assigned five-letter ticket without changing the Player wallet route',async()=>{
   currentAssignedAgent=role;const before=settleCalls,r=await issue('runtime-'+role+'-key',role),body={id:r.body.id,player_id:'123456',code:r.body.cash_code,confirm_cash_paid:true};assert.equal(r.status,200);assert.match(body.code,/^[A-Z]{5}$/);assert.equal((await call('agent-withdrawal-lookup',body,role)).status,200);assert.equal((await call('agent-withdrawal-settle',body,'player')).status,401);assert.equal((await call('agent-withdrawal-settle',body,role)).status,200);assert.equal((await call('agent-withdrawal-settle',body,role)).status,200);assert.equal(settleCalls,before+1);results.push(role+' original session: five-letter lookup and one original cash settlement');
  });

 });
 await writeFile(new URL('../evidence/workerd-results.json',import.meta.url),JSON.stringify({schema:'withdrawal-workerd-runtime-qa-v1',runtime:'real Miniflare/workerd with SQLite-backed Durable Objects and WebCrypto',passed:results.length,cases:results,canonicalApi:'isolated outbound fixture; zero production financial requests',productionWithdrawals:0},null,2)+'\n');
}finally{if(mf)await mf.dispose();await rm(persist,{recursive:true,force:true});}
