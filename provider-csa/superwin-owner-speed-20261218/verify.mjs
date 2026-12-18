// node verify.mjs <expanded Provider> <expanded Agent>
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const load=(idx,f)=>import(pathToFileURL(resolve(process.argv[idx],f)));
const {enhancedBoundary:player}=await load(2,'enhancements-20261214/boundary.mjs');
const {enhancedBoundary:staff}=await load(3,'enhancements-20261214/boundary.mjs');
const {AWOwnerOverview}=await load(3,'owner-management-20261211/ui.mjs');
const {installCsa}=await load(2,'worker.mjs');
let role='owner',status='active',owner=true,credit=7.4,external=0;
const accountEnv={PORTAL:'player',CSA_KEY_ID:'fixture',CSA_SECRET:'fixture'};
const identity={fetch:async r=>{assert.equal(new URL(r.url).pathname,'/api/me');return Response.json({role,status});}};
const service=player(identity,{fetcher:async(u,o)=>{
 if(u.endsWith('summary=1'))return Response.json({owner,actor:{role:owner?'owner':'agent'}});
 assert.equal(u,'https://api.casinosoftwareaggregator.com/v1/account');assert.equal(o.method,'GET');assert.ok(!o.headers.cookie);external++;
 return Response.json({credit,settlement_currency:'USD',wallet_url:'private',company:'private'});
}});
const agent=staff(identity,{agent:true});
const env={PORTAL:'agent',STUDIO_GAMES:{fetch:r=>service.fetch(r,accountEnv,{})}};
const endpoint='https://agentsystem.superwinn.net/api/owner/provider-credit';
const read=(url=endpoint,method='GET',cookie='sw_session='+'a'.repeat(64))=>agent.fetch(new Request(url,{method,headers:{cookie}}),env,{});
for(role of ['agent','cashier','player'])assert.equal((await read()).status,403);
role='owner';status='blocked';assert.equal((await read()).status,403);status='active';
assert.equal((await read(endpoint,'POST')).status,405);assert.equal((await read(endpoint,'GET','')).status,401);
assert.equal((await read(endpoint.replace('agentsystem.',''))).status,404);
owner=false;assert.equal((await read()).status,403);owner=true;assert.equal(external,0);
const answer=await read();assert.equal(answer.headers.get('cache-control'),'private, no-store');
const data=await answer.json();assert.deepEqual(Object.keys(data).sort(),['as_of','credit','currency']);assert.equal(data.credit,credit);
credit=null;assert.equal((await read()).status,503);
const calls=[],state={period:'month',currency:'ETB',officialBackend:{sourceType:'OFFICIAL_PROVIDER',netBetsMinor:'100',netPayoutsMinor:'45',netGgrMovementMinor:'55',roundIdsSeenCount:'6'}};
let fees=[{category:'provider_fee',amount_minor:'10'}];
globalThis.m={useState:v=>[v,()=>{}],Fragment:'fragment'};
for(const k of ['AWTable','AWColumn','SRTabs','AWLoading','SRFields','AWDisplayDate'])globalThis[k]=()=>null;
globalThis.AWEl=(el,opts,...children)=>children;
globalThis.AWMoney=x=>(Number(x)/100).toFixed(2);
globalThis.AWUseLoad=path=>{
 if(path)calls.push(path);
 return {data:path?.startsWith('owner/summary')?{counts:{players:320},activity:{}}:path?.startsWith('dashboard/')?state:path?.startsWith('control-')?{owner:true,currency:'ETB',expenses:fees,profit:{recorded_costs_minor:'10'}}:data};
};
const render=(role='owner')=>JSON.stringify(AWOwnerOverview({user:{role,status:'active'}}));
assert.equal(render('agent'),'null');assert.deepEqual(calls,[]);
const ui=render();for(const v of ['7.40 USD','0.55 ETB','0.10 ETB','320','6'])assert.ok(ui.includes(v),v);
fees=[];assert.ok(!render().includes('0.10 ETB')&&render().includes('Open CSA report'));
state.officialBackend.netGgrMovementMinor='56';assert.ok(!render().includes('0.56 ETB'));
console.log('PASS private Owner credit, role isolation, no raw CSA data, GGR identity and incomplete fee fallback');
const original=globalThis.fetch;
const site='https://superwinn.net',path='/games/csa_58059',id='00000000-0000-4000-8000-000000000001',pid='zplay_'+'f'.repeat(48);
const cfg={...accountEnv,PLAYER_ORIGIN:site,CSA_WALLET_ORIGIN:'https://wallet.test',SSG_OFFICIAL_REFERENCES:{get:async()=>({games:[{game_id:'58059',name:'JetX',studio:'smartsoft',category:'crash'}]})}};
let authed=false,events=[];
const worker=installCsa({fetch:async()=>Response.json({authenticated:authed})});
const req=(method='POST',cookie='sw_session='+'a'.repeat(64))=>worker.fetch(new Request(site+path,{method,headers:{origin:site,accept:method==='GET'?'text/html':'application/json','content-type':'application/x-www-form-urlencoded','x-superwin-play':'inline-v1',cookie},body:method==='POST'?'mode=real':undefined}),cfg,{});
globalThis.fetch=async(r,o)=>{
 const u=new URL(r.url||r);
 if(u.pathname==='/v1/account')return Response.json({status:'active',credit:10,wallet_url:site+'/api/csa/wallet'});
 if(u.pathname==='/api/csa/play-session'){
  const b=await r.json();events.push(b.action);
  if(b.action==='create')return Response.json({id});
  if(b.action==='heartbeat')return Response.json({active:true,expires:Date.now()+600000});
  assert.equal(b.action,'open');return Response.json({game_id:'58059',player_id:'grant',account_player_id:pid,phone:'test'});
 }
 assert.equal(u.pathname,'/v1/sessions');assert.equal(JSON.parse(o.body).player_id,pid);events.push('launch');
 return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/fixture',currency:'ETB',player_id:pid});
};
try{
 assert.equal((await req()).status,401);assert.deepEqual(events,[]);authed=true;
 const res=await req();assert.equal(res.status,200);assert.deepEqual(await res.json(),{requested_path:path,path});
 const cookies=res.headers.getSetCookie().map(v=>v.split(';')[0]).join('; ');
 const doc=await req('GET','sw_session='+'a'.repeat(64)+'; '+cookies);const html=await doc.text();
 assert.ok(html.includes('<title>Superwin</title>')&&html.includes('Superwin Games')&&html.includes('<iframe')&&html.includes('/play/fixture'));
 assert.deepEqual(events,['create','open','launch','heartbeat']);
 console.log('PASS Superwin game URL and title, authenticated ETB handoff, encrypted receipt, one studio session, heartbeat');
}finally{globalThis.fetch=original}
