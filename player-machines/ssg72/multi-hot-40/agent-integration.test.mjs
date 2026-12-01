import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import http from 'node:http';
import {installM40Agent,adaptM40AgentConfig,m40AgentModelEligible,buildM40AgentEntry,M40_AGENT_ID,M40_AGENT_PINS,M40_CANONICAL_PLAYER_ORIGIN,M40_AGENT_SCRIPT_PATH,M40_AGENT_STYLE_PATH} from './agent-integration.mjs';
import {buildM40AgentDashboardSource,M40_AGENT_DASHBOARD_CSS} from './agent-dashboard.mjs';

const model={id:M40_AGENT_ID,enabled:true,...M40_AGENT_PINS};
const request=(path,options)=>new Request('https://agent.example'+path,options);
const baseGames=()=>Array.from({length:56},(_,index)=>({id:['foxy-20','hot-777','habeshafortune5_native'][index]||'unchanged_'+index,name:'Existing catalogue entry '+index,settings:{preserved:index}}));
function previousWorker(config={portal:'agent',games:baseGames(),untouched:{marker:'existing'}}){
 const previous=Object.create({originalPrototype:true}),calls=[];
 Object.defineProperty(previous,'nonEnumerable',{value:41});previous[Symbol.for('agent-preserved')]=17;previous.scheduled=function(){return this.nonEnumerable;};
 Object.defineProperty(previous,'fetch',{writable:false,configurable:false,enumerable:true,value:async function(req,env,ctx){calls.push({req,env,ctx,self:this});if(new URL(req.url).pathname==='/api/config')return new Response(JSON.stringify(config),{headers:{'content-type':'application/json',etag:'"prior"','x-original':'retained'}});if(new URL(req.url).pathname==='/')return new Response('<!doctype html><html><head><script type="module" src="/original.js"></script></head><body><div id="root"></div></body></html>',{headers:{'content-type':'text/html','content-security-policy':"script-src 'self'; connect-src 'self'",'x-original':'retained'}});return new Response('original-route',{status:207,headers:{'x-original':'retained'}});}});
 return {previous,calls,config};
}

test('Agent M40 gate requires enabled plus every exact model pin and never forwards credentials',async()=>{
 assert.equal(m40AgentModelEligible(model),true);
 for(const key of Object.keys(M40_AGENT_PINS))assert.equal(m40AgentModelEligible({...model,[key]:'different'}),false);
 assert.equal(m40AgentModelEligible({...model,enabled:false}),false);assert.equal(m40AgentModelEligible({...model,id:'multihot40_native'}),false);
 const {previous,config}=previousWorker(),fetches=[];
 let publicModel={...model,enabled:false};
 const worker=installM40Agent(previous,{fetchPublic:async(url,options)=>{fetches.push({url,options});return Response.json(publicModel);}});
 let response=await worker.fetch(request('/api/config',{headers:{cookie:'private-fixture-sentinel',authorization:'private-fixture-sentinel'}}),{},{});
 assert.deepEqual(await response.json(),config);assert.equal(response.headers.get('etag'),'"prior"');
 publicModel={...model};response=await worker.fetch(request('/api/config',{headers:{cookie:'private-fixture-sentinel'}}),{},{});assert.equal((await response.json()).games.at(-1).id,M40_AGENT_ID);
 for(const call of fetches){assert.equal(call.url,M40_CANONICAL_PLAYER_ORIGIN+'/api/slots/games/'+M40_AGENT_ID);assert.equal(call.options.method,'GET');assert.equal(call.options.credentials,'omit');assert.equal(call.options.redirect,'error');assert.deepEqual(call.options.headers,{accept:'application/json'});}
});

test('Agent config appends only new M40 or replaces only its exact old identity, preserving all other56 entries',()=>{
 const games=baseGames(),config={portal:'agent',games,other:{keep:true}},next=adaptM40AgentConfig(config);
 assert.equal(config.games.length,56);assert.equal(next.games.length,57);assert.equal(next.other,config.other);
 for(let index=0;index<56;index++)assert.equal(next.games[index],games[index]);
 const descriptor=next.games.at(-1);assert.equal(descriptor.id,M40_AGENT_ID);assert.equal(descriptor.badge,'NEW');assert.equal(descriptor.launchUrl,M40_CANONICAL_PLAYER_ORIGIN+'/games/'+M40_AGENT_ID);
 const old={id:'multihot40_native',name:'Multi Hot 40 old'},mixed={...config,games:[...games.slice(0,4),old,...games.slice(4)]},replaced=adaptM40AgentConfig(mixed);
 assert.equal(replaced.games.length,57);assert.equal(replaced.games[4].id,M40_AGENT_ID);assert.deepEqual(replaced.games.filter(game=>game.id!==M40_AGENT_ID),games);assert.equal(mixed.games[4],old);
 assert.deepEqual(adaptM40AgentConfig(next),next);assert.throws(()=>adaptM40AgentConfig(config,{oldM40Id:'hot-777'}),/M40_AGENT_OLD_ID/);
});

test('Agent gate prefers the existing Player service binding with fixed credential-free requests',async()=>{
 const {previous}=previousWorker(),reads=[];let fallbackCalls=0;
 const binding={async fetch(url,options){reads.push({url,options,self:this});return Response.json(model);}};
 const worker=installM40Agent(previous,{fetchPublic:async()=>{fallbackCalls++;throw Error('public fallback must not run');}});
 const env={M40_PLAYER:binding};
 const response=await worker.fetch(request('/api/config',{headers:{cookie:'private-fixture-sentinel',authorization:'private-fixture-sentinel'}}),env,{});
 assert.equal((await response.json()).games.at(-1).id,M40_AGENT_ID);
 assert.equal((await worker.fetch(request('/games/'+M40_AGENT_ID),env,{})).status,302);
 assert.equal(fallbackCalls,0);assert.equal(reads.length,2);
 for(const read of reads){assert.equal(read.self,binding);assert.equal(read.url,M40_CANONICAL_PLAYER_ORIGIN+'/api/slots/games/'+M40_AGENT_ID);assert.equal(read.options.method,'GET');assert.equal(read.options.credentials,'omit');assert.deepEqual(read.options.headers,{accept:'application/json'});assert.ok(read.options.signal instanceof AbortSignal);}
});

test('Agent wrapper preserves Worker descriptors and unrelated routes; redirect owns only eligible GET/HEAD new M40',async()=>{
 const fixture=previousWorker();let eligible=true,checks=0;
 const worker=installM40Agent(fixture.previous,{fetchPublic:async()=>{checks++;return Response.json({...model,enabled:eligible});}});
 assert.equal(Object.getPrototypeOf(worker),Object.getPrototypeOf(fixture.previous));assert.deepEqual(Object.getOwnPropertyDescriptor(worker,'nonEnumerable'),Object.getOwnPropertyDescriptor(fixture.previous,'nonEnumerable'));assert.equal(worker[Symbol.for('agent-preserved')],17);assert.equal(worker.scheduled,fixture.previous.scheduled);assert.equal(worker.scheduled(),41);assert.equal(Object.getOwnPropertyDescriptor(worker,'fetch').writable,false);
 const env={},ctx={};
 for(const path of ['/games/multi_hot_5_native','/games/foxy_hot_20_native','/games/habeshafortune5_native','/api/reports','/api/example']){const req=request(path),response=await worker.fetch(req,env,ctx);assert.equal(response.status,207);assert.equal(fixture.calls.at(-1).req,req);assert.equal(fixture.calls.at(-1).self,fixture.previous);assert.equal(fixture.calls.at(-1).env,env);assert.equal(fixture.calls.at(-1).ctx,ctx);}
 assert.equal(checks,0);
 for(const method of ['GET','HEAD']){const response=await worker.fetch(request('/games/'+M40_AGENT_ID+'?ignored=1',{method}),env,ctx);assert.equal(response.status,302);assert.equal(response.headers.get('location'),M40_CANONICAL_PLAYER_ORIGIN+'/games/'+M40_AGENT_ID);assert.equal(await response.text(),'');}
 assert.equal((await worker.fetch(request('/games/'+M40_AGENT_ID,{method:'POST',body:'fixture-only'}),env,ctx)).status,207);
 eligible=false;assert.equal((await worker.fetch(request('/games/'+M40_AGENT_ID),env,ctx)).status,207);
 const status=await (await worker.fetch(request('/api/m40-agent-release'),env,ctx)).json();assert.equal(status.eligible,false);
});

test('Agent root adds only self-hosted resources and preserves existing CSP and content',async()=>{
 const {previous}=previousWorker(),worker=installM40Agent(previous,{fetchPublic:async()=>Response.json(model)});
 const root=await worker.fetch(request('/'),{},{}),html=await root.text();assert.match(html,/src="\/original.js"/);assert.match(html,new RegExp(M40_AGENT_SCRIPT_PATH));assert.match(html,new RegExp(M40_AGENT_STYLE_PATH));assert.equal(root.headers.get('content-security-policy'),"script-src 'self'; connect-src 'self'");assert.equal(root.headers.get('x-original'),'retained');
 for(const path of [M40_AGENT_SCRIPT_PATH,M40_AGENT_STYLE_PATH]){const response=await worker.fetch(request(path),{},{});assert.equal(response.status,200);assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/);assert.match(response.headers.get('cache-control'),/immutable/);assert.equal(await (await worker.fetch(request(path,{method:'HEAD'}),{},{})).text(),'');}
});

test('Generated Agent entry requires verified prior module and re-exports its named Worker classes',async()=>{
 assert.throws(()=>buildM40AgentEntry(),/VERIFIED_MODULE_REQUIRED/);
 const directory=await mkdtemp(join(tmpdir(),'m40-agent-entry-'));
 try{
  for(const filename of ['agent-integration.mjs','agent-dashboard.mjs'])await writeFile(join(directory,filename),await readFile(new URL(filename,import.meta.url)));
  await writeFile(join(directory,'previous.mjs'),'export class PreservedRoom{};export default {async fetch(){return new Response("old")},scheduled(){return 7}};');
  const source=buildM40AgentEntry({previousModule:'./previous.mjs'});await writeFile(join(directory,'entry.mjs'),source);
  const prior=await import(pathToFileURL(join(directory,'previous.mjs')).href),next=await import(pathToFileURL(join(directory,'entry.mjs')).href);assert.equal(next.PreservedRoom,prior.PreservedRoom);assert.equal(next.default.scheduled,prior.default.scheduled);
 }finally{await rm(directory,{recursive:true,force:true});}
});

let chromium;
try{({chromium}=await import('playwright'));}catch{try{({chromium}=createRequire(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES+'/entry.js')('playwright'));}catch{}}
test('Read-only Dashboard fixture gets one gated NEW tile without replacing metrics or making account/financial requests',{skip:!chromium},async()=>{
 let eligible=true;const requests=[];
 const server=http.createServer((req,res)=>{
  requests.push({method:req.method,path:req.url});res.setHeader('cache-control','no-store');
  if(req.method!=='GET'){res.writeHead(405);res.end();return;}
  if(req.url==='/api/m40-agent-release'){res.setHeader('content-type','application/json');res.end(JSON.stringify({id:M40_AGENT_ID,eligible,launchUrl:M40_CANONICAL_PLAYER_ORIGIN+'/games/'+M40_AGENT_ID}));return;}
  if(req.url==='/fixture.mjs'){res.setHeader('content-type','application/javascript');res.end(buildM40AgentDashboardSource({canonicalPlayerOrigin:M40_CANONICAL_PLAYER_ORIGIN}));return;}
  if(req.url==='/fixture.css'){res.setHeader('content-type','text/css');res.end(M40_AGENT_DASHBOARD_CSS);return;}
  res.setHeader('content-type','text/html');res.end('<!doctype html><head><link rel="stylesheet" href="/fixture.css"><script type="module" src="/fixture.mjs"></script></head><body><div class="app player"><main><div class="page-heading"><h1>Dashboard</h1></div><div class="metric-grid"><div data-existing-metric>Existing metric markup</div></div><section id="original-after">Existing following content</section></main></div></body>');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);const metrics=await page.locator('.metric-grid').innerHTML();
  assert.equal(await page.locator('[data-m40-agent-release]').count(),0);assert.equal(requests.filter(r=>r.path==='/api/m40-agent-release').length,0);
  await page.locator('.app').evaluate(node=>node.className='app agent');await page.locator('[data-m40-agent-release]').waitFor();assert.equal(await page.locator('[data-m40-agent-release]').count(),1);assert.equal(await page.locator('.metric-grid').innerHTML(),metrics);assert.equal(await page.locator('#original-after').textContent(),'Existing following content');
  assert.equal(await page.locator('[data-m40-agent-release] a').getAttribute('href'),M40_CANONICAL_PLAYER_ORIGIN+'/games/'+M40_AGENT_ID);assert.equal(await page.locator('.m40-agent-new').textContent(),'NEW');
  await page.locator('.page-heading h1').evaluate(node=>node.textContent='Product Report');await page.locator('[data-m40-agent-release]').waitFor({state:'detached'});
  eligible=false;const statusResponse=page.waitForResponse(response=>response.url().endsWith('/api/m40-agent-release'));await page.locator('.page-heading h1').evaluate(node=>node.textContent='Dashboard');await statusResponse;assert.equal(await page.locator('[data-m40-agent-release]').count(),0);assert.equal(await page.locator('.metric-grid').innerHTML(),metrics);
  assert.ok(requests.every(r=>r.method==='GET'));assert.ok(requests.filter(r=>r.path.startsWith('/api/')).every(r=>r.path==='/api/m40-agent-release'));
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
