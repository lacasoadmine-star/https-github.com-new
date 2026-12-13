import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import {Script} from 'node:vm';import {randomUUID} from 'node:crypto';
import {patchAgentWorkspace} from '../agent-workspace/ui.mjs';
const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');
const base=gunzipSync(Buffer.from(readFileSync(new URL('../core-owner-spin-20261210/baseline/agent-before-workspace.js.gz.b64',import.meta.url),'utf8').trim(),'base64')).toString(),source=patchAgentWorkspace(base);
const pause=()=>new Promise(r=>setTimeout(r,15));
async function mount(tier,{uncertain=false}={}){
 const errors=[],calls=[],vc=new VirtualConsole();vc.on('jsdomError',e=>{if(!/navigation|scrollTo/.test(e.message))errors.push(e.message);});
 const dom=new JSDOM('<!doctype html><div id="root"></div>',{url:'https://agentsystem.superwinn.net/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc}),w=dom.window;
 w.scrollTo=()=>{};w.crypto.randomUUID=randomUUID;w.AbortController=AbortController;w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const user={id:'fixture-'+tier,public_id:100002,username:'fixture_'+tier,name:'Fixture',role:tier==='owner'?'owner':tier==='cashier'?'cashier':'agent',status:'active',balance:'0',currency:'ETB',permissions:{create_agents:false,deposit_players:true,withdraw_players:true}},all=['master_agent','super_agent','agent','sub_agent'],allowed=tier==='owner'?all:tier==='cashier'?[]:all.slice(all.indexOf(tier)+1),accounts=[user];
 let attempts=0;
 w.fetch=async(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url,w.location.origin),path=url.pathname.slice(5),method=init.method||'GET';const call={path,method};calls.push(call);
  if(path==='agent-creation'){
   if(method==='GET')return Response.json({actor:{id:user.id,username:user.username,tier},allowed_tiers:allowed,can_create_agents:allowed.length>0,currency:'ETB',agent_tiers:[]});
   call.body=JSON.parse(init.body);attempts++;await new Promise(r=>setTimeout(r,50));
   if(uncertain&&attempts===1)throw Error('isolated dropped response');
   const account={id:'created-fixture',public_id:'100900',username:call.body.username,name:call.body.name,role:'agent',status:'active',parent_id:user.id,tier:call.body.tier,balance:'0'};accounts.push(account);
   return Response.json({ok:true,account,parent:{username:user.username}}, {status:201});
  }
  if(method!=='GET')throw Error('Unexpected original mutation: '+path);
  if(path==='config')return Response.json({portal:'agent',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false}});
  if(path==='me')return Response.json(user);
  if(path==='users')return Response.json(accounts);
  if(path==='owner/directory')return Response.json({accounts,counts:{agents:accounts.length,players:0},next:null});
  if(path==='operations')return Response.json({deposits:[],withdrawals:[],rounds:[],transfers:[]});
  if(path==='agent-payment-history')return Response.json({deposits:[],withdrawals:[]});
  if(path==='sync')return Response.json({revision:'fixture'});
  if(path==='notification-preferences')return Response.json({muted:false});
  if(['notifications','favourites','sessions','commissions'].includes(path))return Response.json([]);
  return Response.json({error:'Unspecified isolated read'},{status:404});
 };
 new Script(source).runInContext(dom.getInternalVMContext());const doc=w.document;
 async function until(fn){for(let i=0;i<150;i++){if(fn())return;await pause();}throw Error('UI timeout: '+doc.body.textContent+' errors='+JSON.stringify(errors));}
 async function click(text){const b=[...doc.querySelectorAll('button')].find(b=>b.textContent.trim()===text);assert(b,'Missing '+text);b.click();await pause();}
 await until(()=>doc.querySelector('.aw-app'));await pause();
 return {dom,w,doc,calls,errors,until,click,allowed};
}
test('compiled existing React adds Create inside Owner, Master, Super and Agent dashboards',async t=>{
 for(const tier of['owner','master_agent','super_agent','agent'])await t.test(tier,async()=>{
  const a=await mount(tier);try{
   await a.until(()=>a.doc.querySelector('.aw-create-trigger'));await a.click('Create');await a.click('Agent');await a.until(()=>a.doc.querySelector('.aw-create-agent'));
   const form=a.doc.querySelector('.aw-create-agent');assert.deepEqual([...form.querySelectorAll('select option')].map(o=>o.value),a.allowed);
   form.querySelector('[name=username]').value='isolated_new_agent';form.querySelector('[name=name]').value='Fixture created';form.querySelector('[name=password]').value='isolated-pass-2026';form.querySelector('[name=password_repeat]').value='wrong-password';form.dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));await pause();assert(a.doc.body.textContent.includes('Passwords do not match.'));assert.equal(a.calls.filter(c=>c.method==='POST').length,0);
   form.querySelector('[name=password_repeat]').value='isolated-pass-2026';form.dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));await pause();assert.equal(a.doc.querySelector('dialog[open] header button').disabled,true);
   await a.until(()=>a.doc.querySelector('.aw-agent-created'));const posts=a.calls.filter(c=>c.method==='POST');assert.equal(posts.length,1);assert.equal(posts[0].path,'agent-creation');assert.equal(posts[0].body.currency,'ETB');assert.equal(posts[0].body.tier,a.allowed[0]);assert(!('role'in posts[0].body));assert(!('parent_id'in posts[0].body));assert(!('balance'in posts[0].body));assert(!a.doc.body.textContent.includes('isolated-pass-2026'));
   assert(a.doc.querySelector('.aw-header [aria-label="Balance"]'));assert(a.doc.querySelector('.aw-header [aria-label="Deposit and withdrawal"]'));assert.deepEqual(a.errors,[]);
  }finally{a.dom.window.close();}
 });
});
test('sub-agent/cashier gain no higher-tier creation and uncertain form retries keep one request key',async()=>{
 for(const tier of['sub_agent','cashier']){const a=await mount(tier);try{assert.equal(a.doc.querySelector('.aw-create-trigger'),null);assert.deepEqual(a.errors,[]);}finally{a.dom.window.close();}}
 const a=await mount('master_agent',{uncertain:true});try{
  await a.until(()=>a.doc.querySelector('.aw-create-trigger'));await a.click('Create');await a.click('Agent');const form=a.doc.querySelector('.aw-create-agent');
  for(const[name,value]of Object.entries({username:'retry_agent',name:'Retry fixture',password:'isolated-pass-2026',password_repeat:'isolated-pass-2026'}))form.querySelector('[name='+name+']').value=value;
  form.dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));await a.until(()=>a.doc.body.textContent.includes('Retry the same request.'));assert(form.querySelector('fieldset').disabled);
  form.dispatchEvent(new a.w.Event('submit',{bubbles:true,cancelable:true}));await a.until(()=>a.doc.querySelector('.aw-agent-created'));
  const posts=a.calls.filter(c=>c.method==='POST');assert.equal(posts.length,2);assert.deepEqual(posts[0].body,posts[1].body);assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});

test('rapid Close and Create preserves the newly opened action sheet',async()=>{
 const a=await mount('master_agent');try{
  await a.until(()=>a.doc.querySelector('.aw-create-trigger'));a.doc.querySelector('[aria-label="Balance"]').click();await a.until(()=>a.doc.querySelector('dialog[open]'));
  a.doc.querySelector('dialog[open] header button').click();a.doc.querySelector('.aw-create-trigger').click();
  await new Promise(r=>setTimeout(r,220));
  assert(a.doc.querySelector('dialog[open]'),'new Create sheet must outlive previous close animation');
  assert.equal(a.doc.querySelector('dialog[open] h2').textContent,'Create');assert.deepEqual(a.errors,[]);
 }finally{a.dom.window.close();}
});
