import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import {randomUUID} from 'node:crypto';
import {patchAgentWorkspace} from '../agent-workspace/ui.mjs';
const{JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');
const base=gunzipSync(Buffer.from(readFileSync(new URL('../core-owner-spin-20261210/baseline/agent-before-workspace.js.gz.b64',import.meta.url),'utf8').trim(),'base64')).toString();
const source=patchAgentWorkspace(base),pause=()=>new Promise(r=>setTimeout(r,15));
const wallet={balance_minor:'9007199254740993',credit_capacity_minor:'100000',credit_available_minor:'75000',credit_outstanding_minor:'25000',commission_earned_minor:'35912',commission_pending_minor:'12456',commission_paid_minor:'23456'};
async function mount(role,view='agents',{failSummary=false}={}){
 const errors=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/navigation|scrollTo/.test(e.message))errors.push(e.message);});vc.on('error',(...v)=>errors.push(v.join(' ')));
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://agentsystem.superwinn.net/#page='+view,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window;
 w.scrollTo=()=>{};w.AbortController=AbortController;w.crypto.randomUUID=randomUUID;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const user={id:'fixture',public_id:'100002',username:'Test Agent',name:'Agent',role,status:'active',balance:'1',currency:'ETB',permissions:{}};
 let summaryFailed=false;
 w.fetch=async(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,w.location.origin),path=url.pathname.slice(5);calls.push({path,method:init.method||'GET',query:url.search});assert.equal(init.method||'GET','GET');
  let data;
  if(path==='management-finance'){
   if(url.searchParams.has('summary')&&failSummary&&!summaryFailed){summaryFailed=true;return Response.json({error:'Report temporarily unavailable'},{status:503});}
   data={actor:user,owner:role==='owner',self:wallet,as_of:'2026-12-14T12:00:00Z',from:'2026-12-01T00:00:00+03:00',to:'2026-12-14T23:59:59+03:00',currency:'ETB',moneyUnit:'MINOR',next:null,
    accounts:[{id:'child',public_id:'100100',username:'Child <img src=x onerror=alert(1)>',parent_username:'Test Agent',tier:'sub_agent',role:'agent',status:'active',...wallet,commission_period_minor:'1000',commission_period_paid_minor:'500'}],
    profit:role==='owner'?{bets_minor:'100000',returns_minor:'40000',adjustments_minor:'-4000',ggr_minor:'56000',commission_minor:'37342',recorded_costs_minor:'1250',net_after_recorded_costs_minor:'17408',basis:'Posted game ledger. Deposits are excluded.',costs_note:'Only recorded expenses are included.'}:null};
  }else data=path==='me'?user:path==='config'?{portal:'agent',brand:'Superwin',currency:'ETB'}:path==='agent-creation'?{actor:{tier:'agent'},can_create_agents:false,agent_tiers:[],allowed_tiers:[]}:path==='users'?[user]:path==='operations'?{deposits:[],withdrawals:[],rounds:[],transfers:[]}:['notifications','favourites','commissions'].includes(path)?[]:{};
  return Response.json(data);
 };
 w.eval(source);const until=async fn=>{for(let i=0;i<120;i++){if(fn())return;await pause();}throw Error(w.document.body.textContent.slice(-1800)+'; '+errors.join('|'));};
 await until(()=>w.document.querySelector('.aw-app'));return{dom,w,errors,calls,until};
}
test('each staff balance popup presents exact balance, credit and commission with only lazy reads',async()=>{
 for(const role of['owner','agent','cashier']){
  const a=await mount(role);try{
   assert.equal(a.calls.filter(c=>c.path==='management-finance').length,0);
   a.w.document.querySelector('[aria-label="Balance"]').click();await a.until(()=>a.w.document.querySelector('.aw-finance-summary dd'));
   const section=a.w.document.querySelector('.aw-finance-summary'),labels=[...section.querySelectorAll('dt')].map(n=>n.textContent);
   assert.deepEqual(labels,['Balance','Credit','Credit Line']);
   assert.equal(section.querySelectorAll('dd').length,3);assert.equal(section.querySelector('.aw-balance-currency').textContent,'ETB');assert.equal(section.querySelectorAll('dd')[1].textContent,'-250.00');assert.equal(section.querySelectorAll('dd')[2].textContent,'1 000.00');
   assert.equal(section.querySelector('dd').textContent.replaceAll(/[ ,]/g,''),'90071992547409.93');
   assert.equal(section.querySelector('.aw-finance-cards'),null);assert.equal(section.querySelector('.aw-spinner'),null);
   assert.equal(a.calls.filter(c=>c.path==='management-finance').length,1);assert(a.calls.every(c=>c.method==='GET'));assert.deepEqual(a.errors,[]);
  }finally{a.dom.window.close();}
 }
});
test('unavailable summary stays visibly unavailable and Refresh recovers actual funds',async()=>{
 const a=await mount('agent','agents',{failSummary:true});try{
  a.w.document.querySelector('[aria-label="Balance"]').click();await a.until(()=>a.w.document.querySelector('.aw-finance-summary [role=alert]'));
  assert.equal(a.w.document.querySelectorAll('.aw-finance-summary dd')[1].textContent,'—');
  [...a.w.document.querySelectorAll('.aw-finance-summary button')].find(b=>b.textContent==='Refresh').click();await a.until(()=>a.w.document.querySelector('.aw-finance-summary dd'));assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
