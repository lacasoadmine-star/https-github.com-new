import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {randomUUID} from 'node:crypto';
import {installPlayerServices} from './client.mjs';
const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');

function page(url='https://superwinn.net/?view=home',withNavigation=false){
  const dom=new JSDOM('<body><div class="app player"><header class="player-header"></header>'+(withNavigation?'<nav class="bottom-nav"><button>Deposit</button></nav>':'')+'</div></body>',{url,pretendToBeVisual:true});
  const win=dom.window;
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  win.HTMLDialogElement.prototype.close=function(){this.open=false;};
  return dom;
}

test('payment shortcuts preserve the intended native page when bottom navigation is absent',()=>{
  for(const [kind,expected] of [['deposit','/?view=deposit'],['withdraw','/?view=deposit&payment=withdraw']]){
    const dom=page(),window=dom.window,doc=window.document,assigned=[];
    const win={location:{pathname:'/',search:'',assign:href=>assigned.push(href)},MutationObserver:window.MutationObserver,requestAnimationFrame:window.requestAnimationFrame.bind(window),setTimeout:window.setTimeout.bind(window)};
    const client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Payment navigation must not call an API')});
    try{
      client.open('support');doc.querySelector('.sw-quick-'+kind).click();
      assert.deepEqual(assigned,[expected]);assert.equal(doc.querySelector('dialog'),null);
    }finally{client.dispose();window.close();}
  }
});

test('withdrawal fallback URL resumes the retained native control once after payment page mounts',async()=>{
  const dom=page('https://superwinn.net/?view=deposit&payment=withdraw',true),win=dom.window,doc=win.document;
  let deposits=0,withdrawals=0;
  doc.querySelector('.bottom-nav button').onclick=()=>{
    deposits++;win.setTimeout(()=>{const section=doc.createElement('section');section.className='payment-page';const button=doc.createElement('button');button.className='payment-choice withdrawal';button.textContent='Withdrawal';button.onclick=()=>withdrawals++;section.append(button);doc.body.append(section);},30);
  };
  const client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Opening a native form must not submit money')});
  try{
    for(let i=0;i<40&&withdrawals===0;i++)await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(deposits,1);assert.equal(withdrawals,1);
    doc.body.append(doc.createElement('span'));await new Promise(resolve=>setTimeout(resolve,40));
    assert.equal(deposits,1);assert.equal(withdrawals,1);
  }finally{client.dispose();win.close();}
});

test('an available native Deposit control is used directly without changing location or submitting money',()=>{
  const dom=page(undefined,true),window=dom.window,doc=window.document,assigned=[];let clicks=0;
  doc.querySelector('.bottom-nav button').onclick=()=>clicks++;
  const win={location:{pathname:'/',search:'',assign:href=>assigned.push(href)},MutationObserver:window.MutationObserver,requestAnimationFrame:window.requestAnimationFrame.bind(window),setTimeout:window.setTimeout.bind(window)};
  const client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Deposit navigation must not call an API')});
  try{client.open('support');doc.querySelector('.sw-quick-deposit').click();assert.equal(clicks,1);assert.deepEqual(assigned,[]);}
  finally{client.dispose();window.close();}
});

test('native Deposit cancels a pending Withdraw even before the payment page has mounted',()=>{
  const dom=page(undefined,true),window=dom.window,doc=window.document,timers=[];let deposits=0,withdrawals=0;
  const deposit=doc.querySelector('.bottom-nav button');deposit.onclick=()=>deposits++;
  const win={location:window.location,MutationObserver:window.MutationObserver,requestAnimationFrame:window.requestAnimationFrame.bind(window),setTimeout:fn=>timers.push(fn)};
  const client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Payment navigation must not call an API')});
  try{
    client.open('support');doc.querySelector('.sw-quick-withdraw').click();assert.equal(deposits,1);assert.equal(timers.length,1);
    deposit.click();assert.equal(deposits,2);
    const section=doc.createElement('section'),button=doc.createElement('button');section.className='payment-page';button.className='payment-choice withdrawal';button.textContent='Withdrawal';button.onclick=()=>withdrawals++;section.append(button);doc.body.append(section);
    for(const callback of timers.splice(0))callback();assert.equal(withdrawals,0);assert.equal(timers.length,0);
  }finally{client.dispose();window.close();}
});

test('a queued observer frame cannot mount services or navigate after disposal',async()=>{
  const dom=page('https://superwinn.net/?view=deposit&payment=withdraw'),window=dom.window,doc=window.document,frames=[];let deposits=0;
  const win={location:window.location,MutationObserver:window.MutationObserver,requestAnimationFrame:fn=>frames.push(fn),setTimeout:window.setTimeout.bind(window)};
  const client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Disposed navigation must not call an API')});
  try{
    const nav=doc.createElement('nav'),button=doc.createElement('button');nav.className='bottom-nav';button.textContent='Deposit';button.onclick=()=>deposits++;nav.append(button);doc.body.append(nav);
    await Promise.resolve();assert.ok(frames.length>0);
    client.dispose();for(const frame of frames.splice(0))frame();assert.equal(deposits,0);assert.equal(doc.documentElement.dataset.swServices,undefined);
  }finally{client.dispose();window.close();}
});

const baseline=process.env.AGENT_BASELINE_JS?await readFile(process.env.AGENT_BASELINE_JS,'utf8'):null;
async function nativePlayerFixture({direct=false}={}){
  const errors=[],requests=[],vc=new VirtualConsole();
  vc.on('jsdomError',error=>{if(!/navigation|scrollTo/.test(error.message))errors.push(error.message);});
  vc.on('error',(...items)=>errors.push(items.map(String).join(' ')));
  const dom=new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>',{url:'https://player-qa.invalid/?view=deposit'+(direct?'':'&payment=withdraw'),runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
  const win=dom.window,doc=win.document,state={signedIn:false,denyLogin:false};let client;
  const user={id:'fixture-player',public_id:100501,username:'QA_Player',role:'player',status:'active',balance:'23400',currency:'ETB'};
  win.scrollTo=()=>{};win.crypto.randomUUID=randomUUID;win.AbortController=AbortController;
  win.HTMLDialogElement.prototype.showModal=function(){this.open=true;};win.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
  win.fetch=async(input,init={})=>{
    const url=new URL(typeof input==='string'?input:input.url,win.location.href);assert.equal(url.origin,'https://player-qa.invalid');
    const path=url.pathname.slice(5),method=init.method||'GET',body=init.body?JSON.parse(init.body):undefined;requests.push({path,method,body});
    if(path==='config')return json({portal:'player',currency:'ETB',games:[],site:'Superwin',telegram:{connected:false},payment_methods:[]});
    if(path==='me')return state.signedIn?json(user):json({error:'Login required'},401);
    if(path==='login'){assert.equal(method,'POST');if(state.denyLogin)return json({error:'Isolated invalid login'},401);state.signedIn=true;return json(user);}
    assert.equal(method,'GET','Only synthetic login is allowed; payment writes must never occur');
    if(path==='sync')return json({revision:'isolated-guest-withdraw'});
    if(['favourites','notifications','commissions','withdrawal-options','withdrawal-history'].includes(path))return json([]);
    if(path==='notification-preferences')return json({muted:false});
    if(path==='history')return json({ledger:[],rounds:[],deposits:[],withdrawals:[]});
    throw Error('Unexpected isolated request '+method+' '+path);
  };
  const pause=(ms=20)=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(fn,label){for(let i=0;i<150;i++){if(fn())return;await pause();}throw Error(label+'; errors='+JSON.stringify(errors)+'; requests='+JSON.stringify(requests.map(({path,method})=>({path,method}))));}
  async function fill(selector,value){const input=doc.querySelector(selector);assert.ok(input,selector);Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new win.Event('input',{bubbles:true}));await pause();}
  async function login(){await fill('.auth-form [name=username]','isolated-player');await fill('.auth-form [name=password]','isolated-password');doc.querySelector('.auth-form').dispatchEvent(new win.Event('submit',{bubbles:true,cancelable:true}));}
  try{
    new Script(baseline).runInContext(dom.getInternalVMContext());
    await until(()=>doc.querySelector('.bottom-nav button'),'retained native Player navigation');
    client=installPlayerServices({doc,win,fetcher:()=>assert.fail('Payment navigation must not call an API')});
    if(direct){
      [...doc.querySelectorAll('.bottom-nav button')].find(button=>button.textContent.trim()==='Deposit').click();
      await until(()=>doc.querySelector('.payment-page button.payment-choice.withdrawal'),'native Withdrawal choice');
      doc.querySelector('.payment-page button.payment-choice.withdrawal').click();
    }
    await until(()=>doc.querySelector('.player-dialog.dialog-login .auth-form'),'native login from guest Withdraw');
    await pause(40);
    return {win,doc,state,requests,errors,pause,until,login,client,dispose(){client.dispose();win.close();}};
  }catch(error){client?.dispose();win.close();throw error;}
}

test('guest Withdraw resumes the original native form only after a successful native login',async context=>{
  if(!baseline)return context.skip('Set AGENT_BASELINE_JS to the retained shared compiled frontend.');
  const f=await nativePlayerFixture();
  try{
    f.state.denyLogin=true;await f.login();await f.until(()=>f.doc.querySelector('.auth-error')?.textContent==='Isolated invalid login','original login error');
    assert.equal(f.doc.querySelector('.dialog-withdrawal'),null);assert.equal(f.requests.some(r=>r.path==='withdrawal-options'),false);
    f.state.denyLogin=false;await f.login();await f.until(()=>f.doc.querySelector('.dialog-withdrawal')&&f.requests.some(r=>r.path==='withdrawal-options'),'native withdrawal after login');
    assert.equal(f.doc.querySelectorAll('.dialog-withdrawal').length,1);assert.equal(f.doc.querySelector('.auth-form'),null);
    const writes=f.requests.filter(r=>r.method!=='GET');assert.equal(writes.length,2);for(const request of writes){assert.equal(request.path,'login');assert.deepEqual(request.body,{username:'isolated-player',password:'isolated-password'});}
    f.doc.querySelector('.dialog-withdrawal [aria-label="Close dialog"]').click();await f.pause(40);
    f.doc.body.append(f.doc.createElement('span'));await f.pause(40);assert.equal(f.doc.querySelector('.dialog-withdrawal'),null);assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
});

test('the direct native Withdrawal choice also resumes its original form after guest login',async context=>{
  if(!baseline)return context.skip('Set AGENT_BASELINE_JS to the retained shared compiled frontend.');
  const f=await nativePlayerFixture({direct:true});
  try{
    await f.login();await f.until(()=>f.doc.querySelector('.dialog-withdrawal')&&f.requests.some(r=>r.path==='withdrawal-options'),'direct native withdrawal after login');
    assert.equal(f.doc.querySelectorAll('.dialog-withdrawal').length,1);assert.equal(f.doc.querySelector('.auth-form'),null);
    const writes=f.requests.filter(r=>r.method!=='GET');assert.equal(writes.length,1);assert.equal(writes[0].path,'login');assert.deepEqual(writes[0].body,{username:'isolated-player',password:'isolated-password'});assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
});

test('cancelling guest Withdraw does not reopen withdrawal after a later unrelated login',async context=>{
  if(!baseline)return context.skip('Set AGENT_BASELINE_JS to the retained shared compiled frontend.');
  const f=await nativePlayerFixture();
  try{
    f.doc.querySelector('.dialog-login [aria-label="Close dialog"]').click();await f.pause(40);
    [...f.doc.querySelectorAll('.player-header button')].find(button=>button.textContent.trim()==='Login').click();
    await f.until(()=>f.doc.querySelector('.auth-form'),'unrelated native login');await f.login();
    await f.until(()=>f.doc.querySelector('.player-header.signed-in-header')&&!f.doc.querySelector('.auth-form'),'successful later login');await f.pause(80);
    assert.equal(f.doc.querySelector('.dialog-withdrawal'),null);assert.equal(f.requests.some(r=>r.path==='withdrawal-options'),false);assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
});

test('choosing native or support Deposit clears the pending guest Withdrawal continuation',async context=>{
  if(!baseline)return context.skip('Set AGENT_BASELINE_JS to the retained shared compiled frontend.');
  for(const shortcut of ['native','support']){
    const f=await nativePlayerFixture();
    try{
      if(shortcut==='native')[...f.doc.querySelectorAll('.bottom-nav button')].find(button=>button.textContent.trim()==='Deposit').click();
      else {f.client.open('support');f.doc.querySelector('.sw-quick-deposit').click();}
      await f.login();await f.until(()=>f.doc.querySelector('.player-header.signed-in-header')&&!f.doc.querySelector('.auth-form'),'login after choosing Deposit');await f.pause(80);
      assert.equal(f.doc.querySelector('.dialog-withdrawal'),null);assert.equal(f.requests.some(r=>r.path==='withdrawal-options'),false);assert.deepEqual(f.errors,[]);
    }finally{f.dispose();}
  }
});
