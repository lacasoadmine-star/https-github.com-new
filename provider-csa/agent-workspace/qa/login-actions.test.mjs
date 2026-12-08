import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');
import {AWPlayerPaymentAllowed,patchAgentWorkspace} from '../ui.mjs';

test('Player payment presentation respects returned grants and active staff roles',()=>{
  const base={role:'agent',status:'active',permissions:{deposit_players:true,withdraw_players:true}};
  assert.equal(AWPlayerPaymentAllowed(base,'deposit'),true);
  assert.equal(AWPlayerPaymentAllowed(base,'withdraw'),true);
  assert.equal(AWPlayerPaymentAllowed({...base,role:'cashier'},'deposit'),true);
  assert.equal(AWPlayerPaymentAllowed({...base,role:'player'},'deposit'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,status:'blocked'},'withdraw'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,permissions:{}},'deposit'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,permissions:{deposits:true}},'deposit'),true);
  assert.equal(AWPlayerPaymentAllowed({...base,permissions:{deposit_players:false,deposits:true}},'deposit'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,permissions:{deposit_players:true,deposits:false}},'deposit'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,permissions:{deposit_players:'true'}},'deposit'),false);
  assert.equal(AWPlayerPaymentAllowed({...base,role:'owner',permissions:{}},'deposit'),true);
  assert.equal(AWPlayerPaymentAllowed({...base,role:'owner'},'unknown'),false);
});

const original=process.env.AGENT_BASELINE_JS?await readFile(process.env.AGENT_BASELINE_JS,'utf8'):null;
const candidate=original?patchAgentWorkspace(original):null;
test('presentation injection preserves original login form, authentication and logout handlers byte for byte',context=>{
  if(!original)return context.skip('Set AGENT_BASELINE_JS to the exported pre-workspace frontend.');
  for(const [start,end] of [['function bm(', 'function f1('],['async function vl(', 'async function Dt('],['async function Dt(', 'const It=']]){
    const before=original.slice(original.indexOf(start),original.indexOf(end,original.indexOf(start)));
    const after=candidate.slice(candidate.indexOf(start),candidate.indexOf(end,candidate.indexOf(start))).replace('id:"superwin-agent-username",autoComplete:"section-superwin-agent username"','autoComplete:"username"').replace('id:"superwin-agent-password",autoComplete:"section-superwin-agent current-password"','autoComplete:"current-password"');
    assert.ok(before.length>60);assert.equal(after,before);
  }
  assert.equal(candidate.split('a.jsx(AWLogin,{').length,2);
  assert.equal(candidate.includes('a.jsx(f1,{'),false);
  new Script(candidate);
});

test('original guest login/logout and restored Player actions work with isolated fixture APIs',async context=>{
  if(!candidate)return context.skip('Set AGENT_BASELINE_JS to the exported pre-workspace frontend.');
  const errors=[],requests=[],checks=[],vc=new VirtualConsole();
  vc.on('jsdomError',error=>{if(!/navigation|scrollTo/.test(error.message))errors.push(error.stack||error.message);});
  vc.on('error',(...items)=>errors.push(items.map(String).join(' ')));
  const dom=new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>',{url:'https://agent-qa.invalid/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
  const w=dom.window,d=w.document;let signedIn=false,denyLogin=true;
  const user={id:'fixture-agent',public_id:100100,username:'QA_Agent',role:'agent',status:'active',balance:'100000',currency:'ETB',permissions:{deposit_players:true,withdraw_players:true},credit_facility:{outstanding:'0',available:'0'}};
  const player={id:'fixture-player',public_id:100501,username:'QA_Player',role:'player',status:'active',currency:'ETB'};
  w.scrollTo=()=>{};w.crypto.randomUUID=randomUUID;w.AbortController=AbortController;
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
  w.fetch=async(input,init={})=>{
    const url=new URL(typeof input==='string'?input:input.url,w.location.href);assert.equal(url.origin,'https://agent-qa.invalid');
    const method=init.method||'GET',body=init.body?JSON.parse(init.body):undefined;requests.push({path:url.pathname,method,body});
    const path=url.pathname.slice(5);
    if(path==='config')return json({portal:'agent',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false}});
    if(path==='me')return signedIn?json(user):json({error:'Login required'},401);
    if(path==='login'){assert.equal(method,'POST');if(denyLogin)return json({error:'Isolated invalid login'},401);signedIn=true;return json(user);}
    if(path==='logout'){assert.equal(method,'POST');signedIn=false;return json({ok:true});}
    assert.equal(method,'GET','No financial or account mutation is allowed in this fixture');
    if(path==='users')return json([user,player]);
    if(path==='lookup')return json(player);
    if(path==='sync')return json({revision:'isolated-login-actions'});
    if(['favourites','notifications','commissions'].includes(path))return json([]);
    if(path==='notification-preferences')return json({muted:false});
    if(path==='operations')return json({deposits:[],withdrawals:[],rounds:[],transfers:[]});
    if(path==='agent-payment-history')return json({deposits:[],withdrawals:[]});
    throw Error('Unexpected isolated request '+method+' '+url.pathname);
  };
  const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
  async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await pause();}throw Error(label+'; errors='+JSON.stringify(errors)+'; requests='+JSON.stringify(requests.map(({path,method})=>({path,method})))+'; body='+d.body.textContent.slice(0,1000));}
  async function fill(selector,value){const el=d.querySelector(selector);assert.ok(el,selector);Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,'value').set.call(el,value);el.dispatchEvent(new w.Event('input',{bubbles:true}));await pause();}
  const submit=selector=>d.querySelector(selector).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  try{
    new Script(candidate).runInContext(dom.getInternalVMContext());
    await until(()=>d.querySelector('.aw-login-page form')&&d.title==='Superwin Agent System','guest sign-in');
    assert.equal(d.title,'Superwin Agent System');assert.ok(d.querySelector('.aw-login-header svg[aria-label=Superwin]'));assert.ok(d.querySelector('.aw-login-aside .aw-superwin-logo'));
    assert.equal(d.querySelectorAll('form').length,1);assert.equal(d.querySelectorAll('[name=username]').length,1);assert.equal(d.querySelectorAll('[name=password]').length,1);
    assert.equal(d.querySelector('[name=username]').autocomplete,'section-superwin-agent username');assert.equal(d.querySelector('[name=password]').autocomplete,'section-superwin-agent current-password');
    assert.equal(d.querySelector('[name=password]').type,'password');d.querySelector('[aria-label="Show password"]').click();await pause();assert.equal(d.querySelector('[name=password]').type,'text');d.querySelector('[aria-label="Hide password"]').click();await pause();
    checks.push('Original credential fields, password toggle and own-brand guest wrapper retained');
    await fill('[name=username]','isolated-user');await fill('[name=password]','isolated-password');submit('.aw-login-page form');
    await until(()=>d.querySelector('.auth-error')?.textContent==='Isolated invalid login','original error state');assert.equal(d.querySelector('.aw-login-page form button[type=submit],.aw-login-page form>button').disabled,false);
    denyLogin=false;submit('.aw-login-page form');await until(()=>d.querySelector('.aw-app'),'successful fixture login');
    const loginRequests=requests.filter(x=>x.path==='/api/login');assert.equal(loginRequests.length,2);for(const req of loginRequests)assert.deepEqual(req.body,{username:'isolated-user',password:'isolated-password'});
    checks.push('Original failed/successful login payloads and error rendering unchanged');
    w.location.hash='page=players';await until(()=>d.querySelector('.aw-player-actions'),'Players payment actions');
    d.querySelector('.aw-player-deposit').click();await until(()=>d.querySelector('dialog[open] [aria-label="Find By"]'),'retained Player transfer lookup');
    await fill('dialog[open] input[placeholder="Enter Player ID"]','100501');submit('dialog[open] form');await until(()=>d.querySelector('dialog[open] [name=amount]'),'looked-up Player transfer form');
    assert.equal(d.querySelector('dialog[open] [name=funding]').value,'balance');assert.ok(d.querySelector('dialog[open]').textContent.includes('QA_Player'));assert.ok(requests.some(x=>x.path==='/api/lookup'&&x.method==='GET'));
    d.querySelector('dialog[open] header button').click();await until(()=>!d.querySelector('dialog[open]'),'close deposit');
    d.querySelector('.aw-player-withdraw').click();await until(()=>d.querySelector('dialog[open] input[placeholder="Enter Security Code"]'),'retained withdrawal form');
    assert.equal(d.querySelector('dialog[open] input[placeholder="Enter Security Code"]').getAttribute('pattern'),'(?:[A-Z]{5}|[0-9]{5})');assert.equal(d.querySelector('dialog[open] input[placeholder="Enter Player ID"]').getAttribute('pattern'),'[0-9]{1,20}');
    d.querySelector('dialog[open] header button').click();await until(()=>!d.querySelector('dialog[open]'),'close withdrawal');
    checks.push('Players Deposit and Withdrawal open the retained balance-funded transfer and ticket-code forms');
    d.querySelector('.aw-account-menu').click();await until(()=>d.querySelector('.aw-logout'),'account logout');d.querySelector('.aw-logout').click();await until(()=>d.querySelector('.aw-login-page form')&&d.title==='Superwin Agent System','post-logout sign-in');
    assert.equal(d.title,'Superwin Agent System');assert.equal(d.querySelector('.aw-app'),null);assert.equal(requests.filter(x=>x.path==='/api/logout').length,1);
    checks.push('Original logout returns to the new public sign-in wrapper without retaining dashboard markup');
    user.permissions={deposit_players:false,withdraw_players:false,deposits:true,withdrawals:true};
    await fill('[name=username]','isolated-user');await fill('[name=password]','isolated-password');submit('.aw-login-page form');await until(()=>d.querySelector('.aw-app'),'denied-grant fixture login');
    w.location.hash='page=players';await until(()=>d.querySelector('.aw-data[aria-label=Players]'),'denied Player actions');
    assert.equal(d.querySelector('.aw-player-actions'),null);assert.equal(d.querySelector('.aw-player-deposit'),null);assert.equal(d.querySelector('.aw-player-withdraw'),null);
    d.querySelector('[aria-label="Deposit and withdrawal"]').click();await until(()=>d.querySelector('dialog[open] .aw-action-menu'),'money choices');
    [...d.querySelectorAll('dialog[open] button')].find(el=>el.textContent==='Deposit').click();await pause();
    assert.equal([...d.querySelectorAll('dialog[open] button')].some(el=>el.textContent==='To Player'),false);
    checks.push('Explicitly denied Player grants hide both new shortcuts and the existing header Player choice');
    const writes=requests.filter(x=>x.method!=='GET');assert.equal(writes.length,4);assert.ok(writes.every(x=>['/api/login','/api/logout'].includes(x.path)));assert.deepEqual(errors,[]);
    if(process.env.AGENT_LOGIN_EVIDENCE)await writeFile(process.env.AGENT_LOGIN_EVIDENCE,JSON.stringify({kind:'Compiled React with isolated fixture APIs',compiledSha256:createHash('sha256').update(candidate).digest('hex'),checks,consoleErrors:errors,syntheticAuthRequests:writes.length,financialRequests:0,productionRequests:0},null,2)+'\n');
  }finally{dom.window.close();}
});
