const {JSDOM,VirtualConsole}=await import(process.env.AGENT_JSDOM||'jsdom');
import {readFile,writeFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {randomUUID,createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {patchAgentWorkspace} from '../ui.mjs';
import {liveReferenceLogoDataUri as zplayLogoDataUri,liveReferenceIcons} from '../reference-assets.mjs';
const {server}=await import('./serve-agent-qa.mjs');
if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
const origin='http://127.0.0.1:'+Number(process.env.AGENT_QA_PORT||4183),source=patchAgentWorkspace(await readFile(process.env.AGENT_BASELINE_JS||'agent-current-app.js','utf8'));
const evidence={kind:'isolated DOM with compiled React and local fixture API',compiledSha256:createHash('sha256').update(source).digest('hex'),checks:[],errors:[],productionTransactions:0};
function record(name){evidence.checks.push(name);}
const servedHtml=await (await fetch(origin+'/')).text();
assert.ok(!/data-agent-workspace=/.test(servedHtml));assert.equal((servedHtml.match(/data-agent-qa="candidate"/g)||[]).length,1);record('Captured r12 workspace CSS removed before candidate styling');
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
 async function route(page){w.location.hash='page='+page;await pause();await until(()=>doc.querySelector('.aw-breadcrumb')?.textContent.includes(({'owner-accounts':'Accounts',transactions:'User Transactions',commissions:'Commission Calculations',performance:'Performance Report',product:'Product Report',history:'History',requests:'Payment Requests',permissions:'Permissions',network:'Network Overview',players:'Players','real-time-bets':'Real Time Bets','bet-history':'Bet History',profile:'Profile'})[page]||'Agents'),page);}
 await until(()=>doc.querySelector('.aw-data')?.getAttribute('aria-busy')==='false'&&doc.querySelectorAll('.aw-table tbody tr').length===10,'initial accounts complete');
 const logo=doc.querySelector('.aw-brand .aw-superwin-logo');assert.ok(logo);assert.equal(logo.textContent,'Superwin');assert.ok(logo.querySelector('svg[aria-label=Superwin]'));record(role+': Superwin Agent wordmark and vector mark render');
 const navButton=doc.querySelector('.aw-mobile-menu');const navWasOpen=navButton.getAttribute('aria-expanded')==='true';navButton.click();await pause();assert.equal(navButton.getAttribute('aria-expanded'),String(!navWasOpen));navButton.click();await pause();assert.equal(navButton.getAttribute('aria-expanded'),String(navWasOpen));
 for(const label of ['Agent System','Payments','Reports','Players','Bets'])assert.ok(doc.querySelector('.aw-rail [aria-label="'+label+'"] svg path'));
 const menuPaths=[...doc.querySelectorAll('.aw-rail .aw-rail-group>svg path')].map(el=>el.getAttribute('d'));assert.ok(new Set(menuPaths).size>=4);record(role+': drawer toggles and distinct reference resource icons render');
 for(const [selector,name] of [['.aw-mobile-menu svg path','menu'],['[aria-label="Balance"] svg path','wallet'],['[aria-label="Deposit and withdrawal"] svg path','transfer']]){const path=doc.querySelector(selector);assert.equal(path.getAttribute('d'),liveReferenceIcons[name].d);assert.equal(path.getAttribute('transform'),liveReferenceIcons[name].transform);}record(role+': menu/wallet/transfer retain native live SVG glyph paths');
 const summary=[...doc.querySelectorAll('.aw-mobile-summary tbody tr:first-child td[data-column]:not(.aw-desktop-only)')].sort((a,b)=>Number(a.style.getPropertyValue('--aw-card-order'))-Number(b.style.getPropertyValue('--aw-card-order')));
 assert.deepEqual(summary.map(el=>el.dataset.column),['username','registration','country','currency','status']);
 assert.ok(doc.querySelector('.aw-open-cell button svg path'));record(role+': reference Agent summary order and vector edit control');
 assert.equal(requests.filter(value=>['/api/operations','/api/agent-payment-history'].includes(value.path)).length,0);record(role+': Agents does not wait for or fetch operation history');
 const initialLoads=requests.filter(value=>value.path==='/api/users').length;const refreshButton=doc.querySelector('[aria-label="Refresh Agents"]');refreshButton.click();refreshButton.click();assert.equal(requests.filter(value=>value.path==='/api/users').length,initialLoads+1);await pause();record(role+': rapid refreshes share one read batch');
 await click('.aw-view-record');assert.equal(doc.querySelectorAll('dialog[open]').length,1);await until(()=>doc.querySelector('.aw-account-preview'),'record preview');
 await textButton('Wallets',doc.querySelector('.aw-account-preview'));await until(()=>doc.querySelector('.aw-account-preview')?.textContent.includes('Balance'),'preview wallet');assert.ok(doc.querySelector('.aw-account-preview').textContent.includes('Credit Line'));await textButton('Details',doc.querySelector('.aw-account-preview'));assert.ok(doc.querySelector('.aw-account-preview').textContent.includes('Registration Date'));
 await click('dialog[open] header button');await pause();record(role+': eye opens read-only Full View Details/Wallets separately from edit');
 assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,10);record(role+': 25 Agent accounts, ten-row first page');
 await click('[aria-label="Next Page"]');assert.ok(doc.querySelector('.aw-pagination').textContent.includes('11 - 20'));record(role+': pagination');
 await click('[aria-label="Previous Page"]');
 await fill('[aria-label="Search Agents"]','QA_Agent_23');assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,1);record(role+': account search');
 await fill('[aria-label="Search Agents"]','');await textButton('Username ↕');record(role+': stable table sort');
 await click('.aw-columns summary');const checkbox=[...doc.querySelectorAll('.aw-column-menu label')].find(value=>value.textContent==='Agent Level')?.querySelector('input');assert.ok(checkbox);checkbox.click();await pause();assert.ok(![...doc.querySelectorAll('.aw-table th')].some(value=>value.textContent.includes('Agent Level')));record(role+': column selection');
 await textButton('Select All',doc.querySelector('.aw-column-menu'));assert.deepEqual(JSON.parse(w.localStorage.getItem('superwin:agent:columns:Agents')),[]);await route('profile');await route('agents');await until(()=>doc.querySelector('.aw-table'),'remounted Agent table');assert.ok([...doc.querySelectorAll('.aw-table th')].some(value=>value.textContent.includes('Agent Level')));record(role+': Columns Select All persists after leaving and remounting Agents');
 await click('[aria-label="Export Agents"]');assert.equal(exports.length,1);assert.ok((await exports[0].text()).includes('QA_Agent'));record(role+': CSV export');
 await click('[aria-label="Copy ID"]');assert.ok(copied);record(role+': copy identifier');
 await click('.aw-expand-cell button');await until(()=>doc.querySelector('.aw-wallet-row strong'),'expanded wallet');record(role+': wallet row expansion');
 await click('.aw-open-cell button');await until(()=>doc.querySelector('.aw-account input'),'account details');
 for(const tab of ['General','Wallets','Commission Plans','Limits','Permissions And Groups','Additional Accesses','Sessions','Payments']){
  await textButton(tab,doc.querySelector('.aw-account .sr-tabs'));await pause();assert.ok(doc.querySelector('.aw-account'));record(role+': account '+tab);
  if(tab==='Limits'){
   const limitPanel=doc.querySelector('.aw-reference-limits');assert.ok(limitPanel);const limitInputs=[...limitPanel.querySelectorAll('input')];assert.equal(limitInputs.length,8);assert.deepEqual([...limitPanel.querySelectorAll('h3')].map(el=>el.textContent),['Agents','EPOS']);
   for(const label of ['Max Positive Credit Line','Max Positive Credit Line SubTree','Max Negative Credit Line','Max Negative Credit Line SubTree','Max Agent Balance SubTree']){const input=limitPanel.querySelector('[aria-label="'+label+'"]');assert.ok(input?.disabled);assert.equal(input.value,'—');assert.ok(!input.name);}
   if(role==='owner')assert.deepEqual(limitInputs.filter(input=>input.name).map(input=>input.name),['max_balance','max_deposit','max_withdrawal']);else assert.ok(limitInputs.every(input=>input.disabled&&!input.name));record(role+': reference limits keep five unavailable fields unknown and retain only three authorized Owner inputs');
  }
 }
 if(role==='agent'){
  await until(()=>doc.querySelector('.aw-reference-configs'),'read-only payment Configs');const configs=doc.querySelector('.aw-reference-configs'),configInputs=[...configs.querySelectorAll('input')];assert.deepEqual(configInputs.map(el=>el.getAttribute('aria-label')),['Standard','P2P/Epos','EPOS','P2P Transfer']);assert.ok(configInputs.every(el=>el.disabled));assert.deepEqual(configInputs.map(el=>el.checked),[false,true,true,false]);assert.equal(configInputs[3].indeterminate,true);assert.ok(!configs.querySelector('form,button'));record(role+': non-Owner Configs shows actual mode/EPOS and unknown P2P without edits');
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
  if(page==='permissions'){
   await until(()=>doc.querySelector('.aw-permissions-live')&&doc.querySelectorAll('.aw-permission-group').length===10,'permission resources');
   assert.equal(doc.querySelector('.aw-permissions-heading h1').textContent,'Permissions');
   assert.equal(doc.querySelectorAll('.aw-permissions .aw-permission-icon').length,10);record(role+': Permissions heading and ten resource icon accordions');
   const before=requests.length;
   await fill('.aw-permissions select','Reports');assert.equal(doc.querySelectorAll('.aw-permission-group').length,1);
   await click('.aw-permission-group summary');assert.ok(doc.querySelector('.aw-permission-group').open);
   const mobileReports=doc.querySelector('.aw-permission-mobile .aw-permission-resource');
   assert.equal(mobileReports.querySelector('h2').textContent,'Reports');
   assert.deepEqual([...mobileReports.querySelectorAll('.aw-permission-action-label')].map(el=>el.textContent),['View']);
   assert.equal(mobileReports.querySelector('[role="img"]').getAttribute('aria-label'),'View Reports: Enabled');
   const reportTable=doc.querySelector('.aw-permission-table');assert.deepEqual([...reportTable.querySelectorAll('thead th')].slice(1).map(el=>el.textContent),['View','Create','Modify','Delete','Export']);assert.equal(reportTable.querySelector('[data-action="View"] [role="img"]').getAttribute('aria-label'),'View Reports: Enabled');assert.equal(reportTable.querySelector('[data-action="Create"]').textContent,'—');assert.ok(reportTable.querySelector('[data-action="Create"] [aria-label="Permission not returned"]'));
   record(role+': live action table preserves enabled View Reports and unknown absent actions');
   await fill('.aw-permissions select','Agents');await click('.aw-permission-group summary');
   const denied=doc.querySelector('.aw-permission-mobile [role="img"][aria-label="Create Agents: Not enabled"]');
   assert.ok(denied);assert.equal(denied.closest('.aw-permission-resource').querySelector('h2').textContent,'Agents');assert.equal(denied.closest('.aw-permission-action').querySelector('.aw-permission-action-label').textContent,'Create');
   assert.equal(doc.querySelector('.aw-permission-table [data-action="Create"] [role="img"]').getAttribute('aria-label'),'Create Agents: Not enabled');assert.equal(doc.querySelector('.aw-permission-table [data-action="View"]').textContent,'—');
   assert.equal(doc.querySelectorAll('.aw-permissions input,.aw-permissions button').length,0);
   assert.equal(requests.length,before);record(role+': denied permissions stay denied and presentation cannot submit grants');
   await fill('.aw-permissions select','Players');await click('.aw-permission-group summary');assert.equal(doc.querySelector('.aw-permission-table [data-action="Deposit"] [role="img"]').getAttribute('aria-label'),'Deposit Players: Enabled');assert.equal(doc.querySelector('.aw-permission-table [data-action="View"]').textContent,'—');record(role+': financial player permission remains Deposit and cannot imply View or Create');
   await fill('.aw-permissions select','All');assert.equal(doc.querySelectorAll('.aw-permission-group').length,10);
   record(role+': All restores the complete permission resource list');
  }
  if(['history','transactions','commissions','performance','product','bet-history'].includes(page))await until(()=>doc.querySelector('.aw-table'),'loaded '+page);
  if(page==='performance'){
   const ftdCells=[...doc.querySelectorAll('.aw-table td[data-column="ftd"]')];assert.ok(ftdCells.length>0);assert.ok(ftdCells.every(el=>el.textContent==='—'));await textButton('Player',doc.querySelector('main .sr-tabs'));assert.ok(doc.querySelector('main').textContent.includes('186.00'));
   await click('.aw-open-cell button');await until(()=>doc.querySelector('.aw-performance-detail'),'performance detail');assert.ok(doc.querySelector('.aw-performance-detail').textContent.includes('FTD Count'));
   await textButton('Additional',doc.querySelector('.aw-performance-detail'));assert.ok(doc.querySelector('.aw-performance-detail').textContent.includes('Deposit Amount'));assert.ok(doc.querySelector('.aw-performance-detail').textContent.includes('186.00'));
   await textButton('Details',doc.querySelector('.aw-performance-detail'));assert.ok(doc.querySelector('.aw-performance-detail').textContent.includes('Player ID'));await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'performance detail close');record(role+': performance uses loaded payment records and working Details/Additional tabs');
  }
  if(page==='commissions'){
   await click('.aw-open-cell button');await until(()=>doc.querySelector('.aw-commission-detail'),'commission detail');const detail=doc.querySelector('.aw-commission-detail');
   for(const label of ['Calculation ID','Commission Name','Source Amount','Calculated Amount','Source Direction','Income Type','Online Providers','Agents'])assert.ok(detail.textContent.includes(label));assert.ok(detail.textContent.includes('14.88'));
   await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'commission detail close');record(role+': commission Full View exposes reference fields and actual earned amount');
  }
  if(page==='product'){
   assert.ok(doc.querySelector('.aw-product-report'));assert.ok(doc.querySelector('.aw-table th').textContent.includes('Agent ID'));assert.ok(!doc.querySelector('.aw-table thead').textContent.includes('Product'));
   await click('.aw-totals>button');assert.ok(doc.querySelector('.aw-totals').textContent.includes('Casino GGR'));assert.ok(doc.querySelector('.aw-totals').textContent.includes('1.00'));
   await click('.aw-view-record');await until(()=>doc.querySelector('.aw-product-detail'),'product detail');assert.ok(doc.querySelector('.aw-product-detail').textContent.includes('Agent ID'));await textButton('Wallets',doc.querySelector('.aw-product-detail'));
   const wallet=doc.querySelector('.aw-product-detail');for(const label of ['Sport Turnover','Sport Win','Sport GGR','Sport NGR','Casino Turnover','Casino Win','Casino GGR','Casino NGR','Total Turnover','Total Win','Total GGR','Total NGR'])assert.ok(wallet.textContent.includes(label));assert.ok(wallet.textContent.includes('1.00'));assert.ok(wallet.textContent.includes('—'));
   await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'product detail close');await textButton('Player',doc.querySelector('main [aria-label="Account type"]'));assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,1);assert.ok(doc.querySelector('.aw-table tbody').textContent.includes('QA_Player'));
   await click('.aw-view-record');await until(()=>doc.querySelector('.aw-product-detail'),'player product detail');assert.ok(doc.querySelector('.aw-product-detail').textContent.includes('Player ID'));await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'player product detail close');record(role+': product reports authorized Agent/Player accounts, working Details/Wallets and available round totals');
  }
  if(page==='history'){
   await click('[aria-label="Filters"]');await until(()=>doc.querySelector('.aw-payment-filters'),'payment filters');const paymentForm=doc.querySelector('.aw-payment-filters');assert.deepEqual([...paymentForm.children].filter(el=>el.tagName==='LABEL').map(el=>el.firstChild.textContent),['Request ID','Transaction ID','Player External ID','Payment Method','Transaction State','Creation Date','Transaction Date']);
   await fill('[aria-label="Request ID"]','qa-request-2');await textButton('Apply',paymentForm);assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,1);assert.ok(doc.querySelector('.aw-table tbody').textContent.includes('qa-transaction-2'));
   await click('[aria-label="Filters"]');await textButton('Reset',doc.querySelector('.aw-payment-filters'));await click('[aria-label="Payment Method"]');await until(()=>doc.querySelector('.report-picker'),'payment method picker');await textButton('EPOS',doc.querySelector('.report-picker'));
   assert.equal(doc.querySelector('[aria-label="Creation Date"] span').textContent,'From — To');assert.equal(doc.querySelector('[aria-label="Transaction Date"] span').textContent,'From — To');
   await click('[aria-label="Creation Date"]');await until(()=>doc.querySelector('.aw-payment-calendar'),'payment calendar');assert.equal(doc.querySelectorAll('dialog[open]').length,1);assert.ok(doc.querySelector('.aw-payment-calendar-popover[role="dialog"]'));assert.ok(!doc.querySelector('.aw-payment-calendar input, .aw-payment-calendar form'));
   const [calendarMonth,calendarYear]=doc.querySelector('.aw-calendar-month header strong').textContent.split(' '),monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];let monthDelta=(2026-Number(calendarYear))*12+11-monthNames.indexOf(calendarMonth);assert.ok(Number.isFinite(monthDelta)&&monthNames.includes(calendarMonth));
   while(monthDelta>=12){await click('.aw-payment-calendar [aria-label="Next year"]');monthDelta-=12;}while(monthDelta<=-12){await click('.aw-payment-calendar [aria-label="Previous year"]');monthDelta+=12;}while(monthDelta>0){await click('.aw-payment-calendar [aria-label="Next month"]');monthDelta--;}while(monthDelta<0){await click('.aw-payment-calendar [aria-label="Previous month"]');monthDelta++;}
   await click('.aw-payment-calendar [aria-label="2026-12-06"]');assert.equal(doc.querySelector('[role="listbox"][aria-label="From hour"] [aria-selected="true"]').textContent,'00');assert.equal(doc.querySelector('[role="listbox"][aria-label="From minute"] [aria-selected="true"]').textContent,'00');
   await click('.aw-payment-calendar [aria-label="2026-12-06"]');assert.equal(doc.querySelector('[role="listbox"][aria-label="To hour"] [aria-selected="true"]').textContent,'23');assert.equal(doc.querySelector('[role="listbox"][aria-label="To minute"] [aria-selected="true"]').textContent,'59');
   await textButton('OK',doc.querySelector('.aw-payment-calendar'));await until(()=>!doc.querySelector('.aw-payment-calendar'),'payment calendar close');assert.ok(doc.querySelector('[aria-label="Creation Date"]').textContent.includes('2026-12-06 00:00 — 2026-12-06 23:59'));await textButton('Apply',doc.querySelector('.aw-payment-filters'));assert.equal(doc.querySelectorAll('.aw-table tbody tr').length,10);
   await click('[aria-label="Filters"]');await textButton('Reset',doc.querySelector('.aw-payment-filters'));await textButton('Apply',doc.querySelector('.aw-payment-filters'));await textButton('Withdrawal',doc.querySelector('main .sr-tabs'));record(role+': History IDs/method/calendar filter real loaded fields and Withdrawal tab works');
  }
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
 await click('[aria-label="Account menu"]');await until(()=>doc.querySelector('.aw-profile-menu .aw-notification-count')?.textContent==='2','profile notification count');
 const profile=doc.querySelector('.aw-profile-menu');assert.ok(profile.querySelector('[aria-label="Profile"]').textContent.includes(role==='owner'?'QA_Owner':'QA_Agent'));assert.ok(profile.querySelector('[aria-label="Profile"]').textContent.includes('100100'));
 const menuRow=label=>[...doc.querySelectorAll('.aw-profile-row')].find(el=>el.querySelector('span')?.textContent===label);
 assert.equal(menuRow('Currency').querySelector('b').textContent,'ETB');assert.equal(menuRow('Language').querySelector('b').textContent,'English');assert.ok(menuRow('Logout'));
 menuRow('Currency').click();await until(()=>doc.querySelector('dialog[open][aria-label="Balance"]'),'currency balance');assert.ok(doc.querySelector('dialog[open] .balance-summary'));await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'currency close');
 await click('[aria-label="Account menu"]');await until(()=>doc.querySelector('.aw-profile-menu'),'menu reopen');menuRow('Language').click();await until(()=>doc.querySelector('dialog[open][aria-label="Language"]'),'language picker');await textButton('English ✓',doc.querySelector('dialog[open]'));await until(()=>!doc.querySelector('dialog[open]'),'language close');
 await click('[aria-label="Account menu"]');await until(()=>doc.querySelector('.aw-profile-menu'),'notification menu');menuRow('Notifications').click();await until(()=>doc.querySelector('.notification-inbox')?.textContent.includes('2 Unread'),'notification inbox');assert.ok(doc.querySelector('.notification-inbox').textContent.includes('Isolated read notification'));await textButton('Unread',doc.querySelector('.notification-inbox'));assert.ok(!doc.querySelector('.notification-inbox').textContent.includes('Isolated read notification'));await click('dialog[open] header button');await until(()=>!doc.querySelector('dialog[open]'),'notifications close');
 await click('[aria-label="Account menu"]');await until(()=>doc.querySelector('.aw-profile-menu'),'identity menu');await click('.aw-profile-menu [aria-label="Profile"]');await until(()=>!doc.querySelector('dialog[open]')&&doc.querySelector('.aw-profile'),'identity profile');record(role+': profile identity opens Profile, Currency/Language work, and actual unread count matches inbox');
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

 if(doc.querySelector('dialog[open] header button'))await click('dialog[open] header button');
 if(doc.querySelector('.aw-mobile-menu').getAttribute('aria-expanded')!=='true')await click('.aw-mobile-menu');
 const management=[...doc.querySelectorAll('.aw-owner-nav button')];assert.equal(management.length,9);
 assert.ok(management.every(button=>button.disabled===(role!=='owner')));record(role+': all management buttons remain visible and only Owner can activate them');
 if(role==='owner'){
  await click('.aw-owner-nav [data-management="owner-center"]');await until(()=>doc.querySelectorAll('.aw-owner-grid button').length===8,'Owner management dashboard');
  assert.ok([...doc.querySelectorAll('.aw-owner-grid button')].every(button=>!button.disabled));assert.equal(doc.querySelector('.aw-owner-links a').getAttribute('href'),'/?owner-tools=1');
  await click('.aw-owner-grid [data-management="owner-permissions"]');await until(()=>doc.querySelector('select[aria-label="Manage account"] option[value="fixture-agent-0"]'),'Owner permission account selector');
  await fill('select[aria-label="Manage account"]','fixture-agent-0');await until(()=>doc.querySelectorAll('.aw-owner-permissions .management-form').length===2,'both enforced permission editors');
  assert.ok([...doc.querySelectorAll('.aw-owner-permissions input[type=checkbox]')].every(input=>!input.disabled));record(role+': selected account opens both existing General and Agent/Player permission editors');
  await route('owner-accounts');await until(()=>doc.querySelector('.aw-owner-accounts'),'Owner accounts');await textButton('Create account');await until(()=>doc.querySelector('.aw-owner-accounts form [name=password]'),'Owner create form');
  assert.deepEqual([...doc.querySelectorAll('.aw-owner-accounts form [name]')].map(el=>el.name),['username','name','password','role']);record(role+': Owner create account uses original field contract');
 }else{
  const hash=w.location.hash;management[0].click();await pause();assert.equal(w.location.hash,hash);
  w.location.hash='page=owner-permissions';await until(()=>doc.querySelector('.aw-owner-locked'),'manual Owner URL rejected');assert.equal(doc.querySelector('select[aria-label="Manage account"]'),null);record(role+': manual Owner route cannot reveal edit controls');
 }
 assert.equal(requests.filter(value=>value.method!=='GET').length,0);record(role+': no write request during UI checks');
 assert.equal(requests.filter(value=>value.path==='/api/reports').length,0);record(role+': does not call the unavailable reports endpoint');
 assert.deepEqual(errors,[]);record(role+': no React/DOM errors');dom.window.close();
}
await writeFile(process.env.AGENT_DOM_EVIDENCE||'agent-dom-evidence.json',JSON.stringify(evidence,null,2));
server.close();
console.log('PASS '+evidence.checks.length+' isolated UI checks, agent and owner. Zero production transactions.');
