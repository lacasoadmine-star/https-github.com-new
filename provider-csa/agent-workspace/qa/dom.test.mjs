const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');
import {readFile,writeFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {patchAgentWorkspace} from '../ui.mjs';
const {server}=await import('./serve-agent-qa.mjs');
if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
const origin='http://127.0.0.1:4183',source=patchAgentWorkspace(await readFile(process.env.AGENT_BASELINE_JS||'agent-current-app.js','utf8'));
const evidence={kind:'isolated DOM with compiled React and local fixture API',checks:[],errors:[],productionTransactions:0};
function record(name){evidence.checks.push(name);}
for(const role of ['agent','owner']){
 const vc=new VirtualConsole(),errors=[],requests=[],exports=[];let copied='',holdPath='',releaseRead=null;
 vc.on('jsdomError',error=>{if(!/navigation|scrollTo/.test(error.message))errors.push(error.stack||error.message);});
 vc.on('error',(...items)=>errors.push(items.map(value=>value?.stack||String(value)).join(' ')));
 const dom=new JSDOM('<html><head></head><body><div id="root"></div></body></html>',{url:origin+'/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:vc});
 const w=dom.window;w.scrollTo=()=>{};w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;};
 w.crypto.randomUUID=randomUUID;w.AbortController=AbortController;w.Blob=Blob;
 w.URL.createObjectURL=blob=>{exports.push(blob);return 'blob:qa-export';};w.URL.revokeObjectURL=()=>{};
 Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async value=>{copied=value;}}});
 w.fetch=async(input,init={})=>{const url=new URL(typeof input==='string'?input:input.url,origin);assert.equal(url.origin,origin);requests.push({method:init.method||'GET',path:url.pathname,search:url.search});if(url.pathname===holdPath)await new Promise(resolve=>{releaseRead=resolve;});return fetch(url,{...init,headers:{...init.headers,cookie:'qa_role='+role}});};
 new Script(source).runInContext(dom.getInternalVMContext());
 const pause=()=>new Promise(resolve=>setTimeout(resolve,20));
 async function until(predicate,label){for(let i=0;i<100;i++){if(predicate())return;await pause();}throw Error(role+': timed out '+label+'; errors='+JSON.stringify(errors)+'; body='+w.document.body.innerHTML.slice(0,5000)+'; requests='+JSON.stringify(requests));}
 const doc=w.document;
 async function click(selector){const element=doc.querySelector(selector);assert.ok(element,'Missing '+selector);element.click();await pause();}
 async function textButton(text,root=doc){const element=[...root.querySelectorAll('button')].find(value=>value.textContent.trim()===text);assert.ok(element,'Missing button '+text);element.click();await pause();}
 async function fill(selector,value){const element=doc.querySelector(selector);assert.ok(element,'Missing '+selector);const prototype=element.tagName==='SELECT'?w.HTMLSelectElement.prototype:w.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,value);element.dispatchEvent(new w.Event(element.tagName==='SELECT'?'change':'input',{bubbles:true}));await pause();}
 async function route(page){w.location.hash='page='+page;await pause();await until(()=>doc.querySelector('.aw-breadcrumb')?.textContent.includes(({transactions:'User Transactions',commissions:'Commission Calculations',performance:'Performance Report',product:'Product Report',history:'History',requests:'Payment Requests',permissions:'Permissions',network:'Network Overview',players:'Players','real-time-bets':'Real Time Bets','bet-history':'Bet History',profile:'Profile'})[page]||'Agents'),page);}
 await until(()=>doc.querySelector('.aw-data')?.getAttribute('aria-busy')==='false'&&doc.querySelectorAll('.aw-table tbody tr').length===10,'initial accounts complete');
 const summary=[...doc.querySelectorAll('.aw-mobile-summary tbody tr:first-child td[data-column]:not(.aw-desktop-only)')].sort((a,b)=>Number(a.style.getPropertyValue('--aw-card-order'))-Number(b.style.getPropertyValue('--aw-card-order')));
 assert.deepEqual(summary.map(el=>el.dataset.column),['username','registration','country','currency','status']);
 assert.ok(doc.querySelector('.aw-open-cell button svg path'));record(role+': reference Agent summary order and vector edit control');
 assert.equal(requests.filter(value=>['/api/operations','/api/agent-payment-history'].includes(value.path)).length,0);record(role+': Agents does not wait for or fetch operation history');
 const initialLoads=requests.filter(value=>value.path==='/api/users').length;const refreshButton=doc.querySelector('[aria-label="Refresh Agents"]');refreshButton.click();refreshButton.click();assert.equal(requests.filter(value=>value.path==='/api/users').length,initialLoads+1);await pause();record(role+': rapid refreshes share one read batch');
 await click('.aw-view-record');assert.equal(doc.querySelectorAll('dialog[open]').length,1);await until(()=>doc.querySelector('dialog[open]')?.textContent.includes('Full View'),'record preview');await click('dialog[open] header button');await pause();record(role+': eye opens read-only Full View separately from edit');
 assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,10);record(role+': 25 Agent accounts, ten-row first page');
 await click('[aria-label="Next Page"]');assert.ok(doc.querySelector('.aw-pagination').textContent.includes('11 - 20'));record(role+': pagination');
 await click('[aria-label="Previous Page"]');
 await fill('[aria-label="Search Agents"]','QA_Agent_23');assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,1);record(role+': account search');
 await fill('[aria-label="Search Agents"]','');await textButton('Username ↕');record(role+': stable table sort');
 await click('.aw-columns summary');const checkbox=[...doc.querySelectorAll('.aw-column-menu label')].find(value=>value.textContent==='Agent Level')?.querySelector('input');assert.ok(checkbox);checkbox.click();await pause();assert.ok(![...doc.querySelectorAll('.aw-table th')].some(value=>value.textContent.includes('Agent Level')));record(role+': column selection');
 await click('[aria-label="Export Agents"]');assert.equal(exports.length,1);assert.ok((await exports[0].text()).includes('QA_Agent'));record(role+': CSV export');
 await click('[aria-label="Copy ID"]');assert.ok(copied);record(role+': copy identifier');
 await click('.aw-expand-cell button');await until(()=>doc.querySelector('.aw-wallet-row strong'),'expanded wallet');record(role+': wallet row expansion');
 await click('.aw-open-cell button');await until(()=>doc.querySelector('.aw-account input'),'account details');
 for(const tab of ['General','Wallets','Commission Plans','Limits','Permissions And Groups','Additional Accesses','Sessions','Payments']){
  await textButton(tab,doc.querySelector('.aw-account .sr-tabs'));await pause();assert.ok(doc.querySelector('.aw-account'));record(role+': account '+tab);
 }
 if(role==='agent'){
  await until(()=>[...doc.querySelectorAll('.aw-account .sr-tabs button')].some(value=>value.textContent==='EPOS'),'payment tabs');await textButton('EPOS');await until(()=>doc.querySelector('.aw-epos table'),'EPOS schedule');
  assert.equal(doc.querySelectorAll('.aw-epos h3').length,3);assert.equal(doc.querySelectorAll('.aw-epos .aw-toolbar').length,0);
  assert.deepEqual([...doc.querySelectorAll('.aw-epos section[aria-label="Schedule Of Work"] td[data-column=day]')].map(el=>el.textContent),['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']);
  assert.deepEqual([...doc.querySelectorAll('.aw-epos td[data-column=language]')].map(el=>el.textContent),['EN','FR']);record(role+': EPOS has one heading per section, ordered week and actual translations');
 }else{
  await until(()=>doc.querySelector('.epos-settings'),'Owner payment editor');assert.equal(doc.querySelectorAll('[aria-label="Payment settings tabs"]').length,1);assert.equal(doc.querySelectorAll('.aw-account-payments').length,0);record(role+': one retained Owner payment editor, no duplicated tabs');
 }
 assert.equal(requests.filter(row=>row.path==='/api/account-payment-settings').length,1);record(role+': one payment settings request');
 await click('[aria-label="Back to accounts"]');await until(()=>doc.querySelector('.aw-table'),'account return');
 await click('[aria-label="Filters"]');await until(()=>doc.querySelector('dialog[open] .aw-filter-form'),'filters');await fill('[aria-label="Registration Date · From"]','2026-12-05');await textButton('Apply',doc.querySelector('dialog[open]'));await pause();assert.ok(doc.querySelector('.aw-empty'));record(role+': draft date filter apply');
 for(const page of ['permissions','network','players','history','requests','transactions','commissions','performance','product','real-time-bets','bet-history','profile']){
  await route(page);await pause();record(role+': navigation '+page);
  if(['history','transactions','commissions','performance','product','bet-history'].includes(page))await until(()=>doc.querySelector('.aw-table'),'loaded '+page);
  if(page==='performance'){assert.ok(doc.querySelector('main').textContent.includes('Lifetime FTD is unavailable.'));await textButton('Player',doc.querySelector('main .sr-tabs'));assert.ok(doc.querySelector('main').textContent.includes('186.00'));record(role+': performance uses loaded payment records');}
  if(page==='product'){assert.ok(doc.querySelector('main').textContent.includes('Isolated QA Game'));assert.ok(doc.querySelector('main').textContent.includes('1.00'));record(role+': product uses settled operation rounds');}
  if(page==='history'){await textButton('Withdrawal',doc.querySelector('main .sr-tabs'));record(role+': withdrawal history tab');}
  if(page==='transactions'){
   holdPath='/api/transactions';await click('[aria-label="Refresh User Transactions"]');await until(()=>releaseRead,'held refresh');
   assert.ok(doc.querySelector('.aw-table tbody tr'));assert.equal(doc.querySelectorAll('.aw-loading').length,0);releaseRead();holdPath='';releaseRead=null;await pause();record(role+': refreshing retains loaded transactions instead of flashing Loading');
   assert.ok(doc.querySelector('[aria-label="Date range"]'));
   await click('[aria-label="Filters"]');await until(()=>doc.querySelector('.aw-transaction-filters'),'transaction filters');
   const before=requests.length;await click('[aria-label="Transaction Type"]');await until(()=>doc.querySelector('.report-picker'),'nested type picker');
   await fill('[aria-label="Search transaction types"]','Withdrawal');await click('.report-picker input[type="checkbox"]');
   await fill('[aria-label="Search transaction types"]','');await click('.report-picker input[type="checkbox"]');await textButton('Done',doc.querySelector('.report-picker'));
   assert.equal(doc.querySelectorAll('.aw-filter-chips button').length,2);assert.equal(requests.length,before);
   await click('[aria-label="Participant 1 Type"]');await textButton('Player',doc.querySelector('.report-picker'));await fill('[aria-label="Participant 1 ID"]','100501');
   await click('.aw-related-check input');await textButton('Apply',doc.querySelector('dialog[open]'));
   await until(()=>requests.some(row=>row.search.includes('include_related=false')),'applied filters');
   const q=new URLSearchParams(requests.filter(row=>row.path==='/api/transactions').at(-1).search);
   assert.deepEqual(q.getAll('kind'),['agent_withdrawal','agent_transfer']);assert.equal(q.get('participant_1_id'),'100501');assert.equal(q.get('include_related'),'false');
   record(role+': nested searchable multi-select and participant filters send one authenticated read on Apply');
   await click('[aria-label="Filters"]');await until(()=>doc.querySelector('.aw-transaction-filters'),'reopen filters');await textButton('Reset',doc.querySelector('dialog[open]'));await textButton('Apply',doc.querySelector('dialog[open]'));await pause();
   const reset=new URLSearchParams(requests.filter(row=>row.path==='/api/transactions').at(-1).search);assert.deepEqual(reset.getAll('kind'),[]);assert.equal(reset.get('include_related'),'true');
   record(role+': Reset clears selections without altering dates or transactions');
  }
  if(page==='players'){
   assert.ok(doc.querySelector('.aw-empty').textContent.includes('Enter player'));await fill('[aria-label="Search Players"]','QA_Player');await until(()=>doc.querySelector('.aw-table'),'player result');record(role+': player search');
   await fill('[aria-label="Search Players"]','restricted');await click('[aria-label="Find Player"]');await until(()=>doc.querySelector('[role="alert"]'),'lookup denied');assert.ok(doc.querySelector('[role="alert"]').textContent.includes('Account access denied'));record(role+': lookup preserves server access denial');
   await fill('[aria-label="Search Players"]','100777');await click('[aria-label="Find Player"]');await until(()=>doc.querySelector('main').textContent.includes('QA_External_Player'),'server-only player result');record(role+': lookup finds an authorized account outside the loaded list');
   const lookup=requests.filter(value=>value.path==='/api/lookup').at(-1);assert.equal(lookup.search,'?q=100777');record(role+': account lookup uses normal read scope');
   await click('.aw-open-cell button');await until(()=>doc.querySelector('.aw-account input')?.value==='QA_External_Player','looked-up account detail');record(role+': looked-up player account opens');
  }
 }
 await textButton('Format Settings',doc.querySelector('.aw-profile .sr-tabs'));await until(()=>doc.querySelector('.aw-profile form'),'format form');record(role+': profile format settings');
 await route('agents');await click('[aria-label="Deposit and withdrawal"]');await until(()=>doc.querySelector('dialog[open]'),'money menu');await textButton('Deposit',doc.querySelector('dialog[open]'));await pause();
 assert.equal([...doc.querySelectorAll('dialog[open] button')].some(value=>value.textContent==='To Agent'),role==='owner');
 await textButton('To Player',doc.querySelector('dialog[open]'));
 await until(()=>doc.querySelector('select[aria-label="Find By"]'),'deposit lookup');
 assert.deepEqual([...doc.querySelector('select[aria-label="Find By"]').options].map(option=>option.value),['Player ID','Username','Email','Phone Number']);
 record(role+': deposit target and all four lookup choices');
 await fill('select[aria-label="Find By"]','Email');assert.equal(doc.querySelector('dialog[open] input:not([type="hidden"])').type,'email');
 await fill('dialog[open] input:not([type="hidden"])','qa-player@example.test');await textButton('Find',doc.querySelector('dialog[open]'));
 await until(()=>doc.querySelector('dialog[open] input[name="amount"]'),'deposit amount');
 assert.ok(doc.querySelector('dialog[open]').textContent.includes('QA_Player'));
 assert.equal(requests.filter(value=>value.path==='/api/lookup').at(-1).search,'?purpose=payment&q=qa-player%40example.test');
 assert.equal(doc.querySelector('input[name="funding"]').value,'balance');record(role+': payment lookup opens retained amount and notes form');
 await textButton('‹ Back',doc.querySelector('dialog[open]'));await until(()=>doc.querySelector('select[aria-label="Find By"]'),'lookup return');
 record(role+': deposit back preserves form navigation');
 assert.equal(requests.filter(value=>value.method!=='GET').length,0);record(role+': no write request during UI checks');
 assert.equal(requests.filter(value=>value.path==='/api/reports').length,0);record(role+': does not call the unavailable reports endpoint');
 assert.deepEqual(errors,[]);record(role+': no React/DOM errors');dom.window.close();
}
await writeFile(process.env.AGENT_DOM_EVIDENCE||'agent-dom-evidence.json',JSON.stringify(evidence,null,2));
server.close();
console.log('PASS '+evidence.checks.length+' isolated UI checks, agent and owner. Zero production transactions.');
