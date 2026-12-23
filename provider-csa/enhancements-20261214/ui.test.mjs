import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';import{gunzipSync}from'node:zlib';import{randomUUID}from'node:crypto';import{patchAgentWorkspace}from'../agent-workspace/ui.mjs';import{nextwinDeposit}from'./deposit-ui-patch.mjs';import{Script}from'node:vm';
import {calculateOwnerPlan} from '../server/owner-plan.mjs';
const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');const source=patchAgentWorkspace(gunzipSync(Buffer.from(readFileSync(new URL('../core-owner-spin-20261210/baseline/agent-before-workspace.js.gz.b64',import.meta.url),'utf8').trim(),'base64')).toString());
const pause=()=>new Promise(r=>setTimeout(r,15));
async function mount(tier,view,fixture={}){const errors=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/navigation|scrollTo/.test(e.message))errors.push(e.message);});const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://agentsystem.superwinn.net/#page='+view,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window;w.scrollTo=()=>{};w.crypto.randomUUID=randomUUID;w.AbortController=AbortController;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};const user={id:'fixture-'+tier,public_id:100002,username:'fixture',name:'Fixture',role:tier==='owner'?'owner':'agent',status:'active',balance:'0',currency:'ETB',permissions:fixture.permissions||{}};
 w.fetch=async(input,init={})=>{const url=new URL(typeof input==='string'?input:input.url,w.location.origin),path=url.pathname.slice(5),method=init.method||'GET';calls.push({path,search:url.search,method,body:init.body});let value=path==='me'?user:path==='agent-creation'?{actor:{tier},allowed_tiers:[],agent_tiers:[],can_create_agents:false}:path==='self-deposit'?{purpose:'agent',account:'0999999482',available:true,history:fixture.history||[]}:path==='control-center'?{owner:tier==='owner',from:'2026-12-01',to:'2026-12-14',accounts:[],commissions:[],activity:[],expenses:[],controls:{self_deposit_player:true,self_deposit_agent:true,daily_promotions:true},telegram:{channel:'',group:''},profit:{bets_minor:'10000',wins_minor:'3000',ggr_minor:'7000',commission_minor:'500',recorded_costs_minor:'100',net_after_recorded_costs_minor:'6400',basis:'Posted game ledger',provider_fee_status:'Recorded invoices only'}}:path==='owner/summary'?{counts:{},payment_totals:{},currencies:['ETB']}:path==='users'?[]:path==='operations'?{transfers:[],deposits:[],withdrawals:[],rounds:[]}:path==='notifications'?[]:path==='config'?{portal:'agent',brand:'Superwin',currency:'ETB'}:{};if(method==='POST'&&path==='self-deposit')value={ok:true,status:'credited',amount_minor:'1000000',balance_minor:'1000000'};if(path==='control-center'&&url.searchParams.get('section')==='owner-plan')value=fixture.planHandler?await fixture.planHandler(method,init.body?JSON.parse(init.body):null):{mode:'forecast_only',revision:0,state:'not_configured',plan:null,projection:null,history:[]};return Response.json(value);};w.eval(source);for(let n=0;n<100&&!w.document.querySelector('.aw-app');n++)await pause();return{dom,w,errors,calls,async until(fn){for(let i=0;i<100;i++){if(fn())return;await pause();}throw Error(w.document.body.textContent.slice(-1500));}};}
test('same compiled dashboard exposes Agent top-up only to Master and Super and Owner controls remain private',async()=>{for(const tier of['owner','master_agent','super_agent','agent','sub_agent']){const a=await mount(tier,['master_agent','super_agent'].includes(tier)?'agent-wallet-deposit':'commissions');try{await a.until(()=>a.w.document.querySelector('.aw-app'));await pause();a.w.document.querySelector('[aria-label=\"Deposit and withdrawal\"]').click();await a.until(()=>a.w.document.querySelector('.aw-action-menu'));[...a.w.document.querySelectorAll('.aw-action-menu button')].find(b=>b.textContent==='Deposit').click();await pause();assert.equal(Boolean(a.w.document.querySelector('.aw-agent-wallet-deposit')),['master_agent','super_agent'].includes(tier),tier);if(['master_agent','super_agent'].includes(tier)){a.w.document.querySelector('.aw-agent-wallet-deposit').click();await a.until(()=>a.w.document.querySelector('.sw-finance-form'));const form=a.w.document.querySelector('.sw-finance-form');assert.equal(form.querySelector('[name=amount]').min,'10000');assert.equal(form.querySelector('[name=amount]').max,'10000000');}if(tier!=='owner')assert(!a.w.document.body.textContent.includes('Service permissions'));assert.deepEqual(a.errors,[],tier);}finally{a.dom.window.close();}}});
test('Owner finance renders true recorded values and configured service switches',async()=>{const a=await mount('owner','owner-center');try{await a.until(()=>a.w.document.body.textContent.includes('Service permissions'));assert(a.w.document.body.textContent.includes('Net after recorded costs'));assert(a.w.document.body.textContent.includes('Telegram channel & group'));assert(!a.w.document.querySelector('[name=api_key]'));assert.equal(a.w.document.querySelectorAll('h1').length,1);for(const name of ['Finance & Control','Network Finances','Owner Financial Report'])assert(![...a.w.document.querySelectorAll('.aw-rail button')].some(b=>b.textContent===name));assert.deepEqual(a.errors,[]);}finally{a.dom.window.close();}});
test('Player deposit source keeps original component and sends strict self deposit without internal configuration',()=>{new Script('('+nextwinDeposit.toString()+')');const s=nextwinDeposit.toString();assert(s.includes("ce('self-deposit'"));assert(s.includes("purpose:'player'"));assert(s.includes("min:'100',max:'1000000'"));assert(s.includes('Deposit through your Agent'));assert(s.includes('0999999482'));assert(!/CHECK_ET|SW_SELF_DEPOSIT|chk_[A-Za-z0-9]{20}/.test(s));});

test('agent deposit history shows every server result and opens or copies its transaction reference',async()=>{
 const history=['credited','pending','rejected'].map((status,i)=>({
  id:'fixture-'+i,status,reference:'TESTREF'+i,amount_minor:'1646350',
  created_at:'2026-12-15T00:00:00Z',transaction_date:status==='credited'?'2026-12-14T23:57:00Z':null
 }));
 const agent=await mount('master_agent','agent-wallet-deposit',{history});
 const {document,navigator}=agent.w;
 let copied;
 Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
 try{
  await agent.until(()=>document.querySelectorAll('.sw-finance-records article').length===3);
  const rows=[...document.querySelectorAll('.sw-finance-records article')];
  for(const [index,label] of ['Approved','Pending','Rejected'].entries()){
   assert.match(rows[index].textContent,new RegExp(label));
   assert.match(rows[index].textContent,/16 463\.50 ETB/);
  }
  rows[0].querySelector('[aria-label^="Copy transaction ID"]').click();
  await agent.until(()=>copied==='TESTREF0');
  [...rows[2].querySelectorAll('button')].find(button=>button.textContent==='View Receipt').click();
  await agent.until(()=>document.querySelector('dialog')?.textContent.includes('TESTREF2'));
  assert.match(document.querySelector('dialog').textContent,/Rejected/);
  assert.equal(agent.calls.some(call=>call.method==='POST'),false);
  assert.deepEqual(agent.errors,[]);
 }finally{agent.dom.window.close();}
});

test('Create opens the existing Player account action with the authorized fields and Cancel',async()=>{
 const agent=await mount('agent','agents',{permissions:{create_players:true}});
 const {document}=agent.w;
 try{
  const create=document.querySelector('[aria-label="Create"]');
  assert.ok(create);
  create.click();
  await agent.until(()=>document.querySelector('dialog')?.textContent.includes('Create Player'));
  const form=document.querySelector('dialog form');
  for(const field of ['username','phone','password','password_repeat'])assert.ok(form.elements[field]);
  form.elements.username.value='fixtureplayer';
  form.elements.phone.value='0910000000';
  form.elements.password.value='fixture-test-pass';
  form.elements.password_repeat.value='different-fixture';
  form.requestSubmit();
  await agent.until(()=>form.textContent.includes('Passwords do not match.'));
  assert.equal(agent.calls.some(call=>call.path==='users'&&call.method==='POST'),false);
  form.elements.password_repeat.value=form.elements.password.value;
  form.requestSubmit();
  await agent.until(()=>agent.calls.some(call=>call.path==='users'&&call.method==='POST'));
  const payload=JSON.parse(agent.calls.find(call=>call.path==='users'&&call.method==='POST').body);
  assert.deepEqual([payload.role,payload.username,payload.phone],['player','fixtureplayer','0910000000']);
  assert.equal('password_repeat' in payload,false);
  assert.deepEqual(agent.errors,[]);
 }finally{agent.dom.window.close();}
});

test('Agent currency uses the account currency and Format Settings only saves changes',async()=>{
 const agent=await mount('agent','profile');
 const {document}=agent.w;
 const button=(text,root=document)=>[...root.querySelectorAll('button')].find(node=>node.textContent.trim()===text);
 try{
  document.querySelector('[aria-label="Account menu"]').click();
  await agent.until(()=>document.querySelector('.aw-profile-menu'));
  [...document.querySelectorAll('.aw-profile-menu button')].find(node=>node.textContent.includes('Currency')).click();
  await agent.until(()=>button('ETB',document.querySelector('dialog')||document)?.getAttribute('aria-pressed')==='true');
  assert.equal(document.querySelector('dialog').textContent.includes('Credit Line'),false);
  button('Currency',document.querySelector('dialog')).click();
  await agent.until(()=>document.querySelector('.aw-profile-menu'));
  document.querySelector('.aw-profile-menu [aria-label="Profile"]').click();
  await agent.until(()=>button('Format Settings'));
  button('Format Settings').click();
  await agent.until(()=>button('Save'));
  assert.equal(button('Save').disabled,true);
  const format=[...document.querySelectorAll('.aw-profile select')].find(node=>node.value==='space');
  format.value='comma';
  format.dispatchEvent(new agent.w.Event('change',{bubbles:true}));
  await agent.until(()=>!button('Save').disabled);
  button('Save').click();
  await agent.until(()=>button('Save').disabled);
  assert.equal(JSON.parse(agent.w.localStorage.getItem('superwin:agent:format')).numberFormat,'comma');
  assert.deepEqual(agent.errors,[]);
 }finally{agent.dom.window.close();}
});

test('Agent permissions uses the Resources sheet and opens the selected group',async()=>{
 const agent=await mount('sub_agent','permissions');
 const {document}=agent.w;
 try{
  document.querySelector('[aria-label="Resources: All"]').click();
  await agent.until(()=>document.querySelectorAll('.aw-resources button').length===11);
  const options=[...document.querySelectorAll('.aw-resources button')];
  assert.deepEqual(options.map(button=>button.textContent),['All','Bet Shops','Cashiers','Bet Shop Managers','Bets','Permissions','Agents','Players','Reports','Payments','Dashboard']);
  assert.equal(options[0].getAttribute('aria-pressed'),'true');
  options.at(-1).click();
  await agent.until(()=>document.querySelector('.aw-permission-group summary')?.textContent==='Dashboard');
  assert.equal(document.querySelectorAll('.aw-permission-group').length,1);
  assert.equal(document.querySelector('.aw-permission-group').open,true);
  assert.equal(document.querySelector('dialog'),null);
  assert.deepEqual(agent.errors,[]);
 }finally{agent.dom.window.close();}
});


test('Owner planning buttons post exact values, retry the same key and update the existing dashboard',async()=>{
 let state={mode:'forecast_only',revision:0,state:'not_configured',plan:null,projection:null,history:[]},rejectOnce=true;
 const posted=[];
 const a=await mount('owner','owner-center',{planHandler:async(method,body)=>{
  if(method==='GET')return state;
  posted.push(body);
  if(rejectOnce){rejectOnce=false;throw Error('fixture network interruption');}
  assert.equal(body.expectedRevision,state.revision);
  state={...state,revision:state.revision+1,plan:body.plan||state.plan,state:body.operation==='save'?(state.plan?state.state:'saved'):({start:'monitoring',pause:'paused',resume:'monitoring',stop:'stopped'})[body.operation]};
  state.projection=calculateOwnerPlan(state.plan);
  state.history=[{revision:state.revision,operation:body.operation,state:state.state,updatedAt:'2026-12-23T01:00:00Z'},...state.history];
  return{ok:true,...state};
 }});
 const d=a.w.document,section=()=>d.querySelector('[aria-label="Owner round and financial planning"]');
 const button=label=>[...(section()?.querySelectorAll('button')||[])].find(b=>b.textContent.trim()===label);
 try{
  await a.until(()=>button('Save plan'));
  let form=section().querySelector('form');
  form.elements.winBps.value='98';form.elements.lossBps.value='20';form.requestSubmit();
  await a.until(()=>section().textContent.includes('WIN + LOST must not exceed 100%'));
  assert.equal(posted.length,0);
  form.elements.winBps.value='50';form.requestSubmit();
  await pause();
  await a.until(()=>button('Save plan')&&!button('Save plan').disabled&&posted.length===1);
  button('Save plan').click();
  await a.until(()=>section().textContent.includes('Revision 1'));
  assert.equal(posted.length,2);assert.equal(posted[0].key,posted[1].key);
  assert.deepEqual([state.plan.betsMinor,state.plan.winTimeMinor,state.plan.operatingMinor],['10000000','100000','100000']);
  assert.equal(state.projection.profitMinor,'215000');
  assert.match(section().textContent,/2 150\.00/);
  assert.equal(d.querySelectorAll('h1').length,1);
  button('Start monitoring').click();await a.until(()=>section().textContent.includes('Revision 2'));
  form=section().querySelector('form');form.elements.rtpBps.value='98';form.requestSubmit();
  await a.until(()=>section().textContent.includes('Revision 3'));
  assert.equal(state.state,'monitoring');assert.equal(state.projection.profitMinor,'-34000');
  button('Pause').click();await a.until(()=>button('Resume'));
  button('Resume').click();await a.until(()=>button('Pause'));
  button('Stop').click();await a.until(()=>button('Start monitoring'));
  assert.ok(a.calls.filter(c=>c.method==='POST').every(c=>c.path==='control-center'&&c.search==='?section=owner-plan'));
  assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});

test('Agent cannot see Owner planning or request its endpoint',async()=>{
 const a=await mount('agent','owner-center');
 try{await a.until(()=>a.w.document.querySelector('.aw-app'));await pause();assert.equal(a.w.document.querySelector('[aria-label="Owner round and financial planning"]'),null);assert.equal(a.calls.some(c=>c.search==='?section=owner-plan'),false);assert.deepEqual(a.errors,[]);}finally{a.dom.window.close();}
});
