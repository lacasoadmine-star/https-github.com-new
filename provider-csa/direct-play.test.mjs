import test from 'node:test';
import assert from 'node:assert/strict';
import {installCsa} from './worker.mjs';
const origin='https://superwin-player.apdiy61.workers.dev',cookie='sw_session=isolated-fixture';
const games=['1','2'].map(game_id=>({game_id,name:'Isolated game '+game_id,studio:'fixture',category:'slots'}));
function fixture({authenticated=true,guardStatus=204}={}){
 const calls={auth:[],guard:[],profile:[],sessions:[],other:[]};
 const env={PORTAL:'player',PLAYER_ORIGIN:origin,CSA_WALLET_ORIGIN:'https://wallet.test',CSA_KEY_ID:'fixture-key',CSA_SECRET:'fixture-secret',SECURITY_ENFORCE:'true',REQUEST_GUARD_SECRET:'fixture-guard-secret-at-least-thirty-two-bytes',SSG_OFFICIAL_REFERENCES:{get:async()=>({games,studios:[]})},REQUEST_GUARD:{getByName(){return{check:async input=>{calls.guard.push(input);return{status:guardStatus,error:guardStatus===403?'VPN_OR_PROXY_NOT_ALLOWED':'NETWORK_CHECK_UNAVAILABLE'};}};}}};
 const worker=installCsa({fetch:async r=>{calls.auth.push(r);assert.equal(new URL(r.url).pathname,'/api/machine-session');assert.equal(r.headers.get('cookie'),cookie);return Response.json({authenticated});}});
 const fetcher=async(input,options={})=>{const r=input instanceof Request?input:new Request(input,options),u=new URL(r.url);
  if(u.pathname==='/v1/account')return Response.json({status:'active',credit:202,wallet_url:origin+'/api/csa/wallet'});
  if(u.pathname==='/health')return Response.json({service:'superwin-csa-wallet',walletReady:true,currency:'ETB'});
  if(u.pathname==='/api/csa/session'){assert.equal(r.headers.get('cookie'),cookie);assert.equal(r.headers.get('origin'),origin);calls.profile.push(await r.json());return Response.json({player_id:'original-fixture-player',phone:'+251911000000',currency:'ETB'});}
  if(u.pathname==='/v1/sessions'){calls.sessions.push(await r.json());return Response.json({launch_url:'https://api.casinosoftwareaggregator.com/play/isolated-fixture'});}
  calls.other.push(u.pathname);throw Error('Unexpected fixture request');
 };
 const request=(id='1',options={})=>new Request(origin+'/games/csa_'+id,{...options,headers:{cookie,'cf-connecting-ip':'8.8.8.8','sec-fetch-mode':'navigate','sec-fetch-dest':'document','sec-fetch-site':'same-origin','user-agent':'Android Mobile',...options.headers}});
 return{worker,env,calls,fetcher,request};
}
test('one native document navigation authenticates the original cookie and redirects each catalogue game directly to its real ETB provider URL',async()=>{
 const saved=globalThis.fetch,f=fixture();globalThis.fetch=f.fetcher;
 try{for(const id of['1','2']){
  const r=await f.worker.fetch(f.request(id),f.env,{});
  assert.equal(r.status,303);assert.equal(r.headers.get('location'),'https://api.casinosoftwareaggregator.com/play/isolated-fixture');
  assert.equal(r.headers.get('cache-control'),'private, no-store');assert.equal(await r.text(),'');
 }
 assert.equal(f.calls.auth.length,2);assert.deepEqual(f.calls.profile,[{},{}]);assert.equal(f.calls.sessions.length,2);
 for(const [i,payload]of f.calls.sessions.entries()){assert.equal(payload.game_id,String(i+1));assert.equal(payload.player_id,'original-fixture-player');assert.equal(payload.currency,'ETB');assert.equal(payload.device,'mobile');assert.equal(payload.return_url,origin+'/?view=games');assert.equal(Object.hasOwn(payload,'email'),false);assert.equal(Object.hasOwn(payload,'demo'),false);}
 assert.deepEqual(f.calls.guard.map(c=>[c.path,c.method]),[['/games/csa_1','GET'],['/api/csa/launch','POST'],['/games/csa_2','GET'],['/api/csa/launch','POST']]);assert.deepEqual(f.calls.other,[]);
 }finally{globalThis.fetch=saved;}
});
test('an anonymous document returns to the original login with the same intended game, without wallet or provider requests',async()=>{
 const saved=globalThis.fetch,f=fixture({authenticated:false});let external=0;globalThis.fetch=async()=>{external++;throw Error('Unexpected external call');};
 try{const r=await f.worker.fetch(f.request(),f.env,{}),html=await r.text();assert.equal(r.status,303);assert.equal(new URL(r.headers.get('location')).searchParams.get('return_to'),'/games/csa_1');assert.equal(new URL(r.headers.get('location')).origin,origin);assert.equal(html,'');assert.equal(f.calls.auth.length,1);assert.equal(external,0);}finally{globalThis.fetch=saved;}
});
test('HTML navigation survives the original service boundary losing Fetch Metadata, with the same original cookie and mutation gate',async()=>{
 const saved=globalThis.fetch,f=fixture();globalThis.fetch=f.fetcher;
 try{for(const headers of[{accept:'text/html,application/xhtml+xml'},{accept:'text/html','sec-fetch-mode':'cors','sec-fetch-dest':'empty'}]){
  const request=f.request('1',{headers});request.headers.delete('sec-fetch-mode');request.headers.delete('sec-fetch-dest');
  if(headers['sec-fetch-mode']){request.headers.set('sec-fetch-mode',headers['sec-fetch-mode']);request.headers.set('sec-fetch-dest',headers['sec-fetch-dest']);}
  const response=await f.worker.fetch(request,f.env,{});assert.equal(response.status,303);assert.match(response.headers.get('location'),/^https:\/\/api\.casinosoftwareaggregator\.com\/play\//);
 }assert.equal(f.calls.sessions.length,2);assert.equal(f.calls.auth.length,2);assert.equal(f.calls.guard.filter(r=>r.method==='POST').length,2);
 }finally{globalThis.fetch=saved;}
});
test('HEAD, prefetch, prerender and passive document reads never create sessions',async()=>{
 const f=fixture();for(const options of[{method:'HEAD'},{headers:{purpose:'prefetch'}},{headers:{'sec-purpose':'prefetch;prerender'}},{headers:{'sec-fetch-dest':'empty','sec-fetch-mode':'cors'}}]){assert.equal((await f.worker.fetch(f.request('1',options),f.env,{})).status,200);}
 assert.equal(f.calls.auth.length,0);assert.equal(f.calls.sessions.length,0);
});
test('direct document handoff retains the stricter API mutation gate during missing or failed infrastructure and positive VPN evidence',async()=>{
 for(const variant of['missing-ip','missing-namespace','rpc-failure','vpn']){
  const f=fixture({guardStatus:variant==='vpn'?403:503}),r=f.request();
  if(variant==='missing-ip')r.headers.delete('cf-connecting-ip');if(variant==='missing-namespace')delete f.env.REQUEST_GUARD;
  const response=await f.worker.fetch(r,f.env,{});assert.equal(response.status,variant==='vpn'?403:503);assert.equal(f.calls.auth.length,0);assert.equal(f.calls.profile.length,0);assert.equal(f.calls.sessions.length,0);
 }
});
test('unsafe or refused provider destinations never become a redirect or a second client session attempt',async()=>{
 const saved=globalThis.fetch;
 try{for(const reply of[{launch_url:'https://attacker.example/play'},{launch_url:'https://private@api.casinosoftwareaggregator.com/play'},{error:'EMAIL_REQUIRED'}]){
  const f=fixture();globalThis.fetch=async(input,options={})=>{const r=input instanceof Request?input:new Request(input,options);return new URL(r.url).pathname==='/v1/sessions'?Response.json(reply,{status:reply.error?422:200}):f.fetcher(input,options);};
  const r=await f.worker.fetch(f.request(),f.env,{}),html=await r.text();assert.equal(r.status,200);assert.equal(r.headers.has('location'),false);assert.match(html,/data-initial-state="idle"/);assert.doesNotMatch(html,/attacker|private@|<iframe|id="loader"/);assert.equal(f.calls.auth.length,1);
 }}finally{globalThis.fetch=saved;}
});
